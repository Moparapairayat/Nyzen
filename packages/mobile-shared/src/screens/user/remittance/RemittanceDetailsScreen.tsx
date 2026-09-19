import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency, getCurrencySymbol } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Corridor = {
  id: string;
  country: string;
  country_code?: string;
  currency: string;
  payout_currency?: string;
  rate: string;
  eta: string;
  color: string;
  min_amount?: number;
  max_amount?: number;
  fee_note?: string;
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

export function RemittanceDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const corridor: Corridor | null =
    route.params?.corridor && typeof route.params.corridor === 'object'
      ? (route.params.corridor as Corridor)
      : null;
  const deliveryMethods: DeliveryMethod[] =
    Array.isArray(route.params?.deliveryMethods) && route.params.deliveryMethods.length
      ? route.params.deliveryMethods
      : [];
  const purposeOptions: string[] =
    Array.isArray(route.params?.purposeOptions) && route.params.purposeOptions.length
      ? route.params.purposeOptions.map((item: any) => String(item).trim()).filter(Boolean)
      : [];
  const sourceCurrency = String(route.params?.sourceCurrency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const prefillRecipient = route.params?.prefillRecipient ?? route.params?.selectedBeneficiary ?? {};
  const selectedBeneficiary = route.params?.selectedBeneficiary ?? null;
  const missingWorkflowConfig = !corridor || deliveryMethods.length === 0;
  const [selectedDeliveryCode, setSelectedDeliveryCode] = useState(
    String(route.params?.deliveryMethodCode ?? corridor?.default_delivery_method ?? deliveryMethods[0]?.code ?? '')
      .trim()
      .toUpperCase(),
  );
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState(String(prefillRecipient.purpose ?? purposeOptions[0] ?? '').trim());
  const [recipientName, setRecipientName] = useState(String(prefillRecipient.recipient_name ?? '').trim());
  const [recipientPhone, setRecipientPhone] = useState(String(prefillRecipient.recipient_phone ?? '').trim());
  const [recipientAddress, setRecipientAddress] = useState(String(prefillRecipient.recipient_address ?? '').trim());
  const [payoutProvider, setPayoutProvider] = useState(String(prefillRecipient.payout_provider ?? '').trim());
  const [payoutAccount, setPayoutAccount] = useState(String(prefillRecipient.payout_account ?? '').trim());
  const [note, setNote] = useState('');
  const [saveBeneficiary, setSaveBeneficiary] = useState(Boolean(selectedBeneficiary?.id));
  const [beneficiaryNickname, setBeneficiaryNickname] = useState(
    String(selectedBeneficiary?.nickname ?? selectedBeneficiary?.display_name ?? '').trim(),
  );
  const [markFavorite, setMarkFavorite] = useState(Boolean(selectedBeneficiary?.is_favorite));
  const [quoteClock, setQuoteClock] = useState(Date.now());
  const currencySymbol = getCurrencySymbol(((corridor?.currency ?? sourceCurrency) || sourceCurrency) as any);

  const selectedDeliveryMethod = useMemo(
    () =>
      deliveryMethods.find((item) => item.code === selectedDeliveryCode) ??
      deliveryMethods[0] ??
      null,
    [deliveryMethods, selectedDeliveryCode],
  );

  useEffect(() => {
    if (!corridor) return;
    const supportedCodes = Array.isArray(corridor.supported_delivery_methods) && corridor.supported_delivery_methods.length
      ? corridor.supported_delivery_methods
      : deliveryMethods.map((item) => item.code);
    if (supportedCodes.includes(selectedDeliveryCode)) return;
    if (supportedCodes[0]) setSelectedDeliveryCode(supportedCodes[0]);
  }, [corridor, corridor?.supported_delivery_methods, deliveryMethods, selectedDeliveryCode]);

  const amountValue = Number(amount || 0);
  const requiresPhone = Boolean(selectedDeliveryMethod?.requires_phone);
  const requiresAddress = Boolean(selectedDeliveryMethod?.requires_address);
  const requiresProvider = Boolean(selectedDeliveryMethod?.requires_provider);

  const previewParams = useMemo(() => ({
    beneficiary_id: selectedBeneficiary?.id,
    corridor_id: corridor?.id ?? '',
    delivery_method: selectedDeliveryMethod?.code ?? '',
    recipient_name: recipientName.trim(),
    recipient_phone: recipientPhone.trim() || undefined,
    recipient_address: recipientAddress.trim() || undefined,
    payout_account: payoutAccount.trim(),
    payout_provider: payoutProvider.trim() || undefined,
    amount: amountValue,
    currency: sourceCurrency,
    purpose,
    note: note.trim() || undefined,
  }), [amountValue, corridor?.id, note, payoutAccount, payoutProvider, purpose, recipientAddress, recipientName, recipientPhone, selectedBeneficiary?.id, selectedDeliveryMethod?.code, sourceCurrency]);

  const previewEnabled = Boolean(
    !missingWorkflowConfig
      && corridor?.id
      && selectedDeliveryMethod?.code
      && recipientName.trim()
      && payoutAccount.trim()
      && amountValue > 0
      && purpose
      && (!requiresPhone || recipientPhone.trim())
      && (!requiresAddress || recipientAddress.trim())
      && (!requiresProvider || payoutProvider.trim()),
  );

  const [debouncedPreviewParams, setDebouncedPreviewParams] = useState(previewParams);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedPreviewParams(previewParams), 450);
    return () => clearTimeout(timer);
  }, [previewParams]);

  const previewQuery = useQuery({
    queryKey: ['remittance-preview', debouncedPreviewParams],
    queryFn: () => userService.getRemittancePreview(debouncedPreviewParams),
    enabled: previewEnabled,
    retry: false,
  });

  const preview = previewQuery.data;
  const quote = preview?.quote ?? null;
  const quoteExpiresAt = quote?.expires_at ? new Date(String(quote.expires_at)).getTime() : null;
  const quoteSecondsRemaining = quoteExpiresAt ? Math.max(0, Math.floor((quoteExpiresAt - quoteClock) / 1000)) : null;
  const quoteExpired = quoteSecondsRemaining !== null && quoteSecondsRemaining <= 0;
  const quoteError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, 'Unable to calculate this remittance quote.')
    : null;

  useEffect(() => {
    if (!quoteExpiresAt) return;
    setQuoteClock(Date.now());
    const timer = setInterval(() => setQuoteClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quoteExpiresAt]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Remittance" subtitle="Step 2 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {missingWorkflowConfig ? (
          <Card>
            <Text style={styles.sectionTitle}>Transfer Setup Missing</Text>
            <Text style={styles.helperText}>
              This remittance flow needs a live corridor and payout method from the backend. Go back and start again from the Remittance screen.
            </Text>
          </Card>
        ) : null}

        {selectedBeneficiary ? (
          <Card>
            <Text style={styles.sectionTitle}>Saved Beneficiary</Text>
            <View style={styles.savedBeneficiaryRow}>
              <View style={styles.savedBeneficiaryIcon}>
                <Text style={styles.savedBeneficiaryInitial}>
                  {String(selectedBeneficiary.display_name ?? selectedBeneficiary.recipient_name ?? 'R').trim().charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.savedBeneficiaryBody}>
                <Text style={styles.savedBeneficiaryTitle}>
                  {String(selectedBeneficiary.display_name ?? selectedBeneficiary.recipient_name ?? 'Recipient')}
                </Text>
                <Text style={styles.savedBeneficiaryText}>
                  {String(selectedBeneficiary.masked_payout_account ?? selectedBeneficiary.payout_account ?? '')}
                </Text>
                {selectedBeneficiary.last_used_at_diff ? (
                  <Text style={styles.savedBeneficiaryText}>Last used {String(selectedBeneficiary.last_used_at_diff)}</Text>
                ) : null}
              </View>
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Corridor</Text>
          <Text style={styles.corridorTitle}>{corridor?.country ?? '--'}</Text>
          <Text style={styles.corridorSubtitle}>{corridor?.rate ?? '--'}</Text>
          <Text style={styles.corridorMeta}>{corridor?.eta ?? '--'}</Text>
          {corridor?.fee_note ? <Text style={styles.helperText}>{corridor.fee_note}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Payout Method</Text>
          <View style={styles.chipRow}>
            {deliveryMethods.map((item) => (
              <Chip
                key={item.code}
                label={item.label}
                selected={selectedDeliveryCode === item.code}
                onPress={() => setSelectedDeliveryCode(item.code)}
              />
            ))}
          </View>
          {selectedDeliveryMethod?.description ? <Text style={styles.helperText}>{selectedDeliveryMethod.description}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Recipient Details</Text>
          <Input label="Recipient Name" placeholder="Enter recipient name" value={recipientName} onChangeText={setRecipientName} />
          <Input
            label={requiresPhone ? 'Recipient Phone' : 'Recipient Phone (Optional)'}
            placeholder="Enter phone number"
            keyboardType="phone-pad"
            value={recipientPhone}
            onChangeText={setRecipientPhone}
          />
          {requiresAddress ? (
            <Input
              label="Recipient Address"
              placeholder="Enter recipient address"
              value={recipientAddress}
              onChangeText={setRecipientAddress}
            />
          ) : null}
          {requiresProvider ? (
            <Input
              label={selectedDeliveryMethod?.provider_label ?? 'Provider'}
              placeholder={selectedDeliveryMethod?.provider_placeholder ?? 'Enter provider'}
              value={payoutProvider}
              onChangeText={setPayoutProvider}
            />
          ) : null}
          <Input
            label={selectedDeliveryMethod?.account_label ?? 'Account'}
            placeholder={selectedDeliveryMethod?.account_placeholder ?? 'Enter payout account'}
            value={payoutAccount}
            onChangeText={setPayoutAccount}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Beneficiary</Text>
          {selectedBeneficiary ? (
            <Text style={styles.helperText}>This transfer uses a saved beneficiary. Updated details will refresh the saved record after submission.</Text>
          ) : (
            <Pressable style={[styles.saveToggle, saveBeneficiary && styles.saveToggleActive]} onPress={() => setSaveBeneficiary((value) => !value)}>
              <View style={styles.saveToggleCopy}>
                <Text style={styles.saveToggleTitle}>Save this recipient</Text>
                <Text style={styles.saveToggleText}>Reuse this payout profile for future remittance transfers.</Text>
              </View>
              <AppIcon
                ionicon={saveBeneficiary ? 'checkmark-circle' : 'ellipse-outline'}
                size={20}
                color={saveBeneficiary ? colors.success : colors.muted}
              />
            </Pressable>
          )}
          {(saveBeneficiary || selectedBeneficiary) ? (
            <>
              <Input
                label="Beneficiary Nickname (Optional)"
                placeholder="Example: Family in Dhaka"
                value={beneficiaryNickname}
                onChangeText={setBeneficiaryNickname}
              />
              {!selectedBeneficiary ? (
                <Pressable style={[styles.favoriteToggle, markFavorite && styles.favoriteToggleActive]} onPress={() => setMarkFavorite((value) => !value)}>
                  <AppIcon ionicon={markFavorite ? 'star' : 'star-outline'} size={16} color={markFavorite ? colors.warning : colors.body} />
                  <Text style={styles.favoriteToggleText}>Mark as favorite</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Payout Amount</Text>
          <View style={styles.amountInputWrap}>
            <Text style={styles.currencySymbol}>{currencySymbol}</Text>
            <TextInput
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={colors.muted}
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />
          </View>
          <Text style={styles.amountCaption}>Recipient receives {corridor?.currency ?? '--'}. Wallet debit will be calculated in {sourceCurrency}.</Text>
          <View style={styles.chipRow}>
            {purposeOptions.map((item) => (
              <Chip key={item} label={item} selected={purpose === item} onPress={() => setPurpose(item)} />
            ))}
          </View>
          <Input label="Note (Optional)" placeholder="Add a transfer note" value={note} onChangeText={setNote} />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Live Quote</Text>
          {!previewEnabled ? (
            <Text style={styles.helperText}>Complete the recipient details and amount to load the live remittance quote.</Text>
          ) : null}
          {previewQuery.isLoading ? <Text style={styles.helperText}>Calculating corridor FX, fees, and wallet debit...</Text> : null}
          {quoteError ? <Text style={styles.errorText}>{quoteError}</Text> : null}
          {quote ? (
            <>
              <View style={styles.quoteHeaderRow}>
                <Text style={styles.quoteStateText}>{quoteExpired ? 'Quote expired' : 'Quote locked'}</Text>
                <Text style={[styles.quoteStateText, quoteExpired && styles.quoteExpiredText]}>
                  {quoteExpired ? 'Refresh required' : `${Math.floor((quoteSecondsRemaining ?? 0) / 60)}:${String((quoteSecondsRemaining ?? 0) % 60).padStart(2, '0')}`}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Recipient Gets</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(quote.recipient_gets ?? quote.payout_amount ?? 0, (corridor?.currency ?? sourceCurrency) as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Wallet Debit</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(quote.total_debit ?? 0, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Wallet Fee</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(quote.source_fee ?? 0, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Balance After Transfer</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(preview?.source?.wallet?.post_transfer_balance ?? 0, sourceCurrency as any)}</Text>
              </View>
              <Text style={styles.helperText}>{quote.fx_label ?? ''}</Text>
              <Text style={styles.helperText}>{quote.fee_note ?? ''}</Text>
              <Text style={styles.helperText}>{quote.settlement_eta ?? corridor?.eta ?? ''}</Text>
              {quoteExpired ? (
                <Pressable style={styles.refreshQuoteButton} onPress={() => previewQuery.refetch()}>
                  <AppIcon ionicon="refresh-outline" size={14} color={colors.primary} />
                  <Text style={styles.refreshQuoteText}>Refresh quote</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
        </Card>

        <Button
          label="Continue"
          onPress={() =>
            navigation.navigate('RemittanceReviewScreen', {
              corridor,
              deliveryMethod: selectedDeliveryMethod,
              recipient: {
                recipient_name: recipientName.trim(),
                recipient_phone: recipientPhone.trim(),
                recipient_address: recipientAddress.trim(),
                payout_provider: payoutProvider.trim(),
                payout_account: payoutAccount.trim(),
              },
              purpose,
              note: note.trim(),
              sourceCurrency,
              preview,
              selectedBeneficiary,
              saveBeneficiary,
              beneficiaryNickname: beneficiaryNickname.trim(),
              markFavorite,
            })
          }
          disabled={missingWorkflowConfig || !quote || previewQuery.isLoading || Boolean(quoteError) || quoteExpired || !selectedDeliveryMethod}
        />
      </ScrollView>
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
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    corridorTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    corridorSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    corridorMeta: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    savedBeneficiaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    savedBeneficiaryIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    savedBeneficiaryInitial: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.primary,
    },
    savedBeneficiaryBody: {
      flex: 1,
    },
    savedBeneficiaryTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    savedBeneficiaryText: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    helperText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
      lineHeight: 18,
    },
    saveToggle: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    saveToggleActive: {
      borderColor: colors.success,
    },
    saveToggleCopy: {
      flex: 1,
    },
    saveToggleTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    saveToggleText: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 16,
    },
    favoriteToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.xs,
      marginTop: spacing.xs,
    },
    favoriteToggleActive: {
      opacity: 1,
    },
    favoriteToggleText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.body,
    },
    amountInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.border,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
    },
    currencySymbol: {
      fontFamily: fonts.bold,
      fontSize: 26,
      color: colors.text,
      marginRight: spacing.s,
    },
    amountInput: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 28,
      color: colors.text,
    },
    amountCaption: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.s,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.s,
    },
    quoteHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.s,
      gap: spacing.s,
    },
    quoteStateText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.body,
    },
    quoteExpiredText: {
      color: colors.danger,
    },
    refreshQuoteButton: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      alignSelf: 'flex-start',
      paddingVertical: spacing.xs,
    },
    refreshQuoteText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
      gap: spacing.s,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
      flex: 1,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
      flexShrink: 1,
      textAlign: 'right',
    },
  });
