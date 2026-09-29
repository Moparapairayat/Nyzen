import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from '../../../ui/AppIcon';
import { CARD_INK, CardFace, CardFaceName } from '../../../ui/CardFace';
import { BrandWordmark } from '../../../ui/BrandWordmark';
import { fonts } from '../../../ui/theme';
import { userImages } from '../../../assets/userImages';

/**
 * The onboarding's hero card: a tall NyZen card that catches the light and
 * turns over every few seconds to show its back.
 */

// A standard card turned upright: 53.98 × 85.6 mm.
const ASPECT = 0.63;
const WORDMARK_FONT = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

type PortraitCardProps = {
  width: number;
  /** Only the visible slide animates. */
  active: boolean;
  network?: 'visa' | 'mastercard';
  face?: CardFaceName;
  last4?: string;
  /**
   * Where the Visa or Mastercard mark goes. At the bottom by default; at the top, on the side left
   * showing, for a card half hidden behind another (the fanned cards in onboarding).
   */
  networkAt?: 'bottom' | 'top-start' | 'top-end';
};

export function PortraitCard({
  width,
  active,
  network = 'visa',
  face = 'jade',
  last4 = '2045',
  networkAt = 'bottom',
}: PortraitCardProps) {
  const height = Math.round(width / ASPECT);
  const flip = useRef(new Animated.Value(0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

  useEffect(() => {
    if (!active) {
      flip.setValue(0);
      sweep.setValue(0);
      return;
    }
    const turn = (toValue: number) =>
      Animated.timing(flip, { toValue, duration: 950, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    const flipLoop = Animated.loop(Animated.sequence([Animated.delay(3200), turn(1), Animated.delay(1900), turn(0)]));
    const sweepLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(900),
        Animated.timing(sweep, {
          toValue: 1,
          duration: 1500,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sweep, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(2600),
      ]),
    );
    flipLoop.start();
    sweepLoop.start();
    return () => {
      flipLoop.stop();
      sweepLoop.stop();
    };
  }, [active, flip, sweep]);

  // Faces swap at the half-turn; opacity backs up backface culling, which
  // Android does not always honour.
  const frontStyle = {
    opacity: flip.interpolate({ inputRange: [0, 0.5, 0.501, 1], outputRange: [1, 1, 0, 0] }),
    transform: [
      { perspective: 1200 },
      { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) },
    ],
  };
  const backStyle = {
    opacity: flip.interpolate({ inputRange: [0, 0.5, 0.501, 1], outputRange: [0, 0, 1, 1] }),
    transform: [
      { perspective: 1200 },
      { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }) },
    ],
  };
  const sweepX = sweep.interpolate({ inputRange: [0, 1], outputRange: [-width * 1.1, width * 1.1] });
  const pad = Math.round(width * 0.085);

  const networkMark =
    network === 'mastercard' ? (
      <View style={styles.mastercard}>
        <View
          style={[
            styles.mcCircle,
            { width: width * 0.13, height: width * 0.13, borderRadius: width * 0.065, backgroundColor: '#EB001B' },
          ]}
        />
        <View
          style={[
            styles.mcCircle,
            {
              width: width * 0.13,
              height: width * 0.13,
              borderRadius: width * 0.065,
              marginLeft: -width * 0.05,
              backgroundColor: '#F79E1B',
            },
          ]}
        />
      </View>
    ) : (
      <Text style={[styles.visa, { fontSize: Math.round(width * 0.1) }]}>VISA</Text>
    );
  const brand = (
    <View>
      <BrandWordmark size={Math.round(width * 0.085)} />
      <Text style={[styles.kind, { fontSize: Math.max(9, Math.round(width * 0.045)) }]}>DEBIT</Text>
    </View>
  );

  return (
    <View style={{ width, height }}>
      <AnimatedView style={[styles.face, styles.shadow, frontStyle]}>
        <View style={[styles.card, { width, height, borderRadius: width * 0.09 }]}>
          <CardFace width={width} height={height} face={face} orientation="portrait" style={StyleSheet.absoluteFill} />

          <AnimatedView
            pointerEvents="none"
            style={[styles.sweep, { height: height * 1.4, transform: [{ translateX: sweepX }, { rotate: '18deg' }] }]}
          >
            <LinearGradient
              colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </AnimatedView>

          {networkAt !== 'bottom' ? (
            // Right in the top corner, on the side that stays in view.
            <View
              style={[
                styles.cornerMark,
                { top: Math.round(width * 0.07) },
                networkAt === 'top-start' ? { left: Math.round(width * 0.07) } : { right: Math.round(width * 0.07) },
              ]}
            >
              {networkMark}
            </View>
          ) : null}

          <View style={[styles.frontBody, { padding: pad }]}>
            {brand}

            <View style={styles.chipRow}>
              <LinearGradient
                colors={['#F1DFAE', '#C9A45E', '#EBD49C']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.chip, { width: width * 0.2, height: width * 0.155, borderRadius: width * 0.03 }]}
              >
                <View style={styles.chipLineH} />
                <View style={[styles.chipLineH, styles.chipLineLower]} />
                <View style={styles.chipLineV} />
              </LinearGradient>
              <View style={styles.contactless}>
                <AppIcon name="wifi" size={Math.round(width * 0.11)} color={CARD_INK} weight="bold" />
              </View>
            </View>

            <View style={styles.bottomRow}>
              <View style={styles.holderBlock}>
                <Text style={[styles.number, { fontSize: Math.round(width * 0.07) }]}>•••• {last4}</Text>
                <Text style={[styles.label, { fontSize: Math.max(8, Math.round(width * 0.036)) }]}>CARD HOLDER</Text>
                <Text style={[styles.value, { fontSize: Math.max(10, Math.round(width * 0.052)) }]} numberOfLines={1}>
                  NYZEN MEMBER
                </Text>
              </View>
              {networkAt === 'bottom' ? networkMark : null}
            </View>
          </View>
        </View>
      </AnimatedView>

      <AnimatedView style={[styles.face, styles.shadow, backStyle]}>
        <View style={[styles.card, { width, height, borderRadius: width * 0.09 }]}>
          <LinearGradient
            colors={['#0E4A40', '#0B3D35', '#062A24']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.stripe, { left: width * 0.1, width: width * 0.19 }]} />
          <View style={[styles.backBody, { paddingLeft: width * 0.38, paddingRight: pad, paddingVertical: pad }]}>
            <View>
              <Text style={[styles.backLabel, { fontSize: Math.max(8, Math.round(width * 0.036)) }]}>
                AUTHORISED SIGNATURE
              </Text>
              <View style={styles.signature}>
                <View style={styles.signatureLines} />
                <View style={styles.cvvBox}>
                  <Text style={styles.cvvText}>•••</Text>
                </View>
              </View>
            </View>
            <Text style={[styles.backNote, { fontSize: Math.max(8, Math.round(width * 0.036)) }]}>
              Issued by NyZen. Use of this card is subject to the cardholder agreement. If found, please return to any
              NyZen partner.
            </Text>
            <View style={styles.backFooter}>
              <Image
                source={userImages.logo}
                style={{ width: width * 0.11, height: width * 0.11 }}
                resizeMode="contain"
              />
              <Text style={[styles.backBrand, { fontSize: Math.round(width * 0.07) }]}>NYZEN</Text>
            </View>
          </View>
        </View>
      </AnimatedView>
    </View>
  );
}

const legible = {
  textShadowColor: 'rgba(0,0,0,0.35)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 3,
};

const styles = StyleSheet.create({
  cornerMark: {
    position: 'absolute',
    zIndex: 2,
  },
  face: {
    ...StyleSheet.absoluteFillObject,
    backfaceVisibility: 'hidden',
  },
  shadow: {
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 16 },
    elevation: 14,
  },
  card: {
    overflow: 'hidden',
  },
  sweep: {
    position: 'absolute',
    top: '-20%',
    width: '42%',
  },
  frontBody: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    gap: 10,
  },
  kind: {
    marginTop: 2,
    fontFamily: WORDMARK_FONT,
    letterSpacing: 1.5,
    color: 'rgba(246,231,191,0.75)',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chip: {
    overflow: 'hidden',
  },
  chipLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '33%',
    height: 1,
    backgroundColor: 'rgba(110,84,38,0.45)',
  },
  chipLineLower: {
    top: '66%',
  },
  chipLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '45%',
    width: 1,
    backgroundColor: 'rgba(110,84,38,0.45)',
  },
  contactless: {
    transform: [{ rotate: '90deg' }],
    opacity: 0.85,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  holderBlock: {
    flexShrink: 1,
  },
  number: {
    marginBottom: 6,
    fontFamily: fonts.bold,
    letterSpacing: 2,
    color: '#FFFFFF',
    ...legible,
  },
  label: {
    fontFamily: fonts.regular,
    letterSpacing: 1,
    color: 'rgba(246,231,191,0.7)',
  },
  value: {
    marginTop: 2,
    fontFamily: fonts.bold,
    letterSpacing: 0.8,
    color: '#FFFFFF',
    ...legible,
  },
  visa: {
    fontFamily: fonts.bold,
    fontStyle: 'italic',
    color: '#FFFFFF',
    ...legible,
  },
  mastercard: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  mcCircle: {
    opacity: 0.95,
  },
  stripe: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: '#050B0A',
  },
  backBody: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  backLabel: {
    fontFamily: fonts.regular,
    letterSpacing: 1,
    color: 'rgba(246,231,191,0.7)',
    marginBottom: 6,
  },
  signature: {
    flexDirection: 'row',
    height: 34,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(246,231,191,0.9)',
  },
  signatureLines: {
    flex: 1,
    borderRightWidth: 1,
    borderRightColor: 'rgba(110,84,38,0.3)',
  },
  cvvBox: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  cvvText: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: '#0E1B1F',
    letterSpacing: 2,
  },
  backNote: {
    lineHeight: 13,
    fontFamily: fonts.regular,
    color: 'rgba(234,244,242,0.55)',
  },
  backFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBrand: {
    fontFamily: WORDMARK_FONT,
    letterSpacing: 3,
    color: CARD_INK,
  },
});
