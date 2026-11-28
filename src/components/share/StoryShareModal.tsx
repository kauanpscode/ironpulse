import React, { useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, createThemedStyles, radii, spacing } from '../../theme';
import type {
  PostWorkoutSummary,
  RoutineDayWithExercises,
  RoutineWithDays,
} from '../../types';
import {
  formatDurationMinutesLabel,
  formatTonnage,
  hapticSuccess,
} from '../../utils';
import { Button } from '../common';

type StoryStyleKey = 'obsidian' | 'inferno' | 'clean';

interface StoryPalette {
  label: string;
  gradient: [string, string, string];
  cardBg: string;
  cardBorder: string;
  titleColor: string;
  textColor: string;
  mutedColor: string;
  accent: string;
  accentSoft: string;
  secondary: string;
  secondarySoft: string;
}

const STORY_PALETTES: Record<StoryStyleKey, StoryPalette> = {
  obsidian: {
    label: 'Iron Dark',
    gradient: ['#0A0A0D', '#161318', '#0C0C10'],
    cardBg: 'rgba(255, 255, 255, 0.06)',
    cardBorder: 'rgba(255, 255, 255, 0.11)',
    titleColor: '#FFFFFF',
    textColor: '#F4F4F5',
    mutedColor: '#A1A1AA',
    accent: '#F97316',
    accentSoft: 'rgba(249, 115, 22, 0.18)',
    secondary: '#84CC16',
    secondarySoft: 'rgba(132, 204, 22, 0.18)',
  },
  inferno: {
    label: 'Sunset Fire',
    gradient: ['#230D05', '#170B08', '#0D0A0C'],
    cardBg: 'rgba(255, 160, 90, 0.08)',
    cardBorder: 'rgba(249, 115, 22, 0.25)',
    titleColor: '#FFF7ED',
    textColor: '#FFEDD5',
    mutedColor: '#D6B8A6',
    accent: '#FB923C',
    accentSoft: 'rgba(251, 146, 60, 0.22)',
    secondary: '#FACC15',
    secondarySoft: 'rgba(250, 204, 21, 0.2)',
  },
  clean: {
    label: 'Clean Light',
    gradient: ['#FFFFFF', '#F6F7FB', '#EBEEF5'],
    cardBg: 'rgba(17, 19, 24, 0.04)',
    cardBorder: 'rgba(17, 19, 24, 0.10)',
    titleColor: '#111318',
    textColor: '#1F2937',
    mutedColor: '#6B7280',
    accent: '#EA580C',
    accentSoft: 'rgba(234, 88, 12, 0.13)',
    secondary: '#16A34A',
    secondarySoft: 'rgba(22, 163, 74, 0.14)',
  },
};

export type StorySharePayload =
  | {
      kind: 'workout';
      summary: PostWorkoutSummary;
      athleteName?: string;
    }
  | {
      kind: 'routine';
      routine: RoutineWithDays;
      athleteName?: string;
    }
  | {
      kind: 'routine_day';
      routineName: string;
      splitType: string;
      day: RoutineDayWithExercises;
      athleteName?: string;
    };

interface StoryShareModalProps {
  visible: boolean;
  payload: StorySharePayload | null;
  onClose: () => void;
}

function formatStoryDate(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  return date
    .toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    .toUpperCase();
}

function buildTextSummary(payload: StorySharePayload): string {
  if (payload.kind === 'workout') {
    const s = payload.summary;
    const lines = [
      `🔥 TREINO CONCLUÍDO — ${s.title}`,
      `📅 ${formatStoryDate(s.completedAt)}`,
      `⚡ Tonelagem: ${formatTonnage(s.totalTonnage)} | ⏱ ${formatDurationMinutesLabel(s.durationSeconds)} | 📊 ${s.totalValidSets} séries`,
    ];
    if (s.records.length > 0) {
      lines.push(`🏆 ${s.records.length} recorde(s) batido(s)!`);
    }
    if (s.exercises && s.exercises.length > 0) {
      lines.push('');
      for (const ex of s.exercises) {
        lines.push(`• ${ex.exerciseName}: ${ex.completedSets}× (${ex.bestSetLabel})`);
      }
    }
    lines.push('', 'Registrado no IronPulse 💪');
    return lines.join('\n');
  }

  if (payload.kind === 'routine_day') {
    const lines = [
      `⚡ FICHA DE TREINO — ${payload.day.name}`,
      `📋 ${payload.routineName} (${payload.splitType})`,
      '',
    ];
    for (const rx of payload.day.exercises) {
      lines.push(
        `• ${rx.exercise.name} — ${rx.targetSets}×${rx.repMin}–${rx.repMax} (${rx.restSeconds}s)`
      );
    }
    lines.push('', 'Montado no IronPulse 💪');
    return lines.join('\n');
  }

  const lines = [
    `⚡ MINHA FICHA — ${payload.routine.name} (${payload.routine.splitType})`,
    '',
  ];
  for (const day of payload.routine.days) {
    lines.push(`📌 ${day.name} (${day.exercises.length} exercícios)`);
    for (const rx of day.exercises) {
      lines.push(`   • ${rx.exercise.name} — ${rx.targetSets}×${rx.repMin}–${rx.repMax}`);
    }
    lines.push('');
  }
  lines.push('Montado no IronPulse 💪');
  return lines.join('\n');
}

export function StoryShareModal({
  visible,
  payload,
  onClose,
}: StoryShareModalProps): React.JSX.Element {
  const styles = getStyles();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cardRef = useRef<any>(null);
  const [styleKey, setStyleKey] = useState<StoryStyleKey>('obsidian');
  const [sharing, setSharing] = useState(false);

  if (!payload) {
    return <View />;
  }

  const palette = STORY_PALETTES[styleKey];

  const handleShareImage = async (): Promise<void> => {
    if (Platform.OS === 'web') {
      await handleShareText();
      return;
    }

    setSharing(true);
    try {
      const uri = await captureRef(cardRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert('Indisponível', 'O compartilhamento de imagens não está disponível neste dispositivo.');
        return;
      }
      void hapticSuccess();
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Compartilhar nos Stories',
        UTI: 'public.png',
      });
    } catch (err) {
      Alert.alert(
        'Erro ao gerar imagem',
        err instanceof Error ? err.message : 'Não foi possível gerar a imagem do card.'
      );
    } finally {
      setSharing(false);
    }
  };

  const handleShareText = async (): Promise<void> => {
    try {
      await Share.share({
        message: buildTextSummary(payload),
      });
    } catch {
      // User cancelled share
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={colors.textPrimary} />
          </Pressable>
          <View style={styles.topCenter}>
            <Text style={styles.topTitle}>Card para Stories</Text>
            <Text style={styles.topSub}>Formato 9:16 pronto para Instagram / WhatsApp</Text>
          </View>
          <View style={styles.closePlaceholder} />
        </View>

        <View style={styles.styleSelector}>
          {(Object.keys(STORY_PALETTES) as StoryStyleKey[]).map((key) => {
            const active = styleKey === key;
            return (
              <Pressable
                key={key}
                onPress={() => setStyleKey(key)}
                style={[styles.styleChip, active && styles.styleChipActive]}
              >
                <Text style={[styles.styleChipText, active && styles.styleChipTextActive]}>
                  {STORY_PALETTES[key].label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          contentContainerStyle={styles.previewWrap}
          showsVerticalScrollIndicator={false}
        >
          <View ref={cardRef} collapsable={false} style={styles.captureFrame}>
            <LinearGradient
              colors={palette.gradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={cardStyles.storyCanvas}
            >
              {/* Decorative accent glow */}
              <View
                style={[
                  cardStyles.glowOrbTop,
                  { backgroundColor: palette.accentSoft },
                ]}
              />
              <View
                style={[
                  cardStyles.glowOrbBottom,
                  { backgroundColor: palette.secondarySoft },
                ]}
              />

              {/* Header */}
              <View style={cardStyles.storyHeader}>
                <View style={cardStyles.brandRow}>
                  <View
                    style={[
                      cardStyles.brandDot,
                      { backgroundColor: palette.accent },
                    ]}
                  />
                  <Text style={[cardStyles.brandName, { color: palette.accent }]}>
                    IRONPULSE
                  </Text>
                </View>
                <Text style={[cardStyles.dateLabel, { color: palette.mutedColor }]}>
                  {payload.kind === 'workout'
                    ? formatStoryDate(payload.summary.completedAt)
                    : payload.kind === 'routine_day'
                      ? payload.splitType.toUpperCase()
                      : payload.routine.splitType.toUpperCase()}
                </Text>
              </View>

              {/* WORKOUT SUMMARY STORY */}
              {payload.kind === 'workout' ? (
                <View style={cardStyles.storyBody}>
                  <View
                    style={[
                      cardStyles.kickerPill,
                      { backgroundColor: palette.secondarySoft },
                    ]}
                  >
                    <Ionicons name="checkmark-circle" size={13} color={palette.secondary} />
                    <Text style={[cardStyles.kickerText, { color: palette.secondary }]}>
                      TREINO CONCLUÍDO
                    </Text>
                  </View>

                  <Text
                    style={[cardStyles.heroTitle, { color: palette.titleColor }]}
                    numberOfLines={2}
                  >
                    {payload.summary.title}
                  </Text>

                  {/* Big Metrics */}
                  <View style={cardStyles.metricsRow}>
                    <View
                      style={[
                        cardStyles.metricBox,
                        {
                          backgroundColor: palette.cardBg,
                          borderColor: palette.cardBorder,
                        },
                      ]}
                    >
                      <Text style={[cardStyles.metricVal, { color: palette.accent }]}>
                        {formatTonnage(payload.summary.totalTonnage)}
                      </Text>
                      <Text style={[cardStyles.metricLbl, { color: palette.mutedColor }]}>
                        VOLUME
                      </Text>
                    </View>
                    <View
                      style={[
                        cardStyles.metricBox,
                        {
                          backgroundColor: palette.cardBg,
                          borderColor: palette.cardBorder,
                        },
                      ]}
                    >
                      <Text style={[cardStyles.metricVal, { color: palette.titleColor }]}>
                        {formatDurationMinutesLabel(payload.summary.durationSeconds)}
                      </Text>
                      <Text style={[cardStyles.metricLbl, { color: palette.mutedColor }]}>
                        DURAÇÃO
                      </Text>
                    </View>
                    <View
                      style={[
                        cardStyles.metricBox,
                        {
                          backgroundColor: palette.cardBg,
                          borderColor: palette.cardBorder,
                        },
                      ]}
                    >
                      <Text style={[cardStyles.metricVal, { color: palette.secondary }]}>
                        {payload.summary.totalValidSets}
                      </Text>
                      <Text style={[cardStyles.metricLbl, { color: palette.mutedColor }]}>
                        SÉRIES
                      </Text>
                    </View>
                  </View>

                  {/* PR Banner */}
                  {payload.summary.records.length > 0 ? (
                    <View
                      style={[
                        cardStyles.prBanner,
                        {
                          backgroundColor: palette.secondarySoft,
                          borderColor: palette.secondary,
                        },
                      ]}
                    >
                      <Ionicons name="trophy" size={15} color={palette.secondary} />
                      <Text
                        style={[cardStyles.prBannerText, { color: palette.titleColor }]}
                        numberOfLines={1}
                      >
                        {payload.summary.records.length}{' '}
                        {payload.summary.records.length === 1
                          ? 'NOVO RECORDE BATIDO'
                          : 'NOVOS RECORDES BATIDOS'}
                      </Text>
                    </View>
                  ) : null}

                  {/* Exercise list */}
                  <View
                    style={[
                      cardStyles.listCard,
                      {
                        backgroundColor: palette.cardBg,
                        borderColor: palette.cardBorder,
                      },
                    ]}
                  >
                    <Text style={[cardStyles.listHeader, { color: palette.mutedColor }]}>
                      EXERCÍCIOS REALIZADOS
                    </Text>
                    {(payload.summary.exercises ?? []).slice(0, 8).map((ex, idx) => (
                      <View
                        key={`${ex.exerciseName}-${idx}`}
                        style={[
                          cardStyles.listRow,
                          idx > 0 && { borderTopWidth: 1, borderTopColor: palette.cardBorder },
                        ]}
                      >
                        <Text
                          style={[cardStyles.listExName, { color: palette.textColor }]}
                          numberOfLines={1}
                        >
                          {ex.exerciseName}
                        </Text>
                        <Text style={[cardStyles.listExVal, { color: palette.accent }]}>
                          {ex.completedSets}× • {ex.bestSetLabel}
                        </Text>
                      </View>
                    ))}
                    {(payload.summary.exercises?.length ?? 0) > 8 ? (
                      <Text style={[cardStyles.moreText, { color: palette.mutedColor }]}>
                        +{(payload.summary.exercises?.length ?? 0) - 8} exercícios
                      </Text>
                    ) : null}
                  </View>
                </View>
              ) : payload.kind === 'routine_day' ? (
                /* SINGLE DAY ROUTINE STORY */
                <View style={cardStyles.storyBody}>
                  <View
                    style={[
                      cardStyles.kickerPill,
                      { backgroundColor: palette.accentSoft },
                    ]}
                  >
                    <Ionicons name="barbell" size={13} color={palette.accent} />
                    <Text style={[cardStyles.kickerText, { color: palette.accent }]}>
                      TREINO DO DIA
                    </Text>
                  </View>

                  <Text
                    style={[cardStyles.heroTitle, { color: palette.titleColor }]}
                    numberOfLines={2}
                  >
                    {payload.day.name}
                  </Text>
                  <Text style={[cardStyles.subHero, { color: palette.mutedColor }]}>
                    {payload.routineName} • ~{payload.day.estimatedMinutes} min
                  </Text>

                  <View
                    style={[
                      cardStyles.listCard,
                      {
                        backgroundColor: palette.cardBg,
                        borderColor: palette.cardBorder,
                      },
                    ]}
                  >
                    <Text style={[cardStyles.listHeader, { color: palette.mutedColor }]}>
                      EXERCÍCIOS ({payload.day.exercises.length})
                    </Text>
                    {payload.day.exercises.slice(0, 9).map((rx, idx) => (
                      <View
                        key={rx.id}
                        style={[
                          cardStyles.listRow,
                          idx > 0 && { borderTopWidth: 1, borderTopColor: palette.cardBorder },
                        ]}
                      >
                        <View style={cardStyles.listLeft}>
                          <Text
                            style={[cardStyles.listExName, { color: palette.textColor }]}
                            numberOfLines={1}
                          >
                            {idx + 1}. {rx.exercise.name}
                          </Text>
                          <Text style={[cardStyles.listExSub, { color: palette.mutedColor }]}>
                            {rx.exercise.muscleGroup} • descanso {rx.restSeconds}s
                          </Text>
                        </View>
                        <View
                          style={[
                            cardStyles.targetPill,
                            { backgroundColor: palette.accentSoft },
                          ]}
                        >
                          <Text style={[cardStyles.targetPillText, { color: palette.accent }]}>
                            {rx.targetSets}×{rx.repMin}–{rx.repMax}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              ) : (
                /* FULL ROUTINE OVERVIEW STORY */
                <View style={cardStyles.storyBody}>
                  <View
                    style={[
                      cardStyles.kickerPill,
                      { backgroundColor: palette.accentSoft },
                    ]}
                  >
                    <Ionicons name="flash" size={13} color={palette.accent} />
                    <Text style={[cardStyles.kickerText, { color: palette.accent }]}>
                      MINHA FICHA DE TREINO
                    </Text>
                  </View>

                  <Text
                    style={[cardStyles.heroTitle, { color: palette.titleColor }]}
                    numberOfLines={2}
                  >
                    {payload.routine.name}
                  </Text>
                  <Text style={[cardStyles.subHero, { color: palette.mutedColor }]}>
                    {payload.routine.days.length} dias •{' '}
                    {payload.routine.days.reduce((sum, d) => sum + d.exercises.length, 0)}{' '}
                    exercícios no total
                  </Text>

                  <View style={cardStyles.daysStack}>
                    {payload.routine.days.slice(0, 5).map((day, dIdx) => (
                      <View
                        key={day.id}
                        style={[
                          cardStyles.dayMiniCard,
                          {
                            backgroundColor: palette.cardBg,
                            borderColor: palette.cardBorder,
                          },
                        ]}
                      >
                        <View style={cardStyles.dayMiniHeader}>
                          <Text
                            style={[cardStyles.dayMiniTitle, { color: palette.titleColor }]}
                            numberOfLines={1}
                          >
                            {dIdx + 1}. {day.name}
                          </Text>
                          <Text style={[cardStyles.dayMiniCount, { color: palette.accent }]}>
                            {day.exercises.length} ex
                          </Text>
                        </View>
                        <Text
                          style={[cardStyles.dayMiniExList, { color: palette.mutedColor }]}
                          numberOfLines={2}
                        >
                          {day.exercises.map((rx) => rx.exercise.name).join(' • ')}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Footer */}
              <View
                style={[
                  cardStyles.storyFooter,
                  { borderTopColor: palette.cardBorder },
                ]}
              >
                <Text style={[cardStyles.footerLeft, { color: palette.mutedColor }]}>
                  {payload.athleteName ? `ATLETA: ${payload.athleteName.toUpperCase()}` : 'HYPERTROPHY LOG'}
                </Text>
                <Text style={[cardStyles.footerRight, { color: palette.accent }]}>
                  IRONPULSE APP
                </Text>
              </View>
            </LinearGradient>
          </View>
        </ScrollView>

        <View style={styles.footerActions}>
          <Button
            title={Platform.OS === 'web' ? 'Compartilhar Resumo' : 'Compartilhar nos Stories'}
            size="lg"
            fullWidth
            loading={sharing}
            onPress={() => void handleShareImage()}
            icon={<Ionicons name="logo-instagram" size={20} color={colors.textInverse} />}
          />
          {Platform.OS !== 'web' ? (
            <Button
              title="Enviar como Texto (WhatsApp)"
              variant="ghost"
              size="md"
              fullWidth
              onPress={() => void handleShareText()}
              icon={<Ionicons name="share-social-outline" size={18} color={colors.textPrimary} />}
            />
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const getStyles = createThemedStyles(() => ({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closePlaceholder: {
    width: 38,
  },
  topCenter: {
    flex: 1,
    alignItems: 'center',
  },
  topTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  topSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  styleSelector: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  styleChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  styleChipActive: {
    backgroundColor: colors.primaryMuted,
    borderColor: colors.primary,
  },
  styleChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  styleChipTextActive: {
    color: colors.primary,
  },
  previewWrap: {
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  captureFrame: {
    width: 324,
    minHeight: 576,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  footerActions: {
    padding: spacing.lg,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
}));

const cardStyles = StyleSheet.create({
  storyCanvas: {
    width: 324,
    minHeight: 576,
    padding: 20,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  glowOrbTop: {
    position: 'absolute',
    top: -60,
    right: -50,
    width: 190,
    height: 190,
    borderRadius: 95,
  },
  glowOrbBottom: {
    position: 'absolute',
    bottom: -70,
    left: -60,
    width: 200,
    height: 200,
    borderRadius: 100,
  },
  storyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  brandName: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
  dateLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  storyBody: {
    flex: 1,
    gap: 10,
  },
  kickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  kickerText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
    lineHeight: 26,
  },
  subHero: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: -4,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  metricBox: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  metricVal: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  metricLbl: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  prBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  prBannerText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  listCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  listHeader: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginBottom: 6,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 8,
  },
  listLeft: {
    flex: 1,
  },
  listExName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  listExSub: {
    fontSize: 10,
    marginTop: 1,
  },
  listExVal: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  targetPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  targetPillText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  moreText: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  daysStack: {
    gap: 8,
  },
  dayMiniCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  dayMiniHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  dayMiniTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
  },
  dayMiniCount: {
    fontSize: 11,
    fontWeight: '800',
  },
  dayMiniExList: {
    fontSize: 10,
    lineHeight: 14,
  },
  storyFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 14,
  },
  footerLeft: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  footerRight: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
});
