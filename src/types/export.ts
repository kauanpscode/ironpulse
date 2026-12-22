import type {
  BodyMeasurement,
  CardioSession,
  Exercise,
  Routine,
  RoutineDay,
  RoutineExercise,
  WorkoutSession,
  WorkoutSessionExercise,
  WorkoutSet,
} from './domain';
import type {
  CustomFood,
  DailyHabitLog,
  FavoriteMeal,
  MealLog,
  NutritionProfile,
} from './nutrition';

export interface BackupPayload {
  app: 'IronPulse';
  schemaVersion: number;
  exportedAt: string;
  data: {
    exercises: Exercise[];
    routines: Routine[];
    routineDays: RoutineDay[];
    routineExercises: RoutineExercise[];
    workoutSessions: WorkoutSession[];
    workoutSessionExercises: WorkoutSessionExercise[];
    workoutSets: WorkoutSet[];
    bodyMeasurements: BodyMeasurement[];
    cardioSessions: CardioSession[];
    // Optional v4+ nutrition & habit fields (backwards-compatible with v1-v3 backups)
    nutritionProfile?: NutritionProfile | null;
    customFoods?: CustomFood[];
    favoriteMeals?: FavoriteMeal[];
    mealLogs?: MealLog[];
    dailyHabitLogs?: DailyHabitLog[];
  };
}

export interface CsvWorkoutRow {
  date: string;
  sessionTitle: string;
  exerciseName: string;
  muscleGroup: string;
  equipment: string;
  setOrder: number;
  setType: string;
  weightKg: number;
  weightMode: string;
  effectiveWeightKg: number;
  reps: number;
  rpe: string;
  rir: string;
  estimated1rmKg: number;
  volumeKg: number;
}
