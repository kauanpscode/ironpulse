import type {
  ExerciseSessionStats,
  PlateauDetection,
  ProgressionSignal,
  SetType,
  VolumeZoneStatus,
  WeightMode,
} from '../types';

export const HYPERTROPHY_WEEKLY_SETS_MIN = 10;
export const HYPERTROPHY_WEEKLY_SETS_MAX = 20;

/**
 * Computes real effective weight moved.
 * If weightMode === 'per_side', multiplies by 2 (e.g., 16kg dumbbell per hand = 32kg total).
 */
export function computeEffectiveWeight(weight: number, weightMode: WeightMode): number {
  const safeWeight = Number.isFinite(weight) && weight > 0 ? weight : 0;
  return weightMode === 'per_side' ? round2(safeWeight * 2) : round2(safeWeight);
}

/**
 * Computes set volume (tonnage): effectiveWeight * reps.
 */
export function computeSetVolume(
  weight: number,
  weightMode: WeightMode,
  reps: number
): number {
  const effective = computeEffectiveWeight(weight, weightMode);
  const safeReps = Number.isFinite(reps) && reps > 0 ? reps : 0;
  return round2(effective * safeReps);
}

/**
 * Epley 1RM formula: weight * (1 + reps / 30).
 * For 1 rep, returns weight directly.
 */
export function computeEpley1RM(effectiveWeight: number, reps: number): number {
  if (effectiveWeight <= 0 || reps <= 0) {
    return 0;
  }
  if (reps === 1) {
    return round2(effectiveWeight);
  }
  return round2(effectiveWeight * (1 + reps / 30));
}

/**
 * Returns true if the set counts as a valid hypertrophy working set (not warm-up).
 */
export function isWorkingSet(setType: SetType): boolean {
  return setType !== 'W';
}

export function classifyVolumeZone(
  validSets: number,
  targetMin = HYPERTROPHY_WEEKLY_SETS_MIN,
  targetMax = HYPERTROPHY_WEEKLY_SETS_MAX
): VolumeZoneStatus {
  if (validSets < targetMin) {
    return 'under';
  }
  if (validSets > targetMax) {
    return 'high';
  }
  return 'optimal';
}

/**
 * Detects plateau when the last 3+ consecutive sessions show no increase
 * in max effective weight AND no increase in total reps / top-set 1RM.
 */
export function detectPlateau(sessionsAsc: ExerciseSessionStats[]): PlateauDetection {
  if (sessionsAsc.length < 3) {
    return {
      isPlateau: false,
      stagnantSessions: 0,
      referenceWeight: 0,
      referenceReps: 0,
      message: 'Registre pelo menos 3 sessões para análise de platô.',
    };
  }

  const latest = sessionsAsc[sessionsAsc.length - 1];
  if (!latest) {
    return {
      isPlateau: false,
      stagnantSessions: 0,
      referenceWeight: 0,
      referenceReps: 0,
      message: '',
    };
  }

  let stagnantCount = 1;
  const latestAvgReps =
    latest.workingSetReps.length > 0
      ? latest.workingSetReps.reduce((acc, r) => acc + r, 0) / latest.workingSetReps.length
      : 0;

  for (let i = sessionsAsc.length - 2; i >= 0; i -= 1) {
    const prev = sessionsAsc[i];
    if (!prev) break;

    const prevAvgReps =
      prev.workingSetReps.length > 0
        ? prev.workingSetReps.reduce((acc, r) => acc + r, 0) / prev.workingSetReps.length
        : 0;

    const sameOrLowerWeight = latest.maxEffectiveWeight <= prev.maxEffectiveWeight + 0.01;
    const sameOrLowerReps = latestAvgReps <= prevAvgReps + 0.05;
    const sameOrLower1rm = latest.bestEstimated1rm <= prev.bestEstimated1rm + 0.25;

    if (sameOrLowerWeight && sameOrLowerReps && sameOrLower1rm) {
      stagnantCount += 1;
    } else {
      break;
    }
  }

  const isPlateau = stagnantCount >= 3;
  const refReps = Math.round(latestAvgReps);

  return {
    isPlateau,
    stagnantSessions: stagnantCount,
    referenceWeight: latest.maxRawWeight,
    referenceReps: refReps,
    message: isPlateau
      ? `Platô detectado: carga (${latest.maxRawWeight}kg) e reps (~${refReps}) estagnadas há ${stagnantCount} sessões. Considere deload, microcarga ou variação de estímulo.`
      : 'Evolução saudável sem sinais de estagnação.',
  };
}

/**
 * Progression Signal: triggered when the user hits the ceiling of the target rep range
 * (reps >= repMax) across ALL completed working sets in their most recent session.
 */
export function detectProgressionSignal(
  sessionsAsc: ExerciseSessionStats[]
): ProgressionSignal {
  const latest = sessionsAsc[sessionsAsc.length - 1];
  if (!latest || latest.workingSetReps.length === 0 || latest.repMax <= 0) {
    return {
      isReadyToProgress: false,
      repMaxTarget: 12,
      suggestedIncrementKg: 2.5,
      currentWorkingWeight: 0,
      suggestedNextWeight: 0,
      message: '',
    };
  }

  const allHitCeiling = latest.workingSetReps.every((reps) => reps >= latest.repMax);
  const increment = latest.weightMode === 'per_side' ? 1 : latest.maxRawWeight >= 60 ? 2.5 : 2;
  const nextWeight = round2(latest.maxRawWeight + increment);

  return {
    isReadyToProgress: allHitCeiling,
    repMaxTarget: latest.repMax,
    suggestedIncrementKg: increment,
    currentWorkingWeight: latest.maxRawWeight,
    suggestedNextWeight: nextWeight,
    message: allHitCeiling
      ? `Pronto para progredir! Você atingiu ${latest.repMax}+ reps em todas as ${latest.workingSetReps.length} séries válidas. Suba para ${nextWeight}kg${latest.weightMode === 'per_side' ? '/lado' : ''} no próximo treino.`
      : `Continue buscando ${latest.repMax} reps limpas em todas as séries antes de aumentar a carga.`,
  };
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computePercentDelta(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? 100 : null;
  }
  return round2(((current - previous) / previous) * 100);
}

export function estimateRirFromRpe(rpe: number | null): number | null {
  if (rpe === null || !Number.isFinite(rpe)) return null;
  return Math.max(0, Math.min(5, Math.round(10 - rpe)));
}

export function estimateRpeFromRir(rir: number | null): number | null {
  if (rir === null || !Number.isFinite(rir)) return null;
  return Math.max(5, Math.min(10, 10 - rir));
}

/**
 * Scales per-100g nutritional values to a specific gram amount.
 */
export function scaleFoodMacros(
  kcalPer100g: number,
  proteinPer100g: number,
  carbsPer100g: number,
  fatPer100g: number,
  grams: number
): { kcal: number; proteinG: number; carbsG: number; fatG: number } {
  const factor = Math.max(0, grams) / 100;
  return {
    kcal: Math.round(kcalPer100g * factor),
    proteinG: round2(proteinPer100g * factor),
    carbsG: round2(carbsPer100g * factor),
    fatG: round2(fatPer100g * factor),
  };
}

/**
 * Computes a MacroFactor-style 7-day smoothed weight trend (EMA, alpha = 2 / (7 + 1) = 0.25)
 * plus weekly rate of change (kg/week) to filter out daily water/glycogen noise.
 */
export function computeWeightTrend7d(
  entries: ReadonlyArray<{ measuredAt: string; weightKg: number }>
): {
  points: Array<{ date: string; rawWeightKg: number; trendWeightKg: number }>;
  latestRawKg: number | null;
  latestTrendKg: number | null;
  weeklyRateKg: number | null;
} {
  if (entries.length === 0) {
    return { points: [], latestRawKg: null, latestTrendKg: null, weeklyRateKg: null };
  }

  // Deduplicate same-day measurements keeping the latest entry per YYYY-MM-DD, sorted ascending
  const byDate = new Map<string, number>();
  const sorted = [...entries].sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
  for (const e of sorted) {
    if (!Number.isFinite(e.weightKg) || e.weightKg <= 0) continue;
    const dateKey = e.measuredAt.slice(0, 10);
    byDate.set(dateKey, e.weightKg);
  }

  const ordered = Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  if (ordered.length === 0) {
    return { points: [], latestRawKg: null, latestTrendKg: null, weeklyRateKg: null };
  }

  const alpha = 0.25; // 7-day EMA smoothing factor
  let ema = ordered[0]![1];
  const points = ordered.map(([date, raw], idx) => {
    ema = idx === 0 ? raw : ema + alpha * (raw - ema);
    return {
      date,
      rawWeightKg: round2(raw),
      trendWeightKg: round2(ema),
    };
  });

  const latest = points[points.length - 1]!;
  let weeklyRateKg: number | null = null;

  if (points.length >= 2) {
    const latestTime = new Date(`${latest.date}T12:00:00`).getTime();
    // Pick a reference point ~7-14 days earlier (or earliest available if shorter history)
    let ref = points[0]!;
    for (let i = points.length - 2; i >= 0; i -= 1) {
      const candidate = points[i]!;
      const diffDays =
        (latestTime - new Date(`${candidate.date}T12:00:00`).getTime()) / 86400000;
      ref = candidate;
      if (diffDays >= 7) break;
    }
    const spanDays = Math.max(
      1,
      (latestTime - new Date(`${ref.date}T12:00:00`).getTime()) / 86400000
    );
    weeklyRateKg = round2(((latest.trendWeightKg - ref.trendWeightKg) / spanDays) * 7);
  }

  return {
    points,
    latestRawKg: latest.rawWeightKg,
    latestTrendKg: latest.trendWeightKg,
    weeklyRateKg,
  };
}

/**
 * Pragmatic TDEE + hypertrophy macro calculator (Mifflin-St Jeor + 2.0g/kg protein).
 */
export function computeNutritionTargetsFromTdee(params: {
  weightKg: number;
  heightCm: number;
  age: number;
  sex: 'male' | 'female';
  workoutsPerWeek: number;
  dietGoal: 'cutting' | 'bulking' | 'maintenance' | 'recomp';
  cyclingEnabled?: boolean;
}): {
  tdee: number;
  caloriesTrainingDay: number;
  caloriesRestDay: number;
  proteinG: number;
  carbsTrainingG: number;
  carbsRestG: number;
  fatG: number;
  waterMlTarget: number;
  targetWeeklyRateKg: number;
} {
  const w = Math.max(35, params.weightKg);
  const h = Math.max(120, params.heightCm);
  const a = Math.max(14, params.age);

  const bmr =
    params.sex === 'male'
      ? 10 * w + 6.25 * h - 5 * a + 5
      : 10 * w + 6.25 * h - 5 * a - 161;

  const activityMultiplier =
    params.workoutsPerWeek >= 5
      ? 1.62
      : params.workoutsPerWeek >= 3
      ? 1.5
      : 1.35;

  const tdee = Math.round(bmr * activityMultiplier);

  const deltaByGoal = {
    cutting: -400,
    bulking: 250,
    maintenance: 0,
    recomp: -150,
  } as const;

  const rateByGoal = {
    cutting: -0.4,
    bulking: 0.25,
    maintenance: 0,
    recomp: -0.1,
  } as const;

  const baseCalories = Math.max(1300, Math.round((tdee + deltaByGoal[params.dietGoal]) / 10) * 10);
  const caloriesTrainingDay = params.cyclingEnabled ? baseCalories + 150 : baseCalories;
  const caloriesRestDay = params.cyclingEnabled
    ? Math.max(1250, baseCalories - 150)
    : baseCalories;

  const proteinG = Math.round(w * (params.dietGoal === 'cutting' ? 2.2 : 2.0));
  const fatG = Math.max(45, Math.round(w * 0.85));

  const carbsTrainingG = Math.max(
    50,
    Math.round((caloriesTrainingDay - proteinG * 4 - fatG * 9) / 4)
  );
  const carbsRestG = Math.max(
    50,
    Math.round((caloriesRestDay - proteinG * 4 - fatG * 9) / 4)
  );

  const waterMlTarget = Math.max(2000, Math.round((w * 40) / 100) * 100);

  return {
    tdee,
    caloriesTrainingDay,
    caloriesRestDay,
    proteinG,
    carbsTrainingG,
    carbsRestG,
    fatG,
    waterMlTarget,
    targetWeeklyRateKg: rateByGoal[params.dietGoal],
  };
}
