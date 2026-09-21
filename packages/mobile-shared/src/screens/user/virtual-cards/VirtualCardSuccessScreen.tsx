import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { VirtualCardView } from './components/VirtualCardView';
import { CARD_FIRST_TOP_UP, mapThemeFromApi } from './components/cardTheme';

type RouteParams = {
  cardId?: string;
  cardName?: string;
  holderName?: string;
  theme?: string;
  chipStyle?: 'gold' | 'platinum';
  last4?: string;
  validThru?: string;
  brand?: string;
  prefundAmount?: number;
};

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

const NEXT_STEPS: Array<{ icon: AppIconName; title: string; body: string; action?: string }> = [
  {
    icon: 'eye',
    title: 'See your card details',
    body: 'Number, expiry and CVV, shown only when you ask.',
    action: 'reveal',
  },
  { icon: 'snow', title: 'Freeze it anytime', body: 'One tap locks the card if something looks wrong.' },
  {
    icon: 'addMoney',
    title: 'Top up when you need',
    body: 'Move money from your USD balance onto the card.',
    action: 'fund',
  },
];

export function VirtualCardSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { width } = useWindowDimensions();
  const params = (route.params ?? {}) as RouteParams;

  const cardId = String(params.cardId ?? '').trim();
  const cardName = String(params.cardName ?? 'NyZen Card').trim() || 'NyZen Card';
  const holderName = String(params.holderName ?? 'NYZEN USER').trim() || 'NYZEN USER';
  const last4 = String(params.last4 ?? '----');
  const validThru = String(params.validThru ?? '').trim() || 'MM/YY';
  const brand = String(params.brand ?? 'visa')
    .toLowerCase()
    .includes('master')
    ? 'MASTERCARD'
    : 'VISA';
  const prefund = Number(params.prefundAmount ?? CARD_FIRST_TOP_UP);
  const theme = mapThemeFromApi(params.theme);
  const cardWidth = Math.min(width - spacing.l * 2, 360);

  const reveal = useRef(new Animated.Value(0)).current;
  const badge = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    haptics.success();
  }, []);

  useEffect(() => {
    Animated.sequence([
      Animated.spring(reveal, { toValue: 1, useNativeDriver: true, friction: 7, tension: 50 }),
      Animated.parallel([
        Animated.timing(badge, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.back(2)),
          useNativeDriver: true,
        }),
        // A ring spreads from the tick and fades, the way a stamp lands.
        Animated.timing(ring, { toValue: 1, duration: 620, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
      Animated.timing(shine, { toValue: 1, duration: 720, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [badge, reveal, ring, shine]);

  const goToCards = () => navigation.navigate('DashboardScreen', { tab: 'Cards', at: Date.now() });
  const openCard = (action?: string) => {
    if (cardId) {
      navigation.replace('SingleCardsScreen', { cardId, action });
    } else {
      goToCards();
    }
  };

  // The application is finished, so back leaves it rather than stepping into it.
  const goToCardsRef = useRef(goToCards);
  goToCardsRef.current = goToCards;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goToCardsRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const shineStyle = {
    opacity: shine.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 0.55, 0.45, 0] }),
    transform: [
      { translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-cardWidth, cardWidth] }) },
      { rotate: '18deg' },
    ],
  };

  const ringStyle = {
    opacity: ring.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 0.25, 0] }),
    transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 2.1] }) }],
  };

  const cardStyle = {
    opacity: reveal,
    transform: [
      { translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) },
      { rotate: reveal.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '0deg'] }) },
      { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
    ],
  };

  return (
    <SafeAreaView style={styles.safe}>
      <Svg pointerEvents="none" style={styles.glow}>
        <Defs>
          <RadialGradient id="cardReadyGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={colors.primaryLight} stopOpacity={isDark ? 0.24 : 0.2} />
            <Stop offset="1" stopColor={colors.primaryLight} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="36%" rx="85%" ry="36%" fill="url(#cardReadyGlow)" />
      </Svg>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.stage}>
          <AnimatedView style={cardStyle}>
            <View style={styles.cardClip}>
              <VirtualCardView
                holderName={holderName}
                last4={last4}
                balance={formatCurrencyAmount(prefund, 'USD')}
                validFrom="--/--"
                validThru={validThru}
                brand={brand}
                width={cardWidth}
                height={Math.round(cardWidth * 0.63)}
                palette={theme}
              />
              <AnimatedView pointerEvents="none" style={[styles.shine, shineStyle, { height: cardWidth }]} />
            </View>
          </AnimatedView>
          <AnimatedView pointerEvents="none" style={[styles.ring, ringStyle]} />
          <AnimatedView
            style={[
              styles.badge,
              {
                opacity: badge,
                transform: [{ scale: badge.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
              },
            ]}
          >
            <AppIcon name="check" size={24} color={colors.white} weight="bold" />
          </AnimatedView>
        </View>

        <Text style={styles.title}>Your card is ready</Text>
        <Text style={styles.subtitle}>{formatCurrencyAmount(prefund, 'USD')} is on it, ready for online payments.</Text>

        <View style={styles.list}>
          {NEXT_STEPS.map((step, index) => (
            <Pressable
              key={step.title}
              style={({ pressed }) => [styles.row, index === 0 && styles.rowFirst, pressed && styles.pressed]}
              onPress={() => openCard(step.action)}
              accessibilityRole="button"
              accessibilityLabel={step.title}
            >
              <View style={styles.rowIcon}>
                <AppIcon name={step.icon} size={18} color={colors.primary} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{step.title}</Text>
                <Text style={styles.rowBody}>{step.body}</Text>
              </View>
              <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          onPress={() => openCard()}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>View my card</Text>
        </Pressable>
        <Pressable style={styles.secondaryButton} onPress={goToCards} accessibilityRole="button" hitSlop={6}>
          <Text style={styles.secondaryText}>Go to Cards</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    glow: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 560,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    content: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: spacing.m,
      paddingTop: spacing.l,
      paddingBottom: spacing.l,
    },
    stage: {
      alignItems: 'center',
    },
    cardClip: {
      borderRadius: radius.xl,
      overflow: 'hidden',
    },
    shine: {
      position: 'absolute',
      top: -20,
      width: 70,
      backgroundColor: '#FFFFFF',
    },
    ring: {
      position: 'absolute',
      top: -18,
      width: 48,
      height: 48,
      borderRadius: 24,
      borderWidth: 2,
      borderColor: colors.success,
    },
    badge: {
      position: 'absolute',
      top: -18,
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.success,
      borderWidth: 4,
      borderColor: colors.background,
    },
    title: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 26,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.s,
      paddingHorizontal: spacing.m,
      textAlign: 'center',
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    list: {
      marginTop: spacing.l,
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 6,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowFirst: {
      borderTopWidth: 0,
    },
    rowIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    rowText: {
      flex: 1,
    },
    rowTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowBody: {
      marginTop: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.xs,
    },
    primaryButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    secondaryButton: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
