import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type ServiceOption = {
  label: string;
  fee_bdt: number;
  min_amount: number;
  max_amount: number;
  eta: string;
};

type Provider = {
  id: string;
  code?: string;
  name: string;
  location?: string;
  color?: string;
  icon?: string;
  currency?: string;
  field_hint?: string;
  wallet_types?: string[];
  service_types?: ServiceOption[];
  quick_amounts?: number[];
};

type RecentRecipient = {
  reference?: string;
  provider_id?: string;
  provider_name?: string;
  account_number?: string;
  masked_account_number?: string;
  recipient_name?: string;
  service_type?: string;
  wallet_type?: string;
  purpose?: string;
  payout_amount?: number;
  payout_currency?: string;
  created_at_diff?: string;
};

type PrefillTransfer = {
  provider_id?: string;
  provider_name?: string;
  service_type?: string;
  wallet_type?: string;
  account_number?: string;
  recipient_name?: string;
  purpose?: string;
  amount?: number;
};

function normalizeMfsAccount(value: string) {
  return value.replace(/[^\d+]/g, '');
}

function isValidBangladeshWallet(value: string) {
  const normalized = normalizeMfsAccount(value);
  return /^(?:\+?88)?01[3-9]\d{8}$/.test(normalized);
}

function formatMaskedAccount(value?: string, fallback?: string) {
  const masked = String(value ?? '').trim();
  if (masked) return masked;
  const raw = String(fallback ?? '').trim();
  if (!raw) return '';
  const last4 = raw.slice(-4);
  return `${'*'.repeat(Math.max(0, raw.length - 4))}${last4}`;
}

export function MfsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const activeCurrency = getActiveCurrency();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [selectedProviderId, setSelectedProviderId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [selectedQuickAmount, setSelectedQuickAmount] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['mfs-catalog'],
    queryFn: () => userService.getMfsCatalog(),
    staleTime: 30_000,
  });

  const providers = useMemo<Provider[]>(() => {
    const rows = Array.isArray(catalogQuery.data?.providers) ? catalogQuery.data.providers : [];
    return rows
      .map((row: any) => ({
        id: String(row?.id ?? '').trim(),
        code: String(row?.code ?? '').trim(),
        name: String(row?.name ?? '').trim(),
        location: String(row?.location ?? '').trim() || 'Bangladesh',
        color: String(row?.color ?? '').trim() || colors.primary,
        icon: String(row?.icon ?? '').trim() || 'phone-portrait-outline',
        currency: String(row?.currency ?? 'BDT').trim().toUpperCase(),
        field_hint: String(row?.field_hint ?? '').trim() || undefined,
        wallet_types: Array.isArray(row?.wallet_types)
          ? row.wallet_types.map((item: any) => String(item ?? '').trim()).filter(Boolean)
          : [],
        service_types: Array.isArray(row?.service_types)
          ? row.service_types
              .map((item: any) => ({
                label: String(item?.label ?? '').trim(),
                fee_bdt: Number(item?.fee_bdt ?? 0),
                min_amount: Number(item?.min_amount ?? 0),
                max_amount: Number(item?.max_amount ?? 0),
                eta: String(item?.eta ?? '').trim() || 'Processing within 10 minutes',
              }))
              .filter((item: ServiceOption) => item.label)
          : [],
        quick_amounts: Array.isArray(row?.quick_amounts)
          ? row.quick_amounts.map((item: any) => Number(item ?? 0)).filter((item: number) => item > 0)
          : [],
      }))
      .filter((item: Provider) => item.id && item.name);
  }, [catalogQuery.data?.providers, colors.primary]);

  const selectedProvider = useMemo(
    () => providers.find((item) => item.id === selectedProviderId) ?? providers[0] ?? null,
    [providers, selectedProviderId],
  );

  const serviceOptions = useMemo<ServiceOption[]>(() => {
    if (!selectedProvider?.service_types?.length) return [];
    return selectedProvider.service_types;
  }, [selectedProvider]);

  const selectedService = useMemo<ServiceOption | null>(() => {
    const matched = serviceOptions.find((item) => item.label.toLowerCase() === 'send');
    return (
      matched ??
      serviceOptions[0] ??
      ({
        label: 'Send',
        fee_bdt: 0,
        min_amount: 50,
        max_amount: 25000,
        eta: 'Processing within 10 minutes',
      } satisfies ServiceOption)
    );
  }, [serviceOptions]);

  const purposeOptions = useMemo(() => {
    const rows = Array.isArray(catalogQuery.data?.purposes) ? catalogQuery.data.purposes : [];
    const mapped = rows.map((item: any) => String(item ?? '').trim()).filter(Boolean);
    return mapped.length ? mapped : ['Personal', 'Family Support', 'Business Payment'];
  }, [catalogQuery.data?.purposes]);

  const recentRecipients = useMemo<RecentRecipient[]>(() => {
    const rows = Array.isArray(catalogQuery.data?.recent_recipients) ? catalogQuery.data.recent_recipients : [];
    return rows.map((row: any) => ({
      reference: String(row?.reference ?? '').trim(),
      provider_id: String(row?.provider_id ?? '').trim(),
      provider_name: String(row?.provider_name ?? '').trim(),
      account_number: String(row?.account_number ?? '').trim(),
      masked_account_number: String(row?.masked_account_number ?? '').trim(),
      recipient_name: String(row?.recipient_name ?? '').trim(),
      service_type: String(row?.service_type ?? '').trim(),
      wallet_type: String(row?.wallet_type ?? '').trim(),
      purpose: String(row?.purpose ?? '').trim(),
      payout_amount: Number(row?.payout_amount ?? 0),
      payout_currency: String(row?.payout_currency ?? 'BDT').trim().toUpperCase(),
      created_at_diff: String(row?.created_at_diff ?? '').trim(),
    }));
  }, [catalogQuery.data?.recent_recipients]);

  useEffect(() => {
    if (!selectedProviderId && providers[0]?.id) {
      setSelectedProviderId(providers[0].id);
    }
  }, [providers, selectedProviderId]);

  useEffect(() => {
    if (!purposeOptions.length) return;
    if (!purpose || !purposeOptions.includes(purpose)) {
      setPurpose(purposeOptions[0]);
    }
  }, [purpose, purposeOptions]);

  useEffect(() => {
    if (selectedQuickAmount !== null) return;
    const quickAmounts = selectedProvider?.quick_amounts ?? [];
    if (quickAmounts.length) {
      setSelectedQuickAmount(quickAmounts[0]);
    }
  }, [selectedProvider?.quick_amounts, selectedQuickAmount]);

  useEffect(() => {
    const prefill = (route.params?.prefillTransfer ?? null) as PrefillTransfer | null;
    if (!prefill) return;

    if (prefill.provider_id && providers.some((item) => item.id === prefill.provider_id)) {
      setSelectedProviderId(prefill.provider_id);
    }
    if (prefill.account_number) setAccountNumber(prefill.account_number);
    if (prefill.recipient_name) setRecipientName(prefill.recipient_name);
    if (prefill.purpose) setPurpose(prefill.purpose);
    if (Number(prefill.amount ?? 0) > 0) {
      const amount = Number(prefill.amount);
      const quickAmounts = selectedProvider?.quick_amounts ?? [];
      if (quickAmounts.includes(amount)) {
        setSelectedQuickAmount(amount);
        setCustomAmount('');
      } else {
        setSelectedQuickAmount(null);
        setCustomAmount(String(amount));
      }
    }
  }, [providers, route.params?.prefillTransfer, selectedProvider?.quick_amounts]);

  const amountValue = useMemo(() => {
    const raw = customAmount.trim() !== '' ? customAmount : selectedQuickAmount !== null ? String(selectedQuickAmount) : '0';
    return Number(raw || 0);
  }, [customAmount, selectedQuickAmount]);

  const accountNumberValid = useMemo(() => isValidBangladeshWallet(accountNumber), [accountNumber]);

  const amountValidationMessage = useMemo(() => {
    if (!selectedService || amountValue <= 0) return null;
    if (selectedService.min_amount > 0 && amountValue < selectedService.min_amount) {
      return `Minimum amount is ${formatCurrencyAmount(selectedService.min_amount, 'BDT')}.`;
    }
    if (selectedService.max_amount > 0 && amountValue > selectedService.max_amount) {
      return `Maximum amount is ${formatCurrencyAmount(selectedService.max_amount, 'BDT')}.`;
    }
    return null;
  }, [amountValue, selectedService]);

  const walletSummary = catalogQuery.data?.source?.wallet ?? {};
  const walletCurrency = String(catalogQuery.data?.active_currency ?? walletSummary?.currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const walletBalance = formatCurrencyAmount(Number(walletSummary?.available_balance ?? 0), walletCurrency as any);
  const loadError = catalogQuery.isError
    ? extractApiErrorMessage(catalogQuery.error, 'Failed to load Bangladesh mobile financial services.')
    : null;
  const canContinue = Boolean(selectedProvider && selectedService && purpose && accountNumberValid && amountValue > 0 && !amountValidationMessage);

  const applyRecentRecipient = (item: RecentRecipient) => {
    setFormError(null);
    if (item.provider_id && providers.some((provider) => provider.id === item.provider_id)) {
      setSelectedProviderId(item.provider_id);
    }
    if (item.purpose) setPurpose(item.purpose);
    if (item.account_number) setAccountNumber(item.account_number);
    if (item.recipient_name) setRecipientName(item.recipient_name);
    if (Number(item.payout_amount ?? 0) > 0) {
      const amount = Number(item.payout_amount);
      const quickAmounts = selectedProvider?.quick_amounts ?? [];
      if (quickAmounts.includes(amount)) {
        setSelectedQuickAmount(amount);
        setCustomAmount('');
      } else {
        setSelectedQuickAmount(null);
        setCustomAmount(String(amount));
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="MFS"
        subtitle="Bangladesh mobile wallet transfer"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('MfsHistoryScreen')}>
            <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>Available wallet balance</Text>
              <Text style={styles.heroValue}>{walletBalance}</Text>
              <Text style={styles.heroCaption}>Select an MFS provider, enter the personal wallet number, and submit the transfer for secure processing.</Text>
            </View>
            <View style={styles.heroIcon}>
              <AppIcon ionicon="phone-portrait-outline" size={20} color={colors.white} />
            </View>
          </View>
        </LinearGradient>

        {catalogQuery.isLoading ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading Bangladesh MFS providers...</Text>
            </View>
          </Card>
        ) : null}
        {loadError ? (
          <Card>
            <Text style={styles.errorText}>{loadError}</Text>
          </Card>
        ) : null}
        {formError ? (
          <Card>
            <Text style={styles.errorText}>{formError}</Text>
          </Card>
        ) : null}

        {recentRecipients.length ? (
          <Card>
            <Text style={styles.sectionTitle}>Recent Recipients</Text>
            {recentRecipients.map((item, index) => (
              <Pressable key={`${item.reference ?? item.account_number}-${index}`} style={styles.recentCard} onPress={() => applyRecentRecipient(item)}>
                <View style={styles.recentInfo}>
                  <Text style={styles.recentTitle}>{item.provider_name || 'MFS Provider'}</Text>
                  <Text style={styles.recentSubtitle}>{formatMaskedAccount(item.masked_account_number, item.account_number)}</Text>
                  {item.recipient_name ? <Text style={styles.recentMeta}>{item.recipient_name}</Text> : null}
                </View>
                <Text style={styles.recentUse}>Use</Text>
              </Pressable>
            ))}
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Choose Provider</Text>
          <View style={styles.providerGrid}>
            {providers.map((provider) => {
              const active = provider.id === selectedProvider?.id;
              const tint = provider.color ?? colors.primary;
              return (
                <Pressable
                  key={provider.id}
                  style={[styles.providerCard, active && styles.providerCardActive, active && { borderColor: tint }]}
                  onPress={() => setSelectedProviderId(provider.id)}
                >
                  <View style={[styles.providerIcon, { backgroundColor: `${tint}1A`, borderColor: tint }]}> 
                    <AppIcon ionicon={(provider.icon || 'phone-portrait-outline') as any} size={18} color={tint} />
                  </View>
                  <Text style={styles.providerName}>{provider.name}</Text>
                  <Text style={styles.providerMeta}>{provider.location || 'Bangladesh'}</Text>
                </Pressable>
              );
            })}
          </View>
          {selectedProvider?.field_hint ? <Text style={styles.helperText}>{selectedProvider.field_hint}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Transfer Setup</Text>
          <Text style={styles.helperText}>MFS transfer is available for Bangladesh personal wallet transfers only.</Text>
          <Text style={styles.subSectionTitle}>Purpose</Text>
          <View style={styles.chipRow}>
            {purposeOptions.map((item) => (
              <Chip key={item} label={item} selected={purpose === item} onPress={() => setPurpose(item)} />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Recipient Wallet</Text>
          <Input
            label="Wallet Number"
            placeholder="Enter Bangladesh wallet number"
            value={accountNumber}
            onChangeText={(value) => setAccountNumber(normalizeMfsAccount(value))}
            keyboardType="phone-pad"
            helperText="Supported formats: 01XXXXXXXXX or +8801XXXXXXXXX"
            errorText={accountNumber.trim() !== '' && !accountNumberValid ? 'Enter a valid Bangladesh wallet number.' : undefined}
          />
          <Input
            label="Recipient Name (Optional)"
            placeholder="Enter recipient name"
            value={recipientName}
            onChangeText={setRecipientName}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Amount</Text>
          <View style={styles.chipRow}>
            {(selectedProvider?.quick_amounts ?? []).map((amount) => (
              <Chip
                key={amount}
                label={formatCurrencyAmount(amount, 'BDT')}
                selected={selectedQuickAmount === amount && customAmount.trim() === ''}
                onPress={() => {
                  setSelectedQuickAmount(amount);
                  setCustomAmount('');
                }}
              />
            ))}
          </View>
          <Input
            label="Custom Amount"
            placeholder={`Min ${selectedService?.min_amount ?? 50} - Max ${selectedService?.max_amount ?? 25000}`}
            keyboardType="numeric"
            value={customAmount}
            onChangeText={(value) => {
              setCustomAmount(value);
              if (value.trim() !== '') setSelectedQuickAmount(null);
            }}
            errorText={amountValidationMessage ?? undefined}
          />
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Recipient Gets</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(amountValue, 'BDT')}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Estimated Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(selectedService?.fee_bdt ?? 0), 'BDT')}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Estimated ETA</Text>
            <Text style={styles.summaryValue}>{selectedService?.eta ?? 'Processing within 10 minutes'}</Text>
          </View>
        </Card>

        <Button
          label="Continue to Review"
          disabled={!canContinue}
          onPress={() => {
            if (!canContinue || !selectedProvider || !selectedService) {
              setFormError('Complete the provider, recipient wallet, and amount fields to continue.');
              return;
            }

            setFormError(null);
            navigation.navigate('MfsReviewScreen', {
              provider: selectedProvider,
              serviceType: 'Send',
              walletType: 'Personal',
              purpose,
              accountNumber: normalizeMfsAccount(accountNumber),
              recipientName: recipientName.trim() || undefined,
              amount: amountValue,
              currency: activeCurrency,
            });
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroCard: {
      borderRadius: 20,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.m,
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.82)',
      marginBottom: spacing.xs,
    },
    heroValue: {
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.white,
      marginBottom: spacing.xs,
    },
    heroCaption: {
      maxWidth: 260,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.84)',
    },
    heroIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    subSectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.s,
      marginTop: spacing.xs,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    helperText: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
      lineHeight: 18,
    },
    recentCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    recentInfo: {
      flex: 1,
      marginRight: spacing.s,
    },
    recentTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    recentSubtitle: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    recentMeta: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    recentUse: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    providerGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    providerCard: {
      width: '48%',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.card,
      alignItems: 'center',
    },
    providerCardActive: {
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    providerIcon: {
      width: 40,
      height: 40,
      borderRadius: 14,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.s,
    },
    providerName: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
      textAlign: 'center',
    },
    providerMeta: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      textAlign: 'center',
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    summaryValue: {
      flexShrink: 1,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      textAlign: 'right',
    },
  });
