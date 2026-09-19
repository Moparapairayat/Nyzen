import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import QRCode from 'react-native-qrcode-svg';
import {
  Button,
  Card,
  SuccessDetailsCard,
  TopBar,
  buildSuccessDetails,
  fonts,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';

type AirtimeHistoryRecord = {
  trx?: string;
  amount?: number;
  charge?: number;
  status?: string;
  statusText?: string;
  createdAt?: string;
  recipient?: string;
  countryCode?: string | null;
  operatorName?: string;
  reference?: string;
  note?: string;
  providerTransactionId?: string | null;
  providerStatus?: string | null;
  operatorTransactionId?: string | null;
  walletAmount?: number | null;
  walletCurrency?: string | null;
  providerRequestAmount?: number | null;
  providerRequestCurrency?: string | null;
  deliveredAmount?: number | null;
  deliveredCurrency?: string | null;
  operatorId?: number | null;
  verificationHash?: string | null;
};

const toFallbackVerificationHash = (input: string) => {
  // Lightweight deterministic hash for receipt integrity marker (not cryptographic signing).
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return `NX-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
};

function isRetryable(status?: string) {
  const normalized = String(status || '').trim().toUpperCase();
  return ['FAILED', 'CANCELED', 'EXPIRED'].includes(normalized);
}

export function AirtimeRechargeDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const record = (route.params?.record ?? {}) as AirtimeHistoryRecord;

  const amount = Number(record.amount ?? 0);
  const charge = Number(record.charge ?? 0);
  const statusText = record.statusText ?? record.status ?? 'Completed';
  const reference = record.reference ?? record.recipient ?? '-';
  const recipient = record.recipient ?? '-';
  const countryCode = record.countryCode ?? '-';
  const operatorName = record.operatorName ?? 'Airtime';
  const transactionId = record.trx ?? '-';
  const createdAt = record.createdAt ?? new Date().toLocaleString();
  const walletAmount = Number(record.walletAmount ?? amount);
  const walletCurrency = String(record.walletCurrency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const providerRequestAmount = Number(record.providerRequestAmount ?? amount);
  const providerRequestCurrency =
    String(record.providerRequestCurrency ?? walletCurrency).trim().toUpperCase() || walletCurrency;
  const deliveredAmount = Number(record.deliveredAmount ?? 0);
  const deliveredCurrency =
    String(record.deliveredCurrency ?? providerRequestCurrency).trim().toUpperCase() || providerRequestCurrency;
  const fallbackHash = toFallbackVerificationHash(
    [
      transactionId,
      operatorName,
      recipient,
      countryCode,
      String(amount),
      String(charge),
      statusText,
      createdAt,
      record.providerTransactionId ?? '',
    ].join('|'),
  );
  const verificationHash = String(record.verificationHash ?? '').trim() || fallbackHash;
  const verificationBase = 'nyzen-ui://verify';
  const verificationLink = `${verificationBase}/airtime/verify-receipt/view?tx=${encodeURIComponent(
    transactionId,
  )}&vh=${encodeURIComponent(verificationHash)}`;
  const [liveStatus, setLiveStatus] = useState<{
    checking: boolean;
    verified: boolean | null;
    reason?: string;
    providerStatus?: string;
  }>({
    checking: false,
    verified: null,
    reason: undefined,
    providerStatus: record.providerStatus ?? undefined,
  });

  const runLiveVerification = useCallback(async () => {
    const tx = String(transactionId || '').trim();
    const vh = String(verificationHash || '').trim();
    if (!tx || !vh || tx === '-' || vh === '-') {
      setLiveStatus({
        checking: false,
        verified: null,
        reason: 'Transaction verification data missing',
      });
      return;
    }

    setLiveStatus((prev) => ({ ...prev, checking: true }));
    try {
      const data = await userService.verifyAirtimeReceipt(tx, vh);
      setLiveStatus({
        checking: false,
        verified: Boolean(data?.verified),
        reason: String(data?.reason ?? ''),
        providerStatus: String(data?.provider_status ?? record.providerStatus ?? '').trim() || undefined,
      });
    } catch {
      setLiveStatus({
        checking: false,
        verified: null,
        reason: 'Live verification unavailable',
        providerStatus: record.providerStatus ?? undefined,
      });
    }
  }, [transactionId, verificationHash]);

  useEffect(() => {
    void runLiveVerification();
  }, [runLiveVerification]);
  const details = buildSuccessDetails(
    {
      amount: formatCurrencyAmount(walletAmount, walletCurrency as any),
      charge: formatCurrencyAmount(charge, walletCurrency as any),
      total_amount: formatCurrencyAmount(walletAmount + charge, walletCurrency as any),
      final_amount: formatCurrencyAmount(walletAmount, walletCurrency as any),
      transactionType: 'Airtime',
      transaction_id: transactionId,
      method: operatorName,
      account: recipient,
      reference,
      note: record.note,
      status: statusText,
      created_at: createdAt,
    },
    walletCurrency,
    [
      ...(record.providerTransactionId
        ? [{ label: 'Provider Reference', value: String(record.providerTransactionId) }]
        : []),
      ...(record.operatorTransactionId
        ? [{ label: 'Operator Reference', value: String(record.operatorTransactionId) }]
        : []),
      ...(liveStatus.providerStatus || record.providerStatus
        ? [{ label: 'Provider Status', value: String(liveStatus.providerStatus ?? record.providerStatus) }]
        : []),
      ...(walletAmount > 0
        ? [{ label: 'Wallet Debit', value: formatCurrencyAmount(walletAmount, walletCurrency as any) }]
        : []),
      ...(providerRequestAmount > 0
        ? [{
            label: 'Top-up Request',
            value: formatCurrencyAmount(providerRequestAmount, providerRequestCurrency as any),
          }]
        : []),
      ...(deliveredAmount > 0
        ? [{
            label: 'Delivered Value',
            value: formatCurrencyAmount(deliveredAmount, deliveredCurrency as any),
          }]
        : []),
      { label: 'Verification Hash', value: verificationHash },
    ],
  );

  const providerStatusLabel = String(liveStatus.providerStatus ?? record.providerStatus ?? statusText)
    .trim()
    .toUpperCase();
  const providerTone = ['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'SUCCEEDED'].includes(providerStatusLabel)
    ? 'success'
    : ['PENDING', 'PROCESSING', 'INITIATED'].includes(providerStatusLabel)
      ? 'warning'
      : 'danger';

  const handleShareReceipt = async () => {
    const message = [
      'Nyzen Airtime Receipt',
      `Transaction ID: ${transactionId}`,
      `Operator: ${operatorName}`,
      `Recipient: ${recipient}`,
      `Country: ${countryCode}`,
      `Wallet Debit: ${formatCurrencyAmount(walletAmount, walletCurrency as any)}`,
      `Charge: ${formatCurrencyAmount(charge, walletCurrency as any)}`,
      providerRequestAmount > 0
        ? `Top-up Request: ${formatCurrencyAmount(providerRequestAmount, providerRequestCurrency as any)}`
        : null,
      deliveredAmount > 0
        ? `Delivered Value: ${formatCurrencyAmount(deliveredAmount, deliveredCurrency as any)}`
        : null,
      `Status: ${statusText}`,
      `Time: ${createdAt}`,
      `Verification: ${verificationHash}`,
      record.providerTransactionId ? `Provider Reference: ${record.providerTransactionId}` : null,
      record.operatorTransactionId ? `Operator Reference: ${record.operatorTransactionId}` : null,
      providerStatusLabel ? `Provider Status: ${providerStatusLabel}` : null,
      record.note ? `Note: ${record.note}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await Share.share({ message });
    } catch {
      Alert.alert('Share failed', 'Unable to share receipt right now.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Airtime Details" subtitle={record.trx ?? 'Transaction'} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.brandCard}>
          <View style={styles.brandRow}>
            <View>
              <Text style={styles.brandTitle}>Nyzen Verified Receipt</Text>
              <Text style={styles.brandSubtitle}>Verified transaction snapshot</Text>
            </View>
            <View style={styles.brandBadge}>
              <AppIcon ionicon="shield-checkmark-outline" size={16} color={colors.white} />
              <Text style={styles.brandBadgeText}>Verified</Text>
            </View>
          </View>
        </LinearGradient>

        <Card style={styles.heroCard}>
          <View style={styles.heroRow}>
            <View style={styles.iconBubble}>
              <AppIcon ionicon="cellular-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.heroBody}>
              <Text style={styles.heroTitle}>{record.operatorName ?? 'Airtime Recharge'}</Text>
              <Text style={styles.heroSubtitle}>
                {record.countryCode ? `${record.countryCode} ` : ''}
                {record.recipient ?? '-'}
              </Text>
            </View>
            <Text style={styles.amountText}>-{formatCurrencyAmount(walletAmount, walletCurrency as any)}</Text>
          </View>
          <Text style={styles.statusText}>{statusText}</Text>
        </Card>

        <Card style={styles.providerCard}>
          <View style={styles.providerHeader}>
            <View>
              <Text style={styles.providerTitle}>Network & Wallet Summary</Text>
              <Text style={styles.providerSubtitle}>Wallet debit and operator delivery are tracked separately.</Text>
            </View>
            <View
              style={[
                styles.providerBadge,
                providerTone === 'success'
                  ? styles.providerBadgeSuccess
                  : providerTone === 'warning'
                    ? styles.providerBadgeWarning
                    : styles.providerBadgeDanger,
              ]}
            >
              <Text
                style={[
                  styles.providerBadgeText,
                  providerTone === 'success'
                    ? styles.providerBadgeTextSuccess
                    : providerTone === 'warning'
                      ? styles.providerBadgeTextWarning
                      : styles.providerBadgeTextDanger,
                ]}
              >
                {providerStatusLabel || 'PENDING'}
              </Text>
            </View>
          </View>

          <View style={styles.providerMetricsRow}>
            <View style={styles.providerMetric}>
              <Text style={styles.providerMetricLabel}>Wallet Debit</Text>
              <Text style={styles.providerMetricValue}>
                {formatCurrencyAmount(walletAmount, walletCurrency as any)}
              </Text>
            </View>
            <View style={styles.providerMetric}>
              <Text style={styles.providerMetricLabel}>Top-up Request</Text>
              <Text style={styles.providerMetricValue}>
                {formatCurrencyAmount(providerRequestAmount, providerRequestCurrency as any)}
              </Text>
            </View>
          </View>

          {record.providerTransactionId ? (
            <View style={styles.providerRefRow}>
              <Text style={styles.providerRefLabel}>Provider Ref</Text>
              <Text style={styles.providerRefValue}>{record.providerTransactionId}</Text>
            </View>
          ) : null}
          {record.operatorTransactionId ? (
            <View style={styles.providerRefRow}>
              <Text style={styles.providerRefLabel}>Operator Ref</Text>
              <Text style={styles.providerRefValue}>{record.operatorTransactionId}</Text>
            </View>
          ) : null}
        </Card>

        <SuccessDetailsCard details={details} />

        <Card style={styles.verificationCard}>
          <Text style={styles.verificationTitle}>Receipt Verification</Text>
          <Text style={styles.verificationSubtitle}>Scan or copy this link to validate the recharge record.</Text>
          <View style={styles.verificationQrWrap}>
            <QRCode
              value={verificationLink}
              size={132}
              color={isDark ? '#E5E7EB' : '#0F172A'}
              backgroundColor={isDark ? '#111827' : '#FFFFFF'}
            />
          </View>
          <Text style={styles.verificationHash}>{verificationHash}</Text>
          <Text style={styles.verificationUrl} numberOfLines={1}>
            {verificationLink}
          </Text>
          <View style={styles.liveVerifyRow}>
            <View
              style={[
                styles.liveBadge,
                liveStatus.verified === true
                  ? styles.liveBadgeSuccess
                  : liveStatus.verified === false
                    ? styles.liveBadgeFailed
                    : styles.liveBadgeNeutral,
              ]}
            >
              <AppIcon
                ionicon={
                  liveStatus.verified === true
                    ? 'shield-checkmark'
                    : liveStatus.verified === false
                      ? 'alert-circle'
                      : 'time'
                }
                size={13}
                color={
                  liveStatus.verified === true
                    ? '#16A34A'
                    : liveStatus.verified === false
                      ? '#DC2626'
                      : colors.body
                }
              />
              <Text
                style={[
                  styles.liveBadgeText,
                  liveStatus.verified === true
                    ? styles.liveBadgeTextSuccess
                    : liveStatus.verified === false
                      ? styles.liveBadgeTextFailed
                      : null,
                ]}
              >
                {liveStatus.checking
                  ? 'Checking...'
                  : liveStatus.verified === true
                    ? 'Live verified'
                    : liveStatus.verified === false
                      ? 'Hash mismatch'
                      : liveStatus.reason ?? 'Not checked'}
              </Text>
            </View>
          </View>
        </Card>

        <Card style={styles.quickActionCard}>
          <Text style={styles.quickActionTitle}>Share & Verify</Text>
          <View style={styles.quickActionRow}>
            <Pressable style={styles.quickActionButton} onPress={handleShareReceipt}>
              <AppIcon ionicon="share-social-outline" size={16} color={colors.primary} />
              <Text style={styles.quickActionText}>Share Receipt</Text>
            </Pressable>
            <Pressable
              style={styles.quickActionButton}
              onPress={() => {
                void runLiveVerification();
              }}
            >
              <AppIcon ionicon="shield-checkmark-outline" size={16} color={colors.primary} />
              <Text style={styles.quickActionText}>Verify Now</Text>
            </Pressable>
          </View>
          <View style={[styles.quickActionRow, styles.quickActionRowSecond]}>
            <Pressable
              style={[styles.quickActionButton, styles.quickActionButtonFull]}
              onPress={() => {
                void Clipboard.setStringAsync(verificationLink);
                Alert.alert('Verification Link Copied', 'The receipt verification link has been copied.');
              }}
            >
              <AppIcon ionicon="copy-outline" size={16} color={colors.primary} />
              <Text style={styles.quickActionText}>Copy Verify Link</Text>
            </Pressable>
          </View>
        </Card>

        <View style={styles.actionRow}>
          {isRetryable(record.status) ? (
            <Button
              label="Retry Recharge"
              onPress={() =>
                navigation.navigate('AirtimeRechargeScreen', {
                  preset: {
                    seed: Date.now(),
                    countryCode: record.countryCode ?? undefined,
                    phoneNumber: record.recipient ?? undefined,
                    amount,
                    operatorId: record.operatorId ?? undefined,
                    operatorName: record.operatorName ?? undefined,
                  },
                })
              }
            />
          ) : (
            <Button label="Recharge Again" onPress={() => navigation.navigate('AirtimeRechargeScreen')} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    brandCard: {
      borderRadius: 16,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    brandTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.white,
    },
    brandSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.85)',
    },
    brandBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.35)',
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    brandBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroCard: {
      marginBottom: spacing.m,
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    iconBubble: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    heroBody: {
      flex: 1,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    amountText: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.danger,
    },
    statusText: {
      marginTop: spacing.s,
      alignSelf: 'flex-start',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: 999,
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    actionRow: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
    providerCard: {
      marginTop: spacing.m,
    },
    providerHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    providerTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    providerSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    providerBadge: {
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
    },
    providerBadgeSuccess: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.15)' : '#ECFDF5',
      borderColor: isDark ? 'rgba(34,197,94,0.35)' : '#BBF7D0',
    },
    providerBadgeWarning: {
      backgroundColor: isDark ? 'rgba(245,158,11,0.16)' : '#FFFBEB',
      borderColor: isDark ? 'rgba(245,158,11,0.32)' : '#FDE68A',
    },
    providerBadgeDanger: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.14)' : '#FEF2F2',
      borderColor: isDark ? 'rgba(248,113,113,0.35)' : '#FECACA',
    },
    providerBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    providerBadgeTextSuccess: {
      color: isDark ? '#86EFAC' : '#15803D',
    },
    providerBadgeTextWarning: {
      color: isDark ? '#FCD34D' : '#B45309',
    },
    providerBadgeTextDanger: {
      color: isDark ? '#FCA5A5' : '#B91C1C',
    },
    providerMetricsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    providerMetric: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 14,
      padding: spacing.s,
      backgroundColor: colors.surfaceAlt,
    },
    providerMetricLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      marginBottom: spacing.xs,
    },
    providerMetricValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    providerRefRow: {
      marginTop: spacing.s,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      gap: spacing.xs,
    },
    providerRefLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    providerRefValue: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.primary,
    },
    verificationCard: {
      marginTop: spacing.m,
      alignItems: 'center',
    },
    verificationTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    verificationSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.s,
    },
    verificationQrWrap: {
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 16,
      padding: spacing.s,
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
    },
    verificationHash: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    verificationUrl: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    liveVerifyRow: {
      marginTop: spacing.s,
      width: '100%',
      alignItems: 'center',
    },
    liveBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: colors.surfaceAlt,
      borderColor: colors.borderLight,
    },
    liveBadgeNeutral: {
      backgroundColor: colors.surfaceAlt,
      borderColor: colors.borderLight,
    },
    liveBadgeSuccess: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.15)' : '#ECFDF5',
      borderColor: isDark ? 'rgba(34,197,94,0.35)' : '#BBF7D0',
    },
    liveBadgeFailed: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.14)' : '#FEF2F2',
      borderColor: isDark ? 'rgba(248,113,113,0.35)' : '#FECACA',
    },
    liveBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.body,
    },
    liveBadgeTextSuccess: {
      color: isDark ? '#86EFAC' : '#15803D',
    },
    liveBadgeTextFailed: {
      color: isDark ? '#FCA5A5' : '#B91C1C',
    },
    quickActionCard: {
      marginTop: spacing.m,
    },
    quickActionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    quickActionRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    quickActionRowSecond: {
      marginTop: spacing.s,
    },
    quickActionButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 12,
      paddingVertical: spacing.s,
      paddingHorizontal: spacing.s,
    },
    quickActionButtonFull: {
      flex: 0,
      width: '100%',
    },
    quickActionText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
  });
