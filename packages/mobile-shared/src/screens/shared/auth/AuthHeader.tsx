import React, { useMemo } from 'react';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import { nyzenMarkDataUri } from '../../../media/nyzenMarkBase64';
import { useLanguage } from '../../../hooks/useLanguage';
import { useTheme } from '../../../hooks/useTheme';
import { fonts, spacing } from '../../../components/ui';

type AuthHeaderProps = {
  title: string;
  subtitle?: string;
  /** Kept for existing callers; every auth page now shows the NyZen mark. */
  logoSource?: ImageSourcePropType;
  flatLogo?: boolean;
};

/** The NyZen mark over a large title: how every sign-in step opens. */
export function AuthHeader({ title, subtitle }: AuthHeaderProps) {
  const { t } = useLanguage();
  const { colors, auth } = useTheme();
  const styles = useMemo(() => createStyles(colors, auth), [colors, auth]);

  return (
    <View style={styles.container}>
      <View style={styles.markTile}>
        <Image source={{ uri: nyzenMarkDataUri }} style={styles.mark} resizeMode="contain" fadeDuration={0} />
      </View>
      <Text style={styles.title}>{t(title)}</Text>
      {subtitle ? <Text style={styles.subtitle}>{t(subtitle)}</Text> : null}
    </View>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors, auth: boolean) =>
  StyleSheet.create({
    container: {
      marginTop: spacing.s,
      marginBottom: spacing.l,
    },
    markTile: {
      width: 56,
      height: 56,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: auth ? 'rgba(255,255,255,0.08)' : colors.primarySoft,
      borderWidth: 1,
      borderColor: auth ? 'rgba(255,255,255,0.14)' : colors.borderLight,
    },
    mark: {
      width: 36,
      height: 36,
      borderRadius: 10,
    },
    title: {
      marginTop: spacing.l,
      fontSize: 28,
      lineHeight: 34,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.s,
      fontSize: 15,
      lineHeight: 22,
      fontFamily: fonts.regular,
      color: colors.body,
    },
  });
