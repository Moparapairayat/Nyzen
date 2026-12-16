import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { ReceiptActions, buildSuccessDetails, fonts, radius, spacing } from '../../../ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { MethodMark, currencyFlag, normalizeTopUpCurrency } from '../components/addMoneyMethods';
import { refreshMoneyData } from '../../../lib/api/queryClient';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
// Rows the summary already shows above "More details".
const SUMMARY_LABELS = new Set(['Amount', 'Charge', 'Total', 'Transaction ID', 'Method', 'Time', 'Note']);

export function AddMoneySuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const method = params.method && typeof params.method === 'object' ? params.method : null;
  const transactionReference = String(params.reference ?? params.trx ?? params.transaction_id ?? '').trim();
  const amount: string = params.amount ?? '0';
  const status = String(params.status ?? '').toUpperCase();
  const isPending = status === 'INITIATED' || status === 'PROCESSING' || status === 'PENDING';
  const currency = normalizeTopUpCurrency(
    params.currency ?? method?.walletCreditCurrency ?? method?.currency,
    getActiveCurrency(),
  );
  const formattedAmount = formatCurrencyAmount(amount, currency as any);
  const fee = Number(params.charge ?? 0) || 0;
  const [showMore, setShowMore] = useState(false);

  const details = buildSuccessDetails(
    params,
    currency,
    method?.speed ? [{ label: 'Speed', value: String(method.speed) }] : [],
  );
  const moreRows = details.filter((row) => !SUMMARY_LABELS.has(row.label));
  const transactionId = details.find((row) => row.label === 'Transaction ID')?.value ?? transactionReference;

  const tone = isPending
    ? { color: colors.warning, soft: isDark ? 'rgba(251,191,36,0.16)' : '#FEF3C7', icon: 'clock' as AppIconName }
    : { color: colors.success, soft: isDark ? 'rgba(52,211,153,0.16)' : '#E3F4E8', icon: 'check' as AppIconName };

  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(appear, { toValue: 1, useNativeDriver: true, friction: 5, tension: 70 }).start();
  }, [appear]);

  // Balances changed, so every screen that shows one should reload it.
  useEffect(() => {
    refreshMoneyData(queryClient);
  }, [queryClient]);

  const goHome = () => navigation.navigate('DashboardScreen');
  const goHomeRef = useRef(goHome);
  goHomeRef.current = goHome;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goHomeRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const rows: Array<{ label: string; value: string }> = [
    { label: 'Paid with', value: String(method?.name ?? params.note ?? 'Add money') },
    { label: 'Fee', value: fee > 0 ? formatCurrencyAmount(fee, currency as any) : 'Free' },
    { label: 'Status', value: isPending ? 'Waiting for payment' : 'Completed' },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <Svg pointerEvents="none" style={styles.glow}>
        <Defs>
          <RadialGradient id="addMoneyGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={tone.color} stopOpacity={isDark ? 0.22 : 0.16} />
            <Stop offset="1" stopColor={tone.color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="30%" rx="75%" ry="32%" fill="url(#addMoneyGlow)" />
      </Svg>

      <View style={styles.header}>
        <View style={styles.headerSpacer} />
        <Pressable style={styles.headerButton} onPress={goHome} accessibilityRole="button" accessibilityLabel="Close" hitSlop={6}>
          <AppIcon name="close" size={20} color={colors.text} weight="bold" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <AnimatedView
            style={[
              styles.halo,
              {
                backgroundColor: tone.soft,
                opacity: appear,
                transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
              },
            ]}
          >
            <View style={[styles.badge, { backgroundColor: tone.color }]}>
              <AppIcon name={tone.icon} size={40} color={colors.white} weight="bold" />
            </View>
          </AnimatedView>
          <Text style={styles.title}>{isPending ? 'Payment submitted' : 'Money added'}</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
            {formattedAmount}
          </Text>
          <View style={styles.toChip}>
            <Text style={styles.toFlag}>{currencyFlag(currency)}</Text>
            <Text style={styles.toText}>
              {isPending ? 'will be added to your ' : 'added to your '}
              <Text style={styles.toStrong}>{currency} balance</Text>
            </Text>
          </View>
          {isPending ? (
            <Text style={styles.pendingNote}>We'll add it as soon as the payment is confirmed. This usually takes a few minutes.</Text>
          ) : null}
        </View>

        <View style={styles.card}>
          {method ? (
            <View style={[styles.row, styles.rowFirst]}>
              <Text style={styles.rowLabel}>Paid with</Text>
              <View style={styles.methodValue}>
                <MethodMark method={method} size={24} colors={colors} />
                <Text style={styles.rowValue}>{method.name}</Text>
              </View>
            </View>
          ) : null}
          {rows.slice(method ? 1 : 0).map((row, index) => (
            <View key={row.label} style={[styles.row, !method && index === 0 && styles.rowFirst]}>
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text style={[styles.rowValue, row.value === 'Free' && { color: colors.success }]}>{row.value}</Text>
            </View>
          ))}
          {transactionId ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Reference</Text>
              <Text style={styles.rowValue} numberOfLines={1}>
                {transactionId}
              </Text>
            </View>
          ) : null}
          {showMore
            ? moreRows.map((row) => (
                <View key={`${row.label}-${row.value}`} style={styles.row}>
                  <Text style={styles.rowLabel}>{row.label}</Text>
                  <Text style={styles.rowValue} numberOfLines={2}>
                    {row.value}
                  </Text>
                </View>
              ))
            : null}
          {moreRows.length ? (
            <Pressable style={styles.moreButton} onPress={() => setShowMore((previous) => !previous)} accessibilityRole="button">
              <Text style={styles.moreText}>{showMore ? 'Fewer details' : 'More details'}</Text>
              <AppIcon
                name="chevronDown"
                size={14}
                color={colors.primary}
                weight="bold"
                style={showMore ? { transform: [{ rotate: '180deg' }] } : undefined}
              />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.actions}>
          <ReceiptActions
            details={details}
            transactionReference={transactionReference}
            renderTrigger={({ share, busy }) => (
              <Pressable style={({ pressed }) => [styles.action, pressed && styles.pressed]} onPress={share} disabled={busy} accessibilityRole="button">
                <View style={styles.actionCircle}>
                  {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <AppIcon name="share" size={22} color={colors.primary} />}
                </View>
                <Text style={styles.actionLabel}>Receipt</Text>
              </Pressable>
            )}
          />
          <Pressable
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            onPress={() => navigation.navigate('AddMoneyScreen', { currency })}
            accessibilityRole="button"
          >
            <View style={styles.actionCircle}>
              <AppIcon name="addMoney" size={22} color={colors.primary} />
            </View>
            <Text style={styles.actionLabel}>Add more</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            onPress={() => navigation.navigate('AddMoneyHistoryScreen')}
            accessibilityRole="button"
          >
            <View style={styles.actionCircle}>
              <AppIcon name="history" size={22} color={colors.primary} />
            </View>
            <Text style={styles.actionLabel}>History</Text>
          </Pressable>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]} onPress={goHome} accessibilityRole="button">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>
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
    glow: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 520,
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.98 }],
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerSpacer: {
      width: 44,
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
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
    },
    halo: {
      width: 116,
      height: 116,
      borderRadius: 58,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      width: 84,
      height: 84,
      borderRadius: 42,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      marginTop: spacing.m,
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    amount: {
      marginTop: 4,
      fontSize: 44,
      lineHeight: 52,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    toChip: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 6,
      height: 36,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    toFlag: {
      fontSize: 16,
    },
    toText: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    toStrong: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    pendingNote: {
      marginTop: spacing.s + 4,
      paddingHorizontal: spacing.l,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    card: {
      marginTop: spacing.l,
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowFirst: {
      borderTopWidth: 0,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    rowValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    methodValue: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    moreButton: {
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    moreText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    actions: {
      marginTop: spacing.l,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.l,
    },
    action: {
      width: 76,
      alignItems: 'center',
    },
    actionCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    actionLabel: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    doneButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    doneText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
