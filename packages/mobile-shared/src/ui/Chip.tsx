import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useLanguage } from '../lib/hooks/useLanguage';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, radius, spacing, ThemeColors } from './theme';

type ChipProps = {
  key?: React.Key;
  label: string;
  selected?: boolean;
  onPress?: () => void;
};

export function Chip({ label, selected, onPress }: ChipProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        selected && styles.selected,
        pressed && Boolean(onPress) && styles.pressed,
      ]}
      disabled={!onPress}
    >
      <Text style={[styles.label, selected && styles.labelSelected]}>{t(label)}</Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    base: {
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: spacing.s + 2,
      paddingVertical: spacing.xs + 4,
      backgroundColor: colors.surfaceAlt,
      marginRight: spacing.s,
      marginBottom: spacing.s,
    },
    selected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    pressed: {
      opacity: 0.86,
    },
    label: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    labelSelected: {
      color: colors.primary,
      fontFamily: fonts.bold,
    },
  });
