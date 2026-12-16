import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, PageHeader, PinSheet, UserAvatar, fonts, radius, spacing } from '../../../ui';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { requestMoneyApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import { formatCurrencyAmount, getActiveCurrency } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { useTheme } from '../../../lib/hooks/useTheme';
import { STATUS_LABELS, expiresIn, firstName, formatDateTime, requestStatus, statusTone, timeAgo } from '../requestKit';
import { refreshMoneyData } from '../../../lib/api/queryClient';

/** Someone asked you for money: who, how much, from which balance, then pay with your PIN or decline. */
export function RequestMoneyApproveScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();

  const request: Record<string, any> = route.params?.request ?? {};
  const requestId = String(request.id ?? '').trim();
  const amount = Number(request.amount ?? request.final_amount ?? 0) || 0;
  const currency = String(request.currency ?? activeCurrency).toUpperCase();
  const formattedAmount = formatCurrencyAmount(amount, currency as any);
  const requester = request.requester && typeof request.requester === 'object' ? request.requester : {};
  const name = String(requester.display_name ?? request.details ?? '').trim() || 'NyZen user';
  const who = firstName(name);
  const identifier = String(requester.identifier ?? requester.username ?? requester.mobile ?? '').trim();
  const avatar = String(requester.avatar_url ?? '').trim() || undefined;
  const reference = String(request.reference ?? request.trx ?? '').trim();
  const note = String(request.note ?? '').trim();
  const status = requestStatus(request.status);
  const actionable = status === 'pending' && request.is_actionable !== false;
  const tone = statusTone(status, colors, isDark);

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary'],
    queryFn: () => walletApi.getWalletSummary(),
    staleTime: 15_000,
  });
  const walletCurrency = String(summaryQuery.data?.wallet?.currency ?? currency).toUpperCase();
  const available = Number(summaryQuery.data?.wallet?.available_balance ?? 0) || 0;
  const sameCurrency = summaryQuery.isSuccess && walletCurrency === currency;
  const after = sameCurrency ? available - amount : null;
  const short = sameCurrency && (after ?? 0) < 0;

  const [pinOpen, setPinOpen] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineNote, setDeclineNote] = useState('');
  const [declineBusy, setDeclineBusy] = useState(false);
  const [declineError, setDeclineError] = useState<string | null>(null);

  const refreshAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['request-money-history'] }),
      queryClient.invalidateQueries({ queryKey: ['request-money-received-history'] }),
      queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] }),
      queryClient.invalidateQueries({ queryKey: ['wallet-summary'] }),
      Promise.resolve(refreshMoneyData(queryClient)),
    ]);

  const finish = (action: 'approve' | 'reject', response: any, reply?: string) => {
    const payload = response?.request ?? response?.request_money ?? request;
    const transaction = response?.transaction ?? {};
    navigation.replace('RequestMoneySuccessScreen', {
      flow: action === 'approve' ? 'request_approved' : 'request_rejected',
      amount: payload.amount ?? amount,
      currency: payload.currency ?? currency,
      trx: transaction.reference ?? payload.reference ?? reference,
      reference: payload.reference ?? reference,
      status: payload.status ?? (action === 'approve' ? 'APPROVED' : 'REJECTED'),
      created_at: payload.responded_at ?? new Date().toISOString(),
      note: reply || note || undefined,
      account: name,
      accountIdentifier: identifier || undefined,
      avatar_url: avatar,
      new_balance: response?.new_balance,
      transactionType: 'Request Money',
      method: action === 'approve' ? 'Wallet Transfer' : 'Request Decline',
    });
  };

  const pay = async (pin: string) => {
    if (!requestId) {
      setPinError('This request could not be found.');
      return;
    }
    try {
      setPinBusy(true);
      setPinError(null);
      const response = await requestMoneyApi.respondWalletRequestMoney(
        requestId,
        { action: 'approve', pin },
        `rq-resp-${requestId}-approve`,
      );
      await refreshAll();
      setPinOpen(false);
      finish('approve', response);
    } catch (error) {
      setPinError(extractApiErrorMessage(error, 'Payment failed. Please try again.'));
    } finally {
      setPinBusy(false);
    }
  };

  const decline = async () => {
    if (!requestId) {
      setDeclineError('This request could not be found.');
      return;
    }
    try {
      setDeclineBusy(true);
      setDeclineError(null);
      const reply = declineNote.trim();
      const response = await requestMoneyApi.respondWalletRequestMoney(
        requestId,
        { action: 'reject', note: reply || undefined },
        `rq-resp-${requestId}-reject`,
      );
      await refreshAll();
      setDeclineOpen(false);
      finish('reject', response, reply);
    } catch (error) {
      setDeclineError(extractApiErrorMessage(error, 'Could not decline right now. Please try again.'));
    } finally {
      setDeclineBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Payment request" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <UserAvatar user={{ avatar }} name={name} size={76} imageSize={76} preferInitials />
          <Text style={styles.heroLabel}>
            <Text style={styles.heroName}>{name}</Text> {actionable ? 'is asking you for' : 'asked you for'}
          </Text>
          <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
            {formattedAmount}
          </Text>
          <View style={styles.metaRow}>
            {identifier ? (
              <View style={styles.metaChip}>
                <Text style={styles.metaText} numberOfLines={1}>
                  {identifier}
                </Text>
              </View>
            ) : null}
            <View style={[styles.metaChip, { backgroundColor: tone.soft }]}>
              <AppIcon name={tone.icon} size={12} color={tone.color} weight="fill" />
              <Text style={[styles.metaText, { color: tone.color }]}>
                {actionable && request.expires_at ? expiresIn(request.expires_at) : STATUS_LABELS[status]}
              </Text>
            </View>
          </View>
          {note ? (
            <View style={styles.noteBubble}>
              <Text style={styles.noteText} numberOfLines={4}>
                “{note}”
              </Text>
            </View>
          ) : null}
        </View>

        {actionable ? (
          <View style={styles.card}>
            <View style={[styles.row, styles.rowFirst]}>
              <Text style={styles.rowLabel}>Pay from</Text>
              <Text style={styles.rowValue}>
                {summaryQuery.isLoading
                  ? '…'
                  : `${walletCurrency} balance · ${formatCurrencyAmount(available, walletCurrency as any)}`}
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Fee</Text>
              <Text style={[styles.rowValue, { color: colors.success }]}>Free</Text>
            </View>
            {sameCurrency ? (
              <View style={styles.row}>
                <Text style={styles.rowLabel}>Balance after</Text>
                <Text style={[styles.rowValueStrong, short && { color: colors.danger }]}>
                  {formatCurrencyAmount(after ?? 0, walletCurrency as any)}
                </Text>
              </View>
            ) : summaryQuery.isSuccess ? (
              <View style={styles.infoRow}>
                <AppIcon name="sync" size={16} color={colors.primary} />
                <Text style={styles.infoText}>
                  Your wallet is in {walletCurrency}. We convert at the live rate when you pay.
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {short ? (
          <View style={styles.warnBanner}>
            <AppIcon name="warning" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.warnText}>You don't have enough in your {walletCurrency} balance to pay this.</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={[styles.row, styles.rowFirst]}>
            <Text style={styles.rowLabel}>Requested</Text>
            <Text style={styles.rowValue}>{formatDateTime(request.created_at) || timeAgo(request.created_at)}</Text>
          </View>
          {reference ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Reference</Text>
              <Text style={styles.rowValue} numberOfLines={1}>
                {reference}
              </Text>
            </View>
          ) : null}
          {!actionable ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Status</Text>
              <Text style={[styles.rowValue, { color: tone.color }]}>{STATUS_LABELS[status]}</Text>
            </View>
          ) : null}
        </View>

        {actionable ? (
          <View style={styles.safety}>
            <AppIcon name="shieldCheck" size={16} color={colors.primary} weight="fill" />
            <Text style={styles.safetyText}>Only pay people you know. NyZen will never ask you to pay a request.</Text>
          </View>
        ) : null}
      </ScrollView>

      {actionable ? (
        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [styles.declineButton, pressed && styles.pressed]}
            onPress={() => {
              setDeclineError(null);
              setDeclineOpen(true);
            }}
            accessibilityRole="button"
          >
            <Text style={styles.declineText}>Decline</Text>
          </Pressable>
          <View style={styles.payWrap}>
            <ActionButton
              label={`Pay ${formattedAmount}`}
              disabled={short || summaryQuery.isLoading}
              onPress={() => {
                setPinError(null);
                setPinOpen(true);
              }}
            />
          </View>
        </View>
      ) : null}

      <PinSheet
        visible={pinOpen}
        title="Pay this request"
        summary={`${formattedAmount} → ${who}`}
        icon="send"
        busy={pinBusy}
        error={pinError}
        onClose={() => (pinBusy ? undefined : setPinOpen(false))}
        onSubmit={(pin) => void pay(pin)}
      />

      <Modal
        visible={declineOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => (declineBusy ? undefined : setDeclineOpen(false))}
      >
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable
            style={styles.backdrop}
            onPress={() => (declineBusy ? undefined : setDeclineOpen(false))}
            accessibilityLabel="Close"
          />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Decline this request?</Text>
            <Text style={styles.sheetBody}>{who} will be told you declined. No money leaves your wallet.</Text>
            <TextInput
              value={declineNote}
              onChangeText={setDeclineNote}
              placeholder={`Add a reply for ${who} (optional)`}
              placeholderTextColor={colors.muted}
              maxLength={200}
              style={styles.replyInput}
              multiline
            />
            {declineError ? <Text style={styles.sheetError}>{declineError}</Text> : null}
            <View style={styles.sheetAction}>
              <ActionButton
                label="Decline request"
                tone="danger"
                loading={declineBusy}
                onPress={() => {
                  haptics.press();
                  void decline();
                }}
              />
            </View>
            <Pressable
              style={styles.sheetCancel}
              onPress={() => setDeclineOpen(false)}
              disabled={declineBusy}
              accessibilityRole="button"
            >
              <Text style={styles.sheetCancelText}>Keep it</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.m,
      paddingBottom: spacing.l,
    },
    heroLabel: {
      marginTop: spacing.m,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.body,
      textAlign: 'center',
    },
    heroName: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    heroAmount: {
      marginTop: 2,
      fontSize: 44,
      lineHeight: 52,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    metaRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.s,
    },
    metaChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
    },
    metaText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    noteBubble: {
      marginTop: spacing.m,
      maxWidth: '90%',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
      borderTopLeftRadius: 6,
      backgroundColor: colors.primarySoft,
    },
    noteText: {
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.italic,
      color: colors.text,
      textAlign: 'center',
    },
    card: {
      marginBottom: spacing.m,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      paddingVertical: spacing.s + 6,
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
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'right',
    },
    rowValueStrong: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s + 4,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    infoText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    warnBanner: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    warnText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    safety: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.xs,
    },
    safetyText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 2,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
    declineButton: {
      height: 54,
      paddingHorizontal: spacing.l,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    declineText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    payWrap: {
      flex: 1,
    },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    sheetTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBody: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    replyInput: {
      marginTop: spacing.m,
      minHeight: 84,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s + 4,
      paddingBottom: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
      textAlignVertical: 'top',
    },
    sheetError: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    sheetAction: {
      marginTop: spacing.l,
    },
    sheetCancel: {
      alignSelf: 'center',
      paddingVertical: spacing.s + 4,
      paddingHorizontal: spacing.l,
    },
    sheetCancelText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
