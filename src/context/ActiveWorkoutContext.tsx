import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { getDatabase } from '../database';
import { workoutRepository, type UpdateSetPatch } from '../repositories';
import type { ActiveWorkoutFull, PostWorkoutSummary, SetType } from '../types';
import {
  cancelRestTimerNotification,
  computeAdjustedRestTimer,
  computeElapsedWorkoutSeconds,
  computeRemainingRestSeconds,
  dismissOngoingRestNotification,
  ensureNotificationsReady,
  hapticLight,
  hapticMedium,
  hapticSuccess,
  parsePersistedRestTimer,
  registerForegroundNotificationHandler,
  scheduleRestTimerNotification,
  serializeRestTimer,
  shouldTriggerForegroundCompleteAlert,
  showOngoingRestNotification,
  triggerRestTimerCompleteAlert,
  type PersistedRestTimer,
} from '../utils';
import { useAppContext } from './AppProvider';
import { useAuth } from './AuthContext';

const REST_TIMER_META_KEY = 'active_rest_timer_v1';

export interface RestTimerState {
  isRunning: boolean;
  remainingSeconds: number;
  totalSeconds: number;
  endTimeMs: number | null;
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
  updateSet: (
    setId: string,
    patch: UpdateSetPatch,
    triggerRestSeconds?: number,
    exerciseName?: string
  ) => Promise<void>;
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
  endTimeMs: null,
  exerciseName: '',
};

const ActiveWorkoutContext = createContext<ActiveWorkoutContextValue | null>(null);

async function persistRestTimerToDb(state: PersistedRestTimer | null): Promise<void> {
  try {
    const db = await getDatabase();
    if (!state) {
      await db.runAsync(`DELETE FROM schema_meta WHERE key = ?`, [REST_TIMER_META_KEY]);
    } else {
      await db.runAsync(
        `INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)`,
        [REST_TIMER_META_KEY, serializeRestTimer(state)]
      );
    }
  } catch {
    // Non-fatal: timer still runs in memory
  }
}

async function loadPersistedRestTimer(): Promise<PersistedRestTimer | null> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      `SELECT value FROM schema_meta WHERE key = ?`,
      [REST_TIMER_META_KEY]
    );
    return parsePersistedRestTimer(row?.value ?? null);
  } catch {
    return null;
  }
}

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
  const restTotalSecondsRef = useRef<number>(0);
  const restExerciseNameRef = useRef<string>('');
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus | null | undefined) ?? 'active'
  );

  const clearRestTimer = useCallback(() => {
    restEndTimeRef.current = null;
    restTotalSecondsRef.current = 0;
    restExerciseNameRef.current = '';
    restNotifiedRef.current = false;
    void persistRestTimerToDb(null);
    void cancelRestTimerNotification();
    setRestTimer(INITIAL_REST);
  }, []);

  const syncRestTimer = useCallback(() => {
    const endTime = restEndTimeRef.current;
    if (endTime === null) return;

    const nowMs = Date.now();
    const remaining = computeRemainingRestSeconds(endTime, nowMs);

    if (remaining <= 0) {
      const shouldAlertForeground = shouldTriggerForegroundCompleteAlert(
        endTime,
        nowMs,
        appStateRef.current
      );
      restEndTimeRef.current = null;
      restTotalSecondsRef.current = 0;
      void persistRestTimerToDb(null);

      if (shouldAlertForeground && !restNotifiedRef.current) {
        restNotifiedRef.current = true;
        // Cancel pending OS alarm so it doesn't fire a duplicate 1s later
        void cancelRestTimerNotification();
        void triggerRestTimerCompleteAlert();
      } else {
        // Already expired in background (OS alarm already fired); just dismiss ongoing shade
        void dismissOngoingRestNotification();
      }

      setRestTimer(INITIAL_REST);
      return;
    }

    setRestTimer((prev) => {
      if (
        prev.isRunning &&
        prev.remainingSeconds === remaining &&
        prev.endTimeMs === endTime
      ) {
        return prev;
      }
      return {
        isRunning: true,
        remainingSeconds: remaining,
        totalSeconds: Math.max(restTotalSecondsRef.current, remaining),
        endTimeMs: endTime,
        exerciseName: restExerciseNameRef.current,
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
      setElapsedSeconds(computeElapsedWorkoutSeconds(full.session.startedAt));

      // Restore active rest timer if app was reloaded/killed during a rest period
      if (restEndTimeRef.current === null) {
        const persisted = await loadPersistedRestTimer();
        if (persisted) {
          const remaining = computeRemainingRestSeconds(persisted.endTimeMs);
          if (remaining > 0) {
            restNotifiedRef.current = false;
            restEndTimeRef.current = persisted.endTimeMs;
            restTotalSecondsRef.current = persisted.totalSeconds;
            restExerciseNameRef.current = persisted.exerciseName;
            setRestTimer({
              isRunning: true,
              remainingSeconds: remaining,
              totalSeconds: persisted.totalSeconds,
              endTimeMs: persisted.endTimeMs,
              exerciseName: persisted.exerciseName,
            });
          } else {
            void persistRestTimerToDb(null);
            void dismissOngoingRestNotification();
          }
        }
      }
    }
  }, []);

  // Register Notifee foreground listener while provider is mounted
  useEffect(() => {
    const unsub = registerForegroundNotificationHandler();
    return () => unsub();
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
    const startedAt = activeWorkout.session.startedAt;
    const syncElapsed = () => {
      setElapsedSeconds(computeElapsedWorkoutSeconds(startedAt));
    };
    syncElapsed();
    const interval = setInterval(syncElapsed, 1000);
    return () => clearInterval(interval);
  }, [activeWorkout?.session.id, activeWorkout?.session.startedAt]);

  // Global rest countdown timer (250ms tick + wall-clock math so seconds never skip or drift)
  useEffect(() => {
    if (!restTimer.isRunning) return;
    syncRestTimer();
    const interval = setInterval(syncRestTimer, 250);
    return () => clearInterval(interval);
  }, [restTimer.isRunning, syncRestTimer]);

  // Request notification permission as soon as a workout becomes active
  useEffect(() => {
    if (activeWorkout) {
      void ensureNotificationsReady();
    }
  }, [activeWorkout?.session.id]);

  // Immediately re-sync both timers on foreground AND ensure ongoing notification on background
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      appStateRef.current = nextState;
      if (nextState === 'active') {
        if (activeWorkout) {
          setElapsedSeconds(
            computeElapsedWorkoutSeconds(activeWorkout.session.startedAt)
          );
        }
        syncRestTimer();
      } else if (nextState === 'background') {
        const endTime = restEndTimeRef.current;
        if (endTime !== null) {
          const remaining = computeRemainingRestSeconds(endTime);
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
    const safe = Math.max(5, Math.round(seconds));
    const endTimeMs = Date.now() + safe * 1000;
    restNotifiedRef.current = false;
    restEndTimeRef.current = endTimeMs;
    restTotalSecondsRef.current = safe;
    restExerciseNameRef.current = exerciseName;

    void persistRestTimerToDb({
      endTimeMs,
      totalSeconds: safe,
      exerciseName,
    });
    void scheduleRestTimerNotification(safe, exerciseName, endTimeMs);

    setRestTimer({
      isRunning: true,
      remainingSeconds: safe,
      totalSeconds: safe,
      endTimeMs,
      exerciseName,
    });
  }, []);

  const adjustRestTimer = useCallback(
    (deltaSeconds: number) => {
      void hapticLight();
      const currentEnd = restEndTimeRef.current;
      if (currentEnd === null) return;

      const result = computeAdjustedRestTimer(
        currentEnd,
        restTotalSecondsRef.current,
        deltaSeconds,
        Date.now()
      );

      if (result.shouldClear) {
        clearRestTimer();
        return;
      }

      const exerciseName = restExerciseNameRef.current;
      restNotifiedRef.current = false;
      restEndTimeRef.current = result.endTimeMs;
      restTotalSecondsRef.current = result.totalSeconds;

      void persistRestTimerToDb({
        endTimeMs: result.endTimeMs,
        totalSeconds: result.totalSeconds,
        exerciseName,
      });
      void scheduleRestTimerNotification(
        result.remainingSeconds,
        exerciseName,
        result.endTimeMs
      );

      setRestTimer({
        isRunning: true,
        remainingSeconds: result.remainingSeconds,
        totalSeconds: result.totalSeconds,
        endTimeMs: result.endTimeMs,
        exerciseName,
      });
    },
    [clearRestTimer]
  );

  const skipRestTimer = useCallback(() => {
    void hapticLight();
    clearRestTimer();
  }, [clearRestTimer]);

  const startFromRoutineDay = useCallback(
    async (routineDayId: string) => {
      setIsLoading(true);
      try {
        const existingId = await workoutRepository.getInProgressSessionId();
        if (existingId) {
          const existing = await workoutRepository.getFullSession(existingId);
          if (existing) {
            setActiveWorkout(existing);
            setElapsedSeconds(
              computeElapsedWorkoutSeconds(existing.session.startedAt)
            );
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
    },
    [clearRestTimer]
  );

  const startEmptyWorkout = useCallback(
    async (title?: string) => {
      setIsLoading(true);
      try {
        const existingId = await workoutRepository.getInProgressSessionId();
        if (existingId) {
          const existing = await workoutRepository.getFullSession(existingId);
          if (existing) {
            setActiveWorkout(existing);
            setElapsedSeconds(
              computeElapsedWorkoutSeconds(existing.session.startedAt)
            );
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
    },
    [clearRestTimer]
  );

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

  const deleteSet = useCallback(
    async (setId: string) => {
      void hapticLight();
      await workoutRepository.deleteSet(setId);
      await refreshActiveWorkout();
    },
    [refreshActiveWorkout]
  );

  const addExercise = useCallback(
    async (exerciseId: string) => {
      if (!activeWorkout) return;
      void hapticLight();
      await workoutRepository.addExerciseToSession(
        activeWorkout.session.id,
        exerciseId
      );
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
      const exactDuration = computeElapsedWorkoutSeconds(
        activeWorkout.session.startedAt
      );
      const summary = await workoutRepository.finishWorkout(
        activeWorkout.session.id,
        exactDuration,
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
    [activeWorkout, bumpDataVersion, clearRestTimer]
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
