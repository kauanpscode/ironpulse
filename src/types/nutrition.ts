import type { SyncMetadata } from './domain';

export type DietGoal = 'cutting' | 'bulking' | 'maintenance' | 'recomp';

export const DIET_GOAL_LABELS: Record<DietGoal, string> = {
  cutting: 'Cutting (Secar)',
  bulking: 'Bulking (Ganhar Massa)',
  maintenance: 'Manutenção',
  recomp: 'Recomposição',
};

export const MEAL_SLOTS = [
  'cafe',
  'almoco',
  'lanche',
  'jantar',
  'pre_treino',
  'pos_treino',
  'extra',
] as const;

export type MealSlot = (typeof MEAL_SLOTS)[number];

export const MEAL_SLOT_LABELS: Record<MealSlot, string> = {
  cafe: 'Café da Manhã',
  almoco: 'Almoço',
  lanche: 'Lanche',
  jantar: 'Jantar',
  pre_treino: 'Pré-Treino',
  pos_treino: 'Pós-Treino',
  extra: 'Extra',
};

export type MealSource =
  | 'manual'
  | 'favorite'
  | 'clone'
  | 'quick_add'
  | 'ai_photo'
  | 'barcode';

export type FoodRefType =
  | 'taco'
  | 'custom'
  | 'ai_estimated'
  | 'quick_add'
  | 'barcode';

export type DayTypeOverride = 'training' | 'rest' | null;

export interface HouseholdServing {
  label: string;
  grams: number;
}

export interface TacoFoodItem {
  id: string;
  name: string;
  category:
    | 'Proteínas'
    | 'Carboidratos'
    | 'Frutas'
    | 'Laticínios'
    | 'Gorduras'
    | 'Suplementos'
    | 'Pratos BR';
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  servings: HouseholdServing[];
  aliases?: string[];
}

export interface CustomFood extends SyncMetadata {
  id: string;
  name: string;
  normalizedName: string;
  brand: string;
  barcode: string | null;
  source: 'user' | 'open_food_facts';
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  defaultServingG: number;
  defaultServingLabel: string;
  useCount: number;
}

export interface CreateCustomFoodInput {
  name: string;
  brand?: string;
  barcode?: string | null;
  source?: 'user' | 'open_food_facts';
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  defaultServingG?: number;
  defaultServingLabel?: string;
}

export interface UnifiedFoodSearchResult {
  refType: 'taco' | 'custom';
  refId: string;
  name: string;
  subtitle: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  servings: HouseholdServing[];
  isRecent?: boolean;
}

export interface NutritionProfile extends SyncMetadata {
  id: string;
  dietGoal: DietGoal;
  cyclingEnabled: boolean;
  caloriesTrainingDay: number;
  caloriesRestDay: number;
  proteinG: number;
  carbsTrainingG: number;
  carbsRestG: number;
  fatG: number;
  waterMlTarget: number;
  creatineEnabled: boolean;
  targetWeeklyRateKg: number;
}

export interface UpdateNutritionProfileInput {
  dietGoal: DietGoal;
  cyclingEnabled: boolean;
  caloriesTrainingDay: number;
  caloriesRestDay: number;
  proteinG: number;
  carbsTrainingG: number;
  carbsRestG: number;
  fatG: number;
  waterMlTarget: number;
  creatineEnabled: boolean;
  targetWeeklyRateKg?: number;
}

export interface MealItem {
  id: string;
  mealLogId: string;
  foodRefType: FoodRefType;
  foodRefId: string | null;
  foodName: string;
  grams: number;
  servingLabel: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sortOrder: number;
}

export interface MealLog extends SyncMetadata {
  id: string;
  loggedDate: string; // YYYY-MM-DD
  loggedAt: string;
  mealSlot: MealSlot;
  title: string;
  source: MealSource;
  favoriteMealId: string | null;
  totalKcal: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  photoLocalUri: string | null;
  aiContextNote: string;
  aiConfidence: 'high' | 'medium' | 'low' | null;
  portionMultiplier: number;
  notes: string;
  items: MealItem[];
}

export interface CreateMealItemInput {
  foodRefType: FoodRefType;
  foodRefId?: string | null;
  foodName: string;
  grams: number;
  servingLabel?: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface CreateMealLogInput {
  loggedDate: string;
  mealSlot: MealSlot;
  title: string;
  source: MealSource;
  favoriteMealId?: string | null;
  photoLocalUri?: string | null;
  aiContextNote?: string;
  aiConfidence?: 'high' | 'medium' | 'low' | null;
  portionMultiplier?: number;
  notes?: string;
  items: CreateMealItemInput[];
}

export interface FavoriteMealItem {
  id: string;
  favoriteMealId: string;
  foodRefType: FoodRefType;
  foodRefId: string | null;
  foodName: string;
  grams: number;
  servingLabel: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sortOrder: number;
}

export interface FavoriteMeal extends SyncMetadata {
  id: string;
  name: string;
  defaultSlot: MealSlot;
  totalKcal: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  useCount: number;
  lastUsedAt: string | null;
  items: FavoriteMealItem[];
}

export interface DailyHabitLog {
  id: string;
  logDate: string; // YYYY-MM-DD
  waterMl: number;
  creatineTaken: boolean;
  dayTypeOverride: DayTypeOverride;
  readinessScore: number | null;
  notes: string;
}

export interface DailyNutritionSummary {
  date: string;
  isTrainingDay: boolean;
  targetKcal: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
  consumedKcal: number;
  consumedProteinG: number;
  consumedCarbsG: number;
  consumedFatG: number;
  remainingKcal: number;
  remainingProteinG: number;
  meals: MealLog[];
  habit: DailyHabitLog;
  creatineStreak: number;
}

export interface WeightTrendPoint {
  date: string;
  rawWeightKg: number;
  trendWeightKg: number;
}

export interface WeightTrendSummary {
  points: WeightTrendPoint[];
  latestRawKg: number | null;
  latestTrendKg: number | null;
  weeklyRateKg: number | null;
}

export type CloudSyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudSyncSummary {
  state: CloudSyncState;
  configured: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface AiMealEstimatedItem {
  id: string;
  name: string;
  estimatedGrams: number;
  baseGrams: number;
  servingLabel: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  confidence: 'high' | 'medium' | 'low';
  foodRefType: 'ai_estimated' | 'taco' | 'custom';
  foodRefId: string | null;
}

export interface AiMealEstimateResult {
  mealTitle: string;
  overallConfidence: 'high' | 'medium' | 'low';
  notes: string;
  items: AiMealEstimatedItem[];
}
