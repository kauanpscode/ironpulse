import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { workoutRepository, type UpdateSetPatch } from '../repositories';
import type { ActiveWorkoutFull, PostWorkoutSummary, SetType } from '../types';
import {
  cancelRestTimerNotification,
  dismissOngoingRestNotification,
  ensureNotificationsReady,
  hapticLight,
  hapticMedium,
  hapticSuccess,
  scheduleRestTimerNotification,
  showOngoingRestNotification,
  triggerRestTimerCompleteAlert,
} from '../utils';
import { useAppContext } from './AppProvider';
import { useAuth } from './AuthContext';

export interface RestTimerState {
  isRunning: boolean;
  remainingSeconds: number;
  totalSeconds: number;
  exerciseName: string;
}

interface ActiveWorkoutContextValue {
  activeWorkout: ActiveWorkoutFull | null;
  elapsedSeconds: number;
  restTimer: RestTimerState;
  lastSummary: PostWorkoutSummary | null;
  isLoading: boolean;
  startFromRoutineDay: (routineDayId: string) => Promise<void>;
  startEmptyWorkout: (title?: string) => Promise<void>;
  refreshActiveWorkout: () => Promise<void>;
  updateSet: (setId: string, patch: UpdateSetPatch, triggerRestSeconds?: number, exerciseName?: string) => Promise<void>;
  addSet: (sessionExerciseId: string, setType?: SetType) => Promise<void>;
  deleteSet: (setId: string) => Promise<void>;
  addExercise: (exerciseId: string) => Promise<void>;
  removeExercise: (sessionExerciseId: string) => Promise<void>;
  substituteExercise: (sessionExerciseId: string, newExerciseId: string) => Promise<void>;
  finishWorkout: (notes?: string) => Promise<PostWorkoutSummary | null>;
  cancelWorkout: () => Promise<void>;
  clearLastSummary: () => void;
  startRestTimer: (seconds: number, exerciseName: string) => void;
  adjustRestTimer: (deltaSeconds: number) => void;
  skipRestTimer: () => void;
}

const INITIAL_REST: RestTimerState = {
  isRunning: false,
  remainingSeconds: 0,
  totalSeconds: 0,
  exerciseName: '',
};

const ActiveWorkoutContext = createContext<ActiveWorkoutContextValue | null>(null);

export function ActiveWorkoutProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { isReady, bumpDataVersion } = useAppContext();
  const { user } = useAuth();
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkoutFull | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [restTimer, setRestTimer] = useState<RestTimerState>(INITIAL_REST);
  const [lastSummary, setLastSummary] = useState<PostWorkoutSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const restNotifiedRef = useRef(false);
  const restEndTimeRef = useRef<number | null>(null);
  const restExerciseNameRef = useRef<string>('');
  const lastNotifSyncSecRef = useRef<number | null>(null);

  const clearRestTimer = useCallback(() => {
    restEndTimeRef.current = null;
    lastNotifSyncSecRef.current = null;
    void cancelRestTimerNotification();
    setRestTimer(INITIAL_REST);
  }, []);

  const syncRestTimer = useCallback(() => {
    const endTime = restEndTimeRef.current;
    if (endTime === null) return;

    const remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
    if (remaining <= 0) {
      restEndTimeRef.current = null;
      lastNotifSyncSecRef.current = null;
      void dismissOngoingRestNotification();
      if (!restNotifiedRef.current) {
        restNotifiedRef.current = true;
        void triggerRestTimerCompleteAlert();
      }
      setRestTimer(INITIAL_REST);
      return;
    }

    // Keep the pinned ongoing notification fresh every 5s while JS is alive
    if (
      lastNotifSyncSecRef.current === null ||
      Math.abs(lastNotifSyncSecRef.current - remaining) >= 5
    ) {
      lastNotifSyncSecRef.current = remaining;
      void showOngoingRestNotification(remaining, endTime, restExerciseNameRef.current);
    }

    setRestTimer((prev) => {
      if (!prev.isRunning || prev.remainingSeconds === remaining) return prev;
      return {
        ...prev,
        remainingSeconds: remaining,
      };
    });
  }, []);

  const refreshActiveWorkout = useCallback(async () => {
    const id = await workoutRepository.getInProgressSessionId();
    if (!id) {
      setActiveWorkout(null);
      setElapsedSeconds(0);
      return;
    }
    const full = await workoutRepository.getFullSession(id);
    setActiveWorkout(full);
    if (full) {
      const startedMs = new Date(full.session.startedAt).getTime();
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
    }
  }, []);

  useEffect(() => {
    if (!isReady) return;
    if (!user) {
      setActiveWorkout(null);
      setElapsedSeconds(0);
      clearRestTimer();
      setLastSummary(null);
      return;
    }
    void refreshActiveWorkout();
  }, [isReady, user?.id, refreshActiveWorkout, clearRestTimer]);

  // Global workout stopwatch (wall-clock based)
  useEffect(() => {
    if (!activeWorkout) return;
    const startedMs = new Date(activeWorkout.session.startedAt).getTime();
    const syncElapsed = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
    };
    syncElapsed();
    const interval = setInterval(syncElapsed, 1000);
    return () => clearInterval(interval);
  }, [activeWorkout?.session.id, activeWorkout?.session.startedAt]);

  // Global rest countdown timer (wall-clock based so it stays accurate after backgrounding)
  useEffect(() => {
    if (!restTimer.isRunning) return;
    syncRestTimer();
    const interval = setInterval(syncRestTimer, 500);
    return () => clearInterval(interval);
  }, [restTimer.isRunning, syncRestTimer]);

  // Request notification permission as soon as a workout becomes active
  useEffect(() => {
    if (activeWorkout) {
      void ensureNotificationsReady();
    }
  }, [activeWorkout?.session.id]);

  // Immediately re-sync both timers on foreground AND refresh pinned notification on background
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        if (activeWorkout) {
          const startedMs = new Date(activeWorkout.session.startedAt).getTime();
          setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
        }
        syncRestTimer();
      } else if (nextState === 'background' || nextState === 'inactive') {
        const endTime = restEndTimeRef.current;
        if (endTime !== null) {
          const remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
          if (remaining > 0) {
            void showOngoingRestNotification(
              remaining,
              endTime,
              restExerciseNameRef.current
            );
          }
        }
      }
    };
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [activeWorkout, syncRestTimer]);

  const startRestTimer = useCallback((seconds: number, exerciseName: string) => {
    const safe = Math.max(10, Math.round(seconds));
    const endTimeMs = Date.now() + safe * 1000;
    restNotifiedRef.current = false;
    restEndTimeRef.current = endTimeMs;
    restExerciseNameRef.current = exerciseName;
    void scheduleRestTimerNotification(safe, exerciseName, endTimeMs);
    setRestTimer({
      isRunning: true,
      remainingSeconds: safe,
      totalSeconds: safe,
      exerciseName,
    });
  }, []);

  const adjustRestTimer = useCallback((deltaSeconds: number) => {
    void hapticLight();
    setRestTimer((prev) => {
      if (!prev.isRunning) return prev;
      const now = Date.now();
      const currentRemaining =
        restEndTimeRef.current !== null
          ? Math.max(0, Math.ceil((restEndTimeRef.current - now) / 1000))
          : prev.remainingSeconds;
      const nextRemaining = Math.max(5, currentRemaining + deltaSeconds);
      const nextTotal = Math.max(prev.totalSeconds, nextRemaining);
      const nextEndTimeMs = now + nextRemaining * 1000;
      restEndTimeRef.current = nextEndTimeMs;
      restExerciseNameRef.current = prev.exerciseName;
      void scheduleRestTimerNotification(nextRemaining, prev.exerciseName, nextEndTimeMs);
      return {
        ...prev,
        remainingSeconds: nextRemaining,
        totalSeconds: nextTotal,
      };
    });
  }, []);

  const skipRestTimer = useCallback(() => {
    void hapticLight();
    clearRestTimer();
  }, [clearRestTimer]);

  const startFromRoutineDay = useCallback(async (routineDayId: string) => {
    setIsLoading(true);
    try {
      const existingId = await workoutRepository.getInProgressSessionId();
      if (existingId) {
        const existing = await workoutRepository.getFullSession(existingId);
        if (existing) {
          setActiveWorkout(existing);
          return;
        }
      }
      const created = await workoutRepository.startFromRoutineDay(routineDayId);
      setActiveWorkout(created);
      setElapsedSeconds(0);
      clearRestTimer();
      void hapticMedium();
    } finally {
      setIsLoading(false);
    }
  }, [clearRestTimer]);

  const startEmptyWorkout = useCallback(async (title?: string) => {
    setIsLoading(true);
    try {
      const existingId = await workoutRepository.getInProgressSessionId();
      if (existingId) {
        const existing = await workoutRepository.getFullSession(existingId);
        if (existing) {
          setActiveWorkout(existing);
          return;
        }
      }
      const created = await workoutRepository.startEmptyWorkout(title);
      setActiveWorkout(created);
      setElapsedSeconds(0);
      clearRestTimer();
      void hapticMedium();
    } finally {
      setIsLoading(false);
    }
  }, [clearRestTimer]);

  const updateSet = useCallback(
    async (
      setId: string,
      patch: UpdateSetPatch,
      triggerRestSeconds?: number,
      exerciseName?: string
    ) => {
      const updated = await workoutRepository.updateSet(setId, patch);
      if (!updated) return;

      if (patch.completed === true) {
        if (updated.isPrWeight || updated.isPr1rm) {
          void hapticSuccess();
        } else {
          void hapticMedium();
        }
        if (triggerRestSeconds && triggerRestSeconds > 0) {
          startRestTimer(triggerRestSeconds, exerciseName ?? 'Descanso');
        }
      }

      setActiveWorkout((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          exercises: prev.exercises.map((ex) => ({
            ...ex,
            sets: ex.sets.map((s) => (s.id === setId ? updated : s)),
          })),
        };
      });
    },
    [startRestTimer]
  );

  const addSet = useCallback(
    async (sessionExerciseId: string, setType: SetType = 'N') => {
      void hapticLight();
      const created = await workoutRepository.addSet(sessionExerciseId, setType);
      if (!created) return;
      setActiveWorkout((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          exercises: prev.exercises.map((ex) =>
            ex.id === sessionExerciseId
              ? { ...ex, sets: [...ex.sets, created] }
              : ex
          ),
        };
      });
    },
    []
  );

  const deleteSet = useCallback(async (setId: string) => {
    void hapticLight();
    await workoutRepository.deleteSet(setId);
    await refreshActiveWorkout();
  }, [refreshActiveWorkout]);

  const addExercise = useCallback(
    async (exerciseId: string) => {
      if (!activeWorkout) return;
      void hapticLight();
      await workoutRepository.addExerciseToSession(activeWorkout.session.id, exerciseId);
      await refreshActiveWorkout();
    },
    [activeWorkout, refreshActiveWorkout]
  );

  const removeExercise = useCallback(
    async (sessionExerciseId: string) => {
      void hapticLight();
      await workoutRepository.removeExerciseFromSession(sessionExerciseId);
      await refreshActiveWorkout();
    },
    [refreshActiveWorkout]
  );

  const substituteExercise = useCallback(
    async (sessionExerciseId: string, newExerciseId: string) => {
      void hapticMedium();
      await workoutRepository.substituteExercise(sessionExerciseId, newExerciseId);
      await refreshActiveWorkout();
    },
    [refreshActiveWorkout]
  );

  const finishWorkout = useCallback(
    async (notes = ''): Promise<PostWorkoutSummary | null> => {
      if (!activeWorkout) return null;
      const summary = await workoutRepository.finishWorkout(
        activeWorkout.session.id,
        elapsedSeconds,
        notes
      );
      void hapticSuccess();
      setActiveWorkout(null);
      clearRestTimer();
      setElapsedSeconds(0);
      setLastSummary(summary);
      bumpDataVersion();
      return summary;
    },
    [activeWorkout, elapsedSeconds, bumpDataVersion, clearRestTimer]
  );

  const cancelWorkout = useCallback(async () => {
    if (!activeWorkout) return;
    await workoutRepository.cancelWorkout(activeWorkout.session.id);
    setActiveWorkout(null);
    clearRestTimer();
    setElapsedSeconds(0);
    bumpDataVersion();
  }, [activeWorkout, bumpDataVersion, clearRestTimer]);

  const clearLastSummary = useCallback(() => {
    setLastSummary(null);
  }, []);

  return (
    <ActiveWorkoutContext.Provider
      value={{
        activeWorkout,
        elapsedSeconds,
        restTimer,
        lastSummary,
        isLoading,
        startFromRoutineDay,
        startEmptyWorkout,
        refreshActiveWorkout,
        updateSet,
        addSet,
        deleteSet,
        addExercise,
        removeExercise,
        substituteExercise,
        finishWorkout,
        cancelWorkout,
        clearLastSummary,
        startRestTimer,
        adjustRestTimer,
        skipRestTimer,
      }}
    >
      {children}
    </ActiveWorkoutContext.Provider>
  );
}

export function useActiveWorkout(): ActiveWorkoutContextValue {
  const ctx = useContext(ActiveWorkoutContext);
  if (!ctx) {
    throw new Error('useActiveWorkout must be used within ActiveWorkoutProvider');
  }
  return ctx;
}
