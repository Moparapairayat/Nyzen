import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { userService } from '../../../services/ui/user';
import { Button, Card, Chip, Input, ListItem, TopBar, fonts, gradients, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Corridor = {
  id: string;
  name?: string;
  country: string;
  country_code?: string;
  currency: string;
  payout_currency?: string;
  rate: string;
  fx_rate?: number;
  base_fee?: number;
  base_fee_currency?: string;
  base_fee_source_amount?: number;
  base_fee_source_currency?: string;
  eta: string;
  color: string;
  min_amount?: number;
  max_amount?: number;
  popular?: boolean;
  fee_note?: string;
  default_delivery_method?: string;
  supported_delivery_methods: string[];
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

type Beneficiary = {
  id: string | number;
  display_name?: string;
  nickname?: string | null;
  recipient_name: string;
  recipient_phone?: string | null;
  recipient_address?: string | null;
  corridor_id: string;
  corridor_country?: string | null;
  delivery_method: string;
  payout_account: string;
  masked_payout_account?: string | null;
  payout_provider?: string | null;
  purpose?: string | null;
  is_favorite?: boolean;
};

export function RemittanceScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const [corridorModalVisible, setCorridorModalVisible] = useState(false);
  const [corridorQuery, setCorridorQuery] = useState('');
  const [selectedCorridorId, setSelectedCorridorId] = useState('');
  const [selectedDeliveryCode, setSelectedDeliveryCode] = useState('');
  const activeCurrency = getActiveCurrency();

  const remittanceCatalogQuery = useQuery({
    queryKey: ['remittance-catalog'],
    queryFn: () => userService.getRemittanceCatalog(),
    staleTime: 60_000,
  });

  const corridorSource = useMemo<Corridor[]>(() => {
    const rows = remittanceCatalogQuery.data?.corridors;
    if (!Array.isArray(rows) || rows.length === 0) return [];

    return rows
      .map((row: any) => ({
        id: String(row.id ?? '').trim(),
        name: String(row.name ?? row.country ?? '').trim(),
        country: String(row.country ?? row.name ?? '').trim() || 'Remittance Corridor',
        country_code: String(row.country_code ?? '').trim() || undefined,
        currency: String(row.currency ?? row.payout_currency ?? 'USD').trim().toUpperCase(),
        payout_currency: String(row.payout_currency ?? row.currency ?? 'USD').trim().toUpperCase(),
        rate: String(row.rate ?? '').trim() || `1 ${activeCurrency} = 1.0000 ${activeCurrency}`,
        fx_rate: Number(row.fx_rate ?? 1),
        base_fee: Number(row.base_fee ?? 0),
        base_fee_currency: String(row.base_fee_currency ?? row.currency ?? 'USD').trim().toUpperCase(),
        base_fee_source_amount: Number(row.base_fee_source_amount ?? row.base_fee ?? 0),
        base_fee_source_currency: String(row.base_fee_source_currency ?? activeCurrency).trim().toUpperCase(),
        eta: String(row.eta ?? 'Processing within 2 hours').trim(),
        color: String(row.color ?? '#14B8A6').trim() || '#14B8A6',
        min_amount: Number(row.min_amount ?? 0),
        max_amount: Number(row.max_amount ?? 0),
        popular: Boolean(row.popular),
        fee_note: String(row.fee_note ?? '').trim() || undefined,
        default_delivery_method: String(row.default_delivery_method ?? '').trim().toUpperCase() || undefined,
        supported_delivery_methods: Array.isArray(row.supported_delivery_methods)
          ? row.supported_delivery_methods.map((value: any) => String(value).trim().toUpperCase()).filter(Boolean)
          : [],
      }))
      .filter((row) => row.id && row.country);
  }, [activeCurrency, remittanceCatalogQuery.data?.corridors]);

  const deliveryMethodMap = useMemo<Record<string, DeliveryMethod>>(() => {
    const rows = remittanceCatalogQuery.data?.delivery_methods;
    const source = Array.isArray(rows) && rows.length ? rows : [];

    return source.reduce<Record<string, DeliveryMethod>>((carry, item: any) => {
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
  }, [remittanceCatalogQuery.data?.delivery_methods]);

  const selectedCorridor = useMemo(
    () => corridorSource.find((item) => item.id === selectedCorridorId) ?? corridorSource[0] ?? null,
    [corridorSource, selectedCorridorId],
  );

  const availableDeliveryMethods = useMemo(() => {
    if (!selectedCorridor) return [] as DeliveryMethod[];
    const codes = selectedCorridor.supported_delivery_methods?.length
      ? selectedCorridor.supported_delivery_methods
      : Object.keys(deliveryMethodMap);

    return codes
      .map((code) => deliveryMethodMap[String(code).trim().toUpperCase()])
      .filter((item): item is DeliveryMethod => Boolean(item));
  }, [deliveryMethodMap, selectedCorridor]);

  const selectedDeliveryMethod = useMemo(
    () =>
      availableDeliveryMethods.find((item) => item.code === selectedDeliveryCode) ??
      availableDeliveryMethods[0] ??
      null,
    [availableDeliveryMethods, selectedDeliveryCode],
  );

  const purposeSource = useMemo(() => {
    const rows = remittanceCatalogQuery.data?.purposes;
    if (!Array.isArray(rows) || rows.length === 0) return [];
    return rows.map((item: any) => String(item).trim()).filter(Boolean);
  }, [remittanceCatalogQuery.data?.purposes]);

  const beneficiarySource = useMemo<Beneficiary[]>(() => {
    const rows = remittanceCatalogQuery.data?.beneficiaries;
    if (!Array.isArray(rows)) return [];

    return rows
      .map((row: any) => ({
        id: row.id,
        display_name: String(row.display_name ?? row.nickname ?? row.recipient_name ?? '').trim(),
        nickname: row.nickname ? String(row.nickname).trim() : null,
        recipient_name: String(row.recipient_name ?? '').trim(),
        recipient_phone: row.recipient_phone ? String(row.recipient_phone).trim() : null,
        recipient_address: row.recipient_address ? String(row.recipient_address).trim() : null,
        corridor_id: String(row.corridor_id ?? '').trim(),
        corridor_country: row.corridor_country ? String(row.corridor_country).trim() : null,
        delivery_method: String(row.delivery_method ?? '').trim().toUpperCase(),
        payout_account: String(row.payout_account ?? '').trim(),
        masked_payout_account: row.masked_payout_account ? String(row.masked_payout_account).trim() : null,
        payout_provider: row.payout_provider ? String(row.payout_provider).trim() : null,
        purpose: row.purpose ? String(row.purpose).trim() : null,
        is_favorite: Boolean(row.is_favorite),
      }))
      .filter((row) => row.id && row.recipient_name && row.corridor_id && row.delivery_method && row.payout_account);
  }, [remittanceCatalogQuery.data?.beneficiaries]);

  useEffect(() => {
    if (!selectedCorridorId && corridorSource[0]?.id) {
      setSelectedCorridorId(corridorSource[0].id);
    }
  }, [corridorSource, selectedCorridorId]);

  useEffect(() => {
    if (!selectedCorridor) return;
    const codes = selectedCorridor.supported_delivery_methods?.length
      ? selectedCorridor.supported_delivery_methods
      : Object.keys(deliveryMethodMap);
    if (selectedDeliveryCode && codes.includes(selectedDeliveryCode)) return;
    const preferredCode = String(selectedCorridor.default_delivery_method ?? codes[0] ?? '').trim().toUpperCase();
    const nextCode = preferredCode || String(codes[0] ?? '').trim().toUpperCase();
    if (nextCode) setSelectedDeliveryCode(nextCode);
  }, [deliveryMethodMap, selectedCorridor, selectedDeliveryCode]);

  const filteredCorridors = useMemo(() => {
    const query = corridorQuery.trim().toLowerCase();
    if (!query) return corridorSource;

    return corridorSource.filter((corridor) => {
      return corridor.country.toLowerCase().includes(query)
        || String(corridor.country_code ?? '').toLowerCase().includes(query)
        || corridor.currency.toLowerCase().includes(query);
    });
  }, [corridorQuery, corridorSource]);

  const continueDisabled = !selectedCorridor || !selectedDeliveryMethod || remittanceCatalogQuery.isLoading;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Remittance"
        subtitle="Step 1 of 3"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <View style={styles.iconButtonRow}>
            <Pressable style={styles.iconButton} onPress={() => navigation.navigate('RemittanceBeneficiariesScreen')}>
              <AppIcon ionicon="people-outline" size={18} color={colors.primary} />
            </Pressable>
            <Pressable style={styles.iconButton} onPress={() => navigation.navigate('RemittanceHistoryScreen')}>
              <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
            </Pressable>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroTitle}>Send money with verified payout corridors</Text>
          <Text style={styles.heroSubtitle}>Choose the destination, payout path, and live corridor quote before confirmation.</Text>
        </LinearGradient>

        {beneficiarySource.length ? (
          <Card>
            <View style={styles.savedHeaderRow}>
              <Text style={styles.sectionTitle}>Saved Beneficiaries</Text>
              <Pressable onPress={() => navigation.navigate('RemittanceBeneficiariesScreen')}>
                <Text style={styles.savedHint}>Manage</Text>
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.savedList}>
              {beneficiarySource.slice(0, 8).map((beneficiary) => {
                const beneficiaryCorridor = corridorSource.find((item) => item.id === beneficiary.corridor_id) ?? selectedCorridor ?? corridorSource[0] ?? null;
                const supportedCodes = beneficiaryCorridor?.supported_delivery_methods?.length
                  ? beneficiaryCorridor.supported_delivery_methods
                  : Object.keys(deliveryMethodMap);
                const beneficiaryMethods = supportedCodes
                  .map((code) => deliveryMethodMap[String(code).trim().toUpperCase()])
                  .filter((item): item is DeliveryMethod => Boolean(item));

                return (
                  <Pressable
                    key={String(beneficiary.id)}
                    style={styles.savedCard}
                    onPress={() =>
                      navigation.navigate('RemittanceDetailsScreen', {
                        corridor: beneficiaryCorridor,
                        deliveryMethodCode: beneficiary.delivery_method,
                        deliveryMethods: beneficiaryMethods,
                        purposeOptions: purposeSource,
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
                      })
                    }
                  >
                    <View style={styles.savedAvatar}>
                      <AppIcon ionicon={beneficiary.is_favorite ? 'star' : 'people-outline'} size={14} color={colors.primary} />
                    </View>
                    <Text style={styles.savedTitle} numberOfLines={1}>
                      {beneficiary.display_name || beneficiary.recipient_name}
                    </Text>
                    <Text style={styles.savedSubtitle} numberOfLines={1}>
                      {beneficiary.corridor_country || beneficiaryCorridor?.country || 'Corridor'}
                    </Text>
                    <Text style={styles.savedMeta} numberOfLines={1}>
                      {beneficiary.masked_payout_account || beneficiary.payout_account}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Choose Corridor</Text>
          <Pressable style={styles.selectInput} onPress={() => setCorridorModalVisible(true)}>
            <View style={styles.selectRow}>
              <View style={[styles.selectBadge, { backgroundColor: `${selectedCorridor?.color ?? colors.primary}1A` }]}>
                <AppIcon ionicon="globe-outline" size={14} color={selectedCorridor?.color ?? colors.primary} />
              </View>
              <View style={styles.selectBody}>
                <Text style={styles.selectLabel}>Destination</Text>
                <Text style={styles.selectValue}>{selectedCorridor?.country ?? 'Select corridor'}</Text>
                {selectedCorridor ? <Text style={styles.selectHint}>{selectedCorridor.rate}</Text> : null}
                {selectedCorridor ? (
                  <Text style={styles.selectMeta}>
                    Base fee {formatCurrencyAmount(selectedCorridor.base_fee_source_amount ?? 0, activeCurrency)} | ETA {selectedCorridor.eta}
                  </Text>
                ) : null}
              </View>
            </View>
            <Text style={styles.selectCurrency}>{selectedCorridor?.currency ?? ''}</Text>
          </Pressable>
          {selectedCorridor?.fee_note ? <Text style={styles.cardHint}>{selectedCorridor.fee_note}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Delivery Method</Text>
          <View style={styles.chipRow}>
            {availableDeliveryMethods.map((method) => (
              <Chip
                key={method.code}
                label={method.label}
                selected={selectedDeliveryMethod?.code === method.code}
                onPress={() => setSelectedDeliveryCode(method.code)}
              />
            ))}
          </View>
          {selectedDeliveryMethod?.description ? (
            <Text style={styles.cardHint}>{selectedDeliveryMethod.description}</Text>
          ) : null}
        </Card>

        {remittanceCatalogQuery.isError ? (
          <Card>
            <Text style={styles.errorText}>Unable to load live remittance corridors right now.</Text>
          </Card>
        ) : null}

        {!remittanceCatalogQuery.isLoading && !remittanceCatalogQuery.isError && (!corridorSource.length || !availableDeliveryMethods.length) ? (
          <Card>
            <Text style={styles.errorText}>Remittance setup is unavailable right now. Reload the screen after the backend catalog is restored.</Text>
          </Card>
        ) : null}

        <Button
          label="Continue"
          onPress={() =>
            navigation.navigate('RemittanceDetailsScreen', {
              corridor: selectedCorridor,
              deliveryMethodCode: selectedDeliveryMethod?.code,
              deliveryMethods: availableDeliveryMethods,
              purposeOptions: purposeSource,
              sourceCurrency: activeCurrency,
            })
          }
          disabled={continueDisabled}
        />
      </ScrollView>

      <Modal transparent visible={corridorModalVisible} animationType="slide" onRequestClose={() => setCorridorModalVisible(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setCorridorModalVisible(false)}>
          <Pressable style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Choose Corridor</Text>
            <Input
              label="Search"
              placeholder="Search by country or currency"
              value={corridorQuery}
              onChangeText={setCorridorQuery}
            />
            <ScrollView style={styles.modalList} showsVerticalScrollIndicator={false}>
              {filteredCorridors.map((corridor) => {
                const selected = selectedCorridor?.id === corridor.id;
                return (
                  <ListItem
                    key={corridor.id}
                    title={corridor.country}
                    subtitle={`${corridor.rate} | Base fee ${formatCurrencyAmount(corridor.base_fee_source_amount ?? 0, activeCurrency)} | ETA ${corridor.eta}`}
                    left={
                      <View style={[styles.corridorIcon, { backgroundColor: `${corridor.color}1A`, borderColor: corridor.color }]}>
                        <AppIcon ionicon="globe-outline" size={16} color={corridor.color} />
                      </View>
                    }
                    right={<Text style={[styles.modalCurrency, selected && styles.modalCurrencyActive]}>{corridor.currency}</Text>}
                    onPress={() => {
                      setSelectedCorridorId(corridor.id);
                      setCorridorModalVisible(false);
                    }}
                  />
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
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
      borderRadius: 22,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
      lineHeight: 18,
    },
    savedHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    savedHint: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    savedList: {
      gap: spacing.s,
    },
    savedCard: {
      width: 150,
      borderRadius: 16,
      padding: spacing.s,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
    },
    savedAvatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(31, 132, 118, 0.18)' : colors.white,
      marginBottom: spacing.s,
    },
    savedTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    savedSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    savedMeta: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    selectInput: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    selectRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      flex: 1,
      minWidth: 0,
    },
    selectBody: {
      flex: 1,
      minWidth: 0,
    },
    selectBadge: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    selectLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    selectValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    selectHint: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    selectMeta: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    selectCurrency: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.primary,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    cardHint: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.4)',
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: colors.surface,
      padding: spacing.m,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      maxHeight: '80%',
    },
    modalTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
      marginBottom: spacing.m,
    },
    modalList: {
      marginTop: spacing.s,
    },
    modalCurrency: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.body,
    },
    modalCurrencyActive: {
      color: colors.primary,
    },
    corridorIcon: {
      width: 32,
      height: 32,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconButtonRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
  });
