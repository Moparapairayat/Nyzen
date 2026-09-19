import React, { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { useLanguage } from '../../../hooks/useLanguage';
import { useTheme } from '../../../hooks/useTheme';
import { userImages } from '../../../media/userImages';

type KycStepHeaderProps = {
  step: number;
  total: number;
  title: string;
  subtitle?: string;
};

export function KycStepHeader({ step, total, title, subtitle }: KycStepHeaderProps) {
  const { t } = useLanguage();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const progress = Math.min(Math.max(step / total, 0), 1);
  const steps = Array.from({ length: total }, (_, index) => index + 1);
  const gradientColors = isDark ? gradients.brandSoft : ['#F4F9F9', '#EAF5F3'];

  return (
    <LinearGradient colors={gradientColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconBadge}>
          <AppIcon ionicon="shield-checkmark-outline" size={20} color={colors.primary} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.kicker}>
            {t('Step')} {step} {t('of')} {total}
          </Text>
          <Text style={styles.title}>{t(title)}</Text>
          {subtitle ? <Text style={styles.subtitle}>{t(subtitle)}</Text> : null}
        </View>
        <View style={styles.brandBadge}>
          <Image source={userImages.logoIcon} style={styles.brandLogo} resizeMode="contain" />
        </View>
      </View>
      <View style={styles.metaRow}>
        <View style={styles.metaPill}>
          <AppIcon ionicon="lock-closed-outline" size={12} color={colors.primary} />
          <Text style={styles.metaText}>{t('Encrypted')}</Text>
        </View>
        <View style={styles.metaPill}>
          <AppIcon ionicon="time-outline" size={12} color={colors.primary} />
          <Text style={styles.metaText}>{t('3-4 min')}</Text>
        </View>
        <View style={styles.metaPill}>
          <AppIcon ionicon="checkmark-circle-outline" size={12} color={colors.primary} />
          <Text style={styles.metaText}>{t('Compliant')}</Text>
        </View>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
      </View>
      <View style={styles.segmentRow}>
        {steps.map((item) => (
          <View
            key={`step-${item}`}
            style={[styles.segment, item <= step ? styles.segmentActive : styles.segmentInactive]}
          />
        ))}
      </View>
    </LinearGradient>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    card: {
      marginBottom: spacing.m,
      borderRadius: radius.xl,
      padding: spacing.m,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    iconBadge: {
      width: 46,
      height: 46,
      borderRadius: 14,
      backgroundColor: isDark ? colors.surface : colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerText: {
      flex: 1,
    },
    brandBadge: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    brandLogo: {
      width: 22,
      height: 22,
    },
    kicker: {
      fontFamily: fonts.bold,
      fontSize: 11,
      lineHeight: 15,
      color: colors.primary,
      textTransform: 'uppercase',
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 16,
      lineHeight: 22,
      color: colors.text,
      marginTop: spacing.xs,
    },
    subtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
    },
    metaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: isDark ? colors.surface : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    metaText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      lineHeight: 15,
      color: colors.primary,
    },
    track: {
      marginTop: spacing.m,
      height: 8,
      borderRadius: 999,
      backgroundColor: isDark ? colors.border : 'rgba(15, 23, 42, 0.08)',
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      backgroundColor: colors.primary,
      borderRadius: 999,
    },
    segmentRow: {
      flexDirection: 'row',
      gap: spacing.xs,
      marginTop: spacing.s,
    },
    segment: {
      flex: 1,
      height: 4,
      borderRadius: 999,
    },
    segmentActive: {
      backgroundColor: colors.primary,
    },
    segmentInactive: {
      backgroundColor: isDark ? colors.border : colors.borderLight,
    },
  });
