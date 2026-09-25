import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../lib/hooks/useLanguage';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, radius, spacing, ThemeColors } from './theme';

type ListItemProps = {
  key?: React.Key;
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  noDivider?: boolean;
};

export function ListItem({ title, subtitle, left, right, onPress, noDivider = false }: ListItemProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        noDivider && styles.rowNoDivider,
        pressed && Boolean(onPress) && styles.rowPressed,
      ]}
      disabled={!onPress}
    >
      {left ? <View style={styles.left}>{left}</View> : null}
      <View style={styles.texts}>
        <Text style={styles.title}>{t(title)}</Text>
        {subtitle ? <Text style={styles.subtitle}>{t(subtitle)}</Text> : null}
      </View>
      {right ? (
        <View style={styles.right}>
          {typeof right === 'string' ? <Text style={styles.rightText}>{t(right)}</Text> : right}
        </View>
      ) : null}
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      paddingVertical: spacing.m - 2,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: radius.m,
    },
    rowNoDivider: {
      borderBottomWidth: 0,
    },
    rowPressed: {
      backgroundColor: colors.surfaceAlt,
    },
    left: {
      marginRight: spacing.s,
    },
    texts: {
      flex: 1,
      paddingRight: spacing.s,
      minWidth: 0,
    },
    title: {
      fontSize: 15,
      color: colors.text,
      fontFamily: fonts.bold,
    },
    subtitle: {
      marginTop: spacing.xs,
      fontSize: 12,
      color: colors.body,
      fontFamily: fonts.regular,
    },
    right: {
      marginLeft: spacing.s,
      alignItems: 'flex-end',
    },
    rightText: {
      fontSize: 13,
      color: colors.primary,
      fontFamily: fonts.bold,
    },
  });
