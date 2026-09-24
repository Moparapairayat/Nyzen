import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { ActionButton, PageHeader, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { DEFAULT_EXPIRY_MINUTES, type RequestContact, expiryLabel, firstName } from './requestKit';

/** One look at the request before it goes: who, how much, and what happens next. */
export function RequestMoneyReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const contact: RequestContact = route.params?.contact ?? { name: 'Contact', phone: '' };
  const amount = Number(route.params?.amount ?? 0) || 0;
  const note = String(route.params?.note ?? route.params?.purpose ?? '').trim();
  const expiryMinutes = Number(route.params?.expiry_minutes ?? DEFAULT_EXPIRY_MINUTES) || DEFAULT_EXPIRY_MINUTES;
  const currency = String(route.params?.currency ?? getActiveCurrency()).toUpperCase();
  const identifier = String(contact.identifier ?? contact.phone ?? '').trim();
  const who = firstName(contact.name);
  const formattedAmount = formatCurrencyAmount(amount, currency as any);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // One key per review, so a double tap or a retry never makes two requests.
  const idempotencyKey = useRef(`rq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const steps: Array<{ icon: AppIconName; text: string }> = [
    { icon: 'bell', text: `${who} gets a notification with your request.` },
    { icon: 'lock', text: 'No money moves until they choose to pay.' },
    { icon: 'timer', text: `It closes on its own if not answered in ${expiryLabel(expiryMinutes)}.` },
  ];

  const submit = async () => {
    const recipient = identifier || String(contact.phone ?? '').trim();
    if (!recipient) {
      setSubmitError('Choose who to ask first.');
      return;
    }
    if (amount <= 0) {
      setSubmitError('Enter an amount first.');
      return;
    }

    try {
      setSubmitError(null);
      setIsSubmitting(true);
      const response = await userService.createWalletRequestMoney(
        {
          recipient,
          amount,
          note: note || undefined,
          expiry_minutes: expiryMinutes,
          currency,
        },
        idempotencyKey.current,
      );
      const request = response?.request ?? response?.request_money ?? {};
      await queryClient.invalidateQueries({ queryKey: ['request-money-history'] });
      navigation.replace('RequestMoneySuccessScreen', {
        flow: 'request_sent',
        amount: request.amount ?? amount,
        currency: request.currency ?? currency,
        charge: 0,
        total_amount: request.total_amount ?? request.amount ?? amount,
        trx: request.reference ?? request.request_id,
        reference: request.reference ?? request.request_id,
        status: request.status ?? 'PENDING',
        created_at: request.created_at ?? new Date().toISOString(),
        expires_at: request.expires_at,
        note: request.note ?? (note || undefined),
        recipient: contact.name,
        account: request.counterparty?.display_name ?? contact.name,
        accountIdentifier: identifier || undefined,
        avatar_url: contact.avatar_url,
        method: 'In-App Request',
        transactionType: 'Request Money',
      });
    } catch (error: any) {
      setSubmitError(extractApiErrorMessage(error, 'Request failed. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Review" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View>
            <UserAvatar
              user={{ avatar: contact.avatar_url }}
              name={contact.name}
              size={72}
              imageSize={72}
              preferInitials
            />
            <View style={styles.askBadge}>
              <AppIcon name="request" size={14} color={colors.white} weight="bold" />
            </View>
          </View>
          <Text style={styles.heroLabel}>You're asking {contact.name} for</Text>
          <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
            {formattedAmount}
          </Text>
          {identifier ? (
            <View style={styles.idChip}>
              {contact.is_verified ? (
                <AppIcon name="shieldCheck" size={13} color={colors.success} weight="fill" />
              ) : null}
              <Text style={styles.idText} numberOfLines={1}>
                {identifier}
              </Text>
            </View>
          ) : null}
          {note ? (
            <View style={styles.noteBubble}>
              <Text style={styles.noteText} numberOfLines={3}>
                “{note}”
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <View style={[styles.row, styles.rowFirst]}>
            <Text style={styles.rowLabel}>Amount</Text>
            <Text style={styles.rowValue}>{formattedAmount}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Fee</Text>
            <Text style={[styles.rowValue, { color: colors.success }]}>Free</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>You'll receive</Text>
            <Text style={styles.rowValueStrong}>{formattedAmount}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Expires in</Text>
            <Text style={styles.rowValue}>{expiryLabel(expiryMinutes)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>What happens next</Text>
          {steps.map((step) => (
            <View key={step.text} style={styles.step}>
              <View style={styles.stepIcon}>
                <AppIcon name={step.icon} size={16} color={colors.primary} />
              </View>
              <Text style={styles.stepText}>{step.text}</Text>
            </View>
          ))}
        </View>

        {submitError ? (
          <View style={styles.errorBanner}>
            <AppIcon name="warning" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{submitError}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <ActionButton
          label="Send request"
          loading={isSubmitting}
          loadingLabel="Sending…"
          onPress={() => void submit()}
        />
      </View>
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
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.m,
      paddingBottom: spacing.l,
    },
    askBadge: {
      position: 'absolute',
      right: -2,
      bottom: -2,
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderWidth: 3,
      borderColor: colors.background,
    },
    heroLabel: {
      marginTop: spacing.m,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
      textAlign: 'center',
    },
    heroAmount: {
      marginTop: 2,
      fontSize: 44,
      lineHeight: 52,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    idChip: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      maxWidth: '100%',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
    },
    idText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    noteBubble: {
      marginTop: spacing.m,
      maxWidth: '90%',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
      borderTopLeftRadius: 6,
      backgroundColor: colors.primarySoft,
    },
    noteText: {
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.italic,
      color: colors.text,
      textAlign: 'center',
    },
    card: {
      marginBottom: spacing.m,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cardTitle: {
      paddingTop: spacing.s + 4,
      paddingBottom: spacing.xs,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      paddingVertical: spacing.s + 6,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowFirst: {
      borderTopWidth: 0,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    rowValue: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'right',
    },
    rowValueStrong: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    stepIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    stepText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
  });
