import type { NavigatorScreenParams } from '@react-navigation/native';
import type { AiMealEstimateResult, MealSlot } from './nutrition';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Routines: undefined;
  Nutrition: { openPhotoScanner?: boolean } | undefined;
  Analytics: undefined;
  BodyAndCardio: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  ActiveWorkout: {
    routineDayId?: string;
    sessionId?: string;
  };
  RoutineEditor: {
    routineId?: string;
  };
  ExerciseLibrary: {
    selectionMode?: boolean;
    onSelectKey?: string;
  };
  ExerciseDetail: {
    exerciseId: string;
  };
  WorkoutDetail: {
    sessionId: string;
  };
  MealPhotoReview: {
    photoUri: string;
    loggedDate: string;
    defaultSlot: MealSlot;
    userContext: string;
    estimate: AiMealEstimateResult;
  };
  ReportsExport: undefined;
  Account: undefined;
};
