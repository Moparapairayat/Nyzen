import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, PageHeader, PinSheet, UserAvatar, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { paymentLinksApi } from '../api';
import { STATUS_LABELS, mapPaymentLink } from '../linkKit';
import { refreshMoneyData } from '../../../lib/api/queryClient';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

/** Paying someone's payment link from inside the app, after scanning or opening it. */
export function PayLinkScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const slug = String(route.params?.slug ?? '').trim();

  const [amountText, setAmountText] = useState('');
  const [pinOpen, setPinOpen] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [paidRef, setPaidRef] = useState<string | null>(null);

  const linkQuery = useQuery({
    queryKey: ['pay-link', slug],
    queryFn: () => paymentLinksApi.getPayLink(slug),
    enabled: Boolean(slug),
    retry: false,
  });
  const data = linkQuery.data ?? {};
  const rawLink = data.payment_link ?? data.link ?? data.data ?? (data.id || data.slug ? data : null);
  const link = rawLink ? mapPaymentLink(rawLink) : null;
  const payee = rawLink?.payee ?? rawLink?.owner ?? data.payee ?? {};
  const payeeName = String(payee?.name ?? payee?.display_name ?? 'NyZen user').trim();
  const payeeTag = String(payee?.username ?? '')
    .trim()
    .replace(/^@+/, '');
  const isSelf = Boolean(rawLink?.is_owner ?? data.is_owner);

  const typed = Number(amountText.replace(/,/g, ''));
  const amount = link?.amount ?? (Number.isFinite(typed) && typed > 0 ? typed : 0);
  const money = (value: number) => formatCurrencyAmount(value, (link?.currency ?? 'USD') as any);

  const pay = async (pin: string) => {
    if (!link) return;
    setPinBusy(true);
    setPinError(null);
    try {
      const response = await paymentLinksApi.payPayLink(slug, { amount: link.amount ? undefined : amount, pin });
      haptics.success();
      setPinOpen(false);
      setPaidRef(String(response?.reference ?? response?.transaction?.reference ?? response?.trx ?? ''));
      refreshMoneyData(queryClient);
    } catch (error) {
      haptics.error();
      setPinError(extractApiErrorMessage(error, 'Payment did not go through. Please try again.'));
    } finally {
      setPinBusy(false);
    }
  };

  if (paidRef !== null && link) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.done}>
          <View style={styles.doneIcon}>
            <AppIcon name="check" size={40} color="#FFFFFF" weight="bold" />
          </View>
          <Text style={styles.doneAmount}>{money(amount)}</Text>
          <Text style={styles.doneTitle}>Paid to {payeeName}</Text>
          {link.note ? <Text style={styles.doneNote}>{link.note}</Text> : null}
        </View>
        <View style={styles.footer}>
          {paidRef ? (
            <ActionButton
              label="View receipt"
              onPress={() =>
                navigation.replace('TransactionDetailsScreen', { txReference: paidRef, preferRemoteDetails: true })
              }
            />
          ) : null}
          <Text style={styles.doneLink} onPress={() => navigation.goBack()} accessibilityRole="button">
            Done
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const closed = link && link.status !== 'active';

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Pay" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {linkQuery.isLoading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.muted}>Opening payment link…</Text>
            </View>
          ) : !link ? (
            <View style={styles.center}>
              <View style={styles.badIcon}>
                <AppIcon name="alertCircle" size={28} color={colors.danger} />
              </View>
              <Text style={styles.centerTitle}>Link not found</Text>
              <Text style={styles.muted}>
                {linkQuery.error
                  ? extractApiErrorMessage(linkQuery.error, 'This payment link could not be opened.')
                  : 'This payment link could not be opened.'}
              </Text>
            </View>
          ) : (
            <>
              <LinearGradient
                colors={['#01443D', '#007A6C', '#14A58E']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.card}
              >
                <UserAvatar user={payee} name={payeeName} size={64} />
                <Text style={styles.cardEyebrow}>You're paying</Text>
                <Text style={styles.cardName} numberOfLines={1}>
                  {payeeName}
                </Text>
                {payeeTag ? <Text style={styles.cardTag}>@{payeeTag}</Text> : null}
                {link.amount ? <Text style={styles.cardAmount}>{money(link.amount)}</Text> : null}
                {link.note ? (
                  <View style={styles.notePill}>
                    <Text style={styles.noteText} numberOfLines={2}>
                      {link.note}
                    </Text>
                  </View>
                ) : null}
              </LinearGradient>

              {!link.amount && !closed ? (
                <>
                  <Text style={styles.label}>How much?</Text>
                  <View style={styles.amountBox}>
                    <Text style={styles.amountCurrency}>{link.currency}</Text>
                    <TextInput
                      style={styles.amountInput}
                      value={amountText}
                      onChangeText={(text) => setAmountText(text.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))}
                      placeholder="0.00"
                      placeholderTextColor={colors.muted}
                      keyboardType="decimal-pad"
                      autoFocus
                      accessibilityLabel="Amount"
                    />
                  </View>
                </>
              ) : null}

              {closed ? (
                <View style={styles.warn}>
                  <AppIcon name="warning" size={16} color={colors.danger} weight="fill" />
                  <Text style={styles.warnText}>
                    This link is {STATUS_LABELS[link.status].toLowerCase()} and can't take payments.
                  </Text>
                </View>
              ) : isSelf ? (
                <View style={styles.warn}>
                  <AppIcon name="info" size={16} color={colors.primary} />
                  <Text style={styles.warnText}>This is your own link. Share it with the person who'll pay you.</Text>
                </View>
              ) : (
                <View style={styles.safeRow}>
                  <AppIcon name="shieldCheck" size={16} color={colors.success} />
                  <Text style={styles.muted}>Paid from your NyZen balance · confirmed with your PIN</Text>
                </View>
              )}
            </>
          )}
        </ScrollView>

        {link && !closed ? (
          <View style={styles.footer}>
            {isSelf ? (
              <ActionButton
                label="Open my link"
                onPress={() => navigation.replace('PaymentLinkDetailsScreen', { id: link.id })}
              />
            ) : (
              <ActionButton
                label={amount > 0 ? `Pay ${money(amount)}` : 'Enter an amount'}
                disabled={amount <= 0}
                onPress={() => {
                  setPinError(null);
                  setPinOpen(true);
                }}
              />
            )}
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <PinSheet
        visible={pinOpen}
        title="Confirm payment"
        summary={`${money(amount)} → ${payeeName}`}
        icon="send"
        busy={pinBusy}
        error={pinError}
        onClose={() => (pinBusy ? undefined : setPinOpen(false))}
        onSubmit={(pin) => void pay(pin)}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.l,
      paddingTop: spacing.xl,
    },
    centerTitle: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    badIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    muted: {
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    card: {
      marginTop: spacing.s,
      alignItems: 'center',
      padding: spacing.l,
      borderRadius: radius.xl,
      overflow: 'hidden',
    },
    cardEyebrow: {
      marginTop: spacing.m,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.75)',
    },
    cardName: {
      marginTop: 2,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    cardTag: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.8)',
    },
    cardAmount: {
      marginTop: spacing.m,
      fontSize: 38,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    notePill: {
      marginTop: spacing.s + 2,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    noteText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
      textAlign: 'center',
    },
    label: {
      marginTop: spacing.l,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    amountBox: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    amountCurrency: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    amountInput: {
      flex: 1,
      paddingVertical: spacing.m,
      fontSize: 28,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    warn: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    warnText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    safeRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
    done: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
    },
    doneIcon: {
      width: 84,
      height: 84,
      borderRadius: 42,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.success,
    },
    doneAmount: {
      marginTop: spacing.l,
      fontSize: 34,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    doneTitle: {
      marginTop: 4,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    doneNote: {
      marginTop: 4,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    doneLink: {
      marginTop: spacing.s,
      paddingVertical: spacing.s + 4,
      textAlign: 'center',
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
