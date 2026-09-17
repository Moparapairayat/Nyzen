import React, { useMemo } from 'react';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { userImages } from '../../../media/userImages';
import { useLanguage } from '../../../hooks/useLanguage';
import { useTheme } from '../../../hooks/useTheme';
import { fonts, radius, spacing } from '../../../components/ui';

type AuthHeaderProps = {
  title: string;
  subtitle?: string;
  logoSource?: ImageSourcePropType;
  flatLogo?: boolean;
};

export function AuthHeader({ title, subtitle, logoSource, flatLogo }: AuthHeaderProps) {
  const { t } = useLanguage();
  const headerLogo = logoSource ?? userImages.logo;
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);

  return (
    <View style={styles.container}>
      <View style={[styles.logoRing, flatLogo && styles.logoRingFlat]}>
        <Image source={headerLogo} style={styles.logo} resizeMode="contain" />
      </View>
      <View style={styles.pill}>
        <View style={styles.pillDot} />
        <Text style={styles.pillText}>{t('Secure onboarding')}</Text>
      </View>
      <View style={styles.badgeRow}>
        <View style={styles.badge}>
          <Ionicons name="shield-checkmark-outline" size={12} color={colors.primary} />
          <Text style={styles.badgeText}>{t('Protected')}</Text>
        </View>
        <View style={styles.badge}>
          <Ionicons name="finger-print-outline" size={12} color={colors.primary} />
          <Text style={styles.badgeText}>{t('Biometric-ready')}</Text>
        </View>
      </View>
      <Text style={styles.title}>{t(title)}</Text>
      {subtitle ? <Text style={styles.subtitle}>{t(subtitle)}</Text> : null}
    </View>
  );
}

const createStyles = (
  colors: typeof import('../../../components/ui/theme').lightColors,
  shadows: typeof import('../../../components/ui/theme').lightShadows,
) =>
  StyleSheet.create({
    container: {
      alignItems: 'center',
      marginBottom: spacing.l,
    },
    logoRing: {
      width: 88,
      height: 88,
      borderRadius: 44,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      marginBottom: spacing.s,
      ...shadows.soft,
    },
    logoRingFlat: {
      backgroundColor: 'transparent',
      borderWidth: 0,
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    logo: {
      width: 54,
      height: 54,
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.borderLight,
      marginBottom: spacing.s,
    },
    pillDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.primary,
      marginRight: spacing.xs,
    },
    pillText: {
      fontSize: 11,
      lineHeight: 15,
      fontFamily: fonts.bold,
      color: colors.primaryDark,
    },
    badgeRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    badgeText: {
      fontSize: 11,
      lineHeight: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    title: {
      fontSize: 20,
      lineHeight: 27,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    subtitle: {
      marginTop: spacing.xs,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.body,
      textAlign: 'center',
      lineHeight: 18,
    },
  });
