import { CURRENT_SCHEMA_VERSION, getActiveUserId, getDatabase } from '../database';
import type {
  BackupPayload,
  BodyMeasurement,
  CardioIntensity,
  CardioModality,
  CardioSession,
  CsvWorkoutRow,
  EquipmentType,
  Exercise,
  MuscleGroup,
  Routine,
  RoutineDay,
  RoutineExercise,
  SetType,
  SplitType,
  SyncStatus,
  WeightMode,
  WorkoutSession,
  WorkoutSessionExercise,
  WorkoutSet,
  WorkoutStatus,
} from '../types';
import { nowIso, toDateKey } from '../utils';

interface RawRecord {
  [key: string]: string | number | null;
}

function safeParseMuscles(raw: string | number | null): MuscleGroup[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MuscleGroup[]) : [];
  } catch {
    return [];
  }
}

export const exportRepository = {
  async getCsvWorkoutRows(): Promise<CsvWorkoutRow[]> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const rows = await db.getAllAsync<{
      started_at: string;
      session_title: string;
      exercise_name: string;
      muscle_group: string;
      equipment: string;
      set_order: number;
      set_type: string;
      weight: number;
      weight_mode: string;
      effective_weight: number;
      reps: number;
      rpe: number | null;
      rir: number | null;
      estimated_1rm: number;
      volume: number;
    }>(
      `SELECT
         ws.started_at,
         ws.title AS session_title,
         e.name AS exercise_name,
         e.muscle_group,
         e.equipment,
         wset.set_order,
         wset.set_type,
         wset.weight,
         wset.weight_mode,
         wset.effective_weight,
         wset.reps,
         wset.rpe,
         wset.rir,
         wset.estimated_1rm,
         wset.volume
       FROM workout_sets wset
       INNER JOIN workout_sessions ws ON ws.id = wset.session_id
       INNER JOIN exercises e ON e.id = wset.exercise_id
       WHERE ws.status = 'completed' AND ws.deleted_at IS NULL AND ws.user_id = ? AND wset.completed = 1
       ORDER BY ws.started_at DESC, wset.set_order ASC`,
      [userId]
    );

    return rows.map((r) => ({
      date: toDateKey(r.started_at),
      sessionTitle: r.session_title,
      exerciseName: r.exercise_name,
      muscleGroup: r.muscle_group,
      equipment: r.equipment,
      setOrder: r.set_order,
      setType: r.set_type,
      weightKg: r.weight,
      weightMode: r.weight_mode,
      effectiveWeightKg: r.effective_weight,
      reps: r.reps,
      rpe: r.rpe !== null ? String(r.rpe) : '',
      rir: r.rir !== null ? String(r.rir) : '',
      estimated1rmKg: r.estimated_1rm,
      volumeKg: r.volume,
    }));
  },

  async buildFullJsonBackup(): Promise<BackupPayload> {
    const db = await getDatabase();
    const userId = getActiveUserId();

    const exRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM exercises WHERE user_id IS NULL OR user_id = ?`,
      [userId]
    );
    const rRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM routines WHERE user_id = ?`,
      [userId]
    );
    const rdRows = await db.getAllAsync<RawRecord>(
      `SELECT rd.* FROM routine_days rd INNER JOIN routines r ON r.id = rd.routine_id WHERE r.user_id = ?`,
      [userId]
    );
    const rxRows = await db.getAllAsync<RawRecord>(
      `SELECT rx.* FROM routine_exercises rx
       INNER JOIN routine_days rd ON rd.id = rx.routine_day_id
       INNER JOIN routines r ON r.id = rd.routine_id
       WHERE r.user_id = ?`,
      [userId]
    );
    const wsRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM workout_sessions WHERE user_id = ?`,
      [userId]
    );
    const wseRows = await db.getAllAsync<RawRecord>(
      `SELECT wse.* FROM workout_session_exercises wse
       INNER JOIN workout_sessions ws ON ws.id = wse.session_id
       WHERE ws.user_id = ?`,
      [userId]
    );
    const setRows = await db.getAllAsync<RawRecord>(
      `SELECT wset.* FROM workout_sets wset
       INNER JOIN workout_sessions ws ON ws.id = wset.session_id
       WHERE ws.user_id = ?`,
      [userId]
    );
    const bmRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM body_measurements WHERE user_id = ?`,
      [userId]
    );
    const csRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM cardio_sessions WHERE user_id = ?`,
      [userId]
    );

    const exercises: Exercise[] = exRows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      muscleGroup: String(r.muscle_group) as MuscleGroup,
      secondaryMuscles: safeParseMuscles(r.secondary_muscles ?? null),
      equipment: String(r.equipment) as EquipmentType,
      defaultWeightMode: (r.default_weight_mode === 'per_side' ? 'per_side' : 'total') as WeightMode,
      isCustom: Number(r.is_custom) === 1,
      notes: String(r.notes ?? ''),
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    }));

    const routines: Routine[] = rRows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      splitType: String(r.split_type) as SplitType,
      description: String(r.description ?? ''),
      isActive: Number(r.is_active) === 1,
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    }));

    const routineDays: RoutineDay[] = rdRows.map((r) => ({
      id: String(r.id),
      routineId: String(r.routine_id),
      name: String(r.name),
      dayOrder: Number(r.day_order),
      focusMuscles: safeParseMuscles(r.focus_muscles ?? null),
      estimatedMinutes: Number(r.estimated_minutes),
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    }));

    const routineExercises: RoutineExercise[] = rxRows.map((r) => ({
      id: String(r.id),
      routineDayId: String(r.routine_day_id),
      exerciseId: String(r.exercise_id),
      orderIndex: Number(r.order_index),
      targetSets: Number(r.target_sets),
      repMin: Number(r.rep_min),
      repMax: Number(r.rep_max),
      restSeconds: Number(r.rest_seconds),
      weightMode: (r.weight_mode === 'per_side' ? 'per_side' : 'total') as WeightMode,
      notes: String(r.notes ?? ''),
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    }));

    const workoutSessions: WorkoutSession[] = wsRows.map((r) => ({
      id: String(r.id),
      routineId: r.routine_id ? String(r.routine_id) : null,
      routineDayId: r.routine_day_id ? String(r.routine_day_id) : null,
      title: String(r.title),
      startedAt: String(r.started_at),
      finishedAt: r.finished_at ? String(r.finished_at) : null,
      durationSeconds: Number(r.duration_seconds),
      totalTonnage: Number(r.total_tonnage),
      totalValidSets: Number(r.total_valid_sets),
      notes: String(r.notes ?? ''),
      status: String(r.status) as WorkoutStatus,
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    }));

    const workoutSessionExercises: WorkoutSessionExercise[] = wseRows.map((r) => ({
      id: String(r.id),
      sessionId: String(r.session_id),
      exerciseId: String(r.exercise_id),
      originalExerciseId: r.original_exercise_id ? String(r.original_exercise_id) : null,
      routineExerciseId: r.routine_exercise_id ? String(r.routine_exercise_id) : null,
      orderIndex: Number(r.order_index),
      targetSets: Number(r.target_sets),
      repMin: Number(r.rep_min),
      repMax: Number(r.rep_max),
      restSeconds: Number(r.rest_seconds),
      notes: String(r.notes ?? ''),
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const workoutSets: WorkoutSet[] = setRows.map((r) => ({
      id: String(r.id),
      sessionId: String(r.session_id),
      sessionExerciseId: String(r.session_exercise_id),
      exerciseId: String(r.exercise_id),
      setOrder: Number(r.set_order),
      setType: String(r.set_type) as SetType,
      weight: Number(r.weight),
      weightMode: (r.weight_mode === 'per_side' ? 'per_side' : 'total') as WeightMode,
      effectiveWeight: Number(r.effective_weight),
      reps: Number(r.reps),
      rpe: r.rpe !== null ? Number(r.rpe) : null,
      rir: r.rir !== null ? Number(r.rir) : null,
      completed: Number(r.completed) === 1,
      completedAt: r.completed_at ? String(r.completed_at) : null,
      estimated1rm: Number(r.estimated_1rm),
      volume: Number(r.volume),
      isPrWeight: Number(r.is_pr_weight) === 1,
      isPr1rm: Number(r.is_pr_1rm) === 1,
      isPrVolume: Number(r.is_pr_volume) === 1,
      isPrReps: Number(r.is_pr_reps) === 1,
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const bodyMeasurements: BodyMeasurement[] = bmRows.map((r) => ({
      id: String(r.id),
      measuredAt: String(r.measured_at),
      weightKg: Number(r.weight_kg),
      bodyFatPct: r.body_fat_pct !== null ? Number(r.body_fat_pct) : null,
      armCm: r.arm_cm !== null ? Number(r.arm_cm) : null,
      chestCm: r.chest_cm !== null ? Number(r.chest_cm) : null,
      waistCm: r.waist_cm !== null ? Number(r.waist_cm) : null,
      thighCm: r.thigh_cm !== null ? Number(r.thigh_cm) : null,
      notes: String(r.notes ?? ''),
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    }));

    const cardioSessions: CardioSession[] = csRows.map((r) => ({
      id: String(r.id),
      performedAt: String(r.performed_at),
      modality: String(r.modality) as CardioModality,
      durationMinutes: Number(r.duration_minutes),
      distanceKm: r.distance_km !== null ? Number(r.distance_km) : null,
      intensity: String(r.intensity) as CardioIntensity,
      caloriesEst: r.calories_est !== null ? Number(r.calories_est) : null,
      notes: String(r.notes ?? ''),
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    }));

    // v4 Nutrition & Daily Habits backup
    const npRow = await db.getFirstAsync<RawRecord>(
      `SELECT * FROM nutrition_profiles WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
      [userId]
    );
    const cfRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM custom_foods WHERE user_id = ?`,
      [userId]
    );
    const fmRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM favorite_meals WHERE user_id = ?`,
      [userId]
    );
    const fmiRows = await db.getAllAsync<RawRecord>(
      `SELECT fmi.* FROM favorite_meal_items fmi
       INNER JOIN favorite_meals fm ON fm.id = fmi.favorite_meal_id
       WHERE fm.user_id = ? ORDER BY fmi.sort_order ASC`,
      [userId]
    );
    const mlRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM meal_logs WHERE user_id = ?`,
      [userId]
    );
    const miRows = await db.getAllAsync<RawRecord>(
      `SELECT mi.* FROM meal_items mi
       INNER JOIN meal_logs ml ON ml.id = mi.meal_log_id
       WHERE ml.user_id = ? ORDER BY mi.sort_order ASC`,
      [userId]
    );
    const dhRows = await db.getAllAsync<RawRecord>(
      `SELECT * FROM daily_habit_logs WHERE user_id = ?`,
      [userId]
    );

    const nutritionProfile = npRow
      ? {
          id: String(npRow.id),
          dietGoal: String(npRow.diet_goal) as 'cutting' | 'bulking' | 'maintenance' | 'recomp',
          cyclingEnabled: Number(npRow.cycling_enabled) === 1,
          caloriesTrainingDay: Number(npRow.calories_training_day),
          caloriesRestDay: Number(npRow.calories_rest_day),
          proteinG: Number(npRow.protein_g),
          carbsTrainingG: Number(npRow.carbs_training_g),
          carbsRestG: Number(npRow.carbs_rest_g),
          fatG: Number(npRow.fat_g),
          waterMlTarget: Number(npRow.water_ml_target),
          creatineEnabled: Number(npRow.creatine_enabled) === 1,
          targetWeeklyRateKg: Number(npRow.target_weekly_rate_kg ?? 0),
          syncStatus: String(npRow.sync_status) as SyncStatus,
          createdAt: String(npRow.created_at),
          updatedAt: String(npRow.updated_at),
          deletedAt: npRow.deleted_at ? String(npRow.deleted_at) : null,
        }
      : null;

    const customFoods = cfRows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      normalizedName: String(r.normalized_name),
      brand: String(r.brand ?? ''),
      barcode: r.barcode ? String(r.barcode) : null,
      source: (r.source === 'open_food_facts' ? 'open_food_facts' : 'user') as 'user' | 'open_food_facts',
      kcalPer100g: Number(r.kcal_per_100g),
      proteinPer100g: Number(r.protein_per_100g),
      carbsPer100g: Number(r.carbs_per_100g),
      fatPer100g: Number(r.fat_per_100g),
      defaultServingG: Number(r.default_serving_g),
      defaultServingLabel: String(r.default_serving_label),
      useCount: Number(r.use_count ?? 0),
      syncStatus: String(r.sync_status) as SyncStatus,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    }));

    const favItemsMap = new Map<string, NonNullable<BackupPayload['data']['favoriteMeals']>[number]['items']>();
    for (const r of fmiRows) {
      const fid = String(r.favorite_meal_id);
      const arr = favItemsMap.get(fid) ?? [];
      arr.push({
        id: String(r.id),
        favoriteMealId: fid,
        foodRefType: String(r.food_ref_type) as 'taco' | 'custom' | 'ai_estimated' | 'quick_add' | 'barcode',
        foodRefId: r.food_ref_id ? String(r.food_ref_id) : null,
        foodName: String(r.food_name),
        grams: Number(r.grams),
        servingLabel: String(r.serving_label ?? ''),
        kcal: Number(r.kcal),
        proteinG: Number(r.protein_g),
        carbsG: Number(r.carbs_g),
        fatG: Number(r.fat_g),
        sortOrder: Number(r.sort_order ?? 0),
      });
      favItemsMap.set(fid, arr);
    }

    const favoriteMeals = fmRows.map((r) => {
      const id = String(r.id);
      return {
        id,
        name: String(r.name),
        defaultSlot: String(r.default_slot) as 'cafe' | 'almoco' | 'lanche' | 'jantar' | 'pre_treino' | 'pos_treino' | 'extra',
        totalKcal: Number(r.total_kcal),
        totalProteinG: Number(r.total_protein_g),
        totalCarbsG: Number(r.total_carbs_g),
        totalFatG: Number(r.total_fat_g),
        useCount: Number(r.use_count ?? 0),
        lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
        items: favItemsMap.get(id) ?? [],
        syncStatus: String(r.sync_status) as SyncStatus,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        deletedAt: r.deleted_at ? String(r.deleted_at) : null,
      };
    });

    const mealItemsMap = new Map<string, NonNullable<BackupPayload['data']['mealLogs']>[number]['items']>();
    for (const r of miRows) {
      const mid = String(r.meal_log_id);
      const arr = mealItemsMap.get(mid) ?? [];
      arr.push({
        id: String(r.id),
        mealLogId: mid,
        foodRefType: String(r.food_ref_type) as 'taco' | 'custom' | 'ai_estimated' | 'quick_add' | 'barcode',
        foodRefId: r.food_ref_id ? String(r.food_ref_id) : null,
        foodName: String(r.food_name),
        grams: Number(r.grams),
        servingLabel: String(r.serving_label ?? ''),
        kcal: Number(r.kcal),
        proteinG: Number(r.protein_g),
        carbsG: Number(r.carbs_g),
        fatG: Number(r.fat_g),
        sortOrder: Number(r.sort_order ?? 0),
      });
      mealItemsMap.set(mid, arr);
    }

    const mealLogs = mlRows.map((r) => {
      const id = String(r.id);
      return {
        id,
        loggedDate: String(r.logged_date),
        loggedAt: String(r.logged_at),
        mealSlot: String(r.meal_slot) as 'cafe' | 'almoco' | 'lanche' | 'jantar' | 'pre_treino' | 'pos_treino' | 'extra',
        title: String(r.title),
        source: String(r.source) as 'manual' | 'favorite' | 'clone' | 'quick_add' | 'ai_photo' | 'barcode',
        favoriteMealId: r.favorite_meal_id ? String(r.favorite_meal_id) : null,
        totalKcal: Number(r.total_kcal),
        totalProteinG: Number(r.total_protein_g),
        totalCarbsG: Number(r.total_carbs_g),
        totalFatG: Number(r.total_fat_g),
        photoLocalUri: r.photo_local_uri ? String(r.photo_local_uri) : null,
        aiContextNote: String(r.ai_context_note ?? ''),
        aiConfidence: (r.ai_confidence ? String(r.ai_confidence) : null) as 'high' | 'medium' | 'low' | null,
        portionMultiplier: Number(r.portion_multiplier ?? 1),
        notes: String(r.notes ?? ''),
        items: mealItemsMap.get(id) ?? [],
        syncStatus: String(r.sync_status) as SyncStatus,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        deletedAt: r.deleted_at ? String(r.deleted_at) : null,
      };
    });

    const dailyHabitLogs = dhRows.map((r) => ({
      id: String(r.id),
      logDate: String(r.log_date),
      waterMl: Number(r.water_ml),
      creatineTaken: Number(r.creatine_taken) === 1,
      dayTypeOverride: (r.day_type_override ? String(r.day_type_override) : null) as 'training' | 'rest' | null,
      readinessScore: r.readiness_score !== null ? Number(r.readiness_score) : null,
      notes: String(r.notes ?? ''),
    }));

    return {
      app: 'IronPulse',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: nowIso(),
      data: {
        exercises,
        routines,
        routineDays,
        routineExercises,
        workoutSessions,
        workoutSessionExercises,
        workoutSets,
        bodyMeasurements,
        cardioSessions,
        nutritionProfile,
        customFoods,
        favoriteMeals,
        mealLogs,
        dailyHabitLogs,
      },
    };
  },

  async restoreFromJsonBackup(payload: BackupPayload): Promise<void> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const { data } = payload;

    await db.execAsync('PRAGMA foreign_keys = OFF;');
    try {
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `DELETE FROM workout_sets WHERE session_id IN (SELECT id FROM workout_sessions WHERE user_id = ?)`,
          [userId]
        );
        await db.runAsync(
          `DELETE FROM workout_session_exercises WHERE session_id IN (SELECT id FROM workout_sessions WHERE user_id = ?)`,
          [userId]
        );
        await db.runAsync(`DELETE FROM workout_sessions WHERE user_id = ?`, [userId]);
        await db.runAsync(
          `DELETE FROM routine_exercises WHERE routine_day_id IN (SELECT id FROM routine_days WHERE routine_id IN (SELECT id FROM routines WHERE user_id = ?))`,
          [userId]
        );
        await db.runAsync(
          `DELETE FROM routine_days WHERE routine_id IN (SELECT id FROM routines WHERE user_id = ?)`,
          [userId]
        );
        await db.runAsync(`DELETE FROM routines WHERE user_id = ?`, [userId]);
        await db.runAsync(`DELETE FROM body_measurements WHERE user_id = ?`, [userId]);
        await db.runAsync(`DELETE FROM cardio_sessions WHERE user_id = ?`, [userId]);
        await db.runAsync(`DELETE FROM exercises WHERE user_id = ?`, [userId]);

        for (const e of data.exercises) {
          await db.runAsync(
            `INSERT OR REPLACE INTO exercises (
              id, user_id, name, muscle_group, secondary_muscles, equipment, default_weight_mode,
              is_custom, notes, sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              e.id,
              e.isCustom ? userId : null,
              e.name,
              e.muscleGroup,
              JSON.stringify(e.secondaryMuscles),
              e.equipment,
              e.defaultWeightMode,
              e.isCustom ? 1 : 0,
              e.notes,
              e.syncStatus,
              e.createdAt,
              e.updatedAt,
              e.deletedAt,
            ]
          );
        }

        for (const r of data.routines) {
          await db.runAsync(
            `INSERT OR REPLACE INTO routines (
              id, user_id, name, split_type, description, is_active, sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              r.id,
              userId,
              r.name,
              r.splitType,
              r.description,
              r.isActive ? 1 : 0,
              r.syncStatus,
              r.createdAt,
              r.updatedAt,
              r.deletedAt,
            ]
          );
        }

        for (const d of data.routineDays) {
          await db.runAsync(
            `INSERT OR REPLACE INTO routine_days (
              id, routine_id, name, day_order, focus_muscles, estimated_minutes,
              sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              d.id,
              d.routineId,
              d.name,
              d.dayOrder,
              JSON.stringify(d.focusMuscles),
              d.estimatedMinutes,
              d.syncStatus,
              d.createdAt,
              d.updatedAt,
              d.deletedAt,
            ]
          );
        }

        for (const rx of data.routineExercises) {
          await db.runAsync(
            `INSERT OR REPLACE INTO routine_exercises (
              id, routine_day_id, exercise_id, order_index, target_sets, rep_min, rep_max,
              rest_seconds, weight_mode, notes, sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              rx.id,
              rx.routineDayId,
              rx.exerciseId,
              rx.orderIndex,
              rx.targetSets,
              rx.repMin,
              rx.repMax,
              rx.restSeconds,
              rx.weightMode,
              rx.notes,
              rx.syncStatus,
              rx.createdAt,
              rx.updatedAt,
              rx.deletedAt,
            ]
          );
        }

        for (const ws of data.workoutSessions) {
          await db.runAsync(
            `INSERT OR REPLACE INTO workout_sessions (
              id, user_id, routine_id, routine_day_id, title, started_at, finished_at,
              duration_seconds, total_tonnage, total_valid_sets, notes, status,
              sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              ws.id,
              userId,
              ws.routineId,
              ws.routineDayId,
              ws.title,
              ws.startedAt,
              ws.finishedAt,
              ws.durationSeconds,
              ws.totalTonnage,
              ws.totalValidSets,
              ws.notes,
              ws.status,
              ws.syncStatus,
              ws.createdAt,
              ws.updatedAt,
              ws.deletedAt,
            ]
          );
        }

        for (const wse of data.workoutSessionExercises) {
          await db.runAsync(
            `INSERT OR REPLACE INTO workout_session_exercises (
              id, session_id, exercise_id, original_exercise_id, routine_exercise_id,
              order_index, target_sets, rep_min, rep_max, rest_seconds, notes,
              sync_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              wse.id,
              wse.sessionId,
              wse.exerciseId,
              wse.originalExerciseId,
              wse.routineExerciseId,
              wse.orderIndex,
              wse.targetSets,
              wse.repMin,
              wse.repMax,
              wse.restSeconds,
              wse.notes,
              wse.syncStatus,
              wse.createdAt,
              wse.updatedAt,
            ]
          );
        }

        for (const s of data.workoutSets) {
          await db.runAsync(
            `INSERT OR REPLACE INTO workout_sets (
              id, session_id, session_exercise_id, exercise_id, set_order, set_type,
              weight, weight_mode, effective_weight, reps, rpe, rir, completed, completed_at,
              estimated_1rm, volume, is_pr_weight, is_pr_1rm, is_pr_volume, is_pr_reps,
              sync_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              s.id,
              s.sessionId,
              s.sessionExerciseId,
              s.exerciseId,
              s.setOrder,
              s.setType,
              s.weight,
              s.weightMode,
              s.effectiveWeight,
              s.reps,
              s.rpe,
              s.rir,
              s.completed ? 1 : 0,
              s.completedAt,
              s.estimated1rm,
              s.volume,
              s.isPrWeight ? 1 : 0,
              s.isPr1rm ? 1 : 0,
              s.isPrVolume ? 1 : 0,
              s.isPrReps ? 1 : 0,
              s.syncStatus,
              s.createdAt,
              s.updatedAt,
            ]
          );
        }

        for (const bm of data.bodyMeasurements) {
          await db.runAsync(
            `INSERT OR REPLACE INTO body_measurements (
              id, user_id, measured_at, weight_kg, body_fat_pct, arm_cm, chest_cm, waist_cm, thigh_cm,
              notes, sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              bm.id,
              userId,
              bm.measuredAt,
              bm.weightKg,
              bm.bodyFatPct,
              bm.armCm,
              bm.chestCm,
              bm.waistCm,
              bm.thighCm,
              bm.notes,
              bm.syncStatus,
              bm.createdAt,
              bm.updatedAt,
              bm.deletedAt,
            ]
          );
        }

        for (const c of data.cardioSessions) {
          await db.runAsync(
            `INSERT OR REPLACE INTO cardio_sessions (
              id, user_id, performed_at, modality, duration_minutes, distance_km, intensity,
              calories_est, notes, sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
            [
              c.id,
              userId,
              c.performedAt,
              c.modality,
              c.durationMinutes,
              c.distanceKm,
              c.intensity,
              c.caloriesEst,
              c.notes,
              c.createdAt,
              c.updatedAt,
              c.deletedAt,
            ]
          );
        }

        // Restore optional v4 nutrition & habits if present in backup
        if (
          data.nutritionProfile !== undefined ||
          data.customFoods ||
          data.favoriteMeals ||
          data.mealLogs ||
          data.dailyHabitLogs
        ) {
          await db.runAsync(
            `DELETE FROM meal_items WHERE meal_log_id IN (SELECT id FROM meal_logs WHERE user_id = ?)`,
            [userId]
          );
          await db.runAsync(`DELETE FROM meal_logs WHERE user_id = ?`, [userId]);
          await db.runAsync(
            `DELETE FROM favorite_meal_items WHERE favorite_meal_id IN (SELECT id FROM favorite_meals WHERE user_id = ?)`,
            [userId]
          );
          await db.runAsync(`DELETE FROM favorite_meals WHERE user_id = ?`, [userId]);
          await db.runAsync(`DELETE FROM custom_foods WHERE user_id = ?`, [userId]);
          await db.runAsync(`DELETE FROM nutrition_profiles WHERE user_id = ?`, [userId]);
          await db.runAsync(`DELETE FROM daily_habit_logs WHERE user_id = ?`, [userId]);
        }

        if (data.nutritionProfile) {
          const np = data.nutritionProfile;
          await db.runAsync(
            `INSERT OR REPLACE INTO nutrition_profiles (
              id, user_id, diet_goal, cycling_enabled, calories_training_day, calories_rest_day,
              protein_g, carbs_training_g, carbs_rest_g, fat_g, water_ml_target, creatine_enabled,
              target_weekly_rate_kg, sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
            [
              np.id,
              userId,
              np.dietGoal,
              np.cyclingEnabled ? 1 : 0,
              np.caloriesTrainingDay,
              np.caloriesRestDay,
              np.proteinG,
              np.carbsTrainingG,
              np.carbsRestG,
              np.fatG,
              np.waterMlTarget,
              np.creatineEnabled ? 1 : 0,
              np.targetWeeklyRateKg,
              np.createdAt,
              np.updatedAt,
              np.deletedAt,
            ]
          );
        }

        for (const cf of data.customFoods ?? []) {
          await db.runAsync(
            `INSERT OR REPLACE INTO custom_foods (
              id, user_id, name, normalized_name, brand, barcode, source,
              kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g,
              default_serving_g, default_serving_label, use_count,
              sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
            [
              cf.id,
              userId,
              cf.name,
              cf.normalizedName,
              cf.brand,
              cf.barcode,
              cf.source,
              cf.kcalPer100g,
              cf.proteinPer100g,
              cf.carbsPer100g,
              cf.fatPer100g,
              cf.defaultServingG,
              cf.defaultServingLabel,
              cf.useCount,
              cf.createdAt,
              cf.updatedAt,
              cf.deletedAt,
            ]
          );
        }

        for (const fm of data.favoriteMeals ?? []) {
          await db.runAsync(
            `INSERT OR REPLACE INTO favorite_meals (
              id, user_id, name, default_slot, total_kcal, total_protein_g,
              total_carbs_g, total_fat_g, use_count, last_used_at,
              sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
            [
              fm.id,
              userId,
              fm.name,
              fm.defaultSlot,
              fm.totalKcal,
              fm.totalProteinG,
              fm.totalCarbsG,
              fm.totalFatG,
              fm.useCount,
              fm.lastUsedAt,
              fm.createdAt,
              fm.updatedAt,
              fm.deletedAt,
            ]
          );
          for (const it of fm.items) {
            await db.runAsync(
              `INSERT OR REPLACE INTO favorite_meal_items (
                id, favorite_meal_id, food_ref_type, food_ref_id, food_name,
                grams, serving_label, kcal, protein_g, carbs_g, fat_g, sort_order
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                it.id,
                fm.id,
                it.foodRefType,
                it.foodRefId,
                it.foodName,
                it.grams,
                it.servingLabel,
                it.kcal,
                it.proteinG,
                it.carbsG,
                it.fatG,
                it.sortOrder,
              ]
            );
          }
        }

        for (const ml of data.mealLogs ?? []) {
          await db.runAsync(
            `INSERT OR REPLACE INTO meal_logs (
              id, user_id, logged_date, logged_at, meal_slot, title, source, favorite_meal_id,
              total_kcal, total_protein_g, total_carbs_g, total_fat_g,
              photo_local_uri, ai_context_note, ai_confidence, portion_multiplier, notes,
              sync_status, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
            [
              ml.id,
              userId,
              ml.loggedDate,
              ml.loggedAt,
              ml.mealSlot,
              ml.title,
              ml.source,
              ml.favoriteMealId,
              ml.totalKcal,
              ml.totalProteinG,
              ml.totalCarbsG,
              ml.totalFatG,
              ml.photoLocalUri,
              ml.aiContextNote,
              ml.aiConfidence,
              ml.portionMultiplier,
              ml.notes,
              ml.createdAt,
              ml.updatedAt,
              ml.deletedAt,
            ]
          );
          for (const it of ml.items) {
            await db.runAsync(
              `INSERT OR REPLACE INTO meal_items (
                id, meal_log_id, food_ref_type, food_ref_id, food_name, grams, serving_label,
                kcal, protein_g, carbs_g, fat_g, sort_order, sync_status, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
              [
                it.id,
                ml.id,
                it.foodRefType,
                it.foodRefId,
                it.foodName,
                it.grams,
                it.servingLabel,
                it.kcal,
                it.proteinG,
                it.carbsG,
                it.fatG,
                it.sortOrder,
                ml.createdAt,
                ml.updatedAt,
              ]
            );
          }
        }

        const ts = nowIso();
        for (const dh of data.dailyHabitLogs ?? []) {
          await db.runAsync(
            `INSERT OR REPLACE INTO daily_habit_logs (
              id, user_id, log_date, water_ml, creatine_taken, day_type_override,
              readiness_score, notes, sync_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
            [
              dh.id,
              userId,
              dh.logDate,
              dh.waterMl,
              dh.creatineTaken ? 1 : 0,
              dh.dayTypeOverride,
              dh.readinessScore,
              dh.notes,
              ts,
              ts,
            ]
          );
        }

        await db.runAsync(
          `INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('seeded_at', ?)`,
          [ts]
        );
      });
    } finally {
      await db.execAsync('PRAGMA foreign_keys = ON;');
    }
  },
};
