import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { fonts, radius, spacing } from '../../../../components/ui';
import { useTheme } from '../../../../hooks/useTheme';

type ApplyFlowHeaderProps = {
  title: string;
  subtitle: string;
  step: number;
  totalSteps: number;
  onBack?: () => void;
};

export function ApplyFlowHeader({
  title,
  subtitle,
  step,
  totalSteps,
  onBack,
}: ApplyFlowHeaderProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const safeStep = Math.max(1, Math.min(step, totalSteps));
  const progress = (safeStep / totalSteps) * 100;
  const segments = Array.from({ length: totalSteps }, (_, index) => index + 1);

  return (
    <View style={styles.wrap}>
      <LinearGradient
        colors={isDark ? ['#120B29', '#2A1E5C', '#4A32A3'] : ['#24124A', '#3F2B96', '#6B46E3']}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={styles.headPanel}
      >
        <View style={styles.patternOne} />
        <View style={styles.patternTwo} />

        <View style={styles.headRow}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            >
              <Ionicons color="#F3EEFF" name="chevron-back" size={20} />
            </Pressable>
          ) : (
            <View style={styles.iconPlaceholder} />
          )}

          <View style={styles.titleWrap}>
            <Text numberOfLines={1} style={styles.title}>
              {title}
            </Text>
            <Text numberOfLines={1} style={styles.subtitle}>
              {subtitle}
            </Text>
          </View>

          <View style={styles.stepBadge}>
            <Text style={styles.stepBadgeText}>
              {safeStep}/{totalSteps}
            </Text>
          </View>
        </View>
      </LinearGradient>

      <View style={styles.track}>
        <View style={[styles.fill, { width: `${progress}%` }]} />
      </View>

      <View style={styles.segmentRow}>
        {segments.map((item) => (
          <View
            key={item}
            style={[styles.segment, item <= safeStep ? styles.segmentActive : styles.segmentIdle]}
          />
        ))}
      </View>
    </View>
  );
}

type ThemeColors = typeof import('../../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    wrap: {
      marginBottom: spacing.l,
      marginTop: spacing.l,
    },
    headPanel: {
      borderColor: isDark ? '#4E3D8C' : '#7B64CC',
      borderRadius: radius.l,
      borderWidth: 1,
      overflow: 'hidden',
      padding: spacing.m,
      position: 'relative',
    },
    patternOne: {
      backgroundColor: 'rgba(189, 168, 255, 0.2)',
      borderRadius: radius.max,
      height: 94,
      position: 'absolute',
      right: -20,
      top: -22,
      width: 94,
    },
    patternTwo: {
      borderColor: 'rgba(221, 211, 255, 0.35)',
      borderRadius: radius.max,
      borderWidth: 2,
      height: 58,
      position: 'absolute',
      right: 8,
      top: 6,
      width: 46,
    },
    headRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: spacing.m,
    },
    iconBtn: {
      alignItems: 'center',
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      borderColor: 'rgba(221, 211, 255, 0.42)',
      borderRadius: radius.max,
      borderWidth: 1,
      height: 38,
      justifyContent: 'center',
      width: 38,
    },
    iconBtnPressed: {
      opacity: 0.8,
      transform: [{ scale: 0.98 }],
    },
    iconPlaceholder: {
      width: 38,
    },
    titleWrap: {
      flex: 1,
    },
    title: {
      color: '#F7F2FF',
      fontFamily: fonts.bold,
      fontSize: 18,
      letterSpacing: -0.2,
    },
    subtitle: {
      color: 'rgba(235, 228, 255, 0.86)',
      fontFamily: fonts.regular,
      fontSize: 12,
      marginTop: 1,
    },
    stepBadge: {
      alignItems: 'center',
      backgroundColor: 'rgba(255, 255, 255, 0.15)',
      borderColor: 'rgba(221, 211, 255, 0.4)',
      borderRadius: radius.max,
      borderWidth: 1,
      justifyContent: 'center',
      minWidth: 54,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
    },
    stepBadgeText: {
      color: '#F2EDFF',
      fontFamily: fonts.bold,
      fontSize: 12,
    },
    track: {
      backgroundColor: isDark ? '#2B2350' : '#E4DCFF',
      borderRadius: radius.max,
      height: 6,
      marginTop: spacing.m,
      overflow: 'hidden',
    },
    fill: {
      backgroundColor: colors.primary,
      borderRadius: radius.max,
      height: 6,
    },
    segmentRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    segment: {
      borderRadius: radius.max,
      flex: 1,
      height: 4,
    },
    segmentActive: {
      backgroundColor: colors.primary,
    },
    segmentIdle: {
      backgroundColor: isDark ? '#33295E' : '#CFC2F8',
    },
  });
