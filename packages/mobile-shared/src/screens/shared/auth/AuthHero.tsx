import React, { useMemo, useState } from 'react';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { userImages } from '../../../media/userImages';
import { nyzenMarkDataUri } from '../../../media/nyzenMarkBase64';
import { fonts, radius, spacing } from '../../../components/ui';
import { useLanguage } from '../../../hooks/useLanguage';
import { useTheme } from '../../../hooks/useTheme';

type AuthHeroProps = {
  title: string;
  subtitle?: string;
  compact?: boolean;
  logoSource?: ImageSourcePropType;
};

export function AuthHero({ title, subtitle, compact, logoSource }: AuthHeroProps) {
  const { t } = useLanguage();
  const isCompact = Boolean(compact);
  const heroLogo = logoSource ?? userImages.logoWhite;
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [logoFailed, setLogoFailed] = useState(false);
  const logoToRender = logoFailed ? { uri: nyzenMarkDataUri } : heroLogo;
  return (
    <LinearGradient
      colors={gradients.brand}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.hero, isCompact && styles.heroCompact]}
    >
      <View style={styles.glowTop} />
      <View style={styles.glowBottom} />
      {!isCompact ? (
        <View style={styles.topRow}>
          <View style={[styles.badge, isDark && styles.badgeDark]}>
            <Ionicons name="shield-checkmark-outline" size={12} color={colors.white} />
            <Text style={styles.badgeText}>{t('Banking-grade security')}</Text>
          </View>
          <View style={[styles.badgeSecondary, isDark && styles.badgeSecondaryDark]}>
            <Ionicons name="flash-outline" size={12} color={colors.white} />
            <Text style={styles.badgeText}>{t('Instant setup')}</Text>
          </View>
        </View>
      ) : null}
      <View style={styles.heroRow}>
        <View style={[styles.logoWrap, isCompact && styles.logoWrapCompact, isDark && styles.logoWrapDark]}>
          <Image
            source={logoToRender}
            style={[styles.logo, isCompact && styles.logoCompact]}
            resizeMode="contain"
            onError={() => setLogoFailed(true)}
          />
        </View>
        <View style={styles.heroText}>
          <Text style={[styles.title, isCompact && styles.titleCompact]}>{t(title)}</Text>
          {subtitle ? (
            <Text style={[styles.subtitle, isCompact && styles.subtitleCompact]}>{t(subtitle)}</Text>
          ) : null}
        </View>
      </View>
      {!isCompact ? (
        <View style={styles.trustRow}>
          <View style={[styles.trustItem, isDark && styles.trustItemDark]}>
            <Ionicons name="lock-closed-outline" size={14} color={colors.white} />
            <Text style={styles.trustText}>{t('PCI-ready')}</Text>
          </View>
          <View style={[styles.trustItem, isDark && styles.trustItemDark]}>
            <Ionicons name="finger-print-outline" size={14} color={colors.white} />
            <Text style={styles.trustText}>{t('Biometric')}</Text>
          </View>
          <View style={[styles.trustItem, isDark && styles.trustItemDark]}>
            <Ionicons name="headset-outline" size={14} color={colors.white} />
            <Text style={styles.trustText}>{t('24/7 care')}</Text>
          </View>
        </View>
      ) : null}
    </LinearGradient>
  );
}

const createStyles = (
  colors: typeof import('../../../components/ui/theme').lightColors,
  isDark: boolean,
) =>
  StyleSheet.create({
  hero: {
    paddingTop: spacing.xl,
    paddingHorizontal: spacing.l,
    paddingBottom: spacing.xl + spacing.m,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
  },
  heroCompact: {
    paddingTop: spacing.s + 2,
    paddingBottom: spacing.s + 2,
  },
  glowTop: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(255,255,255,0.12)',
    top: -120,
    right: -80,
  },
  glowBottom: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(255,255,255,0.12)',
    bottom: -100,
    left: -60,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    marginBottom: spacing.s,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.s,
    paddingVertical: 4,
    borderRadius: radius.max,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    gap: spacing.xs,
  },
  badgeDark: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.16)',
  },
  badgeSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.s,
    paddingVertical: 4,
    borderRadius: radius.max,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    gap: spacing.xs,
  },
  badgeSecondaryDark: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderColor: 'rgba(255,255,255,0.14)',
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.white,
    fontFamily: fonts.bold,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
  },
  logoWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.l,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  logoWrapDark: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderColor: 'rgba(255,255,255,0.2)',
  },
  logoWrapCompact: {
    width: 54,
    height: 54,
  },
  logo: {
    width: 42,
    height: 42,
  },
  logoCompact: {
    width: 34,
    height: 34,
  },
  heroText: {
    flex: 1,
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontFamily: fonts.bold,
    color: colors.white,
  },
  titleCompact: {
    fontSize: 18,
    lineHeight: 24,
  },
  subtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: 'rgba(255,255,255,0.88)',
  },
  subtitleCompact: {
    fontSize: 11,
    lineHeight: 15,
  },
  trustRow: {
    marginTop: spacing.s,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  trustItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.xs,
    borderRadius: radius.max,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  trustItemDark: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderColor: 'rgba(255,255,255,0.14)',
  },
  trustText: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: fonts.bold,
    color: colors.white,
  },
  });
