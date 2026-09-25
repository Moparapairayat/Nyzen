import React, { useMemo } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, radius, spacing, ThemeColors, ThemeShadows } from './theme';

type CardProps = {
  key?: React.Key;
  title?: string;
  subtitle?: string;
  children?: React.ReactNode;
  dense?: boolean;
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Card({ title, subtitle, children, dense = false, elevated = false, style }: CardProps) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);

  return (
    <View style={[styles.card, dense && styles.cardDense, elevated && styles.cardElevated, style]}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      padding: spacing.l - 2,
      marginBottom: spacing.m,
      borderWidth: 1,
      borderColor: colors.borderLight,
      ...shadows.soft,
    },
    cardDense: {
      padding: spacing.m,
      marginBottom: spacing.s,
      borderRadius: radius.l,
    },
    cardElevated: {
      ...shadows.lift,
    },
    title: {
      fontSize: 16,
      lineHeight: 22,
      fontFamily: fonts.bold,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    subtitle: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.body,
      fontFamily: fonts.regular,
      marginBottom: spacing.s,
    },
  });
