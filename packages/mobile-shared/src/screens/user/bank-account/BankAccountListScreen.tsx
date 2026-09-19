import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Chip, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';

type Account = {
  id: string;
  currency: string;
  balance: number;
  status: string;
  bank: string;
  bankAddress?: string;
  accountType?: string;
  accountName: string;
  accountNumber: string;
  iban: string;
  swift: string;
  routing: string;
  country: string;
  openedAt: string;
  isDefault?: boolean;
  statusLabel?: string;
  setupFee?: number;
  monthlyFee?: number;
  transferFeeLabel?: string;
  nextMonthlyChargeDate?: string;
  paymentDueAmount?: number;
  paymentDueCurrency?: string;
  paymentDueSince?: string;
  graceExpiresAt?: string;
  closureDate?: string;
};

export function BankAccountListScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const activeCurrency = getActiveCurrency();
  const [retryingAccountId, setRetryingAccountId] = useState<string | null>(null);

  const bankAccountsQuery = useQuery({
    queryKey: ['bank-accounts'],
    queryFn: () => userService.getBankAccounts(),
    staleTime: 30_000,
  });

  const accounts = useMemo<Account[]>(() => {
    const rows = Array.isArray(bankAccountsQuery.data?.accounts)
      ? bankAccountsQuery.data.accounts
      : [];
    const mapped = rows
      .map((row: any) => ({
        id: String(row?.id ?? row?.wallet_account_no ?? row?.accountNumber ?? ''),
        currency: String(row?.currency ?? '').toUpperCase(),
        balance: Number(row?.balance ?? 0),
        status: String(row?.status ?? 'Active'),
        bank: String(row?.bank ?? row?.bank_name ?? 'Partner Bank'),
        bankAddress: String(row?.bankAddress ?? row?.bank_address ?? ''),
        accountType: String(row?.accountType ?? row?.account_type ?? 'Checking'),
        accountName: String(row?.accountName ?? row?.account_name ?? 'Nyzen User'),
        accountNumber: String(row?.maskedAccountNumber ?? row?.masked_account_number ?? row?.accountNumber ?? row?.account_number ?? '-'),
        iban: String(row?.iban ?? ''),
        swift: String(row?.swift ?? '-'),
        routing: String(row?.routing ?? '-'),
        country: String(row?.country ?? 'Global'),
        openedAt: String(row?.openedAt ?? row?.opened_at ?? ''),
        isDefault: Boolean(row?.is_default),
        statusLabel: String(row?.status_label ?? row?.status ?? 'Active'),
        setupFee: Number(row?.setupFee ?? row?.setup_fee ?? 0),
        monthlyFee: Number(row?.monthlyFee ?? row?.monthly_fee ?? 0),
        transferFeeLabel: String(row?.transferFeeLabel ?? row?.transfer_fee_label ?? 'From 1%'),
        nextMonthlyChargeDate: String(row?.nextMonthlyChargeDate ?? row?.next_monthly_charge_date ?? ''),
        paymentDueAmount: Number(row?.paymentDueAmount ?? row?.payment_due_amount ?? 0),
        paymentDueCurrency: String(row?.paymentDueCurrency ?? row?.payment_due_currency ?? row?.currency ?? ''),
        paymentDueSince: String(row?.paymentDueSince ?? row?.payment_due_since ?? ''),
        graceExpiresAt: String(row?.graceExpiresAt ?? row?.grace_expires_at ?? ''),
        closureDate: String(row?.closureDate ?? row?.closure_date ?? ''),
      }))
      .filter((item) => item.id && item.currency);
    return mapped;
  }, [bankAccountsQuery.data]);
  const recentActivity = useMemo(
    () => (Array.isArray(bankAccountsQuery.data?.recent_activity) ? bankAccountsQuery.data.recent_activity : []),
    [bankAccountsQuery.data?.recent_activity],
  );

  const totalBalance = useMemo(() => {
    const fromApi = Number(bankAccountsQuery.data?.summary?.total_balance);
    if (Number.isFinite(fromApi) && fromApi >= 0) return fromApi;
    return accounts.reduce((sum, account) => sum + account.balance, 0);
  }, [accounts, bankAccountsQuery.data?.summary?.total_balance]);

  const activeAccounts = useMemo(() => {
    const fromApi = Number(bankAccountsQuery.data?.summary?.active_accounts);
    if (Number.isFinite(fromApi) && fromApi >= 0) return fromApi;
    return accounts.filter((account) => account.status.toLowerCase() === 'active').length;
  }, [accounts, bankAccountsQuery.data?.summary?.active_accounts]);

  const payDueMutation = useMutation({
    mutationFn: (id: string) => userService.payDueBankAccount(id),
    onMutate: (id: string) => {
      setRetryingAccountId(id);
    },
    onSuccess: async (response) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bank-accounts'] }),
        queryClient.invalidateQueries({ queryKey: ['bank-account-details'] }),
      ]);
      Alert.alert('Billing updated', String(response?.message ?? 'Bank account billing was updated successfully.'));
    },
    onError: (error: unknown) => {
      Alert.alert('Billing retry failed', extractApiErrorMessage(error, 'Unable to retry billing right now.'));
    },
    onSettled: () => {
      setRetryingAccountId(null);
    },
  });

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="My Bank Accounts" subtitle="Manage your accounts" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Overview</Text>
          <View style={styles.summaryRow}>
            <View style={[styles.summaryItem, styles.summaryItemCard]}>
              <Text style={styles.summaryLabel}>Total Balance</Text>
              <Text style={styles.summaryValue}>{formatCurrencyAmount(totalBalance, activeCurrency)}</Text>
            </View>
            <View style={[styles.summaryItem, styles.summaryItemCard]}>
              <Text style={styles.summaryLabel}>Active Accounts</Text>
              <Text style={styles.summaryValue}>{activeAccounts}</Text>
            </View>
          </View>
          <Button label="Open New Account" onPress={() => navigation.navigate('BankAccountOpeningScreen')} />
        </Card>

        {accounts.length > 0 ? accounts.map((account) => {
          const normalizedStatus = String(account.status ?? '').toLowerCase();
          const isPaymentDue = normalizedStatus === 'payment_due';
          const isSuspended = normalizedStatus === 'suspended';
          const dueAmount = formatCurrencyAmount(
            account.paymentDueAmount ?? account.monthlyFee ?? 0,
            (account.paymentDueCurrency || account.currency) as any,
          );
          const lifecycleText = isSuspended
            ? `Suspended. Pay ${dueAmount} to reactivate before ${account.closureDate || 'the auto-close date'}.`
            : isPaymentDue
              ? `Monthly fee due since ${account.paymentDueSince || 'now'}. Add funds before ${account.graceExpiresAt || 'the grace deadline'}.`
              : `Next billing on ${account.nextMonthlyChargeDate || 'the next cycle date'}.`;

          return (
          <Card
            key={account.id}
            style={[
              styles.accountCard,
              isPaymentDue ? styles.paymentDueCard : null,
              isSuspended ? styles.suspendedCard : null,
            ]}
          >
            <View style={styles.accountHeader}>
              <View style={styles.accountIcon}>
                <AppIcon ionicon="business-outline" size={20} color={colors.primary} />
              </View>
              <View style={styles.accountInfo}>
                <Text style={styles.accountTitle} numberOfLines={1}>
                  {account.currency} Account
                </Text>
                <Text style={styles.accountSubtitle} numberOfLines={1}>
                  {account.isDefault ? `${account.bank} • Default` : account.bank}
                </Text>
              </View>
              <Chip label={account.statusLabel ?? account.status} selected={account.status.toLowerCase() === 'active'} />
            </View>
            <View style={[styles.lifecycleNotice, isSuspended ? styles.lifecycleNoticeSuspended : isPaymentDue ? styles.lifecycleNoticeDue : styles.lifecycleNoticeNeutral]}>
              <AppIcon
                ionicon={isSuspended ? 'pause-circle' : isPaymentDue ? 'alert-circle' : 'time-outline'}
                size={16}
                color={isSuspended ? colors.danger : isPaymentDue ? '#D97706' : colors.primary}
              />
              <View style={styles.lifecycleTextWrap}>
                <Text style={styles.lifecycleTitle}>
                  {isSuspended ? 'Account paused' : isPaymentDue ? 'Billing action required' : 'Billing status'}
                </Text>
                <Text style={styles.lifecycleBody}>{lifecycleText}</Text>
              </View>
            </View>
            <View style={styles.balanceRow}>
              <Text style={styles.balanceLabel}>Balance</Text>
              <Text style={styles.balanceValue}>{formatCurrencyAmount(account.balance, account.currency as any)}</Text>
            </View>
            <View style={styles.actionRow}>
              <Button
                label="View Details"
                variant="secondary"
                size="sm"
                fullWidth={false}
                style={styles.actionButton}
                onPress={() =>
                  navigation.navigate('BankAccountDetailsScreen', {
                    id: account.id,
                    currency: account.currency,
                    account,
                    supportedAccount: {
                      currency: account.currency,
                      bank_name: account.bank,
                      bank_address: account.bankAddress,
                      account_type: account.accountType,
                      country: account.country,
                      setup_fee: account.setupFee,
                      monthly_fee: account.monthlyFee,
                      transfer_fee_label: account.transferFeeLabel,
                      next_monthly_charge_date: account.nextMonthlyChargeDate,
                      payment_due_amount: account.paymentDueAmount,
                      payment_due_currency: account.paymentDueCurrency,
                      payment_due_since: account.paymentDueSince,
                      grace_expires_at: account.graceExpiresAt,
                      closure_date: account.closureDate,
                    },
                  })
                }
              />
              <Button
                label={
                  isPaymentDue || isSuspended
                    ? retryingAccountId === account.id && payDueMutation.isPending
                      ? 'Retrying...'
                      : 'Retry Billing'
                    : 'Send'
                }
                size="sm"
                fullWidth={false}
                style={styles.actionButton}
                onPress={() =>
                  isPaymentDue || isSuspended
                    ? payDueMutation.mutate(account.id)
                    : navigation.navigate('BankTransferScreen')
                }
                disabled={retryingAccountId !== null && retryingAccountId !== account.id}
              />
            </View>
          </Card>
        )}) : (
          <Card>
            <Text style={styles.sectionTitle}>No Accounts Yet</Text>
            <Text style={styles.emptyStateText}>
              Open your first receiving account to get local banking credentials inside NyZen.
            </Text>
            <Button label="Open New Account" onPress={() => navigation.navigate('BankAccountOpeningScreen')} />
          </Card>
        )}

        <Card>
          <Text style={styles.sectionTitle}>Recent Activity</Text>
          {recentActivity.length > 0 ? recentActivity.map((item: any) => (
            <ListItem
              key={String(item?.id ?? Math.random())}
              title={String(item?.title ?? 'Bank account activity')}
              subtitle={String(item?.subtitle ?? item?.status ?? '')}
              right={
                item?.amount !== null && item?.amount !== undefined
                  ? formatCurrencyAmount(Number(item.amount ?? 0), String(item?.currency ?? activeCurrency) as any)
                  : String(item?.status ?? '')
              }
            />
          )) : (
            <Text style={styles.emptyStateText}>No recent bank account activity yet.</Text>
          )}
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
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    summaryItem: {
      flex: 1,
    },
    summaryItemCard: {
      padding: spacing.s + 2,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(74, 236, 214, 0.3)' : '#D6EAE8',
      backgroundColor: isDark ? 'rgba(19, 37, 40, 0.9)' : '#F6FAFA',
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
    },
    summaryValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 16,
      lineHeight: 22,
      color: colors.text,
    },
    accountCard: {
      backgroundColor: isDark ? 'rgba(19, 37, 40, 0.9)' : '#F6FAFA',
      borderColor: isDark ? 'rgba(74, 236, 214, 0.3)' : '#D6EAE8',
      ...shadows.soft,
    },
    paymentDueCard: {
      borderColor: isDark ? 'rgba(245, 158, 11, 0.45)' : '#F5D37A',
      backgroundColor: isDark ? 'rgba(67, 46, 11, 0.35)' : '#FFF8E7',
    },
    suspendedCard: {
      borderColor: isDark ? 'rgba(239, 68, 68, 0.4)' : '#F7B3B3',
      backgroundColor: isDark ? 'rgba(72, 22, 22, 0.34)' : '#FFF1F1',
    },
    accountHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    accountIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    accountInfo: {
      flex: 1,
    },
    accountTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      lineHeight: 20,
      color: colors.text,
    },
    accountSubtitle: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
    },
    balanceRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    lifecycleNotice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      borderRadius: 14,
      paddingHorizontal: spacing.s + 2,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
    },
    lifecycleNoticeNeutral: {
      backgroundColor: isDark ? 'rgba(20, 190, 167, 0.12)' : '#F5FAF9',
    },
    lifecycleNoticeDue: {
      backgroundColor: isDark ? 'rgba(217, 119, 6, 0.16)' : '#FFF1D6',
    },
    lifecycleNoticeSuspended: {
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.14)' : '#FFE3E3',
    },
    lifecycleTextWrap: {
      flex: 1,
    },
    lifecycleTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      lineHeight: 17,
      color: colors.text,
    },
    lifecycleBody: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      lineHeight: 16,
      color: colors.body,
    },
    balanceLabel: {
      fontFamily: fonts.regular,
      lineHeight: 18,
      color: colors.body,
    },
    balanceValue: {
      fontFamily: fonts.bold,
      lineHeight: 18,
      color: colors.text,
    },
    actionRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: spacing.s,
    },
    actionButton: {
      flex: 1,
      minWidth: 0,
      paddingHorizontal: spacing.s + 4,
    },
    emptyStateText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
  });
