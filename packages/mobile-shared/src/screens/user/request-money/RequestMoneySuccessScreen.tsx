import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, ReceiptActions, SuccessDetailsCard, TopBar, fonts, spacing } from '../../../components/ui';
import type { SuccessDetail } from '../../../components/ui/SuccessDetailsCard';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

const formatDateText = (value?: string) => {
  const text = String(value ?? '').trim();
  if (!text) return '-';
  const timestamp = Date.parse(text);
  if (Number.isNaN(timestamp)) return text;
  return new Date(timestamp).toLocaleString();
};

export function RequestMoneySuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const params = route.params ?? {};
  const transactionReference = String((params as any).trx ?? (params as any).reference ?? '').trim();
  const amountValue = Number((params as any).amount ?? 0);
  const flow = String((params as any).flow ?? 'request_sent');
  const requestCurrency = String((params as any).currency ?? getActiveCurrency()).toUpperCase();
  const formattedAmount = formatCurrencyAmount(amountValue, requestCurrency as any);
  const status = String((params as any).status ?? (flow === 'request_rejected' ? 'REJECTED' : flow === 'request_approved' ? 'APPROVED' : 'PENDING')).toUpperCase();
  const accountName = String((params as any).account ?? (params as any).recipient ?? '-').trim() || '-';
  const accountIdentifier = String((params as any).accountIdentifier ?? '').trim();
  const note = String((params as any).note ?? '').trim();
  const expiresAt = String((params as any).expires_at ?? '').trim();
  const createdAt = String((params as any).created_at ?? '').trim();
  const newBalance = (params as any).new_balance;

  const isApproved = flow === 'request_approved';
  const isRejected = flow === 'request_rejected';

  const title = isApproved ? 'Payment Sent' : isRejected ? 'Request Declined' : 'Request Delivered';
  const subtitle = isApproved
    ? `${formattedAmount} has been sent successfully.`
    : isRejected
      ? 'The request was declined and no money left your wallet.'
      : `${formattedAmount} request has been delivered to the payer.`;

  const statusTone = isRejected
    ? {
        accent: colors.danger,
        icon: 'close-circle',
        badgeBg: isDark ? 'rgba(248,113,113,0.18)' : 'rgba(248,113,113,0.14)',
        gradient: ['#5A2034', '#34182F'] as [string, string],
      }
    : isApproved
      ? {
          accent: colors.success,
          icon: 'checkmark-circle',
          badgeBg: isDark ? 'rgba(34,197,94,0.18)' : 'rgba(34,197,94,0.14)',
          gradient: gradients.brand,
        }
      : {
          accent: colors.primary,
          icon: 'paper-plane',
          badgeBg: isDark ? 'rgba(22, 152, 134, 0.18)' : 'rgba(22, 152, 134, 0.14)',
          gradient: gradients.brand,
        };

  const details: SuccessDetail[] = [
    { label: isApproved ? 'Paid Amount' : 'Request Amount', value: formattedAmount },
    { label: isApproved ? 'Paid To' : 'Counterparty', value: accountName },
    { label: 'Reference', value: transactionReference || String((params as any).reference ?? '').trim() },
    { label: 'Status', value: status },
    { label: 'Method', value: String((params as any).method ?? (isApproved ? 'Wallet Transfer' : 'In-App Request')) },
    { label: 'Identifier', value: accountIdentifier },
    { label: 'Note', value: note },
    { label: 'Expires At', value: expiresAt ? formatDateText(expiresAt) : '' },
    { label: 'Time', value: formatDateText(createdAt) },
    {
      label: 'New Balance',
      value: newBalance !== undefined && newBalance !== null && newBalance !== ''
        ? formatCurrencyAmount(Number(newBalance), requestCurrency as any)
        : '',
    },
  ].filter((row) => row.value);

  const timeline = isApproved
    ? [
        'Request approved by you',
        'Wallet debited instantly',
        'Requester notified of payment',
      ]
    : isRejected
      ? [
          'Request reviewed',
          'Decline response sent',
          'No wallet movement completed',
        ]
      : [
          'Request created',
          'Payer notified instantly',
          'Waiting for approval or decline',
        ];

  const primaryLabel = isApproved || isRejected ? 'Back to Requests' : 'View Requests';
  const receiptTitle = isApproved ? 'Request Payment Receipt' : 'Request Receipt';

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Request Money" subtitle="Completed" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={statusTone.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroIconWrap}>
            <AppIcon ionicon={statusTone.icon as any} size={38} color={colors.white} />
          </View>
          <Text style={styles.heroEyebrow}>{isApproved ? 'REQUEST SETTLED' : isRejected ? 'REQUEST CLOSED' : 'REQUEST SENT'}</Text>
          <Text style={styles.heroTitle}>{title}</Text>
          <Text style={styles.heroSubtitle}>{subtitle}</Text>
          <View style={styles.heroAmountWrap}>
            <Text style={styles.heroAmount}>{formattedAmount}</Text>
            <View style={[styles.statusBadge, { backgroundColor: statusTone.badgeBg }]}>
              <Text style={[styles.statusBadgeText, { color: statusTone.accent }]}>{status}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>{isApproved ? 'Settlement summary' : 'Request summary'}</Text>
          <View style={styles.personRow}>
            <View style={styles.personAvatar}>
              <Text style={styles.personAvatarText}>
                {accountName
                  .split(' ')
                  .map((part) => part[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </Text>
            </View>
            <View style={styles.personBody}>
              <Text style={styles.personName}>{accountName}</Text>
              <Text style={styles.personMeta}>{accountIdentifier || 'NyZen user'}</Text>
            </View>
          </View>

          {timeline.map((item, index) => (
            <View key={item} style={[styles.timelineRow, index === timeline.length - 1 && styles.timelineRowLast]}>
              <View style={styles.timelineDot}>
                <AppIcon ionicon="checkmark" size={12} color={colors.white} />
              </View>
              <Text style={styles.timelineText}>{item}</Text>
            </View>
          ))}
        </Card>

        <SuccessDetailsCard
          title={isApproved ? 'Payment Snapshot' : 'Request Snapshot'}
          details={details}
        />

        <ReceiptActions
          details={details}
          receiptTitle={receiptTitle}
          transactionReference={transactionReference}
        />

        <View style={styles.actionRow}>
          <Button label={primaryLabel} onPress={() => navigation.navigate('RequestMoneyHistoryScreen')} />
          <Button label="Back to Dashboard" variant="secondary" onPress={() => navigation.navigate('DashboardScreen')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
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
      borderRadius: 26,
      padding: spacing.l,
      marginBottom: spacing.m,
      ...shadows.lift,
    },
    heroIconWrap: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    heroEyebrow: {
      marginTop: spacing.m,
      fontFamily: fonts.bold,
      fontSize: 11,
      letterSpacing: 1.2,
      color: 'rgba(255,255,255,0.74)',
    },
    heroTitle: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.9)',
    },
    heroAmountWrap: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroAmount: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 28,
      color: colors.white,
    },
    statusBadge: {
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 7,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
    },
    statusBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    personRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    personAvatar: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    personAvatarText: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    personBody: {
      flex: 1,
    },
    personName: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    personMeta: {
      marginTop: 3,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    timelineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    timelineRowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    timelineDot: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    timelineText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    actionRow: {
      gap: spacing.s,
      marginTop: spacing.m,
    },
  });
