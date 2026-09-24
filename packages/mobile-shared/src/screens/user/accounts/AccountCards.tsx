import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { AppIcon } from '../../../components/ui/AppIcon';
import { BrandWordmark } from '../../../components/ui/BrandWordmark';
import { fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { type CurrencyCode, formatCurrencyAmount } from '../../../services/currencyStore';
import { CURRENCY_NAMES, flagForCurrency } from './accountKit';

export type CardBalance = {
  code: CurrencyCode;
  balance: number;
  /** The balance valued in the main currency. */
  valueInMain: number;
  /** A short account number to print on the card, if the wallet has one. */
  accountHint?: string;
};

type Props = {
  balances: CardBalance[];
  mainCurrency: CurrencyCode;
  total: number;
  hidden: boolean;
  onToggleHidden: () => void;
  zenTag?: string;
  loading?: boolean;
  onOpen: (code: CurrencyCode) => void;
};

// Each currency wears its own colour, deep enough for white type.
const THEMES: Record<string, { colors: [string, string, string]; symbol: string; bar: string }> = {
  USD: { colors: ['#06301F', '#0E6247', '#1C9C6E'], symbol: '$', bar: '#1FB57F' },
  EUR: { colors: ['#0A2350', '#1644A0', '#3777DB'], symbol: '€', bar: '#4C8BF0' },
  GBP: { colors: ['#23104A', '#552A98', '#8A58DC'], symbol: '£', bar: '#9D6BF0' },
  BDT: { colors: ['#01352F', '#00705F', '#13AE93'], symbol: '৳', bar: '#2FD3B5' },
};
const TOTAL_THEME: [string, string, string] = ['#070B0E', '#14222A', '#1E4A42'];

const GAP = 12;

/** Soft interlaced waves across the lower card, the way a banknote is printed. */
function Waves({ width, height }: { width: number; height: number }) {
  const paths = useMemo(() => {
    const out: string[] = [];
    for (let k = 0; k < 6; k += 1) {
      let d = '';
      for (let x = 0; x <= width; x += 6) {
        const y = height * 0.62 + Math.sin(x / 38 + k * 0.7) * (10 + k * 2) + Math.cos(x / 91 + k) * 6 + k * 5;
        d += `${x === 0 ? 'M' : 'L'}${x} ${y.toFixed(1)}`;
      }
      out.push(d);
    }
    return out;
  }, [height, width]);
  return (
    <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
      {paths.map((d, index) => (
        <React.Fragment key={index}>
          <Path d={d} stroke="#FFFFFF" strokeOpacity={0.09} strokeWidth={1} fill="none" />
        </React.Fragment>
      ))}
    </Svg>
  );
}

/** Swipe through your money: the total first, then a card for every currency. */
export function AccountCards({
  balances,
  mainCurrency,
  total,
  hidden,
  onToggleHidden,
  zenTag,
  loading,
  onOpen,
}: Props) {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const cardWidth = width - spacing.m * 2 - 22;
  const cardHeight = Math.round(Math.min(210, cardWidth * 0.6));
  const [index, setIndex] = useState(0);
  const lastIndex = useRef(0);

  // Main currency first after the total, the rest in their usual order.
  const ordered = useMemo(
    () => [...balances].sort((a, b) => (a.code === mainCurrency ? -1 : b.code === mainCurrency ? 1 : 0)),
    [balances, mainCurrency],
  );
  const shares = useMemo(() => {
    const sum = balances.reduce((acc, item) => acc + Math.max(0, item.valueInMain), 0);
    return balances
      .filter((item) => item.valueInMain > 0)
      .map((item) => ({ code: item.code, share: sum > 0 ? item.valueInMain / sum : 0 }))
      .sort((a, b) => b.share - a.share);
  }, [balances]);

  const amount = (value: number, code: CurrencyCode) => (hidden ? '••••••' : formatCurrencyAmount(value, code));

  const eye = (
    <Pressable
      onPress={() => {
        haptics.select();
        onToggleHidden();
      }}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={hidden ? 'Show balances' : 'Hide balances'}
    >
      <AppIcon name={hidden ? 'eyeOff' : 'eye'} size={20} color="rgba(255,255,255,0.85)" />
    </Pressable>
  );

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + GAP}
        decelerationRate="fast"
        disableIntervalMomentum
        contentContainerStyle={styles.track}
        style={styles.trackWrap}
        scrollEventThrottle={16}
        onScroll={(event) => {
          const next = Math.round(event.nativeEvent.contentOffset.x / (cardWidth + GAP));
          if (next !== lastIndex.current) {
            lastIndex.current = next;
            haptics.select();
            setIndex(next);
          }
        }}
      >
        <View style={[styles.card, { width: cardWidth, height: cardHeight }]}>
          <LinearGradient
            colors={TOTAL_THEME}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Waves width={cardWidth} height={cardHeight} />
          <Text style={[styles.watermark, { fontSize: cardHeight * 0.95 }]}>∑</Text>
          <View style={styles.cardTop}>
            <View style={styles.tag}>
              <AppIcon name="wallet" size={13} color="#FFFFFF" />
              <Text style={styles.tagText}>All currencies</Text>
            </View>
            <BrandWordmark size={11} />
          </View>
          <View>
            <Text style={styles.label}>Total balance</Text>
            <View style={styles.balanceRow}>
              <Text style={styles.balance} numberOfLines={1} adjustsFontSizeToFit>
                {loading ? '…' : amount(total, mainCurrency)}
              </Text>
              {eye}
            </View>
          </View>
          <View>
            <View style={styles.split}>
              {shares.length ? (
                shares.map((item) => (
                  <View
                    key={item.code}
                    style={{ flex: Math.max(item.share, 0.03), backgroundColor: THEMES[item.code]?.bar ?? '#FFFFFF' }}
                  />
                ))
              ) : (
                <View style={[styles.splitEmpty]} />
              )}
            </View>
            <View style={styles.legend}>
              {(shares.length ? shares : balances.slice(0, 3).map((item) => ({ code: item.code, share: 0 }))).map(
                (item) => (
                  <View key={item.code} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: THEMES[item.code]?.bar ?? '#FFFFFF' }]} />
                    <Text style={styles.legendText}>
                      {item.code}
                      {shares.length && !hidden ? ` ${Math.round(item.share * 100)}%` : ''}
                    </Text>
                  </View>
                ),
              )}
            </View>
          </View>
        </View>

        {ordered.map((item) => {
          const theme = THEMES[item.code] ?? THEMES.BDT;
          const main = item.code === mainCurrency;
          return (
            <Pressable
              key={item.code}
              style={({ pressed }) => [
                styles.card,
                { width: cardWidth, height: cardHeight },
                pressed && styles.pressed,
              ]}
              onPress={() => {
                haptics.tap();
                onOpen(item.code);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${CURRENCY_NAMES[item.code]} balance${hidden ? '' : `, ${formatCurrencyAmount(item.balance, item.code)}`}`}
            >
              <LinearGradient
                colors={theme.colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <Waves width={cardWidth} height={cardHeight} />
              <Text style={[styles.watermark, { fontSize: cardHeight * 0.95 }]}>{theme.symbol}</Text>
              <View style={styles.cardTop}>
                <View style={styles.tag}>
                  <Text style={styles.tagFlag}>{flagForCurrency(item.code)}</Text>
                  <Text style={styles.tagText}>{CURRENCY_NAMES[item.code]}</Text>
                </View>
                <BrandWordmark size={11} />
              </View>
              <View>
                <Text style={styles.label}>{item.code} balance</Text>
                <View style={styles.balanceRow}>
                  <Text style={styles.balance} numberOfLines={1} adjustsFontSizeToFit>
                    {loading ? '…' : amount(item.balance, item.code)}
                  </Text>
                  {eye}
                </View>
                {!main && item.balance > 0 && !hidden ? (
                  <Text style={styles.equiv}>≈ {formatCurrencyAmount(item.valueInMain, mainCurrency)}</Text>
                ) : null}
              </View>
              <View style={styles.cardFoot}>
                <Text style={styles.footText} numberOfLines={1}>
                  {item.accountHint ? `•••• ${item.accountHint}` : zenTag || 'NyZen wallet'}
                </Text>
                {main ? (
                  <View style={styles.mainBadge}>
                    <AppIcon name="check" size={11} color="#FFFFFF" weight="bold" />
                    <Text style={styles.mainBadgeText}>Main</Text>
                  </View>
                ) : item.balance <= 0 ? (
                  <Text style={styles.footText}>Tap to add money</Text>
                ) : (
                  <AppIcon name="arrowRight" size={16} color="rgba(255,255,255,0.8)" weight="bold" />
                )}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.dots}>
        {[{ code: 'total' }, ...ordered].map((item, dotIndex) => (
          <View key={item.code} style={[styles.dot, dotIndex === index && styles.dotOn]} />
        ))}
      </View>
    </View>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    trackWrap: {
      marginHorizontal: -spacing.m,
      marginTop: spacing.m,
    },
    track: {
      paddingHorizontal: spacing.m,
      gap: GAP,
    },
    card: {
      borderRadius: 24,
      overflow: 'hidden',
      padding: spacing.m + 2,
      justifyContent: 'space-between',
    },
    pressed: {
      opacity: 0.92,
      transform: [{ scale: 0.985 }],
    },
    watermark: {
      position: 'absolute',
      right: -8,
      bottom: -22,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.08)',
      includeFontPadding: false,
    },
    cardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    tagFlag: {
      fontSize: 14,
    },
    tagText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    label: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    balanceRow: {
      marginTop: 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    balance: {
      flexShrink: 1,
      fontSize: 32,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
      letterSpacing: -0.5,
    },
    equiv: {
      marginTop: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.75)',
    },
    cardFoot: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    footText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      letterSpacing: 0.4,
      color: 'rgba(255,255,255,0.8)',
    },
    mainBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    mainBadgeText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    split: {
      height: 6,
      flexDirection: 'row',
      gap: 2,
      borderRadius: 3,
      overflow: 'hidden',
    },
    splitEmpty: {
      flex: 1,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    legend: {
      marginTop: spacing.s,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s + 4,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    legendDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    legendText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.85)',
    },
    dots: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 6,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.border,
    },
    dotOn: {
      width: 18,
      backgroundColor: colors.primary,
    },
  });
