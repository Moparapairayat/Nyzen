import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency, getCurrencySymbol } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type Bank = {
  id?: string;
  name: string;
  code?: string;
  country?: string;
  countryCode?: string;
  currency?: string;
  swiftCode?: string;
};

type BeneficiaryPrefill = {
  id?: string | number;
  accountName?: string;
  accountNumber?: string;
  routingNumber?: string;
  swiftCode?: string;
  bankCode?: string;
  countryCode?: string;
  currency?: string;
};

type TransferType = {
  code: string;
  label: string;
  description: string;
  settlement_eta: string;
  base_fee: number;
  percent_fee: number;
  min_amount: number;
  max_amount: number;
};

const fallbackTransferTypes: TransferType[] = [
  { code: 'standard', label: 'Standard', description: 'Regular bank transfer.', settlement_eta: 'Same day', base_fee: 0.75, percent_fee: 0.0015, min_amount: 5, max_amount: 5000 },
  { code: 'priority', label: 'Priority', description: 'Faster payout for urgent transfers.', settlement_eta: 'Within 1 hour', base_fee: 1.25, percent_fee: 0.0025, min_amount: 5, max_amount: 10000 },
  { code: 'international', label: 'International', description: 'Cross-border payout with compliance review.', settlement_eta: '1-2 business days', base_fee: 6.0, percent_fee: 0.006, min_amount: 10, max_amount: 25000 },
];

const fallbackTransferTypesByCurrency: Record<string, TransferType[]> = {
  USD: fallbackTransferTypes,
  GBP: [
    { code: 'standard', label: 'Standard', description: 'Regular GBP bank payout.', settlement_eta: 'Same day', base_fee: 0.65, percent_fee: 0.0015, min_amount: 5, max_amount: 5000 },
    { code: 'priority', label: 'Priority', description: 'Faster GBP transfer.', settlement_eta: 'Within 1 hour', base_fee: 1.1, percent_fee: 0.0025, min_amount: 5, max_amount: 10000 },
    { code: 'international', label: 'International', description: 'Cross-border GBP transfer.', settlement_eta: '1-2 business days', base_fee: 4, percent_fee: 0.006, min_amount: 10, max_amount: 15000 },
  ],
  BDT: [
    { code: 'standard', label: 'Standard', description: 'Regular domestic payout.', settlement_eta: 'Same day', base_fee: 25, percent_fee: 0.0015, min_amount: 100, max_amount: 500000 },
    { code: 'priority', label: 'Priority', description: 'Faster bank settlement.', settlement_eta: 'Within 1 hour', base_fee: 45, percent_fee: 0.0025, min_amount: 100, max_amount: 500000 },
    { code: 'international', label: 'International', description: 'Cross-border payout with compliance review.', settlement_eta: '1-2 business days', base_fee: 650, percent_fee: 0.006, min_amount: 500, max_amount: 1000000 },
  ],
};

export function BankTransferDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const bank: Bank = route.params?.bank ?? { name: 'Bank' };
  const beneficiary: BeneficiaryPrefill | null = route.params?.beneficiary ?? null;
  const sourceWalletFromRoute = route.params?.sourceWallet ?? null;
  const sourceCurrency = getActiveCurrency();
  const payoutCurrency = String(bank.currency ?? beneficiary?.currency ?? sourceCurrency).toUpperCase();
  const payoutCurrencySymbol = getCurrencySymbol(payoutCurrency as any);

  const createQuery = useQuery({
    queryKey: ['bank-transfer-create', sourceCurrency],
    queryFn: () => userService.getBankTransferCreate(),
    staleTime: 30_000,
  });

  const transferTypes = useMemo<TransferType[]>(() => {
    const rows = Array.isArray(createQuery.data?.transfer_types_by_currency?.[payoutCurrency])
      ? createQuery.data.transfer_types_by_currency[payoutCurrency]
      : (Array.isArray(createQuery.data?.transfer_types) && payoutCurrency === sourceCurrency ? createQuery.data.transfer_types : []);
    const mapped = rows
      .map((row: any) => ({
        code: String(row?.code ?? '').trim(),
        label: String(row?.label ?? '').trim(),
        description: String(row?.description ?? '').trim(),
        settlement_eta: String(row?.settlement_eta ?? '').trim(),
        base_fee: Number(row?.base_fee ?? 0),
        percent_fee: Number(row?.percent_fee ?? 0),
        min_amount: Number(row?.min_amount ?? 0),
        max_amount: Number(row?.max_amount ?? 0),
      }))
      .filter((row) => row.code && row.label);
    return mapped.length ? mapped : (fallbackTransferTypesByCurrency[payoutCurrency] ?? fallbackTransferTypes);
  }, [createQuery.data?.transfer_types, createQuery.data?.transfer_types_by_currency, payoutCurrency, sourceCurrency]);

  const [transferType, setTransferType] = useState(transferTypes[0]?.code ?? 'standard');
  const [accountName, setAccountName] = useState(beneficiary?.accountName ?? '');
  const [accountNumber, setAccountNumber] = useState(beneficiary?.accountNumber ?? '');
  const [routingNumber, setRoutingNumber] = useState(beneficiary?.routingNumber ?? '');
  const [swiftCode, setSwiftCode] = useState(beneficiary?.swiftCode ?? bank.swiftCode ?? '');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [saveBeneficiary, setSaveBeneficiary] = useState(false);
  const [beneficiaryNickname, setBeneficiaryNickname] = useState('');

  const selectedTransferType = transferTypes.find((item) => item.code === transferType) ?? transferTypes[0] ?? fallbackTransferTypes[0];
  const sourceWallet = sourceWalletFromRoute ?? createQuery.data?.source?.wallet;
  const feeHint = `${formatCurrencyAmount(selectedTransferType.base_fee, payoutCurrency as any)} + ${(selectedTransferType.percent_fee * 100).toFixed(2)}%`;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Bank Transfer" subtitle="Step 2 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Debit Source</Text>
          <View style={styles.sourceRow}>
            <View style={styles.sourceInfo}>
              <Text style={styles.bankName}>{sourceCurrency} Wallet</Text>
              <Text style={styles.bankCode}>Available to transfer right now</Text>
            </View>
            <Text style={styles.sourceAmount}>
              {sourceWallet?.available_balance !== undefined
                ? formatCurrencyAmount(sourceWallet.available_balance, sourceCurrency as any)
                : formatCurrencyAmount(0, sourceCurrency as any)}
            </Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Transfer Currency</Text>
          <View style={styles.sourceRow}>
            <View style={styles.sourceInfo}>
              <Text style={styles.bankName}>{payoutCurrency} payout</Text>
              <Text style={styles.bankCode}>Recipient will receive funds in this currency</Text>
            </View>
            <Text style={styles.sourceAmount}>{sourceCurrency} wallet debit</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Destination Bank</Text>
          <Text style={styles.bankName}>{bank.name}</Text>
          <Text style={styles.bankCode}>{[bank.code, bank.country, payoutCurrency].filter(Boolean).join(' | ') || 'External bank'}</Text>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Beneficiary Details</Text>
          <Input label="Account Name" placeholder="Enter account name" value={accountName} onChangeText={setAccountName} />
          <Input label="Account Number" placeholder="Enter account number" keyboardType="numeric" value={accountNumber} onChangeText={setAccountNumber} />
          <Input label="Routing / Sort Code" placeholder="Optional for this bank" value={routingNumber} onChangeText={setRoutingNumber} />
          {selectedTransferType.code === 'international' ? (
            <Input label="SWIFT Code" placeholder="Enter SWIFT code" value={swiftCode} onChangeText={setSwiftCode} />
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Transfer Speed</Text>
          <View style={styles.chipRow}>
            {transferTypes.map((type) => (
              <Chip key={type.code} label={type.label} selected={transferType === type.code} onPress={() => setTransferType(type.code)} />
            ))}
          </View>
          <Text style={styles.helperLine}>{selectedTransferType.description}</Text>
          <Text style={styles.helperLine}>Estimated settlement: {selectedTransferType.settlement_eta}</Text>
          <Text style={styles.helperLine}>Fee rule: {feeHint}</Text>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Amount</Text>
          <View style={styles.amountInputWrap}>
            <Text style={styles.currencySymbol}>{payoutCurrencySymbol}</Text>
            <TextInput
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={colors.muted}
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />
          </View>
          <Text style={styles.helperLine}>
            Recipient receives in {payoutCurrency}. Min {formatCurrencyAmount(selectedTransferType.min_amount, payoutCurrency as any)} | Max {formatCurrencyAmount(selectedTransferType.max_amount, payoutCurrency as any)}
          </Text>
          <Text style={styles.helperLine}>Your wallet will be debited in {sourceCurrency} after FX conversion if needed.</Text>
          <Input label="Reference (optional)" placeholder="Internal reference for this transfer" value={reference} onChangeText={setReference} />
          <Input label="Note (optional)" placeholder="Visible only in your transfer history" value={note} onChangeText={setNote} />
        </Card>

        {beneficiary?.id ? null : (
          <Card>
            <Text style={styles.sectionTitle}>Save Beneficiary</Text>
            <Pressable
              style={[styles.toggleCard, saveBeneficiary && styles.toggleCardActive]}
              onPress={() => setSaveBeneficiary((prev) => !prev)}
            >
              <View style={styles.toggleCardLeft}>
                <View style={[styles.toggleIconWrap, saveBeneficiary && styles.toggleIconWrapActive]}>
                  <AppIcon
                    ionicon="bookmark-outline"
                    size={18}
                    color={saveBeneficiary ? colors.primary : colors.body}
                  />
                </View>
                <View style={styles.toggleCopy}>
                  <Text style={styles.toggleTitle}>Save for future transfers</Text>
                  <Text style={styles.toggleSubtitle}>Store this bank beneficiary after a successful transfer.</Text>
                </View>
              </View>
              <View style={[styles.toggleIndicator, saveBeneficiary && styles.toggleIndicatorActive]}>
                <AppIcon
                  ionicon={saveBeneficiary ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18}
                  color={saveBeneficiary ? colors.primary : colors.body}
                />
              </View>
            </Pressable>
            {saveBeneficiary ? (
              <Input
                label="Nickname (optional)"
                placeholder="e.g. Payroll Bank"
                value={beneficiaryNickname}
                onChangeText={setBeneficiaryNickname}
              />
            ) : null}
          </Card>
        )}

        <Button
          label="Continue"
          disabled={!accountName.trim() || !accountNumber.trim() || !amount || Number(amount) <= 0}
          onPress={() =>
            navigation.navigate('BankTransferReviewScreen', {
              bank,
              beneficiaryId: beneficiary?.id,
              accountName: accountName.trim(),
              accountNumber: accountNumber.trim(),
              routingNumber: routingNumber.trim() || undefined,
              swiftCode: swiftCode.trim() || undefined,
              bankCode: bank.code,
              countryCode: bank.countryCode,
              amount,
              currency: sourceCurrency,
              payoutCurrency,
              transferType: selectedTransferType.code,
              transferTypeLabel: selectedTransferType.label,
              reference: reference.trim() || undefined,
              note: note.trim() || undefined,
              saveBeneficiary,
              beneficiaryNickname: beneficiaryNickname.trim() || undefined,
            })
          }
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
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    bankName: { fontFamily: fonts.bold, color: colors.text, flexShrink: 1 },
    bankCode: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body, flexShrink: 1, lineHeight: 18 },
    sourceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.m },
    sourceInfo: { flex: 1, minWidth: 0 },
    sourceAmount: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary, flexShrink: 1, textAlign: 'right', maxWidth: '42%' },
    amountInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.border,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
    },
    currencySymbol: { fontFamily: fonts.bold, fontSize: 26, color: colors.text, marginRight: spacing.s },
    amountInput: { flex: 1, fontFamily: fonts.bold, fontSize: 28, color: colors.text },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.s },
    helperLine: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginBottom: spacing.xs, lineHeight: 18 },
    toggleCard: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderRadius: 16,
      padding: spacing.m,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.m,
      marginBottom: spacing.s,
    },
    toggleCardActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    toggleCardLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    toggleIconWrap: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
      marginTop: 2,
    },
    toggleIconWrapActive: {
      backgroundColor: isDark ? 'rgba(32, 133, 120, 0.2)' : 'rgba(32, 133, 120, 0.12)',
    },
    toggleIndicator: {
      alignItems: 'center',
      justifyContent: 'center',
      width: 22,
      height: 22,
      marginLeft: spacing.xs,
      marginTop: 1,
    },
    toggleIndicatorActive: {
      transform: [{ scale: 1.02 }],
    },
    toggleRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.m,
      marginBottom: spacing.s,
    },
    toggleCopy: { flex: 1, minWidth: 0 },
    toggleTitle: { fontFamily: fonts.bold, color: colors.text, flexShrink: 1 },
    toggleSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
  });


