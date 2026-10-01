import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, AppIconName } from '../../../ui/AppIcon';
import { BrandWordmark } from '../../../ui/BrandWordmark';
import { fonts } from '../../../ui/theme';
import { PortraitCard } from '../components/PortraitCard';

/**
 * First run: four short stories, each one true thing NyZen does, shown as the moment it happens
 * in the app rather than as an illustration. They advance on their own, like stories, and the way
 * in stays on screen the whole time, so nobody has to sit through them.
 */

const NIGHT = '#021A17';
const INK = '#EEF5F3';
const SOFT = 'rgba(238,245,243,0.64)';
const MUTED = 'rgba(238,245,243,0.42)';
const SURFACE = 'rgba(255,255,255,0.045)';
const LINE = 'rgba(255,255,255,0.08)';
const MINT = '#6EE7C8';

/** How long a story stays before the next one. */
const STORY_MS = 6000;

type Slide = { key: 'card' | 'balances' | 'moves' | 'pin'; title: string; body: string };

const SLIDES: Slide[] = [
  {
    key: 'card',
    title: 'A card for the\nwhole internet.',
    body: 'A virtual Visa or Mastercard in minutes. Freeze it, cap it, and top it up from your balance.',
  },
  {
    key: 'balances',
    title: 'Four currencies.\nOne balance each.',
    body: 'Hold dollars, euros, pounds and taka side by side. Convert only when you choose, at the rate you see.',
  },
  {
    key: 'moves',
    title: 'Get paid from abroad.\nSend it home.',
    body: 'Your own USD and GBP account details for clients. bKash, Nagad or a bank when it’s time to send.',
  },
  {
    key: 'pin',
    title: 'Nothing leaves\nwithout your PIN.',
    body: 'Every payment asks for it, and five wrong tries lock it. Change your password and every other phone is signed out.',
  },
];

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
const AnimatedScrollView = Animated.ScrollView as unknown as React.ComponentType<any>;

/** 0 → 1 when a story comes on screen, back to 0 when it leaves, so each entrance replays. */
function useEntrance(active: boolean, delay = 0) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) {
      value.setValue(0);
      return undefined;
    }
    const animation = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(value, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [active, delay, value]);
  return value;
}

/** Rises a few points into place as it fades in. */
const rise = (value: Animated.Value, distance = 14) => ({
  opacity: value,
  transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }],
});

function StatusChip({ label }: { label: string }) {
  return (
    <View style={styles.chip}>
      <View style={styles.chipDot} />
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
}

function Glyph({ icon }: { icon: AppIconName }) {
  return (
    <View style={styles.glyph}>
      <AppIcon name={icon} size={17} color={INK} weight="regular" />
    </View>
  );
}

/* ---------- 1. The card, and the first thing it buys ---------- */

/** Brings the two side cards out from behind the NyZen card, like a hand of cards being fanned. */
function useFan(active: boolean) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) {
      value.setValue(0);
      return undefined;
    }
    const spring = Animated.sequence([
      Animated.delay(180),
      Animated.spring(value, { toValue: 1, friction: 7, tension: 46, useNativeDriver: true }),
    ]);
    spring.start();
    return () => spring.stop();
  }, [active, value]);
  return value;
}

function CardMoment({ active, width, height }: { active: boolean; width: number; height: number }) {
  // The fan is almost twice as wide as one card: it must still fit the screen with room at the edges.
  const cardWidth = Math.min(width * 0.46, height * 0.58, 210, (width - 56) / 1.9);
  const sideWidth = Math.round(cardWidth * 0.86);
  const spread = cardWidth * 0.5;
  const receipt = useEntrance(active, 650);
  const fan = useFan(active);

  // A side card: tucked behind the NyZen card, then fanned out and tilted toward its own side.
  const side = (direction: -1 | 1) => ({
    position: 'absolute' as const,
    opacity: fan.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.94, 0.94] }),
    transform: [
      { translateX: fan.interpolate({ inputRange: [0, 1], outputRange: [0, direction * spread] }) },
      { translateY: fan.interpolate({ inputRange: [0, 1], outputRange: [0, cardWidth * 0.07] }) },
      { rotate: fan.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${direction * 12}deg`] }) },
    ],
  });

  return (
    <View style={styles.center}>
      <View style={[styles.fan, { width: cardWidth, height: Math.round(cardWidth / 0.63) }]}>
        {/* Mastercard on the signature face, Visa on marble: two networks, and the premium looks. */}
        <AnimatedView style={side(-1)} pointerEvents="none">
          <PortraitCard width={sideWidth} active={false} network="mastercard" face="signature" last4="8831" networkAt="top-start" />
        </AnimatedView>
        <AnimatedView style={side(1)} pointerEvents="none">
          <PortraitCard width={sideWidth} active={false} network="visa" face="marble" last4="5190" networkAt="top-end" />
        </AnimatedView>
        <PortraitCard width={cardWidth} active={active} network="visa" face="jade" />
      </View>
      <AnimatedView style={[styles.receipt, rise(receipt, 18)]}>
        <Glyph icon="laptop" />
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>Figma</Text>
          <Text style={styles.rowMeta}>Online · just now</Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.rowAmount}>−$15.00</Text>
          <StatusChip label="Approved" />
        </View>
      </AnimatedView>
    </View>
  );
}

/* ---------- 2. The balances ---------- */

const BALANCES = [
  { flag: '🇺🇸', code: 'USD', name: 'US dollar', amount: '$2,480.00' },
  { flag: '\u20AE', code: 'USDT', name: 'Tether USD', amount: '640.20 USDT' },
  { flag: '🇬🇧', code: 'GBP', name: 'British pound', amount: '£310.75' },
  { flag: '🇧🇩', code: 'BDT', name: 'Bangladeshi taka', amount: '৳48,200' },
];

function BalanceRow({ row, active, index }: { key?: string; row: (typeof BALANCES)[number]; active: boolean; index: number }) {
  const enter = useEntrance(active, 120 + index * 90);
  return (
    <AnimatedView style={[styles.row, index > 0 && styles.rowDivider, rise(enter, 10)]}>
      <View style={styles.flagWrap}>
        <Text style={styles.flag}>{row.flag}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.rowTitle}>{row.code}</Text>
        <Text style={styles.rowMeta}>{row.name}</Text>
      </View>
      <Text style={styles.rowAmount}>{row.amount}</Text>
    </AnimatedView>
  );
}

function BalancesMoment({ active }: { active: boolean }) {
  const quote = useEntrance(active, 620);
  return (
    <View style={styles.stack}>
      <View style={styles.panel}>
        {BALANCES.map((row, index) => (
          <BalanceRow key={row.code} row={row} active={active} index={index} />
        ))}
      </View>
      <AnimatedView style={[styles.quote, rise(quote, 10)]}>
        <AppIcon name="sync" size={15} color={MINT} weight="regular" />
        <Text style={styles.quoteText}>
          100 USD <Text style={styles.quoteMuted}>→</Text> 11,940 BDT
        </Text>
        <Text style={styles.quoteMuted}>Rate held 30s</Text>
      </AnimatedView>
    </View>
  );
}

/* ---------- 3. Money in, money home ---------- */

function MovesMoment({ active }: { active: boolean }) {
  const first = useEntrance(active, 120);
  const line = useEntrance(active, 420);
  const second = useEntrance(active, 640);
  return (
    <View style={styles.stack}>
      <AnimatedView style={[styles.panel, styles.event, rise(first)]}>
        <Glyph icon="incoming" />
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>Acme Studio paid you</Text>
          <Text style={styles.rowMeta}>USD account details · 09:14</Text>
        </View>
        <View style={styles.right}>
          <Text style={[styles.rowAmount, styles.plus]}>+$1,200.00</Text>
          <StatusChip label="Received" />
        </View>
      </AnimatedView>

      <AnimatedView style={[styles.thread, { opacity: line, transform: [{ scaleY: line }] }]} />

      <AnimatedView style={[styles.panel, styles.event, rise(second)]}>
        <Glyph icon="outgoing" />
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>Sent to Ammu on bKash</Text>
          <Text style={styles.rowMeta}>017•• ••• 402 · 09:20</Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.rowAmount}>−৳20,000</Text>
          <StatusChip label="Delivered" />
        </View>
      </AnimatedView>
    </View>
  );
}

/* ---------- 4. The PIN ---------- */

const PIN_LENGTH = 6;

function PinMoment({ active }: { active: boolean }) {
  const dots = useRef(Array.from({ length: PIN_LENGTH }, () => new Animated.Value(0))).current;
  const done = useRef(new Animated.Value(0)).current;
  const enter = useEntrance(active, 80);

  useEffect(() => {
    const reset = () => {
      dots.forEach((dot) => dot.setValue(0));
      done.setValue(0);
    };
    if (!active) {
      reset();
      return undefined;
    }
    // The PIN goes in a digit at a time, the payment clears, and it starts again.
    const press = (dot: Animated.Value) =>
      Animated.timing(dot, { toValue: 1, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: true });
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(500),
        Animated.stagger(190, dots.map(press)),
        Animated.delay(220),
        Animated.timing(done, { toValue: 1, duration: 360, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
        Animated.delay(1600),
        Animated.parallel([
          ...dots.map((dot) => Animated.timing(dot, { toValue: 0, duration: 200, useNativeDriver: true })),
          Animated.timing(done, { toValue: 0, duration: 200, useNativeDriver: true }),
        ]),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      reset();
    };
  }, [active, done, dots]);

  return (
    <AnimatedView style={[styles.panel, styles.pinPanel, rise(enter)]}>
      <Text style={styles.pinLabel}>Pay Nadia</Text>
      <Text style={styles.pinAmount}>$40.00</Text>
      <View style={styles.pinDots}>
        {dots.map((dot, index) => (
          <View key={index} style={styles.pinSlot}>
            <AnimatedView
              style={[
                styles.pinFill,
                { opacity: dot, transform: [{ scale: dot.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.pinResult}>
        <AnimatedView
          style={[
            styles.pinDone,
            { opacity: done, transform: [{ scale: done.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] },
          ]}
        >
          <AppIcon name="check" size={15} color={NIGHT} weight="bold" />
          <Text style={styles.pinDoneText}>Payment approved</Text>
        </AnimatedView>
        <AnimatedView style={[styles.pinHintWrap, { opacity: done.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
          <AppIcon name="lock" size={13} color={MUTED} weight="regular" />
          <Text style={styles.pinHint}>Enter your PIN</Text>
        </AnimatedView>
      </View>
    </AnimatedView>
  );
}

/* ---------- The screen ---------- */

export function OnboardScreen() {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const [index, setIndex] = useState(0);
  const scroller = useRef<any>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const progress = useRef(SLIDES.map(() => new Animated.Value(0))).current;
  const [holding, setHolding] = useState(false);
  const leaving = useRef(false);

  const heroHeight = Math.max(220, Math.min(Math.round(height * 0.4), 360));

  const goTo = useCallback(
    (next: number) => {
      const target = Math.max(0, Math.min(SLIDES.length - 1, next));
      scroller.current?.scrollTo({ x: target * width, animated: true });
    },
    [width],
  );

  // The bar for each story: the ones before are full, the ones after empty, the current one fills
  // and then moves on. The last one fills and stays. Holding a finger on the screen pauses it.
  useEffect(() => {
    progress.forEach((bar, barIndex) => {
      if (barIndex < index) bar.setValue(1);
      if (barIndex > index) bar.setValue(0);
    });
    if (!isFocused || holding) return undefined;
    const bar = progress[index];
    let fill: Animated.CompositeAnimation | null = null;
    // Carry on from wherever the bar was paused.
    bar.stopAnimation((current) => {
      fill = Animated.timing(bar, {
        toValue: 1,
        duration: STORY_MS * (1 - current),
        easing: Easing.linear,
        useNativeDriver: false,
      });
      fill.start(({ finished }) => {
        if (finished && index < SLIDES.length - 1) goTo(index + 1);
      });
    });
    return () => fill?.stop();
  }, [goTo, holding, index, isFocused, progress]);

  const leaveFor = (screen: 'RegisterScreen' | 'LoginScreen') => {
    if (leaving.current) return;
    leaving.current = true;
    navigation.reset({ index: 0, routes: [{ name: screen }] });
  };

  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: true,
    listener: (event: any) => {
      const next = Math.max(0, Math.min(SLIDES.length - 1, Math.round(event.nativeEvent.contentOffset.x / width)));
      setIndex((current) => {
        if (current === next) return current;
        // A story reached by swiping starts from the beginning.
        progress[next].setValue(0);
        return next;
      });
    },
  });

  return (
    <View style={styles.screen}>
      {isFocused ? <StatusBar barStyle="light-content" backgroundColor={NIGHT} /> : null}

      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <View style={styles.bars} accessibilityRole="progressbar" accessibilityLabel={`Story ${index + 1} of ${SLIDES.length}`}>
          {progress.map((bar, barIndex) => (
            <Pressable key={SLIDES[barIndex].key} style={styles.barHit} onPress={() => goTo(barIndex)} hitSlop={8}>
              <View style={styles.bar}>
                <AnimatedView
                  style={[
                    styles.barFill,
                    { width: bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
                  ]}
                />
              </View>
            </Pressable>
          ))}
        </View>
        <View style={styles.brandRow}>
          <BrandWordmark size={15} />
          <Text style={styles.counter}>
            {String(index + 1).padStart(2, '0')}
            <Text style={styles.counterMuted}> / {String(SLIDES.length).padStart(2, '0')}</Text>
          </Text>
        </View>
      </View>

      <AnimatedScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onScrollBeginDrag={() => setHolding(true)}
        onMomentumScrollEnd={() => setHolding(false)}
        onTouchStart={() => setHolding(true)}
        onTouchEnd={() => setHolding(false)}
        style={styles.pager}
      >
        {SLIDES.map((slide, slideIndex) => {
          const range = [(slideIndex - 1) * width, slideIndex * width, (slideIndex + 1) * width];
          const words = {
            opacity: scrollX.interpolate({ inputRange: range, outputRange: [0, 1, 0], extrapolate: 'clamp' }),
            transform: [
              { translateX: scrollX.interpolate({ inputRange: range, outputRange: [width * 0.12, 0, -width * 0.12], extrapolate: 'clamp' }) },
            ],
          };
          const active = isFocused && slideIndex === index;
          return (
            <View key={slide.key} style={[styles.slide, { width }]}>
              <AnimatedView style={words}>
                <Text style={styles.title} accessibilityRole="header">
                  {slide.title}
                </Text>
                <Text style={styles.body}>{slide.body}</Text>
              </AnimatedView>

              <View style={[styles.hero, { height: heroHeight }]}>
                {slide.key === 'card' ? <CardMoment active={active} width={width} height={heroHeight} /> : null}
                {slide.key === 'balances' ? <BalancesMoment active={active} /> : null}
                {slide.key === 'moves' ? <MovesMoment active={active} /> : null}
                {slide.key === 'pin' ? <PinMoment active={active} /> : null}
              </View>
            </View>
          );
        })}
      </AnimatedScrollView>

      <View style={[styles.actions, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          onPress={() => leaveFor('RegisterScreen')}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>Create account</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.secondary, pressed && styles.pressedText]}
          onPress={() => leaveFor('LoginScreen')}
          accessibilityRole="button"
        >
          <Text style={styles.secondaryText}>I already have an account</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: NIGHT,
  },
  flex: {
    flex: 1,
  },
  top: {
    paddingHorizontal: 20,
  },
  bars: {
    flexDirection: 'row',
    gap: 5,
  },
  barHit: {
    flex: 1,
    paddingVertical: 6,
  },
  bar: {
    height: 2.5,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(238,245,243,0.18)',
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: INK,
  },
  brandRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counter: {
    fontFamily: fonts.bold,
    fontSize: 13,
    letterSpacing: 0.4,
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  counterMuted: {
    color: MUTED,
  },
  pager: {
    flex: 1,
  },
  slide: {
    paddingHorizontal: 24,
    paddingTop: 30,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 33,
    lineHeight: 38,
    letterSpacing: -0.9,
    color: INK,
  },
  body: {
    marginTop: 14,
    maxWidth: 330,
    fontFamily: fonts.regular,
    fontSize: 15.5,
    lineHeight: 23,
    color: SOFT,
  },
  hero: {
    marginTop: 26,
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The three cards share one spot: the side ones sit behind, centred, until they fan out.
  fan: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stack: {
    width: '100%',
  },
  panel: {
    borderRadius: 18,
    backgroundColor: SURFACE,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LINE,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
  },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: INK,
  },
  rowMeta: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: MUTED,
  },
  rowAmount: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  plus: {
    color: MINT,
  },
  right: {
    alignItems: 'flex-end',
    gap: 5,
  },
  flagWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  flag: {
    fontSize: 19,
  },
  glyph: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: MINT,
  },
  chipText: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    color: MINT,
  },
  receipt: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: '#0B2A26',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  quote: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(110,231,200,0.28)',
    backgroundColor: 'rgba(110,231,200,0.06)',
  },
  quoteText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 14,
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  quoteMuted: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: MUTED,
  },
  event: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  thread: {
    alignSelf: 'flex-start',
    marginLeft: 31,
    width: 2,
    height: 26,
    borderRadius: 1,
    backgroundColor: 'rgba(110,231,200,0.35)',
  },
  pinPanel: {
    alignItems: 'center',
    paddingVertical: 26,
    paddingHorizontal: 20,
  },
  pinLabel: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: SOFT,
  },
  pinAmount: {
    marginTop: 4,
    fontFamily: fonts.bold,
    fontSize: 34,
    letterSpacing: -0.8,
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  pinDots: {
    marginTop: 22,
    flexDirection: 'row',
    gap: 14,
  },
  pinSlot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: 'rgba(238,245,243,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinFill: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: INK,
  },
  pinResult: {
    marginTop: 22,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDone: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: 17,
    backgroundColor: MINT,
  },
  pinDoneText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: NIGHT,
  },
  pinHintWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pinHint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: MUTED,
  },
  actions: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 4,
  },
  primary: {
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  primaryText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: NIGHT,
  },
  secondary: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: INK,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  pressedText: {
    opacity: 0.6,
  },
});
