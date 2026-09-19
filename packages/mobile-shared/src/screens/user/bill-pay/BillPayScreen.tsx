import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, ListItem, Select, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type BillCategory = {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  description?: string;
};

type Biller = {
  id: string;
  name: string;
  code?: string;
  account_label?: string;
  account_placeholder?: string;
  field_hint?: string;
  min_amount?: number;
  max_amount?: number;
  fee_bdt?: number;
  settlement_eta?: string;
  supports_customer_name?: boolean;
  supports_billing_month?: boolean;
};

type RecentBill = {
  bill_payment_id?: string;
  trx?: string;
  category?: string;
  biller?: string;
  biller_id?: string;
  account_number?: string;
  customer_name?: string;
  billing_month?: string;
  amount?: number;
  currency?: string;
  created_at_diff?: string;
};

const quickAmounts = [500, 1000, 2000, 5000];

function normalizeCategoryKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

function humanizeCategory(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function BillPayScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const activeCurrency = getActiveCurrency();
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedBillerId, setSelectedBillerId] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [billingMonth, setBillingMonth] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [selectedQuickAmount, setSelectedQuickAmount] = useState<number | null>(1000);
  const [formError, setFormError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['wallet-bill-pay-catalog'],
    queryFn: () => userService.getWalletBillPayCreate(),
    staleTime: 30_000,
  });

  const categories = useMemo<BillCategory[]>(() => {
    const rows = Array.isArray(catalogQuery.data?.categories) ? catalogQuery.data.categories : [];
    return rows.map((row: any) => ({
      id: String(row?.id ?? '').trim(),
      name: String(row?.name ?? '').trim(),
      icon: String(row?.icon ?? 'receipt-outline').trim(),
      color: String(row?.color ?? colors.primary).trim(),
      description: String(row?.description ?? '').trim(),
    }));
  }, [catalogQuery.data?.categories, colors.primary]);

  const billersMap = useMemo<Record<string, Biller[]>>(() => {
    const raw = catalogQuery.data?.billers && typeof catalogQuery.data.billers === 'object'
      ? catalogQuery.data.billers
      : {};
    return Object.entries(raw).reduce<Record<string, Biller[]>>((acc, [key, rows]) => {
      acc[key] = Array.isArray(rows)
        ? rows.map((row: any) => ({
            id: String(row?.id ?? '').trim(),
            name: String(row?.name ?? '').trim(),
            code: String(row?.code ?? '').trim(),
            account_label: String(row?.account_label ?? '').trim(),
            account_placeholder: String(row?.account_placeholder ?? '').trim(),
            field_hint: String(row?.field_hint ?? '').trim(),
            min_amount: Number(row?.min_amount ?? 0),
            max_amount: Number(row?.max_amount ?? 0),
            fee_bdt: Number(row?.fee_bdt ?? 0),
            settlement_eta: String(row?.settlement_eta ?? '').trim(),
            supports_customer_name: Boolean(row?.supports_customer_name),
            supports_billing_month: Boolean(row?.supports_billing_month),
          }))
        : [];
      return acc;
    }, {});
  }, [catalogQuery.data?.billers]);

  const recentBills = useMemo<RecentBill[]>(() => {
    const rows = Array.isArray(catalogQuery.data?.recent_bills) ? catalogQuery.data.recent_bills : [];
    return rows.map((row: any) => ({
      bill_payment_id: String(row?.bill_payment_id ?? '').trim(),
      trx: String(row?.trx ?? '').trim(),
      category: String(row?.category ?? '').trim(),
      biller: String(row?.biller ?? '').trim(),
      biller_id: String(row?.biller_id ?? '').trim(),
      account_number: String(row?.account_number ?? '').trim(),
      customer_name: String(row?.customer_name ?? '').trim(),
      billing_month: String(row?.billing_month ?? '').trim(),
      amount: Number(row?.amount ?? 0),
      currency: String(row?.currency ?? 'BDT').trim().toUpperCase(),
      created_at_diff: String(row?.created_at_diff ?? row?.created_at ?? '').trim(),
    }));
  }, [catalogQuery.data?.recent_bills]);

  const walletCard = catalogQuery.data?.source?.wallet ?? catalogQuery.data?.wallet ?? {};
  const walletCurrency = String(
    catalogQuery.data?.source?.active_currency ?? catalogQuery.data?.active_currency ?? walletCard?.currency ?? activeCurrency,
  )
    .trim()
    .toUpperCase() || activeCurrency;
  const walletBalance = formatCurrencyAmount(Number(walletCard?.available_balance ?? 0), walletCurrency as any);

  useEffect(() => {
    if (!selectedCategoryId && categories.length > 0) {
      setSelectedCategoryId(categories[0].id);
    }
  }, [categories, selectedCategoryId]);

  const selectedCategory = useMemo(
    () => categories.find((item) => item.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  );

  const categoryBillers = useMemo<Biller[]>(() => {
    if (!selectedCategoryId) return [];
    return billersMap[selectedCategoryId] ?? [];
  }, [billersMap, selectedCategoryId]);

  useEffect(() => {
    if (!categoryBillers.length) {
      if (selectedBillerId) setSelectedBillerId('');
      return;
    }
    const exists = categoryBillers.some((item) => item.id === selectedBillerId);
    if (!exists) {
      setSelectedBillerId(categoryBillers[0].id);
    }
  }, [categoryBillers, selectedBillerId]);

  const selectedBiller = useMemo(
    () => categoryBillers.find((item) => item.id === selectedBillerId) ?? null,
    [categoryBillers, selectedBillerId],
  );

  useEffect(() => {
    if (!selectedBiller?.supports_customer_name && customerName) {
      setCustomerName('');
    }
    if (!selectedBiller?.supports_billing_month && billingMonth) {
      setBillingMonth('');
    }
  }, [billingMonth, customerName, selectedBiller?.supports_billing_month, selectedBiller?.supports_customer_name]);

  const amountValue = useMemo(() => {
    const raw = customAmount.trim() !== '' ? customAmount : selectedQuickAmount ? String(selectedQuickAmount) : '0';
    return Number(raw || 0);
  }, [customAmount, selectedQuickAmount]);

  const amountRange = useMemo(
    () => ({
      min: Number(selectedBiller?.min_amount ?? 0),
      max: Number(selectedBiller?.max_amount ?? 0),
    }),
    [selectedBiller?.max_amount, selectedBiller?.min_amount],
  );

  const amountValidationMessage = useMemo(() => {
    if (!selectedBiller || amountValue <= 0) return null;
    if (amountRange.min > 0 && amountValue < amountRange.min) {
      return `Minimum amount is ${formatCurrencyAmount(amountRange.min, 'BDT')}.`;
    }
    if (amountRange.max > 0 && amountValue > amountRange.max) {
      return `Maximum amount is ${formatCurrencyAmount(amountRange.max, 'BDT')}.`;
    }
    return null;
  }, [amountRange.max, amountRange.min, amountValue, selectedBiller]);

  const canContinue = Boolean(
    selectedCategory &&
    selectedBiller &&
    accountNumber.trim() &&
    amountValue > 0 &&
    !amountValidationMessage,
  );
  const loadError = catalogQuery.isError
    ? extractApiErrorMessage(catalogQuery.error, 'Failed to load Bangladesh billers.')
    : null;

  const billerOptions = categoryBillers.map((item) => ({ label: item.name, value: item.id }));
  const quickAmountOptions = useMemo(() => {
    if (!selectedBiller) return quickAmounts;
    const filtered = quickAmounts.filter((amount) => {
      if (amountRange.min > 0 && amount < amountRange.min) return false;
      if (amountRange.max > 0 && amount > amountRange.max) return false;
      return true;
    });
    return filtered.length ? filtered : [amountRange.min || 0].filter((value) => value > 0);
  }, [amountRange.max, amountRange.min, selectedBiller]);

  useEffect(() => {
    if (!selectedBiller) return;
    if (selectedQuickAmount && !quickAmountOptions.includes(selectedQuickAmount)) {
      setSelectedQuickAmount(quickAmountOptions[0] ?? null);
    }
  }, [quickAmountOptions, selectedBiller, selectedQuickAmount]);

  const applyRecentBill = (item: RecentBill) => {
    setFormError(null);
    const recentCategoryId = categories.find((category) => {
      const normalized = normalizeCategoryKey(item.category);
      return normalized === normalizeCategoryKey(category.id) || normalized === normalizeCategoryKey(category.name);
    })?.id;

    const nextCategoryId = recentCategoryId ?? selectedCategoryId;
    if (nextCategoryId) {
      setSelectedCategoryId(nextCategoryId);
      const scopedBillers = billersMap[nextCategoryId] ?? [];
      const matchedBiller = scopedBillers.find((biller) => {
        const recentName = String(item.biller ?? '').trim().toLowerCase();
        const recentId = String(item.biller_id ?? '').trim().toLowerCase();
        return recentId === String(biller.id).trim().toLowerCase() || recentName === String(biller.name).trim().toLowerCase();
      });
      if (matchedBiller) {
        setSelectedBillerId(matchedBiller.id);
      }
    }

    setAccountNumber(String(item.account_number ?? '').trim());
    setCustomerName(String(item.customer_name ?? '').trim());
    setBillingMonth(String(item.billing_month ?? '').trim());
    const recentAmount = Number(item.amount ?? 0);
    if (recentAmount > 0) {
      if (quickAmounts.includes(recentAmount)) {
        setSelectedQuickAmount(recentAmount);
        setCustomAmount('');
      } else {
        setSelectedQuickAmount(null);
        setCustomAmount(String(recentAmount));
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Bill Pay"
        subtitle="Bangladesh billers only"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('BillPayHistoryScreen')}>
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
              <Text style={styles.heroCaption}>BD bill payments are submitted and processed securely.</Text>
            </View>
            <View style={styles.heroIcon}>
              <AppIcon ionicon="receipt-outline" size={20} color={colors.white} />
            </View>
          </View>
        </LinearGradient>

        {catalogQuery.isLoading ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading Bangladesh billers...</Text>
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

        <Card>
          <Text style={styles.sectionTitle}>Category</Text>
          <View style={styles.categoryGrid}>
            {categories.map((category) => {
              const selected = category.id === selectedCategoryId;
              return (
                <Pressable
                  key={category.id}
                  style={[styles.categoryCard, selected && styles.categoryCardActive]}
                  onPress={() => setSelectedCategoryId(category.id)}
                >
                  <View style={[styles.categoryIcon, { backgroundColor: `${category.color ?? colors.primary}1A`, borderColor: category.color ?? colors.primary }]}>
                    <AppIcon ionicon={(category.icon || 'receipt-outline') as any} size={18} color={category.color ?? colors.primary} />
                  </View>
                  <Text style={styles.categoryName}>{category.name}</Text>
                </Pressable>
              );
            })}
          </View>
          {selectedCategory?.description ? <Text style={styles.helperText}>{selectedCategory.description}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Biller Setup</Text>
          <Select
            label="Biller"
            placeholder="Select Bangladesh biller"
            value={selectedBillerId}
            options={billerOptions}
            onSelect={setSelectedBillerId}
          />
          <Input
            label={selectedBiller?.account_label || 'Customer Number'}
            placeholder={selectedBiller?.account_placeholder || 'Enter customer number'}
            value={accountNumber}
            onChangeText={setAccountNumber}
            keyboardType="default"
            helperText={selectedBiller?.field_hint || 'Use the customer number printed on your bill.'}
          />
          {selectedBiller?.supports_customer_name ? (
            <Input
              label="Customer Name"
              placeholder="Enter customer name"
              value={customerName}
              onChangeText={setCustomerName}
            />
          ) : null}
          {selectedBiller?.supports_billing_month ? (
            <Input
              label="Billing Month"
              placeholder="Example: March 2026"
              value={billingMonth}
              onChangeText={setBillingMonth}
            />
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Bill Amount</Text>
          <Text style={styles.mutedLabel}>Biller receives BDT</Text>
          <View style={styles.chipRow}>
            {quickAmountOptions.map((amount) => (
              <Chip
                key={amount}
                label={formatCurrencyAmount(amount, 'BDT')}
                selected={selectedQuickAmount === amount && !customAmount}
                onPress={() => {
                  setFormError(null);
                  setSelectedQuickAmount(amount);
                  setCustomAmount('');
                }}
              />
            ))}
          </View>
          <Input
            label="Custom Amount"
            placeholder="Enter bill amount in BDT"
            keyboardType="numeric"
            value={customAmount}
            onChangeText={(value) => {
              setFormError(null);
              setCustomAmount(value);
              if (value.trim() !== '') setSelectedQuickAmount(null);
            }}
            errorText={amountValidationMessage ?? undefined}
            helperText={
              selectedBiller
                ? `Allowed range: ${formatCurrencyAmount(amountRange.min || 0, 'BDT')} - ${formatCurrencyAmount(amountRange.max || 0, 'BDT')}`
                : undefined
            }
          />
        </Card>

        {selectedBiller ? (
          <Card>
            <Text style={styles.sectionTitle}>Processing Rules</Text>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Service Fee</Text>
              <Text style={styles.summaryValue}>{formatCurrencyAmount(selectedBiller.fee_bdt ?? 0, 'BDT')}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Manual Workflow</Text>
              <Text style={styles.summaryValue}>Submitted</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Settlement ETA</Text>
              <Text style={styles.summaryValue}>{selectedBiller.settlement_eta || 'Processing within 30 minutes'}</Text>
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Recent Bills</Text>
          {recentBills.length > 0 ? (
            recentBills.map((bill) => (
              <ListItem
                key={bill.bill_payment_id || bill.trx || `${bill.biller}-${bill.account_number}`}
                title={bill.biller || 'Recent bill'}
                subtitle={`${humanizeCategory(bill.category || 'Bill')} | ${bill.account_number || 'Reference unavailable'}`}
                right="Use"
                onPress={() => applyRecentBill(bill)}
              />
            ))
          ) : (
            <Text style={styles.helperText}>Your recent Bangladesh bill payments will appear here.</Text>
          )}
        </Card>

        <Button
          label="Continue to Review"
          disabled={!canContinue}
          onPress={() => {
            if (amountValidationMessage) {
              setFormError(amountValidationMessage);
              return;
            }

            setFormError(null);
            navigation.navigate('BillPayReviewScreen', {
              categoryId: selectedCategory?.id,
              categoryName: selectedCategory?.name,
              billerId: selectedBiller?.id,
              billerName: selectedBiller?.name,
              accountNumber: accountNumber.trim(),
              customerName: selectedBiller?.supports_customer_name ? customerName.trim() || undefined : undefined,
              billingMonth: selectedBiller?.supports_billing_month ? billingMonth.trim() || undefined : undefined,
              amount: amountValue,
            });
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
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
      color: 'rgba(255,255,255,0.85)',
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.white,
    },
    heroCaption: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.82)',
      maxWidth: 230,
    },
    heroIcon: {
      width: 52,
      height: 52,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.22)',
      backgroundColor: 'rgba(255,255,255,0.1)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    helperText: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    errorText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.danger,
    },
    categoryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    categoryCard: {
      width: '31%',
      minWidth: 92,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 16,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.m,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      ...shadows.soft,
    },
    categoryCardActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    categoryIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.s,
    },
    categoryName: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      textAlign: 'center',
    },
    mutedLabel: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.s,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    summaryLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
    },
    summaryValue: {
      flexShrink: 1,
      marginLeft: spacing.s,
      textAlign: 'right',
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
  });
