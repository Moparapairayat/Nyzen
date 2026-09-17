import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../../hooks/useLanguage';
import { useTheme } from '../../hooks/useTheme';
import { fonts, radius, spacing, ThemeColors } from './theme';

type TopBarProps = {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
  compact?: boolean;
};

export function TopBar({ title, subtitle, onBack, right, compact = false }: TopBarProps) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <View style={styles.left}>
        {onBack ? (
          <Pressable onPress={onBack} style={styles.backButton} accessibilityRole="button">
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>
        ) : (
          <View style={styles.backPlaceholder} />
        )}
        <View style={styles.textWrap}>
          <Text numberOfLines={1} style={styles.title}>
            {t(title)}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={styles.subtitle}>
              {t(subtitle)}
            </Text>
          ) : null}
        </View>
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.m,
      paddingBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.background,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    containerCompact: {
      paddingTop: spacing.s,
      paddingBottom: spacing.xs,
    },
    left: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      flex: 1,
      minWidth: 0,
    },
    textWrap: {
      flex: 1,
      minWidth: 0,
    },
    backButton: {
      width: 36,
      height: 36,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backPlaceholder: {
      width: 36,
      height: 36,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 19,
      color: colors.text,
    },
    subtitle: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    right: {
      marginLeft: spacing.s,
      alignItems: 'flex-end',
    },
  });
