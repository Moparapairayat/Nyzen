import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as SecureStore from 'expo-secure-store';
import { useNavigation } from '@react-navigation/native';
import { useQueries } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { haptics } from '../../../services/haptics';
import { userService } from '../../../services/ui/user';
import { CURRENCY_NAMES, DETAIL_CURRENCIES, accountDetailsState, flagForCurrency } from './accountKit';

const CODES = DETAIL_CURRENCIES;
const SEEN_KEY = 'account_ready_seen_v1';

/**
 * A one-time Home card for account details that were just issued, so a new USD, GBP or BDT account
 * gets noticed and shared. Closing it, or opening the details, hides it for that currency.
 */
export function AccountReadyBanner() {
  const navigation = useNavigation<any>();
  const [seen, setSeen] = useState<string[] | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(SEEN_KEY)
      .then((value) => setSeen(value ? value.split(',').filter(Boolean) : []))
      .catch(() => setSeen([]));
  }, []);

  const queries = useQueries({
    queries: CODES.map((code) => ({
      queryKey: ['account-details', code],
      queryFn: () => userService.getAccountDetails(code),
      retry: false,
      staleTime: 60_000,
    })),
  });

  const code = seen
    ? CODES.find((item, index) => !seen.includes(item) && accountDetailsState(item, queries[index]?.data) === 'ready')
    : undefined;
  if (!code || !seen) return null;

  const markSeen = () => {
    const next = [...seen, code];
    setSeen(next);
    SecureStore.setItemAsync(SEEN_KEY, next.join(',')).catch(() => undefined);
  };

  return (
    <LinearGradient
      colors={['#01443D', '#007A6C', '#14A58E']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
    >
      <Text style={styles.watermark}>{flagForCurrency(code)}</Text>
      <View style={styles.top}>
        <View style={styles.badge}>
          <AppIcon name="sparkle" size={12} color="#FFFFFF" weight="fill" />
          <Text style={styles.badgeText}>New</Text>
        </View>
        <Pressable
          onPress={() => {
            haptics.select();
            markSeen();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        >
          <AppIcon name="close" size={16} color="rgba(255,255,255,0.8)" weight="bold" />
        </Pressable>
      </View>
      <Text style={styles.title}>Your {code} account is ready</Text>
      <Text style={styles.body}>
        Share your {CURRENCY_NAMES[code] ?? code} details with clients and employers abroad to get paid by bank
        transfer.
      </Text>
      <Pressable
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        onPress={() => {
          haptics.select();
          markSeen();
          navigation.navigate('AccountDetailsScreen', { code });
        }}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>See and share details</Text>
        <AppIcon name="arrowRight" size={14} color="#01443D" weight="bold" />
      </Pressable>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.m,
    padding: spacing.m,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  watermark: {
    position: 'absolute',
    right: -14,
    bottom: -22,
    fontSize: 110,
    opacity: 0.18,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.max,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  badgeText: {
    fontSize: 11,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  title: {
    marginTop: spacing.s + 2,
    fontSize: 18,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  body: {
    marginTop: 4,
    maxWidth: '85%',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: 'rgba(255,255,255,0.82)',
  },
  button: {
    marginTop: spacing.m,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.max,
    backgroundColor: '#FFFFFF',
  },
  pressed: {
    opacity: 0.85,
  },
  buttonText: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: '#01443D',
  },
});
