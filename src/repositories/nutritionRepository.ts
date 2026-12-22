import {
  getTacoFoodById,
  normalizeSearchText,
  searchTacoFoods,
} from '../data/tacoFoods';
import { getActiveUserId, getDatabase } from '../database';
import type {
  CreateCustomFoodInput,
  CreateMealLogInput,
  CustomFood,
  DailyHabitLog,
  DailyNutritionSummary,
  DayTypeOverride,
  DietGoal,
  FavoriteMeal,
  FavoriteMealItem,
  FoodRefType,
  MealItem,
  MealLog,
  MealSlot,
  MealSource,
  NutritionProfile,
  SyncStatus,
  UnifiedFoodSearchResult,
  UpdateNutritionProfileInput,
} from '../types';
import { generateId, nowIso, round2 } from '../utils';

interface NutritionProfileRow {
  id: string;
  user_id: string;
  diet_goal: string;
  cycling_enabled: number;
  calories_training_day: number;
  calories_rest_day: number;
  protein_g: number;
  carbs_training_g: number;
  carbs_rest_g: number;
  fat_g: number;
  water_ml_target: number;
  creatine_enabled: number;
  target_weekly_rate_kg: number;
  sync_status: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface CustomFoodRow {
  id: string;
  name: string;
  normalized_name: string;
  brand: string;
  barcode: string | null;
  source: string;
  kcal_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  default_serving_g: number;
  default_serving_label: string;
  use_count: number;
  sync_status: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface MealLogRow {
  id: string;
  logged_date: string;
  logged_at: string;
  meal_slot: string;
  title: string;
  source: string;
  favorite_meal_id: string | null;
  total_kcal: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  photo_local_uri: string | null;
  ai_context_note: string;
  ai_confidence: string | null;
  portion_multiplier: number;
  notes: string;
  sync_status: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface MealItemRow {
  id: string;
  meal_log_id: string;
  food_ref_type: string;
  food_ref_id: string | null;
  food_name: string;
  grams: number;
  serving_label: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  sort_order: number;
}

interface FavoriteMealRow {
  id: string;
  name: string;
  default_slot: string;
  total_kcal: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  use_count: number;
  last_used_at: string | null;
  sync_status: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface FavoriteMealItemRow {
  id: string;
  favorite_meal_id: string;
  food_ref_type: string;
  food_ref_id: string | null;
  food_name: string;
  grams: number;
  serving_label: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  sort_order: number;
}

interface DailyHabitRow {
  id: string;
  log_date: string;
  water_ml: number;
  creatine_taken: number;
  day_type_override: string | null;
  readiness_score: number | null;
  notes: string;
}

function mapProfile(row: NutritionProfileRow): NutritionProfile {
  return {
    id: row.id,
    dietGoal: row.diet_goal as DietGoal,
    cyclingEnabled: row.cycling_enabled === 1,
    caloriesTrainingDay: row.calories_training_day,
    caloriesRestDay: row.calories_rest_day,
    proteinG: row.protein_g,
    carbsTrainingG: row.carbs_training_g,
    carbsRestG: row.carbs_rest_g,
    fatG: row.fat_g,
    waterMlTarget: row.water_ml_target,
    creatineEnabled: row.creatine_enabled === 1,
    targetWeeklyRateKg: row.target_weekly_rate_kg,
    syncStatus: row.sync_status as SyncStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapCustomFood(row: CustomFoodRow): CustomFood {
  return {
    id: row.id,
    name: row.name,
    normalizedName: row.normalized_name,
    brand: row.brand,
    barcode: row.barcode,
    source: row.source === 'open_food_facts' ? 'open_food_facts' : 'user',
    kcalPer100g: row.kcal_per_100g,
    proteinPer100g: row.protein_per_100g,
    carbsPer100g: row.carbs_per_100g,
    fatPer100g: row.fat_per_100g,
    defaultServingG: row.default_serving_g,
    defaultServingLabel: row.default_serving_label,
    useCount: row.use_count,
    syncStatus: row.sync_status as SyncStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapMealItem(row: MealItemRow): MealItem {
  return {
    id: row.id,
    mealLogId: row.meal_log_id,
    foodRefType: row.food_ref_type as FoodRefType,
    foodRefId: row.food_ref_id,
    foodName: row.food_name,
    grams: row.grams,
    servingLabel: row.serving_label,
    kcal: row.kcal,
    proteinG: row.protein_g,
    carbsG: row.carbs_g,
    fatG: row.fat_g,
    sortOrder: row.sort_order,
  };
}

function mapFavoriteItem(row: FavoriteMealItemRow): FavoriteMealItem {
  return {
    id: row.id,
    favoriteMealId: row.favorite_meal_id,
    foodRefType: row.food_ref_type as FoodRefType,
    foodRefId: row.food_ref_id,
    foodName: row.food_name,
    grams: row.grams,
    servingLabel: row.serving_label,
    kcal: row.kcal,
    proteinG: row.protein_g,
    carbsG: row.carbs_g,
    fatG: row.fat_g,
    sortOrder: row.sort_order,
  };
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = new Date(`${dateKey}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const nutritionRepository = {
  async getOrCreateProfile(): Promise<NutritionProfile> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const existing = await db.getFirstAsync<NutritionProfileRow>(
      `SELECT * FROM nutrition_profiles WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
      [userId]
    );
    if (existing) {
      return mapProfile(existing);
    }

    const id = generateId();
    const ts = nowIso();
    await db.runAsync(
      `INSERT INTO nutrition_profiles (
        id, user_id, diet_goal, cycling_enabled, calories_training_day, calories_rest_day,
        protein_g, carbs_training_g, carbs_rest_g, fat_g, water_ml_target, creatine_enabled,
        target_weekly_rate_kg, sync_status, created_at, updated_at, deleted_at
      ) VALUES (?, ?, 'maintenance', 0, 2400, 2200, 160, 280, 230, 70, 3000, 1, 0, 'pending', ?, ?, NULL)`,
      [id, userId, ts, ts]
    );

    const created = await db.getFirstAsync<NutritionProfileRow>(
      `SELECT * FROM nutrition_profiles WHERE id = ?`,
      [id]
    );
    if (!created) {
      throw new Error('Falha ao criar perfil nutricional.');
    }
    return mapProfile(created);
  },

  async updateProfile(input: UpdateNutritionProfileInput): Promise<NutritionProfile> {
    const db = await getDatabase();
    const current = await this.getOrCreateProfile();
    const ts = nowIso();

    await db.runAsync(
      `UPDATE nutrition_profiles
       SET diet_goal = ?,
           cycling_enabled = ?,
           calories_training_day = ?,
           calories_rest_day = ?,
           protein_g = ?,
           carbs_training_g = ?,
           carbs_rest_g = ?,
           fat_g = ?,
           water_ml_target = ?,
           creatine_enabled = ?,
           target_weekly_rate_kg = ?,
           sync_status = 'pending',
           updated_at = ?
       WHERE id = ?`,
      [
        input.dietGoal,
        input.cyclingEnabled ? 1 : 0,
        Math.round(input.caloriesTrainingDay),
        Math.round(input.caloriesRestDay),
        Math.round(input.proteinG),
        Math.round(input.carbsTrainingG),
        Math.round(input.carbsRestG),
        Math.round(input.fatG),
        Math.round(input.waterMlTarget),
        input.creatineEnabled ? 1 : 0,
        input.targetWeeklyRateKg ?? current.targetWeeklyRateKg,
        ts,
        current.id,
      ]
    );

    return this.getOrCreateProfile();
  },

  async listCustomFoods(): Promise<CustomFood[]> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const rows = await db.getAllAsync<CustomFoodRow>(
      `SELECT * FROM custom_foods
       WHERE user_id = ? AND deleted_at IS NULL
       ORDER BY use_count DESC, name ASC`,
      [userId]
    );
    return rows.map(mapCustomFood);
  },

  async createCustomFood(input: CreateCustomFoodInput): Promise<CustomFood> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const id = generateId();
    const ts = nowIso();
    const cleanName = input.name.trim();
    const normalized = normalizeSearchText(cleanName);
    const defaultServingG = input.defaultServingG ?? 100;
    const defaultServingLabel =
      input.defaultServingLabel?.trim() || `${defaultServingG}g`;

    await db.runAsync(
      `INSERT INTO custom_foods (
        id, user_id, name, normalized_name, brand, barcode, source,
        kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g,
        default_serving_g, default_serving_label, use_count,
        sync_status, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?, ?, NULL)`,
      [
        id,
        userId,
        cleanName,
        normalized,
        input.brand?.trim() ?? '',
        input.barcode ?? null,
        input.source ?? 'user',
        round2(input.kcalPer100g),
        round2(input.proteinPer100g),
        round2(input.carbsPer100g),
        round2(input.fatPer100g),
        round2(defaultServingG),
        defaultServingLabel,
        ts,
        ts,
      ]
    );

    const row = await db.getFirstAsync<CustomFoodRow>(
      `SELECT * FROM custom_foods WHERE id = ?`,
      [id]
    );
    if (!row) throw new Error('Falha ao salvar alimento personalizado.');
    return mapCustomFood(row);
  },

  async searchFoods(query: string, limit = 30): Promise<UnifiedFoodSearchResult[]> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const norm = normalizeSearchText(query);

    const [customFoods, recentRows] = await Promise.all([
      this.listCustomFoods(),
      db.getAllAsync<{
        food_ref_type: string;
        food_ref_id: string | null;
        cnt: number;
      }>(
        `SELECT mi.food_ref_type, mi.food_ref_id, COUNT(*) AS cnt
         FROM meal_items mi
         INNER JOIN meal_logs ml ON ml.id = mi.meal_log_id
         WHERE ml.user_id = ? AND ml.deleted_at IS NULL AND mi.food_ref_id IS NOT NULL
         GROUP BY mi.food_ref_type, mi.food_ref_id
         ORDER BY cnt DESC
         LIMIT 12`,
        [userId]
      ),
    ]);

    const recentIds = new Set(recentRows.map((r) => `${r.food_ref_type}:${r.food_ref_id}`));
    const results: UnifiedFoodSearchResult[] = [];
    const seen = new Set<string>();

    // 1. Surface recently logged foods first when query is empty
    if (!norm) {
      for (const r of recentRows) {
        if (!r.food_ref_id) continue;
        const key = `${r.food_ref_type}:${r.food_ref_id}`;
        if (seen.has(key)) continue;

        if (r.food_ref_type === 'taco') {
          const taco = getTacoFoodById(r.food_ref_id);
          if (taco) {
            seen.add(key);
            results.push({
              refType: 'taco',
              refId: taco.id,
              name: taco.name,
              subtitle: `Recente • ${taco.category}`,
              kcalPer100g: taco.kcalPer100g,
              proteinPer100g: taco.proteinPer100g,
              carbsPer100g: taco.carbsPer100g,
              fatPer100g: taco.fatPer100g,
              servings: taco.servings,
              isRecent: true,
            });
          }
        } else if (r.food_ref_type === 'custom') {
          const cf = customFoods.find((c) => c.id === r.food_ref_id);
          if (cf) {
            seen.add(key);
            results.push({
              refType: 'custom',
              refId: cf.id,
              name: cf.name,
              subtitle: cf.brand ? `Recente • ${cf.brand}` : 'Recente • Meu alimento',
              kcalPer100g: cf.kcalPer100g,
              proteinPer100g: cf.proteinPer100g,
              carbsPer100g: cf.carbsPer100g,
              fatPer100g: cf.fatPer100g,
              servings: [
                { label: cf.defaultServingLabel, grams: cf.defaultServingG },
                { label: '100g', grams: 100 },
              ],
              isRecent: true,
            });
          }
        }
      }
    }

    // 2. Matching custom foods
    const tokens = norm ? norm.split(' ').filter(Boolean) : [];
    for (const cf of customFoods) {
      const key = `custom:${cf.id}`;
      if (seen.has(key)) continue;
      if (
        !norm ||
        tokens.every((t) => cf.normalizedName.includes(t) || normalizeSearchText(cf.brand).includes(t))
      ) {
        seen.add(key);
        results.push({
          refType: 'custom',
          refId: cf.id,
          name: cf.name,
          subtitle: cf.brand ? `Meu alimento • ${cf.brand}` : 'Meu alimento',
          kcalPer100g: cf.kcalPer100g,
          proteinPer100g: cf.proteinPer100g,
          carbsPer100g: cf.carbsPer100g,
          fatPer100g: cf.fatPer100g,
          servings: [
            { label: cf.defaultServingLabel, grams: cf.defaultServingG },
            { label: '100g', grams: 100 },
          ],
          isRecent: recentIds.has(key),
        });
      }
    }

    // 3. Matching offline TACO catalog
    const tacoMatches = searchTacoFoods(query, limit);
    for (const taco of tacoMatches) {
      const key = `taco:${taco.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        refType: 'taco',
        refId: taco.id,
        name: taco.name,
        subtitle: `TACO • ${taco.category}`,
        kcalPer100g: taco.kcalPer100g,
        proteinPer100g: taco.proteinPer100g,
        carbsPer100g: taco.carbsPer100g,
        fatPer100g: taco.fatPer100g,
        servings: taco.servings,
        isRecent: recentIds.has(key),
      });
    }

    return results.slice(0, limit);
  },

  async createMeal(input: CreateMealLogInput): Promise<MealLog> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const mealId = generateId();
    const ts = nowIso();

    const totalKcal = Math.round(input.items.reduce((s, i) => s + i.kcal, 0));
    const totalProteinG = round2(input.items.reduce((s, i) => s + i.proteinG, 0));
    const totalCarbsG = round2(input.items.reduce((s, i) => s + i.carbsG, 0));
    const totalFatG = round2(input.items.reduce((s, i) => s + i.fatG, 0));

    const createdItems: MealItem[] = [];

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO meal_logs (
          id, user_id, logged_date, logged_at, meal_slot, title, source, favorite_meal_id,
          total_kcal, total_protein_g, total_carbs_g, total_fat_g,
          photo_local_uri, ai_context_note, ai_confidence, portion_multiplier, notes,
          sync_status, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, NULL)`,
        [
          mealId,
          userId,
          input.loggedDate,
          ts,
          input.mealSlot,
          input.title.trim() || 'Refeição',
          input.source,
          input.favoriteMealId ?? null,
          totalKcal,
          totalProteinG,
          totalCarbsG,
          totalFatG,
          input.photoLocalUri ?? null,
          input.aiContextNote ?? '',
          input.aiConfidence ?? null,
          input.portionMultiplier ?? 1.0,
          input.notes?.trim() ?? '',
          ts,
          ts,
        ]
      );

      for (let idx = 0; idx < input.items.length; idx += 1) {
        const it = input.items[idx]!;
        const itemId = generateId();
        await db.runAsync(
          `INSERT INTO meal_items (
            id, meal_log_id, food_ref_type, food_ref_id, food_name, grams, serving_label,
            kcal, protein_g, carbs_g, fat_g, sort_order, sync_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
          [
            itemId,
            mealId,
            it.foodRefType,
            it.foodRefId ?? null,
            it.foodName,
            round2(it.grams),
            it.servingLabel ?? `${Math.round(it.grams)}g`,
            Math.round(it.kcal),
            round2(it.proteinG),
            round2(it.carbsG),
            round2(it.fatG),
            idx,
            ts,
            ts,
          ]
        );

        if (it.foodRefType === 'custom' && it.foodRefId) {
          await db.runAsync(
            `UPDATE custom_foods SET use_count = use_count + 1, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
            [ts, it.foodRefId]
          );
        }

        createdItems.push({
          id: itemId,
          mealLogId: mealId,
          foodRefType: it.foodRefType,
          foodRefId: it.foodRefId ?? null,
          foodName: it.foodName,
          grams: round2(it.grams),
          servingLabel: it.servingLabel ?? `${Math.round(it.grams)}g`,
          kcal: Math.round(it.kcal),
          proteinG: round2(it.proteinG),
          carbsG: round2(it.carbsG),
          fatG: round2(it.fatG),
          sortOrder: idx,
        });
      }
    });

    return {
      id: mealId,
      loggedDate: input.loggedDate,
      loggedAt: ts,
      mealSlot: input.mealSlot,
      title: input.title.trim() || 'Refeição',
      source: input.source,
      favoriteMealId: input.favoriteMealId ?? null,
      totalKcal,
      totalProteinG,
      totalCarbsG,
      totalFatG,
      photoLocalUri: input.photoLocalUri ?? null,
      aiContextNote: input.aiContextNote ?? '',
      aiConfidence: input.aiConfidence ?? null,
      portionMultiplier: input.portionMultiplier ?? 1.0,
      notes: input.notes?.trim() ?? '',
      items: createdItems,
      syncStatus: 'pending',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
  },

  async quickAddMeal(params: {
    loggedDate: string;
    mealSlot: MealSlot;
    title: string;
    kcal: number;
    proteinG: number;
    carbsG?: number;
    fatG?: number;
  }): Promise<MealLog> {
    const kcal = Math.max(0, Math.round(params.kcal));
    const proteinG = Math.max(0, round2(params.proteinG));
    const carbsG = Math.max(0, round2(params.carbsG ?? 0));
    const fatG = Math.max(0, round2(params.fatG ?? 0));
    const cleanTitle = params.title.trim() || 'Quick Add';

    return this.createMeal({
      loggedDate: params.loggedDate,
      mealSlot: params.mealSlot,
      title: cleanTitle,
      source: 'quick_add',
      items: [
        {
          foodRefType: 'quick_add',
          foodName: cleanTitle,
          grams: 0,
          servingLabel: 'Registro rápido',
          kcal,
          proteinG,
          carbsG,
          fatG,
        },
      ],
    });
  },

  async deleteMeal(mealId: string): Promise<void> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE meal_logs SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND user_id = ?`,
      [ts, ts, mealId, userId]
    );
  },

  async listMealsForDate(dateKey: string): Promise<MealLog[]> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const mealRows = await db.getAllAsync<MealLogRow>(
      `SELECT * FROM meal_logs
       WHERE user_id = ? AND logged_date = ? AND deleted_at IS NULL
       ORDER BY logged_at ASC`,
      [userId, dateKey]
    );

    if (mealRows.length === 0) return [];

    const mealIds = mealRows.map((m) => m.id);
    const placeholders = mealIds.map(() => '?').join(', ');
    const itemRows = await db.getAllAsync<MealItemRow>(
      `SELECT * FROM meal_items WHERE meal_log_id IN (${placeholders}) ORDER BY sort_order ASC`,
      mealIds
    );

    const itemsByMeal = new Map<string, MealItem[]>();
    for (const row of itemRows) {
      const list = itemsByMeal.get(row.meal_log_id) ?? [];
      list.push(mapMealItem(row));
      itemsByMeal.set(row.meal_log_id, list);
    }

    return mealRows.map((row) => ({
      id: row.id,
      loggedDate: row.logged_date,
      loggedAt: row.logged_at,
      mealSlot: row.meal_slot as MealSlot,
      title: row.title,
      source: row.source as MealSource,
      favoriteMealId: row.favorite_meal_id,
      totalKcal: row.total_kcal,
      totalProteinG: row.total_protein_g,
      totalCarbsG: row.total_carbs_g,
      totalFatG: row.total_fat_g,
      photoLocalUri: row.photo_local_uri,
      aiContextNote: row.ai_context_note,
      aiConfidence: (row.ai_confidence as 'high' | 'medium' | 'low' | null) ?? null,
      portionMultiplier: row.portion_multiplier,
      notes: row.notes,
      items: itemsByMeal.get(row.id) ?? [],
      syncStatus: row.sync_status as SyncStatus,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  },

  async listFavorites(): Promise<FavoriteMeal[]> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const rows = await db.getAllAsync<FavoriteMealRow>(
      `SELECT * FROM favorite_meals
       WHERE user_id = ? AND deleted_at IS NULL
       ORDER BY use_count DESC, updated_at DESC`,
      [userId]
    );
    if (rows.length === 0) return [];

    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(', ');
    const itemRows = await db.getAllAsync<FavoriteMealItemRow>(
      `SELECT * FROM favorite_meal_items WHERE favorite_meal_id IN (${placeholders}) ORDER BY sort_order ASC`,
      ids
    );

    const itemsByFav = new Map<string, FavoriteMealItem[]>();
    for (const r of itemRows) {
      const list = itemsByFav.get(r.favorite_meal_id) ?? [];
      list.push(mapFavoriteItem(r));
      itemsByFav.set(r.favorite_meal_id, list);
    }

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      defaultSlot: row.default_slot as MealSlot,
      totalKcal: row.total_kcal,
      totalProteinG: row.total_protein_g,
      totalCarbsG: row.total_carbs_g,
      totalFatG: row.total_fat_g,
      useCount: row.use_count,
      lastUsedAt: row.last_used_at,
      items: itemsByFav.get(row.id) ?? [],
      syncStatus: row.sync_status as SyncStatus,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  },

  async saveMealAsFavorite(meal: MealLog, customName?: string): Promise<FavoriteMeal> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const favId = generateId();
    const ts = nowIso();
    const name = customName?.trim() || meal.title;

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO favorite_meals (
          id, user_id, name, default_slot, total_kcal, total_protein_g,
          total_carbs_g, total_fat_g, use_count, last_used_at,
          sync_status, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'pending', ?, ?, NULL)`,
        [
          favId,
          userId,
          name,
          meal.mealSlot,
          meal.totalKcal,
          meal.totalProteinG,
          meal.totalCarbsG,
          meal.totalFatG,
          ts,
          ts,
          ts,
        ]
      );

      for (let i = 0; i < meal.items.length; i += 1) {
        const it = meal.items[i]!;
        await db.runAsync(
          `INSERT INTO favorite_meal_items (
            id, favorite_meal_id, food_ref_type, food_ref_id, food_name,
            grams, serving_label, kcal, protein_g, carbs_g, fat_g, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            generateId(),
            favId,
            it.foodRefType,
            it.foodRefId,
            it.foodName,
            it.grams,
            it.servingLabel,
            it.kcal,
            it.proteinG,
            it.carbsG,
            it.fatG,
            i,
          ]
        );
      }
    });

    const all = await this.listFavorites();
    const found = all.find((f) => f.id === favId);
    if (!found) throw new Error('Falha ao salvar refeição favorita.');
    return found;
  },

  async logFavoriteMeal(
    favoriteId: string,
    loggedDate: string,
    overrideSlot?: MealSlot
  ): Promise<MealLog | null> {
    const favs = await this.listFavorites();
    const fav = favs.find((f) => f.id === favoriteId);
    if (!fav) return null;

    const created = await this.createMeal({
      loggedDate,
      mealSlot: overrideSlot ?? fav.defaultSlot,
      title: fav.name,
      source: 'favorite',
      favoriteMealId: fav.id,
      items: fav.items.map((it) => ({
        foodRefType: it.foodRefType,
        foodRefId: it.foodRefId,
        foodName: it.foodName,
        grams: it.grams,
        servingLabel: it.servingLabel,
        kcal: it.kcal,
        proteinG: it.proteinG,
        carbsG: it.carbsG,
        fatG: it.fatG,
      })),
    });

    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE favorite_meals
       SET use_count = use_count + 1, last_used_at = ?, updated_at = ?, sync_status = 'pending'
       WHERE id = ?`,
      [ts, ts, fav.id]
    );

    return created;
  },

  async deleteFavorite(favoriteId: string): Promise<void> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE favorite_meals SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND user_id = ?`,
      [ts, ts, favoriteId, userId]
    );
  },

  async clonePreviousDayMeals(targetDate: string, slot?: MealSlot): Promise<number> {
    const prevDate = shiftDateKey(targetDate, -1);
    const prevMeals = await this.listMealsForDate(prevDate);
    const toClone = slot ? prevMeals.filter((m) => m.mealSlot === slot) : prevMeals;
    if (toClone.length === 0) return 0;

    for (const m of toClone) {
      await this.createMeal({
        loggedDate: targetDate,
        mealSlot: m.mealSlot,
        title: m.title,
        source: 'clone',
        items: m.items.map((it) => ({
          foodRefType: it.foodRefType,
          foodRefId: it.foodRefId,
          foodName: it.foodName,
          grams: it.grams,
          servingLabel: it.servingLabel,
          kcal: it.kcal,
          proteinG: it.proteinG,
          carbsG: it.carbsG,
          fatG: it.fatG,
        })),
      });
    }

    return toClone.length;
  },

  async getOrCreateHabit(logDate: string): Promise<DailyHabitLog> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const row = await db.getFirstAsync<DailyHabitRow>(
      `SELECT id, log_date, water_ml, creatine_taken, day_type_override, readiness_score, notes
       FROM daily_habit_logs WHERE user_id = ? AND log_date = ?`,
      [userId, logDate]
    );
    if (row) {
      return {
        id: row.id,
        logDate: row.log_date,
        waterMl: row.water_ml,
        creatineTaken: row.creatine_taken === 1,
        dayTypeOverride: (row.day_type_override as DayTypeOverride) ?? null,
        readinessScore: row.readiness_score,
        notes: row.notes,
      };
    }

    const id = generateId();
    const ts = nowIso();
    await db.runAsync(
      `INSERT INTO daily_habit_logs (
        id, user_id, log_date, water_ml, creatine_taken, day_type_override,
        readiness_score, notes, sync_status, created_at, updated_at
      ) VALUES (?, ?, ?, 0, 0, NULL, NULL, '', 'pending', ?, ?)`,
      [id, userId, logDate, ts, ts]
    );

    return {
      id,
      logDate,
      waterMl: 0,
      creatineTaken: false,
      dayTypeOverride: null,
      readinessScore: null,
      notes: '',
    };
  },

  async addWater(logDate: string, deltaMl: number): Promise<DailyHabitLog> {
    const habit = await this.getOrCreateHabit(logDate);
    const nextWater = Math.max(0, habit.waterMl + deltaMl);
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE daily_habit_logs SET water_ml = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [nextWater, ts, habit.id]
    );
    return { ...habit, waterMl: nextWater };
  },

  async toggleCreatine(logDate: string): Promise<DailyHabitLog> {
    const habit = await this.getOrCreateHabit(logDate);
    const nextTaken = !habit.creatineTaken;
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE daily_habit_logs SET creatine_taken = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [nextTaken ? 1 : 0, ts, habit.id]
    );
    return { ...habit, creatineTaken: nextTaken };
  },

  async setDayTypeOverride(
    logDate: string,
    override: DayTypeOverride
  ): Promise<DailyHabitLog> {
    const habit = await this.getOrCreateHabit(logDate);
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE daily_habit_logs SET day_type_override = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [override, ts, habit.id]
    );
    return { ...habit, dayTypeOverride: override };
  },

  async getCreatineStreak(referenceDate: string): Promise<number> {
    const db = await getDatabase();
    const userId = getActiveUserId();
    const rows = await db.getAllAsync<{ log_date: string }>(
      `SELECT log_date FROM daily_habit_logs
       WHERE user_id = ? AND creatine_taken = 1 AND log_date <= ?
       ORDER BY log_date DESC LIMIT 60`,
      [userId, referenceDate]
    );
    const set = new Set(rows.map((r) => r.log_date));
    let streak = 0;
    let cursor = referenceDate;
    // Allow streak to continue from yesterday if user hasn't ticked today yet
    if (!set.has(cursor)) {
      cursor = shiftDateKey(cursor, -1);
    }
    while (set.has(cursor)) {
      streak += 1;
      cursor = shiftDateKey(cursor, -1);
    }
    return streak;
  },

  async getDailySummary(dateKey: string): Promise<DailyNutritionSummary> {
    const db = await getDatabase();
    const userId = getActiveUserId();

    const [profile, meals, habit, creatineStreak, workoutOnDate] = await Promise.all([
      this.getOrCreateProfile(),
      this.listMealsForDate(dateKey),
      this.getOrCreateHabit(dateKey),
      this.getCreatineStreak(dateKey),
      db.getFirstAsync<{ id: string }>(
        `SELECT id FROM workout_sessions
         WHERE user_id = ? AND deleted_at IS NULL AND status != 'cancelled'
           AND substr(started_at, 1, 10) = ?
         LIMIT 1`,
        [userId, dateKey]
      ),
    ]);

    const autoTrainingDay = workoutOnDate !== null;
    const isTrainingDay =
      habit.dayTypeOverride === 'training'
        ? true
        : habit.dayTypeOverride === 'rest'
        ? false
        : autoTrainingDay;

    const targetKcal =
      profile.cyclingEnabled && !isTrainingDay
        ? profile.caloriesRestDay
        : profile.caloriesTrainingDay;
    const targetCarbsG =
      profile.cyclingEnabled && !isTrainingDay
        ? profile.carbsRestG
        : profile.carbsTrainingG;
    const targetProteinG = profile.proteinG;
    const targetFatG = profile.fatG;

    const consumedKcal = Math.round(meals.reduce((s, m) => s + m.totalKcal, 0));
    const consumedProteinG = round2(meals.reduce((s, m) => s + m.totalProteinG, 0));
    const consumedCarbsG = round2(meals.reduce((s, m) => s + m.totalCarbsG, 0));
    const consumedFatG = round2(meals.reduce((s, m) => s + m.totalFatG, 0));

    return {
      date: dateKey,
      isTrainingDay,
      targetKcal,
      targetProteinG,
      targetCarbsG,
      targetFatG,
      consumedKcal,
      consumedProteinG,
      consumedCarbsG,
      consumedFatG,
      remainingKcal: targetKcal - consumedKcal,
      remainingProteinG: round2(targetProteinG - consumedProteinG),
      meals,
      habit,
      creatineStreak,
    };
  },
};
