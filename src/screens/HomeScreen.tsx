import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AnimatedProgressBar,
  Badge,
  Button,
  Card,
  ConsistencyHeatmap,
  EmptyState,
  FadeInView,
  ModalSheet,
  NextWorkoutCard,
  PulseDot,
  SectionHeader,
  WeeklyMuscleVolumeCard,
} from '../components';
import { useActiveWorkout, useAppContext, useAuth, useTheme } from '../context';
import {
  analyticsRepository,
  bodyRepository,
  nutritionRepository,
  workoutRepository,
} from '../repositories';
import { colors, radii, spacing, typography, createThemedStyles } from '../theme';
import type {
  DailyNutritionSummary,
  HeatmapDay,
  NextWorkoutRecommendation,
  RootStackParamList,
  StreakSummary,
  WeeklyMuscleVolume,
  WorkoutSession,
} from '../types';
import {
  computeWeightTrend7d,
  formatDurationClock,
  formatDurationMinutesLabel,
  formatShortDate,
  formatTonnage,
  hapticLight,
  hapticSuccess,
  toDateKey,
} from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const EMPTY_STREAK: StreakSummary = {
  currentStreak: 0,
  bestStreak: 0,
  totalWorkouts30d: 0,
  totalWorkoutsAllTime: 0,
  activeDaysThisWeek: 0,
};

export function HomeScreen(): React.JSX.Element {
  const styles = getStyles();
  const navigation = useNavigation<Nav>();
  const { dataVersion, bumpDataVersion, cloudSync } = useAppContext();
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { activeWorkout, elapsedSeconds, startFromRoutineDay, startEmptyWorkout } =
    useActiveWorkout();

  const firstName = user?.name.trim().split(/\s+/)[0] ?? 'Atleta';
  const initials = (user?.name ?? 'IP')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [heatmap, setHeatmap] = useState<HeatmapDay[]>([]);
  const [streak, setStreak] = useState<StreakSummary>(EMPTY_STREAK);
  const [weeklyVolume, setWeeklyVolume] = useState<WeeklyMuscleVolume[]>([]);
  const [nextWorkout, setNextWorkout] = useState<NextWorkoutRecommendation | null>(null);
  const [recentSessions, setRecentSessions] = useState<WorkoutSession[]>([]);
  const [nutritionToday, setNutritionToday] = useState<DailyNutritionSummary | null>(null);
  const [trendWeightKg, setTrendWeightKg] = useState<number | null>(null);
  const [showQuickWeight, setShowQuickWeight] = useState(false);
  const [quickWeightInput, setQuickWeightInput] = useState('');

  const loadDashboard = useCallback(async () => {
    const todayKey = toDateKey(new Date());
    const [hm, st, vol, next, recent, nut, bodyList] = await Promise.all([
      analyticsRepository.getHeatmapData(12),
      analyticsRepository.getStreakSummary(),
      analyticsRepository.getWeeklyMuscleVolume(),
      analyticsRepository.getNextWorkoutRecommendation(),
      workoutRepository.listRecentCompleted(5),
      nutritionRepository.getDailySummary(todayKey),
      bodyRepository.list(),
    ]);
    setHeatmap(hm);
    setStreak(st);
    setWeeklyVolume(vol);
    setNextWorkout(next);
    setRecentSessions(recent);
    setNutritionToday(nut);
    const trend = computeWeightTrend7d(bodyList);
    setTrendWeightKg(trend.latestTrendKg ?? bodyList[0]?.weightKg ?? null);
    setLoading(false);
    setRefreshing(false);
  }, []);

  const handleQuickAddWater = async (): Promise<void> => {
    void hapticLight();
    await nutritionRepository.addWater(toDateKey(new Date()), 250);
    bumpDataVersion();
    await loadDashboard();
  };

  const handleSaveQuickWeight = async (): Promise<void> => {
    const w = parseFloat(quickWeightInput.replace(',', '.'));
    if (!Number.isFinite(w) || w <= 0) {
      Alert.alert('Peso inválido', 'Informe seu peso em kg.');
      return;
    }
    await bodyRepository.create({
      measuredAt: toDateKey(new Date()),
      weightKg: w,
      notes: 'Pesagem rápida (Painel)',
    });
    void hapticSuccess();
    setShowQuickWeight(false);
    setQuickWeightInput('');
    bumpDataVersion();
    await loadDashboard();
  };

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, dataVersion]);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard])
  );

  const handleStartRoutineDay = async (routineDayId: string): Promise<void> => {
    await startFromRoutineDay(routineDayId);
    navigation.navigate('ActiveWorkout', { routineDayId });
  };

  const handleStartEmpty = async (): Promise<void> => {
    await startEmptyWorkout('Treino Livre');
    navigation.navigate('ActiveWorkout', {});
  };

  const handleResume = (): void => {
    navigation.navigate('ActiveWorkout', {
      sessionId: activeWorkout?.session.id,
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const weeklyValidSets = weeklyVolume.reduce((acc, v) => acc + v.validSets, 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadDashboard();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <FadeInView delay={0}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.brand}>IRONPULSE • {user?.goal.toUpperCase() ?? 'HIPERTROFIA'}</Text>
              <Text style={styles.heroTitle} numberOfLines={1}>
                Olá, {firstName}
              </Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => void toggleTheme()}
                style={styles.headerBtn}
                accessibilityLabel="Alternar modo claro e escuro"
              >
                <Ionicons
                  name={isDark ? 'sunny-outline' : 'moon-outline'}
                  size={20}
                  color={colors.textPrimary}
                />
              </Pressable>
              <Pressable
                onPress={() => navigation.navigate('ReportsExport')}
                style={styles.headerBtn}
              >
                <Ionicons name="document-text-outline" size={20} color={colors.textPrimary} />
              </Pressable>
              <Pressable
                onPress={() => navigation.navigate('Account')}
                style={styles.avatarBtn}
              >
                <Text style={styles.avatarBtnText}>{initials}</Text>
              </Pressable>
            </View>
          </View>
        </FadeInView>

        <FadeInView delay={40}>
          <View style={styles.quickSummaryRow}>
            <View style={styles.quickStatCard}>
              <Ionicons name="flame" size={16} color={colors.primary} />
              <Text style={styles.quickStatValue}>{streak.currentStreak}</Text>
              <Text style={styles.quickStatLabel}>Sequência</Text>
            </View>
            <View style={styles.quickStatCard}>
              <Ionicons name="calendar-outline" size={16} color={colors.secondary} />
              <Text style={styles.quickStatValue}>{streak.activeDaysThisWeek}</Text>
              <Text style={styles.quickStatLabel}>Semana</Text>
            </View>
            <View style={styles.quickStatCard}>
              <Ionicons name="layers-outline" size={16} color={colors.info} />
              <Text style={styles.quickStatValue}>{weeklyValidSets}</Text>
              <Text style={styles.quickStatLabel}>Séries (7d)</Text>
            </View>
          </View>
        </FadeInView>

        {activeWorkout ? (
          <FadeInView delay={70}>
            <Pressable onPress={handleResume} style={styles.activeBanner}>
              <PulseDot color={colors.secondary} size={9} />
              <View style={styles.activeBannerText}>
                <Text style={styles.activeBannerTitle}>
                  Treino ativo: {activeWorkout.session.title}
                </Text>
                <Text style={styles.activeBannerSub}>
                  Em andamento • {formatDurationClock(elapsedSeconds)} • Toque para voltar
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.secondary} />
            </Pressable>
          </FadeInView>
        ) : null}

        <FadeInView delay={90}>
          <NextWorkoutCard
            recommendation={nextWorkout}
            hasActiveWorkout={activeWorkout !== null}
            onStartWorkout={(dayId) => void handleStartRoutineDay(dayId)}
            onResumeWorkout={handleResume}
            onStartEmpty={() => void handleStartEmpty()}
          />
        </FadeInView>

        {nutritionToday ? (
          <FadeInView delay={120}>
            <Card style={styles.dietCard}>
              <View style={styles.dietTop}>
                <View>
                  <Text style={styles.dietTitle}>Dieta & Peso Hoje</Text>
                  <Text style={styles.dietSub}>
                    {nutritionToday.consumedKcal}/{nutritionToday.targetKcal} kcal •{' '}
                    {Math.round(nutritionToday.consumedProteinG)}/{nutritionToday.targetProteinG}g prot
                  </Text>
                </View>
                <Badge
                  label={
                    cloudSync.state === 'synced'
                      ? 'Neon ✓'
                      : cloudSync.state === 'syncing'
                      ? 'Sync...'
                      : 'Offline'
                  }
                  tone={cloudSync.state === 'synced' ? 'success' : 'neutral'}
                />
              </View>

              <AnimatedProgressBar
                progress={
                  nutritionToday.targetProteinG > 0
                    ? Math.min(1, nutritionToday.consumedProteinG / nutritionToday.targetProteinG)
                    : 0
                }
                color={colors.secondary}
                height={6}
              />

              <View style={styles.dietActionsRow}>
                <Pressable
                  onPress={() =>
                    navigation.navigate('MainTabs', {
                      screen: 'Nutrition',
                      params: { openPhotoScanner: true },
                    })
                  }
                  style={[styles.dietQuickBtn, { borderColor: colors.primary, backgroundColor: colors.primaryMuted }]}
                >
                  <Ionicons name="camera" size={14} color={colors.primary} />
                  <Text style={[styles.dietQuickBtnText, { color: colors.primary }]}>
                    Foto IA
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setQuickWeightInput(trendWeightKg ? String(trendWeightKg) : '');
                    setShowQuickWeight(true);
                  }}
                  style={styles.dietQuickBtn}
                >
                  <Ionicons name="scale-outline" size={14} color={colors.secondary} />
                  <Text style={styles.dietQuickBtnText}>
                    {trendWeightKg ? `${trendWeightKg}kg` : '+Peso'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleQuickAddWater()}
                  style={styles.dietQuickBtn}
                >
                  <Ionicons name="water-outline" size={14} color={colors.info} />
                  <Text style={styles.dietQuickBtnText}>
                    +250ml
                  </Text>
                </Pressable>
              </View>
            </Card>
          </FadeInView>
        ) : null}

        <FadeInView delay={150}>
          <ConsistencyHeatmap days={heatmap} streak={streak} />
        </FadeInView>

        <FadeInView delay={210}>
          <WeeklyMuscleVolumeCard volumes={weeklyVolume} />
        </FadeInView>

        <FadeInView delay={260} style={styles.sectionBlock}>
          <SectionHeader
            title="Treinos Recentes"
            subtitle="Últimas sessões concluídas"
            actionLabel="Relatórios"
            onAction={() => navigation.navigate('ReportsExport')}
          />

          {recentSessions.length === 0 ? (
            <Card>
              <EmptyState
                icon="barbell-outline"
                title="Nenhum treino concluído"
                description="Inicie sua primeira sessão para destravar métricas de volume, PRs e sobrecarga progressiva."
                actionLabel="Iniciar Treino Livre"
                onAction={() => void handleStartEmpty()}
              />
            </Card>
          ) : (
            <View style={styles.recentList}>
              {recentSessions.map((session) => (
                <Pressable
                  key={session.id}
                  onPress={() =>
                    navigation.navigate('WorkoutDetail', { sessionId: session.id })
                  }
                >
                  <Card style={styles.recentCard}>
                    <View style={styles.recentTop}>
                      <Text style={styles.recentTitle} numberOfLines={1}>
                        {session.title}
                      </Text>
                      <View style={styles.recentTopRight}>
                        <Badge label={formatShortDate(session.startedAt)} tone="neutral" />
                        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                      </View>
                    </View>
                    <View style={styles.recentMetrics}>
                      <View style={styles.recentMetricItem}>
                        <Ionicons name="barbell" size={14} color={colors.primary} />
                        <Text style={styles.recentMetricText}>
                          {formatTonnage(session.totalTonnage)}
                        </Text>
                      </View>
                      <View style={styles.recentMetricItem}>
                        <Ionicons name="layers-outline" size={14} color={colors.secondary} />
                        <Text style={styles.recentMetricText}>
                          {session.totalValidSets} séries
                        </Text>
                      </View>
                      <View style={styles.recentMetricItem}>
                        <Ionicons name="time-outline" size={14} color={colors.textSecondary} />
                        <Text style={styles.recentMetricText}>
                          {formatDurationMinutesLabel(session.durationSeconds)}
                        </Text>
                      </View>
                    </View>
                  </Card>
                </Pressable>
              ))}
            </View>
          )}
        </FadeInView>
      </ScrollView>

      <ModalSheet
        visible={showQuickWeight}
        title="Peso da Manhã (2 Toques)"
        subtitle={`Hoje • ${formatShortDate(toDateKey(new Date()))}`}
        onClose={() => setShowQuickWeight(false)}
      >
        <Text style={styles.quickModalLabel}>Peso atual (kg)</Text>
        <TextInput
          value={quickWeightInput}
          onChangeText={setQuickWeightInput}
          keyboardType="decimal-pad"
          placeholder={trendWeightKg ? String(trendWeightKg) : '79.5'}
          placeholderTextColor={colors.textMuted}
          style={styles.quickModalInput}
          autoFocus
          selectTextOnFocus
        />
        <View style={{ marginTop: spacing.md }}>
          <Button
            title="Salvar Peso"
            variant="secondary"
            size="lg"
            fullWidth
            onPress={() => void handleSaveQuickWeight()}
          />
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
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerLeft: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  brand: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: colors.primary,
  },
  heroTitle: {
    ...typography.hero,
    fontSize: 25,
    marginTop: 2,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryMuted,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.primary,
  },
  quickSummaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickStatCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    gap: 3,
  },
  quickStatValue: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  quickStatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.secondaryMuted,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  activeBannerText: {
    flex: 1,
  },
  activeBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  activeBannerSub: {
    fontSize: 12,
    color: colors.secondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  sectionBlock: {
    marginTop: spacing.xs,
  },
  recentList: {
    gap: spacing.sm,
  },
  recentCard: {
    padding: spacing.md,
  },
  recentTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  recentTitle: {
    ...typography.bodyBold,
    flex: 1,
  },
  recentMetrics: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
  recentMetricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  recentMetricText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  recentTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dietCard: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  dietTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dietTitle: {
    ...typography.subtitle,
  },
  dietSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  dietActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 2,
  },
  dietQuickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingVertical: 9,
    paddingHorizontal: spacing.sm,
  },
  dietQuickBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  quickModalLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 6,
  },
  quickModalInput: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
}));
