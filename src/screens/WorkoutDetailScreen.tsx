import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Card, StoryShareModal } from '../components';
import { useAppContext, useAuth } from '../context';
import { workoutRepository } from '../repositories';
import { colors, createThemedStyles, radii, SET_TYPE_META, spacing, typography } from '../theme';
import type {
  ActiveWorkoutFull,
  MuscleGroup,
  PostWorkoutSummary,
  PRBadge,
  RootStackParamList,
  WorkoutSet,
} from '../types';
import {
  formatDurationMinutesLabel,
  formatShortDate,
  formatTonnage,
  hapticLight,
  hapticSuccess,
  isWorkingSet,
} from '../utils';

type Route = RouteProp<RootStackParamList, 'WorkoutDetail'>;

function buildSummaryFromFullSession(full: ActiveWorkoutFull): PostWorkoutSummary {
  const musclesSet = new Set<MuscleGroup>();
  const records: PRBadge[] = [];
  const exercises: NonNullable<PostWorkoutSummary['exercises']> = [];
  let rpeSum = 0;
  let rpeCount = 0;

  for (const exItem of full.exercises) {
    const completedWorking = exItem.sets.filter(
      (s) => s.completed && isWorkingSet(s.setType)
    );
    if (completedWorking.length === 0) continue;

    musclesSet.add(exItem.exercise.muscleGroup);
    let topSet = completedWorking[0]!;
    let exVol = 0;
    let hasWeightPr = false;
    let has1rmPr = false;

    for (const ws of completedWorking) {
      exVol += ws.volume;
      if (ws.rpe !== null) {
        rpeSum += ws.rpe;
        rpeCount += 1;
      }
      if (
        ws.effectiveWeight > topSet.effectiveWeight ||
        (ws.effectiveWeight === topSet.effectiveWeight && ws.reps > topSet.reps)
      ) {
        topSet = ws;
      }
      if (ws.isPrWeight) hasWeightPr = true;
      if (ws.isPr1rm) has1rmPr = true;
    }

    if (hasWeightPr) {
      records.push({
        exerciseId: exItem.exerciseId,
        exerciseName: exItem.exercise.name,
        type: 'weight',
        label: 'PR de Carga',
        value: Math.round(topSet.effectiveWeight * 100) / 100,
        previousBest: null,
        unit: 'kg',
      });
    } else if (has1rmPr) {
      records.push({
        exerciseId: exItem.exerciseId,
        exerciseName: exItem.exercise.name,
        type: '1rm',
        label: 'PR de 1RM',
        value: Math.round(topSet.estimated1rm * 100) / 100,
        previousBest: null,
        unit: 'kg',
      });
    }

    const bestSetLabel =
      topSet.weight > 0
        ? `${topSet.weight}kg${topSet.weightMode === 'per_side' ? '/lado' : ''} × ${topSet.reps}`
        : `${topSet.reps} reps`;

    exercises.push({
      exerciseName: exItem.exercise.name,
      muscleGroup: exItem.exercise.muscleGroup,
      completedSets: completedWorking.length,
      bestSetLabel,
      totalVolume: Math.round(exVol * 100) / 100,
    });
  }

  return {
    sessionId: full.session.id,
    title: full.session.title,
    durationSeconds: full.session.durationSeconds,
    totalTonnage: full.session.totalTonnage,
    totalValidSets: full.session.totalValidSets,
    totalExercises: exercises.length,
    avgRpe: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null,
    musclesTrained: Array.from(musclesSet),
    records,
    previousSessionTonnage: null,
    exercises,
    completedAt: full.session.finishedAt ?? full.session.startedAt,
  };
}

interface EditableHistorySetRowProps {
  setItem: WorkoutSet;
  onSave: (setId: string, weight: number, reps: number) => Promise<void>;
}

function EditableHistorySetRow({
  setItem,
  onSave,
}: EditableHistorySetRowProps): React.JSX.Element {
  const styles = getStyles();
  const [weightText, setWeightText] = useState(
    setItem.weight > 0 ? String(setItem.weight) : '0'
  );
  const [repsText, setRepsText] = useState(String(setItem.reps));

  useEffect(() => {
    setWeightText(setItem.weight > 0 ? String(setItem.weight) : '0');
    setRepsText(String(setItem.reps));
  }, [setItem.id, setItem.weight, setItem.reps]);

  const typeMeta = SET_TYPE_META[setItem.setType];
  const hasPr =
    setItem.isPrWeight || setItem.isPr1rm || setItem.isPrVolume || setItem.isPrReps;

  const commitChanges = (): void => {
    const parsedW = parseFloat(weightText.replace(',', '.'));
    const parsedR = parseInt(repsText, 10);
    const nextW = Number.isFinite(parsedW) && parsedW >= 0 ? parsedW : setItem.weight;
    const nextR = Number.isFinite(parsedR) && parsedR >= 0 ? parsedR : setItem.reps;

    if (nextW !== setItem.weight || nextR !== setItem.reps) {
      void onSave(setItem.id, nextW, nextR);
    }
  };

  return (
    <View style={styles.setRow}>
      <View style={[styles.typeBadge, { backgroundColor: typeMeta.bg }]}>
        <Text style={[styles.typeText, { color: typeMeta.color }]}>
          {setItem.setType === 'N' ? String(setItem.setOrder) : typeMeta.short}
        </Text>
      </View>

      <View style={styles.inputGroup}>
        <TextInput
          value={weightText}
          onChangeText={setWeightText}
          onBlur={commitChanges}
          onSubmitEditing={commitChanges}
          keyboardType="decimal-pad"
          selectTextOnFocus
          style={styles.numInput}
        />
        <Text style={styles.unitLabel}>
          {setItem.weightMode === 'per_side' ? 'kg/lado' : 'kg'}
        </Text>
      </View>

      <Text style={styles.timesSep}>×</Text>

      <View style={styles.inputGroup}>
        <TextInput
          value={repsText}
          onChangeText={setRepsText}
          onBlur={commitChanges}
          onSubmitEditing={commitChanges}
          keyboardType="number-pad"
          selectTextOnFocus
          style={styles.numInput}
        />
        <Text style={styles.unitLabel}>reps</Text>
      </View>

      <View style={styles.setRight}>
        {setItem.rpe !== null ? (
          <Text style={styles.rpeHint}>RPE {setItem.rpe}</Text>
        ) : null}
        {hasPr ? (
          <View style={styles.prChip}>
            <Ionicons name="trophy" size={10} color={colors.textInverse} />
            <Text style={styles.prChipText}>PR</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function WorkoutDetailScreen(): React.JSX.Element {
  const styles = getStyles();
  const route = useRoute<Route>();
  const { bumpDataVersion } = useAppContext();
  const { user } = useAuth();

  const [full, setFull] = useState<ActiveWorkoutFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);
  const [showStory, setShowStory] = useState(false);

  const loadSession = useCallback(async () => {
    const data = await workoutRepository.getFullSession(route.params.sessionId);
    setFull(data);
    setLoading(false);
  }, [route.params.sessionId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const handleSaveSet = async (
    setId: string,
    weight: number,
    reps: number
  ): Promise<void> => {
    if (!full) return;
    void hapticLight();
    await workoutRepository.updateSet(setId, { weight, reps });
    await workoutRepository.recalculateCompletedSessionStats(full.session.id);
    await loadSession();
    bumpDataVersion();
    void hapticSuccess();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  if (loading || !full) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const summary = buildSummaryFromFullSession(full);

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Card style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <Badge
              label={formatShortDate(full.session.startedAt)}
              tone="primary"
            />
            {savedNotice ? (
              <Badge label="Alteração salva!" tone="success" />
            ) : null}
          </View>

          <Text style={styles.title}>{full.session.title}</Text>

          <View style={styles.metricsRow}>
            <View style={styles.metricTile}>
              <Ionicons name="barbell" size={16} color={colors.primary} />
              <Text style={styles.metricVal}>
                {formatTonnage(full.session.totalTonnage)}
              </Text>
              <Text style={styles.metricLbl}>Volume</Text>
            </View>
            <View style={styles.metricTile}>
              <Ionicons name="layers-outline" size={16} color={colors.secondary} />
              <Text style={styles.metricVal}>{full.session.totalValidSets}</Text>
              <Text style={styles.metricLbl}>Séries</Text>
            </View>
            <View style={styles.metricTile}>
              <Ionicons name="time-outline" size={16} color={colors.info} />
              <Text style={styles.metricVal}>
                {formatDurationMinutesLabel(full.session.durationSeconds)}
              </Text>
              <Text style={styles.metricLbl}>Duração</Text>
            </View>
          </View>

          <Button
            title="Postar nos Stories"
            size="md"
            fullWidth
            onPress={() => setShowStory(true)}
            icon={<Ionicons name="logo-instagram" size={18} color={colors.textInverse} />}
          />
        </Card>

        <View style={styles.hintRow}>
          <Ionicons name="create-outline" size={14} color={colors.textMuted} />
          <Text style={styles.hintText}>
            Toque em qualquer peso ou repetição abaixo para corrigir — o volume recalcula automaticamente.
          </Text>
        </View>

        {full.exercises.map((exItem) => {
          const completedSets = exItem.sets.filter((s) => s.completed);
          if (completedSets.length === 0) return null;
          return (
            <Card key={exItem.id} style={styles.exCard}>
              <View style={styles.exHeader}>
                <View style={styles.exHeaderLeft}>
                  <Text style={styles.exName}>{exItem.exercise.name}</Text>
                  <Text style={styles.exSub}>
                    {exItem.exercise.muscleGroup} • {exItem.exercise.equipment}
                  </Text>
                </View>
                <Badge
                  label={`${completedSets.filter((s) => isWorkingSet(s.setType)).length} séries`}
                  tone="neutral"
                />
              </View>

              <View style={styles.setsList}>
                {completedSets.map((s) => (
                  <EditableHistorySetRow
                    key={s.id}
                    setItem={s}
                    onSave={handleSaveSet}
                  />
                ))}
              </View>
            </Card>
          );
        })}

        {full.session.notes ? (
          <Card>
            <Text style={styles.notesLabel}>NOTAS DA SESSÃO</Text>
            <Text style={styles.notesBody}>{full.session.notes}</Text>
          </Card>
        ) : null}
      </ScrollView>

      <StoryShareModal
        visible={showStory}
        payload={{
          kind: 'workout',
          summary,
          athleteName: user?.name,
        }}
        onClose={() => setShowStory(false)}
      />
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
  heroCard: {
    gap: spacing.md,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    ...typography.title,
    fontSize: 20,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricTile: {
    flex: 1,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  metricVal: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  metricLbl: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.xs,
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 16,
  },
  exCard: {
    gap: spacing.sm,
  },
  exHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  exHeaderLeft: {
    flex: 1,
  },
  exName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  exSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  setsList: {
    gap: 8,
    marginTop: 4,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    gap: 8,
  },
  typeBadge: {
    width: 26,
    height: 26,
    borderRadius: radii.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  inputGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  numInput: {
    minWidth: 50,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xs,
    paddingHorizontal: 8,
    paddingVertical: 5,
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  unitLabel: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
  },
  timesSep: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textMuted,
  },
  setRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  rpeHint: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  prChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.secondary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  prChipText: {
    fontSize: 10,
    fontWeight: '900',
    color: colors.textInverse,
  },
  notesLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: colors.textMuted,
    marginBottom: 4,
  },
  notesBody: {
    ...typography.body,
    lineHeight: 20,
  },
}));
