import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Button,
  Card,
  ReceiptActions,
  TopBar,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

export function SavingsSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const params = route.params ?? {};
  const mode: 'open' | 'due' = params.mode === 'due' ? 'due' : 'open';
  const activeCurrency = getActiveCurrency();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);

  const plan = params.savingsPlan && typeof params.savingsPlan === 'object' ? params.savingsPlan : {};
  const transaction = params.transaction && typeof params.transaction === 'object' ? params.transaction : {};
  const walletCurrency = String(params.walletCurrency ?? plan.wallet_currency ?? activeCurrency).toUpperCase();
  const reference = String(params.reference ?? transaction.reference ?? transaction.tx_ref ?? plan.reference ?? '').trim();
  const accountNumber = String(params.accountNumber ?? plan.masked_account_number ?? plan.account_number ?? '-').trim();
  const fullAccountNumber = String(params.fullAccountNumber ?? plan.account_number ?? '').trim();
  const amountWallet =
    mode === 'due'
      ? Number(transaction.amount ?? params.amount ?? plan.monthly_amount_wallet ?? 0)
      : Number(plan.monthly_amount_wallet ?? params.amount ?? transaction.amount ?? 0);
  const amountBdt = Number(params.amountBdt ?? plan.monthly_amount_bdt ?? 0);
  const newBalance = Number(params.newBalance ?? 0);
  const planId = String(plan.reference ?? reference).trim();
  const title = mode === 'due' ? 'Installment Collected' : 'DPS Plan Opened';
  const subtitle =
    mode === 'due'
      ? 'The due installment has been collected and the plan has been refreshed.'
      : 'Your first DPS installment was collected successfully and the plan is now active.';

  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(fullAccountNumber || accountNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }, [accountNumber, fullAccountNumber]);

  const receiptDetails = useMemo(
    () => [
      { label: 'Reference', value: reference || '-' },
      { label: 'DPS account', value: accountNumber || '-' },
      { label: 'Plan', value: String(plan.plan_name ?? 'Savings Plan') },
      { label: 'Partner', value: String(plan.partner_name ?? '-') },
      { label: mode === 'due' ? 'Installment' : 'Monthly deposit', value: formatCurrencyAmount(amountBdt, 'BDT' as any) },
      { label: 'Wallet debit', value: formatCurrencyAmount(amountWallet, walletCurrency as any) },
      { label: 'New balance', value: formatCurrencyAmount(newBalance, walletCurrency as any) },
    ],
    [accountNumber, amountBdt, amountWallet, mode, newBalance, plan.partner_name, plan.plan_name, reference, walletCurrency],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Savings"
        subtitle="Confirmation"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="checkmark-circle" size={64} color={colors.success} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        <Card>
          <View style={styles.accountHeader}>
            <View>
              <Text style={styles.sectionTitle}>DPS Account</Text>
              <Text style={styles.accountValue}>{accountNumber}</Text>
            </View>
            <Pressable style={styles.copyButton} onPress={handleCopy}>
              <AppIcon ionicon={copied ? 'checkmark' : 'copy-outline'} size={14} color={copied ? colors.success : colors.primary} />
              <Text style={styles.copyText}>{copied ? 'Copied' : 'Copy'}</Text>
            </Pressable>
          </View>
          <Text style={styles.helperText}>Use this DPS account number for statements and support references.</Text>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Processing Timeline</Text>
          <View style={styles.timelineRow}>
            <View style={styles.timelineDotWrap}>
              <View style={[styles.timelineDot, styles.timelineDone]} />
            </View>
            <View style={styles.timelineBody}>
              <Text style={styles.timelineTitle}>Authorized</Text>
              <Text style={styles.timelineDescription}>Transaction PIN verification completed successfully.</Text>
            </View>
          </View>
          <View style={styles.timelineRow}>
            <View style={styles.timelineDotWrap}>
              <View style={[styles.timelineDot, styles.timelineDone]} />
            </View>
            <View style={styles.timelineBody}>
              <Text style={styles.timelineTitle}>{mode === 'due' ? 'Installment Collected' : 'First Installment Collected'}</Text>
              <Text style={styles.timelineDescription}>
                {formatCurrencyAmount(amountWallet, walletCurrency as any)} was debited from your wallet.
              </Text>
            </View>
          </View>
          <View style={styles.timelineRow}>
            <View style={styles.timelineDotWrap}>
              <View style={[styles.timelineDot, styles.timelineActive]} />
            </View>
            <View style={styles.timelineBody}>
              <Text style={styles.timelineTitle}>{mode === 'due' ? 'Plan Refreshed' : 'Plan Activated'}</Text>
              <Text style={styles.timelineDescription}>
                Your DPS lifecycle and future monthly collection schedule are now updated.
              </Text>
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Receipt Summary</Text>
          {receiptDetails.map((item) => (
            <View key={item.label} style={styles.detailRow}>
              <Text style={styles.detailLabel}>{item.label}</Text>
              <Text style={styles.detailValue}>{item.value}</Text>
            </View>
          ))}
        </Card>

        <ReceiptActions details={receiptDetails} transactionReference={reference} />

        <View style={styles.actionRow}>
          <Button
            label="Track Plan"
            onPress={() =>
              navigation.navigate('SavingsDetailsScreen', {
                id: planId,
                plan,
              })
            }
          />
          <Button label="Savings History" variant="secondary" onPress={() => navigation.navigate('SavingsHistoryScreen')} />
        </View>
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
      flexGrow: 1,
      padding: spacing.l,
      paddingBottom: spacing.xxl,
    },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: isDark ? 'rgba(16,185,129,0.18)' : 'rgba(22,163,74,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
      alignSelf: 'center',
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.text,
      marginBottom: spacing.s,
      textAlign: 'center',
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.l,
      lineHeight: 19,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    accountHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    accountValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.primary,
    },
    copyButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    copyText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.primary,
    },
    helperText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 18,
    },
    timelineRow: {
      flexDirection: 'row',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    timelineDotWrap: {
      width: 18,
      alignItems: 'center',
      paddingTop: 4,
    },
    timelineDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    timelineDone: {
      backgroundColor: colors.success,
    },
    timelineActive: {
      backgroundColor: colors.primary,
    },
    timelineBody: {
      flex: 1,
    },
    timelineTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    timelineDescription: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 17,
    },
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    detailLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    detailValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    actionRow: {
      gap: spacing.s,
      marginTop: spacing.m,
    },
  });
