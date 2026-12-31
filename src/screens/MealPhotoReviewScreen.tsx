import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ModalSheet,
} from '../components';
import { useAppContext } from '../context';
import { nutritionRepository } from '../repositories';
import { persistMealPhotoLocally } from '../services/nutritionAiService';
import {
  colors,
  createThemedStyles,
  radii,
  spacing,
} from '../theme';
import {
  MEAL_SLOT_LABELS,
  MEAL_SLOTS,
  type AiMealEstimatedItem,
  type MealSlot,
  type RootStackParamList,
  type UnifiedFoodSearchResult,
} from '../types';
import {
  applyPortionMultiplierToItems,
  generateId,
  hapticLight,
  hapticSuccess,
  round2,
  scaleFoodMacros,
  updateAiItemGrams,
} from '../utils';

type ReviewRoute = RouteProp<RootStackParamList, 'MealPhotoReview'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const PORTION_SHORTCUTS: ReadonlyArray<{ label: string; multiplier: number }> = [
  { label: '-25%', multiplier: 0.75 },
  { label: 'Padrão', multiplier: 1.0 },
  { label: '+25%', multiplier: 1.25 },
];

const CONFIDENCE_LABELS: Record<'high' | 'medium' | 'low', { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  high: { label: 'Confiança Alta', tone: 'success' },
  medium: { label: 'Confiança Média', tone: 'warning' },
  low: { label: 'Revisar Porções', tone: 'danger' },
};

export function MealPhotoReviewScreen(): React.JSX.Element {
  const styles = getStyles();
  const navigation = useNavigation<Nav>();
  const route = useRoute<ReviewRoute>();
  const { bumpDataVersion } = useAppContext();

  const { photoUri, loggedDate, defaultSlot, userContext, estimate } =
    route.params;

  const [mealTitle, setMealTitle] = useState(estimate.mealTitle);
  const [mealSlot, setMealSlot] = useState<MealSlot>(defaultSlot);
  const [portionMultiplier, setPortionMultiplier] = useState<number>(1.0);
  const [items, setItems] = useState<AiMealEstimatedItem[]>(estimate.items);
  const [gramInputs, setGramInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const it of estimate.items) {
      map[it.id] = String(Math.round(it.estimatedGrams));
    }
    return map;
  });
  const [saveAsFavorite, setSaveAsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);

  // Add extra TACO / Custom food modal
  const [showAddTaco, setShowAddTaco] = useState(false);
  const [tacoQuery, setTacoQuery] = useState('');
  const [tacoResults, setTacoResults] = useState<UnifiedFoodSearchResult[]>([]);

  useEffect(() => {
    if (!showAddTaco) return;
    let active = true;
    void (async () => {
      const list = await nutritionRepository.searchFoods(tacoQuery, 25);
      if (active) setTacoResults(list);
    })();
    return () => {
      active = false;
    };
  }, [showAddTaco, tacoQuery]);

  const totals = useMemo(() => {
    const kcal = Math.round(items.reduce((s, i) => s + i.kcal, 0));
    const proteinG = round2(items.reduce((s, i) => s + i.proteinG, 0));
    const carbsG = round2(items.reduce((s, i) => s + i.carbsG, 0));
    const fatG = round2(items.reduce((s, i) => s + i.fatG, 0));
    return { kcal, proteinG, carbsG, fatG };
  }, [items]);

  const handleSelectMultiplier = (mult: number): void => {
    void hapticLight();
    setPortionMultiplier(mult);
    const nextItems = applyPortionMultiplierToItems(items, mult);
    setItems(nextItems);
    const nextInputs: Record<string, string> = {};
    for (const it of nextItems) {
      nextInputs[it.id] = String(Math.round(it.estimatedGrams));
    }
    setGramInputs(nextInputs);
  };

  const handleChangeItemGrams = (itemId: string, text: string): void => {
    setGramInputs((prev) => ({ ...prev, [itemId]: text }));
    const parsed = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) return;

    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId ? updateAiItemGrams(it, parsed, portionMultiplier) : it
      )
    );
  };

  const handleAdjustItemDelta = (itemId: string, deltaGrams: number): void => {
    void hapticLight();
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const nextG = Math.max(5, Math.round(it.estimatedGrams + deltaGrams));
        setGramInputs((gPrev) => ({ ...gPrev, [itemId]: String(nextG) }));
        return updateAiItemGrams(it, nextG, portionMultiplier);
      })
    );
  };

  const handleRemoveItem = (itemId: string): void => {
    void hapticLight();
    setItems((prev) => prev.filter((it) => it.id !== itemId));
  };

  const handleAddExtraFood = (food: UnifiedFoodSearchResult): void => {
    void hapticLight();
    const defaultServing = food.servings[0] ?? { label: '100g', grams: 100 };
    const grams = defaultServing.grams;
    const scaled = scaleFoodMacros(
      food.kcalPer100g,
      food.proteinPer100g,
      food.carbsPer100g,
      food.fatPer100g,
      grams
    );
    const newId = generateId();
    const newItem: AiMealEstimatedItem = {
      id: newId,
      name: food.name,
      estimatedGrams: grams,
      baseGrams: round2(grams / portionMultiplier),
      servingLabel: defaultServing.label,
      kcal: scaled.kcal,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatG: scaled.fatG,
      kcalPer100g: food.kcalPer100g,
      proteinPer100g: food.proteinPer100g,
      carbsPer100g: food.carbsPer100g,
      fatPer100g: food.fatPer100g,
      confidence: 'high',
      foodRefType: food.refType,
      foodRefId: food.refId,
    };

    setItems((prev) => [...prev, newItem]);
    setGramInputs((prev) => ({ ...prev, [newId]: String(Math.round(grams)) }));
    setShowAddTaco(false);
    setTacoQuery('');
  };

  const handleConfirmSave = async (): Promise<void> => {
    if (items.length === 0) {
      Alert.alert(
        'Refeição vazia',
        'Mantenha ou adicione pelo menos 1 alimento antes de salvar.'
      );
      return;
    }

    setSaving(true);
    try {
      const savedPhotoUri = await persistMealPhotoLocally(photoUri);
      const created = await nutritionRepository.createMeal({
        loggedDate,
        mealSlot,
        title: mealTitle.trim() || 'Refeição por Foto (IA)',
        source: 'ai_photo',
        photoLocalUri: savedPhotoUri,
        aiContextNote: userContext,
        aiConfidence: estimate.overallConfidence,
        portionMultiplier,
        notes: estimate.notes,
        items: items.map((it) => ({
          foodRefType: it.foodRefType,
          foodRefId: it.foodRefId,
          foodName: it.name,
          grams: it.estimatedGrams,
          servingLabel: `${Math.round(it.estimatedGrams)}g`,
          kcal: it.kcal,
          proteinG: it.proteinG,
          carbsG: it.carbsG,
          fatG: it.fatG,
        })),
      });

      if (saveAsFavorite) {
        await nutritionRepository.saveMealAsFavorite(created, created.title);
      }

      void hapticSuccess();
      bumpDataVersion();
      navigation.goBack();
    } catch (err) {
      Alert.alert(
        'Erro ao salvar refeição',
        err instanceof Error ? err.message : 'Tente novamente.'
      );
    } finally {
      setSaving(false);
    }
  };

  const confMeta = CONFIDENCE_LABELS[estimate.overallConfidence];

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Photo & AI Confidence Header */}
        <Card style={styles.photoCard}>
          <View style={styles.photoRow}>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.photoThumb} />
            ) : null}
            <View style={styles.photoMeta}>
              <View style={styles.badgeRow}>
                <Badge label={`IA Gemini • ${confMeta.label}`} tone={confMeta.tone} />
              </View>
              <TextInput
                value={mealTitle}
                onChangeText={setMealTitle}
                placeholder="Nome da refeição"
                placeholderTextColor={colors.textMuted}
                style={styles.titleInput}
              />
              {estimate.notes ? (
                <Text style={styles.aiNoteText}>{estimate.notes}</Text>
              ) : null}
              {userContext ? (
                <Text style={styles.contextTag}>Contexto: &ldquo;{userContext}&rdquo;</Text>
              ) : null}
            </View>
          </View>
        </Card>

        {/* Meal Slot Picker */}
        <View>
          <Text style={styles.sectionLabel}>Refeição do dia</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {MEAL_SLOTS.map((slot) => (
              <Chip
                key={slot}
                label={MEAL_SLOT_LABELS[slot]}
                selected={mealSlot === slot}
                onPress={() => setMealSlot(slot)}
              />
            ))}
          </ScrollView>
        </View>

        {/* Mandatory 1-Tap Portion Multiplier (-25% | Padrão | +25%) */}
        <Card style={styles.portionCard}>
          <View style={styles.portionTop}>
            <Text style={styles.portionTitle}>Ajuste Rápido de Porção</Text>
            <Text style={styles.portionHint}>Escala todos os itens em 1 toque</Text>
          </View>
          <View style={styles.portionSegment}>
            {PORTION_SHORTCUTS.map((opt) => {
              const active = Math.abs(portionMultiplier - opt.multiplier) < 0.01;
              return (
                <Pressable
                  key={opt.label}
                  onPress={() => handleSelectMultiplier(opt.multiplier)}
                  style={[styles.portionBtn, active && styles.portionBtnActive]}
                >
                  <Text
                    style={[
                      styles.portionBtnText,
                      active && styles.portionBtnTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Editable Ingredient Rows */}
        <View style={styles.itemsSection}>
          <View style={styles.itemsHeader}>
            <Text style={styles.sectionLabel}>
              Alimentos Identificados ({items.length})
            </Text>
            <Pressable
              onPress={() => setShowAddTaco(true)}
              style={styles.addTacoLink}
            >
              <Ionicons name="add-circle" size={16} color={colors.secondary} />
              <Text style={styles.addTacoText}>Adicionar item (TACO)</Text>
            </Pressable>
          </View>

          {items.length === 0 ? (
            <Card>
              <EmptyState
                icon="restaurant-outline"
                title="Todos os itens foram removidos"
                description="Adicione um alimento da Tabela TACO abaixo para continuar."
                actionLabel="Buscar na TACO"
                onAction={() => setShowAddTaco(true)}
              />
            </Card>
          ) : (
            items.map((item) => (
              <Card key={item.id} style={styles.itemCard}>
                <View style={styles.itemTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    <Text style={styles.itemMacros}>
                      <Text style={{ fontWeight: '800', color: colors.textPrimary }}>
                        {item.kcal} kcal
                      </Text>{' '}
                      •{' '}
                      <Text style={{ fontWeight: '800', color: colors.secondary }}>
                        {item.proteinG}g P
                      </Text>{' '}
                      • {item.carbsG}g C • {item.fatG}g G
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => handleRemoveItem(item.id)}
                    hitSlop={8}
                    style={styles.removeBtn}
                  >
                    <Ionicons name="trash-outline" size={17} color={colors.textMuted} />
                  </Pressable>
                </View>

                <View style={styles.gramRow}>
                  <Pressable
                    onPress={() => handleAdjustItemDelta(item.id, -20)}
                    style={styles.deltaBtn}
                  >
                    <Text style={styles.deltaText}>-20g</Text>
                  </Pressable>

                  <View style={styles.gramInputWrap}>
                    <TextInput
                      value={gramInputs[item.id] ?? String(Math.round(item.estimatedGrams))}
                      onChangeText={(txt) => handleChangeItemGrams(item.id, txt)}
                      keyboardType="decimal-pad"
                      style={styles.gramInput}
                      selectTextOnFocus
                    />
                    <Text style={styles.gramUnit}>g</Text>
                  </View>

                  <Pressable
                    onPress={() => handleAdjustItemDelta(item.id, 20)}
                    style={styles.deltaBtn}
                  >
                    <Text style={styles.deltaText}>+20g</Text>
                  </Pressable>
                </View>
              </Card>
            ))
          )}
        </View>

        {/* Optional Save as Favorite Toggle */}
        <Pressable
          onPress={() => {
            void hapticLight();
            setSaveAsFavorite((v) => !v);
          }}
          style={styles.favToggleRow}
        >
          <Ionicons
            name={saveAsFavorite ? 'star' : 'star-outline'}
            size={18}
            color={colors.warning}
          />
          <Text style={styles.favToggleText}>
            Salvar também como Refeição Favorita (1 toque)
          </Text>
        </Pressable>
      </ScrollView>

      {/* Sticky Totals & Save Confirmation Footer */}
      <View style={styles.footer}>
        <View style={styles.totalsStrip}>
          <View style={styles.totalCol}>
            <Text style={styles.totalVal}>{totals.kcal}</Text>
            <Text style={styles.totalLbl}>kcal</Text>
          </View>
          <View style={styles.totalCol}>
            <Text style={[styles.totalVal, { color: colors.secondary }]}>
              {totals.proteinG}g
            </Text>
            <Text style={styles.totalLbl}>Proteína</Text>
          </View>
          <View style={styles.totalCol}>
            <Text style={[styles.totalVal, { color: colors.info }]}>
              {totals.carbsG}g
            </Text>
            <Text style={styles.totalLbl}>Carbo</Text>
          </View>
          <View style={styles.totalCol}>
            <Text style={[styles.totalVal, { color: colors.warning }]}>
              {totals.fatG}g
            </Text>
            <Text style={styles.totalLbl}>Gordura</Text>
          </View>
        </View>

        <Button
          title="Confirmar e Salvar Refeição"
          size="lg"
          fullWidth
          loading={saving}
          onPress={() => void handleConfirmSave()}
          icon={<Ionicons name="checkmark-circle" size={19} color={colors.textInverse} />}
        />
      </View>

      {/* Add Extra Item from Offline TACO Modal */}
      <ModalSheet
        visible={showAddTaco}
        title="Complementar com Tabela TACO"
        subtitle="Adicione azeite, bebida, whey ou item oculto"
        onClose={() => setShowAddTaco(false)}
      >
        <TextInput
          value={tacoQuery}
          onChangeText={setTacoQuery}
          placeholder="Buscar ex: azeite, whey, feijao, suco..."
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
          autoFocus
        />
        <View style={styles.tacoList}>
          {tacoResults.map((food) => (
            <Pressable
              key={`${food.refType}-${food.refId}`}
              onPress={() => handleAddExtraFood(food)}
              style={styles.tacoRow}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.tacoName}>{food.name}</Text>
                <Text style={styles.tacoSub}>
                  {food.subtitle} • 100g: {food.kcalPer100g} kcal • {food.proteinPer100g}g P
                </Text>
              </View>
              <Ionicons name="add-circle" size={22} color={colors.secondary} />
            </Pressable>
          ))}
        </View>
      </ModalSheet>
    </SafeAreaView>
  );
}

const getStyles = createThemedStyles(() => ({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  photoCard: {
    padding: spacing.md,
  },
  photoRow: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
  },
  photoThumb: {
    width: 84,
    height: 84,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
  },
  photoMeta: {
    flex: 1,
    gap: 4,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  titleInput: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 4,
  },
  aiNoteText: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 15,
  },
  contextTag: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  portionCard: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  portionTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  portionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  portionHint: {
    fontSize: 11,
    color: colors.textMuted,
  },
  portionSegment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: 4,
    gap: 4,
  },
  portionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radii.sm,
    alignItems: 'center',
  },
  portionBtnActive: {
    backgroundColor: colors.primary,
  },
  portionBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textSecondary,
  },
  portionBtnTextActive: {
    color: colors.textInverse,
  },
  itemsSection: {
    gap: spacing.sm,
  },
  itemsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  addTacoLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addTacoText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.secondary,
  },
  itemCard: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  itemMacros: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  removeBtn: {
    padding: 4,
  },
  gramRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  deltaBtn: {
    height: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deltaText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  gramInputWrap: {
    flex: 1,
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
  },
  gramInput: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    padding: 0,
  },
  gramUnit: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  favToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  favToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  totalsStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  totalCol: {
    alignItems: 'center',
  },
  totalVal: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  totalLbl: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
    marginTop: 1,
  },
  searchInput: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontSize: 14,
    marginBottom: spacing.md,
  },
  tacoList: {
    gap: spacing.xs,
  },
  tacoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  tacoName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  tacoSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
}));
