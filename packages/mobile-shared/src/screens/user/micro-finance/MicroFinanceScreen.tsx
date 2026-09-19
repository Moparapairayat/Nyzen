import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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

type Provider = {
  id: string;
  code?: string;
  name: string;
  location?: string;
  color?: string;
  account_label?: string;
  account_placeholder?: string;
  mobile_label?: string;
  branch_label?: string;
  field_hint?: string;
  min_amount?: number;
  max_amount?: number;
  fee_bdt?: number;
  settlement_eta?: string;
  payment_types?: string[];
  quick_amounts?: number[];
};

type RecentProfile = {
  provider_id?: string;
  provider_name?: string;
  member_id?: string;
  member_name?: string;
  mobile_number?: string;
  branch_name?: string;
  payment_type?: string;
  payout_amount?: number;
  payout_currency?: string;
  created_at_diff?: string;
};

export function MicroFinanceScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const activeCurrency = getActiveCurrency();
  const [selectedProviderId, setSelectedProviderId] = useState('');
  const [selectedPaymentType, setSelectedPaymentType] = useState('');
  const [memberId, setMemberId] = useState('');
  const [memberName, setMemberName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [branchName, setBranchName] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [selectedQuickAmount, setSelectedQuickAmount] = useState<number | null>(null);
  const [providerModalVisible, setProviderModalVisible] = useState(false);
  const [providerQuery, setProviderQuery] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['microfinance-catalog'],
    queryFn: () => userService.getMicrofinanceCatalog(),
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
        color: String(row?.color ?? '').trim() || '#16A34A',
        account_label: String(row?.account_label ?? '').trim() || 'Member ID',
        account_placeholder: String(row?.account_placeholder ?? '').trim() || 'Enter member ID',
        mobile_label: String(row?.mobile_label ?? '').trim() || 'Registered Mobile Number',
        branch_label: String(row?.branch_label ?? '').trim() || 'Branch Name',
        field_hint: String(row?.field_hint ?? '').trim(),
        min_amount: Number(row?.min_amount ?? 0),
        max_amount: Number(row?.max_amount ?? 0),
        fee_bdt: Number(row?.fee_bdt ?? 0),
        settlement_eta: String(row?.settlement_eta ?? '').trim() || 'Processing within 45 minutes',
        payment_types: Array.isArray(row?.payment_types) ? row.payment_types.map((item: any) => String(item ?? '').trim()).filter(Boolean) : [],
        quick_amounts: Array.isArray(row?.quick_amounts) ? row.quick_amounts.map((item: any) => Number(item ?? 0)).filter((item: number) => item > 0) : [],
      }))
      .filter((row) => row.id && row.name);
  }, [catalogQuery.data?.providers]);

  useEffect(() => {
    if (!selectedProviderId && providers.length > 0) {
      setSelectedProviderId(providers[0].id);
    }
  }, [providers, selectedProviderId]);

  const selectedProvider = useMemo(
    () => providers.find((item) => item.id === selectedProviderId) ?? null,
    [providers, selectedProviderId],
  );

  const paymentTypes = useMemo(() => {
    const rows = selectedProvider?.payment_types ?? [];
    return rows.length ? rows : ['Loan Installment'];
  }, [selectedProvider?.payment_types]);

  useEffect(() => {
    if (!paymentTypes.length) return;
    if (!selectedPaymentType || !paymentTypes.includes(selectedPaymentType)) {
      setSelectedPaymentType(paymentTypes[0]);
    }
  }, [paymentTypes, selectedPaymentType]);

  const quickAmountOptions = useMemo(() => {
    const rows = selectedProvider?.quick_amounts ?? [];
    if (rows.length) return rows;
    return [500, 1000, 2000, 5000];
  }, [selectedProvider?.quick_amounts]);

  useEffect(() => {
    if (!selectedQuickAmount && quickAmountOptions.length) {
      setSelectedQuickAmount(quickAmountOptions[0]);
    }
  }, [quickAmountOptions, selectedQuickAmount]);

  const amountValue = useMemo(() => {
    const raw = customAmount.trim() !== '' ? customAmount : selectedQuickAmount ? String(selectedQuickAmount) : '0';
    return Number(raw || 0);
  }, [customAmount, selectedQuickAmount]);

  const amountValidationMessage = useMemo(() => {
    if (!selectedProvider || amountValue <= 0) return null;
    const min = Number(selectedProvider.min_amount ?? 0);
    const max = Number(selectedProvider.max_amount ?? 0);
    if (min > 0 && amountValue < min) {
      return `Minimum amount is ${formatCurrencyAmount(min, 'BDT')}.`;
    }
    if (max > 0 && amountValue > max) {
      return `Maximum amount is ${formatCurrencyAmount(max, 'BDT')}.`;
    }
    return null;
  }, [amountValue, selectedProvider]);

  const walletCard = catalogQuery.data?.source?.wallet ?? {};
  const walletCurrency = String(catalogQuery.data?.active_currency ?? walletCard?.currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const walletBalance = formatCurrencyAmount(Number(walletCard?.available_balance ?? 0), walletCurrency as any);

  const recentProfiles = useMemo<RecentProfile[]>(() => {
    const rows = Array.isArray(catalogQuery.data?.recent_profiles) ? catalogQuery.data.recent_profiles : [];
    return rows.map((row: any) => ({
      provider_id: String(row?.provider_id ?? '').trim(),
      provider_name: String(row?.provider_name ?? '').trim(),
      member_id: String(row?.member_id ?? '').trim(),
      member_name: String(row?.member_name ?? '').trim(),
      mobile_number: String(row?.mobile_number ?? '').trim(),
      branch_name: String(row?.branch_name ?? '').trim(),
      payment_type: String(row?.payment_type ?? '').trim(),
      payout_amount: Number(row?.payout_amount ?? 0),
      payout_currency: String(row?.payout_currency ?? 'BDT').trim().toUpperCase(),
      created_at_diff: String(row?.created_at_diff ?? '').trim(),
    }));
  }, [catalogQuery.data?.recent_profiles]);

  const filteredProviders = useMemo(() => {
    const query = providerQuery.trim().toLowerCase();
    if (!query) return providers;
    return providers.filter((item) => item.name.toLowerCase().includes(query) || String(item.location ?? '').toLowerCase().includes(query));
  }, [providerQuery, providers]);

  useEffect(() => {
    const prefill = route.params?.prefillProfile;
    if (!prefill || providers.length === 0) return;
    const providerId = String(prefill.provider_id ?? '').trim();
    if (providerId && providers.some((item) => item.id === providerId)) {
      setSelectedProviderId(providerId);
    }
    if (prefill.payment_type) setSelectedPaymentType(String(prefill.payment_type));
    if (prefill.member_id) setMemberId(String(prefill.member_id));
    if (prefill.member_name) setMemberName(String(prefill.member_name));
    if (prefill.mobile_number) setMobileNumber(String(prefill.mobile_number));
    if (prefill.branch_name) setBranchName(String(prefill.branch_name));
    if (prefill.national_id) setNationalId(String(prefill.national_id));
    const payoutAmount = Number(prefill.payout_amount ?? 0);
    if (payoutAmount > 0) {
      if (quickAmountOptions.includes(payoutAmount)) {
        setSelectedQuickAmount(payoutAmount);
        setCustomAmount('');
      } else {
        setSelectedQuickAmount(null);
        setCustomAmount(String(payoutAmount));
      }
    }
  }, [providers, quickAmountOptions, route.params?.prefillProfile]);

  const applyRecentProfile = (item: RecentProfile) => {
    setFormError(null);
    if (item.provider_id && providers.some((provider) => provider.id === item.provider_id)) {
      setSelectedProviderId(item.provider_id);
    }
    if (item.payment_type) setSelectedPaymentType(item.payment_type);
    if (item.member_id) setMemberId(item.member_id);
    if (item.member_name) setMemberName(item.member_name);
    if (item.mobile_number) setMobileNumber(item.mobile_number);
    if (item.branch_name) setBranchName(item.branch_name);
    const recentAmount = Number(item.payout_amount ?? 0);
    if (recentAmount > 0) {
      if (quickAmountOptions.includes(recentAmount)) {
        setSelectedQuickAmount(recentAmount);
        setCustomAmount('');
      } else {
        setSelectedQuickAmount(null);
        setCustomAmount(String(recentAmount));
      }
    }
  };

  const canContinue = Boolean(
    selectedProvider &&
      selectedPaymentType &&
      memberId.trim() &&
      memberName.trim() &&
      mobileNumber.trim() &&
      amountValue > 0 &&
      !amountValidationMessage,
  );
  const loadError = catalogQuery.isError ? extractApiErrorMessage(catalogQuery.error, 'Failed to load Bangladesh microfinance institutions.') : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Microfinance"
        subtitle="Bangladesh institution payments"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('MicroFinanceHistoryScreen')}>
            <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>Available Wallet Balance</Text>
              <Text style={styles.heroValue}>{walletBalance}</Text>
              <Text style={styles.heroCaption}>Loan installment, savings, and member collections are submitted to the selected microfinance branch operations team.</Text>
            </View>
            <View style={styles.heroIcon}>
              <AppIcon ionicon="wallet-outline" size={20} color={colors.white} />
            </View>
          </View>
        </LinearGradient>

        {catalogQuery.isLoading ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading Bangladesh microfinance institutions...</Text>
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

        {recentProfiles.length ? (
          <Card>
            <Text style={styles.sectionTitle}>Recent Member Profiles</Text>
            <View style={styles.recentList}>
              {recentProfiles.map((item, index) => (
                <Pressable key={`${item.provider_id ?? item.provider_name}-${item.member_id}-${index}`} style={styles.recentCard} onPress={() => applyRecentProfile(item)}>
                  <View style={styles.recentHeader}>
                    <Text style={styles.recentTitle}>{item.provider_name || 'Microfinance Provider'}</Text>
                    {item.created_at_diff ? <Text style={styles.recentTime}>{item.created_at_diff}</Text> : null}
                  </View>
                  <Text style={styles.recentSubtitle}>{item.member_name || item.member_id}</Text>
                  <Text style={styles.recentMeta}>{[item.member_id, item.payment_type].filter(Boolean).join(' | ')}</Text>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : null}

        <Card>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Institution</Text>
            <Pressable onPress={() => setProviderModalVisible(true)}>
              <Text style={styles.sectionAction}>Change</Text>
            </Pressable>
          </View>
          <Pressable style={styles.selectRow} onPress={() => setProviderModalVisible(true)}>
            <View style={[styles.providerIcon, { backgroundColor: `${selectedProvider?.color ?? colors.primary}1A`, borderColor: selectedProvider?.color ?? colors.primary }]}>
              <AppIcon ionicon="business-outline" size={18} color={selectedProvider?.color ?? colors.primary} />
            </View>
            <View style={styles.selectInfo}>
              <Text style={styles.selectValue}>{selectedProvider?.name ?? 'Select institution'}</Text>
              <Text style={styles.selectHint}>{selectedProvider?.location ?? 'Bangladesh'}</Text>
            </View>
            <AppIcon ionicon="chevron-down" size={18} color={colors.body} />
          </Pressable>
          {selectedProvider?.field_hint ? <Text style={styles.helperText}>{selectedProvider.field_hint}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Member Profile</Text>
          <Input
            label={selectedProvider?.account_label || 'Member ID'}
            placeholder={selectedProvider?.account_placeholder || 'Enter member ID'}
            value={memberId}
            onChangeText={setMemberId}
          />
          <Input label="Member Name" placeholder="Enter member name" value={memberName} onChangeText={setMemberName} />
          <Input
            label={selectedProvider?.mobile_label || 'Registered Mobile Number'}
            placeholder="Enter mobile number"
            value={mobileNumber}
            onChangeText={setMobileNumber}
            keyboardType="phone-pad"
          />
          <Input
            label={selectedProvider?.branch_label || 'Branch Name'}
            placeholder="Enter branch or area office"
            value={branchName}
            onChangeText={setBranchName}
          />
          <Input
            label="National ID (Optional)"
            placeholder="Enter NID number"
            value={nationalId}
            onChangeText={setNationalId}
            keyboardType="numeric"
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Payment Type</Text>
          <View style={styles.chipRow}>
            {paymentTypes.map((type) => (
              <Chip key={type} label={type} selected={selectedPaymentType === type} onPress={() => setSelectedPaymentType(type)} />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Amount</Text>
          <View style={styles.chipRow}>
            {quickAmountOptions.map((amount) => (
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
            placeholder={`Min ${selectedProvider?.min_amount ?? 100} - Max ${selectedProvider?.max_amount ?? 50000}`}
            keyboardType="numeric"
            value={customAmount}
            onChangeText={(value) => {
              setCustomAmount(value);
              if (value.trim() !== '') setSelectedQuickAmount(null);
            }}
          />
          <View style={styles.quoteRow}>
            <Text style={styles.quoteLabel}>Institution Receives</Text>
            <Text style={styles.quoteValue}>{formatCurrencyAmount(amountValue, 'BDT')}</Text>
          </View>
          <View style={styles.quoteRow}>
            <Text style={styles.quoteLabel}>Service Fee</Text>
            <Text style={styles.quoteValue}>{formatCurrencyAmount(Number(selectedProvider?.fee_bdt ?? 0), 'BDT')}</Text>
          </View>
          {selectedProvider?.settlement_eta ? (
            <Text style={styles.helperText}>Estimated processing: {selectedProvider.settlement_eta}</Text>
          ) : null}
          {amountValidationMessage ? <Text style={styles.errorText}>{amountValidationMessage}</Text> : null}
        </Card>

        <Button
          label="Continue to Review"
          disabled={!canContinue}
          onPress={() => {
            if (!canContinue || !selectedProvider) {
              setFormError('Complete the required member profile and amount fields to continue.');
              return;
            }
            setFormError(null);
            navigation.navigate('MicroFinanceReviewScreen', {
              provider: selectedProvider,
              paymentType: selectedPaymentType,
              memberId: memberId.trim(),
              memberName: memberName.trim(),
              mobileNumber: mobileNumber.trim(),
              nationalId: nationalId.trim() || undefined,
              branchName: branchName.trim() || undefined,
              amount: amountValue,
            });
          }}
        />
      </ScrollView>

      <Modal visible={providerModalVisible} transparent animationType="fade" onRequestClose={() => setProviderModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Institution</Text>
              <Pressable onPress={() => setProviderModalVisible(false)}>
                <AppIcon ionicon="close" size={20} color={colors.text} />
              </Pressable>
            </View>
            <Input label="Search" placeholder="Search institution" value={providerQuery} onChangeText={setProviderQuery} />
            <ScrollView style={styles.modalList} showsVerticalScrollIndicator={false}>
              {filteredProviders.map((item) => (
                <Pressable
                  key={item.id}
                  style={[styles.modalRow, selectedProviderId === item.id && styles.modalRowActive]}
                  onPress={() => {
                    setSelectedProviderId(item.id);
                    setProviderModalVisible(false);
                  }}
                >
                  <View style={[styles.providerIcon, { backgroundColor: `${item.color ?? colors.primary}1A`, borderColor: item.color ?? colors.primary }]}>
                    <AppIcon ionicon="business-outline" size={18} color={item.color ?? colors.primary} />
                  </View>
                  <View style={styles.modalInfo}>
                    <Text style={styles.modalValue}>{item.name}</Text>
                    <Text style={styles.modalHint}>{item.location || 'Bangladesh'}</Text>
                  </View>
                  {selectedProviderId === item.id ? <AppIcon ionicon="checkmark-circle" size={18} color={colors.primary} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type ShadowTokens = ReturnType<typeof useTheme>['shadows'];

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ShadowTokens) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    iconButton: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    heroCard: { borderRadius: 22, padding: spacing.l, marginBottom: spacing.m },
    heroTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.s },
    heroLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: 0.3 },
    heroValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 24, color: colors.white },
    heroCaption: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.86)', maxWidth: 250 },
    heroIcon: {
      width: 48,
      height: 48,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger, lineHeight: 18 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.s },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    sectionAction: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
    recentList: { gap: spacing.s },
    recentCard: {
      borderRadius: 16,
      padding: spacing.s,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    recentHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.s },
    recentTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    recentTime: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    recentSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.text },
    recentMeta: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    selectRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 18,
      padding: spacing.s,
      backgroundColor: colors.surfaceAlt,
      marginBottom: spacing.s,
    },
    providerIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    selectInfo: { flex: 1, minWidth: 0 },
    selectValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    selectHint: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
    quoteRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.s, marginBottom: spacing.xs },
    quoteLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    quoteValue: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      padding: spacing.l,
      justifyContent: 'center',
    },
    modalCard: {
      borderRadius: 22,
      backgroundColor: colors.surface,
      padding: spacing.m,
      maxHeight: '78%',
      ...shadows.lift,
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.s },
    modalTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    modalList: { marginTop: spacing.s },
    modalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    modalRowActive: { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : `${colors.primary}08` },
    modalInfo: { flex: 1, minWidth: 0 },
    modalValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    modalHint: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
  });
