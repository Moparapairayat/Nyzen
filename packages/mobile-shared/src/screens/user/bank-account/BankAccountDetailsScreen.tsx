import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Chip, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';

type AccountDetails = {
  id: string;
  currency: string;
  status: string;
  statusLabel: string;
  bank: string;
  bankAddress: string;
  accountType: string;
  accountName: string;
  accountNumber: string;
  iban: string;
  swift: string;
  routing: string;
  country: string;
  openedAt: string;
  balance: number;
  isDefault: boolean;
  canSetDefault: boolean;
  accountReady: boolean;
  setupFee: number;
  monthlyFee: number;
  transferFeeLabel: string;
  nextMonthlyChargeDate: string;
  paymentDueAmount: number;
  paymentDueCurrency: string;
  paymentDueSince: string;
  graceExpiresAt: string;
  closureDate: string;
};

type SupportedAccount = {
  currency: string;
  title: string;
  subtitle: string;
  badge?: string;
  bankName: string;
  bankAddress: string;
  accountType: string;
  country: string;
  setupFee: number;
  monthlyFee: number;
  transferFeeLabel: string;
  nextMonthlyChargeDate: string;
};

const eligibilityItems = [
  { key: 'kyc', label: 'Main NyZen KYC', fields: [] as string[] },
  { key: 'full_name', label: 'Full name', fields: ['full_name'] },
  { key: 'email', label: 'Email address', fields: ['email'] },
  { key: 'address', label: 'Address details', fields: ['address', 'city', 'postal_code', 'country'] },
  { key: 'currency', label: 'Supported receiving currency', fields: [] as string[] },
];

const steps = ['Choose currency', 'Review profile data', 'Receive bank details'];

const mapAccount = (raw: any): AccountDetails | null => {
  if (!raw) return null;
  const id = String(raw?.id ?? '').trim();
  const currency = String(raw?.currency ?? '').trim().toUpperCase();
  if (!id || !currency) return null;

  return {
    id,
    currency,
    status: String(raw?.status ?? 'active'),
    statusLabel: String(raw?.status_label ?? raw?.status ?? 'Active'),
    bank: String(raw?.bank ?? raw?.bank_name ?? 'Partner Bank'),
    bankAddress: String(raw?.bankAddress ?? raw?.bank_address ?? ''),
    accountType: String(raw?.accountType ?? raw?.account_type ?? 'Checking'),
    accountName: String(raw?.accountName ?? raw?.account_name ?? 'NyZen User'),
    accountNumber: String(raw?.accountNumber ?? raw?.account_number ?? '-'),
    iban: String(raw?.iban ?? ''),
    swift: String(raw?.swift ?? raw?.swift_code ?? '-'),
    routing: String(raw?.routing ?? raw?.routing_number ?? '-'),
    country: String(raw?.country ?? 'Global'),
    openedAt: String(raw?.openedAt ?? raw?.opened_at ?? ''),
    balance: Number(raw?.balance ?? 0),
    isDefault: Boolean(raw?.is_default),
    canSetDefault: Boolean(raw?.can_set_default),
    accountReady: Boolean(raw?.account_ready),
    setupFee: Number(raw?.setupFee ?? raw?.setup_fee ?? 0),
    monthlyFee: Number(raw?.monthlyFee ?? raw?.monthly_fee ?? 0),
    transferFeeLabel: String(raw?.transferFeeLabel ?? raw?.transfer_fee_label ?? 'From 1%'),
    nextMonthlyChargeDate: String(raw?.nextMonthlyChargeDate ?? raw?.next_monthly_charge_date ?? ''),
    paymentDueAmount: Number(raw?.paymentDueAmount ?? raw?.payment_due_amount ?? 0),
    paymentDueCurrency: String(raw?.paymentDueCurrency ?? raw?.payment_due_currency ?? currency),
    paymentDueSince: String(raw?.paymentDueSince ?? raw?.payment_due_since ?? ''),
    graceExpiresAt: String(raw?.graceExpiresAt ?? raw?.grace_expires_at ?? ''),
    closureDate: String(raw?.closureDate ?? raw?.closure_date ?? ''),
  };
};

const mapSupportedAccount = (raw: any, currency: string): SupportedAccount => ({
  currency,
  title: String(raw?.title ?? `${currency} Account`),
  subtitle: String(raw?.subtitle ?? `Receive ${currency} transfers with local account details.`),
  badge: raw?.badge ? String(raw.badge) : undefined,
  bankName: String(raw?.bank_name ?? raw?.bank ?? 'Partner Bank'),
  bankAddress: String(raw?.bankAddress ?? raw?.bank_address ?? ''),
  accountType: String(raw?.accountType ?? raw?.account_type ?? 'Checking'),
  country: String(raw?.country ?? 'Global'),
  setupFee: Number(raw?.setupFee ?? raw?.setup_fee ?? 0),
  monthlyFee: Number(raw?.monthlyFee ?? raw?.monthly_fee ?? 0),
  transferFeeLabel: String(raw?.transferFeeLabel ?? raw?.transfer_fee_label ?? 'From 1%'),
  nextMonthlyChargeDate: String(raw?.nextMonthlyChargeDate ?? raw?.next_monthly_charge_date ?? ''),
});

export function BankAccountDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const routeCurrency = String(route.params?.currency ?? 'USD').toUpperCase();
  const routeAccount = mapAccount(route.params?.account);
  const accountLookupId = String(route.params?.id ?? route.params?.account?.id ?? routeCurrency);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const accountDetailsQuery = useQuery({
    queryKey: ['bank-account-details', accountLookupId],
    queryFn: () => userService.getBankAccountDetails(accountLookupId),
    enabled: Boolean(accountLookupId),
    staleTime: 20_000,
    retry: false,
  });

  const remoteAccount = mapAccount(accountDetailsQuery.data?.account);
  const account = remoteAccount ?? routeAccount;
  const hasExistingAccount = Boolean(account?.id);
  const effectiveCurrency = String(account?.currency ?? routeCurrency).toUpperCase();
  const showIban = effectiveCurrency !== 'BDT' && Boolean(String(account?.iban ?? '').trim());
  const supportedAccount = mapSupportedAccount(
    accountDetailsQuery.data?.supported_account ?? route.params?.supportedAccount ?? {},
    effectiveCurrency,
  );
  const eligibility = accountDetailsQuery.data?.eligibility ?? null;
  const activityRows = Array.isArray(accountDetailsQuery.data?.activity) ? accountDetailsQuery.data.activity : [];

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) => userService.setDefaultBankAccount(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bank-accounts'] }),
        queryClient.invalidateQueries({ queryKey: ['bank-account-details', accountLookupId] }),
      ]);
    },
  });
  const payDueMutation = useMutation({
    mutationFn: (id: string) => userService.payDueBankAccount(id),
    onSuccess: async (response) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bank-accounts'] }),
        queryClient.invalidateQueries({ queryKey: ['bank-account-details', accountLookupId] }),
      ]);
      Alert.alert('Billing updated', String(response?.message ?? 'Bank account billing was updated successfully.'));
    },
    onError: (error: unknown) => {
      Alert.alert('Billing retry failed', extractApiErrorMessage(error, 'Unable to retry billing right now.'));
    },
  });

  const heroGradient = useMemo(() => ['#1B7065', '#12AC98', '#14C3AB'], []);

  const displayStatusLabel = hasExistingAccount ? account?.statusLabel ?? 'Active' : 'Not Opened';
  const showRequirementsBlock = !hasExistingAccount;
  const isPaymentDue = hasExistingAccount && ['payment_due', 'suspended'].includes(String(account?.status ?? '').toLowerCase());
  const isSuspended = hasExistingAccount && String(account?.status ?? '').toLowerCase() === 'suspended';
  const eligibilityChecklist = useMemo(() => {
    const missingFields = new Set(
      (Array.isArray(eligibility?.missing_fields) ? eligibility.missing_fields : []).map((item: string) =>
        String(item).toLowerCase(),
      ),
    );
    const kycReady = ['approved', 'verified', 'success'].includes(
      String(eligibility?.kyc_status ?? '').toLowerCase(),
    );

    return eligibilityItems.map((item) => {
      let complete = false;

      if (item.key === 'kyc') {
        complete = kycReady;
      } else if (item.key === 'currency') {
        complete = true;
      } else {
        complete = item.fields.every((field) => !missingFields.has(field));
      }

      return {
        ...item,
        complete,
      };
    });
  }, [eligibility]);

  const handleCopy = async (label: string, value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1200);
    } catch {
      setCopiedField(null);
    }
  };

  const handleOpenOrComplete = () => {
    if (eligibility?.can_open) {
      navigation.navigate('BankAccountApplicationScreen', { currency: effectiveCurrency });
      return;
    }

    navigation.navigate(
      eligibility?.next_action === 'complete_kyc' ? 'KycScreen' : 'ProfileEditScreen',
    );
  };

  const setupFeeLabel = formatCurrencyAmount(
    hasExistingAccount ? account?.setupFee ?? supportedAccount.setupFee : supportedAccount.setupFee,
    effectiveCurrency as any,
  );
  const monthlyFeeLabel = formatCurrencyAmount(
    hasExistingAccount ? account?.monthlyFee ?? supportedAccount.monthlyFee : supportedAccount.monthlyFee,
    effectiveCurrency as any,
  );
  const transferFeeLabel =
    (hasExistingAccount ? account?.transferFeeLabel ?? supportedAccount.transferFeeLabel : supportedAccount.transferFeeLabel) || 'From 1%';
  const nextMonthlyChargeDate =
    (hasExistingAccount ? account?.nextMonthlyChargeDate ?? supportedAccount.nextMonthlyChargeDate : supportedAccount.nextMonthlyChargeDate) || '-';
  const benefits = [
    `Receive local ${effectiveCurrency} transfers`,
    `Hold incoming funds inside your ${effectiveCurrency} receiving flow`,
    'Use copied credentials for external senders',
    'Track account state directly inside NyZen',
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title={`${effectiveCurrency} Account`}
        subtitle={hasExistingAccount ? 'My account details' : 'Account availability'}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={heroGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroTitle} numberOfLines={1}>{effectiveCurrency} Account</Text>
              <Text style={styles.heroSubtitle}>
                {hasExistingAccount
                  ? 'Your receiving details are ready for external transfers.'
                  : String(eligibility?.message ?? supportedAccount.subtitle)}
              </Text>
            </View>
            <Chip label={displayStatusLabel} selected={hasExistingAccount && account?.status.toLowerCase() === 'active'} />
          </View>
          <View style={styles.heroRow}>
            <View style={styles.heroPill}>
              <Text style={styles.heroPillText} numberOfLines={1}>
                {hasExistingAccount ? account?.bank : supportedAccount.bankName}
              </Text>
            </View>
            <View style={styles.heroPill}>
              <Text style={styles.heroPillText} numberOfLines={1}>
                {hasExistingAccount
                  ? formatCurrencyAmount(account?.balance ?? 0, effectiveCurrency as any)
                  : supportedAccount.country}
              </Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Account Summary</Text>
          <ListItem title="Currency" subtitle={effectiveCurrency} />
          <ListItem title="Bank Name" subtitle={hasExistingAccount ? account?.bank : supportedAccount.bankName} />
          <ListItem title="Country" subtitle={hasExistingAccount ? account?.country : supportedAccount.country} />
          <ListItem title="Status" subtitle={displayStatusLabel} />
          {hasExistingAccount ? (
            <>
              <ListItem title="Account Name" subtitle={account?.accountName ?? 'NyZen User'} />
              <ListItem title="Available Balance" subtitle={formatCurrencyAmount(account?.balance ?? 0, effectiveCurrency as any)} />
              <ListItem title="Opened At" subtitle={account?.openedAt ?? '-'} />
              <ListItem title="Default Account" subtitle={account?.isDefault ? 'Yes' : 'No'} />
            </>
          ) : null}
        </Card>

        {hasExistingAccount ? (
          <Card>
            <Text style={styles.sectionTitle}>Banking Credentials</Text>
            <CredentialRow
              label="Bank Name"
              value={account?.bank ?? supportedAccount.bankName}
              copied={copiedField === 'bank'}
              onCopy={() => handleCopy('bank', account?.bank ?? supportedAccount.bankName)}
              styles={styles}
              colors={colors}
            />
            <CredentialRow
              label="Bank Address"
              value={account?.bankAddress || supportedAccount.bankAddress || '-'}
              copied={copiedField === 'bankAddress'}
              onCopy={() => handleCopy('bankAddress', account?.bankAddress || supportedAccount.bankAddress || '-')}
              styles={styles}
              colors={colors}
            />
            <CredentialRow
              label="Account Type"
              value={account?.accountType || supportedAccount.accountType || '-'}
              copied={copiedField === 'accountType'}
              onCopy={() => handleCopy('accountType', account?.accountType || supportedAccount.accountType || '-')}
              styles={styles}
              colors={colors}
            />
            <CredentialRow
              label="Account Number"
              value={account?.accountNumber ?? '-'}
              copied={copiedField === 'accountNumber'}
              onCopy={() => handleCopy('accountNumber', account?.accountNumber ?? '-')}
              styles={styles}
              colors={colors}
            />
            {showIban ? (
              <CredentialRow
                label="IBAN"
                value={account?.iban ?? '-'}
                copied={copiedField === 'iban'}
                onCopy={() => handleCopy('iban', account?.iban ?? '-')}
                styles={styles}
                colors={colors}
              />
            ) : null}
            <CredentialRow
              label="SWIFT/BIC"
              value={account?.swift ?? '-'}
              copied={copiedField === 'swift'}
              onCopy={() => handleCopy('swift', account?.swift ?? '-')}
              styles={styles}
              colors={colors}
            />
            <CredentialRow
              label="Routing/Sort"
              value={account?.routing ?? '-'}
              copied={copiedField === 'routing'}
              onCopy={() => handleCopy('routing', account?.routing ?? '-')}
              styles={styles}
              colors={colors}
            />
          </Card>
        ) : (
          <Card>
            <Text style={styles.sectionTitle}>What you'll receive</Text>
            <ListItem title="Bank Name" subtitle={supportedAccount.bankName} />
            <ListItem title="Bank Address" subtitle={supportedAccount.bankAddress || 'Shared after account opening'} />
            <ListItem title="Account Type" subtitle={supportedAccount.accountType || 'Checking'} />
            <ListItem title="Account Number" subtitle="Generated instantly after approval" />
            <ListItem title="Routing / Sort" subtitle="Available with local receiving details" />
            <ListItem
              title={effectiveCurrency === 'BDT' ? 'SWIFT / Routing' : 'SWIFT / IBAN'}
              subtitle={effectiveCurrency === 'BDT' ? 'Local transfer routing details are provided for BDT accounts' : 'Provided based on currency corridor'}
            />
          </Card>
        )}

        {isPaymentDue ? (
          <Card style={styles.alertCard}>
            <Text style={styles.sectionTitle}>{isSuspended ? 'Account Suspended' : 'Payment Due'}</Text>
            <Text style={styles.helperText}>
              {isSuspended
                ? 'This account is suspended because the monthly fee was not paid within the grace period. Add wallet balance and retry billing to reactivate it.'
                : 'Your monthly fee could not be charged. Add wallet balance before the grace deadline to keep this account active.'}
            </Text>
            <ListItem
              title="Due Amount"
              right={formatCurrencyAmount(account?.paymentDueAmount ?? account?.monthlyFee ?? 0, String(account?.paymentDueCurrency ?? effectiveCurrency) as any)}
            />
            <ListItem title="Payment Due Since" right={account?.paymentDueSince || '-'} />
            <ListItem title="Grace Expires" right={account?.graceExpiresAt || '-'} />
            <ListItem title="Auto Close On" right={account?.closureDate || '-'} />
            <Button
              label={payDueMutation.isPending ? 'Retrying...' : 'Retry Billing'}
              onPress={() => account?.id && payDueMutation.mutate(account.id)}
              disabled={payDueMutation.isPending}
            />
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Fees</Text>
          <ListItem title="Setup fee" right={setupFeeLabel} />
          <ListItem title="Monthly fee" right={monthlyFeeLabel} />
          <ListItem title="Next monthly charge" right={nextMonthlyChargeDate} />
          <ListItem title="Transfer fee" right={transferFeeLabel} />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Benefits</Text>
          {benefits.map((item) => (
            <View key={item} style={styles.featureRow}>
              <AppIcon ionicon="checkmark-circle-outline" size={16} color={colors.success} />
              <Text style={styles.featureText}>{item}</Text>
            </View>
          ))}
        </Card>

        {showRequirementsBlock ? (
          <>
            <Card>
              <Text style={styles.sectionTitle}>Eligibility</Text>
              <Text style={styles.helperText}>
                This account uses your main NyZen KYC and profile data. No extra bank-only KYC is required.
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
              {Array.isArray(eligibility?.missing_fields) && eligibility.missing_fields.length > 0 ? (
                <Text style={styles.helperText}>
                  Missing: {eligibility.missing_fields.map((item: string) => item.replace(/_/g, ' ')).join(', ')}
                </Text>
              ) : null}
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>How it works</Text>
              {steps.map((item, index) => (
                <View key={item} style={styles.stepRow}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepText}>{index + 1}</Text>
                  </View>
                  <Text style={styles.stepLabel}>{item}</Text>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Recent Activity</Text>
          {activityRows.length > 0 ? activityRows.map((item: any) => (
            <ListItem
              key={String(item?.id ?? Math.random())}
              title={String(item?.title ?? 'Bank account activity')}
              subtitle={String(item?.subtitle ?? item?.status ?? '')}
              right={
                item?.amount !== null && item?.amount !== undefined
                  ? formatCurrencyAmount(Number(item.amount ?? 0), String(item?.currency ?? effectiveCurrency) as any)
                  : String(item?.status ?? '')
              }
            />
          )) : (
            <Text style={styles.helperText}>No recent account activity yet.</Text>
          )}
        </Card>

        {hasExistingAccount ? (
          <>
            <View style={styles.actionRow}>
              <Button
                label="Transfer Out"
                size="sm"
                fullWidth={false}
                style={styles.actionButton}
                onPress={() => navigation.navigate('BankTransferScreen')}
                disabled={isPaymentDue}
              />
              <Button
                label={account?.isDefault ? 'Default Account' : setDefaultMutation.isPending ? 'Updating...' : 'Set Default'}
                variant="secondary"
                size="sm"
                fullWidth={false}
                style={styles.actionButton}
                disabled={Boolean(account?.isDefault) || setDefaultMutation.isPending || !account?.canSetDefault || isPaymentDue}
                onPress={() => account?.id && setDefaultMutation.mutate(account.id)}
              />
            </View>
          </>
        ) : (
          <Button
            label={eligibility?.can_open ? 'Start Application' : eligibility?.next_action === 'complete_kyc' ? 'Complete Main KYC' : 'Complete Profile'}
            onPress={handleOpenOrComplete}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function CredentialRow({
  label,
  value,
  copied,
  onCopy,
  styles,
  colors,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  styles: ReturnType<typeof createStyles>;
  colors: typeof import('../../../components/ui/theme').lightColors;
}) {
  return (
    <View style={styles.credentialRow}>
      <View style={styles.credentialTextWrap}>
        <Text style={styles.credentialLabel}>{label}</Text>
        <Text style={styles.credentialValue}>{value}</Text>
      </View>
      <Pressable style={styles.copyButton} onPress={onCopy}>
        <AppIcon
          ionicon={copied ? 'checkmark' : 'copy-outline'}
          size={13}
          color={copied ? colors.success : colors.primary}
        />
        <Text style={styles.copyButtonText}>{copied ? 'Copied' : 'Copy'}</Text>
      </Pressable>
    </View>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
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
      borderWidth: 1,
      borderColor: isDark ? 'rgba(112, 240, 223, 0.45)' : 'rgba(255,255,255,0.32)',
    },
    heroTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    heroTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      lineHeight: 24,
      color: colors.white,
      marginBottom: spacing.xs,
    },
    heroSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: 'rgba(255,255,255,0.9)',
    },
    heroRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
      borderRadius: 999,
      maxWidth: '100%',
      backgroundColor: 'rgba(255,255,255,0.18)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.28)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      lineHeight: 14,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.s,
    },
    featureText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
      marginLeft: spacing.s,
    },
    stepRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.s,
    },
    stepBadge: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.s,
    },
    stepText: {
      fontFamily: fonts.bold,
      color: colors.white,
      fontSize: 12,
    },
    stepLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    credentialRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
      paddingVertical: spacing.s,
    },
    credentialTextWrap: {
      flex: 1,
      paddingRight: spacing.s,
    },
    credentialLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    credentialValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    copyButton: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
    },
    copyButtonText: {
      marginLeft: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.primary,
    },
    actionRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      gap: spacing.s,
      alignItems: 'stretch',
    },
    actionButton: {
      flex: 1,
      minWidth: 0,
      paddingHorizontal: spacing.s + 4,
    },
    alertCard: {
      borderColor: isDark ? 'rgba(251, 191, 36, 0.35)' : '#F5D37A',
      backgroundColor: isDark ? 'rgba(82, 54, 14, 0.28)' : '#FFF8E7',
    },
    helperText: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
      lineHeight: 16,
    },
    checklistWrap: {
      marginTop: spacing.s,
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
    destructiveRow: {
      alignItems: 'center',
      marginTop: spacing.s,
    },
    destructiveText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.danger,
    },
  });
