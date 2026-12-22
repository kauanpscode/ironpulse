export interface PersistedRestTimer {
  endTimeMs: number;
  totalSeconds: number;
  exerciseName: string;
}

export interface AdjustedRestTimerResult {
  shouldClear: boolean;
  remainingSeconds: number;
  totalSeconds: number;
  endTimeMs: number;
}

/**
 * Computes remaining rest seconds strictly from wall-clock timestamps
 * so backgrounding or JS timer throttling never causes drift.
 */
export function computeRemainingRestSeconds(
  endTimeMs: number,
  nowMs: number = Date.now()
): number {
  if (!Number.isFinite(endTimeMs) || !Number.isFinite(nowMs)) return 0;
  return Math.max(0, Math.ceil((endTimeMs - nowMs) / 1000));
}

/**
 * Computes exact workout elapsed seconds from session.startedAt ISO timestamp.
 */
export function computeElapsedWorkoutSeconds(
  startedAtIso: string,
  nowMs: number = Date.now()
): number {
  const startedMs = new Date(startedAtIso).getTime();
  if (!Number.isFinite(startedMs) || !Number.isFinite(nowMs)) return 0;
  return Math.max(0, Math.floor((nowMs - startedMs) / 1000));
}

/**
 * Computes the next rest timer state when the user adjusts by +/- deltaSeconds.
 * Pure function (no side effects) so callers never mutate refs or schedule
 * notifications inside React state updaters.
 */
export function computeAdjustedRestTimer(
  currentEndTimeMs: number,
  currentTotalSeconds: number,
  deltaSeconds: number,
  nowMs: number = Date.now()
): AdjustedRestTimerResult {
  const currentRemaining = computeRemainingRestSeconds(currentEndTimeMs, nowMs);
  const rawNext = currentRemaining + deltaSeconds;

  // If user reduces timer to 0 or below, cleanly finish/skip instead of getting stuck
  if (deltaSeconds < 0 && rawNext <= 0) {
    return {
      shouldClear: true,
      remainingSeconds: 0,
      totalSeconds: currentTotalSeconds,
      endTimeMs: nowMs,
    };
  }

  const nextRemaining = Math.max(5, rawNext);
  const nextTotal = Math.max(currentTotalSeconds, nextRemaining);
  const nextEndTimeMs = nowMs + nextRemaining * 1000;

  return {
    shouldClear: false,
    remainingSeconds: nextRemaining,
    totalSeconds: nextTotal,
    endTimeMs: nextEndTimeMs,
  };
}

/**
 * Determines whether the foreground JS timer should play local haptic/vibration
 * feedback when remaining hits 0.
 *
 * If the timer expired more than 2.5 seconds ago (e.g. while the app was in
 * background and the OS scheduled alarm already fired), we skip local re-alerting
 * so the user doesn't get a stale duplicate vibration on app resume.
 */
export function shouldTriggerForegroundCompleteAlert(
  endTimeMs: number,
  nowMs: number,
  appState: string
): boolean {
  if (appState !== 'active') return false;
  const overdueMs = nowMs - endTimeMs;
  return overdueMs >= -250 && overdueMs <= 2500;
}

export function serializeRestTimer(state: PersistedRestTimer): string {
  return JSON.stringify(state);
}

export function parsePersistedRestTimer(raw: string | null): PersistedRestTimer | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedRestTimer>;
    if (
      typeof parsed.endTimeMs === 'number' &&
      Number.isFinite(parsed.endTimeMs) &&
      typeof parsed.totalSeconds === 'number' &&
      parsed.totalSeconds > 0 &&
      typeof parsed.exerciseName === 'string'
    ) {
      return {
        endTimeMs: parsed.endTimeMs,
        totalSeconds: parsed.totalSeconds,
        exerciseName: parsed.exerciseName,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function formatRestEndClock(endTimeMs: number): string {
  const d = new Date(endTimeMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
