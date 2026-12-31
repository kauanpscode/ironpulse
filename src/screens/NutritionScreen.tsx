import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  useFocusEffect,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AnimatedProgressBar,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ModalSheet,
  SectionHeader,
} from '../components';
import { useAppContext } from '../context';
import { bodyRepository, nutritionRepository } from '../repositories';
import {
  analyzeMealPhotoWithGemini,
  hasGeminiApiKeyConfigured,
  NutritionAiError,
  pickAndCompressMealPhoto,
  saveCustomGeminiApiKey,
} from '../services/nutritionAiService';
import { colors, createThemedStyles, radii, spacing, typography } from '../theme';
import {
  DIET_GOAL_LABELS,
  MEAL_SLOT_LABELS,
  type DailyNutritionSummary,
  type DietGoal,
  type FavoriteMeal,
  type MainTabParamList,
  type MealLog,
  type MealSlot,
  type NutritionProfile,
  type RootStackParamList,
  type UnifiedFoodSearchResult,
} from '../types';
import {
  computeNutritionTargetsFromTdee,
  formatDayMonthNumeric,
  hapticLight,
  hapticSuccess,
  round2,
  scaleFoodMacros,
  toDateKey,
} from '../utils';

type RootNav = NativeStackNavigationProp<RootStackParamList>;
type NutritionTabRoute = RouteProp<MainTabParamList, 'Nutrition'>;

const PRIMARY_SLOTS: readonly MealSlot[] = [
  'cafe',
  'almoco',
  'lanche',
  'jantar',
  'pos_treino',
];

function guessCurrentMealSlot(): MealSlot {
  const hr = new Date().getHours();
  if (hr < 10) return 'cafe';
  if (hr < 15) return 'almoco';
  if (hr < 18) return 'lanche';
  return 'jantar';
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = new Date(`${dateKey}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return toDateKey(d);
}

export function NutritionScreen(): React.JSX.Element {
  const styles = getStyles();
  const navigation = useNavigation<RootNav>();
  const route = useRoute<NutritionTabRoute>();
  const { dataVersion, bumpDataVersion } = useAppContext();

  const todayKey = toDateKey(new Date());
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<NutritionProfile | null>(null);
  const [summary, setSummary] = useState<DailyNutritionSummary | null>(null);
  const [favorites, setFavorites] = useState<FavoriteMeal[]>([]);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Add food (TACO / Custom) modal state
  const [showFoodModal, setShowFoodModal] = useState(false);
  const [activeSlot, setActiveSlot] = useState<MealSlot>('almoco');
  const [foodQuery, setFoodQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UnifiedFoodSearchResult[]>([]);
  const [selectedFood, setSelectedFood] = useState<UnifiedFoodSearchResult | null>(null);
  const [gramsText, setGramsText] = useState('100');
  const [servingLabel, setServingLabel] = useState('100g');

  // Quick Add modal state
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [qaTitle, setQaTitle] = useState('');
  const [qaKcal, setQaKcal] = useState('');
  const [qaProt, setQaProt] = useState('');
  const [qaCarb, setQaCarb] = useState('');
  const [qaFat, setQaFat] = useState('');

  // Custom Food modal state
  const [showCustomFood, setShowCustomFood] = useState(false);
  const [cfName, setCfName] = useState('');
  const [cfBrand, setCfBrand] = useState('');
  const [cfKcal, setCfKcal] = useState('');
  const [cfProt, setCfProt] = useState('');
  const [cfCarb, setCfCarb] = useState('');
  const [cfFat, setCfFat] = useState('');
  const [cfServingG, setCfServingG] = useState('100');

  // Goals & TDEE modal state
  const [showGoalsModal, setShowGoalsModal] = useState(false);
  const [goalType, setGoalType] = useState<DietGoal>('maintenance');
  const [cyclingEnabled, setCyclingEnabled] = useState(false);
  const [kcalTrain, setKcalTrain] = useState('2400');
  const [kcalRest, setKcalRest] = useState('2200');
  const [protTarget, setProtTarget] = useState('160');
  const [carbTrain, setCarbTrain] = useState('280');
  const [carbRest, setCarbRest] = useState('230');
  const [fatTarget, setFatTarget] = useState('70');
  const [waterTarget, setWaterTarget] = useState('3000');
  const [creatineEnabled, setCreatineEnabled] = useState(true);

  // TDEE quick estimator inside Goals modal
  const [showTdeeCalc, setShowTdeeCalc] = useState(false);
  const [tdeeWeight, setTdeeWeight] = useState('75');
  const [tdeeHeight, setTdeeHeight] = useState('175');
  const [tdeeAge, setTdeeAge] = useState('26');
  const [tdeeSex, setTdeeSex] = useState<'male' | 'female'>('male');
  const [tdeeWorkouts, setTdeeWorkouts] = useState('4');

  // AI Photo Scanner modal state
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [photoSlot, setPhotoSlot] = useState<MealSlot>(guessCurrentMealSlot());
  const [photoContext, setPhotoContext] = useState('');
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [hasApiKey, setHasApiKey] = useState(true);
  const [inlineKeyInput, setInlineKeyInput] = useState('');

  const flashBanner = useCallback((msg: string) => {
    setBannerMsg(msg);
    setTimeout(() => {
      setBannerMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const loadAll = useCallback(async () => {
    const [prof, sum, favs, keyOk] = await Promise.all([
      nutritionRepository.getOrCreateProfile(),
      nutritionRepository.getDailySummary(selectedDate),
      nutritionRepository.listFavorites(),
      hasGeminiApiKeyConfigured(),
    ]);
    setProfile(prof);
    setSummary(sum);
    setFavorites(favs);
    setHasApiKey(keyOk);
    setLoading(false);
  }, [selectedDate]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, dataVersion]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll])
  );

  const openPhotoScanner = useCallback((slot?: MealSlot) => {
    void hapticLight();
    setPhotoSlot(slot ?? guessCurrentMealSlot());
    setPhotoError(null);
    setShowPhotoModal(true);
  }, []);

  useEffect(() => {
    if (route.params?.openPhotoScanner) {
      openPhotoScanner();
    }
  }, [route.params?.openPhotoScanner, openPhotoScanner]);

  const handleSaveInlineGeminiKey = async (): Promise<void> => {
    if (inlineKeyInput.trim().length < 15) {
      Alert.alert(
        'Chave inválida',
        'Cole sua API Key do Google AI Studio (começa com AIza...).'
      );
      return;
    }
    await saveCustomGeminiApiKey(inlineKeyInput.trim());
    setInlineKeyInput('');
    setHasApiKey(true);
    setPhotoError(null);
    void hapticSuccess();
    flashBanner('Chave Gemini salva no aparelho!');
  };

  const handleCaptureAndAnalyze = async (
    source: 'camera' | 'gallery'
  ): Promise<void> => {
    setPhotoError(null);
    try {
      const compressed = await pickAndCompressMealPhoto(source);
      setAnalyzingPhoto(true);
      const estimate = await analyzeMealPhotoWithGemini({
        base64Jpeg: compressed.base64,
        userContext: photoContext,
      });
      setAnalyzingPhoto(false);
      setShowPhotoModal(false);
      const ctxCopy = photoContext.trim();
      setPhotoContext('');
      void hapticSuccess();
      navigation.navigate('MealPhotoReview', {
        photoUri: compressed.uri,
        loggedDate: selectedDate,
        defaultSlot: photoSlot,
        userContext: ctxCopy,
        estimate,
      });
    } catch (err) {
      setAnalyzingPhoto(false);
      if (err instanceof NutritionAiError) {
        if (err.code === 'CANCELED') return;
        if (err.code === 'MISSING_API_KEY' || err.code === 'INVALID_API_KEY') {
          setHasApiKey(false);
        }
        setPhotoError({ code: err.code, message: err.message });
        return;
      }
      setPhotoError({
        code: 'UNKNOWN',
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao analisar foto. Use a Tabela TACO offline.',
      });
    }
  };

  // Instant offline search (TACO + custom + recents)
  useEffect(() => {
    if (!showFoodModal) return;
    let active = true;
    void (async () => {
      const results = await nutritionRepository.searchFoods(foodQuery, 35);
      if (active) setSearchResults(results);
    })();
    return () => {
      active = false;
    };
  }, [showFoodModal, foodQuery, dataVersion]);

  const openFoodPicker = (slot: MealSlot): void => {
    void hapticLight();
    setActiveSlot(slot);
    setSelectedFood(null);
    setFoodQuery('');
    setGramsText('100');
    setServingLabel('100g');
    setShowFoodModal(true);
  };

  const openQuickAddModal = (slot: MealSlot): void => {
    void hapticLight();
    setActiveSlot(slot);
    setQaTitle('');
    setQaKcal('');
    setQaProt('');
    setQaCarb('');
    setQaFat('');
    setShowQuickAdd(true);
  };

  const openGoals = async (): Promise<void> => {
    if (!profile) return;
    setGoalType(profile.dietGoal);
    setCyclingEnabled(profile.cyclingEnabled);
    setKcalTrain(String(profile.caloriesTrainingDay));
    setKcalRest(String(profile.caloriesRestDay));
    setProtTarget(String(profile.proteinG));
    setCarbTrain(String(profile.carbsTrainingG));
    setCarbRest(String(profile.carbsRestG));
    setFatTarget(String(profile.fatG));
    setWaterTarget(String(profile.waterMlTarget));
    setCreatineEnabled(profile.creatineEnabled);
    setShowTdeeCalc(false);
    try {
      const body = await bodyRepository.list();
      if (body[0]?.weightKg) {
        setTdeeWeight(String(body[0].weightKg));
      }
    } catch {
      // Ignore
    }
    setShowGoalsModal(true);
  };

  const handleSelectFood = (food: UnifiedFoodSearchResult): void => {
    void hapticLight();
    setSelectedFood(food);
    const defaultServing = food.servings[0] ?? { label: '100g', grams: 100 };
    setGramsText(String(defaultServing.grams));
    setServingLabel(defaultServing.label);
  };

  const scaledPreview = useMemo(() => {
    if (!selectedFood) return null;
    const g = parseFloat(gramsText.replace(',', '.'));
    const safeG = Number.isFinite(g) && g > 0 ? g : 0;
    return scaleFoodMacros(
      selectedFood.kcalPer100g,
      selectedFood.proteinPer100g,
      selectedFood.carbsPer100g,
      selectedFood.fatPer100g,
      safeG
    );
  }, [selectedFood, gramsText]);

  const handleConfirmAddFood = async (): Promise<void> => {
    if (!selectedFood || !scaledPreview) return;
    const g = parseFloat(gramsText.replace(',', '.'));
    if (!Number.isFinite(g) || g <= 0) {
      Alert.alert('Quantidade inválida', 'Informe a quantidade em gramas.');
      return;
    }

    await nutritionRepository.createMeal({
      loggedDate: selectedDate,
      mealSlot: activeSlot,
      title: selectedFood.name,
      source: 'manual',
      items: [
        {
          foodRefType: selectedFood.refType,
          foodRefId: selectedFood.refId,
          foodName: selectedFood.name,
          grams: g,
          servingLabel,
          kcal: scaledPreview.kcal,
          proteinG: scaledPreview.proteinG,
          carbsG: scaledPreview.carbsG,
          fatG: scaledPreview.fatG,
        },
      ],
    });

    void hapticSuccess();
    setShowFoodModal(false);
    setSelectedFood(null);
    bumpDataVersion();
    await loadAll();
    flashBanner(`+${scaledPreview.kcal} kcal (${scaledPreview.proteinG}g P) adicionado`);
  };

  const handleSaveQuickAdd = async (): Promise<void> => {
    const kcal = parseFloat(qaKcal.replace(',', '.'));
    const prot = parseFloat(qaProt.replace(',', '.') || '0');
    const carb = parseFloat(qaCarb.replace(',', '.') || '0');
    const fat = parseFloat(qaFat.replace(',', '.') || '0');

    if (!Number.isFinite(kcal) || kcal <= 0) {
      Alert.alert('Calorias obrigatórias', 'Informe as calorias estimadas.');
      return;
    }

    await nutritionRepository.quickAddMeal({
      loggedDate: selectedDate,
      mealSlot: activeSlot,
      title: qaTitle.trim() || 'Quick Add',
      kcal,
      proteinG: Number.isFinite(prot) ? prot : 0,
      carbsG: Number.isFinite(carb) ? carb : 0,
      fatG: Number.isFinite(fat) ? fat : 0,
    });

    void hapticSuccess();
    setShowQuickAdd(false);
    bumpDataVersion();
    await loadAll();
    flashBanner(`Quick Add salvo (+${Math.round(kcal)} kcal)`);
  };

  const handleSaveCustomFood = async (): Promise<void> => {
    const kcal = parseFloat(cfKcal.replace(',', '.'));
    const prot = parseFloat(cfProt.replace(',', '.') || '0');
    const carb = parseFloat(cfCarb.replace(',', '.') || '0');
    const fat = parseFloat(cfFat.replace(',', '.') || '0');
    const servG = parseFloat(cfServingG.replace(',', '.') || '100');

    if (!cfName.trim() || !Number.isFinite(kcal) || kcal < 0) {
      Alert.alert('Dados incompletos', 'Informe nome e calorias por 100g.');
      return;
    }

    const created = await nutritionRepository.createCustomFood({
      name: cfName.trim(),
      brand: cfBrand.trim(),
      kcalPer100g: kcal,
      proteinPer100g: Number.isFinite(prot) ? prot : 0,
      carbsPer100g: Number.isFinite(carb) ? carb : 0,
      fatPer100g: Number.isFinite(fat) ? fat : 0,
      defaultServingG: Number.isFinite(servG) && servG > 0 ? servG : 100,
      defaultServingLabel: `${Math.round(Number.isFinite(servG) && servG > 0 ? servG : 100)}g`,
    });

    void hapticSuccess();
    setShowCustomFood(false);
    setCfName('');
    setCfBrand('');
    setCfKcal('');
    setCfProt('');
    setCfCarb('');
    setCfFat('');
    bumpDataVersion();

    // Immediately select newly created custom food inside food modal
    setSelectedFood({
      refType: 'custom',
      refId: created.id,
      name: created.name,
      subtitle: created.brand ? `Meu alimento • ${created.brand}` : 'Meu alimento',
      kcalPer100g: created.kcalPer100g,
      proteinPer100g: created.proteinPer100g,
      carbsPer100g: created.carbsPer100g,
      fatPer100g: created.fatPer100g,
      servings: [
        { label: created.defaultServingLabel, grams: created.defaultServingG },
        { label: '100g', grams: 100 },
      ],
    });
    setGramsText(String(created.defaultServingG));
    setServingLabel(created.defaultServingLabel);
  };

  const handleLogFavorite = async (fav: FavoriteMeal): Promise<void> => {
    await nutritionRepository.logFavoriteMeal(fav.id, selectedDate);
    void hapticSuccess();
    bumpDataVersion();
    await loadAll();
    flashBanner(`${fav.name} registrado (+${fav.totalKcal} kcal)`);
  };

  const handleSaveAsFavorite = async (meal: MealLog): Promise<void> => {
    await nutritionRepository.saveMealAsFavorite(meal);
    void hapticSuccess();
    bumpDataVersion();
    await loadAll();
    flashBanner(`"${meal.title}" salvo nos Favoritos`);
  };

  const handleCloneYesterday = async (slot?: MealSlot): Promise<void> => {
    const count = await nutritionRepository.clonePreviousDayMeals(selectedDate, slot);
    if (count === 0) {
      Alert.alert(
        'Nada para clonar',
        'Não há refeições registradas no dia anterior para clonar.'
      );
      return;
    }
    void hapticSuccess();
    bumpDataVersion();
    await loadAll();
    flashBanner(`${count} refeição(ões) clonada(s) de ontem`);
  };

  const handleAddWater = async (deltaMl: number): Promise<void> => {
    void hapticLight();
    await nutritionRepository.addWater(selectedDate, deltaMl);
    bumpDataVersion();
    await loadAll();
  };

  const handleToggleCreatine = async (): Promise<void> => {
    void hapticSuccess();
    await nutritionRepository.toggleCreatine(selectedDate);
    bumpDataVersion();
    await loadAll();
  };

  const handleCycleDayType = async (): Promise<void> => {
    if (!summary) return;
    void hapticLight();
    const nextOverride = summary.isTrainingDay ? 'rest' : 'training';
    await nutritionRepository.setDayTypeOverride(selectedDate, nextOverride);
    bumpDataVersion();
    await loadAll();
  };

  const handleApplyTdee = (): void => {
    const w = parseFloat(tdeeWeight.replace(',', '.'));
    const h = parseFloat(tdeeHeight.replace(',', '.'));
    const a = parseInt(tdeeAge, 10);
    const wk = parseInt(tdeeWorkouts, 10);
    if (!Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(a)) {
      Alert.alert('Dados inválidos', 'Preencha peso, altura e idade.');
      return;
    }
    const calc = computeNutritionTargetsFromTdee({
      weightKg: w,
      heightCm: h,
      age: a,
      sex: tdeeSex,
      workoutsPerWeek: Number.isFinite(wk) ? wk : 4,
      dietGoal: goalType,
      cyclingEnabled,
    });
    setKcalTrain(String(calc.caloriesTrainingDay));
    setKcalRest(String(calc.caloriesRestDay));
    setProtTarget(String(calc.proteinG));
    setCarbTrain(String(calc.carbsTrainingG));
    setCarbRest(String(calc.carbsRestG));
    setFatTarget(String(calc.fatG));
    setWaterTarget(String(calc.waterMlTarget));
    setShowTdeeCalc(false);
    void hapticSuccess();
  };

  const handleSaveGoals = async (): Promise<void> => {
    const kt = parseInt(kcalTrain, 10);
    const kr = parseInt(kcalRest, 10);
    const p = parseInt(protTarget, 10);
    const ct = parseInt(carbTrain, 10);
    const cr = parseInt(carbRest, 10);
    const f = parseInt(fatTarget, 10);
    const w = parseInt(waterTarget, 10);
    if (!Number.isFinite(kt) || kt < 800 || !Number.isFinite(p) || p < 30) {
      Alert.alert('Metas inválidas', 'Informe calorias (>= 800) e proteína (>= 30g).');
      return;
    }

    await nutritionRepository.updateProfile({
      dietGoal: goalType,
      cyclingEnabled,
      caloriesTrainingDay: kt,
      caloriesRestDay: Number.isFinite(kr) && kr >= 800 ? kr : kt,
      proteinG: p,
      carbsTrainingG: Number.isFinite(ct) && ct >= 0 ? ct : 200,
      carbsRestG: Number.isFinite(cr) && cr >= 0 ? cr : 180,
      fatG: Number.isFinite(f) && f >= 20 ? f : 65,
      waterMlTarget: Number.isFinite(w) && w >= 1000 ? w : 3000,
      creatineEnabled,
    });
    void hapticSuccess();
    setShowGoalsModal(false);
    bumpDataVersion();
    await loadAll();
    flashBanner('Metas nutricionais atualizadas');
  };

  if (loading || !summary || !profile) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const kcalProgress =
    summary.targetKcal > 0
      ? Math.min(1, summary.consumedKcal / summary.targetKcal)
      : 0;
  const protProgress =
    summary.targetProteinG > 0
      ? Math.min(1, summary.consumedProteinG / summary.targetProteinG)
      : 0;
  const carbProgress =
    summary.targetCarbsG > 0
      ? Math.min(1, summary.consumedCarbsG / summary.targetCarbsG)
      : 0;
  const fatProgress =
    summary.targetFatG > 0
      ? Math.min(1, summary.consumedFatG / summary.targetFatG)
      : 0;
  const waterProgress =
    profile.waterMlTarget > 0
      ? Math.min(1, summary.habit.waterMl / profile.waterMlTarget)
      : 0;

  const isToday = selectedDate === todayKey;
  const dateLabel = isToday
    ? `Hoje • ${formatDayMonthNumeric(selectedDate)}`
    : formatDayMonthNumeric(selectedDate);

  const mealsBySlot = new Map<MealSlot, MealLog[]>();
  for (const m of summary.meals) {
    const list = mealsBySlot.get(m.mealSlot) ?? [];
    list.push(m);
    mealsBySlot.set(m.mealSlot, list);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header + Date Selector */}
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Dieta & Macros</Text>
            <Text style={styles.subtitle}>
              {DIET_GOAL_LABELS[profile.dietGoal]} • 100% Offline-First
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => openPhotoScanner()}
              style={styles.cameraHeroBtn}
              accessibilityLabel="Calcular calorias por foto com IA"
            >
              <Ionicons name="camera" size={18} color={colors.textInverse} />
              <Text style={styles.cameraHeroBtnText}>Foto IA</Text>
            </Pressable>
            <Pressable onPress={() => openQuickAddModal('almoco')} style={styles.iconBtn}>
              <Ionicons name="flash-outline" size={20} color={colors.primary} />
            </Pressable>
            <Pressable onPress={() => void openGoals()} style={styles.iconBtn}>
              <Ionicons name="options-outline" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* Date strip */}
        <View style={styles.dateBar}>
          <Pressable
            onPress={() => {
              void hapticLight();
              setSelectedDate((d) => shiftDateKey(d, -1));
            }}
            style={styles.dateArrow}
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
          </Pressable>
          <Pressable onPress={() => setSelectedDate(todayKey)}>
            <Text style={styles.dateLabel}>{dateLabel}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void hapticLight();
              setSelectedDate((d) => shiftDateKey(d, 1));
            }}
            style={styles.dateArrow}
            hitSlop={8}
          >
            <Ionicons name="chevron-forward" size={18} color={colors.textPrimary} />
          </Pressable>
        </View>

        {bannerMsg ? (
          <View style={styles.toastBanner}>
            <Ionicons name="checkmark-circle" size={16} color={colors.secondary} />
            <Text style={styles.toastText}>{bannerMsg}</Text>
          </View>
        ) : null}

        {/* Hero Macros Card (Focus on Calories + Protein) */}
        <Card>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroOverline}>
                {summary.remainingKcal >= 0 ? 'RESTAM HOJE' : 'ACIMA DA META'}
              </Text>
              <View style={styles.heroKcalRow}>
                <Text
                  style={[
                    styles.heroKcalVal,
                    summary.remainingKcal < 0 && { color: colors.warning },
                  ]}
                >
                  {Math.abs(summary.remainingKcal)}
                </Text>
                <Text style={styles.heroKcalUnit}>kcal</Text>
              </View>
              <Text style={styles.heroKcalSub}>
                {summary.consumedKcal} / {summary.targetKcal} kcal consumidas
              </Text>
            </View>

            <Pressable
              onPress={() => void handleCycleDayType()}
              style={[
                styles.dayTypeBadge,
                summary.isTrainingDay
                  ? styles.dayTypeTrain
                  : styles.dayTypeRest,
              ]}
            >
              <Ionicons
                name={summary.isTrainingDay ? 'barbell' : 'bed-outline'}
                size={13}
                color={summary.isTrainingDay ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.dayTypeText,
                  summary.isTrainingDay && { color: colors.primary },
                ]}
              >
                {summary.isTrainingDay ? 'Dia de Treino' : 'Descanso'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.kcalBarWrap}>
            <AnimatedProgressBar
              progress={kcalProgress}
              color={summary.remainingKcal < 0 ? colors.warning : colors.primary}
              height={9}
            />
          </View>

          {/* Highlighted Protein Bar */}
          <View style={styles.proteinHeroBox}>
            <View style={styles.macroRowHeader}>
              <View style={styles.proteinLabelRow}>
                <Ionicons name="fitness-outline" size={15} color={colors.secondary} />
                <Text style={styles.proteinTitle}>Proteína</Text>
              </View>
              <Text style={styles.proteinValue}>
                {Math.round(summary.consumedProteinG)}g{' '}
                <Text style={styles.macroTarget}>/ {summary.targetProteinG}g</Text>
              </Text>
            </View>
            <AnimatedProgressBar
              progress={protProgress}
              color={colors.secondary}
              height={10}
            />
          </View>

          {/* Compact Secondary Macros (Carbs + Fat) */}
          <View style={styles.secondaryMacrosRow}>
            <View style={styles.secMacroCol}>
              <View style={styles.macroRowHeader}>
                <Text style={styles.secMacroLabel}>Carbo</Text>
                <Text style={styles.secMacroVal}>
                  {Math.round(summary.consumedCarbsG)}/{summary.targetCarbsG}g
                </Text>
              </View>
              <AnimatedProgressBar progress={carbProgress} color={colors.info} height={6} />
            </View>

            <View style={styles.secMacroCol}>
              <View style={styles.macroRowHeader}>
                <Text style={styles.secMacroLabel}>Gordura</Text>
                <Text style={styles.secMacroVal}>
                  {Math.round(summary.consumedFatG)}/{summary.targetFatG}g
                </Text>
              </View>
              <AnimatedProgressBar progress={fatProgress} color={colors.warning} height={6} />
            </View>
          </View>
        </Card>

        {/* Compact 1-Tap Water & Creatine Strip */}
        <Card style={styles.habitCard}>
          <View style={styles.habitTop}>
            <View style={styles.habitWaterTitle}>
              <Ionicons name="water" size={16} color={colors.info} />
              <Text style={styles.habitLabel}>
                Água: {(summary.habit.waterMl / 1000).toFixed(2)}L /{' '}
                {(profile.waterMlTarget / 1000).toFixed(1)}L
              </Text>
            </View>
            {profile.creatineEnabled ? (
              <Pressable
                onPress={() => void handleToggleCreatine()}
                style={[
                  styles.creatinePill,
                  summary.habit.creatineTaken && styles.creatinePillDone,
                ]}
              >
                <Ionicons
                  name={summary.habit.creatineTaken ? 'checkmark-circle' : 'ellipse-outline'}
                  size={15}
                  color={summary.habit.creatineTaken ? colors.textInverse : colors.secondary}
                />
                <Text
                  style={[
                    styles.creatineText,
                    summary.habit.creatineTaken && styles.creatineTextDone,
                  ]}
                >
                  Creatina 5g{summary.creatineStreak > 0 ? ` • ${summary.creatineStreak}d` : ''}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <AnimatedProgressBar progress={waterProgress} color={colors.info} height={6} />

          <View style={styles.waterBtnRow}>
            <Pressable
              onPress={() => void handleAddWater(250)}
              style={styles.waterBtn}
            >
              <Text style={styles.waterBtnText}>+250 ml</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleAddWater(500)}
              style={styles.waterBtn}
            >
              <Text style={styles.waterBtnText}>+500 ml</Text>
            </Pressable>
            {summary.habit.waterMl > 0 ? (
              <Pressable
                onPress={() => void handleAddWater(-250)}
                style={styles.waterUndoBtn}
              >
                <Text style={styles.waterUndoText}>-250</Text>
              </Pressable>
            ) : null}
          </View>
        </Card>

        {/* 1-Tap Favorites + Clone Yesterday */}
        <View>
          <SectionHeader
            title="Registro em 1 Toque"
            subtitle="Favoritos, Quick Add e clonagem"
            actionLabel="Clonar Ontem"
            onAction={() => void handleCloneYesterday()}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickChipsRow}
          >
            <Pressable
              onPress={() => openPhotoScanner()}
              style={styles.aiPhotoChip}
            >
              <Ionicons name="camera" size={15} color={colors.textInverse} />
              <Text style={styles.aiPhotoChipText}>Foto do Prato (IA)</Text>
            </Pressable>
            <Pressable
              onPress={() => openQuickAddModal('almoco')}
              style={styles.quickAddChip}
            >
              <Ionicons name="flash" size={14} color={colors.primary} />
              <Text style={styles.quickAddChipText}>Quick Add</Text>
            </Pressable>
            <Pressable
              onPress={() => openFoodPicker('almoco')}
              style={styles.tacoChip}
            >
              <Ionicons name="search" size={14} color={colors.secondary} />
              <Text style={styles.tacoChipText}>Buscar TACO</Text>
            </Pressable>
            {favorites.map((fav) => (
              <Pressable
                key={fav.id}
                onPress={() => void handleLogFavorite(fav)}
                onLongPress={() => {
                  Alert.alert('Remover favorito', `Excluir "${fav.name}" dos favoritos?`, [
                    { text: 'Cancelar', style: 'cancel' },
                    {
                      text: 'Excluir',
                      style: 'destructive',
                      onPress: () => {
                        void (async () => {
                          await nutritionRepository.deleteFavorite(fav.id);
                          bumpDataVersion();
                          await loadAll();
                        })();
                      },
                    },
                  ]);
                }}
                style={styles.favChip}
              >
                <Ionicons name="star" size={13} color={colors.warning} />
                <Text style={styles.favChipTitle} numberOfLines={1}>
                  {fav.name}
                </Text>
                <Text style={styles.favChipMeta}>
                  {fav.totalKcal}kcal • {Math.round(fav.totalProteinG)}g P
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Meal Slots List */}
        <View style={styles.slotsStack}>
          {PRIMARY_SLOTS.map((slot) => {
            const slotMeals = mealsBySlot.get(slot) ?? [];
            const slotKcal = slotMeals.reduce((s, m) => s + m.totalKcal, 0);
            const slotProt = round2(slotMeals.reduce((s, m) => s + m.totalProteinG, 0));

            return (
              <Card key={slot} style={styles.slotCard}>
                <View style={styles.slotHeader}>
                  <View>
                    <Text style={styles.slotTitle}>{MEAL_SLOT_LABELS[slot]}</Text>
                    <Text style={styles.slotSub}>
                      {slotMeals.length > 0
                        ? `${Math.round(slotKcal)} kcal • ${Math.round(slotProt)}g prot`
                        : 'Nenhum alimento registrado'}
                    </Text>
                  </View>

                  <View style={styles.slotActions}>
                    <Pressable
                      onPress={() => openPhotoScanner(slot)}
                      style={styles.slotCamBtn}
                      hitSlop={6}
                    >
                      <Ionicons name="camera-outline" size={16} color={colors.secondary} />
                    </Pressable>
                    <Pressable
                      onPress={() => openQuickAddModal(slot)}
                      style={styles.slotQuickBtn}
                      hitSlop={6}
                    >
                      <Ionicons name="flash-outline" size={16} color={colors.primary} />
                    </Pressable>
                    <Pressable
                      onPress={() => openFoodPicker(slot)}
                      style={styles.slotAddBtn}
                      hitSlop={6}
                    >
                      <Ionicons name="add" size={18} color={colors.textInverse} />
                    </Pressable>
                  </View>
                </View>

                {slotMeals.length > 0 ? (
                  <View style={styles.mealList}>
                    {slotMeals.map((meal) => (
                      <View key={meal.id} style={styles.mealRow}>
                        <View style={styles.mealInfo}>
                          <Text style={styles.mealName} numberOfLines={1}>
                            {meal.source === 'ai_photo' ? '📷 ' : ''}
                            {meal.title}
                          </Text>
                          <Text style={styles.mealMacros}>
                            {Math.round(meal.totalKcal)} kcal •{' '}
                            <Text style={{ color: colors.secondary, fontWeight: '700' }}>
                              {Math.round(meal.totalProteinG)}g P
                            </Text>{' '}
                            • {Math.round(meal.totalCarbsG)}g C • {Math.round(meal.totalFatG)}g G
                          </Text>
                        </View>
                        <View style={styles.mealRowBtns}>
                          <Pressable
                            onPress={() => void handleSaveAsFavorite(meal)}
                            hitSlop={8}
                          >
                            <Ionicons
                              name="star-outline"
                              size={16}
                              color={colors.warning}
                            />
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              void (async () => {
                                await nutritionRepository.deleteMeal(meal.id);
                                void hapticLight();
                                bumpDataVersion();
                                await loadAll();
                              })();
                            }}
                            hitSlop={8}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={16}
                              color={colors.textMuted}
                            />
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      </ScrollView>

      {/* Modal 1: TACO + Custom Food Search & Portion Picker */}
      <ModalSheet
        visible={showFoodModal}
        title={`Adicionar em ${MEAL_SLOT_LABELS[activeSlot]}`}
        subtitle="Base TACO offline + seus alimentos"
        onClose={() => {
          setShowFoodModal(false);
          setSelectedFood(null);
        }}
      >
        {selectedFood && scaledPreview ? (
          <View style={styles.portionBox}>
            <View style={styles.portionHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.portionFoodName}>{selectedFood.name}</Text>
                <Text style={styles.portionFoodSub}>{selectedFood.subtitle}</Text>
              </View>
              <Pressable onPress={() => setSelectedFood(null)}>
                <Text style={styles.changeFoodText}>Trocar</Text>
              </Pressable>
            </View>

            <Text style={styles.fieldLabel}>Medidas caseiras rápidas</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.servingsScroll}
            >
              {selectedFood.servings.map((srv) => (
                <Chip
                  key={srv.label}
                  label={srv.label}
                  selected={servingLabel === srv.label}
                  onPress={() => {
                    void hapticLight();
                    setGramsText(String(srv.grams));
                    setServingLabel(srv.label);
                  }}
                />
              ))}
            </ScrollView>

            <Text style={styles.fieldLabel}>Quantidade exata (gramas / ml)</Text>
            <TextInput
              value={gramsText}
              onChangeText={(txt) => {
                setGramsText(txt);
                setServingLabel(`${txt || '0'}g`);
              }}
              keyboardType="decimal-pad"
              style={styles.input}
              selectTextOnFocus
            />

            <View style={styles.previewStrip}>
              <View style={styles.previewTile}>
                <Text style={styles.previewVal}>{scaledPreview.kcal}</Text>
                <Text style={styles.previewLbl}>kcal</Text>
              </View>
              <View style={styles.previewTile}>
                <Text style={[styles.previewVal, { color: colors.secondary }]}>
                  {scaledPreview.proteinG}g
                </Text>
                <Text style={styles.previewLbl}>Proteína</Text>
              </View>
              <View style={styles.previewTile}>
                <Text style={[styles.previewVal, { color: colors.info }]}>
                  {scaledPreview.carbsG}g
                </Text>
                <Text style={styles.previewLbl}>Carbo</Text>
              </View>
              <View style={styles.previewTile}>
                <Text style={[styles.previewVal, { color: colors.warning }]}>
                  {scaledPreview.fatG}g
                </Text>
                <Text style={styles.previewLbl}>Gordura</Text>
              </View>
            </View>

            <Button
              title="Adicionar à Refeição"
              size="lg"
              fullWidth
              onPress={() => void handleConfirmAddFood()}
            />
          </View>
        ) : (
          <View style={styles.searchWrap}>
            <TextInput
              value={foodQuery}
              onChangeText={setFoodQuery}
              placeholder="Ex: frango, arroz, feijao, ovo, whey, tapioca..."
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              autoFocus
            />

            <View style={styles.searchActionRow}>
              <Pressable
                onPress={() => {
                  setShowFoodModal(false);
                  openQuickAddModal(activeSlot);
                }}
                style={styles.inlineLinkBtn}
              >
                <Ionicons name="flash-outline" size={15} color={colors.primary} />
                <Text style={styles.inlineLinkText}>Quick Add</Text>
              </Pressable>
              <Pressable
                onPress={() => setShowCustomFood(true)}
                style={styles.inlineLinkBtn}
              >
                <Ionicons name="add-circle-outline" size={15} color={colors.secondary} />
                <Text style={[styles.inlineLinkText, { color: colors.secondary }]}>
                  Criar Alimento
                </Text>
              </Pressable>
            </View>

            {searchResults.length === 0 ? (
              <EmptyState
                icon="search-outline"
                title="Alimento não encontrado"
                description="Crie um alimento personalizado ou use o Quick Add."
                actionLabel="Criar Alimento"
                onAction={() => setShowCustomFood(true)}
              />
            ) : (
              <View style={styles.resultsList}>
                {searchResults.map((item) => (
                  <Pressable
                    key={`${item.refType}-${item.refId}`}
                    onPress={() => handleSelectFood(item)}
                    style={styles.resultRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.resultName}>{item.name}</Text>
                      <Text style={styles.resultSub}>
                        {item.subtitle} • 100g: {item.kcalPer100g} kcal •{' '}
                        {item.proteinPer100g}g P
                      </Text>
                    </View>
                    <Ionicons name="add-circle" size={22} color={colors.primary} />
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
      </ModalSheet>

      {/* Modal 2: Quick Add (Kcal + Protein in 3s) */}
      <ModalSheet
        visible={showQuickAdd}
        title="Quick Add (Registro Rápido)"
        subtitle={`${MEAL_SLOT_LABELS[activeSlot]} • Ideal para marmita ou restaurante`}
        onClose={() => setShowQuickAdd(false)}
      >
        <Text style={styles.fieldLabel}>Descrição (opcional)</Text>
        <TextInput
          value={qaTitle}
          onChangeText={setQaTitle}
          placeholder="Ex: Marmita almoço, Churrasco..."
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />

        <View style={[styles.twoCol, styles.mt]}>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Calorias (kcal) *</Text>
            <TextInput
              value={qaKcal}
              onChangeText={setQaKcal}
              keyboardType="number-pad"
              placeholder="600"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              autoFocus
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Proteína (g)</Text>
            <TextInput
              value={qaProt}
              onChangeText={setQaProt}
              keyboardType="decimal-pad"
              placeholder="40"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
        </View>

        <View style={[styles.twoCol, styles.mt]}>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Carbo (g)</Text>
            <TextInput
              value={qaCarb}
              onChangeText={setQaCarb}
              keyboardType="decimal-pad"
              placeholder="Opcional"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Gordura (g)</Text>
            <TextInput
              value={qaFat}
              onChangeText={setQaFat}
              keyboardType="decimal-pad"
              placeholder="Opcional"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
        </View>

        <View style={styles.modalBtn}>
          <Button
            title="Salvar Quick Add"
            size="lg"
            fullWidth
            onPress={() => void handleSaveQuickAdd()}
          />
        </View>
      </ModalSheet>

      {/* Modal 3: Create Custom Food */}
      <ModalSheet
        visible={showCustomFood}
        title="Novo Alimento Personalizado"
        subtitle="Salvo offline no SQLite e sincronizado no Neon"
        onClose={() => setShowCustomFood(false)}
      >
        <Text style={styles.fieldLabel}>Nome do alimento *</Text>
        <TextInput
          value={cfName}
          onChangeText={setCfName}
          placeholder="Ex: Whey Growth Chocolate"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />

        <Text style={[styles.fieldLabel, styles.mt]}>Marca (opcional)</Text>
        <TextInput
          value={cfBrand}
          onChangeText={setCfBrand}
          placeholder="Ex: Growth, Max Titanium..."
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />

        <View style={[styles.twoCol, styles.mt]}>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Kcal / 100g *</Text>
            <TextInput
              value={cfKcal}
              onChangeText={setCfKcal}
              keyboardType="decimal-pad"
              placeholder="400"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Proteína / 100g</Text>
            <TextInput
              value={cfProt}
              onChangeText={setCfProt}
              keyboardType="decimal-pad"
              placeholder="78"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
        </View>

        <View style={[styles.twoCol, styles.mt]}>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Carbo / 100g</Text>
            <TextInput
              value={cfCarb}
              onChangeText={setCfCarb}
              keyboardType="decimal-pad"
              placeholder="10"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Gordura / 100g</Text>
            <TextInput
              value={cfFat}
              onChangeText={setCfFat}
              keyboardType="decimal-pad"
              placeholder="5"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
        </View>

        <Text style={[styles.fieldLabel, styles.mt]}>Porção padrão (g)</Text>
        <TextInput
          value={cfServingG}
          onChangeText={setCfServingG}
          keyboardType="decimal-pad"
          placeholder="30"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />

        <View style={styles.modalBtn}>
          <Button
            title="Salvar Alimento"
            variant="secondary"
            size="lg"
            fullWidth
            onPress={() => void handleSaveCustomFood()}
          />
        </View>
      </ModalSheet>

      {/* Modal 4: Nutrition Goals + Optional TDEE Calculator */}
      <ModalSheet
        visible={showGoalsModal}
        title="Metas Nutricionais"
        subtitle="Defina manualmente ou use a calculadora TDEE"
        onClose={() => setShowGoalsModal(false)}
      >
        <Text style={styles.fieldLabel}>Objetivo</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.servingsScroll}>
          {(['cutting', 'bulking', 'maintenance', 'recomp'] as DietGoal[]).map((g) => (
            <Chip
              key={g}
              label={DIET_GOAL_LABELS[g]}
              selected={goalType === g}
              onPress={() => setGoalType(g)}
            />
          ))}
        </ScrollView>

        <Pressable
          onPress={() => setShowTdeeCalc((v) => !v)}
          style={styles.tdeeToggleBtn}
        >
          <Ionicons name="calculator-outline" size={16} color={colors.primary} />
          <Text style={styles.tdeeToggleText}>
            {showTdeeCalc ? 'Ocultar Calculadora TDEE' : 'Calcular metas sugeridas (TDEE)'}
          </Text>
        </Pressable>

        {showTdeeCalc ? (
          <View style={styles.tdeeBox}>
            <View style={styles.twoCol}>
              <View style={styles.col}>
                <Text style={styles.fieldLabel}>Peso (kg)</Text>
                <TextInput
                  value={tdeeWeight}
                  onChangeText={setTdeeWeight}
                  keyboardType="decimal-pad"
                  style={styles.input}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.fieldLabel}>Altura (cm)</Text>
                <TextInput
                  value={tdeeHeight}
                  onChangeText={setTdeeHeight}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            </View>
            <View style={[styles.twoCol, styles.mt]}>
              <View style={styles.col}>
                <Text style={styles.fieldLabel}>Idade</Text>
                <TextInput
                  value={tdeeAge}
                  onChangeText={setTdeeAge}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.fieldLabel}>Treinos/sem</Text>
                <TextInput
                  value={tdeeWorkouts}
                  onChangeText={setTdeeWorkouts}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            </View>
            <View style={[styles.twoCol, styles.mt]}>
              <Chip
                label="Masculino"
                selected={tdeeSex === 'male'}
                onPress={() => setTdeeSex('male')}
              />
              <Chip
                label="Feminino"
                selected={tdeeSex === 'female'}
                onPress={() => setTdeeSex('female')}
              />
            </View>
            <View style={styles.mt}>
              <Button
                title="Aplicar Estimativa TDEE"
                variant="secondary"
                size="sm"
                fullWidth
                onPress={handleApplyTdee}
              />
            </View>
          </View>
        ) : null}

        <Pressable
          onPress={() => setCyclingEnabled((v) => !v)}
          style={styles.toggleRow}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Ciclagem: Dia de Treino vs. Descanso</Text>
            <Text style={styles.toggleSub}>
              Ajusta calorias e carbo automaticamente conforme treino no dia
            </Text>
          </View>
          <Badge label={cyclingEnabled ? 'Ativo' : 'Fixo'} tone={cyclingEnabled ? 'success' : 'neutral'} />
        </Pressable>

        <View style={[styles.twoCol, styles.mt]}>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>
              {cyclingEnabled ? 'Kcal (Treino)' : 'Meta de Calorias'}
            </Text>
            <TextInput
              value={kcalTrain}
              onChangeText={setKcalTrain}
              keyboardType="number-pad"
              style={styles.input}
            />
          </View>
          {cyclingEnabled ? (
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Kcal (Descanso)</Text>
              <TextInput
                value={kcalRest}
                onChangeText={setKcalRest}
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>
          ) : (
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Proteína (g)</Text>
              <TextInput
                value={protTarget}
                onChangeText={setProtTarget}
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>
          )}
        </View>

        <View style={[styles.twoCol, styles.mt]}>
          {cyclingEnabled ? (
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Proteína (g)</Text>
              <TextInput
                value={protTarget}
                onChangeText={setProtTarget}
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>
          ) : null}
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Carbo (g)</Text>
            <TextInput
              value={carbTrain}
              onChangeText={(t) => {
                setCarbTrain(t);
                if (!cyclingEnabled) setCarbRest(t);
              }}
              keyboardType="number-pad"
              style={styles.input}
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Gordura (g)</Text>
            <TextInput
              value={fatTarget}
              onChangeText={setFatTarget}
              keyboardType="number-pad"
              style={styles.input}
            />
          </View>
        </View>

        <View style={[styles.twoCol, styles.mt]}>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Meta de Água (ml)</Text>
            <TextInput
              value={waterTarget}
              onChangeText={setWaterTarget}
              keyboardType="number-pad"
              style={styles.input}
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Lembrete Creatina</Text>
            <Pressable
              onPress={() => setCreatineEnabled((v) => !v)}
              style={styles.input}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {creatineEnabled ? 'Ativado (5g/dia)' : 'Oculto'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.modalBtn}>
          <Button
            title="Salvar Metas"
            size="lg"
            fullWidth
            onPress={() => void handleSaveGoals()}
          />
        </View>
      </ModalSheet>

      {/* Modal 5: AI Meal Photo Scanner + Context + Offline Fallback */}
      <ModalSheet
        visible={showPhotoModal}
        title="Calcular Prato por Foto (IA)"
        subtitle="Google Gemini Flash • Revisão editável antes de salvar"
        onClose={() => {
          if (!analyzingPhoto) {
            setShowPhotoModal(false);
            setPhotoError(null);
          }
        }}
      >
        <Text style={styles.fieldLabel}>Refeição</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.servingsScroll}
        >
          {PRIMARY_SLOTS.map((slot) => (
            <Chip
              key={slot}
              label={MEAL_SLOT_LABELS[slot]}
              selected={photoSlot === slot}
              onPress={() => setPhotoSlot(slot)}
            />
          ))}
        </ScrollView>

        <Text style={[styles.fieldLabel, styles.mt]}>
          Contexto opcional (melhora muito a precisão)
        </Text>
        <TextInput
          value={photoContext}
          onChangeText={setPhotoContext}
          placeholder="Ex: feito na airfryer, 1 colher de azeite, arroz integral..."
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          editable={!analyzingPhoto}
        />

        {!hasApiKey ? (
          <View style={styles.apiKeySetupBox}>
            <View style={styles.apiKeyHeader}>
              <Ionicons name="key-outline" size={16} color={colors.warning} />
              <Text style={styles.apiKeyTitle}>Configurar Chave Google Gemini</Text>
            </View>
            <Text style={styles.apiKeyDesc}>
              Cole sua chave gratuita do Google AI Studio (aistudio.google.com). Ela fica salva apenas no seu aparelho.
            </Text>
            <TextInput
              value={inlineKeyInput}
              onChangeText={setInlineKeyInput}
              placeholder="AIzaSy..."
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <Button
              title="Salvar Chave Gemini"
              variant="secondary"
              size="sm"
              fullWidth
              onPress={() => void handleSaveInlineGeminiKey()}
            />
          </View>
        ) : null}

        {analyzingPhoto ? (
          <View style={styles.analyzingBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.analyzingTitle}>
              Analisando alimentos e porções...
            </Text>
            <Text style={styles.analyzingSub}>
              Comprimindo foto (~800px) e estimando macros via Gemini Flash
            </Text>
          </View>
        ) : (
          <View style={[styles.twoCol, styles.mt]}>
            <View style={styles.col}>
              <Button
                title="Tirar Foto"
                size="lg"
                fullWidth
                disabled={!hasApiKey}
                onPress={() => void handleCaptureAndAnalyze('camera')}
                icon={<Ionicons name="camera" size={18} color={colors.textInverse} />}
              />
            </View>
            <View style={styles.col}>
              <Button
                title="Galeria"
                variant="secondary"
                size="lg"
                fullWidth
                disabled={!hasApiKey}
                onPress={() => void handleCaptureAndAnalyze('gallery')}
                icon={<Ionicons name="images" size={18} color={colors.textInverse} />}
              />
            </View>
          </View>
        )}

        {photoError ? (
          <View style={styles.offlineFallbackBox}>
            <View style={styles.apiKeyHeader}>
              <Ionicons
                name="cloud-offline-outline"
                size={16}
                color={colors.warning}
              />
              <Text style={styles.apiKeyTitle}>Atalho Offline Disponível</Text>
            </View>
            <Text style={styles.apiKeyDesc}>{photoError.message}</Text>
            <View style={styles.twoCol}>
              <View style={styles.col}>
                <Button
                  title="Buscar na TACO"
                  variant="secondary"
                  size="sm"
                  fullWidth
                  onPress={() => {
                    setShowPhotoModal(false);
                    openFoodPicker(photoSlot);
                  }}
                />
              </View>
              <View style={styles.col}>
                <Button
                  title="Quick Add"
                  variant="ghost"
                  size="sm"
                  fullWidth
                  onPress={() => {
                    setShowPhotoModal(false);
                    openQuickAddModal(photoSlot);
                  }}
                />
              </View>
            </View>
          </View>
        ) : null}
      </ModalSheet>
    </SafeAreaView>
  );
}

const getStyles = createThemedStyles(() => ({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    ...typography.title,
    fontSize: 24,
  },
  subtitle: {
    ...typography.caption,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  dateArrow: {
    padding: 4,
  },
  dateLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.secondaryMuted,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  toastText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.secondary,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroOverline: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: colors.textMuted,
  },
  heroKcalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    marginTop: 2,
  },
  heroKcalVal: {
    fontSize: 32,
    fontWeight: '900',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  heroKcalUnit: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  heroKcalSub: {
    fontSize: 12,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  dayTypeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  dayTypeTrain: {
    backgroundColor: colors.primaryMuted,
    borderColor: colors.primary,
  },
  dayTypeRest: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
  },
  dayTypeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  kcalBarWrap: {
    marginTop: spacing.md,
  },
  proteinHeroBox: {
    marginTop: spacing.md,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 6,
  },
  macroRowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  proteinLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  proteinTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  proteinValue: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.secondary,
    fontVariant: ['tabular-nums'],
  },
  macroTarget: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  secondaryMacrosRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  secMacroCol: {
    flex: 1,
    gap: 5,
  },
  secMacroLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  secMacroVal: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  habitCard: {
    gap: spacing.sm,
  },
  habitTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  habitWaterTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  habitLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  creatinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.secondary,
    backgroundColor: colors.secondaryMuted,
  },
  creatinePillDone: {
    backgroundColor: colors.secondary,
  },
  creatineText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.secondary,
  },
  creatineTextDone: {
    color: colors.textInverse,
  },
  waterBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 2,
  },
  waterBtn: {
    flex: 1,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.infoMuted,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.info,
  },
  waterUndoBtn: {
    paddingHorizontal: spacing.md,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterUndoText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  quickChipsRow: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  quickAddChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primaryMuted,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  quickAddChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  tacoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.secondaryMuted,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  tacoChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.secondary,
  },
  favChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    maxWidth: 190,
    gap: 2,
  },
  favChipTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  favChipMeta: {
    fontSize: 10,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  slotsStack: {
    gap: spacing.sm,
  },
  slotCard: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  slotHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  slotTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  slotSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  slotActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  slotQuickBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotAddBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealList: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mealInfo: {
    flex: 1,
  },
  mealName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  mealMacros: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  mealRowBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  searchWrap: {
    gap: spacing.md,
  },
  searchActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  inlineLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  inlineLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  resultsList: {
    gap: spacing.xs,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  resultName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  resultSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  portionBox: {
    gap: spacing.md,
  },
  portionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  portionFoodName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  portionFoodSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  changeFoodText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  servingsScroll: {
    marginBottom: 4,
  },
  previewStrip: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  previewTile: {
    flex: 1,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  previewVal: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  previewLbl: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 5,
  },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontSize: 14,
  },
  twoCol: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  col: {
    flex: 1,
  },
  mt: {
    marginTop: spacing.md,
  },
  modalBtn: {
    marginTop: spacing.lg,
  },
  tdeeToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
  },
  tdeeToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  tdeeBox: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  toggleSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  cameraHeroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
  },
  cameraHeroBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.textInverse,
  },
  aiPhotoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  aiPhotoChipText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.textInverse,
  },
  slotCamBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.secondaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  apiKeySetupBox: {
    marginTop: spacing.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  apiKeyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  apiKeyTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.warning,
  },
  apiKeyDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  analyzingBox: {
    marginTop: spacing.lg,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  analyzingTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 4,
  },
  analyzingSub: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  offlineFallbackBox: {
    marginTop: spacing.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
}));
