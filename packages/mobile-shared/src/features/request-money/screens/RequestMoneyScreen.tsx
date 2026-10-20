import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { SendMoneyScreen } from '../../send-money/screens/SendMoneyScreen';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

/** A spend being split: what it was, what it cost, and in which currency. */
export type SplitParams = { total: number; currency: string; title: string };

const SPLIT_WAYS = [2, 3, 4, 5, 6];

/** Each person's share, rounded to the cent. */
const shareOf = (total: number, people: number) => (Math.round((total / people) * 100) / 100).toFixed(2);

/** Asking someone to pay starts the way paying them does: pick the person. */
export function RequestMoneyScreen() {
  const route = useRoute<any>();
  const split: SplitParams | null =
    route.params?.split && Number(route.params.split.total) > 0 ? route.params.split : null;
  const [people, setPeople] = useState(2);

  const amount = split ? shareOf(Number(split.total), people) : String(route.params?.amount ?? '').trim();
  const note = split ? `Split: ${split.title}`.slice(0, 120) : String(route.params?.note ?? '').trim();
  const currency = split ? String(split.currency).toUpperCase() : String(route.params?.currency ?? '').trim();

  return (
    <SendMoneyScreen
      purpose="request"
      prefill={
        amount || note
          ? { amount: amount || undefined, note: note || undefined, currency: currency || undefined }
          : undefined
      }
      banner={split ? <SplitBanner split={split} people={people} onPeople={setPeople} share={amount} /> : null}
    />
  );
}

function SplitBanner({
  split,
  people,
  onPeople,
  share,
}: {
  split: SplitParams;
  people: number;
  onPeople: (value: number) => void;
  share: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const money = (value: number | string) => formatCurrencyAmount(Number(value), split.currency as any);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}>
          <AppIcon name="users" size={20} color={colors.primary} />
        </View>
        <View style={styles.headText}>
          <Text style={styles.title} numberOfLines={1}>
            Splitting {split.title}
          </Text>
          <Text style={styles.sub}>{money(split.total)} in total</Text>
        </View>
      </View>

      <Text style={styles.label}>Split between</Text>
      <View style={styles.ways}>
        {SPLIT_WAYS.map((count) => {
          const on = count === people;
          return (
            <Pressable
              key={count}
              style={[styles.way, on && styles.wayOn]}
              onPress={() => {
                haptics.select();
                onPeople(count);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${count} people`}
            >
              <Text style={[styles.wayText, on && styles.wayTextOn]}>{count}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.share}>
        <Text style={styles.shareLabel}>Each person pays</Text>
        <Text style={styles.shareValue}>{money(share)}</Text>
      </View>
      <Text style={styles.hint}>
        Pick who to ask below.{people > 2 ? ' Ask each of them in turn; your own share stays with you.' : ''}
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      marginTop: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    icon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    headText: {
      flex: 1,
    },
    title: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sub: {
      marginTop: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    label: {
      marginTop: spacing.m,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    ways: {
      marginTop: spacing.s,
      flexDirection: 'row',
      gap: spacing.s,
    },
    way: {
      flex: 1,
      height: 40,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    wayOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    wayText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    wayTextOn: {
      color: colors.primary,
    },
    share: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: spacing.m,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    shareLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    shareValue: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    hint: {
      marginTop: spacing.xs,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
