import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../lib/hooks/useLanguage';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, spacing, ThemeColors } from './theme';

type SectionProps = {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  right?: React.ReactNode;
};

export function Section({ title, subtitle, children, right }: SectionProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.left}>
          <Text style={styles.title}>{t(title)}</Text>
          {subtitle ? <Text style={styles.subtitle}>{t(subtitle)}</Text> : null}
        </View>
        {right ? <View>{right}</View> : null}
      </View>
      {children}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      marginBottom: spacing.m,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
      gap: spacing.s,
    },
    left: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontSize: 16,
      lineHeight: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.xxs,
      fontSize: 12,
      color: colors.body,
      fontFamily: fonts.regular,
    },
  });
