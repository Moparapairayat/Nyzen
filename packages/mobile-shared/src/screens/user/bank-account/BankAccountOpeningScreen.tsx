import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

const features = [
  'Local account details in your name',
  'Low-cost international transfers',
  'Instant in-app notifications',
  'Spend with virtual card',
];

const eligibilityItems = [
  { key: 'kyc', label: 'Main KYC verification', fields: [] as string[] },
  { key: 'full_name', label: 'Full name', fields: ['full_name'] },
  { key: 'email', label: 'Email address', fields: ['email'] },
  { key: 'address', label: 'Address details', fields: ['address', 'city', 'postal_code', 'country'] },
];

export function BankAccountOpeningScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const [selectedCurrency, setSelectedCurrency] = useState('USD');

  const bankAccountsQuery = useQuery({
    queryKey: ['bank-accounts'],
    queryFn: () => userService.getBankAccounts(),
    staleTime: 30_000,
  });
  const eligibility = bankAccountsQuery.data?.eligibility ?? null;

  const existingAccounts = useMemo(
    () =>
      (Array.isArray(bankAccountsQuery.data?.accounts) ? bankAccountsQuery.data.accounts : [])
        .map((row: any) => ({
          id: String(row?.id ?? ''),
          currency: String(row?.currency ?? '').toUpperCase(),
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
          balance: Number(row?.balance ?? 0),
          isDefault: Boolean(row?.is_default),
          statusLabel: String(row?.status_label ?? row?.status ?? 'Active'),
          setupFee: Number(row?.setupFee ?? row?.setup_fee ?? 0),
          monthlyFee: Number(row?.monthlyFee ?? row?.monthly_fee ?? 0),
          transferFeeLabel: String(row?.transferFeeLabel ?? row?.transfer_fee_label ?? 'From 1%'),
          paymentDueAmount: Number(row?.paymentDueAmount ?? row?.payment_due_amount ?? 0),
          paymentDueCurrency: String(row?.paymentDueCurrency ?? row?.payment_due_currency ?? row?.currency ?? ''),
          paymentDueSince: String(row?.paymentDueSince ?? row?.payment_due_since ?? ''),
          graceExpiresAt: String(row?.graceExpiresAt ?? row?.grace_expires_at ?? ''),
          closureDate: String(row?.closureDate ?? row?.closure_date ?? ''),
        }))
        .filter((item) => item.id && item.currency),
    [bankAccountsQuery.data?.accounts],
  );

  const catalogAccounts = useMemo(
    () =>
      (Array.isArray(bankAccountsQuery.data?.supported_accounts)
        ? bankAccountsQuery.data.supported_accounts
        : []
      )
        .map((item: any) => ({
          id: String(item?.id ?? item?.currency ?? '').toLowerCase(),
          currency: String(item?.currency ?? '').toUpperCase(),
          title: String(item?.title ?? `${item?.currency ?? ''} Account`),
          subtitle: String(item?.subtitle ?? 'Receive local bank details in your name.'),
          badge: item?.badge ? String(item.badge) : undefined,
          bankAddress: String(item?.bankAddress ?? item?.bank_address ?? ''),
          accountType: String(item?.accountType ?? item?.account_type ?? 'Checking'),
          hasAccount: Boolean(item?.has_account),
          existingAccountId: item?.existing_account_id ? String(item.existing_account_id) : null,
          existingStatusLabel: item?.existing_status_label ? String(item.existing_status_label) : null,
          canApply: Boolean(item?.can_apply),
          nextAction: String(item?.next_action ?? '').trim(),
          setupFee: Number(item?.setupFee ?? item?.setup_fee ?? 0),
          monthlyFee: Number(item?.monthlyFee ?? item?.monthly_fee ?? 0),
          transferFeeLabel: String(item?.transferFeeLabel ?? item?.transfer_fee_label ?? 'From 1%'),
        }))
        .filter((item) => item.currency),
    [bankAccountsQuery.data?.supported_accounts],
  );

  useEffect(() => {
    const hasCurrency = catalogAccounts.some((item) => item.currency === selectedCurrency);
    if (!hasCurrency && catalogAccounts[0]?.currency) {
      setSelectedCurrency(catalogAccounts[0].currency);
    }
  }, [catalogAccounts, selectedCurrency]);

  const filteredAccounts = useMemo(
    () => catalogAccounts.filter((account) => account.currency === selectedCurrency),
    [catalogAccounts, selectedCurrency],
  );

  const openAccountFlow = (
    currency: string,
    accountId?: string | null,
    supportedAccount?: Record<string, any> | null,
  ) => {
    if (accountId) {
      navigation.navigate('BankAccountDetailsScreen', {
        id: accountId,
        currency,
        supportedAccount,
      });
      return;
    }

    navigation.navigate('BankAccountDetailsScreen', {
      id: currency,
      currency,
      supportedAccount,
    });
  };

  const requirementsText = useMemo(() => {
    if (!eligibility) return null;
    const missing = Array.isArray(eligibility?.missing_fields) ? eligibility.missing_fields : [];
    if (!missing.length) return null;
    return missing
      .map((item: string) => item.replace(/_/g, ' '))
      .join(', ');
  }, [eligibility]);

  const eligibilityChecklist = useMemo(() => {
    const missingFields = new Set(
      (Array.isArray(eligibility?.missing_fields) ? eligibility.missing_fields : []).map((item: string) => String(item).toLowerCase()),
    );
    const kycReady = ['approved', 'verified', 'success'].includes(String(eligibility?.kyc_status ?? '').toLowerCase());

    return eligibilityItems.map((item) => {
      const complete = item.key === 'kyc'
        ? kycReady
        : item.fields.every((field) => !missingFields.has(field));

      return {
        ...item,
        complete,
      };
    });
  }, [eligibility]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Bank Account Opening" subtitle="Open USD, GBP, or BDT accounts" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroTitle}>Open a multi-currency account</Text>
          <Text style={styles.heroSubtitle}>
            {eligibility?.can_open
              ? 'Your main KYC and profile are ready. Open a receiving account and get local bank details instantly.'
              : String(eligibility?.message ?? 'Complete the remaining requirements to unlock bank accounts.')}
          </Text>
          <View style={styles.heroChips}>
            <View style={styles.heroChip}><Text style={styles.heroChipText}>USD</Text></View>
            <View style={styles.heroChip}><Text style={styles.heroChipText}>GBP</Text></View>
            <View style={styles.heroChip}><Text style={styles.heroChipText}>BDT</Text></View>
            <View style={styles.heroChip}><Text style={styles.heroChipText}>Instant</Text></View>
          </View>
        </LinearGradient>

        {eligibility && !eligibility.can_open ? (
          <Card>
            <Text style={styles.sectionTitle}>Eligibility</Text>
            <Text style={styles.sectionSubtitle}>{String(eligibility.message ?? 'Complete the remaining steps first.')}</Text>
            <Text style={styles.emptyStateText}>
              Bank accounts use your main NyZen KYC. No separate bank-only KYC form is required.
            </Text>
            <View style={styles.checklistWrap}>
              {eligibilityChecklist.map((item) => (
                <View key={item.key} style={styles.checklistRow}>
                  <Text style={styles.checklistLabel}>{item.label}</Text>
                  <AppIcon
                    ionicon={item.complete ? 'checkmark-circle' : 'close-circle'}
                    size={18}
                    color={item.complete ? colors.success : colors.danger}
                  />
                </View>
              ))}
            </View>
            {requirementsText ? (
              <Text style={styles.requirementsText}>Missing: {requirementsText}</Text>
            ) : null}
            <Button
              label={eligibility.next_action === 'complete_kyc' ? 'Complete Main KYC' : 'Complete Profile'}
              variant="secondary"
              onPress={() =>
                navigation.navigate(
                  eligibility.next_action === 'complete_kyc' ? 'KycScreen' : 'ProfileEditScreen',
                )
              }
            />
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Choose Account Type</Text>
          <Text style={styles.sectionSubtitle}>Select a currency to get local bank details.</Text>
          <View style={styles.chipRow}>
            {catalogAccounts.map((item) => (
              <Chip
                key={item.currency}
                label={item.currency}
                selected={selectedCurrency === item.currency}
                onPress={() => setSelectedCurrency(item.currency)}
              />
            ))}
          </View>
        </Card>

        {filteredAccounts.map((account) => {
          const existing = existingAccounts.find((item) => item.currency === account.currency);
          const existingStatus = String(existing?.status ?? '').toLowerCase();
          const isPaymentDue = existingStatus === 'payment_due';
          const isSuspended = existingStatus === 'suspended';
          const buttonLabel = existing
            ? isPaymentDue || isSuspended
              ? 'Resolve Billing'
              : 'View Details'
            : account.canApply
              ? `Start ${account.currency} Application`
              : 'Complete Requirements';

          return (
          <Pressable
            key={account.id}
            onPress={() => openAccountFlow(account.currency, existing?.id ?? account.existingAccountId, account)}
          >
            <Card
              style={[
                styles.accountCard,
                account.currency === 'USD' ? styles.usdAccountCard : null,
              ]}
            >
              <View style={styles.accountHeader}>
                <View style={styles.accountIcon}>
                  <AppIcon ionicon="business-outline" size={20} color={colors.primary} />
                </View>
                <View style={styles.accountText}>
                  <Text style={styles.accountTitle} numberOfLines={1}>
                    {account.title}
                  </Text>
                  <Text style={styles.accountSubtitle} numberOfLines={2}>
                    {account.subtitle}
                  </Text>
                </View>
                {existing ? (
                  <Chip label={existing.statusLabel} selected />
                ) : account.badge ? (
                  <Chip label={account.badge} selected />
                ) : null}
              </View>
              <View style={styles.featureList}>
                {features.map((feature) => (
                  <View key={feature} style={styles.featureRow}>
                    <AppIcon ionicon="checkmark-circle-outline" size={16} color={colors.success} />
                    <Text style={styles.featureText}>{feature}</Text>
                  </View>
                ))}
              </View>
              {existing ? (
                <>
                  <View style={styles.inlineStatusRow}>
                    <Text style={styles.inlineStatusText}>
                      {existing.isDefault ? 'Default receiving account' : 'Already opened'}
                    </Text>
                    <Text style={styles.inlineStatusValue}>
                      {formatCurrencyAmount(existing.balance, existing.currency as any)}
                    </Text>
                  </View>
                  {isPaymentDue || isSuspended ? (
                    <View style={[styles.inlineAlertRow, isSuspended ? styles.inlineAlertSuspended : styles.inlineAlertDue]}>
                      <AppIcon
                        ionicon={isSuspended ? 'pause-circle' : 'alert-circle'}
                        size={16}
                        color={isSuspended ? colors.danger : '#D97706'}
                      />
                      <View style={styles.inlineAlertTextWrap}>
                        <Text style={styles.inlineAlertTitle}>
                          {isSuspended ? 'Account paused' : 'Billing due'}
                        </Text>
                        <Text style={styles.inlineAlertText}>
                          {isSuspended
                            ? `Pay ${formatCurrencyAmount(existing.paymentDueAmount ?? existing.monthlyFee ?? 0, (existing.paymentDueCurrency || existing.currency) as any)} before ${existing.closureDate || 'the auto-close date'} to reactivate.`
                            : `Pay ${formatCurrencyAmount(existing.paymentDueAmount ?? existing.monthlyFee ?? 0, (existing.paymentDueCurrency || existing.currency) as any)} before ${existing.graceExpiresAt || 'the grace deadline'} to avoid suspension.`}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </>
              ) : null}
              <Button
                label={buttonLabel}
                variant={!existing && !account.canApply ? 'secondary' : 'primary'}
                onPress={() => {
                  if (!existing && !account.canApply) {
                    navigation.navigate(
                      eligibility?.next_action === 'complete_kyc' ? 'KycScreen' : 'ProfileEditScreen',
                    );
                    return;
                  }
                  openAccountFlow(account.currency, existing?.id ?? account.existingAccountId, account);
                }}
              />
            </Card>
          </Pressable>
          );
        })}

        <Card>
          <Text style={styles.sectionTitle}>My Accounts</Text>
          {existingAccounts.length > 0 ? existingAccounts.map((account) => (
            <ListItem
              key={`${account.id}-${account.currency}`}
              title={`${account.currency} Account`}
              subtitle={account.isDefault ? `${account.statusLabel} • Default` : account.statusLabel}
              right={formatCurrencyAmount(account.balance, account.currency as any)}
              onPress={() => openAccountFlow(account.currency, account.id, account)}
            />
          )) : (
            <Text style={styles.emptyStateText}>No bank accounts opened yet.</Text>
          )}
          <Button label="View All Accounts" variant="secondary" onPress={() => navigation.navigate('BankAccountListScreen')} />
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
    heroCard: {
      borderRadius: 20,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
      marginBottom: spacing.xs,
    },
    heroSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroChip: {
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    heroChipText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    sectionSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.m,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    requirementsText: {
      marginTop: -spacing.xs,
      marginBottom: spacing.m,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    checklistWrap: {
      marginBottom: spacing.m,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      overflow: 'hidden',
    },
    checklistRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    checklistLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.text,
    },
    emptyStateText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    accountCard: {
      marginBottom: spacing.m,
      backgroundColor: isDark ? 'rgba(19, 37, 40, 0.9)' : '#F6FAFA',
      borderColor: isDark ? 'rgba(74, 236, 214, 0.3)' : '#D6EAE8',
      ...shadows.soft,
    },
    usdAccountCard: {
      backgroundColor: isDark ? 'rgba(26, 66, 60, 0.95)' : '#F0F8F7',
      borderColor: isDark ? 'rgba(112, 240, 223, 0.42)' : '#BAF4EC',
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
    accountText: {
      flex: 1,
    },
    accountTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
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
    featureList: {
      marginTop: spacing.s,
      marginBottom: spacing.s,
    },
    inlineStatusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    inlineStatusText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
    inlineStatusValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    inlineAlertRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      borderRadius: 14,
      paddingHorizontal: spacing.s + 2,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
    },
    inlineAlertDue: {
      backgroundColor: isDark ? 'rgba(217, 119, 6, 0.16)' : '#FFF1D6',
    },
    inlineAlertSuspended: {
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.14)' : '#FFE3E3',
    },
    inlineAlertTextWrap: {
      flex: 1,
    },
    inlineAlertTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      lineHeight: 17,
    },
    inlineAlertText: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      lineHeight: 16,
      color: colors.body,
    },
    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    featureText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
  });
