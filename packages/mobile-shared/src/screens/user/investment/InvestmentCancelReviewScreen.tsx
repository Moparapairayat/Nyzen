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
import { formatDateTime, normalizeInvestmentPosition } from './helpers';

export function InvestmentCancelReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const reference = String(route.params?.reference ?? route.params?.investment?.reference ?? '').trim();
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const idempotencyKeyRef = useRef(newIdempotencyKey('investment-cancel'));
  const [submitError, setSubmitError] = useState<string | null>(null);

  const previewQuery = useQuery({
    queryKey: ['investment-cancel-preview', reference, activeCurrency],
    queryFn: () =>
      userService.getInvestmentCancelPreview({
        reference,
        currency: activeCurrency,
      }),
    enabled: Boolean(reference),
  });

  const payload = previewQuery.data ?? {};
  const investment = normalizeInvestmentPosition(payload.investment ?? route.params?.investment ?? {});
  const cancellation = payload.cancellation ?? {};
  const previewError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, 'Unable to prepare the cancellation preview.')
    : null;
  const canSubmit = Boolean(investment.reference) && Boolean(cancellation.can_cancel) && pin.trim().length >= 4 && !previewQuery.isFetching;

  const handleConfirm = () => {
    if (!cancellation.can_cancel) {
      setSubmitError(String(cancellation.reason ?? 'This investment can no longer be cancelled.'));
      return;
    }

    setSubmitError(null);
    launchTransactionProcessing(navigation, {
      title: 'Cancelling Investment',
      subtitle: 'NyZen is reversing the original wallet debit and closing the position inside the cooling-off window.',
      accent: colors.primary,
      steps: ['Checking cooling-off eligibility', 'Reversing wallet debit', 'Closing position'],
      minDurationMs: 1600,
      execute: async () => {
        const response = await userService.cancelInvestment({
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
          nextScreen: 'InvestmentCancelSuccessScreen',
          nextParams: {
            investment: response?.investment ?? {},
            cancellation: response?.cancellation ?? {},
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
        title="Cancel Investment"
        subtitle="Cooling-off refund review"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>Cooling-Off Cancellation</Text>
            </View>
            <View style={styles.heroMetaPill}>
              <Text style={styles.heroMetaPillText}>No Fee</Text>
            </View>
          </View>
          <Text style={styles.heroTitle}>{investment.title || 'Investment Position'}</Text>
          <Text style={styles.heroSubtitle}>
            Cancel within the cooling-off window at no extra charge. After the window closes, only standard early exit rules apply.
          </Text>
          <View style={styles.heroStats}>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Refund</Text>
              <Text style={styles.heroStatValue}>
                {formatCurrencyAmount(Number(cancellation.refund_display_amount ?? investment.cancelRefundAmount ?? 0), String(cancellation.refund_display_currency ?? investment.cancelRefundCurrency ?? activeCurrency).toUpperCase() as any)}
              </Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Window Ends</Text>
              <Text style={styles.heroStatValue}>{formatDateTime(cancellation.cancel_available_until ?? investment.cancelAvailableUntil)}</Text>
            </View>
          </View>
        </LinearGradient>

        {previewQuery.isLoading || previewQuery.isFetching ? (
          <Card style={styles.loadingRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Preparing cancellation preview...</Text>
          </Card>
        ) : null}

        {previewError ? (
          <Card>
            <Text style={styles.errorText}>{previewError}</Text>
          </Card>
        ) : null}

        {!previewQuery.isLoading && !cancellation.can_cancel ? (
          <Card style={styles.warningCard}>
            <View style={styles.warningHeader}>
              <AppIcon ionicon="time-outline" size={18} color={colors.warning} />
              <Text style={styles.warningTitle}>Cooling-off refund is unavailable</Text>
            </View>
            <Text style={styles.warningText}>{String(cancellation.reason ?? investment.cancelReason ?? 'This position can no longer be cancelled.')}</Text>
          </Card>
        ) : null}

        {cancellation.can_cancel ? (
          <>
            <Card>
              <Text style={styles.sectionTitle}>Refund Breakdown</Text>
              <Text style={styles.helperText}>
                The full original wallet debit will be returned to your active wallet. Cooling-off cancellation does not charge any extra fee.
              </Text>
              <ListItem title="Original Wallet Debit" right={formatCurrencyAmount(Number(cancellation.refund_original_amount ?? investment.walletTotalDebitAmount ?? 0), String(cancellation.refund_original_currency ?? investment.walletDebitCurrency ?? activeCurrency).toUpperCase() as any)} />
              <ListItem title="Refund To Active Wallet" right={formatCurrencyAmount(Number(cancellation.refund_display_amount ?? investment.cancelRefundAmount ?? 0), String(cancellation.refund_display_currency ?? investment.cancelRefundCurrency ?? activeCurrency).toUpperCase() as any)} />
              <ListItem title="Cancellation Fee" right={formatCurrencyAmount(0, String(cancellation.refund_display_currency ?? investment.cancelRefundCurrency ?? activeCurrency).toUpperCase() as any)} />
              <ListItem title="Cooling-Off Window" right={`${Number(cancellation.cooling_off_hours ?? investment.coolingOffHours ?? 0)} hours`} />
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>Cancellation Note</Text>
              <TextInput
                style={[styles.input, styles.noteInput]}
                value={note}
                onChangeText={setNote}
                placeholder="Optional note for this cancellation"
                placeholderTextColor={colors.muted}
                multiline
              />
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>Authorize Cancellation</Text>
              <Text style={styles.helperText}>A transaction PIN is required because NyZen will immediately reverse the original wallet debit.</Text>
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
          <Button label="Complete Cancellation" onPress={handleConfirm} disabled={!canSubmit} />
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
    heroCard: { borderRadius: 22, padding: spacing.m, marginBottom: spacing.m },
    heroHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.s, marginBottom: spacing.s },
    heroBadge: {
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    heroBadgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroMetaPill: {
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      backgroundColor: 'rgba(16,24,40,0.18)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.14)',
    },
    heroMetaPillText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroTitle: { fontFamily: fonts.bold, fontSize: 20, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: 'rgba(255,255,255,0.86)' },
    heroStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.s },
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
