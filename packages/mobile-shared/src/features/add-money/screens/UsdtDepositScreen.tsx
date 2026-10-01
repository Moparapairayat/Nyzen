import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { AppIcon } from '../../../ui/AppIcon';
import { PageHeader, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { addMoneyApi, type UsdtDeposit, type UsdtDepositInfo } from '../api';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const TETHER = '#26A17B';

/**
 * Receiving USDT: the customer's own TRON (TRC20) address, the one rule that matters (only USDT,
 * only on TRON), and what has arrived in their USDT balance so far.
 */
export function UsdtDepositScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [copied, setCopied] = useState(false);

  const focused = useIsFocused();
  // While the screen is open it keeps looking, so a deposit shows up without a tap.
  const query = useQuery({
    queryKey: ['usdt-deposit'],
    queryFn: () => addMoneyApi.getUsdtDeposit(),
    staleTime: 15_000,
    refetchInterval: focused ? 20_000 : false,
  });
  const info: UsdtDepositInfo | undefined = query.data;

  // A deposit just credited: the balances elsewhere in the app catch up, and the phone says so.
  const creditedCount = (info?.deposits ?? []).filter((deposit) => deposit.status === 'credited').length;
  const lastCredited = useRef<number | null>(null);
  useEffect(() => {
    if (lastCredited.current !== null && creditedCount > lastCredited.current) {
      haptics.success();
      void queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    }
    if (info) lastCredited.current = creditedCount;
  }, [creditedCount, info, queryClient]);

  const check = useMutation({
    mutationFn: () => addMoneyApi.checkUsdtDeposit(),
    onSuccess: (result) => {
      queryClient.setQueryData(['usdt-deposit'], result);
      void queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const copy = async () => {
    if (!info?.address) return;
    await Clipboard.setStringAsync(info.address);
    haptics.success();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const deposits: UsdtDeposit[] = info?.deposits ?? [];
  const errorMessage = (query.error as any)?.message as string | undefined;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <PageHeader title="Receive USDT" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={check.isPending}
            onRefresh={() => check.mutate()}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
            tintColor={colors.primary}
          />
        }
      >
        {query.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>Getting your address…</Text>
          </View>
        ) : !info?.address ? (
          <View style={styles.loading}>
            <AppIcon name="alertCircle" size={24} color={colors.danger} />
            <Text style={styles.muted}>{errorMessage || 'Your USDT address isn’t available right now.'}</Text>
            <Pressable style={styles.secondary} onPress={() => void query.refetch()} accessibilityRole="button">
              <Text style={styles.secondaryText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.warning}>
              <AppIcon name="alertCircle" size={18} color={colors.warning} />
              <Text style={styles.warningText}>
                Send only <Text style={styles.bold}>USDT</Text> on the <Text style={styles.bold}>TRON (TRC20)</Text> network.
                Other coins or networks can’t be recovered.
              </Text>
            </View>

            <View style={styles.card}>
              <View style={styles.qr}>
                <QRCode value={info.address} size={188} backgroundColor="#FFFFFF" color="#0E1B1F" ecl="M" />
                <View style={styles.qrBadge}>
                  <Text style={styles.qrBadgeText}>₮</Text>
                </View>
              </View>
              <Text style={styles.label}>Your USDT address · TRC20</Text>
              <Text style={styles.address} selectable>
                {info.address}
              </Text>
              <View style={styles.actions}>
                <Pressable onPress={() => void copy()} style={({ pressed }) => [styles.primary, pressed && styles.pressed]} accessibilityRole="button">
                  <AppIcon name={copied ? 'check' : 'copy'} size={17} color={colors.white} weight="bold" />
                  <Text style={styles.primaryText}>{copied ? 'Copied' : 'Copy address'}</Text>
                </Pressable>
                <Pressable
                  onPress={() => void Share.share({ message: info.address })}
                  style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Share address"
                >
                  <AppIcon name="share" size={17} color={colors.text} />
                </Pressable>
              </View>
            </View>

            <View style={styles.facts}>
              <Fact styles={styles} label="Lands in" value={`Your USDT balance${info.fee_percent ? `, less ${info.fee_percent}%` : ''}`} />
              <Fact styles={styles} label="Minimum" value={`${info.min_deposit} USDT`} />
              <Fact styles={styles} label="Arrives" value="A few minutes after TRON confirms it" />
              <Fact styles={styles} label="This address" value="Yours for good. Use it every time." last />
            </View>

            <Pressable
              onPress={() => check.mutate()}
              disabled={check.isPending}
              style={({ pressed }) => [styles.checkButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              {check.isPending ? <ActivityIndicator color={colors.primary} /> : <AppIcon name="refresh" size={17} color={colors.primary} />}
              <Text style={styles.checkText}>{check.isPending ? 'Checking…' : 'I’ve sent it, check now'}</Text>
            </Pressable>
            {check.error ? <Text style={styles.errorText}>{(check.error as any)?.message}</Text> : null}

            <Text style={styles.sectionTitle}>Deposits</Text>
            {deposits.length === 0 ? (
              <Text style={styles.muted}>Nothing has arrived yet. Deposits show up here by themselves, a few minutes after TRON confirms them.</Text>
            ) : (
              deposits.map((deposit) => (
                <View key={deposit.id}>
                  <DepositRow deposit={deposit} styles={styles} colors={colors} />
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Fact({ label, value, last, styles }: { label: string; value: string; last?: boolean; styles: ReturnType<typeof createStyles> }) {
  return (
    <View style={[styles.fact, last && styles.factLast]}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

function DepositRow({ deposit, styles, colors }: { deposit: UsdtDeposit; styles: ReturnType<typeof createStyles>; colors: ThemeColors }) {
  const credited = deposit.status === 'credited';
  const rejected = deposit.status === 'rejected';
  const when = deposit.created_at ? new Date(deposit.created_at).toLocaleString() : '';
  return (
    <View style={styles.depositRow}>
      <View style={[styles.depositDot, { backgroundColor: credited ? colors.success : rejected ? colors.danger : colors.warning }]} />
      <View style={styles.depositText}>
        <Text style={styles.depositAmount}>{deposit.amount.toFixed(2)} USDT</Text>
        <Text style={styles.depositMeta} numberOfLines={1}>
          {when}
          {deposit.tx_hash ? ` · ${deposit.tx_hash.slice(0, 10)}…` : ''}
        </Text>
      </View>
      <Text style={[styles.depositStatus, { color: credited ? colors.success : rejected ? colors.danger : colors.warning }]}>
        {credited ? `+${deposit.credited_amount.toFixed(2)} USDT` : rejected ? 'Not added' : 'Being checked'}
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    body: { padding: spacing.m, paddingBottom: spacing.xl * 2, gap: spacing.m },
    loading: { alignItems: 'center', gap: spacing.s, paddingVertical: spacing.xl },
    muted: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
    bold: { fontFamily: fonts.bold },
    warning: {
      flexDirection: 'row',
      gap: 10,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FFF7E6',
    },
    warningText: { flex: 1, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.text },
    card: {
      alignItems: 'center',
      padding: spacing.l,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    qr: { padding: 14, borderRadius: radius.l, backgroundColor: '#FFFFFF' },
    qrBadge: {
      position: 'absolute',
      top: '50%',
      left: '50%',
      width: 40,
      height: 40,
      marginLeft: -20,
      marginTop: -20,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: TETHER,
      borderWidth: 3,
      borderColor: '#FFFFFF',
    },
    qrBadgeText: { fontFamily: fonts.bold, fontSize: 19, color: '#FFFFFF' },
    label: { marginTop: spacing.m, fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, letterSpacing: 0.3 },
    address: { marginTop: 6, fontFamily: fonts.bold, fontSize: 15, lineHeight: 22, color: colors.text, textAlign: 'center' },
    actions: { marginTop: spacing.m, flexDirection: 'row', gap: spacing.s, alignSelf: 'stretch' },
    primary: {
      flex: 1,
      height: 48,
      borderRadius: radius.max,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
    },
    primaryText: { fontFamily: fonts.bold, fontSize: 15, color: colors.white },
    secondary: {
      minWidth: 48,
      height: 48,
      paddingHorizontal: 14,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    secondaryText: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    facts: { borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderLight },
    fact: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.m,
      paddingHorizontal: spacing.m,
      paddingVertical: 13,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    factLast: { borderBottomWidth: 0 },
    factLabel: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.muted },
    factValue: { flex: 1, fontFamily: fonts.bold, fontSize: 13.5, color: colors.text, textAlign: 'right' },
    checkButton: {
      height: 48,
      borderRadius: radius.max,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primarySoft,
    },
    checkText: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.primary },
    errorText: { fontFamily: fonts.regular, fontSize: 13, color: colors.danger, textAlign: 'center' },
    sectionTitle: { marginTop: spacing.s, fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    depositRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    depositDot: { width: 8, height: 8, borderRadius: 4 },
    depositText: { flex: 1 },
    depositAmount: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.text },
    depositMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
    depositStatus: { fontFamily: fonts.bold, fontSize: 13 },
    pressed: { opacity: 0.85 },
  });
