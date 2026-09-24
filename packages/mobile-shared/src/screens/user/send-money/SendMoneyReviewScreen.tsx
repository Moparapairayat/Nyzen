import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';
import { PinSheet } from '../../../components/ui/PinSheet';
import { useVaultPreference } from '../../../services/pinVault';

type Recipient = {
  name: string;
  phone: string;
  identifier?: string;
  username?: string;
  avatar_url?: string;
  is_favorite?: boolean;
  is_verified?: boolean;
};

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
const KNOB = 52;
const TRACK_PAD = 4;
type SlideToConfirmProps = {
  label: string;
  disabled?: boolean;
  onComplete: () => void;
  colors: ThemeColors;
};

export function SlideToConfirm({ label, disabled, onComplete, colors }: SlideToConfirmProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const knobX = useRef(new Animated.Value(0)).current;
  const maxTranslate = Math.max(trackWidth - KNOB - TRACK_PAD * 2, 0);

  // The responder is created once, so it reads live values through refs.
  const maxRef = useRef(0);
  const disabledRef = useRef(Boolean(disabled));
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  maxRef.current = maxTranslate;
  disabledRef.current = Boolean(disabled);
  onCompleteRef.current = onComplete;

  const springTo = (value: number) =>
    Animated.spring(knobX, { toValue: value, useNativeDriver: true, bounciness: 4, speed: 18 }).start();

  const reset = () => {
    completedRef.current = false;
    springTo(0);
  };

  useEffect(() => {
    if (disabled) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: (_, gesture) => !disabledRef.current && Math.abs(gesture.dx) > 4,
      onPanResponderMove: (_, gesture) => {
        if (disabledRef.current || completedRef.current) return;
        knobX.setValue(Math.min(Math.max(0, gesture.dx), maxRef.current));
      },
      onPanResponderRelease: (_, gesture) => {
        const max = maxRef.current;
        if (disabledRef.current || completedRef.current || max <= 0) {
          reset();
          return;
        }
        if (gesture.dx >= max * 0.8) {
          completedRef.current = true;
          Animated.timing(knobX, { toValue: max, duration: 120, useNativeDriver: true }).start(() => {
            onCompleteRef.current();
            setTimeout(reset, 250);
          });
          return;
        }
        reset();
      },
      onPanResponderTerminate: () => reset(),
    }),
  ).current;

  const labelOpacity = knobX.interpolate({
    inputRange: [0, Math.max(maxTranslate * 0.6, 1)],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  // A tinted fill trails the knob across the track.
  const fillOffset = KNOB + TRACK_PAD * 2 - trackWidth;
  const fillX = knobX.interpolate({ inputRange: [0, 1], outputRange: [fillOffset, fillOffset + 1] });

  return (
    <View
      style={[slideStyles.track, { backgroundColor: colors.primarySoft }, disabled && slideStyles.disabled]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      {trackWidth > 0 ? (
        <AnimatedView
          pointerEvents="none"
          style={[
            slideStyles.fill,
            { width: trackWidth, backgroundColor: colors.primary, transform: [{ translateX: fillX }] },
          ]}
        />
      ) : null}
      <AnimatedView pointerEvents="none" style={[slideStyles.labelWrap, { opacity: labelOpacity }]}>
        <Text style={[slideStyles.label, { color: colors.primary }]} numberOfLines={1}>
          {label}
        </Text>
        <AppIcon name="chevronRight" size={14} color={colors.primary} weight="bold" style={{ opacity: 0.35 }} />
        <AppIcon
          name="chevronRight"
          size={14}
          color={colors.primary}
          weight="bold"
          style={{ opacity: 0.6, marginLeft: -8 }}
        />
      </AnimatedView>
      <AnimatedView
        style={[slideStyles.knob, { backgroundColor: colors.primary, transform: [{ translateX: knobX }] }]}
        {...panResponder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => !disabled && onComplete()}
      >
        <AppIcon name="arrowRight" size={22} color={colors.white} weight="bold" />
      </AnimatedView>
    </View>
  );
}

export function SendMoneyReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const recipient: Recipient = route.params?.recipient ?? { name: 'Recipient', phone: '' };
  const recipientIdentifier: string = route.params?.recipientIdentifier ?? recipient.phone;
  const recipientDisplayIdentifier = String(recipient.identifier ?? recipient.phone ?? '').trim();
  const amount: string = route.params?.amount ?? '0';
  const note: string = route.params?.note ?? '';
  const quote = route.params?.quote ?? {};
  const safety = route.params?.safety ?? {};
  const safetyWarnings: string[] = Array.isArray(safety?.warnings)
    ? safety.warnings.filter((item: unknown) => typeof item === 'string')
    : [];
  const requiresSafetyConfirmation = Boolean(safety?.requires_confirmation);

  const activeCurrency = getActiveCurrency();
  const quoteCurrency =
    String(quote.currency ?? activeCurrency)
      .trim()
      .toUpperCase() || activeCurrency;
  const quoteCurrencyCode = quoteCurrency as any;
  const receiverCurrency =
    String(quote.receiver_currency ?? quoteCurrency)
      .trim()
      .toUpperCase() || quoteCurrency;
  const fxLabel = String(quote.fx_rate_label ?? '').trim();
  const showFx = receiverCurrency !== quoteCurrency || (fxLabel !== '' && !/^1 (\w+) = 1 \1$/.test(fxLabel));

  const fee = useMemo(() => {
    const parsed = Number(quote.fee ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [quote.fee]);
  const total = useMemo(() => {
    const parsed = Number(quote.total_debit ?? Number(amount) + fee);
    const safe = Number.isFinite(parsed) ? parsed : Number(amount) + fee;
    return safe.toFixed(2);
  }, [amount, fee, quote.total_debit]);

  const formattedAmount = formatCurrencyAmount(amount, quoteCurrencyCode);
  const recipientFirstName = recipient.name.trim().split(/\s+/)[0] || recipient.name;

  const [pinError, setPinError] = useState<string | null>(null);
  const [safetyConfirmed, setSafetyConfirmed] = useState(!requiresSafetyConfirmation);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showAuthSheet, setShowAuthSheet] = useState(false);
  const vaultPreference = useVaultPreference();

  const sendMoneyIdempotencyKeyRef = useRef(`sm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const startTransferProcessing = (pinValue: string) => {
    setShowAuthSheet(false);
    setIsSubmitting(false);

    launchTransactionProcessing(navigation, {
      title: 'Sending money',
      subtitle: 'Verifying the recipient and securing this transfer.',
      accent: colors.primary,
      icon: 'send',
      summary: {
        amount: formatCurrencyAmount(amount, quoteCurrencyCode),
        name: recipient.name,
        avatarUrl: recipient.avatar_url,
      },
      steps: ['Verifying recipient', 'Authorizing transfer', 'Completing payment'],
      minDurationMs: 1800,
      execute: async () => {
        const idempotencyKey = sendMoneyIdempotencyKeyRef.current;
        const response = await userService.walletTransfer(
          {
            recipient: recipientIdentifier,
            amount: Number(amount),
            pin: pinValue.trim(),
            note: note || undefined,
            currency: quoteCurrency,
            safety_confirmed: safetyConfirmed,
          },
          idempotencyKey,
        );
        const transaction = response?.transaction ?? {};
        const newBalance = response?.new_balance;
        if (typeof newBalance === 'number' && session?.user) {
          await updateSession({
            user: {
              ...session.user,
              balance: newBalance,
            },
          });
        }
        return {
          nextScreen: 'SendMoneySuccessScreen',
          nextParams: {
            amount: transaction.amount ?? amount,
            charge: transaction.fee ?? fee,
            total_amount: transaction.amount ?? amount,
            net_amount: transaction.net_amount ?? amount,
            trx: transaction.reference,
            status: transaction.status ?? 'POSTED',
            created_at: transaction.created_at ?? new Date().toISOString(),
            note: note || undefined,
            recipient: recipient.name,
            recipientIdentifier,
            recipientProfile: recipient,
            currency: quoteCurrency,
            reference: transaction.reference,
            new_balance: newBalance,
            method: 'Wallet Transfer',
            transactionType: 'Send Money',
          },
        };
      },
    });
  };

  const submitTransfer = (pinValue: string) => {
    if (!recipientIdentifier) {
      setSubmitError('Recipient is required.');
      setShowAuthSheet(false);
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setSubmitError('Enter a valid amount.');
      setShowAuthSheet(false);
      return;
    }
    if (requiresSafetyConfirmation && !safetyConfirmed) {
      setSubmitError('Please confirm the recipient details first.');
      setShowAuthSheet(false);
      return;
    }

    setSubmitError(null);
    setPinError(null);
    setIsSubmitting(true);
    startTransferProcessing(pinValue);
  };

  const openAuthSheet = () => {
    if (requiresSafetyConfirmation && !safetyConfirmed) {
      setSubmitError('Please confirm the recipient details first.');
      return;
    }
    setSubmitError(null);
    setPinError(null);
    setShowAuthSheet(true);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle}>Review</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.parties}>
          <View style={styles.party}>
            <UserAvatar user={(session?.user as any) ?? null} size={56} imageSize={56} preferInitials />
            <Text style={styles.partyName} numberOfLines={1}>
              You
            </Text>
            <Text style={styles.partyMeta} numberOfLines={1}>
              {quoteCurrency} balance
            </Text>
          </View>
          <View style={styles.connector}>
            <View style={styles.connectorLine} />
            <View style={styles.connectorBadge}>
              <AppIcon name="arrowRight" size={16} color={colors.white} weight="bold" />
            </View>
            <View style={styles.connectorLine} />
          </View>
          <View style={styles.party}>
            <View>
              <UserAvatar
                user={{ avatar: recipient.avatar_url }}
                name={recipient.name}
                size={56}
                imageSize={56}
                preferInitials
              />
              {recipient.is_verified ? (
                <View style={styles.verifiedBadge}>
                  <AppIcon name="shieldCheck" size={14} color={colors.success} weight="fill" />
                </View>
              ) : null}
            </View>
            <Text style={styles.partyName} numberOfLines={1}>
              {recipient.name}
            </Text>
            <Text style={styles.partyMeta} numberOfLines={1}>
              {recipientDisplayIdentifier || 'NyZen user'}
            </Text>
          </View>
        </View>

        <Text style={styles.sendingLabel}>You're sending</Text>
        <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
          {formattedAmount}
        </Text>
        <View style={styles.instantPill}>
          <AppIcon name="lightning" size={13} color={colors.primary} weight="fill" />
          <Text style={styles.instantText}>Arrives instantly</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{recipientFirstName} gets</Text>
            <Text style={styles.rowValue}>
              {formatCurrencyAmount(quote.receiver_gets ?? amount, receiverCurrency as any)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Transfer fee</Text>
            {fee > 0 ? (
              <Text style={styles.rowValue}>{formatCurrencyAmount(fee.toFixed(2), quoteCurrencyCode)}</Text>
            ) : (
              <View style={styles.freePill}>
                <Text style={styles.freeText}>Free</Text>
              </View>
            )}
          </View>
          {showFx ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Exchange rate</Text>
              <Text style={styles.rowValue}>{fxLabel || `${quoteCurrency} → ${receiverCurrency}`}</Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Pay from</Text>
            <Text style={styles.rowValue}>{quoteCurrency} balance</Text>
          </View>
          <View style={styles.totalDivider} />
          <View style={styles.row}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatCurrencyAmount(total, quoteCurrencyCode)}</Text>
          </View>
        </View>

        {note ? (
          <View style={styles.noteCard}>
            <AppIcon name="chat" size={18} color={colors.muted} />
            <Text style={styles.noteText}>{note}</Text>
          </View>
        ) : null}

        {safetyWarnings.length > 0 || requiresSafetyConfirmation ? (
          <View style={styles.safetyCard}>
            <View style={styles.safetyHead}>
              <AppIcon name="warning" size={18} color={colors.warning} weight="fill" />
              <Text style={styles.safetyTitle}>Check before you send</Text>
            </View>
            {safetyWarnings.length > 0 ? (
              safetyWarnings.map((warning, index) => (
                <Text key={`warning-${index}`} style={styles.safetyText}>
                  • {warning}
                </Text>
              ))
            ) : (
              <Text style={styles.safetyText}>Make sure you know and trust this recipient.</Text>
            )}
            {requiresSafetyConfirmation ? (
              <Pressable
                style={styles.confirmRow}
                onPress={() => {
                  setSafetyConfirmed((previous) => !previous);
                  setSubmitError(null);
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: safetyConfirmed }}
              >
                <View style={[styles.checkbox, safetyConfirmed && styles.checkboxOn]}>
                  {safetyConfirmed ? <AppIcon name="check" size={14} color={colors.white} weight="bold" /> : null}
                </View>
                <Text style={styles.confirmText}>I know this recipient and the amount is correct.</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {submitError ? (
          <View style={styles.errorCard}>
            <View style={styles.safetyHead}>
              <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
              <Text style={[styles.safetyTitle, { color: colors.danger }]}>Transfer not sent</Text>
            </View>
            <Text style={styles.safetyText}>{submitError}</Text>
            <View style={styles.errorActions}>
              <Pressable style={styles.errorChip} onPress={() => navigation.goBack()}>
                <Text style={styles.errorChipText}>Edit amount</Text>
              </Pressable>
              <Pressable style={styles.errorChip} onPress={() => navigation.navigate('SendMoneyScreen')}>
                <Text style={styles.errorChipText}>Change recipient</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <SlideToConfirm
          label={isSubmitting ? 'Sending…' : `Slide to send ${formattedAmount}`}
          disabled={isSubmitting || (requiresSafetyConfirmation && !safetyConfirmed)}
          colors={colors}
          onComplete={openAuthSheet}
        />
        <View style={styles.secureRow}>
          <AppIcon name="lock" size={13} color={colors.muted} weight="fill" />
          <Text style={styles.secureText}>
            Protected by your PIN{vaultPreference === 'on' ? ' or fingerprint' : ''}
          </Text>
        </View>
      </View>

      <PinSheet
        visible={showAuthSheet}
        title="Confirm transfer"
        summary={`${formattedAmount} → ${recipientFirstName}`}
        icon="send"
        busy={isSubmitting}
        error={pinError}
        onClose={() => setShowAuthSheet(false)}
        onSubmit={(value) => submitTransfer(value)}
      />
    </SafeAreaView>
  );
}

const slideStyles = StyleSheet.create({
  track: {
    height: KNOB + TRACK_PAD * 2,
    borderRadius: radius.max,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  disabled: {
    opacity: 0.5,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    opacity: 0.16,
  },
  labelWrap: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: KNOB,
    paddingRight: spacing.m,
    gap: 6,
  },
  label: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  knob: {
    position: 'absolute',
    left: TRACK_PAD,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerSpacer: {
      width: 44,
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    parties: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    party: {
      flex: 1,
      alignItems: 'center',
    },
    partyName: {
      marginTop: spacing.s,
      maxWidth: '100%',
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    partyMeta: {
      marginTop: 2,
      maxWidth: '100%',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    connector: {
      width: 72,
      height: 56,
      flexDirection: 'row',
      alignItems: 'center',
    },
    connectorLine: {
      flex: 1,
      height: 0,
      borderTopWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.border,
    },
    connectorBadge: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    verifiedBadge: {
      position: 'absolute',
      right: -4,
      bottom: -2,
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    sendingLabel: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    amount: {
      marginTop: 4,
      textAlign: 'center',
      fontSize: 42,
      lineHeight: 50,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    instantPill: {
      marginTop: spacing.s,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: spacing.s + 4,
      height: 28,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    instantText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    card: {
      marginTop: spacing.l,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    rowValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    freePill: {
      paddingHorizontal: spacing.s + 2,
      height: 24,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    freeText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    totalDivider: {
      height: 1,
      backgroundColor: colors.borderLight,
    },
    totalLabel: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    totalValue: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    noteCard: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    noteText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      fontStyle: 'italic',
      color: colors.body,
    },
    safetyCard: {
      marginTop: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(251,191,36,0.1)' : '#FEF6E4',
    },
    safetyHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    safetyTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    safetyText: {
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    confirmRow: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
    },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    checkboxOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    confirmText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    errorCard: {
      marginTop: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorActions: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    errorChip: {
      paddingHorizontal: spacing.s + 6,
      height: 34,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    errorChipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    secureRow: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    secureText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    // Fixed rows of three, each key centred in its third.
  });
