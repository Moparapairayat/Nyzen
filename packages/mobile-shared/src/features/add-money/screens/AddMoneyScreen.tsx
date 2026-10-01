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
  MethodMark,
  TOP_UP_CURRENCIES,
  currencyFlag,
  currencyName,
  feeLabel,
  normalizeTopUpCurrency,
  speedLabel,
  toAddMoneyMethods,
} from '../components/addMoneyMethods';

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
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle}>Add money</Text>
        <Pressable
          style={styles.headerButton}
          onPress={() => navigation.navigate('AddMoneyHistoryScreen')}
          accessibilityRole="button"
          accessibilityLabel="Top-up history"
          hitSlop={6}
        >
          <AppIcon name="history" size={20} color={colors.text} weight="regular" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionTitle}>Add to</Text>
        <View style={styles.currencyGrid}>
          {TOP_UP_CURRENCIES.map((item) => {
            const selected = item.code === currency;
            return (
              <Pressable
                key={item.code}
                style={[styles.currencyTile, selected && styles.currencyTileSelected]}
                onPress={() => setCurrency(item.code)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${item.name} balance`}
              >
                <Text style={styles.currencyFlag}>{item.flag}</Text>
                <Text style={[styles.currencyCode, selected && styles.currencyCodeSelected]}>{item.code}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.balanceCard}>
          <View style={styles.balanceFlag}>
            <Text style={styles.balanceFlagText}>{currencyFlag(currency)}</Text>
          </View>
          <View style={styles.rowText}>
            <Text style={styles.balanceLabel}>{currencyName(currency)} balance</Text>
            <Text style={styles.balanceValue}>
              {summaryQuery.isLoading ? '…' : formatCurrencyAmount(balanceOf(currency), currency as any)}
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Pay with</Text>
        <View style={styles.listCard}>
          {methodsQuery.isLoading ? (
            [0, 1].map((item) => (
              <View key={item} style={[styles.methodRow, item === 0 && styles.methodRowFirst]}>
                <View style={styles.skeletonMark} />
                <View style={styles.rowText}>
                  <View style={[styles.skeletonBar, { width: '45%' }]} />
                  <View style={[styles.skeletonBar, styles.skeletonThin, { width: '65%' }]} />
                </View>
              </View>
            ))
          ) : methodsQuery.isError ? (
            <View style={styles.empty}>
              <AppIcon name="warning" size={24} color={colors.warning} />
              <Text style={styles.emptyTitle}>Couldn't load payment methods</Text>
              <Pressable style={styles.emptyAction} onPress={() => void methodsQuery.refetch()} accessibilityRole="button">
                <Text style={styles.emptyActionText}>Try again</Text>
              </Pressable>
            </View>
          ) : methods.length === 0 ? (
            <View style={styles.empty}>
              <AppIcon name="wallet" size={24} color={colors.muted} />
              <Text style={styles.emptyTitle}>No way to add {currency} yet</Text>
              <Text style={styles.emptyBody}>Add money to another balance, then convert it to {currency}.</Text>
              <Pressable style={styles.emptyAction} onPress={() => navigation.navigate('ConvertScreen')} accessibilityRole="button">
                <Text style={styles.emptyActionText}>Convert money</Text>
              </Pressable>
            </View>
          ) : (
            methods.map((method, index) => {
              const free = !method.feePercent && !method.feeFixed;
              return (
                <Pressable
                  key={method.id}
                  style={({ pressed }) => [styles.methodRow, index === 0 && styles.methodRowFirst, pressed && styles.rowPressed]}
                  onPress={() =>
                    // USDT goes to the customer's own address; there is no amount to enter first.
                    method.methodCode === 'USDT_TRC20'
                      ? navigation.navigate('UsdtDepositScreen')
                      : navigation.navigate('AddMoneyAmountScreen', { method })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={method.name}
                >
                  <MethodMark method={method} colors={colors} />
                  <View style={styles.rowText}>
                    <Text style={styles.methodTitle}>{method.name}</Text>
                    <Text style={styles.methodBody} numberOfLines={1}>
                      {method.subtitle}
                    </Text>
                    <View style={styles.tagRow}>
                      <View style={[styles.tag, free && styles.tagFree]}>
                        <Text style={[styles.tagText, free && styles.tagTextFree]}>{feeLabel(method)}</Text>
                      </View>
                      <View style={styles.tag}>
                        <AppIcon name="lightning" size={11} color={colors.muted} weight="fill" />
                        <Text style={styles.tagText}>{speedLabel(method)}</Text>
                      </View>
                    </View>
                  </View>
                  <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
                </Pressable>
              );
            })
          )}
        </View>

        <View style={styles.note}>
          <AppIcon name="shieldCheck" size={16} color={colors.primary} />
          <Text style={styles.noteText}>Payments are processed securely. Money shows in your balance as soon as the payment clears.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    sectionTitle: {
      marginTop: spacing.m,
      marginBottom: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    currencyGrid: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    currencyTile: {
      flex: 1,
      height: 64,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    currencyTileSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    currencyFlag: {
      fontSize: 20,
      lineHeight: 24,
    },
    currencyCode: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    currencyCodeSelected: {
      color: colors.primary,
    },
    balanceCard: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    balanceFlag: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    balanceFlagText: {
      fontSize: 22,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    balanceLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceValue: {
      marginTop: 2,
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    listCard: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    methodRow: {
      minHeight: 84,
      paddingVertical: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    methodRowFirst: {
      borderTopWidth: 0,
    },
    rowPressed: {
      opacity: 0.7,
    },
    methodTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    methodBody: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    tagRow: {
      marginTop: 6,
      flexDirection: 'row',
      gap: 6,
    },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 8,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.surfaceAlt,
    },
    tagFree: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    tagText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    tagTextFree: {
      color: colors.success,
    },
    skeletonMark: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonBar: {
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonThin: {
      marginTop: 8,
      height: 10,
    },
    empty: {
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.l,
    },
    emptyTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    emptyAction: {
      marginTop: spacing.xs,
      paddingHorizontal: spacing.m,
      height: 38,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyActionText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    note: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingHorizontal: spacing.xs,
    },
    noteText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
