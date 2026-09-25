import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { newIdempotencyKey } from '../../../services/ui/idempotency';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useAuth } from '../../../auth/AuthProvider';
import { launchTransactionProcessing } from '../system/transactionProcessing';
import { formatShortDate, normalizeInvestmentProduct } from './helpers';

export function InvestmentReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const rawProduct = route.params?.product ?? {};
  const product = useMemo(() => normalizeInvestmentProduct(rawProduct), [rawProduct]);
  const [principalInput, setPrincipalInput] = useState(String(Math.max(0, product.minAmountBdt || 0)));
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const idempotencyKeyRef = useRef(newIdempotencyKey('investment'));
  const [submitError, setSubmitError] = useState<string | null>(null);

  const principalBdt = Number(String(principalInput).replace(/[^0-9.]/g, ''));
  const hasValidAmount = Number.isFinite(principalBdt) && principalBdt > 0;

  const previewQuery = useQuery({
    queryKey: ['investment-preview', product.id, principalInput, activeCurrency],
    queryFn: () =>
      userService.getInvestmentPreview({
        product_id: product.id,
        principal_bdt: principalBdt,
        currency: activeCurrency,
      }),
    enabled: Boolean(product.id) && hasValidAmount,
  });

  const preview = previewQuery.data ?? {};
  const quote = preview.quote ?? null;
  const eligibility = preview.eligibility ?? null;
  const previewError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, 'Unable to prepare this investment quote.')
    : null;
  const canSubmit = Boolean(quote) && pin.trim().length >= 4 && !previewQuery.isFetching;

  const quickAmounts = useMemo(() => {
    const values = [
      Math.max(0, product.minAmountBdt || 0),
      Math.round((((product.minAmountBdt || 0) + (product.maxAmountBdt || 0)) / 2) / 1000) * 1000,
      Math.max(0, product.maxAmountBdt || 0),
    ]
      .filter((value) => Number.isFinite(value) && value > 0)
      .map((value) => Math.round(value));

    return Array.from(new Set(values)).slice(0, 3);
  }, [product.maxAmountBdt, product.minAmountBdt]);

  const handleConfirm = () => {
    if (!quote) {
      setSubmitError('A valid investment quote is required before activation.');
      return;
    }

    setSubmitError(null);
    launchTransactionProcessing(navigation, {
      title: 'Activating Investment',
      subtitle: 'NyZen is locking the principal, debiting your wallet, and activating the selected portfolio.',
      accent: colors.primary,
      steps: ['Validating portfolio', 'Debiting wallet', 'Activating investment'],
      minDurationMs: 1700,
      execute: async () => {
        const response = await userService.createInvestment({
          product_id: product.id,
          principal_bdt: principalBdt,
          currency: activeCurrency,
          note: note.trim() || undefined,
          pin: pin.trim(),
        }, idempotencyKeyRef.current);

        const newBalance = Number(response?.wallet?.new_balance ?? NaN);
        if (!Number.isNaN(newBalance) && session?.user) {
          await updateSession({
            user: {
              ...session.user,
              balance: newBalance,
              wallet_balance: newBalance,
              available_balance: newBalance,
              current_balance: newBalance,
            } as any,
          });
        }

        return {
          nextScreen: 'InvestmentSuccessScreen',
          nextParams: {
            investment: response?.investment ?? {},
            transaction: response?.transaction ?? {},
            wallet: response?.wallet ?? {},
            summary: response?.summary ?? {},
            note: note.trim() || undefined,
          },
        };
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Investment Review"
        subtitle="Review the portfolio before activation"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>{product.badge || product.riskLevel}</Text>
            </View>
            <View style={styles.heroMetaPill}>
              <Text style={styles.heroMetaPillText}>{product.expectedApy.toFixed(2)}% APY</Text>
            </View>
          </View>
          <Text style={styles.heroTitle}>{product.title}</Text>
          <Text style={styles.heroSubtitle}>{product.subtitle || product.description}</Text>
          <View style={styles.heroStats}>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Tenure</Text>
              <Text style={styles.heroStatValue}>{product.tenureMonths} months</Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Profit</Text>
              <Text style={styles.heroStatValue}>{product.payoutFrequencyLabel}</Text>
            </View>
          </View>
        </LinearGradient>

        {eligibility && !eligibility.eligible ? (
          <Card style={styles.warningCard}>
            <View style={styles.warningHeader}>
              <AppIcon ionicon="alert-circle-outline" size={18} color={colors.warning} />
              <Text style={styles.warningTitle}>Investment is currently locked</Text>
            </View>
            <Text style={styles.warningText}>{String(eligibility.reason ?? 'Complete the required checks to invest.')}</Text>
            <View style={styles.warningActions}>
              <Button label="Complete Main KYC" variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.navigate('KycScreen')} />
              <Button label="Update Profile" size="sm" fullWidth={false} onPress={() => navigation.navigate('ProfileEditScreen')} />
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Investment Amount</Text>
          <Text style={styles.helperText}>
            Enter the principal in BDT. NyZen will debit your active wallet currency using the live conversion rate.
          </Text>
          <TextInput
            style={styles.input}
            value={principalInput}
            onChangeText={setPrincipalInput}
            keyboardType="numeric"
            placeholder="Enter amount in BDT"
            placeholderTextColor={colors.muted}
          />
          <View style={styles.chipsRow}>
            {quickAmounts.map((value) => (
              <Pressable key={value} style={styles.amountChip} onPress={() => setPrincipalInput(String(value))}>
                <Text style={styles.amountChipText}>{formatCurrencyAmount(value, 'BDT' as any)}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.rangeRow}>
            <Text style={styles.rangeText}>Min {formatCurrencyAmount(product.minAmountBdt, 'BDT' as any)}</Text>
            <Text style={styles.rangeText}>Max {formatCurrencyAmount(product.maxAmountBdt, 'BDT' as any)}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Portfolio Notes</Text>
          <TextInput
            style={[styles.input, styles.noteInput]}
            value={note}
            onChangeText={setNote}
            placeholder="Optional note for this investment"
            placeholderTextColor={colors.muted}
            multiline
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Quote Preview</Text>
          {previewQuery.isLoading || previewQuery.isFetching ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>Preparing investment quote...</Text>
            </View>
          ) : null}
          {previewError ? <Text style={styles.errorText}>{previewError}</Text> : null}
          {quote ? (
            <>
              <ListItem title="Principal" right={formatCurrencyAmount(Number(quote.principal_bdt ?? 0), 'BDT' as any)} />
              <ListItem title="Wallet Debit" right={formatCurrencyAmount(Number(quote.source_amount ?? 0), String(quote.source_currency ?? activeCurrency).toUpperCase() as any)} />
              <ListItem title="Platform Fee" right={formatCurrencyAmount(Number(quote.platform_fee_source ?? 0), String(quote.source_currency ?? activeCurrency).toUpperCase() as any)} />
              <ListItem title="Total Wallet Debit" right={formatCurrencyAmount(Number(quote.total_debit ?? 0), String(quote.source_currency ?? activeCurrency).toUpperCase() as any)} />
              <ListItem title="Projected Profit" right={formatCurrencyAmount(Number(quote.expected_profit_bdt ?? 0), 'BDT' as any)} />
              <ListItem title="Projected Portfolio Value" right={formatCurrencyAmount(Number(quote.estimated_total_value_bdt ?? 0), 'BDT' as any)} />
              <ListItem title="Next Profit Event" right={formatShortDate(quote.next_payout_at ?? quote.maturity_at)} />
              <ListItem title="Maturity" right={formatShortDate(quote.maturity_at)} />
              <ListItem title="FX Rate" right={String(quote.fx_label ?? '')} />
            </>
          ) : (
            <Text style={styles.placeholderText}>Set an amount within the product range to generate the live quote.</Text>
          )}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Authorize Activation</Text>
          <Text style={styles.helperText}>
            A transaction PIN is required because the principal and platform fee are debited instantly.
          </Text>
          <TextInput
            style={styles.input}
            value={pin}
            onChangeText={setPin}
            keyboardType="numeric"
            placeholder="Enter transaction PIN"
            placeholderTextColor={colors.muted}
            secureTextEntry
          />
        </Card>

        {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}

        <View style={styles.actionRow}>
          <Button label="Activate Investment" onPress={handleConfirm} disabled={!canSubmit} />
          <Button label="Back to Products" variant="secondary" onPress={() => navigation.navigate('InvestmentScreen')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    heroCard: { borderRadius: 22, padding: spacing.l, marginBottom: spacing.m },
    heroHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.s, marginBottom: spacing.m },
    heroBadge: {
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    heroBadgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroMetaPill: {
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: 'rgba(16,24,40,0.18)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.14)',
    },
    heroMetaPillText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroTitle: { fontFamily: fonts.bold, fontSize: 22, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.86)' },
    heroStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    heroStatBox: { flex: 1, borderRadius: 16, padding: spacing.s, backgroundColor: 'rgba(255,255,255,0.14)' },
    heroStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.72)' },
    heroStatValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 13, color: colors.white },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body, marginBottom: spacing.s },
    input: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 16,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: 14,
    },
    noteInput: { minHeight: 92, textAlignVertical: 'top' },
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.s },
    amountChip: { paddingHorizontal: spacing.s, paddingVertical: spacing.s, borderRadius: 999, backgroundColor: colors.primarySoft },
    amountChipText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary },
    rangeRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.s, marginTop: spacing.s },
    rangeText: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, paddingVertical: spacing.s },
    loadingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    placeholderText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body },
    errorText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    warningCard: {
      marginBottom: spacing.m,
      borderColor: isDark ? 'rgba(245,158,11,0.22)' : 'rgba(245,158,11,0.18)',
      backgroundColor: isDark ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.06)',
    },
    warningHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
    warningTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    warningText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body },
    warningActions: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    actionRow: { gap: spacing.s, marginTop: spacing.m },
  });
