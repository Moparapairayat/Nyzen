import React, { useMemo } from 'react';
import { Image, ImageBackground, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { fonts, radius, spacing } from '../../../../components/ui';
import { userImages } from '../../../../media/userImages';
import { useTheme } from '../../../../hooks/useTheme';

export type VirtualCardPalette =
  | 'deepGreen'
  | 'tealGlass'
  | 'nebula'
  | 'midnight'
  | 'ocean'
  | 'sunset'
  | 'islamic'
  | 'emerald';

type VirtualCardTone = {
  activeGradient: [string, string, string];
  canceledGradient: [string, string, string];
  decorCircleOne: string;
  decorCircleTwo: string;
  brandPillBg: string;
  brandPillBorder: string;
  chipBorder: string;
  chipBg: string;
  chipLine: string;
  chipShadow: string;
  balance: string;
  canceledTagBg: string;
};

const cardTones: Record<VirtualCardPalette, VirtualCardTone> = {
  deepGreen: {
    activeGradient: ['rgba(10, 61, 49, 0.98)', 'rgba(20, 92, 69, 0.95)', 'rgba(74, 148, 112, 0.9)'],
    canceledGradient: ['rgba(34, 52, 47, 0.96)', 'rgba(52, 72, 66, 0.92)', 'rgba(70, 90, 82, 0.88)'],
    decorCircleOne: 'rgba(212, 180, 106, 0.2)',
    decorCircleTwo: 'rgba(6, 39, 31, 0.28)',
    brandPillBg: 'rgba(9, 54, 43, 0.36)',
    brandPillBorder: 'rgba(212, 180, 106, 0.44)',
    chipBorder: 'rgba(235, 220, 182, 0.72)',
    chipBg: 'rgba(212, 180, 106, 0.24)',
    chipLine: 'rgba(106, 83, 39, 0.55)',
    chipShadow: 'rgba(212, 180, 106, 0.28)',
    balance: '#F6E4BA',
    canceledTagBg: 'rgba(255,255,255,0.2)',
  },
  tealGlass: {
    activeGradient: ['rgba(15, 42, 59, 0.98)', 'rgba(22, 77, 96, 0.94)', 'rgba(74, 198, 168, 0.88)'],
    canceledGradient: ['rgba(33, 52, 60, 0.96)', 'rgba(44, 69, 76, 0.92)', 'rgba(63, 92, 99, 0.88)'],
    decorCircleOne: 'rgba(118, 219, 196, 0.2)',
    decorCircleTwo: 'rgba(10, 33, 42, 0.28)',
    brandPillBg: 'rgba(13, 51, 63, 0.34)',
    brandPillBorder: 'rgba(129, 226, 205, 0.44)',
    chipBorder: 'rgba(198, 247, 236, 0.74)',
    chipBg: 'rgba(129, 226, 205, 0.28)',
    chipLine: 'rgba(20, 77, 86, 0.56)',
    chipShadow: 'rgba(129, 226, 205, 0.3)',
    balance: '#D4FAEF',
    canceledTagBg: 'rgba(255,255,255,0.18)',
  },
  nebula: {
    activeGradient: ['rgba(26, 30, 45, 0.98)', 'rgba(50, 45, 84, 0.95)', 'rgba(107, 86, 233, 0.9)'],
    canceledGradient: ['rgba(40, 42, 56, 0.96)', 'rgba(57, 58, 76, 0.92)', 'rgba(78, 79, 102, 0.88)'],
    decorCircleOne: 'rgba(191, 178, 255, 0.22)',
    decorCircleTwo: 'rgba(17, 19, 30, 0.3)',
    brandPillBg: 'rgba(39, 36, 71, 0.35)',
    brandPillBorder: 'rgba(191, 178, 255, 0.46)',
    chipBorder: 'rgba(230, 225, 255, 0.74)',
    chipBg: 'rgba(191, 178, 255, 0.3)',
    chipLine: 'rgba(76, 68, 128, 0.58)',
    chipShadow: 'rgba(191, 178, 255, 0.3)',
    balance: '#E8E0FF',
    canceledTagBg: 'rgba(255,255,255,0.18)',
  },
  midnight: {
    activeGradient: ['rgba(24, 27, 36, 0.98)', 'rgba(45, 51, 66, 0.95)', 'rgba(94, 103, 124, 0.9)'],
    canceledGradient: ['rgba(35, 37, 44, 0.96)', 'rgba(51, 54, 63, 0.92)', 'rgba(70, 74, 84, 0.88)'],
    decorCircleOne: 'rgba(188, 201, 221, 0.2)',
    decorCircleTwo: 'rgba(14, 16, 22, 0.28)',
    brandPillBg: 'rgba(36, 42, 56, 0.35)',
    brandPillBorder: 'rgba(188, 201, 221, 0.42)',
    chipBorder: 'rgba(224, 232, 246, 0.74)',
    chipBg: 'rgba(188, 201, 221, 0.28)',
    chipLine: 'rgba(67, 76, 96, 0.56)',
    chipShadow: 'rgba(188, 201, 221, 0.28)',
    balance: '#E3EAF7',
    canceledTagBg: 'rgba(255,255,255,0.17)',
  },
  ocean: {
    activeGradient: ['rgba(15, 42, 59, 0.98)', 'rgba(26, 82, 97, 0.95)', 'rgba(74, 198, 168, 0.9)'],
    canceledGradient: ['rgba(30, 49, 58, 0.96)', 'rgba(44, 70, 78, 0.92)', 'rgba(65, 98, 103, 0.88)'],
    decorCircleOne: 'rgba(149, 247, 223, 0.2)',
    decorCircleTwo: 'rgba(9, 34, 44, 0.28)',
    brandPillBg: 'rgba(15, 58, 66, 0.35)',
    brandPillBorder: 'rgba(149, 247, 223, 0.42)',
    chipBorder: 'rgba(204, 253, 239, 0.74)',
    chipBg: 'rgba(149, 247, 223, 0.28)',
    chipLine: 'rgba(26, 94, 92, 0.56)',
    chipShadow: 'rgba(149, 247, 223, 0.28)',
    balance: '#D6FFF2',
    canceledTagBg: 'rgba(255,255,255,0.18)',
  },
  sunset: {
    activeGradient: ['rgba(59, 22, 48, 0.98)', 'rgba(129, 72, 86, 0.95)', 'rgba(243, 169, 99, 0.9)'],
    canceledGradient: ['rgba(63, 43, 50, 0.96)', 'rgba(85, 60, 65, 0.92)', 'rgba(112, 81, 84, 0.88)'],
    decorCircleOne: 'rgba(255, 214, 169, 0.2)',
    decorCircleTwo: 'rgba(45, 16, 32, 0.28)',
    brandPillBg: 'rgba(81, 37, 62, 0.36)',
    brandPillBorder: 'rgba(255, 214, 169, 0.42)',
    chipBorder: 'rgba(255, 235, 208, 0.74)',
    chipBg: 'rgba(255, 214, 169, 0.28)',
    chipLine: 'rgba(132, 79, 56, 0.56)',
    chipShadow: 'rgba(255, 214, 169, 0.28)',
    balance: '#FFE6C6',
    canceledTagBg: 'rgba(255,255,255,0.19)',
  },
  islamic: {
    activeGradient: ['rgba(10, 61, 49, 0.98)', 'rgba(20, 92, 69, 0.95)', 'rgba(212, 180, 106, 0.86)'],
    canceledGradient: ['rgba(34, 52, 47, 0.96)', 'rgba(52, 72, 66, 0.92)', 'rgba(70, 90, 82, 0.88)'],
    decorCircleOne: 'rgba(212, 180, 106, 0.22)',
    decorCircleTwo: 'rgba(6, 39, 31, 0.28)',
    brandPillBg: 'rgba(9, 54, 43, 0.36)',
    brandPillBorder: 'rgba(212, 180, 106, 0.44)',
    chipBorder: 'rgba(235, 220, 182, 0.72)',
    chipBg: 'rgba(212, 180, 106, 0.24)',
    chipLine: 'rgba(106, 83, 39, 0.55)',
    chipShadow: 'rgba(212, 180, 106, 0.28)',
    balance: '#F6E4BA',
    canceledTagBg: 'rgba(255,255,255,0.2)',
  },
  emerald: {
    activeGradient: ['rgba(18, 56, 38, 0.98)', 'rgba(26, 94, 63, 0.95)', 'rgba(142, 227, 180, 0.9)'],
    canceledGradient: ['rgba(35, 56, 48, 0.96)', 'rgba(50, 75, 64, 0.92)', 'rgba(69, 95, 81, 0.88)'],
    decorCircleOne: 'rgba(170, 255, 216, 0.2)',
    decorCircleTwo: 'rgba(12, 38, 27, 0.28)',
    brandPillBg: 'rgba(14, 61, 42, 0.35)',
    brandPillBorder: 'rgba(170, 255, 216, 0.42)',
    chipBorder: 'rgba(214, 255, 235, 0.74)',
    chipBg: 'rgba(170, 255, 216, 0.28)',
    chipLine: 'rgba(28, 93, 67, 0.56)',
    chipShadow: 'rgba(170, 255, 216, 0.28)',
    balance: '#E3FFF1',
    canceledTagBg: 'rgba(255,255,255,0.18)',
  },
};

type VirtualCardViewProps = {
  holderName: string;
  cardNumber?: string;
  last4: string;
  balance: string;
  validFrom: string;
  validThru: string;
  status?: 'active' | 'canceled';
  showFullNumber?: boolean;
  cvv?: string;
  width?: number;
  height?: number;
  cardName?: string;
  brand?: string;
  palette?: VirtualCardPalette;
};

export function VirtualCardView({
  holderName,
  cardNumber,
  last4,
  balance,
  validFrom,
  validThru,
  status = 'active',
  showFullNumber = false,
  cvv = '***',
  width,
  height = 232,
  cardName,
  brand,
  palette = 'deepGreen',
}: VirtualCardViewProps) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const maskedNumber = `**** **** **** ${last4}`;
  const rawNumber = cardNumber ? cardNumber.replace(/\s+/g, '') : '';
  const formattedNumber = rawNumber ? rawNumber.replace(/(.{4})/g, '$1 ').trim() : cardNumber;
  const displayNumber = showFullNumber && formattedNumber ? formattedNumber : maskedNumber;
  const cardWidth = width ?? 320;
  const brandLabel = brand ?? 'VISA';
  const displayName = cardName ?? 'Virtual Card';
  const tone = cardTones[palette];
  const overlayColors =
    status === 'canceled'
      ? tone.canceledGradient
      : tone.activeGradient;

  return (
    <View style={[styles.wrapper, { width: cardWidth, height }]}>
      <ImageBackground
        source={userImages.cardBgPattern}
        style={[styles.card, { width: cardWidth, height }]}
        imageStyle={styles.cardImage}
        resizeMode="cover"
      >
        <LinearGradient
          colors={overlayColors}
          locations={[0, 0.62, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={[styles.decorCircleOne, { backgroundColor: tone.decorCircleOne }]} />
        <View style={[styles.decorCircleTwo, { backgroundColor: tone.decorCircleTwo }]} />

        <View style={styles.cardContent}>
          <View style={styles.cardTopRow}>
            <View style={styles.titleWrap}>
              <Text numberOfLines={1} style={styles.cardName}>
                {displayName}
              </Text>
              <Text numberOfLines={1} style={styles.cardStatus}>
                {status === 'canceled' ? 'Inactive' : 'Active'}
              </Text>
            </View>
            <View style={styles.cardTopRight}>
              <Image
                source={status === 'canceled' ? userImages.canceled : userImages.logoWhite}
                style={styles.logo}
                resizeMode="contain"
              />
              <View
                style={[
                  styles.brandPill,
                  { backgroundColor: tone.brandPillBg, borderColor: tone.brandPillBorder },
                ]}
              >
                <Text numberOfLines={1} style={styles.cardType}>
                  {brandLabel}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.chipRow}>
            <View style={[styles.chip, { borderColor: tone.chipBorder, backgroundColor: tone.chipBg }]}>
              <View style={[styles.chipLine, { backgroundColor: tone.chipLine }]} />
              <View style={[styles.chipLine, { backgroundColor: tone.chipLine }]} />
            </View>
            <View style={[styles.chipShadow, { backgroundColor: tone.chipShadow }]} />
          </View>

          <Text adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.75} style={styles.cardNumber}>
            {displayNumber}
          </Text>

          <View style={styles.cardRow}>
            <View style={styles.cardLeft}>
              <Text style={styles.cardLabel}>Card Holder</Text>
              <Text ellipsizeMode="tail" numberOfLines={1} style={styles.cardValue}>
                {holderName}
              </Text>
            </View>
            <View style={styles.cardRight}>
              <Text style={styles.cardLabel}>Valid Thru</Text>
              <Text numberOfLines={1} style={[styles.cardValue, styles.cardValueRight]}>
                {validThru}
              </Text>
            </View>
          </View>

          <View style={styles.cardRow}>
            <View style={styles.cardLeft}>
              <Text style={styles.cardLabel}>Valid From</Text>
              <Text numberOfLines={1} style={styles.cardValue}>
                {validFrom}
              </Text>
            </View>
            <View style={styles.cardRight}>
              <Text style={styles.cardLabel}>CVV</Text>
              <Text numberOfLines={1} style={[styles.cardValue, styles.cardValueRight]}>
                {showFullNumber ? cvv : '***'}
              </Text>
            </View>
          </View>

          {status === 'canceled' ? (
            <View style={[styles.canceledTag, { backgroundColor: tone.canceledTagBg }]}>
              <Text style={styles.canceledText}>Canceled</Text>
            </View>
          ) : null}
        </View>
      </ImageBackground>
    </View>
  );
}

type ThemeColors = typeof import('../../../../components/ui/theme').lightColors;

type ThemeShadows = typeof import('../../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) =>
  StyleSheet.create({
    wrapper: {
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      ...shadows.lift,
    },
    card: {
      borderRadius: radius.xl,
      overflow: 'hidden',
    },
    cardImage: {
      borderRadius: radius.xl,
    },
    decorCircleOne: {
      position: 'absolute',
      width: 140,
      height: 140,
      borderRadius: 80,
      backgroundColor: 'rgba(181, 154, 255, 0.2)',
      top: -40,
      right: -30,
    },
    decorCircleTwo: {
      position: 'absolute',
      width: 120,
      height: 120,
      borderRadius: 70,
      backgroundColor: 'rgba(17, 13, 40, 0.28)',
      bottom: -50,
      left: -20,
    },
    cardContent: {
      flex: 1,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.m,
      paddingBottom: spacing.m - 2,
      justifyContent: 'flex-start',
    },
    cardTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    titleWrap: {
      flex: 1,
      paddingRight: spacing.s,
    },
    cardTopRight: {
      alignItems: 'flex-end',
      gap: spacing.xs,
      flexShrink: 0,
    },
    cardName: {
      fontFamily: fonts.bold,
      color: colors.white,
      fontSize: 14,
      flexShrink: 1,
    },
    cardStatus: {
      marginTop: 2,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.8)',
      fontSize: 11,
    },
    logo: {
      width: 60,
      height: 24,
    },
    brandPill: {
      borderRadius: radius.max,
      paddingVertical: 4,
      paddingHorizontal: spacing.s,
      backgroundColor: 'rgba(39, 28, 88, 0.34)',
      borderWidth: 1,
      borderColor: 'rgba(181, 154, 255, 0.4)',
      maxWidth: 116,
    },
    cardType: {
      fontFamily: fonts.bold,
      color: colors.white,
      letterSpacing: 1,
      fontSize: 11,
    },
    chipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: spacing.xs + 2,
    },
    chip: {
      width: 42,
      height: 30,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: 'rgba(230, 219, 255, 0.72)',
      backgroundColor: 'rgba(195, 174, 255, 0.32)',
      justifyContent: 'center',
      paddingHorizontal: 6,
    },
    chipLine: {
      height: 4,
      borderRadius: 2,
      backgroundColor: 'rgba(73, 58, 134, 0.52)',
      marginBottom: 4,
    },
    chipShadow: {
      marginLeft: spacing.s,
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: 'rgba(181, 154, 255, 0.3)',
    },
    cardNumber: {
      marginTop: spacing.s - 2,
      fontFamily: fonts.bold,
      fontSize: 17,
      color: colors.white,
      letterSpacing: 1,
      flexShrink: 1,
    },
    cardRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: spacing.xs + 2,
    },
    cardLeft: {
      flex: 1,
      paddingRight: spacing.s,
      minWidth: 0,
    },
    cardLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.8)',
    },
    cardValue: {
      marginTop: 2,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
      flexShrink: 1,
    },
    cardValueRight: {
      textAlign: 'right',
    },
    cardRight: {
      alignItems: 'flex-end',
      marginLeft: spacing.s,
      width: 82,
    },
    canceledTag: {
      position: 'absolute',
      top: spacing.s,
      right: spacing.s,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    canceledText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.white,
    },
  });
