import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  classifyVolumeZone,
  computeEffectiveWeight,
  computeEpley1RM,
  computeNutritionTargetsFromTdee,
  computePercentDelta,
  computeSetVolume,
  computeWeightTrend7d,
  detectPlateau,
  detectProgressionSignal,
  estimateRirFromRpe,
  isWorkingSet,
  scaleFoodMacros,
} from '../src/utils/calculations.ts';
import { computeStreaks, formatDurationClock } from '../src/utils/dates.ts';
import {
  computeAdjustedRestTimer,
  computeElapsedWorkoutSeconds,
  computeRemainingRestSeconds,
  parsePersistedRestTimer,
  serializeRestTimer,
  shouldTriggerForegroundCompleteAlert,
} from '../src/utils/restTimer.ts';
import {
  applyPortionMultiplierToItems,
  parseAndSanitizeAiMealJson,
  updateAiItemGrams,
} from '../src/utils/aiMealParser.ts';
import { CURRENT_SCHEMA_VERSION, SCHEMA_STATEMENTS } from '../src/database/schema.ts';
import { POSTGRES_SCHEMA_STATEMENTS } from '../src/database/postgresSchema.ts';
import { EQUIPMENT_TYPES, MUSCLE_GROUPS } from '../src/types/domain.ts';
import type { ExerciseSessionStats } from '../src/types/analytics.ts';
import {
  TACO_FOODS,
  normalizeSearchText,
  searchTacoFoods,
} from '../src/data/tacoFoods.ts';
import {
  generateSalt,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  sha256Hex,
  verifyPassword,
} from '../src/utils/crypto.ts';

function runTests(): void {
  // 1. Unilateral vs Total effective weight & volume
  assert.equal(computeEffectiveWeight(80, 'total'), 80);
  assert.equal(computeEffectiveWeight(16, 'per_side'), 32);
  assert.equal(computeSetVolume(16, 'per_side', 10), 320);
  assert.equal(computeSetVolume(80, 'total', 10), 800);

  // 2. Epley 1RM formula: w * (1 + r/30)
  assert.equal(computeEpley1RM(100, 1), 100);
  assert.equal(computeEpley1RM(100, 10), 133.33);
  assert.equal(computeEpley1RM(80, 8), 101.33);

  // 3. Working sets & volume zones (10-20 ideal)
  assert.equal(isWorkingSet('W'), false);
  assert.equal(isWorkingSet('N'), true);
  assert.equal(isWorkingSet('D'), true);
  assert.equal(isWorkingSet('F'), true);
  assert.equal(classifyVolumeZone(8), 'under');
  assert.equal(classifyVolumeZone(10), 'optimal');
  assert.equal(classifyVolumeZone(16), 'optimal');
  assert.equal(classifyVolumeZone(22), 'high');

  // 4. Plateau detection (3+ stagnant sessions)
  const stagnantSessions: ExerciseSessionStats[] = [0, 1, 2, 3].map((i) => ({
    sessionId: `s-${i}`,
    sessionTitle: 'Upper A',
    performedAt: new Date(Date.now() - (4 - i) * 7 * 86400000).toISOString(),
    maxEffectiveWeight: 30,
    maxRawWeight: 30,
    weightMode: 'total',
    bestEstimated1rm: 40,
    totalVolume: 840,
    validSetsCount: 3,
    totalReps: 28,
    avgRpe: 9,
    topSetSummary: '30kg × 10',
    repMin: 8,
    repMax: 10,
    workingSetReps: [10, 9, 9],
  }));
  const plateau = detectPlateau(stagnantSessions);
  assert.equal(plateau.isPlateau, true);
  assert.equal(plateau.stagnantSessions, 4);

  // 5. Progression signal (hits ceiling >= repMax on all working sets)
  const readySessions: ExerciseSessionStats[] = [
    {
      sessionId: 'p-1',
      sessionTitle: 'Upper A',
      performedAt: new Date().toISOString(),
      maxEffectiveWeight: 80,
      maxRawWeight: 80,
      weightMode: 'total',
      bestEstimated1rm: 106.67,
      totalVolume: 2400,
      validSetsCount: 3,
      totalReps: 30,
      avgRpe: 8.5,
      topSetSummary: '80kg × 10',
      repMin: 8,
      repMax: 10,
      workingSetReps: [10, 10, 10],
    },
  ];
  const prog = detectProgressionSignal(readySessions);
  assert.equal(prog.isReadyToProgress, true);
  assert.equal(prog.suggestedNextWeight, 82.5);

  // 6. RPE -> RIR & Percent delta & clock formatting
  assert.equal(estimateRirFromRpe(8.5), 2);
  assert.equal(estimateRirFromRpe(10), 0);
  assert.equal(computePercentDelta(12000, 10000), 20);
  assert.equal(formatDurationClock(95), '01:35');
  assert.equal(formatDurationClock(3665), '01:01:05');

  // 7. Streak calculation
  const today = new Date();
  const fmt = (daysAgo: number): string => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const streak = computeStreaks([fmt(6), fmt(4), fmt(2), fmt(1)]);
  assert.equal(streak.currentStreak, 4);
  assert.equal(streak.bestStreak, 4);

  // 8. SQLite v4 & PostgreSQL schema completeness
  assert.equal(CURRENT_SCHEMA_VERSION, 4);
  assert.ok(SCHEMA_STATEMENTS.length >= 30);
  assert.ok(POSTGRES_SCHEMA_STATEMENTS.length >= 20);

  // 9. Auth crypto
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  const salt = generateSalt();
  const hash = hashPassword('minhaSenha123', salt);
  assert.equal(verifyPassword('minhaSenha123', salt, hash), true);
  assert.equal(verifyPassword('senhaErrada', salt, hash), false);
  assert.equal(isValidEmail('  Joao@IronPulse.app  '), true);
  assert.equal(normalizeEmail('  Joao@IronPulse.app  '), 'joao@ironpulse.app');
  assert.equal(isValidEmail('email-invalido'), false);

  // 10. Rest Timer wall-clock accuracy, adjustments, persistence & foreground alert deduplication
  const baseNow = 1_700_000_000_000;
  const end90s = baseNow + 90_000;
  assert.equal(computeRemainingRestSeconds(end90s, baseNow), 90);
  assert.equal(computeRemainingRestSeconds(end90s, baseNow + 30_400), 60);
  assert.equal(computeRemainingRestSeconds(end90s, baseNow + 91_000), 0);

  // +15s increases remaining & total cleanly
  const plus15 = computeAdjustedRestTimer(end90s, 90, 15, baseNow);
  assert.equal(plus15.shouldClear, false);
  assert.equal(plus15.remainingSeconds, 105);
  assert.equal(plus15.totalSeconds, 105);

  // -15s when remaining is 10s clears cleanly instead of getting stuck
  const minusClear = computeAdjustedRestTimer(baseNow + 10_000, 90, -15, baseNow);
  assert.equal(minusClear.shouldClear, true);

  // Foreground alert fires only when app is active and timer just finished (<= 2.5s overdue)
  assert.equal(shouldTriggerForegroundCompleteAlert(baseNow, baseNow + 100, 'active'), true);
  assert.equal(shouldTriggerForegroundCompleteAlert(baseNow, baseNow + 100, 'background'), false);
  // Returning to foreground 20s after background expiry must NOT double-vibrate
  assert.equal(shouldTriggerForegroundCompleteAlert(baseNow, baseNow + 20_000, 'active'), false);

  // Elapsed workout duration exact wall-clock
  assert.equal(
    computeElapsedWorkoutSeconds(new Date(baseNow).toISOString(), baseNow + 3665_000),
    3665
  );

  // Persistence round-trip
  const serialized = serializeRestTimer({
    endTimeMs: end90s,
    totalSeconds: 90,
    exerciseName: 'Supino Reto',
  });
  const parsed = parsePersistedRestTimer(serialized);
  assert.deepEqual(parsed, {
    endTimeMs: end90s,
    totalSeconds: 90,
    exerciseName: 'Supino Reto',
  });

  // 11. Offline TACO food search (accent-insensitive) & macro scaling
  assert.ok(TACO_FOODS.length >= 45);
  assert.equal(normalizeSearchText('Pão Francês & Feijão'), 'pao frances feijao');
  const paoMatches = searchTacoFoods('pao frances');
  assert.ok(paoMatches.some((f) => f.id === 'taco-pao-frances'));
  const frangoMatches = searchTacoFoods('frango');
  assert.ok(frangoMatches[0]?.id.includes('frango'));
  const scaled = scaleFoodMacros(159, 32, 0, 2.5, 150);
  assert.equal(scaled.kcal, 239);
  assert.equal(scaled.proteinG, 48);

  // 12. 7-day EMA weight trend & TDEE calculator
  const trend = computeWeightTrend7d([
    { measuredAt: '2026-12-01', weightKg: 80.0 },
    { measuredAt: '2026-12-03', weightKg: 79.4 },
    { measuredAt: '2026-12-05', weightKg: 80.1 }, // water spike
    { measuredAt: '2026-12-08', weightKg: 79.2 },
    { measuredAt: '2026-12-12', weightKg: 78.8 },
  ]);
  assert.equal(trend.points.length, 5);
  assert.equal(trend.latestRawKg, 78.8);
  assert.ok(trend.latestTrendKg !== null && trend.latestTrendKg > 78.8 && trend.latestTrendKg < 80.0);
  assert.ok(trend.weeklyRateKg !== null && trend.weeklyRateKg < 0);

  const targets = computeNutritionTargetsFromTdee({
    weightKg: 80,
    heightCm: 178,
    age: 26,
    sex: 'male',
    workoutsPerWeek: 4,
    dietGoal: 'cutting',
    cyclingEnabled: true,
  });
  assert.equal(targets.proteinG, 176); // 2.2g/kg in cutting
  assert.ok(targets.caloriesTrainingDay > targets.caloriesRestDay);

  // 13. AI Meal Photo Structured JSON parsing, outlier calorie sanity check & -25%/Padrão/+25% portion scaling
  const aiParsed = parseAndSanitizeAiMealJson(
    '```json\n' +
      JSON.stringify({
        mealTitle: 'Prato feito: Frango, arroz e feijão',
        overallConfidence: 'high',
        notes: 'Grelhado na airfryer',
        items: [
          {
            name: 'Peito de frango grelhado',
            estimatedGrams: 160,
            servingLabel: '1 filé grande',
            kcal: 254,
            proteinG: 51.2,
            carbsG: 0,
            fatG: 4.0,
            confidence: 'high',
          },
          {
            name: 'Arroz branco cozido',
            estimatedGrams: 150,
            servingLabel: '6 col. sopa',
            kcal: 9999, // simulated hallucinated outlier -> must be reconciled to 4*P + 4*C + 9*F (~192 kcal)
            proteinG: 3.8,
            carbsG: 42.0,
            fatG: 0.3,
            confidence: 'medium',
          },
        ],
      }) +
      '\n```'
  );
  assert.equal(aiParsed.items.length, 2);
  assert.equal(aiParsed.items[0]?.estimatedGrams, 160);
  // Hallucinated 9999 kcal reconciled to ~186 kcal
  assert.ok(
    aiParsed.items[1]!.kcal >= 180 && aiParsed.items[1]!.kcal <= 195,
    `Expected reconciled kcal ~186, got ${aiParsed.items[1]!.kcal}`
  );

  // -25%, +25%, and back to Padrão (1.0) must be exact & drift-free
  const minus25 = applyPortionMultiplierToItems(aiParsed.items, 0.75);
  assert.equal(minus25[0]?.estimatedGrams, 120);
  const plus25 = applyPortionMultiplierToItems(minus25, 1.25);
  assert.equal(plus25[0]?.estimatedGrams, 200);
  const backToStd = applyPortionMultiplierToItems(plus25, 1.0);
  assert.equal(backToStd[0]?.estimatedGrams, 160);

  // Per-item gram edit rescales macros accurately
  const editedChicken = updateAiItemGrams(backToStd[0]!, 200, 1.0);
  assert.equal(editedChicken.estimatedGrams, 200);
  assert.equal(editedChicken.proteinG, 64);

  // 14. Verify seed covers all 9 muscle groups, 5 equipment types, and starter routines
  const seedSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/database/seed.ts'),
    'utf8'
  );
  for (const mg of MUSCLE_GROUPS) {
    assert.ok(seedSource.includes(`muscleGroup: '${mg}'`), `Missing muscle group: ${mg}`);
  }
  for (const eq of EQUIPMENT_TYPES) {
    assert.ok(seedSource.includes(`equipment: '${eq}'`), `Missing equipment: ${eq}`);
  }
  for (const requiredDay of [
    'Upper A (Força Empurrar/Puxar + Braços)',
    'Lower A (Foco Quadríceps)',
    'Upper B (Costas, Ombros & Hipertrofia)',
    'Lower B (Foco Posteriores)',
    'Inferior 1 (Quadríceps, Adutores e Core)',
    'Push — Empurrar (Peito, Ombros e Tríceps)',
    'Inferior 2 (Posteriores e Glúteos)',
    'Pull — Puxar (Costas, Ombro Posterior e Bíceps)',
  ]) {
    assert.ok(seedSource.includes(requiredDay), `Missing default routine day: ${requiredDay}`);
  }

  console.log('ALL_LOGIC_TESTS_PASSED', {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    sqliteStatements: SCHEMA_STATEMENTS.length,
    postgresStatements: POSTGRES_SCHEMA_STATEMENTS.length,
    tacoFoodsCount: TACO_FOODS.length,
    musclesCovered: MUSCLE_GROUPS.length,
    equipmentCovered: EQUIPMENT_TYPES.length,
  });
}

runTests();
