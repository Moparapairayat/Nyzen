import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { AppIcon, AppIconName } from '../../../components/ui/AppIcon';
import { fonts } from '../../../components/ui/theme';
import { nyzenMarkDataUri } from '../../../media/nyzenMarkBase64';
import { PortraitCard } from './PortraitCard';

/**
 * First-run introduction: four swipeable slides on midnight jade, each with
 * one idea and one picture, then the way in (create an account or log in).
 * Always dark, like the splash, so the brand reads the same on every device.
 */

const INK = '#EAF4F2';
const INK_SOFT = 'rgba(234,244,242,0.66)';
const ACCENT = '#5EDCC4';
const GLASS = 'rgba(255,255,255,0.06)';
const GLASS_BORDER = 'rgba(255,255,255,0.12)';

type Slide = {
  key: string;
  title: string;
  accent: string;
  subtitle: string;
  hero: 'card' | 'currencies' | 'services' | 'security';
};

const SLIDES: Slide[] = [
  {
    key: 'welcome',
    title: 'Your money,',
    accent: 'without borders',
    subtitle: 'Virtual and physical cards that work everywhere you go.',
    hero: 'card',
  },
  {
    key: 'currencies',
    title: 'Hold & convert',
    accent: 'every currency',
    subtitle: 'Keep USD, EUR, GBP and more side by side. Convert in seconds at a clear rate.',
    hero: 'currencies',
  },
  {
    key: 'services',
    title: 'One app for',
    accent: 'everything',
    subtitle: 'Send money, pay bills, top up and save, all from one place.',
    hero: 'services',
  },
  {
    key: 'security',
    title: 'Protected',
    accent: 'by design',
    subtitle: 'Biometric sign-in, bank-grade encryption and instant card freeze.',
    hero: 'security',
  },
];

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
const AnimatedScrollView = Animated.ScrollView as unknown as React.ComponentType<any>;

/** A soft light source behind a hero. */
function Glow({ size, opacity = 0.35 }: { size: number; opacity?: number }) {
  const id = `glow${Math.round(size)}`;
  return (
    <Svg pointerEvents="none" width={size} height={size} style={styles.glow}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#2FD3B5" stopOpacity={opacity} />
          <Stop offset="1" stopColor="#2FD3B5" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill={`url(#${id})`} />
    </Svg>
  );
}

function CardHero({ width, heroHeight, active }: { width: number; heroHeight: number; active: boolean }) {
  // As tall as the space allows, as in the original onboarding.
  const cardWidth = Math.min(width * 0.52, (heroHeight - 12) * 0.63, 230);
  return (
    <View style={styles.heroCenter}>
      <Glow size={cardWidth * 2.2} opacity={0.4} />
      {/* A Mastercard waits behind the Visa: NyZen issues both. */}
      <View style={[styles.cardBehind, { transform: [{ translateX: -cardWidth * 0.2 }, { translateY: -cardWidth * 0.06 }, { rotate: '-11deg' }, { scale: 0.94 }] }]}>
        <PortraitCard width={cardWidth} active={false} network="mastercard" face="midnight" last4="7310" />
      </View>
      <View style={{ transform: [{ translateX: cardWidth * 0.08 }, { rotate: '3deg' }] }}>
        <PortraitCard width={cardWidth} active={active} network="visa" face="jade" />
      </View>
    </View>
  );
}

function CurrenciesHero({ float, active }: { float: Animated.Value; active: boolean }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 9000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, spin]);

  const pills = [
    { flag: '🇺🇸', code: 'USD', amount: '$2,450.00', style: { top: 8, left: 6 }, drift: [-7, 7] },
    { flag: '🇪🇺', code: 'EUR', amount: '€1,120.50', style: { top: 40, right: 4 }, drift: [6, -6] },
    { flag: '🇬🇧', code: 'GBP', amount: '£860.00', style: { bottom: 48, left: 0 }, drift: [5, -8] },
    { flag: '🇧🇩', code: 'BDT', amount: '৳98,400', style: { bottom: 8, right: 10 }, drift: [-6, 6] },
  ];
  return (
    <View style={styles.heroCenter}>
      <Glow size={300} opacity={0.3} />
      <AnimatedView
        style={[styles.orbitOuter, { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}
      >
        <View style={styles.orbitDot} />
      </AnimatedView>
      <View style={styles.orbitInner} />
      <LinearGradient colors={['#14B8A0', '#007A6C']} style={styles.convertCore}>
        <AnimatedView style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] }) }] }}>
          <AppIcon name="sync" size={40} color="#FFFFFF" weight="bold" />
        </AnimatedView>
      </LinearGradient>
      {pills.map((pill) => (
        <AnimatedView
          key={pill.code}
          style={[
            styles.currencyPill,
            pill.style,
            { transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: pill.drift }) }] },
          ]}
        >
          <Text style={styles.currencyFlag}>{pill.flag}</Text>
          <View>
            <Text style={styles.currencyCode}>{pill.code}</Text>
            <Text style={styles.currencyAmount}>{pill.amount}</Text>
          </View>
        </AnimatedView>
      ))}
    </View>
  );
}

const SERVICE_TILES: Array<{ icon: AppIconName; label: string } | 'core'> = [
  { icon: 'send', label: 'Send' },
  { icon: 'card', label: 'Cards' },
  { icon: 'billPay', label: 'Bills' },
  { icon: 'airtime', label: 'Top up' },
  'core',
  { icon: 'qr', label: 'Scan' },
  { icon: 'savings', label: 'Save' },
  { icon: 'remittance', label: 'Abroad' },
  { icon: 'giftCard', label: 'Gifts' },
];

function ServicesHero({ active }: { active: boolean }) {
  const appear = useRef(SERVICE_TILES.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    if (!active) {
      appear.forEach((value) => value.setValue(0));
      return;
    }
    // Tiles land one after another, the centre first.
    const order = [4, 1, 3, 5, 7, 0, 2, 6, 8];
    const run = Animated.stagger(
      70,
      order.map((index) =>
        Animated.spring(appear[index], { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }),
      ),
    );
    run.start();
    return () => run.stop();
  }, [active, appear]);

  return (
    <View style={styles.heroCenter}>
      <Glow size={320} opacity={0.32} />
      {/* A tilted grid reads as a surface the services sit on. */}
      <View style={styles.tileGrid}>
        {SERVICE_TILES.map((tile, index) => {
          const motion = {
            opacity: appear[index],
            transform: [{ scale: appear[index].interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
          };
          return tile === 'core' ? (
            <AnimatedView key="core" style={motion}>
              <LinearGradient colors={['#14B8A0', '#00705F']} style={[styles.tile, styles.tileCore]}>
                <Image source={{ uri: nyzenMarkDataUri }} style={styles.tileMark} resizeMode="contain" />
              </LinearGradient>
            </AnimatedView>
          ) : (
            <AnimatedView key={tile.label} style={[styles.tile, motion]}>
              <AppIcon name={tile.icon} size={24} color={ACCENT} />
              <Text style={styles.tileLabel}>{tile.label}</Text>
            </AnimatedView>
          );
        })}
      </View>
    </View>
  );
}

function SecurityHero({ active }: { active: boolean }) {
  const waves = useRef([new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]).current;
  useEffect(() => {
    if (!active) {
      waves.forEach((wave) => wave.setValue(0));
      return;
    }
    // Rings ripple outward from the fingerprint like a scan.
    const loops = waves.map((wave, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * 700),
          Animated.timing(wave, { toValue: 1, duration: 2100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(wave, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [active, waves]);

  return (
    <View style={styles.heroCenter}>
      <Glow size={300} opacity={0.4} />
      {waves.map((wave, index) => (
        <AnimatedView
          key={index}
          style={[
            styles.wave,
            {
              opacity: wave.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.6, 0] }),
              transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.9] }) }],
            },
          ]}
        />
      ))}
      <View style={styles.ringMiddle} />
      <View style={styles.ringCore}>
        <AppIcon name="fingerprint" size={58} color={ACCENT} weight="regular" />
      </View>
      <View style={styles.securityRows}>
        {[
          { icon: 'fingerprint' as AppIconName, label: 'Biometric sign-in' },
          { icon: 'lock' as AppIconName, label: 'Bank-grade encryption' },
        ].map((row) => (
          <View key={row.label} style={styles.securityRow}>
            <AppIcon name={row.icon} size={16} color={ACCENT} weight="regular" />
            <Text style={styles.securityText}>{row.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function OnboardScreen() {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const [index, setIndex] = useState(0);
  const scroller = useRef<any>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;
  const leaving = useRef(false);

  // The last slide gives room to its two buttons.
  const heroHeight = Math.min(Math.round(height * (index === SLIDES.length - 1 ? 0.38 : 0.44)), 380);
  const isLast = index === SLIDES.length - 1;

  // The pictures drift gently while the screen is visible.
  useEffect(() => {
    if (!isFocused) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float, isFocused]);

  const goTo = (next: number) => {
    const target = Math.max(0, Math.min(SLIDES.length - 1, next));
    scroller.current?.scrollTo({ x: target * width, animated: true });
  };

  const leaveFor = (screen: 'RegisterScreen' | 'LoginScreen') => {
    if (leaving.current) return;
    leaving.current = true;
    navigation.reset({ index: 0, routes: [{ name: screen }] });
  };

  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: true,
    // The page index follows the scroll position itself, so the dots and the
    // buttons can never disagree with what is on screen.
    listener: (event: any) => {
      const next = Math.round(event.nativeEvent.contentOffset.x / width);
      setIndex((current) => (current === next ? current : Math.max(0, Math.min(SLIDES.length - 1, next))));
    },
  });

  const floatY = float.interpolate({ inputRange: [0, 1], outputRange: [-6, 6] });

  return (
    <View style={styles.screen}>
      {isFocused ? <StatusBar barStyle="light-content" /> : null}
      <LinearGradient
        colors={['#01443D', '#021A17', '#010B0A']}
        locations={[0, 0.42, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.brand}>
          <Image source={{ uri: nyzenMarkDataUri }} style={styles.brandMark} resizeMode="contain" />
          <Text style={styles.brandName}>NyZen</Text>
        </View>
        <Pressable onPress={() => leaveFor('LoginScreen')} accessibilityRole="button" hitSlop={10}>
          <Text style={styles.headerLink}>Log in</Text>
        </Pressable>
      </View>

      <AnimatedScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        style={styles.pager}
      >
        {SLIDES.map((slide, slideIndex) => {
          const range = [(slideIndex - 1) * width, slideIndex * width, (slideIndex + 1) * width];
          // Words fade as they leave; the picture trails behind the swipe.
          const textStyle = {
            opacity: scrollX.interpolate({ inputRange: range, outputRange: [0, 1, 0], extrapolate: 'clamp' }),
            transform: [
              { translateX: scrollX.interpolate({ inputRange: range, outputRange: [width * 0.2, 0, -width * 0.2], extrapolate: 'clamp' }) },
            ],
          };
          const heroStyle = {
            transform: [
              { translateX: scrollX.interpolate({ inputRange: range, outputRange: [width * 0.45, 0, -width * 0.45], extrapolate: 'clamp' }) },
              { translateY: floatY },
              { scale: scrollX.interpolate({ inputRange: range, outputRange: [0.85, 1, 0.85], extrapolate: 'clamp' }) },
            ],
          };
          const active = isFocused && slideIndex === index;
          return (
            <View key={slide.key} style={[styles.slide, { width }]}>
              <AnimatedView style={[styles.textBlock, textStyle]}>
                <Text style={styles.title}>{slide.title}</Text>
                <Text style={[styles.title, styles.titleAccent]}>{slide.accent}</Text>
                <Text style={styles.subtitle}>{slide.subtitle}</Text>
              </AnimatedView>

              <AnimatedView style={[styles.hero, { height: heroHeight }, heroStyle]}>
                {slide.hero === 'card' ? <CardHero width={width} heroHeight={heroHeight} active={active} /> : null}
                {slide.hero === 'currencies' ? <CurrenciesHero float={float} active={active} /> : null}
                {slide.hero === 'services' ? <ServicesHero active={active} /> : null}
                {slide.hero === 'security' ? <SecurityHero active={active} /> : null}
              </AnimatedView>
            </View>
          );
        })}
      </AnimatedScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 20 }]}>
        {isLast ? (
          <View style={styles.finalActions}>
            <Pressable
              style={({ pressed }) => [pressed && styles.pressed]}
              onPress={() => leaveFor('RegisterScreen')}
              accessibilityRole="button"
            >
              <LinearGradient colors={['#14B8A0', '#007A6C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.primaryButton}>
                <Text style={styles.primaryText}>Create account</Text>
                <AppIcon name="arrowRight" size={18} color="#FFFFFF" weight="bold" />
              </LinearGradient>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              onPress={() => leaveFor('LoginScreen')}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryText}>I already have an account</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.navRow}>
          <Pressable
            style={[styles.navBack, index === 0 && styles.hidden]}
            onPress={() => goTo(index - 1)}
            disabled={index === 0}
            accessibilityRole="button"
            accessibilityLabel="Previous"
          >
            <AppIcon name="chevronLeft" size={20} color={INK} weight="bold" />
          </Pressable>

          <View style={styles.dots}>
            {SLIDES.map((slide, dotIndex) => {
              const range = [(dotIndex - 1) * width, dotIndex * width, (dotIndex + 1) * width];
              return (
                <View key={slide.key} style={styles.dotSlot}>
                  <View style={styles.dot} />
                  {/* The active marker stretches smoothly as the pages move. */}
                  <AnimatedView
                    style={[
                      styles.dotActive,
                      {
                        opacity: scrollX.interpolate({ inputRange: range, outputRange: [0, 1, 0], extrapolate: 'clamp' }),
                        transform: [{ scaleX: scrollX.interpolate({ inputRange: range, outputRange: [0.4, 1, 0.4], extrapolate: 'clamp' }) }],
                      },
                    ]}
                  />
                </View>
              );
            })}
          </View>

          <Pressable
            style={[styles.navNext, isLast && styles.hidden]}
            onPress={() => goTo(index + 1)}
            disabled={isLast}
            accessibilityRole="button"
            accessibilityLabel="Next"
          >
            <AppIcon name="chevronRight" size={22} color="#021A17" weight="bold" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#021A17',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandMark: {
    width: 28,
    height: 28,
    borderRadius: 8,
  },
  brandName: {
    fontSize: 18,
    fontFamily: fonts.bold,
    color: INK,
  },
  headerLink: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: ACCENT,
  },
  pager: {
    flex: 1,
  },
  slide: {
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  textBlock: {
    alignItems: 'center',
  },
  title: {
    fontSize: 32,
    lineHeight: 38,
    fontFamily: fonts.bold,
    color: INK,
    textAlign: 'center',
  },
  titleAccent: {
    color: ACCENT,
  },
  subtitle: {
    marginTop: 12,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fonts.regular,
    color: INK_SOFT,
    textAlign: 'center',
    maxWidth: 320,
  },
  hero: {
    marginTop: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCenter: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glow: {
    position: 'absolute',
  },
  cardBehind: {
    position: 'absolute',
  },
  orbitOuter: {
    position: 'absolute',
    width: 250,
    height: 250,
    borderRadius: 125,
    borderWidth: 1,
    borderColor: 'rgba(94,220,196,0.14)',
  },
  orbitDot: {
    position: 'absolute',
    top: -4,
    left: 121,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: ACCENT,
  },
  orbitInner: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 1,
    borderColor: 'rgba(94,220,196,0.24)',
  },
  convertCore: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  currencyPill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: 'rgba(14,28,31,0.82)',
    borderWidth: 1,
    borderColor: GLASS_BORDER,
  },
  currencyFlag: {
    fontSize: 20,
  },
  currencyCode: {
    fontSize: 11,
    fontFamily: fonts.regular,
    color: INK_SOFT,
  },
  currencyAmount: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: INK,
  },
  tileGrid: {
    width: 234,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    transform: [{ perspective: 900 }, { rotateX: '38deg' }, { rotateZ: '-28deg' }],
  },
  tile: {
    width: 70,
    height: 70,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: GLASS_BORDER,
  },
  tileCore: {
    borderColor: 'rgba(255,255,255,0.3)',
  },
  tileMark: {
    width: 36,
    height: 36,
    borderRadius: 10,
  },
  tileLabel: {
    fontSize: 10,
    fontFamily: fonts.regular,
    color: INK_SOFT,
  },
  wave: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 2,
    borderColor: ACCENT,
  },
  ringMiddle: {
    position: 'absolute',
    width: 176,
    height: 176,
    borderRadius: 88,
    borderWidth: 3,
    borderColor: 'rgba(94,220,196,0.55)',
  },
  ringCore: {
    width: 128,
    height: 128,
    borderRadius: 64,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(14,28,31,0.9)',
    borderWidth: 1,
    borderColor: GLASS_BORDER,
  },
  securityRows: {
    position: 'absolute',
    bottom: 18,
    flexDirection: 'row',
    gap: 10,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: GLASS_BORDER,
  },
  securityText: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: INK,
  },
  footer: {
    paddingHorizontal: 24,
  },
  finalActions: {
    gap: 12,
    marginBottom: 20,
  },
  primaryButton: {
    height: 56,
    borderRadius: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: {
    fontSize: 16,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  secondaryButton: {
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: GLASS_BORDER,
  },
  secondaryText: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: INK,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBack: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: GLASS_BORDER,
  },
  navNext: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  hidden: {
    opacity: 0,
  },
  dots: {
    flexDirection: 'row',
    gap: 6,
  },
  dotSlot: {
    width: 22,
    height: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(234,244,242,0.28)',
  },
  dotActive: {
    position: 'absolute',
    width: 22,
    height: 7,
    borderRadius: 4,
    backgroundColor: ACCENT,
  },
});
