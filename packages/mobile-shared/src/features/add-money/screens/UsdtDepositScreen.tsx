import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { AppIcon } from '../../../ui/AppIcon';
import { PageHeader, ServiceNote, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { addMoneyApi, type UsdtDeposit, type UsdtDepositInfo } from '../api';
import { userImages } from '../../../assets/userImages';

type ThemeColors = typeof import('../../../ui/theme').lightColors;


/** Mentioned for two months after the change, long enough for saved addresses to be updated. */
const recentlyChanged = (changedAt?: string | null) =>
  !!changedAt && Date.now() - new Date(changedAt).getTime() < 60 * 24 * 60 * 60 * 1000;

/** The address in groups of four, so it can be read out and checked against another screen. */
const grouped = (address: string) => address.match(/.{1,4}/g)?.join(' ') ?? address;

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
  const { width } = useWindowDimensions();
  const qrSize = Math.min(232, Math.round(width - spacing.m * 2 - 96));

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
            <View style={styles.network}>
              <Image source={userImages.tetherMark} style={styles.networkMark} />
              <Text style={styles.networkAsset}>USDT</Text>
              <View style={styles.networkPill}>
                <Text style={styles.networkPillText}>TRON · TRC20</Text>
              </View>
            </View>

            {recentlyChanged(info.previous_address?.changed_at) && info.previous_address ? (
              <ServiceNote icon="refresh">
                Your USDT address has changed. Use this one from now on. Anything sent to your old address (ending{' '}
                {info.previous_address.address.slice(-4)}) still reaches your wallet.
              </ServiceNote>
            ) : null}

            <View style={styles.card}>
              <View style={styles.paper}>
                <QRCode
                  value={info.address}
                  size={qrSize}
                  color="#0B1F1A"
                  backgroundColor="#FFFFFF"
                  ecl="H"
                  quietZone={4}
                  logo={userImages.tetherMark}
                  logoSize={Math.round(qrSize * 0.2)}
                  logoBackgroundColor="#FFFFFF"
                  logoMargin={3}
                  logoBorderRadius={999}
                />
              </View>

              <Text style={styles.label}>Your USDT address</Text>
              <Pressable onPress={() => void copy()} accessibilityRole="button" accessibilityLabel={`Copy address ${info.address}`}>
                <Text style={styles.address} selectable>
                  {grouped(info.address)}
                </Text>
              </Pressable>

              <View style={styles.actions}>
                <Pressable
                  onPress={() => void copy()}
                  style={({ pressed }) => [styles.primary, copied && styles.primaryDone, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <AppIcon name={copied ? 'check' : 'copy'} size={17} color={colors.white} weight="bold" />
                  <Text style={styles.primaryText}>{copied ? 'Copied' : 'Copy address'}</Text>
                </Pressable>
                <Pressable
                  onPress={() => void Share.share({ message: info.address })}
                  style={({ pressed }) => [styles.square, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Share address"
                >
                  <AppIcon name="share" size={18} color={colors.text} />
                </Pressable>
              </View>
            </View>

            <View style={styles.warning}>
              <AppIcon name="alertCircle" size={18} color={colors.warning} weight="fill" />
              <Text style={styles.warningText}>
                Send only <Text style={styles.bold}>USDT</Text> on <Text style={styles.bold}>TRON (TRC20)</Text>. Any other
                coin or network is lost for good.
              </Text>
            </View>

            <View style={styles.facts}>
              <Fact styles={styles} label="Minimum" value={`${info.min_deposit} USDT`} />
              <Fact
                styles={styles}
                label="Network fee"
                value={
                  info.fee_percent || info.fee_fixed
                    ? `${info.fee_fixed ? `${info.fee_fixed} USDT + ` : ''}${info.fee_percent}%`
                    : 'Free'
                }
              />
              <Fact styles={styles} label="Arrives" value="Minutes after TRON confirms" />
              <Fact styles={styles} label="This address" value="Yours for good" last />
            </View>

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Deposits</Text>
              <Pressable onPress={() => check.mutate()} disabled={check.isPending} hitSlop={8} accessibilityRole="button">
                {check.isPending ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={styles.checkLink}>Check now</Text>
                )}
              </Pressable>
            </View>
            {check.error ? <Text style={styles.errorText}>{(check.error as any)?.message}</Text> : null}
            {deposits.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIcon}>
                  <AppIcon name="clock" size={20} color={colors.primary} />
                </View>
                <View style={styles.emptyText}>
                  <Text style={styles.emptyTitle}>Waiting for your first deposit</Text>
                  <Text style={styles.emptyBody}>It shows up here by itself a few minutes after TRON confirms it.</Text>
                </View>
              </View>
            ) : (
              <View style={styles.depositList}>
                {deposits.map((deposit, index) => (
                  <View key={deposit.id} style={index > 0 ? styles.depositDivider : undefined}>
                    <DepositRow deposit={deposit} styles={styles} colors={colors} />
                  </View>
                ))}
              </View>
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
    body: { paddingHorizontal: spacing.m, paddingTop: spacing.s, paddingBottom: spacing.xl * 2, gap: spacing.m },
    loading: { alignItems: 'center', gap: spacing.s, paddingVertical: spacing.xl },
    muted: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
    bold: { fontFamily: fonts.bold },
    network: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    networkMark: { width: 26, height: 26, borderRadius: 13 },
    networkAsset: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
    networkPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: isDark ? 'rgba(38,161,123,0.18)' : 'rgba(38,161,123,0.12)',
    },
    networkPillText: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.3, color: isDark ? '#5FD3AE' : '#147A5C' },
    card: {
      alignItems: 'center',
      paddingTop: spacing.l,
      paddingBottom: spacing.m,
      paddingHorizontal: spacing.m,
      borderRadius: 28,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    paper: {
      padding: 12,
      borderRadius: 22,
      backgroundColor: '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: '#E7EEEC',
    },
    label: {
      marginTop: spacing.m,
      fontFamily: fonts.regular,
      fontSize: 12,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.muted,
    },
    address: {
      marginTop: 6,
      paddingHorizontal: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 16,
      lineHeight: 24,
      letterSpacing: 0.4,
      color: colors.text,
      textAlign: 'center',
    },
    actions: { marginTop: spacing.m, flexDirection: 'row', gap: spacing.s, alignSelf: 'stretch' },
    primary: {
      flex: 1,
      height: 50,
      borderRadius: radius.max,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
    },
    primaryDone: { backgroundColor: colors.success },
    primaryText: { fontFamily: fonts.bold, fontSize: 15, color: colors.white },
    square: {
      width: 50,
      height: 50,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    secondary: {
      minWidth: 48,
      height: 44,
      paddingHorizontal: 16,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    secondaryText: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    warning: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      paddingHorizontal: spacing.m,
      paddingVertical: 12,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251,191,36,0.10)' : '#FFF6E5',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(251,191,36,0.22)' : '#F8E2B4',
    },
    warningText: { flex: 1, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.text },
    facts: { borderRadius: radius.l, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderLight },
    fact: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.m,
      paddingHorizontal: spacing.m,
      paddingVertical: 13,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    factLast: { borderBottomWidth: 0 },
    factLabel: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
    factValue: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.text, textAlign: 'right' },
    sectionHead: { marginTop: spacing.s, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
    checkLink: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
    errorText: { fontFamily: fonts.regular, fontSize: 13, color: colors.danger },
    emptyCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: spacing.m,
      borderRadius: radius.l,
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
    emptyText: { flex: 1 },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.text },
    emptyBody: { marginTop: 2, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted },
    depositList: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    depositDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    depositRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
    depositDot: { width: 8, height: 8, borderRadius: 4 },
    depositText: { flex: 1 },
    depositAmount: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.text },
    depositMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
    depositStatus: { fontFamily: fonts.bold, fontSize: 13 },
    pressed: { opacity: 0.85 },
  });
