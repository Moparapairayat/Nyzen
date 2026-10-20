import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { AppIcon } from '../../../ui/AppIcon';
import { PinSheet, ServicePage, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { addMoneyApi, usdtSendFee, type UsdtSend, type UsdtSendNetwork } from '../api';
import { CoinMark, NetworkMark } from '../components/usdtMarks';
import { DepositSheet, groupedAddress, shortAddress } from '../components/UsdtDepositSheets';

type ThemeColors = typeof import('../../../ui/theme').lightColors;
type Step = 'form' | 'review' | 'done';

/** The shape of a real address on each kind of network: anything else is refused before review. */
const ADDRESS_SHAPES: Record<string, RegExp> = {
  tron: /^T[1-9A-HJ-NP-Za-km-z]{33}$/,
  solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
};
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const looksRight = (network: UsdtSendNetwork | undefined, address: string) =>
  !!network && (ADDRESS_SHAPES[network.family ?? ''] ?? EVM_ADDRESS).test(address);

const amountText = (value: number) => value.toFixed(2);

/**
 * Sending USDT out to an address: the network, the address and the amount on one page, then a
 * review that says plainly it can't be undone, then the PIN. What the recipient gets is exactly
 * the amount; our fee comes on top, from the USDT balance. Recent sends sit below, each with its
 * status and, once on chain, a link to the network's explorer.
 */
export function UsdtSendScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const info = useQuery({ queryKey: ['usdt-send'], queryFn: () => addMoneyApi.getUsdtSend(), staleTime: 15_000 });
  const data = info.data;

  const [step, setStep] = useState<Step>('form');
  const [networkCode, setNetworkCode] = useState<string>('TRC20');
  const [address, setAddress] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [picking, setPicking] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [result, setResult] = useState<UsdtSend | null>(null);
  const idempotencyKey = useRef(`usdt-send-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const networks = data?.networks ?? [];
  const network = networks.find((item) => item.code === networkCode) ?? networks[0];
  useEffect(() => {
    if (networks.length > 0 && !networks.some((item) => item.code === networkCode)) setNetworkCode(networks[0].code);
  }, [networks, networkCode]);

  const cleanAddress = address.trim();
  const amount = Number(amountInput.replace(/[^0-9.]/g, '')) || 0;
  const fee = data ? usdtSendFee(data, network, amount) : 0;
  const total = Math.round((amount + fee) * 100) / 100;
  const balance = data?.balance ?? 0;
  const limits = data?.limits;

  const addressProblem =
    cleanAddress === '' ? null : looksRight(network, cleanAddress) ? null : `This isn’t a ${network?.label ?? ''} address.`;
  const amountProblem = !limits || amount === 0
    ? null
    : amount < limits.min
      ? `You can send ${limits.min} USDT or more.`
      : amount > limits.max
        ? `You can send up to ${limits.max} USDT at a time.`
        : amount > limits.left_today
          ? `You can send ${amountText(limits.left_today)} more USDT today.`
          : total > balance
            ? `With the ${amountText(fee)} USDT fee that’s ${amountText(total)}: more than your balance.`
            : null;
  const ready = !!data?.available && !!network && looksRight(network, cleanAddress) && amount > 0 && !amountProblem;

  // The most that can go: the balance less the fee on it, inside the limits.
  const sendMax = () => {
    if (!data || !network) return;
    haptics.select();
    const share = 1 + data.fee_percent / 100;
    const most = Math.floor(((balance - data.fee_fixed - (network.fee_extra ?? 0)) / share) * 100) / 100;
    const capped = Math.max(0, Math.min(most, limits?.max ?? most, limits?.left_today ?? most));
    setAmountInput(capped > 0 ? amountText(capped) : '');
  };

  const paste = async () => {
    const text = (await Clipboard.getStringAsync()).trim();
    if (text) {
      haptics.select();
      setAddress(text);
    }
  };

  const send = useMutation({
    mutationFn: (pin: string) =>
      addMoneyApi.sendUsdt({ network: network!.code, address: cleanAddress, amount, pin }, idempotencyKey.current),
    onSuccess: (response) => {
      setPinOpen(false);
      setResult(response.send);
      setStep('done');
      idempotencyKey.current = `usdt-send-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      void queryClient.invalidateQueries({ queryKey: ['usdt-send'] });
      void queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
  const sendError = (send.error as any)?.message as string | undefined;

  // A send just made is followed until it is on chain or settled.
  const status = useQuery({
    queryKey: ['usdt-send', result?.id],
    queryFn: () => addMoneyApi.getUsdtSendStatus(result!.id),
    enabled: step === 'done' && !!result && (result.status === 'sending' || result.status === 'checking'),
    refetchInterval: 15_000,
  });
  const shown = status.data?.send ?? result;

  const startOver = () => {
    setStep('form');
    setResult(null);
    setAddress('');
    setAmountInput('');
    send.reset();
  };

  const footer =
    step === 'form' ? (
      <Pressable
        onPress={() => {
          haptics.select();
          setStep('review');
        }}
        disabled={!ready}
        style={({ pressed }) => [styles.primary, !ready && styles.primaryOff, pressed && ready && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready }}
      >
        <Text style={[styles.primaryText, !ready && styles.primaryTextOff]}>Review</Text>
      </Pressable>
    ) : step === 'review' ? (
      <Pressable
        onPress={() => setPinOpen(true)}
        style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <AppIcon name="lock" size={16} color={colors.white} weight="bold" />
        <Text style={styles.primaryText}>Send {amountText(amount)} USDT</Text>
      </Pressable>
    ) : (
      <Pressable onPress={startOver} style={({ pressed }) => [styles.secondaryWide, pressed && styles.pressed]} accessibilityRole="button">
        <Text style={styles.secondaryWideText}>Send more</Text>
      </Pressable>
    );

  return (
    <ServicePage
      title={step === 'review' ? 'Review' : 'Send USDT'}
      onBack={() => (step === 'review' ? setStep('form') : navigation.goBack())}
      footer={data?.available ? footer : undefined}
    >
      {info.isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !data ? (
        <View style={styles.loading}>
          <AppIcon name="alertCircle" size={24} color={colors.danger} />
          <Text style={styles.muted}>{(info.error as any)?.message || 'Sending USDT isn’t available right now.'}</Text>
          <Pressable style={styles.secondary} onPress={() => void info.refetch()} accessibilityRole="button">
            <Text style={styles.secondaryText}>Try again</Text>
          </Pressable>
        </View>
      ) : !data.available ? (
        <View style={styles.loading}>
          <AppIcon name="clock" size={24} color={colors.muted} />
          <Text style={styles.muted}>Sending USDT is paused for now. Your balance is safe; try again later.</Text>
        </View>
      ) : step === 'done' && shown ? (
        <SendDone send={shown} styles={styles} colors={colors} />
      ) : step === 'review' && network ? (
        <>
          <View style={styles.ticket}>
            <View style={styles.ticketHead}>
              <CoinMark coin="USDT" size={40} />
              <Text style={styles.ticketAmount}>{amountText(amount)} USDT</Text>
              <Text style={styles.ticketSub}>arrives at the address</Text>
            </View>
            <View style={styles.ticketDivider} />
            <ReviewLine styles={styles} label="To" value={groupedAddress(cleanAddress)} mono />
            <ReviewLine styles={styles} label="Network" value={network.label} mark={<NetworkMark code={network.code} size={16} />} />
            <ReviewLine styles={styles} label="Fee" value={`${amountText(fee)} USDT`} />
            <ReviewLine styles={styles} label="From your balance" value={`${amountText(total)} USDT`} strong />
            <ReviewLine styles={styles} label="Arrives" value={`Usually minutes, once ${network.name} confirms`} last />
          </View>
          <View style={styles.warn}>
            <AppIcon name="warning" size={17} color="#B45309" weight="fill" />
            <Text style={styles.warnText}>
              <Text style={styles.bold}>A send can’t be undone.</Text> Check the first and last 4 characters with the
              address you were given, and that it takes USDT on {network.label}. Sent to the wrong address or network,
              the money is lost.
            </Text>
          </View>
          {amount > (data.review_above ?? Infinity) ? (
            <Text style={styles.footnote}>Sends over {data.review_above} USDT are checked by our team first, usually within the hour.</Text>
          ) : null}
        </>
      ) : (
        <>
          <View style={styles.balance}>
            <CoinMark coin="USDT" size={34} />
            <View style={styles.flex}>
              <Text style={styles.balanceLabel}>USDT balance</Text>
              <Text style={styles.balanceValue}>{amountText(balance)} USDT</Text>
            </View>
          </View>

          <Text style={styles.label}>Network</Text>
          <Pressable
            onPress={() => setPicking(true)}
            style={({ pressed }) => [styles.field, styles.fieldRow, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`Network: ${network?.label}. Change`}
          >
            {network ? <NetworkMark code={network.code} size={30} /> : null}
            <View style={styles.flex}>
              <Text style={styles.fieldMain}>{network?.name}</Text>
              <Text style={styles.fieldHint}>{network?.label}</Text>
            </View>
            <AppIcon name="chevronDown" size={18} color={colors.muted} />
          </Pressable>

          <Text style={styles.label}>Address</Text>
          <View style={[styles.field, styles.fieldRow, addressProblem ? styles.fieldBad : null]}>
            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder={network?.family === 'tron' ? 'T…' : network?.family === 'solana' ? 'Solana address' : '0x…'}
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              multiline
              style={[styles.input, styles.addressInput]}
              accessibilityLabel="Address to send to"
            />
            <Pressable onPress={() => void paste()} style={styles.chip} accessibilityRole="button" accessibilityLabel="Paste address" hitSlop={6}>
              <Text style={styles.chipText}>Paste</Text>
            </Pressable>
          </View>
          {addressProblem ? <Text style={styles.problem}>{addressProblem}</Text> : null}

          <Text style={styles.label}>Amount</Text>
          <View style={[styles.field, styles.fieldRow, amountProblem ? styles.fieldBad : null]}>
            <TextInput
              value={amountInput}
              onChangeText={(text) => setAmountInput(text.replace(',', '.').replace(/[^0-9.]/g, ''))}
              placeholder="0.00"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              style={[styles.input, styles.amountInput]}
              accessibilityLabel="Amount in USDT"
            />
            <Text style={styles.unit}>USDT</Text>
            <Pressable onPress={sendMax} style={styles.chip} accessibilityRole="button" accessibilityLabel="Send the most you can" hitSlop={6}>
              <Text style={styles.chipText}>Max</Text>
            </Pressable>
          </View>
          {amountProblem ? <Text style={styles.problem}>{amountProblem}</Text> : null}

          <View style={styles.facts}>
            <Fact styles={styles} label="They get" value={`${amountText(amount)} USDT`} />
            <Fact styles={styles} label="Fee" value={`${amountText(fee)} USDT`} />
            <Fact styles={styles} label="From your balance" value={`${amountText(total)} USDT`} strong last />
          </View>
          {limits ? (
            <Text style={styles.footnote}>
              {limits.min}–{limits.max} USDT a send · {amountText(limits.left_today)} USDT left today
            </Text>
          ) : null}

          {data.sends.length > 0 ? (
            <>
              <Text style={styles.sectionTitle}>Recent sends</Text>
              <View style={styles.list}>
                {data.sends.map((item, index) => (
                  <View key={item.id} style={index > 0 ? styles.listDivider : undefined}>
                    <SendRow send={item} styles={styles} colors={colors} />
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </>
      )}

      <DepositSheet visible={picking} onClose={() => setPicking(false)}>
        <ScrollView contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator={false}>
          <Text style={styles.sheetTitle}>Send on</Text>
          <Text style={styles.sheetLead}>Pick the network the address is on. The wrong one loses the money.</Text>
          {networks.map((item) => {
            const active = item.code === network?.code;
            return (
              <Pressable
                key={item.code}
                onPress={() => {
                  haptics.select();
                  setNetworkCode(item.code);
                  setPicking(false);
                }}
                style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <NetworkMark code={item.code} size={32} />
                <View style={styles.flex}>
                  <Text style={styles.fieldMain}>{item.name}</Text>
                  <Text style={styles.fieldHint}>
                    {item.label}
                    {item.fee_extra ? ` · +${amountText(item.fee_extra)} USDT network fee` : ''}
                  </Text>
                </View>
                {active ? <AppIcon name="checkCircle" size={19} color="#26A17B" weight="fill" /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </DepositSheet>

      <PinSheet
        visible={pinOpen}
        title="Send USDT"
        summary={`${amountText(amount)} USDT → ${shortAddress(cleanAddress)}`}
        icon="send"
        busy={send.isPending}
        error={sendError ?? null}
        onClose={() => setPinOpen(false)}
        onSubmit={(pin) => send.mutate(pin)}
      />
    </ServicePage>
  );
}

function SendDone({ send, styles, colors }: { send: UsdtSend; styles: ReturnType<typeof createStyles>; colors: ThemeColors }) {
  const look = statusLook(send.status, colors);
  return (
    <View style={styles.done}>
      <View style={[styles.doneIcon, { backgroundColor: `${look.color}1F` }]}>
        <AppIcon name={look.icon} size={30} color={look.color} weight="bold" />
      </View>
      <Text style={styles.doneTitle}>{look.title}</Text>
      <Text style={styles.doneBody}>
        {send.status === 'returned'
          ? `${amountText(send.total)} USDT is back in your balance.`
          : `${amountText(send.amount)} USDT to ${shortAddress(send.to_address)} on ${send.network_name ?? send.network}.`}
      </Text>
      <Text style={styles.doneHint}>{look.hint}</Text>
      {send.explorer_url ? (
        <Pressable onPress={() => void Linking.openURL(send.explorer_url!)} style={styles.secondary} accessibilityRole="link">
          <Text style={styles.secondaryText}>View on explorer</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function SendRow({ send, styles, colors }: { send: UsdtSend; styles: ReturnType<typeof createStyles>; colors: ThemeColors }) {
  const look = statusLook(send.status, colors);
  const when = send.created_at ? new Date(send.created_at).toLocaleString() : '';
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && send.explorer_url ? styles.pressed : null]}
      disabled={!send.explorer_url}
      onPress={() => (send.explorer_url ? void Linking.openURL(send.explorer_url) : undefined)}
      accessibilityRole={send.explorer_url ? 'link' : undefined}
    >
      <NetworkMark code={send.network} size={28} />
      <View style={styles.flex}>
        <Text style={styles.rowAmount}>−{amountText(send.amount)} USDT</Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {shortAddress(send.to_address)} · {when}
        </Text>
      </View>
      <Text style={[styles.rowStatus, { color: look.color }]}>{look.short}</Text>
    </Pressable>
  );
}

function statusLook(status: UsdtSend['status'], colors: ThemeColors) {
  switch (status) {
    case 'completed':
      return { color: colors.success, icon: 'checkCircle' as const, title: 'USDT sent', short: 'Sent', hint: 'It has reached the address.' };
    case 'returned':
      return { color: colors.danger, icon: 'refresh' as const, title: 'Not sent', short: 'Returned', hint: 'Nothing left your wallet in the end.' };
    case 'sending':
      return { color: colors.info, icon: 'send' as const, title: 'On its way', short: 'Sending', hint: 'It usually arrives in minutes. We’ll tell you when it does.' };
    default:
      return { color: colors.warning, icon: 'clock' as const, title: 'Being checked', short: 'Checking', hint: 'Our team is looking at it. We’ll tell you when it goes.' };
  }
}

function ReviewLine({
  label,
  value,
  mark,
  mono,
  strong,
  last,
  styles,
}: {
  label: string;
  value: string;
  mark?: React.ReactNode;
  mono?: boolean;
  strong?: boolean;
  last?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={[styles.line, last && styles.lineLast]}>
      <Text style={styles.lineLabel}>{label}</Text>
      <View style={styles.lineValueWrap}>
        {mark}
        <Text style={[styles.lineValue, mono && styles.lineMono, strong && styles.lineStrong]}>{value}</Text>
      </View>
    </View>
  );
}

function Fact({ label, value, strong, last, styles }: { label: string; value: string; strong?: boolean; last?: boolean; styles: ReturnType<typeof createStyles> }) {
  return (
    <View style={[styles.fact, last && styles.factLast]}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, strong && styles.lineStrong]}>{value}</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    flex: { flex: 1 },
    bold: { fontFamily: fonts.bold },
    loading: { alignItems: 'center', gap: spacing.s, paddingVertical: spacing.xl },
    muted: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
    balance: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    balanceLabel: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
    balanceValue: { marginTop: 2, fontFamily: fonts.bold, fontSize: 18, color: colors.text },
    label: { marginTop: spacing.m, marginBottom: 6, fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    field: {
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    fieldBad: { borderColor: colors.danger },
    fieldMain: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.text },
    fieldHint: { marginTop: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
    input: { flex: 1, padding: 0, fontFamily: fonts.bold, color: colors.text },
    addressInput: { fontSize: 14, lineHeight: 20, minHeight: 40, textAlignVertical: 'center' },
    amountInput: { fontSize: 22 },
    unit: { fontFamily: fonts.bold, fontSize: 14, color: colors.muted },
    chip: {
      paddingHorizontal: 12,
      minHeight: 32,
      justifyContent: 'center',
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    chipText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.primary },
    problem: { marginTop: 6, fontFamily: fonts.regular, fontSize: 12.5, color: colors.danger },
    facts: {
      marginTop: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    fact: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    factLast: { borderBottomWidth: 0 },
    factLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
    factValue: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    footnote: { marginTop: 8, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.muted },
    sectionTitle: { marginTop: spacing.l, marginBottom: 8, fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    list: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    listDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
    rowAmount: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.text },
    rowMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
    rowStatus: { fontFamily: fonts.bold, fontSize: 12.5 },
    ticket: {
      borderRadius: 22,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: spacing.m,
      paddingBottom: 4,
    },
    ticketHead: { alignItems: 'center', paddingVertical: spacing.l, gap: 6 },
    ticketAmount: { fontFamily: fonts.bold, fontSize: 26, color: colors.text },
    ticketSub: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
    ticketDivider: { height: 1, borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
    line: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.m,
      paddingVertical: 11,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    lineLast: { borderBottomWidth: 0 },
    lineLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
    lineValueWrap: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
    lineValue: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.text, textAlign: 'right' },
    lineMono: { letterSpacing: 0.4, lineHeight: 19 },
    lineStrong: { fontSize: 14, color: colors.text },
    warn: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(245,158,11,0.10)' : '#FFF7E6',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245,158,11,0.30)' : '#F6D9A0',
    },
    warnText: { flex: 1, fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.text },
    done: { alignItems: 'center', gap: 8, paddingTop: spacing.xl, paddingHorizontal: spacing.m },
    doneIcon: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
    doneTitle: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
    doneBody: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.text, textAlign: 'center' },
    doneHint: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted, textAlign: 'center', marginBottom: 8 },
    primary: {
      minHeight: 54,
      borderRadius: radius.l,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
    },
    primaryOff: { backgroundColor: colors.surfaceAlt },
    primaryText: { fontFamily: fonts.bold, fontSize: 15, color: '#FFFFFF' },
    primaryTextOff: { color: colors.muted },
    secondary: {
      minHeight: 44,
      paddingHorizontal: 18,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    secondaryText: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    secondaryWide: {
      minHeight: 54,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    secondaryWideText: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    sheetBody: { paddingHorizontal: spacing.m, paddingBottom: spacing.s, gap: 10 },
    sheetTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.text },
    sheetLead: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    optionActive: {
      borderColor: '#26A17B',
      backgroundColor: isDark ? 'rgba(38,161,123,0.12)' : 'rgba(38,161,123,0.06)',
    },
    pressed: { opacity: 0.85 },
  });
