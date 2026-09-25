import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { formatShortDate, normalizeInvestmentPosition } from './helpers';

export function InvestmentRedeemReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const reference = String(route.params?.reference ?? route.params?.investment?.reference ?? '').trim();
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const idempotencyKeyRef = useRef(newIdempotencyKey('investment-redeem'));
  const [submitError, setSubmitError] = useState<string | null>(null);

  const previewQuery = useQuery({
    queryKey: ['investment-redeem-preview', reference, activeCurrency],
    queryFn: () =>
      userService.getInvestmentRedeemPreview({
        reference,
        currency: activeCurrency,
      }),
    enabled: Boolean(reference),
  });

  const payload = previewQuery.data ?? {};
  const investment = normalizeInvestmentPosition(payload.investment ?? route.params?.investment ?? {});
  const redemption = payload.redemption ?? {};
  const previewError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, 'Unable to prepare the early exit preview.')
    : null;
  const canSubmit = Boolean(investment.reference) && Boolean(redemption.can_redeem) && pin.trim().length >= 4 && !previewQuery.isFetching;

  const handleConfirm = () => {
    if (!redemption.can_redeem) {
      setSubmitError(String(redemption.reason ?? 'This investment cannot be closed early right now.'));
      return;
    }

    setSubmitError(null);
    launchTransactionProcessing(navigation, {
      title: 'Closing Investment Early',
      subtitle: 'NyZen is locking the position, applying the exit fee, and crediting your wallet with the approved payout.',
      accent: colors.primary,
      steps: ['Locking position', 'Calculating exit payout', 'Crediting wallet'],
      minDurationMs: 1700,
      execute: async () => {
        const response = await userService.redeemInvestment({
          reference: investment.reference,
          currency: activeCurrency,
          pin: pin.trim(),
          note: note.trim() || undefined,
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
          nextScreen: 'InvestmentRedeemSuccessScreen',
          nextParams: {
            investment: response?.investment ?? {},
            redemption: response?.redemption ?? {},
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
        title="Early Exit Review"
        subtitle="Review the payout before closing the position"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brandSoft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>Early Exit</Text>
            </View>
            <View style={styles.heroMetaPill}>
              <Text style={styles.heroMetaPillText}>{investment.statusText || 'Active Position'}</Text>
            </View>
          </View>
          <Text style={styles.heroTitle}>{investment.title || 'Investment Position'}</Text>
          <Text style={styles.heroSubtitle}>
            Unpaid future profit will be forfeited and the remaining principal will be returned to your wallet after the exit fee.
          </Text>
          <View style={styles.heroStats}>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Wallet Credit</Text>
              <Text style={styles.heroStatValue}>
                {formatCurrencyAmount(Number(redemption.wallet_credit_amount ?? investment.estimatedExitPayoutWallet ?? 0), String(redemption.wallet_credit_currency ?? investment.estimatedExitPayoutWalletCurrency ?? activeCurrency).toUpperCase() as any)}
              </Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Available On</Text>
              <Text style={styles.heroStatValue}>{formatShortDate(redemption.redeem_available_at ?? investment.redeemAvailableAt ?? investment.startedAt)}</Text>
            </View>
          </View>
        </LinearGradient>

        {previewQuery.isLoading || previewQuery.isFetching ? (
          <Card style={styles.loadingRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Preparing early exit preview...</Text>
          </Card>
        ) : null}

        {previewError ? (
          <Card>
            <Text style={styles.errorText}>{previewError}</Text>
          </Card>
        ) : null}

        {!previewQuery.isLoading && !redemption.can_redeem ? (
          <Card style={styles.warningCard}>
            <View style={styles.warningHeader}>
              <AppIcon ionicon="time-outline" size={18} color={colors.warning} />
              <Text style={styles.warningTitle}>Early exit is not available yet</Text>
            </View>
            <Text style={styles.warningText}>{String(redemption.reason ?? investment.redeemReason ?? 'This position cannot be closed early right now.')}</Text>
            <View style={styles.warningActions}>
              <Button label="Back to Details" onPress={() => navigation.navigate('InvestmentDetailsScreen', { reference: investment.reference || reference })} />
            </View>
          </Card>
        ) : null}

        {redemption.can_redeem ? (
          <>
            <Card>
              <Text style={styles.sectionTitle}>Payout Breakdown</Text>
              <ListItem title="Original Principal" right={formatCurrencyAmount(investment.principalBdt, 'BDT' as any)} />
              <ListItem title="Early Exit Fee" right={formatCurrencyAmount(Number(redemption.exit_fee_bdt ?? 0), 'BDT' as any)} />
              <ListItem title="Future Profit Forfeited" right={formatCurrencyAmount(Number(redemption.forfeited_profit_bdt ?? 0), 'BDT' as any)} />
              <ListItem title="Net Principal Returned" right={formatCurrencyAmount(Number(redemption.net_payout_bdt ?? 0), 'BDT' as any)} />
              <ListItem title="Wallet Credit" right={formatCurrencyAmount(Number(redemption.wallet_credit_amount ?? 0), String(redemption.wallet_credit_currency ?? activeCurrency).toUpperCase() as any)} />
              <ListItem title="FX Rate" right={String(redemption.fx_label ?? investment.redeemReason ?? '')} />
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>What Changes After Exit</Text>
              <Text style={styles.helperText}>This action closes the position immediately. Monthly profit already paid to your wallet stays with you, but unpaid future profit will be canceled.</Text>
              <ListItem title="Paid Profit You Keep" right={formatCurrencyAmount(investment.totalProfitPaidBdt, 'BDT' as any)} />
              <ListItem title="Minimum Holding" right={`${Number(redemption.minimum_holding_days ?? investment.minimumHoldingDays ?? 0)} days`} />
              <ListItem title="Days Held" right={`${Number(redemption.days_active ?? investment.daysActive ?? 0)} days`} />
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>Exit Note</Text>
              <TextInput
                style={[styles.input, styles.noteInput]}
                value={note}
                onChangeText={setNote}
                placeholder="Optional note for this early exit"
                placeholderTextColor={colors.muted}
                multiline
              />
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>Authorize Early Exit</Text>
              <Text style={styles.helperText}>A transaction PIN is required because NyZen will close the position and credit your wallet immediately.</Text>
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
          </>
        ) : null}

        {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}

        <View style={styles.actionRow}>
          <Button label="Complete Early Exit" onPress={handleConfirm} disabled={!canSubmit} />
          <Button label="Back to Details" variant="secondary" onPress={() => navigation.navigate('InvestmentDetailsScreen', { reference: investment.reference || reference })} />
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
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    heroBadgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroMetaPill: {
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: 'rgba(16,24,40,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.14)',
    },
    heroMetaPillText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroTitle: { fontFamily: fonts.bold, fontSize: 22, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.88)' },
    heroStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    heroStatBox: { flex: 1, borderRadius: 16, padding: spacing.s, backgroundColor: 'rgba(255,255,255,0.14)' },
    heroStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.72)' },
    heroStatValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 13, color: colors.white },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body, marginBottom: spacing.s },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    loadingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    warningCard: {
      borderColor: isDark ? 'rgba(245,158,11,0.22)' : 'rgba(245,158,11,0.18)',
      backgroundColor: isDark ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.06)',
    },
    warningHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
    warningTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    warningText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body },
    warningActions: { marginTop: spacing.m },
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
    errorText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    actionRow: { gap: spacing.s, marginTop: spacing.m },
  });
