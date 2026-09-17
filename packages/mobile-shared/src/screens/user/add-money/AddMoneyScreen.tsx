import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type Method = {
  id: string;
  name: string;
  subtitle: string;
  icon: string;
  speed: string;
  provider: string;
  methodCode: string;
  currency: string;
  entryCurrency?: string;
  walletCreditCurrency?: string;
  payableCurrency?: string;
  minAmount: number;
  maxAmount: number;
  feePercent: number;
  feeFixed: number;
};

const allowedCurrencies = new Set(['USD', 'EUR', 'GBP', 'BDT']);

const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeCurrency = (value: unknown, fallback = getActiveCurrency()): string => {
  const normalized = String(value ?? '')
    .trim()
    .toUpperCase();
  if (allowedCurrencies.has(normalized)) {
    return normalized;
  }
  return fallback;
};

const resolveMethodIcon = (methodCode: string, methodName: string): string => {
  const code = methodCode.toUpperCase();
  const name = methodName.toLowerCase();
  if (code.includes('BKASH') || name.includes('bkash')) {
    return 'phone-portrait-outline';
  }
  if (code.includes('BANK') || name.includes('bank')) return 'business-outline';
  if (code.includes('CARD') || name.includes('card')) return 'card-outline';
  if (code.includes('MOBILE') || name.includes('mobile') || name.includes('wallet')) {
    return 'phone-portrait-outline';
  }
  return 'wallet-outline';
};

const normalizeMethodPresentation = (
  methodCode: string,
  currency: string,
  provider: string,
  methodName: string,
) => {
  if (methodCode === 'BKASH_PGW') {
    return {
      name: 'bKash',
      provider: 'NyZen',
      subtitle: currency === 'BDT' ? 'Pay in BDT' : `Pay in BDT • Credit ${currency}`,
    };
  }

  if (methodCode === 'CARD_GATEWAY') {
    return {
      name: 'Card Payment',
      provider: 'NyZen',
      subtitle: `${currency} - Instant`,
    };
  }

  return {
    name: methodName,
    provider,
    subtitle: `${currency} - ${provider}`,
  };
};

export function AddMoneyScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const activeCurrency = getActiveCurrency();

  const { data: walletSummaryData } = useQuery({
    queryKey: ['wallet-summary'],
    queryFn: () => userService.getWalletSummary(),
  });
  const walletCurrency = normalizeCurrency(walletSummaryData?.wallet?.currency, activeCurrency);
  const walletBalance = formatCurrencyAmount(
    Number(walletSummaryData?.wallet?.available_balance ?? 0),
    walletCurrency as any,
  );

  const {
    data: methodData,
    isLoading: isMethodLoading,
    isFetching: isMethodFetching,
    isError: isMethodError,
    refetch: refetchMethods,
  } = useQuery({
    queryKey: ['add-money-methods', walletCurrency],
    queryFn: () => userService.getAddMoneyMethods({ currency: walletCurrency }),
  });

  const methods: Method[] = useMemo(() => {
    const rows = Array.isArray(methodData?.methods) ? methodData.methods : [];
    const uniqueMethods = new Map<string, Method>();

    rows.forEach((method: any, index: number) => {
      const methodCode = String(method?.method_code ?? `METHOD_${index + 1}`)
        .trim()
        .toUpperCase();
      if (methodCode === 'BINANCE_USDT') {
        return;
      }
      const methodName = String(
        method?.method?.name ?? method?.name ?? methodCode.replace(/_/g, ' '),
      ).trim();
      const currency = normalizeCurrency(method?.currency, activeCurrency);
      const provider = String(method?.provider ?? 'NyZen').trim() || 'NyZen';
      const settlement = String(method?.estimated_settlement ?? 'Instant').trim() || 'Instant';
      const minAmount = Math.max(0.01, toNumber(method?.min_amount, 1));
      const maxAmount = Math.max(minAmount, toNumber(method?.max_amount, 50000));
      const feePercent = Math.max(0, toNumber(method?.fee_percent ?? method?.processing_fee_percent, 0));
      const feeFixed = Math.max(0, toNumber(method?.fee_fixed ?? method?.processing_fee_fixed, 0));
      const uniqueKey = `${methodCode}:${currency}`;

      if (uniqueMethods.has(uniqueKey)) {
        return;
      }

      const presentation = normalizeMethodPresentation(methodCode, currency, provider, methodName);

      uniqueMethods.set(uniqueKey, {
        id: uniqueKey,
        name: presentation.name,
        subtitle: presentation.subtitle,
        icon: resolveMethodIcon(methodCode, methodName),
        speed: settlement,
        provider: presentation.provider,
        methodCode,
        currency,
        entryCurrency: String(method?.entry_currency ?? '').trim().toUpperCase() || undefined,
        walletCreditCurrency:
          String(method?.wallet_credit_currency ?? '').trim().toUpperCase() || undefined,
        payableCurrency: String(method?.payable_currency ?? '').trim().toUpperCase() || undefined,
        minAmount,
        maxAmount,
        feePercent,
        feeFixed,
      });
    });

    return Array.from(uniqueMethods.values());
  }, [methodData?.methods, activeCurrency]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Add Money"
        subtitle="Step 1 of 3"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('AddMoneyHistoryScreen')}>
            <Ionicons name="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroTitle}>Top up your wallet</Text>
          <Text style={styles.heroSubtitle}>Choose a method to add money instantly.</Text>
          <View style={styles.heroStats}>
            <View>
              <Text style={styles.heroLabel}>Wallet Balance</Text>
              <Text style={styles.heroValue}>{walletBalance}</Text>
            </View>
            <View style={styles.heroPill}>
              <Ionicons name="flash-outline" size={14} color={colors.white} />
              <Text style={styles.heroPillText}>Instant</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Select Payment Method</Text>

          {isMethodLoading || isMethodFetching ? (
            <View style={styles.loaderWrap}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading payment methods...</Text>
            </View>
          ) : null}

          {!isMethodLoading && isMethodError ? (
            <View style={styles.helperWrap}>
              <Text style={styles.helperText}>Failed to load methods. Check connection and retry.</Text>
              <Button
                label="Retry"
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => refetchMethods()}
              />
            </View>
          ) : null}

          {!isMethodLoading && !isMethodError && methods.length === 0 ? (
            <View style={styles.helperWrap}>
              <Text style={styles.helperText}>No add money method is available now.</Text>
              <Button
                label="Refresh"
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => refetchMethods()}
              />
            </View>
          ) : null}

          {!isMethodLoading &&
            !isMethodError &&
            methods.map((method) => (
              <Pressable
                key={method.id}
                style={({ pressed }) => [styles.methodCard, pressed && styles.methodCardPressed]}
                onPress={() => navigation.navigate('AddMoneyAmountScreen', { method })}
              >
                <View style={styles.methodLeft}>
                  <View style={styles.methodIcon}>
                    <Ionicons name={method.icon as any} size={18} color={colors.primary} />
                  </View>
                  <View style={styles.methodTextWrap}>
                    <Text style={styles.methodTitle}>{method.name}</Text>
                    <Text style={styles.methodSubtitle}>{method.subtitle}</Text>
                  </View>
                </View>
                <View style={styles.methodRight}>
                  <Text style={styles.methodSpeed}>{method.speed}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.body} />
                </View>
              </Pressable>
            ))}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: 22,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroStats: {
      marginTop: spacing.m,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.75)',
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    methodCard: {
      padding: spacing.m,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      marginBottom: spacing.s,
      backgroundColor: isDark ? colors.surface : colors.white,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      ...shadows.soft,
    },
    methodCardPressed: {
      opacity: 0.85,
    },
    methodLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      flex: 1,
    },
    methodRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginLeft: spacing.s,
    },
    methodIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    methodTextWrap: {
      flexShrink: 1,
    },
    methodTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    methodSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    methodSpeed: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    helperWrap: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      padding: spacing.m,
      gap: spacing.s,
    },
    loaderWrap: {
      alignItems: 'center',
      paddingVertical: spacing.m,
      gap: spacing.s,
    },
    helperText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
  });
