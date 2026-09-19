import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type Corridor = {
  id: string;
  country: string;
  country_code?: string;
  currency: string;
  payout_currency?: string;
  rate?: string;
  eta?: string;
  color?: string;
  supported_delivery_methods: string[];
  default_delivery_method?: string;
};

type DeliveryMethod = {
  code: string;
  label: string;
  description?: string;
  account_label?: string;
  account_placeholder?: string;
  provider_label?: string;
  provider_placeholder?: string;
  requires_provider?: boolean;
  requires_phone?: boolean;
  requires_address?: boolean;
};

type Beneficiary = Record<string, any>;

const fallbackDeliveryMethods: DeliveryMethod[] = [
  {
    code: 'BANK_DEPOSIT',
    label: 'Bank Deposit',
    account_label: 'Account Number',
    account_placeholder: 'Enter recipient account number',
    provider_label: 'Bank Name',
    provider_placeholder: 'Enter recipient bank name',
    requires_provider: true,
  },
  {
    code: 'MOBILE_WALLET',
    label: 'Mobile Wallet',
    account_label: 'Wallet Number',
    account_placeholder: 'Enter recipient wallet number',
    provider_label: 'Wallet Provider',
    provider_placeholder: 'Enter wallet provider',
    requires_provider: true,
    requires_phone: true,
  },
  {
    code: 'CASH_PICKUP',
    label: 'Cash Pickup',
    account_label: 'Pickup Contact',
    account_placeholder: 'Enter pickup contact',
    provider_label: 'Pickup Partner',
    provider_placeholder: 'Optional payout partner',
    requires_phone: true,
    requires_address: true,
  },
];

export function RemittanceBeneficiariesScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [search, setSearch] = useState('');
  const activeCurrency = getActiveCurrency();

  const beneficiariesQuery = useQuery({
    queryKey: ['remittance-beneficiaries', search],
    queryFn: () => userService.getRemittanceBeneficiaries({ q: search.trim() || undefined, limit: 50 }),
    staleTime: 20_000,
  });

  const catalogQuery = useQuery({
    queryKey: ['remittance-catalog'],
    queryFn: () => userService.getRemittanceCatalog(),
    staleTime: 60_000,
  });

  const corridors = useMemo<Corridor[]>(() => {
    const rows = Array.isArray(catalogQuery.data?.corridors) ? catalogQuery.data.corridors : [];
    return rows
      .map((row: any) => ({
        id: String(row.id ?? '').trim(),
        country: String(row.country ?? row.name ?? '').trim() || 'Bangladesh',
        country_code: String(row.country_code ?? '').trim() || undefined,
        currency: String(row.currency ?? row.payout_currency ?? 'BDT').trim().toUpperCase(),
        payout_currency: String(row.payout_currency ?? row.currency ?? 'BDT').trim().toUpperCase(),
        rate: String(row.rate ?? '').trim() || undefined,
        eta: String(row.eta ?? '').trim() || undefined,
        color: String(row.color ?? '').trim() || undefined,
        supported_delivery_methods: Array.isArray(row.supported_delivery_methods)
          ? row.supported_delivery_methods.map((value: any) => String(value).trim().toUpperCase()).filter(Boolean)
          : [],
        default_delivery_method: String(row.default_delivery_method ?? '').trim().toUpperCase() || undefined,
      }))
      .filter((row) => row.id);
  }, [catalogQuery.data?.corridors]);

  const deliveryMethodMap = useMemo<Record<string, DeliveryMethod>>(() => {
    const rows = Array.isArray(catalogQuery.data?.delivery_methods)
      ? catalogQuery.data.delivery_methods
      : fallbackDeliveryMethods;

    return rows.reduce<Record<string, DeliveryMethod>>((carry, item: any) => {
      const code = String(item?.code ?? '').trim().toUpperCase();
      if (!code) return carry;
      carry[code] = {
        code,
        label: String(item?.label ?? code.replace(/_/g, ' ')).trim(),
        description: String(item?.description ?? '').trim() || undefined,
        account_label: String(item?.account_label ?? '').trim() || undefined,
        account_placeholder: String(item?.account_placeholder ?? '').trim() || undefined,
        provider_label: String(item?.provider_label ?? '').trim() || undefined,
        provider_placeholder: String(item?.provider_placeholder ?? '').trim() || undefined,
        requires_provider: Boolean(item?.requires_provider),
        requires_phone: Boolean(item?.requires_phone),
        requires_address: Boolean(item?.requires_address),
      };
      return carry;
    }, {});
  }, [catalogQuery.data?.delivery_methods]);

  const purposeOptions = useMemo(() => {
    const rows = Array.isArray(catalogQuery.data?.purposes) ? catalogQuery.data.purposes : [];
    const source = rows.length ? rows : ['Family Support', 'Salary Support', 'Education', 'Medical'];
    return source.map((item: any) => String(item).trim()).filter(Boolean);
  }, [catalogQuery.data?.purposes]);

  const beneficiaries = useMemo<Beneficiary[]>(
    () => (Array.isArray(beneficiariesQuery.data?.beneficiaries) ? beneficiariesQuery.data.beneficiaries : []),
    [beneficiariesQuery.data?.beneficiaries],
  );

  const summary = useMemo(
    () => ({
      total: beneficiaries.length,
      favorites: beneficiaries.filter((item) => Boolean(item.is_favorite)).length,
      recent: beneficiaries.filter((item) => Boolean(item.last_used_at)).length,
    }),
    [beneficiaries],
  );

  const invalidateBeneficiaries = () => {
    queryClient.invalidateQueries({ queryKey: ['remittance-beneficiaries'] }).catch(() => undefined);
    queryClient.invalidateQueries({ queryKey: ['remittance-catalog'] }).catch(() => undefined);
  };

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string | number; payload: Record<string, any> }) =>
      userService.updateRemittanceBeneficiary(id, payload),
    onSuccess: invalidateBeneficiaries,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string | number) => userService.deleteRemittanceBeneficiary(id),
    onSuccess: invalidateBeneficiaries,
  });

  const openBeneficiary = (beneficiary: Beneficiary) => {
    const corridor =
      corridors.find((item) => item.id === String(beneficiary.corridor_id ?? '').trim()) ??
      ({
        id: String(beneficiary.corridor_id ?? 'rm-1'),
        country: String(beneficiary.corridor_country ?? 'Bangladesh'),
        country_code: String(beneficiary.corridor_country_code ?? 'BD'),
        currency: String(beneficiary.payout_currency ?? 'BDT').toUpperCase(),
        payout_currency: String(beneficiary.payout_currency ?? 'BDT').toUpperCase(),
        rate: `1 ${activeCurrency} = 1.0000 ${String(beneficiary.payout_currency ?? 'BDT').toUpperCase()}`,
        eta: 'Processing within 2 hours',
        color: '#16A34A',
        supported_delivery_methods: [String(beneficiary.delivery_method ?? 'BANK_DEPOSIT').toUpperCase()],
        default_delivery_method: String(beneficiary.delivery_method ?? 'BANK_DEPOSIT').toUpperCase(),
      } as Corridor);

    const methodCodes = corridor.supported_delivery_methods?.length
      ? corridor.supported_delivery_methods
      : [String(beneficiary.delivery_method ?? 'BANK_DEPOSIT').toUpperCase()];
    const deliveryMethods = methodCodes
      .map((code) => deliveryMethodMap[String(code).trim().toUpperCase()])
      .filter((item): item is DeliveryMethod => Boolean(item));

    navigation.navigate('RemittanceDetailsScreen', {
      corridor,
      deliveryMethodCode: beneficiary.delivery_method,
      deliveryMethods,
      purposeOptions,
      sourceCurrency: activeCurrency,
      selectedBeneficiary: beneficiary,
      prefillRecipient: {
        recipient_name: beneficiary.recipient_name,
        recipient_phone: beneficiary.recipient_phone,
        recipient_address: beneficiary.recipient_address,
        payout_provider: beneficiary.payout_provider,
        payout_account: beneficiary.payout_account,
        purpose: beneficiary.purpose,
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Beneficiaries"
        subtitle="Saved remittance recipients"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.heroTitle}>Manage beneficiary book</Text>
          <Text style={styles.heroText}>Use saved payout recipients, star your frequent contacts, and remove outdated beneficiary records.</Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Total</Text>
              <Text style={styles.summaryValue}>{summary.total}</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Favorites</Text>
              <Text style={styles.summaryValue}>{summary.favorites}</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Used</Text>
              <Text style={styles.summaryValue}>{summary.recent}</Text>
            </View>
          </View>
        </Card>

        <Card>
          <Input
            label="Search"
            placeholder="Search name, corridor, provider, or account"
            value={search}
            onChangeText={setSearch}
          />
        </Card>

        {beneficiariesQuery.isLoading ? (
          <View style={styles.stateWrap}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.helperText}>Loading saved beneficiaries...</Text>
          </View>
        ) : null}

        {!beneficiariesQuery.isLoading && beneficiariesQuery.isError ? (
          <Card>
            <Text style={styles.errorText}>
              {extractApiErrorMessage(beneficiariesQuery.error, 'Unable to load remittance beneficiaries.')}
            </Text>
          </Card>
        ) : null}

        {!beneficiariesQuery.isLoading && !beneficiariesQuery.isError && beneficiaries.length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle}>No saved beneficiaries yet</Text>
            <Text style={styles.emptyText}>Saved remittance recipients will appear here after you submit your first remittance request.</Text>
            <Button label="Create New Remittance" onPress={() => navigation.navigate('RemittanceScreen')} />
          </Card>
        ) : null}

        {beneficiaries.map((beneficiary) => {
          const isUpdatingFavorite = updateMutation.isPending && String(updateMutation.variables?.id) === String(beneficiary.id);
          const isDeleting = deleteMutation.isPending && String(deleteMutation.variables) === String(beneficiary.id);

          return (
            <Card key={String(beneficiary.id)} style={styles.beneficiaryCard}>
              <View style={styles.beneficiaryHeader}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {String(beneficiary.display_name ?? beneficiary.recipient_name ?? 'R').trim().charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.beneficiaryBody}>
                  <Text style={styles.beneficiaryName}>{beneficiary.display_name ?? beneficiary.recipient_name}</Text>
                  <Text style={styles.beneficiaryMeta}>
                    {beneficiary.corridor_country ?? 'Corridor'} | {beneficiary.delivery_method_label ?? beneficiary.delivery_method}
                  </Text>
                </View>
                <Pressable
                  style={[styles.favoriteButton, beneficiary.is_favorite && styles.favoriteButtonActive]}
                  onPress={() =>
                    updateMutation.mutate({
                      id: beneficiary.id,
                      payload: { is_favorite: !beneficiary.is_favorite },
                    })
                  }
                  disabled={isUpdatingFavorite || isDeleting}
                >
                  <AppIcon
                    ionicon={beneficiary.is_favorite ? 'star' : 'star-outline'}
                    size={16}
                    color={beneficiary.is_favorite ? colors.warning : colors.body}
                  />
                </Pressable>
              </View>

              <View style={styles.infoRow}>
                <AppIcon ionicon="card-outline" size={14} color={colors.body} />
                <Text style={styles.infoText}>
                  {beneficiary.masked_payout_account ?? beneficiary.payout_account}
                  {beneficiary.payout_provider ? ` | ${beneficiary.payout_provider}` : ''}
                </Text>
              </View>

              {beneficiary.recipient_phone ? (
                <View style={styles.infoRow}>
                  <AppIcon ionicon="call-outline" size={14} color={colors.body} />
                  <Text style={styles.infoText}>{beneficiary.recipient_phone}</Text>
                </View>
              ) : null}

              {beneficiary.purpose ? (
                <View style={styles.infoRow}>
                  <AppIcon ionicon="document-text-outline" size={14} color={colors.body} />
                  <Text style={styles.infoText}>{beneficiary.purpose}</Text>
                </View>
              ) : null}

              <Text style={styles.lastUsedText}>
                {beneficiary.last_used_at_diff ? `Last used ${beneficiary.last_used_at_diff}` : 'Saved recipient'}
              </Text>

              <View style={styles.actionRow}>
                <Button
                  label="Use"
                  fullWidth={false}
                  style={styles.actionButton}
                  onPress={() => openBeneficiary(beneficiary)}
                  disabled={isDeleting}
                />
                <Button
                  label={isDeleting ? 'Removing...' : 'Remove'}
                  variant="secondary"
                  fullWidth={false}
                  style={styles.actionButton}
                  onPress={() =>
                    Alert.alert(
                      'Remove beneficiary',
                      'This saved beneficiary will be removed from your remittance book.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Remove',
                          style: 'destructive',
                          onPress: () => deleteMutation.mutate(beneficiary.id),
                        },
                      ],
                    )
                  }
                  disabled={isUpdatingFavorite || isDeleting}
                />
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    heroTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text, marginBottom: spacing.xs },
    heroText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    summaryRow: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    summaryBox: {
      flex: 1,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      borderRadius: 14,
      padding: spacing.s,
    },
    summaryLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    summaryValue: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    stateWrap: { alignItems: 'center', justifyContent: 'center', gap: spacing.s, paddingVertical: spacing.xl },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger, lineHeight: 18 },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.xs },
    emptyText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18, marginBottom: spacing.m },
    beneficiaryCard: { marginBottom: spacing.s },
    beneficiaryHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    avatarText: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
    beneficiaryBody: { flex: 1, minWidth: 0 },
    beneficiaryName: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    beneficiaryMeta: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    favoriteButton: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    favoriteButtonActive: {
      borderColor: colors.warning,
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.16)' : 'rgba(251, 191, 36, 0.12)',
    },
    infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    infoText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    lastUsedText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
    actionRow: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    actionButton: { flex: 1 },
  });
