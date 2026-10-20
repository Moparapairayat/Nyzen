import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { AppIcon } from '../../../ui/AppIcon';
import { PageHeader, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { addMoneyApi, type StableCoin, type UsdtDeposit, type UsdtDepositInfo, type UsdtNetwork } from '../api';
import { usdtAcknowledgement } from '../usdtAcknowledgement';
import { CoinMark, NetworkMark } from '../components/usdtMarks';
import { CurrencyMark } from '../components/addMoneyMethods';
import {
  CoinSheetContent,
  DepositSheet,
  NetworkSheetContent,
  groupedAddress,
} from '../components/UsdtDepositSheets';
import { UsdtQrCard } from '../components/UsdtQrCard';

type ThemeColors = typeof import('../../../ui/theme').lightColors;
// The same alias the other screens use: this React Native's types don't see Animated.View as a component.
const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
type Sheet = 'network' | 'coin' | 'qr' | null;

/** Shown before the server has said which networks it offers. */
const TRON: UsdtNetwork = { code: 'TRC20', chain: 'tron', name: 'TRON', label: 'TRON (TRC20)', standard: 'TRC20', family: 'tron', coins: ['USDT'] };
const BSC: UsdtNetwork = { code: 'BEP20', chain: 'bsc', name: 'BNB Smart Chain', label: 'BNB Smart Chain (BEP20)', standard: 'BEP20', family: 'bsc', coins: ['USDT', 'USDC'] };
const COINS: Array<{ code: StableCoin; name: string; networks?: number }> = [
  { code: 'USDT', name: 'Tether' },
  { code: 'USDC', name: 'USD Coin' },
];

/** The rule a network's address carries is confirmed per coin: USDT keeps the key it always had. */
const ackKey = (coin: StableCoin, network: string) => (coin === 'USDT' ? network : `${coin}_${network}`);

/**
 * Receiving stablecoins, in two steps: the network the customer will send on, then the coin
 * (USDT or USDC). Their own address for that coin on that network follows, with the one rule
 * that matters (only that coin, only on that network), which they confirm once before the address
 * can be copied, shared or scanned. Below: what has arrived, on any network.
 */
export function UsdtDepositScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  // Opened from the USD balance: what arrives goes to USD unless the customer says otherwise.
  const askedCredit = route.params?.creditCurrency === 'USD' ? 'USD' : route.params?.creditCurrency === 'USDT' ? 'USDT' : null;
  const askedCoin: StableCoin = route.params?.coin === 'USDC' ? 'USDC' : 'USDT';
  const appliedAsk = useRef(false);
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const insets = useSafeAreaInsets();

  const [coin, setCoin] = useState<StableCoin>(askedCoin);
  const [network, setNetwork] = useState<string>(askedCoin === 'USDC' ? BSC.code : TRON.code);
  const [networks, setNetworks] = useState<UsdtNetwork[]>([askedCoin === 'USDC' ? BSC : TRON]);
  const [coins, setCoins] = useState(COINS);
  const [addresses, setAddresses] = useState<Record<string, string>>({});
  const [sheet, setSheet] = useState<Sheet>(null);
  const [copied, setCopied] = useState(false);
  const [understood, setUnderstood] = useState(false);

  const focused = useIsFocused();
  // While the screen is open it keeps looking, so a deposit shows up without a tap.
  const query = useQuery({
    queryKey: ['usdt-deposit', coin, network],
    queryFn: () => addMoneyApi.getUsdtDeposit(network, coin),
    staleTime: 15_000,
    refetchInterval: focused ? 20_000 : false,
  });
  // Only ever the address of the coin and network picked: never one left over from another.
  const info: UsdtDepositInfo | undefined =
    query.data && query.data.network === network && (query.data.coin ?? 'USDT') === coin ? query.data : undefined;
  const current = networks.find((item) => item.code === network) ?? (coin === 'USDC' ? BSC : TRON);
  const coinName = coins.find((item) => item.code === coin)?.name ?? coin;

  // The networks on offer and the addresses already made, kept while another network loads.
  useEffect(() => {
    if (!info) return;
    if (info.networks && info.networks.length > 0) setNetworks(info.networks);
    if (info.coins && info.coins.length > 0) setCoins(info.coins);
    setAddresses((known) => ({ ...known, ...(info.addresses ?? {}), [info.network]: info.address }));
  }, [info]);

  // The rule is confirmed once per coin and network, and remembered on this phone.
  useEffect(() => {
    let alive = true;
    setUnderstood(false);
    void usdtAcknowledgement.isGiven(ackKey(coin, network)).then((given) => {
      if (alive) setUnderstood(given);
    });
    return () => {
      alive = false;
    };
  }, [coin, network]);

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
    mutationFn: () => addMoneyApi.checkUsdtDeposit(network, coin),
    onSuccess: (result) => {
      queryClient.setQueryData(['usdt-deposit', result.coin ?? 'USDT', result.network], result);
      void queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const setCredit = useMutation({
    mutationFn: (currency: 'USDT' | 'USD') => addMoneyApi.setUsdtCreditCurrency(currency, network),
    onSuccess: (result) => {
      queryClient.setQueryData(['usdt-deposit', result.coin ?? 'USDT', result.network], result);
      void queryClient.invalidateQueries({ queryKey: ['usdt-deposit'] });
    },
  });
  // USDC has no balance of its own: it always goes to USD.
  const creditOptions: Array<'USDT' | 'USD'> = info?.credit_options ?? (coin === 'USDC' ? ['USD'] : ['USDT', 'USD']);
  // What the customer asked for shows from the first moment, not after the server agrees.
  const usdtCredit: 'USDT' | 'USD' = setCredit.isPending && setCredit.variables
    ? setCredit.variables
    : !appliedAsk.current && askedCredit
      ? askedCredit
      : info?.credit_currency ?? 'USDT';
  const creditCurrency: 'USDT' | 'USD' = coin === 'USDC' ? 'USD' : usdtCredit;

  // The balance the customer came from is where the money goes, once, when the screen opens.
  useEffect(() => {
    if (appliedAsk.current || !info || !askedCredit || coin !== 'USDT') return;
    appliedAsk.current = true;
    if (info.credit_currency !== askedCredit) setCredit.mutate(askedCredit);
  }, [askedCredit, coin, info, setCredit]);

  const pickCredit = (currency: 'USDT' | 'USD') => {
    if (coin !== 'USDT' || currency === creditCurrency || setCredit.isPending) return;
    haptics.select();
    setCredit.mutate(currency);
  };

  const pickNetwork = (code: string) => {
    setSheet(null);
    if (code === network) return;
    haptics.select();
    setCopied(false);
    setNetwork(code);
  };

  // Another coin: the network stays if the coin runs on it, or else the first one that takes it.
  const pickCoin = (next: StableCoin) => {
    setSheet(null);
    if (next === coin) return;
    haptics.select();
    setCopied(false);
    const here = networks.find((item) => item.code === network);
    if (!here?.coins || !here.coins.includes(next)) {
      const fallback = networks.find((item) => item.coins?.includes(next)) ?? (next === 'USDC' ? BSC : TRON);
      setNetwork(fallback.code);
      setNetworks((known) => (known.some((item) => item.code === fallback.code) ? known : [fallback, ...known]));
    }
    setAddresses({});
    setCoin(next);
  };

  const toggleUnderstood = () => {
    haptics.select();
    const next = !understood;
    setUnderstood(next);
    if (next) void usdtAcknowledgement.give(ackKey(coin, network));
  };

  // The copy button gives a small press-and-release bounce when the address is copied.
  const bounce = useRef(new Animated.Value(1)).current;
  const copy = async () => {
    if (!info?.address || !understood) return;
    await Clipboard.setStringAsync(info.address);
    haptics.success();
    setCopied(true);
    Animated.sequence([
      Animated.timing(bounce, { toValue: 0.96, duration: 90, useNativeDriver: true }),
      Animated.spring(bounce, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
    ]).start();
    setTimeout(() => setCopied(false), 2200);
  };

  const share = () => {
    if (!info?.address || !understood) return;
    void Share.share({ message: `My ${coin} address on ${current.label}:\n${info.address}\n\nSend only ${coin} on ${current.label}.` });
  };

  const deposits: UsdtDeposit[] = info?.deposits ?? [];
  const errorMessage = (query.error as any)?.message as string | undefined;
  const loading = query.isLoading || (query.isFetching && !info);
  const networkName = (code?: string) => networks.find((item) => item.code === code)?.name ?? code ?? TRON.name;
  const ready = Boolean(info?.address);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <PageHeader
        title="Deposit"
        onBack={() => navigation.goBack()}
        right={
          info?.can_send ? (
            <Pressable
              onPress={() => navigation.navigate('UsdtSendScreen')}
              style={({ pressed }) => [styles.sendPill, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Send USDT to an address"
              hitSlop={6}
            >
              <AppIcon name="send" size={14} color={colors.primary} weight="bold" />
              <Text style={styles.sendPillText}>Send</Text>
            </Pressable>
          ) : undefined
        }
      />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: 104 + insets.bottom }]}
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
        <Text style={styles.lead}>Pick the network you'll send on, then the coin.</Text>

        <View style={styles.steps}>
          <Pressable
            onPress={() => setSheet('network')}
            style={({ pressed }) => [styles.stepRow, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`Network: ${current.label}. Change`}
          >
            <Text style={styles.stepLabel}>STEP 1</Text>
            <View style={styles.stepMain}>
              <NetworkMark code={current.code} size={34} />
              <View style={styles.flex}>
                <Text style={styles.stepTitle}>{current.name}</Text>
                <Text style={styles.stepHint}>{current.standard} address</Text>
              </View>
              <AppIcon name="chevronDown" size={18} color={colors.muted} />
            </View>
          </Pressable>
          <View style={styles.stepDivider} />
          <Pressable
            onPress={() => setSheet('coin')}
            style={({ pressed }) => [styles.stepRow, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`Coin: ${coin}. Change`}
          >
            <Text style={styles.stepLabel}>STEP 2</Text>
            <View style={styles.stepMain}>
              <CoinMark coin={coin} size={34} />
              <View style={styles.flex}>
                <Text style={styles.stepTitle}>{coin}</Text>
                <Text style={styles.stepHint}>{coinName}</Text>
              </View>
              <AppIcon name="chevronDown" size={18} color={colors.muted} />
            </View>
          </Pressable>
          <View style={styles.stepDivider} />
          <View style={styles.stepRow}>
            <Text style={styles.stepLabel}>ADDS TO</Text>
            <View style={styles.creditRow} accessibilityRole="radiogroup">
              {creditOptions.map((code) => {
                const active = creditCurrency === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => pickCredit(code)}
                    disabled={!ready || creditOptions.length < 2}
                    style={({ pressed }) => [styles.creditOption, active && styles.creditOptionActive, pressed && styles.pressed]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${code} balance`}
                  >
                    <CurrencyMark code={code} size={20} />
                    <View style={styles.flex}>
                      <Text style={[styles.creditTitle, active && styles.creditTitleActive]} numberOfLines={1}>
                        {code} balance
                      </Text>
                      <Text style={styles.creditHint} numberOfLines={1}>
                        {code === 'USDT' ? 'Kept as USDT' : `1 ${coin} = 1 USD`}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <View style={styles.addressCard}>
          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.muted}>Getting your {current.name} address…</Text>
            </View>
          ) : !ready ? (
            <View style={styles.loading}>
              <AppIcon name="alertCircle" size={24} color={colors.danger} />
              <Text style={styles.muted}>{errorMessage || `Your ${coin} address isn’t available right now.`}</Text>
              <Pressable style={styles.secondary} onPress={() => void query.refetch()} accessibilityRole="button">
                <Text style={styles.secondaryText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.addressHead}>
                <NetworkMark code={current.code} size={26} />
                <Text style={styles.addressLabel}>Your {current.name} address</Text>
              </View>
              <Text style={styles.address} selectable={understood}>
                {groupedAddress(info!.address)}
              </Text>
              <View style={styles.note}>
                <AppIcon name="info" size={17} color={colors.info} />
                <Text style={styles.noteText}>
                  Send only <Text style={styles.bold}>{coin}</Text> on the <Text style={styles.bold}>{current.label}</Text>{' '}
                  network to this address.
                </Text>
              </View>
            </>
          )}
        </View>

        {ready ? (
          <>
            <Pressable
              onPress={toggleUnderstood}
              style={styles.ack}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: understood }}
            >
              <View style={[styles.box, understood && styles.boxOn]}>
                {understood ? <AppIcon name="check" size={13} color={colors.white} weight="bold" /> : null}
              </View>
              <Text style={styles.ackText}>
                I understand that I can only send <Text style={styles.bold}>{coin}</Text> on the{' '}
                <Text style={styles.bold}>{current.label}</Text> network. If I send other coins to this address, or send{' '}
                {coin} on another network, the money is lost for good.
              </Text>
            </Pressable>

            <View style={styles.roundActions}>
              <RoundAction
                icon="qr"
                label="QR code"
                disabled={!understood}
                onPress={() => setSheet('qr')}
                styles={styles}
                colors={colors}
              />
              <RoundAction icon="share" label="Share" disabled={!understood} onPress={share} styles={styles} colors={colors} />
            </View>

            <View style={styles.facts}>
              <Fact styles={styles} label="Minimum" value={`${info!.min_deposit} ${coin}`} />
              <Fact
                styles={styles}
                label="Deposit fee"
                value={
                  info!.fee_percent || info!.fee_fixed
                    ? `${info!.fee_fixed ? `${info!.fee_fixed} ${coin} + ` : ''}${info!.fee_percent}%`
                    : 'Free'
                }
              />
              <Fact styles={styles} label="Arrives" value={`Minutes after ${current.name} confirms`} />
              <Fact styles={styles} label="Added to" value={creditCurrency === 'USD' ? 'USD balance, 1:1' : 'USDT balance'} />
              <Fact styles={styles} label="This address" value="Yours for good" last />
            </View>

            {/* ZiiroPay tells us the moment money arrives, and the screen keeps looking while open: nothing to tap. */}
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Deposits</Text>
              <View style={styles.live} accessibilityLabel="Deposits update automatically">
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>Updates automatically</Text>
              </View>
            </View>
            {check.error ? <Text style={styles.errorText}>{(check.error as any)?.message}</Text> : null}
            {deposits.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIcon}>
                  <AppIcon name="clock" size={20} color={colors.primary} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.emptyTitle}>Waiting for your first deposit</Text>
                  <Text style={styles.emptyBody}>It shows up here by itself a few minutes after the network confirms it.</Text>
                </View>
              </View>
            ) : (
              <View style={styles.depositList}>
                {deposits.map((deposit, index) => (
                  <View key={deposit.id} style={index > 0 ? styles.depositDivider : undefined}>
                    <DepositRow deposit={deposit} networkName={networkName(deposit.network)} styles={styles} colors={colors} />
                  </View>
                ))}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>

      {ready ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.s }]} pointerEvents="box-none">
          {/* What scrolls under the button fades out instead of meeting a hard line. */}
          <LinearGradient
            colors={[`${colors.background}00`, colors.background]}
            style={styles.footerFade}
            pointerEvents="none"
          />
          <AnimatedView style={{ transform: [{ scale: bounce }] }}>
            <Pressable
              onPress={() => void copy()}
              disabled={!understood}
              style={({ pressed }) => [
                styles.copy,
                !understood && styles.copyLocked,
                copied && styles.copyDone,
                pressed && understood && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={understood ? `Copy your ${current.name} address` : 'Tick the box above to copy'}
              accessibilityState={{ disabled: !understood }}
            >
              {!understood ? (
                <>
                  <View style={styles.copyIconLocked}>
                    <AppIcon name="lock" size={16} color={colors.muted} />
                  </View>
                  <Text style={styles.copyLockedText}>Tick the box above to copy</Text>
                </>
              ) : copied ? (
                <>
                  <View style={styles.copyIcon}>
                    <AppIcon name="check" size={17} color={colors.white} weight="bold" />
                  </View>
                  <View style={styles.copyLabels}>
                    <Text style={styles.copyTitle}>Copied</Text>
                    <Text style={styles.copySub}>Check the first and last 4 characters after pasting</Text>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.copyIcon}>
                    <AppIcon name="copy" size={17} color={colors.white} weight="bold" />
                  </View>
                  <View style={styles.copyLabels}>
                    <Text style={styles.copyTitle}>Copy address</Text>
                    <View style={styles.copySubRow}>
                      <NetworkMark code={current.code} size={13} />
                      <Text style={styles.copySub} numberOfLines={1}>
                        {current.name} · …{info!.address.slice(-4)}
                      </Text>
                    </View>
                  </View>
                </>
              )}
            </Pressable>
          </AnimatedView>
        </View>
      ) : null}

      <DepositSheet visible={sheet !== null} onClose={() => setSheet(null)}>
        {sheet === 'network' ? (
          <NetworkSheetContent networks={networks} addresses={addresses} selected={network} onPick={pickNetwork} />
        ) : sheet === 'coin' ? (
          <CoinSheetContent
            coins={coins}
            selected={coin}
            networkCounts={Object.fromEntries(coins.map((item) => [item.code, item.networks ?? 0]))}
            onPick={pickCoin}
          />
        ) : sheet === 'qr' && info?.address ? (
          <UsdtQrCard network={current} address={info.address} coin={coin} />
        ) : null}
      </DepositSheet>
    </SafeAreaView>
  );
}

function RoundAction({
  icon,
  label,
  disabled,
  onPress,
  styles,
  colors,
}: {
  icon: 'qr' | 'share';
  label: string;
  disabled: boolean;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.round, disabled && styles.roundOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      <View style={styles.roundIcon}>
        <AppIcon name={icon} size={20} color={colors.white} />
      </View>
      <Text style={styles.roundLabel}>{label}</Text>
    </Pressable>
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

function DepositRow({
  deposit,
  networkName,
  styles,
  colors,
}: {
  deposit: UsdtDeposit;
  networkName: string;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  const credited = deposit.status === 'credited';
  const rejected = deposit.status === 'rejected';
  const when = deposit.created_at ? new Date(deposit.created_at).toLocaleString() : '';
  const coin = deposit.coin ?? 'USDT';
  const explorer = deposit.explorer_url;
  return (
    <Pressable
      style={({ pressed }) => [styles.depositRow, pressed && explorer ? styles.pressed : null]}
      disabled={!explorer}
      onPress={() => (explorer ? void Linking.openURL(explorer) : undefined)}
      accessibilityRole={explorer ? 'link' : undefined}
      accessibilityLabel={`${deposit.amount.toFixed(2)} ${coin} on ${networkName}`}
    >
      <View style={[styles.depositDot, { backgroundColor: credited ? colors.success : rejected ? colors.danger : colors.warning }]} />
      <View style={styles.flex}>
        <Text style={styles.depositAmount}>
          {deposit.amount.toFixed(2)} {coin}
        </Text>
        <Text style={styles.depositMeta} numberOfLines={1}>
          {networkName} · {when}
          {deposit.tx_hash ? ` · ${deposit.tx_hash.slice(0, 10)}…` : ''}
        </Text>
      </View>
      <Text style={[styles.depositStatus, { color: credited ? colors.success : rejected ? colors.danger : colors.warning }]}>
        {credited
          ? deposit.credited_currency === 'USD'
            ? `+$${deposit.credited_amount.toFixed(2)}`
            : `+${deposit.credited_amount.toFixed(2)} USDT`
          : rejected
            ? 'Not added'
            : 'Being checked'}
      </Text>
      {explorer ? <AppIcon name="external" size={13} color={colors.muted} /> : null}
    </Pressable>
  );
}

const TETHER = '#26A17B';

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    body: { paddingHorizontal: spacing.m, paddingTop: spacing.xs, gap: 12 },
    flex: { flex: 1 },
    lead: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.muted },
    bold: { fontFamily: fonts.bold },
    muted: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
    steps: {
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: spacing.m,
    },
    stepRow: { paddingVertical: 11 },
    stepLabel: { fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 0.8, color: colors.muted },
    stepMain: { marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 12 },
    stepTitle: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.text },
    stepHint: { marginTop: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
    stepDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    creditRow: { marginTop: 8, flexDirection: 'row', gap: 8 },
    creditOption: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 9,
      borderRadius: radius.m,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    creditOptionActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    creditTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    creditTitleActive: { color: colors.primary },
    creditHint: { marginTop: 1, fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
    addressCard: {
      padding: 14,
      gap: 10,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    loading: { alignItems: 'center', gap: spacing.s, paddingVertical: spacing.l },
    addressHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    addressLabel: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
    address: {
      fontFamily: fonts.bold,
      fontSize: 15,
      lineHeight: 22,
      letterSpacing: 0.4,
      color: colors.text,
    },
    note: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(96,165,250,0.10)' : '#EEF5FF',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(96,165,250,0.28)' : '#BFD8FB',
    },
    noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.text },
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
    ack: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 2 },
    box: {
      width: 20,
      height: 20,
      marginTop: 1,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.muted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    boxOn: { backgroundColor: TETHER, borderColor: TETHER },
    ackText: { flex: 1, fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.text },
    roundActions: { flexDirection: 'row', justifyContent: 'center', gap: spacing.l },
    round: { alignItems: 'center', gap: 6 },
    roundOff: { opacity: 0.35 },
    roundIcon: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? '#2A3532' : '#14201D',
    },
    roundLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.text },
    facts: { borderRadius: radius.l, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderLight },
    fact: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.m,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    factLast: { borderBottomWidth: 0 },
    factLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
    factValue: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.text, textAlign: 'right' },
    sectionHead: { marginTop: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    errorText: { fontFamily: fonts.regular, fontSize: 13, color: colors.danger },
    emptyCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    emptyIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.text },
    emptyBody: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.muted },
    depositList: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    depositDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    depositRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
    depositDot: { width: 8, height: 8, borderRadius: 4 },
    depositAmount: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.text },
    depositMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
    depositStatus: { fontFamily: fonts.bold, fontSize: 12.5 },
    footer: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.xs,
      backgroundColor: colors.background,
    },
    footerFade: { position: 'absolute', left: 0, right: 0, top: -28, height: 28 },
    copy: {
      minHeight: 54,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: radius.l,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      backgroundColor: colors.primary,
    },
    copyLocked: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
    },
    copyDone: { backgroundColor: isDark ? '#0B7A6A' : colors.primaryDark },
    copyIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    copyIconLocked: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    copyLabels: { flexShrink: 1 },
    copyTitle: { fontFamily: fonts.bold, fontSize: 14.5, color: '#FFFFFF' },
    copySubRow: { marginTop: 2, flexDirection: 'row', alignItems: 'center', gap: 5 },
    copySub: { fontFamily: fonts.regular, fontSize: 11.5, color: 'rgba(255,255,255,0.82)' },
    copyLockedText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.muted },
    live: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
    liveText: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
    sendPill: {
      minHeight: 34,
      paddingHorizontal: 12,
      borderRadius: radius.max,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primarySoft,
    },
    sendPillText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
    pressed: { opacity: 0.85 },
  });
