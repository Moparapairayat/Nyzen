import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { PageHeader, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { accountsApi } from '../api';
import { CURRENCY_NAMES, flagForCurrency } from '../accountKit';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

type Account = {
  id: string;
  currency: string;
  status: string;
  statusLabel: string;
  bank: string;
  masked: string;
  isDefault: boolean;
  dueAmount: number;
  dueCurrency: string;
  graceExpiresAt: string;
  closureDate: string;
  nextCharge: string;
};

type Offer = {
  currency: string;
  title: string;
  subtitle: string;
  setupFee: number;
  monthlyFee: number;
};

const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

const formatDay = (value: string) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

function toAccount(row: any): Account {
  const currency = text(row?.currency).toUpperCase();
  const last4 = text(row?.account_number_last4 ?? row?.accountNumberLast4);
  return {
    id: text(row?.id),
    currency,
    status: text(row?.status).toLowerCase() || 'active',
    statusLabel: text(row?.status_label) || 'Active',
    bank: text(row?.bank_name ?? row?.bank) || 'Partner bank',
    masked: last4 ? `•••• ${last4}` : text(row?.masked_account_number ?? row?.maskedAccountNumber),
    isDefault: Boolean(row?.is_default),
    dueAmount: Number(row?.payment_due_amount ?? 0) || 0,
    dueCurrency: text(row?.payment_due_currency) || currency,
    graceExpiresAt: text(row?.grace_expires_at),
    closureDate: text(row?.closure_date),
    nextCharge: text(row?.next_monthly_charge_date),
  };
}

/** All your NyZen bank accounts: their state, anything owed, and the currencies you can still open. */
export function BankAccountListScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [paying, setPaying] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['bank-accounts'],
    queryFn: () => accountsApi.getBankAccounts(),
    staleTime: 30_000,
  });
  const data = accountsQuery.data ?? {};
  const accounts: Account[] = (Array.isArray(data.accounts) ? data.accounts : [])
    .map(toAccount)
    .filter((account: Account) => account.id && account.currency && account.status !== 'closed');
  const offers: Offer[] = (Array.isArray(data.supported_accounts) ? data.supported_accounts : [])
    .filter((row: any) => !row?.has_account)
    .map((row: any) => ({
      currency: text(row?.currency).toUpperCase(),
      title: text(row?.title) || `${text(row?.currency)} account`,
      subtitle: text(row?.subtitle),
      setupFee: Number(row?.setup_fee ?? 0) || 0,
      monthlyFee: Number(row?.monthly_fee ?? 0) || 0,
    }));
  const activity: any[] = Array.isArray(data.recent_activity) ? data.recent_activity : [];
  const owing = accounts.filter((account) => account.status === 'payment_due' || account.status === 'suspended');

  const open = (code: string) => {
    haptics.select();
    navigation.navigate('AccountDetailsScreen', { code });
  };

  const payDue = async (account: Account) => {
    setPaying(account.id);
    setNotice(null);
    try {
      await accountsApi.payDueBankAccount(account.id);
      haptics.success();
      setNotice({ tone: 'ok', text: `${account.currency} account fee paid.` });
      await queryClient.invalidateQueries({ queryKey: ['bank-accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['account-details', account.currency] });
    } catch (error) {
      haptics.error();
      setNotice({
        tone: 'bad',
        text: extractApiErrorMessage(error, 'Could not take the payment. Add money and try again.'),
      });
    } finally {
      setPaying(null);
    }
  };

  const statusTone = (account: Account) =>
    account.status === 'active'
      ? { bg: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8', fg: colors.success, label: 'Active' }
      : account.status === 'payment_due'
        ? {
            bg: isDark ? 'rgba(251,191,36,0.14)' : '#FEF3C7',
            fg: isDark ? colors.warning : '#B45309',
            label: 'Fee due',
          }
        : account.status === 'suspended'
          ? { bg: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC', fg: colors.danger, label: 'Paused' }
          : /pending|review/.test(account.status)
            ? { bg: colors.surfaceAlt, fg: colors.muted, label: 'Setting up' }
            : { bg: colors.surfaceAlt, fg: colors.muted, label: account.statusLabel };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Bank accounts" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl colors={[colors.primary]} progressBackgroundColor={colors.surface}
            refreshing={accountsQuery.isRefetching}
            onRefresh={() => void accountsQuery.refetch()}
            tintColor={colors.primary}
          />
        }
      >
        {owing.map((account) => {
          const suspended = account.status === 'suspended';
          const due = formatCurrencyAmount(account.dueAmount, account.dueCurrency as any);
          return (
            <View key={`due-${account.id}`} style={[styles.alert, suspended && styles.alertBad]}>
              <AppIcon
                name={suspended ? 'pause' : 'warning'}
                size={18}
                color={suspended ? colors.danger : isDark ? colors.warning : '#B45309'}
                weight="fill"
              />
              <View style={styles.flex}>
                <Text style={styles.alertTitle}>
                  {suspended ? `${account.currency} account paused` : `${account.currency} monthly fee due`}
                </Text>
                <Text style={styles.alertBody}>
                  {suspended
                    ? `Pay ${due} to receive money again${account.closureDate ? ` · closes ${formatDay(account.closureDate)}` : ''}`
                    : `Pay ${due}${account.graceExpiresAt ? ` by ${formatDay(account.graceExpiresAt)}` : ''}`}
                </Text>
              </View>
              <Pressable
                style={styles.alertButton}
                onPress={() => void payDue(account)}
                disabled={paying !== null}
                accessibilityRole="button"
              >
                {paying === account.id ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.alertButtonText}>Pay</Text>
                )}
              </Pressable>
            </View>
          );
        })}

        {notice ? (
          <View style={[styles.notice, notice.tone === 'bad' && styles.noticeBad]}>
            <AppIcon
              name={notice.tone === 'bad' ? 'alertCircle' : 'checkCircle'}
              size={16}
              color={notice.tone === 'bad' ? colors.danger : colors.success}
              weight="fill"
            />
            <Text style={styles.noticeText}>{notice.text}</Text>
          </View>
        ) : null}

        {accountsQuery.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : accounts.length ? (
          <>
            <Text style={styles.sectionTitle}>Your accounts</Text>
            {accounts.map((account) => {
              const tone = statusTone(account);
              return (
                <Pressable
                  key={account.id}
                  style={({ pressed }) => [styles.account, pressed && styles.pressed]}
                  onPress={() => open(account.currency)}
                  accessibilityRole="button"
                  accessibilityLabel={`${account.currency} account, ${tone.label}`}
                >
                  <View style={styles.flagCircle}>
                    <Text style={styles.flag}>{flagForCurrency(account.currency)}</Text>
                  </View>
                  <View style={styles.flex}>
                    <View style={styles.accountTop}>
                      <Text style={styles.accountTitle}>{account.currency} account</Text>
                      {account.isDefault ? (
                        <View style={styles.defaultPill}>
                          <Text style={styles.defaultText}>Main</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.accountMeta} numberOfLines={1}>
                      {[account.bank, account.masked].filter(Boolean).join(' · ')}
                    </Text>
                    {account.status === 'active' && account.nextCharge ? (
                      <Text style={styles.accountHint}>Next fee {formatDay(account.nextCharge)}</Text>
                    ) : null}
                  </View>
                  <View style={[styles.status, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.statusText, { color: tone.fg }]}>{tone.label}</Text>
                  </View>
                  <AppIcon name="chevronRight" size={14} color={colors.muted} weight="bold" />
                </Pressable>
              );
            })}
          </>
        ) : (
          <View style={styles.intro}>
            <View style={styles.introIcon}>
              <AppIcon name="bankAccount" size={30} color={colors.primary} />
            </View>
            <Text style={styles.introTitle}>Your own bank account details</Text>
            <Text style={styles.introBody}>
              Get an account number in your name so employers, clients and family can pay you by bank transfer. Money
              lands straight in your NyZen balance.
            </Text>
          </View>
        )}

        {offers.length ? (
          <>
            <Text style={styles.sectionTitle}>{accounts.length ? 'Open another account' : 'Choose a currency'}</Text>
            <View style={styles.card}>
              {offers.map((offer, index) => (
                <Pressable
                  key={offer.currency}
                  style={({ pressed }) => [styles.offer, index > 0 && styles.divider, pressed && styles.pressed]}
                  onPress={() => open(offer.currency)}
                  accessibilityRole="button"
                >
                  <Text style={styles.offerFlag}>{flagForCurrency(offer.currency)}</Text>
                  <View style={styles.flex}>
                    <Text style={styles.accountTitle}>{CURRENCY_NAMES[offer.currency] ?? offer.title}</Text>
                    <Text style={styles.accountMeta} numberOfLines={1}>
                      {offer.setupFee > 0
                        ? `${formatCurrencyAmount(offer.setupFee, offer.currency as any)} to open`
                        : 'Free to open'}
                      {offer.monthlyFee > 0
                        ? ` · ${formatCurrencyAmount(offer.monthlyFee, offer.currency as any)}/month`
                        : ''}
                    </Text>
                  </View>
                  <View style={styles.openPill}>
                    <Text style={styles.openText}>Open</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {activity.length ? (
          <>
            <Text style={styles.sectionTitle}>Recent activity</Text>
            <View style={styles.card}>
              {activity.slice(0, 6).map((item: any, index: number) => {
                const amount = item?.amount !== null && item?.amount !== undefined ? Number(item.amount) : null;
                return (
                  <View
                    key={text(item?.id) || `activity-${index}`}
                    style={[styles.activity, index > 0 && styles.divider]}
                  >
                    <View style={styles.flex}>
                      <Text style={styles.activityTitle} numberOfLines={1}>
                        {text(item?.title) || 'Bank account activity'}
                      </Text>
                      <Text style={styles.accountMeta} numberOfLines={1}>
                        {text(item?.subtitle ?? item?.status)}
                      </Text>
                    </View>
                    {amount !== null && Number.isFinite(amount) ? (
                      <Text style={styles.activityAmount}>
                        {formatCurrencyAmount(amount, (text(item?.currency) || 'USD') as any)}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.75,
    },
    alert: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FFF6E0',
    },
    alertBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    alertTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    alertBody: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    alertButton: {
      minWidth: 56,
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    alertButtonText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    notice: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8',
    },
    noticeBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    noticeText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    loading: {
      paddingVertical: spacing.xl,
      alignItems: 'center',
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    account: {
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    flagCircle: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
    },
    flag: {
      fontSize: 26,
    },
    accountTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    accountTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    defaultPill: {
      paddingHorizontal: 7,
      paddingVertical: 1,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    defaultText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    accountMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    accountHint: {
      marginTop: 2,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    status: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.max,
    },
    statusText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    intro: {
      alignItems: 'center',
      paddingTop: spacing.l,
      paddingHorizontal: spacing.m,
    },
    introIcon: {
      width: 72,
      height: 72,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    introTitle: {
      marginTop: spacing.m,
      fontSize: 19,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    introBody: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    card: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    divider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    offer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 6,
    },
    offerFlag: {
      fontSize: 28,
    },
    openPill: {
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    openText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    activity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s + 4,
    },
    activityTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    activityAmount: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
  });
