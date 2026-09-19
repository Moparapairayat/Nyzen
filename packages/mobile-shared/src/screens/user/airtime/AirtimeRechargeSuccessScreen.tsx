import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  Button,
  Card,
  ReceiptActions,
  SuccessDetailsCard,
  TopBar,
  buildSuccessDetails,
  fonts,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { useNavigation, useRoute } from '@react-navigation/native';

const normalizeStatus = (value: unknown) => String(value ?? '').trim().toUpperCase();

export function AirtimeRechargeSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const transactionReference = String(
    (params as any).reference ?? (params as any).trx ?? (params as any).transaction_id ?? '',
  ).trim();
  const activeCurrency = getActiveCurrency();
  const amount = Number(params.amount ?? 0);
  const charge = Number(params.charge ?? 0);
  const walletAmount = Number(params.walletAmount ?? amount);
  const requestedAmount = Number(params.requestedAmount ?? amount);
  const deliveredAmount = Number(params.deliveredAmount ?? 0);
  const walletCurrency = String(params.walletCurrency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const requestedCurrency =
    String(params.requestedCurrency ?? walletCurrency).trim().toUpperCase() || walletCurrency;
  const deliveredCurrency =
    String(params.deliveredCurrency ?? requestedCurrency).trim().toUpperCase() || requestedCurrency;
  const providerStatus = normalizeStatus(params.providerStatus ?? params.status);
  const isPending = ['PENDING', 'PROCESSING', 'INITIATED'].includes(providerStatus);
  const isSuccess = ['COMPLETED', 'SUCCESS', 'SUCCESSFUL', 'SUCCEEDED'].includes(providerStatus);
  const title = isPending ? 'Recharge Submitted' : isSuccess ? 'Recharge Completed' : 'Recharge Update';
  const topupValue = deliveredAmount > 0 ? deliveredAmount : requestedAmount || amount;
  const topupCurrency = (deliveredAmount > 0 ? deliveredCurrency : requestedCurrency) as any;
  const subtitle = isPending
    ? `${formatCurrencyAmount(topupValue, topupCurrency)} is now syncing with the mobile operator.`
    : walletCurrency === String(topupCurrency).toUpperCase()
      ? `${formatCurrencyAmount(topupValue, topupCurrency)} has been applied to the selected number.`
      : `${formatCurrencyAmount(topupValue, topupCurrency)} has been applied. Wallet debit ${formatCurrencyAmount(
          walletAmount,
          walletCurrency as any,
        )}.`;
  const statusTone = isPending
    ? {
        icon: 'time-outline' as const,
        color: colors.warning,
        chipBg: isDark ? 'rgba(245,158,11,0.18)' : 'rgba(245,158,11,0.12)',
        chipBorder: isDark ? 'rgba(245,158,11,0.32)' : 'rgba(245,158,11,0.24)',
      }
    : isSuccess
      ? {
          icon: 'checkmark-circle-outline' as const,
          color: colors.success,
          chipBg: isDark ? 'rgba(34,197,94,0.18)' : 'rgba(22,163,74,0.12)',
          chipBorder: isDark ? 'rgba(34,197,94,0.32)' : 'rgba(22,163,74,0.2)',
        }
      : {
          icon: 'alert-circle-outline' as const,
          color: colors.danger,
          chipBg: isDark ? 'rgba(248,113,113,0.18)' : 'rgba(239,68,68,0.12)',
          chipBorder: isDark ? 'rgba(248,113,113,0.32)' : 'rgba(239,68,68,0.2)',
        };

  const details = buildSuccessDetails(
    {
      ...params,
      amount: formatCurrencyAmount(walletAmount, walletCurrency as any),
      charge: formatCurrencyAmount(charge, walletCurrency as any),
      total_amount: formatCurrencyAmount(walletAmount + charge, walletCurrency as any),
      newBalance:
        params.new_balance !== undefined && params.new_balance !== null
          ? formatCurrencyAmount(Number(params.new_balance), String(params.new_balance_currency ?? walletCurrency) as any)
          : undefined,
      status: providerStatus || params.status || 'PENDING',
      method: params.method ?? params.operatorName ?? 'Airtime',
      account: params.recipient ?? params.reference,
      reference: transactionReference || params.reference,
    },
    walletCurrency,
    [
      ...(params.countryCode ? [{ label: 'Country', value: String(params.countryCode).toUpperCase() }] : []),
      ...(params.providerTransactionId
        ? [{ label: 'Provider Reference', value: String(params.providerTransactionId) }]
        : []),
      ...(params.operatorTransactionId
        ? [{ label: 'Operator Reference', value: String(params.operatorTransactionId) }]
        : []),
      ...(providerStatus ? [{ label: 'Provider Status', value: providerStatus }] : []),
      ...(walletAmount > 0
        ? [{ label: 'Wallet Debit', value: formatCurrencyAmount(walletAmount, walletCurrency as any) }]
        : []),
      ...(requestedAmount > 0
        ? [{ label: 'Top-up Request', value: formatCurrencyAmount(requestedAmount, requestedCurrency as any) }]
        : []),
      ...(deliveredAmount > 0
        ? [{ label: 'Delivered Value', value: formatCurrencyAmount(deliveredAmount, deliveredCurrency as any) }]
        : []),
      ...(params.providerRequestMode
        ? [{ label: 'Settlement Mode', value: String(params.providerRequestMode).replace(/_/g, ' ') }]
        : []),
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Recharge"
        subtitle={isPending ? 'Submitted' : 'Success'}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.iconWrap, { backgroundColor: statusTone.chipBg, borderColor: statusTone.chipBorder }]}>
          <AppIcon ionicon={statusTone.icon} size={64} color={statusTone.color} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        <Card style={styles.statusCard}>
          <View style={styles.statusRow}>
            <View style={styles.statusMeta}>
              <Text style={styles.statusLabel}>Network Status</Text>
              <Text style={styles.statusValue}>{providerStatus || 'PENDING'}</Text>
            </View>
            <View style={[styles.statusChip, { backgroundColor: statusTone.chipBg, borderColor: statusTone.chipBorder }]}>
              <Text style={[styles.statusChipText, { color: statusTone.color }]}>
                {isPending ? 'Syncing' : isSuccess ? 'Confirmed' : 'Attention'}
              </Text>
            </View>
          </View>
          <View style={styles.snapshotRow}>
            <View style={styles.snapshotItem}>
              <Text style={styles.snapshotLabel}>Wallet Debit</Text>
              <Text style={styles.snapshotValue}>{formatCurrencyAmount(walletAmount, walletCurrency as any)}</Text>
            </View>
            <View style={styles.snapshotItem}>
              <Text style={styles.snapshotLabel}>Recharge Value</Text>
              <Text style={styles.snapshotValue}>
                {formatCurrencyAmount(
                  deliveredAmount > 0 ? deliveredAmount : requestedAmount || amount,
                  (deliveredAmount > 0 ? deliveredCurrency : requestedCurrency) as any,
                )}
              </Text>
            </View>
          </View>
          {params.providerTransactionId ? (
            <View style={styles.referenceRow}>
              <Text style={styles.referenceLabel}>Provider Ref</Text>
              <Text style={styles.referenceValue}>{String(params.providerTransactionId)}</Text>
            </View>
          ) : null}
        </Card>

        <SuccessDetailsCard title="Recharge Summary" details={details} />
        <ReceiptActions
          details={details}
          receiptTitle="Airtime Receipt"
          filePrefix="nyzen-airtime"
          transactionReference={transactionReference}
        />
        <View style={styles.actionRow}>
          <Button label="Go to Dashboard" onPress={() => navigation.navigate('DashboardScreen')} />
          <Button
            label="Recharge Again"
            variant="secondary"
            onPress={() => navigation.navigate('AirtimeRechargeScreen')}
          />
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
      alignItems: 'center',
      justifyContent: 'flex-start',
      paddingBottom: spacing.xxl,
    },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
      marginBottom: spacing.s,
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.l,
    },
    statusCard: {
      width: '100%',
      marginBottom: spacing.s,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    statusMeta: {
      flex: 1,
    },
    statusLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    statusValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    statusChip: {
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
    },
    statusChipText: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    snapshotRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    snapshotItem: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 14,
      padding: spacing.s,
      backgroundColor: colors.surfaceAlt,
    },
    snapshotLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      marginBottom: spacing.xs,
    },
    snapshotValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    referenceRow: {
      marginTop: spacing.m,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      gap: spacing.xs,
    },
    referenceLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    referenceValue: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.primary,
    },
    actionRow: {
      width: '100%',
      gap: spacing.s,
      marginTop: spacing.m,
    },
  });
