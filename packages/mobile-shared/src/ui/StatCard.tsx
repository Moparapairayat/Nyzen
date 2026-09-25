import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, radius, spacing, ThemeColors, ThemeShadows } from './theme';

type StatCardProps = {
  key?: React.Key;
  label: string;
  value: string;
  helper?: string;
};

export function StatCard({ label, value, helper }: StatCardProps) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);

  return (
    <View style={styles.card}>
      <Text numberOfLines={1} style={styles.label}>
        {label}
      </Text>
      <Text numberOfLines={1} style={styles.value}>
        {value}
      </Text>
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) =>
  StyleSheet.create({
    card: {
      flex: 1,
      backgroundColor: colors.card,
      borderRadius: radius.l,
      padding: spacing.l - 2,
      borderWidth: 1,
      borderColor: colors.borderLight,
      ...shadows.soft,
    },
    label: {
      color: colors.body,
      fontSize: 12,
      fontFamily: fonts.regular,
    },
    value: {
      marginTop: spacing.xs,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    helper: {
      marginTop: spacing.xs,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
