import React from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii, spacing, createThemedStyles } from '../../theme';

export type BadgeTone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'purple' | 'neutral';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  style?: StyleProp<ViewStyle>;
}

function getTonePalette(tone: BadgeTone): { bg: string; fg: string } {
  switch (tone) {
    case 'primary': return { bg: colors.primaryMuted, fg: colors.primary };
    case 'success': return { bg: colors.successMuted, fg: colors.success };
    case 'warning': return { bg: colors.warningMuted, fg: colors.warning };
    case 'danger': return { bg: colors.dangerMuted, fg: colors.danger };
    case 'info': return { bg: colors.infoMuted, fg: colors.info };
    case 'purple': return { bg: colors.purpleMuted, fg: colors.purple };
    default: return { bg: colors.surfaceElevated, fg: colors.textSecondary };
  }
}

export function Badge({ label, tone = 'neutral', style }: BadgeProps): React.JSX.Element {
  const styles = getStyles();
  const palette = getTonePalette(tone);
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }, style]}>
      <Text style={[styles.text, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const getStyles = createThemedStyles(() => ({
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
}));
