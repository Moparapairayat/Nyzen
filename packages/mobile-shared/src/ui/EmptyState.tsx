import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../lib/hooks/useLanguage';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, spacing, ThemeColors } from './theme';

type EmptyStateProps = {
  title: string;
  subtitle?: string;
};

export function EmptyState({ title, subtitle }: EmptyStateProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t(title)}</Text>
      {subtitle ? <Text style={styles.subtitle}>{t(subtitle)}</Text> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      paddingVertical: spacing.l,
      alignItems: 'center',
    },
    title: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.s,
      fontSize: 12,
      color: colors.body,
      fontFamily: fonts.regular,
      textAlign: 'center',
    },
  });

