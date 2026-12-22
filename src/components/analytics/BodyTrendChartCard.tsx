import React, { useMemo } from 'react';
import { Dimensions, ScrollView, Text, View } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';
import { colors, radii, spacing, typography, createThemedStyles } from '../../theme';
import type { BodyMeasurement, BodyMetricKey } from '../../types';
import { computeWeightTrend7d, formatDayMonthNumeric, round2 } from '../../utils';
import { Badge, Card, Chip } from '../common';

interface BodyTrendChartCardProps {
  measurements: BodyMeasurement[];
  selectedMetric: BodyMetricKey;
  onSelectMetric: (key: BodyMetricKey) => void;
}

const BODY_METRICS: Array<{ key: BodyMetricKey; label: string; unit: string }> = [
  { key: 'weightKg', label: 'Peso', unit: 'kg' },
  { key: 'bodyFatPct', label: '% Gordura', unit: '%' },
  { key: 'armCm', label: 'Braço', unit: 'cm' },
  { key: 'chestCm', label: 'Peito', unit: 'cm' },
  { key: 'waistCm', label: 'Cintura', unit: 'cm' },
  { key: 'thighCm', label: 'Coxa', unit: 'cm' },
];

export function BodyTrendChartCard({
  measurements,
  selectedMetric,
  onSelectMetric,
}: BodyTrendChartCardProps): React.JSX.Element {
  const styles = getStyles();
  const metricInfo =
    BODY_METRICS.find((m) => m.key === selectedMetric) ?? BODY_METRICS[0]!;

  const weightTrend = useMemo(
    () => computeWeightTrend7d(measurements),
    [measurements]
  );

  const isWeight = selectedMetric === 'weightKg';

  const points = useMemo(() => {
    if (isWeight) {
      return weightTrend.points.map((p) => ({
        value: p.rawWeightKg,
        label: formatDayMonthNumeric(p.date),
        dataPointText: `${p.rawWeightKg}`,
      }));
    }
    const asc = [...measurements].reverse();
    return asc
      .map((item) => {
        const val = item[selectedMetric];
        if (val === null || val === undefined) return null;
        return {
          value: val,
          label: formatDayMonthNumeric(item.measuredAt),
          dataPointText: `${val}`,
        };
      })
      .filter(
        (p): p is { value: number; label: string; dataPointText: string } =>
          p !== null
      );
  }, [measurements, selectedMetric, isWeight, weightTrend]);

  const trendLinePoints = useMemo(() => {
    if (!isWeight || weightTrend.points.length < 2) return undefined;
    return weightTrend.points.map((p) => ({
      value: p.trendWeightKg,
    }));
  }, [isWeight, weightTrend]);

  const firstVal = points[0]?.value ?? null;
  const lastVal = points[points.length - 1]?.value ?? null;
  const delta =
    firstVal !== null && lastVal !== null && points.length >= 2
      ? round2(lastVal - firstVal)
      : null;

  const chartWidth = Math.max(240, Dimensions.get('window').width - 104);
  const spacingPx =
    points.length > 1
      ? Math.max(50, Math.floor((chartWidth - 30) / (points.length - 1)))
      : 60;

  const minVal = points.reduce(
    (m, p) => (p.value < m ? p.value : m),
    points[0]?.value ?? 0
  );
  const maxVal = points.reduce(
    (m, p) => (p.value > m ? p.value : m),
    points[0]?.value ?? 10
  );
  const yOffset = Math.max(
    0,
    Math.floor(minVal - Math.max(1, (maxVal - minVal) * 0.4))
  );

  return (
    <Card>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Tendência Corporal</Text>
          <Text style={styles.subtitle}>
            {isWeight
              ? 'Peso real + Média móvel 7 dias (EMA)'
              : `${metricInfo.label} (${metricInfo.unit})`}
          </Text>
        </View>
        {isWeight && weightTrend.weeklyRateKg !== null ? (
          <Badge
            label={`${weightTrend.weeklyRateKg >= 0 ? '+' : ''}${weightTrend.weeklyRateKg} kg/sem`}
            tone="primary"
          />
        ) : delta !== null ? (
          <Badge
            label={`${delta >= 0 ? '+' : ''}${delta} ${metricInfo.unit}`}
            tone={
              selectedMetric === 'waistCm' || selectedMetric === 'bodyFatPct'
                ? delta <= 0
                  ? 'success'
                  : 'warning'
                : delta >= 0
                ? 'success'
                : 'warning'
            }
          />
        ) : null}
      </View>

      {isWeight && weightTrend.latestTrendKg !== null ? (
        <View style={styles.trendKpiRow}>
          <View style={styles.trendKpi}>
            <Text style={styles.trendKpiVal}>{weightTrend.latestTrendKg} kg</Text>
            <Text style={styles.trendKpiLbl}>Tendência 7d</Text>
          </View>
          <View style={styles.trendKpi}>
            <Text style={styles.trendKpiVal}>{weightTrend.latestRawKg} kg</Text>
            <Text style={styles.trendKpiLbl}>Última balança</Text>
          </View>
          <View style={styles.trendKpi}>
            <Text style={[styles.trendKpiVal, { color: colors.primary }]}>
              {weightTrend.weeklyRateKg !== null
                ? `${weightTrend.weeklyRateKg >= 0 ? '+' : ''}${weightTrend.weeklyRateKg}`
                : '—'}
            </Text>
            <Text style={styles.trendKpiLbl}>kg / semana</Text>
          </View>
        </View>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chips}
      >
        {BODY_METRICS.map((m) => (
          <Chip
            key={m.key}
            label={m.label}
            selected={selectedMetric === m.key}
            onPress={() => onSelectMetric(m.key)}
            accentColor={colors.secondary}
          />
        ))}
      </ScrollView>

      {points.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            Nenhum registro de {metricInfo.label.toLowerCase()} ainda.
          </Text>
        </View>
      ) : (
        <View style={styles.chartWrap}>
          <LineChart
            data={points}
            data2={trendLinePoints}
            width={chartWidth}
            height={175}
            spacing={spacingPx}
            initialSpacing={18}
            endSpacing={18}
            color={isWeight ? colors.textMuted : colors.secondary}
            color2={colors.primary}
            thickness={isWeight ? 2 : 3}
            thickness2={3}
            areaChart={!isWeight}
            curved
            startFillColor={colors.secondary}
            endFillColor={colors.surface}
            startOpacity={0.25}
            endOpacity={0.02}
            dataPointsColor={isWeight ? colors.secondary : colors.secondary}
            dataPointsColor2={colors.primary}
            dataPointsRadius={4}
            dataPointsRadius2={3}
            textColor={colors.textSecondary}
            textFontSize={10}
            textShiftY={-8}
            textShiftX={-6}
            yAxisTextStyle={styles.axisText}
            xAxisLabelTextStyle={styles.axisText}
            yAxisColor={colors.border}
            xAxisColor={colors.border}
            rulesColor={colors.borderSubtle}
            rulesType="dashed"
            noOfSections={4}
            yAxisOffset={yOffset}
          />
          {isWeight && trendLinePoints ? (
            <View style={styles.legendRow}>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: colors.primary }]} />
                <Text style={styles.legendText}>Tendência 7d (EMA)</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: colors.secondary }]} />
                <Text style={styles.legendText}>Peso diário (balança)</Text>
              </View>
            </View>
          ) : null}
        </View>
      )}
    </Card>
  );
}

const getStyles = createThemedStyles(() => ({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  title: {
    ...typography.subtitle,
  },
  subtitle: {
    ...typography.caption,
    marginTop: 2,
  },
  trendKpiRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  trendKpi: {
    flex: 1,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
  },
  trendKpiVal: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  trendKpiLbl: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 2,
  },
  chips: {
    marginBottom: spacing.md,
  },
  chartWrap: {
    overflow: 'hidden',
  },
  axisText: {
    color: colors.textMuted,
    fontSize: 10,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.lg,
    marginTop: spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  emptyBox: {
    paddingVertical: spacing.xxl,
    alignItems: 'center',
  },
  emptyText: {
    ...typography.caption,
  },
}));
