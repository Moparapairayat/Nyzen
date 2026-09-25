import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from './AppIcon';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, spacing, ThemeColors } from './theme';

type EmptyStateProps = {
  title: string;
  subtitle?: string;
  icon?: AppIconName;
  /** A way forward, e.g. a button to create the first item. */
  action?: React.ReactNode;
};

/** What a list shows when there is nothing in it yet. */
export function EmptyState({ title, subtitle, icon = 'archive', action }: EmptyStateProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <View style={styles.icon}>
        <AppIcon name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      paddingVertical: spacing.xl,
      paddingHorizontal: spacing.l,
      alignItems: 'center',
    },
    icon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      marginBottom: spacing.m,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    title: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    subtitle: {
      marginTop: spacing.xs + 2,
      fontSize: 13,
      lineHeight: 19,
      color: colors.body,
      fontFamily: fonts.regular,
      textAlign: 'center',
    },
    action: {
      alignSelf: 'stretch',
      marginTop: spacing.l,
    },
  });
