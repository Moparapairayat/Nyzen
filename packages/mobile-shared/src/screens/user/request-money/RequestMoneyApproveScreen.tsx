import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type RequestItem = {
  id: string;
  reference?: string;
  amount: number;
  currency?: string;
  status: string;
  details: string;
  createdAt: string;
  created_at?: string;
  expires_at?: string;
  requester?: {
    display_name?: string;
    identifier?: string;
  };
  note?: string;
  pending?: boolean;
};

const formatDateText = (value?: string) => {
  const text = String(value ?? '').trim();
  if (!text) return '-';
  const timestamp = Date.parse(text);
  if (Number.isNaN(timestamp)) return text;
  return new Date(timestamp).toLocaleString();
};

const getInitials = (value: string) =>
  value
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export function RequestMoneyApproveScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const activeCurrency = getActiveCurrency();

  const request: RequestItem = route.params?.request ?? {
    id: '',
    amount: 0,
    currency: activeCurrency,
    status: 'PENDING',
    details: 'Money request',
    createdAt: '',
  };

  const requestCurrency = String(request.currency ?? activeCurrency).toUpperCase();
  const requesterName = String(request.requester?.display_name ?? request.details ?? '-').trim() || '-';
  const requesterIdentifier = String(request.requester?.identifier ?? '').trim();
  const requestReference = String(request.reference ?? request.id ?? '').trim();
  const createdAtText = String(request.createdAt ?? request.created_at ?? '').trim();
  const canReview = request.status.toUpperCase() === 'PENDING' || request.pending;

  const walletSummaryQuery = useQuery({
    queryKey: ['wallet-summary'],
    queryFn: () => userService.getWalletSummary(),
    staleTime: 15_000,
  });

  const walletCurrency = String(walletSummaryQuery.data?.wallet?.currency ?? requestCurrency).toUpperCase();
  const availableBalance = Number(walletSummaryQuery.data?.wallet?.available_balance ?? 0);
  const canEstimateBalance = walletSummaryQuery.isSuccess && walletCurrency === requestCurrency;
  const projectedBalance = canEstimateBalance ? availableBalance - Number(request.amount ?? 0) : null;
  const insufficientBalance = canEstimateBalance && Number(projectedBalance ?? 0) < 0;

  const [pin, setPin] = useState('');
  const [note, setNote] = useState(request.note ?? '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState<'approve' | 'reject' | null>(null);

  const handleAction = async (action: 'approve' | 'reject') => {
    if (!request.id) {
      setError('Invalid request id.');
      return;
    }
    if (action === 'approve' && !pin.trim()) {
      setError('Enter your transaction PIN to approve.');
      return;
    }
    if (action === 'approve' && insufficientBalance) {
      setError('Insufficient balance to approve this request.');
      return;
    }

    setError('');
    setSubmitting(action);
    setSubmitting(null);
    launchTransactionProcessing(navigation, {
      title: action === 'approve' ? 'Approving Request' : 'Declining Request',
      subtitle:
        action === 'approve'
          ? 'NyZen is authorizing this payment and notifying the requester.'
          : 'NyZen is updating this request and notifying the requester.',
      accent: colors.primary,
      steps:
        action === 'approve'
          ? ['Verifying request', 'Authorizing payment', 'Updating requester']
          : ['Verifying request', 'Updating status', 'Notifying requester'],
      minDurationMs: 1700,
      execute: async () => {
        const idempotencyKey = `rq-resp-${request.id}-${action}`;
        const response = await userService.respondWalletRequestMoney(
          request.id,
          {
            action,
            pin: action === 'approve' ? pin.trim() : undefined,
            note: note.trim() || undefined,
          },
          idempotencyKey,
        );

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['request-money-history'] }),
          queryClient.invalidateQueries({ queryKey: ['request-money-received-history'] }),
          queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] }),
          queryClient.invalidateQueries({ queryKey: ['wallet-summary'] }),
        ]);

        const requestPayload = response?.request ?? response?.request_money ?? request;
        const transaction = response?.transaction ?? {};
        return {
          nextScreen: 'RequestMoneySuccessScreen',
          nextParams: {
            flow: action === 'approve' ? 'request_approved' : 'request_rejected',
            amount: requestPayload.amount ?? request.amount,
            currency: requestPayload.currency ?? requestCurrency,
            trx: transaction.reference ?? requestPayload.reference ?? requestReference,
            reference: requestPayload.reference ?? requestReference,
            status: requestPayload.status ?? (action === 'approve' ? 'APPROVED' : 'REJECTED'),
            created_at: requestPayload.responded_at ?? new Date().toISOString(),
            expires_at: requestPayload.expires_at,
            note: note.trim() || request.note || undefined,
            account: requesterName,
            accountIdentifier: requesterIdentifier || undefined,
            new_balance: response?.new_balance,
            transactionType: 'Request Money',
            method: action === 'approve' ? 'Wallet Transfer' : 'Request Decline',
          },
        };
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Incoming Request" subtitle="Review before paying" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroAvatar}>
              <Text style={styles.heroAvatarText}>{getInitials(requesterName)}</Text>
            </View>
            <View style={styles.heroIdentity}>
              <Text style={styles.heroEyebrow}>PAYMENT REQUEST</Text>
              <Text style={styles.heroTitle}>{requesterName}</Text>
              <Text style={styles.heroSubtitle}>{requesterIdentifier || 'NyZen user'}</Text>
            </View>
          </View>

          <Text style={styles.heroAmount}>{formatCurrencyAmount(request.amount, requestCurrency as any)}</Text>
          <Text style={styles.heroCopy}>Approve only if the person, amount, and note match what you expect.</Text>

          <View style={styles.heroPillRow}>
            <View style={styles.heroPill}>
              <AppIcon ionicon="time-outline" size={13} color={colors.white} />
              <Text style={styles.heroPillText}>{request.expires_at ? formatDateText(request.expires_at) : 'Open request'}</Text>
            </View>
            <View style={styles.heroPill}>
              <AppIcon ionicon="document-text-outline" size={13} color={colors.white} />
              <Text style={styles.heroPillText}>{request.status}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Request snapshot</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Reference</Text>
            <Text style={styles.summaryValue}>{requestReference || '-'}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Requested at</Text>
            <Text style={styles.summaryValue}>{formatDateText(createdAtText)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Amount due</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(request.amount, requestCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRowNoBorder}>
            <Text style={styles.summaryLabel}>Status</Text>
            <View style={styles.statusBadge}>
              <Text style={styles.statusText}>{request.status}</Text>
            </View>
          </View>
        </Card>

        {request.note ? (
          <Card>
            <Text style={styles.sectionTitle}>Requester note</Text>
            <Text style={styles.noteText}>{request.note}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Wallet impact</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Request currency</Text>
            <Text style={styles.summaryValue}>{requestCurrency}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Available balance</Text>
            <Text style={styles.summaryValue}>
              {walletSummaryQuery.isLoading
                ? 'Loading...'
                : formatCurrencyAmount(availableBalance, walletCurrency as any)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Charge</Text>
            <Text style={styles.summaryValue}>No charge</Text>
          </View>
          {canEstimateBalance ? (
            <View style={styles.summaryRowNoBorder}>
              <Text style={styles.summaryLabel}>Balance after payment</Text>
              <Text style={[styles.summaryValue, insufficientBalance && styles.balanceDanger]}>
                {formatCurrencyAmount(projectedBalance ?? 0, walletCurrency as any)}
              </Text>
            </View>
          ) : (
            <View style={styles.summaryRowNoBorder}>
              <Text style={styles.summaryLabel}>Conversion</Text>
              <Text style={styles.summaryValue}>Rate applied at approval</Text>
            </View>
          )}

          {walletSummaryQuery.isSuccess && walletCurrency !== requestCurrency ? (
            <View style={styles.infoRow}>
              <AppIcon ionicon="swap-horizontal-outline" size={16} color={colors.primary} />
              <Text style={styles.infoText}>
                Your wallet is in {walletCurrency}. NyZen will convert this request amount at the live rate when you approve it.
              </Text>
            </View>
          ) : null}

          {insufficientBalance ? (
            <View style={styles.warningRow}>
              <AppIcon ionicon="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.warningText}>You need more balance before this request can be approved.</Text>
            </View>
          ) : null}
        </Card>

        {canReview ? (
          <Card>
            <Text style={styles.sectionTitle}>Confirm securely</Text>
            <Text style={styles.helperText}>Approving this request will debit your wallet instantly and notify the requester.</Text>
            <Input
              label="Transaction PIN"
              placeholder="Enter your PIN"
              secureTextEntry
              keyboardType="numeric"
              value={pin}
              onChangeText={setPin}
            />
            <Input
              label="Reply note (optional)"
              placeholder="Add context for the requester"
              value={note}
              onChangeText={setNote}
              multiline
              numberOfLines={3}
            />
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            <View style={styles.actionRow}>
              <Button
                label={submitting === 'reject' ? 'Declining...' : 'Decline'}
                variant="secondary"
                disabled={Boolean(submitting)}
                style={styles.actionBtn}
                onPress={() => handleAction('reject')}
              />
              <Button
                label={submitting === 'approve' ? 'Approving...' : 'Approve & Pay'}
                disabled={Boolean(submitting) || insufficientBalance}
                style={styles.actionBtn}
                onPress={() => handleAction('approve')}
              />
            </View>
          </Card>
        ) : (
          <Card>
            <Text style={styles.sectionTitle}>Request closed</Text>
            <Text style={styles.infoText}>This request is already processed and can no longer be changed.</Text>
          </Card>
        )}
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
      borderRadius: 26,
      padding: spacing.l,
      marginBottom: spacing.m,
      ...shadows.lift,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    heroAvatar: {
      width: 54,
      height: 54,
      borderRadius: 27,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    heroAvatarText: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroIdentity: {
      flex: 1,
    },
    heroEyebrow: {
      fontFamily: fonts.bold,
      fontSize: 11,
      letterSpacing: 1.2,
      color: 'rgba(255,255,255,0.74)',
    },
    heroTitle: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 19,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: 3,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.88)',
    },
    heroAmount: {
      marginTop: spacing.m,
      fontFamily: fonts.bold,
      fontSize: 30,
      color: colors.white,
    },
    heroCopy: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.9)',
    },
    heroPillRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    helperText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryRowNoBorder: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingTop: spacing.s,
    },
    summaryLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    summaryValue: {
      flex: 1,
      textAlign: 'right',
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    statusBadge: {
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(251,191,36,0.16)' : 'rgba(251,191,36,0.2)',
    },
    statusText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.warning,
    },
    noteText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    infoRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
    },
    infoText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    warningRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
    },
    warningText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.danger,
    },
    balanceDanger: {
      color: colors.danger,
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    actionBtn: {
      flex: 1,
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
  });
