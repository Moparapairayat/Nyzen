import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../lib/money/currencyStore';
import { addMoneyApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import { useTheme } from '../../../lib/hooks/useTheme';
import {
  CurrencyMark,
  MethodMark,
  TOP_UP_CURRENCIES,
  feeDetail,
  normalizeTopUpCurrency,
  speedLabel,
  toAddMoneyMethods,
  type AddMoneyMethod,
} from '../components/addMoneyMethods';
import { NetworkMark } from '../components/usdtMarks';

/**
 * Adding money: the balance it goes to, then the ways to pay for it, each with what it costs and
 * how soon the money lands. USDT goes straight to the customer's own address on the network they
 * pick, so it has no amount to enter here.
 */
export function AddMoneyScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [currency, setCurrency] = useState(() =>
    normalizeTopUpCurrency(route.params?.currency ?? getActiveCurrency()),
  );

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', 'add-money'],
    queryFn: () => walletApi.getWalletSummary(),
  });
  const wallets: any[] = Array.isArray(summaryQuery.data?.wallets) ? summaryQuery.data.wallets : [];
  const balanceOf = (code: string) => {
    const row = wallets.find((item) => String(item?.currency ?? '').toUpperCase() === code);
    return Number(row?.available_balance ?? row?.balance ?? 0) || 0;
  };

  const methodsQuery = useQuery({
    queryKey: ['add-money-methods', currency],
    queryFn: () => addMoneyApi.getAddMoneyMethods({ currency }),
  });
  const methods = useMemo(() => toAddMoneyMethods(methodsQuery.data?.methods, currency), [currency, methodsQuery.data?.methods]);

  const open = (method: AddMoneyMethod) =>
    // USDT goes to the customer's own address; there is no amount to enter first.
    method.methodCode === 'USDT_TRC20'
      ? navigation.navigate('UsdtDepositScreen', { creditCurrency: currency === 'USD' ? 'USD' : 'USDT' })
      : navigation.navigate('AddMoneyAmountScreen', { method });

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={18} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle}>Add money</Text>
        <Pressable
          style={styles.headerButton}
          onPress={() => navigation.navigate('AddMoneyHistoryScreen')}
          accessibilityRole="button"
          accessibilityLabel="Top-up history"
          hitSlop={6}
        >
          <AppIcon name="history" size={18} color={colors.text} weight="regular" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.label}>ADD TO</Text>
        <View style={styles.currencyRow} accessibilityRole="radiogroup">
          {TOP_UP_CURRENCIES.map((item) => {
            const selected = item.code === currency;
            return (
              <Pressable
                key={item.code}
                style={({ pressed }) => [styles.currencyTile, selected && styles.currencyTileSelected, pressed && styles.pressed]}
                onPress={() => setCurrency(item.code)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${item.name} balance`}
              >
                <CurrencyMark code={item.code} size={22} />
                <Text style={[styles.currencyCode, selected && styles.currencyCodeSelected]}>{item.code}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.balanceCard}>
          <View style={styles.balanceMark}>
            <CurrencyMark code={currency} size={26} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.balanceLabel} numberOfLines={1}>{currency} balance</Text>
            <Text style={styles.balanceValue}>
              {summaryQuery.isLoading ? '…' : formatCurrencyAmount(balanceOf(currency), currency as any)}
            </Text>
          </View>
          <View style={styles.landsPill}>
            <AppIcon name="incoming" size={11} color={colors.primary} weight="bold" />
            <Text style={styles.landsText}>Money lands here</Text>
          </View>
        </View>

        <Text style={[styles.label, styles.labelSpaced]}>PAY WITH</Text>
        {methodsQuery.isLoading ? (
          [0, 1].map((item) => (
            <View key={item} style={styles.methodCard}>
              <View style={styles.skeletonMark} />
              <View style={styles.flex}>
                <View style={[styles.skeletonBar, { width: '40%' }]} />
                <View style={[styles.skeletonBar, styles.skeletonThin, { width: '70%' }]} />
              </View>
            </View>
          ))
        ) : methodsQuery.isError ? (
          <View style={styles.empty}>
            <AppIcon name="warning" size={22} color={colors.warning} />
            <Text style={styles.emptyTitle}>Couldn't load payment methods</Text>
            <Pressable style={styles.emptyAction} onPress={() => void methodsQuery.refetch()} accessibilityRole="button">
              <Text style={styles.emptyActionText}>Try again</Text>
            </Pressable>
          </View>
        ) : methods.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon name="wallet" size={20} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>No way to add {currency} yet</Text>
            <Text style={styles.emptyBody}>Ask someone on NyZen to send it to you, or try again a little later.</Text>
            <Pressable style={styles.emptyAction} onPress={() => navigation.navigate('RequestMoneyScreen')} accessibilityRole="button">
              <AppIcon name="request" size={14} color={colors.primary} />
              <Text style={styles.emptyActionText}>Request money</Text>
            </Pressable>
          </View>
        ) : (
          methods.map((method) => {
            const free = !method.feePercent && !method.feeFixed;
            const usdt = method.methodCode === 'USDT_TRC20';
            return (
              <Pressable
                key={method.id}
                style={({ pressed }) => [styles.methodCard, pressed && styles.pressed]}
                onPress={() => open(method)}
                accessibilityRole="button"
                accessibilityLabel={`${method.name}. ${method.subtitle}`}
              >
                <MethodMark method={method} size={40} colors={colors} />
                <View style={styles.flex}>
                  <Text style={styles.methodTitle}>{method.name}</Text>
                  <Text style={styles.methodBody}>
                    {usdt
                      ? currency === 'USD'
                        ? `${(method.coins ?? ['USDT']).join(' · ')}, added as USD 1:1`
                        : 'Send to your own address'
                      : method.subtitle}
                  </Text>
                  {usdt && method.networks && method.networks.length > 0 ? (
                    // The networks as one row of overlapping marks and a count: ten names would
                    // take two lines of chips.
                    <View
                      style={styles.networkRow}
                      accessibilityLabel={`On ${method.networks.map((network) => network.name).join(', ')}`}
                    >
                      <View style={styles.networkStack}>
                        {method.networks.slice(0, NETWORK_MARKS).map((network, index) => (
                          <View key={network.code} style={[styles.networkMark, index > 0 && styles.networkMarkOverlap]}>
                            <NetworkMark code={network.code} size={16} />
                          </View>
                        ))}
                      </View>
                      <Text style={styles.networkCount}>
                        {method.networks.length === 1 ? method.networks[0].name : `${method.networks.length} networks`}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.tagRow}>
                    <View style={[styles.tag, free && styles.tagFree]}>
                      <Text style={[styles.tagText, free && styles.tagTextFree]}>{feeDetail(method)}</Text>
                    </View>
                    <View style={styles.tag}>
                      <AppIcon name="lightning" size={10} color={colors.muted} weight="fill" />
                      <Text style={styles.tagText}>{usdt ? 'In minutes' : speedLabel(method)}</Text>
                    </View>
                  </View>
                </View>
                <AppIcon name="chevronRight" size={15} color={colors.muted} weight="bold" />
              </Pressable>
            );
          })
        )}

        <View style={styles.note}>
          <AppIcon name="shieldCheck" size={15} color={colors.primary} />
          <Text style={styles.noteText}>Payments are processed securely. Money shows in your balance as soon as the payment clears.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

/** Network marks shown on the stablecoin row; the count names them all. */
const NETWORK_MARKS = 6;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1, minWidth: 0 },
    pressed: { opacity: 0.8 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 40,
      height: 40,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerTitle: { fontSize: 16, fontFamily: fonts.bold, color: colors.text },
    content: { paddingHorizontal: spacing.m, paddingTop: spacing.xs, paddingBottom: spacing.xl },
    label: { marginBottom: 8, fontSize: 11, letterSpacing: 0.8, fontFamily: fonts.bold, color: colors.muted },
    labelSpaced: { marginTop: spacing.l },
    currencyRow: { flexDirection: 'row', gap: spacing.s },
    currencyTile: {
      flex: 1,
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    currencyTileSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    currencyCode: { fontSize: 12, fontFamily: fonts.bold, color: colors.muted },
    currencyCodeSelected: { color: colors.primary },
    balanceCard: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    balanceMark: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    balanceLabel: { fontSize: 12, fontFamily: fonts.regular, color: colors.muted },
    balanceValue: { marginTop: 1, fontSize: 19, fontFamily: fonts.bold, color: colors.text },
    landsPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    landsText: { fontSize: 10.5, fontFamily: fonts.bold, color: colors.primary },
    methodCard: {
      marginBottom: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    methodTitle: { fontSize: 14.5, fontFamily: fonts.bold, color: colors.text },
    methodBody: { marginTop: 2, fontSize: 12.5, lineHeight: 17, fontFamily: fonts.regular, color: colors.muted },
    networkRow: { marginTop: 7, flexDirection: 'row', alignItems: 'center', gap: 6 },
    networkStack: { flexDirection: 'row', alignItems: 'center' },
    networkMark: { padding: 1.5, borderRadius: 10, backgroundColor: colors.surface },
    networkMarkOverlap: { marginLeft: -6 },
    networkCount: { fontSize: 11.5, fontFamily: fonts.bold, color: colors.muted },
    tagRow: { marginTop: 7, flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 7,
      height: 20,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
    },
    tagFree: { backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8' },
    tagText: { fontSize: 10.5, fontFamily: fonts.bold, color: colors.muted },
    tagTextFree: { color: colors.success },
    skeletonMark: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt },
    skeletonBar: { height: 11, borderRadius: 6, backgroundColor: colors.surfaceAlt },
    skeletonThin: { marginTop: 8, height: 9 },
    empty: {
      alignItems: 'center',
      gap: 6,
      paddingVertical: spacing.l,
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    emptyIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: { fontSize: 14, fontFamily: fonts.bold, color: colors.text },
    emptyBody: { textAlign: 'center', fontSize: 12.5, lineHeight: 18, fontFamily: fonts.regular, color: colors.muted },
    emptyAction: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      height: 36,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    emptyActionText: { fontSize: 13, fontFamily: fonts.bold, color: colors.primary },
    note: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingHorizontal: spacing.xs,
    },
    noteText: { flex: 1, fontSize: 11.5, lineHeight: 17, fontFamily: fonts.regular, color: colors.muted },
  });
