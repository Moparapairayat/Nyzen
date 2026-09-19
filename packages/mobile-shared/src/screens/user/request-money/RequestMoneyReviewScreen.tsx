import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Contact = {
  name: string;
  phone: string;
  username?: string;
  identifier?: string;
};

const trustPoints = [
  'No money moves until the payer approves.',
  'Requests expire automatically if ignored.',
  'You will get a live notification on approval or decline.',
];

export function RequestMoneyReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const contact: Contact = route.params?.contact ?? { name: 'Contact', phone: '' };
  const amount: string = route.params?.amount ?? '0';
  const note: string = route.params?.note ?? '';
  const purpose: string = route.params?.purpose ?? '';
  const expiry: string = route.params?.expiry ?? '24 hours';
  const expiryMinutes: number = Number(route.params?.expiry_minutes ?? 1440);
  const requestCurrency = String(route.params?.currency ?? getActiveCurrency()).toUpperCase();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const requestMoneyIdempotencyKeyRef = useRef(`rq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const identifier = String(contact.identifier ?? contact.phone ?? '').trim();
  const numericAmount = Number(amount || 0);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Request Money" subtitle="Step 3 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroEyebrow}>FINAL REVIEW</Text>
          <Text style={styles.heroAmount}>{formatCurrencyAmount(numericAmount, requestCurrency as any)}</Text>
          <Text style={styles.heroTitle}>Requesting from {contact.name}</Text>
          <Text style={styles.heroSubtitle}>Send only when everything looks correct. The payer will see this exact amount and note.</Text>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Request summary</Text>
          <View style={styles.personRow}>
            <View style={styles.personAvatar}>
              <Text style={styles.personAvatarText}>{contact.name.split(' ').map((part) => part[0]).join('').slice(0, 2)}</Text>
            </View>
            <View style={styles.personContent}>
              <Text style={styles.personName}>{contact.name}</Text>
              <Text style={styles.personIdentifier}>{identifier || contact.phone}</Text>
            </View>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Amount</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(amount, requestCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Charge</Text>
            <Text style={styles.summaryValue}>No charge</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Expiry</Text>
            <Text style={styles.summaryValue}>{expiry}</Text>
          </View>
          <View style={styles.summaryRowNoBorder}>
            <Text style={styles.summaryLabel}>Request type</Text>
            <Text style={styles.summaryValue}>In-app request</Text>
          </View>
        </Card>

        {(purpose || note) ? (
          <Card>
            <Text style={styles.sectionTitle}>Message shown to payer</Text>
            {purpose ? <Text style={styles.purposeTag}>{purpose}</Text> : null}
            <Text style={styles.noteText}>{note || purpose}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>What happens next</Text>
          {trustPoints.map((point) => (
            <View key={point} style={styles.pointRow}>
              <AppIcon ionicon="shield-checkmark-outline" size={16} color={colors.primary} />
              <Text style={styles.pointText}>{point}</Text>
            </View>
          ))}
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <Button
          label={isSubmitting ? 'Sending request...' : 'Send Request'}
          disabled={isSubmitting}
          onPress={async () => {
            const recipient = identifier || String(contact.phone ?? '').trim();
            const numericAmount = Number(amount);
            if (!recipient) {
              setSubmitError('Recipient is required.');
              return;
            }
            if (!numericAmount || numericAmount <= 0) {
              setSubmitError('Enter a valid amount.');
              return;
            }

            try {
              setSubmitError(null);
              setIsSubmitting(true);
              const idempotencyKey = requestMoneyIdempotencyKeyRef.current;
              const response = await userService.createWalletRequestMoney(
                {
                  recipient,
                  amount: numericAmount,
                  note: note || undefined,
                  expiry_minutes: expiryMinutes,
                  currency: requestCurrency,
                },
                idempotencyKey,
              );
              const request = response?.request ?? response?.request_money ?? {};
              await queryClient.invalidateQueries({ queryKey: ['request-money-history'] });
              navigation.replace('RequestMoneySuccessScreen', {
                flow: 'request_sent',
                amount: request.amount ?? numericAmount,
                currency: request.currency ?? requestCurrency,
                charge: 0,
                total_amount: request.total_amount ?? request.amount ?? numericAmount,
                trx: request.reference ?? request.request_id,
                reference: request.reference ?? request.request_id,
                status: request.status ?? 'PENDING',
                created_at: request.created_at ?? new Date().toISOString(),
                expires_at: request.expires_at,
                note: request.note ?? note ?? undefined,
                recipient: contact.name,
                account: request.counterparty?.display_name ?? contact.name,
                method: 'In-App Request',
                transactionType: 'Request Money',
              });
            } catch (error: any) {
              setSubmitError(extractApiErrorMessage(error, 'Request failed. Please try again.'));
            } finally {
              setIsSubmitting(false);
            }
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
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: 24,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroEyebrow: {
      fontFamily: fonts.bold,
      fontSize: 11,
      letterSpacing: 1.2,
      color: 'rgba(255,255,255,0.72)',
    },
    heroAmount: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 30,
      color: colors.white,
    },
    heroTitle: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.9)',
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
      marginBottom: spacing.s,
    },
    personAvatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: isDark ? colors.surfaceAlt : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
      ...shadows.soft,
    },
    personAvatarText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    personContent: {
      flex: 1,
    },
    personName: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    personIdentifier: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryRowNoBorder: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingTop: spacing.s,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    purposeTag: {
      alignSelf: 'flex-start',
      marginBottom: spacing.s,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(22, 152, 134, 0.18)' : 'rgba(22, 152, 134, 0.12)',
      color: colors.primary,
      fontFamily: fonts.bold,
      fontSize: 10,
    },
    noteText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    pointRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    pointText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
  });
