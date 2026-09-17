import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import {
  extractApiErrorReasonCode,
  extractSendMoneyApiErrorMessage,
} from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { canUseBiometrics, promptBiometric } from '../../../services/biometrics';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type Recipient = {
  name: string;
  phone: string;
  identifier?: string;
  username?: string;
};

type SlideToConfirmProps = {
  label: string;
  disabled?: boolean;
  onComplete: () => void;
  colors: any;
  isDark: boolean;
};

const AnimatedView = Animated.View as any;

function SlideToConfirm({ label, disabled, onComplete, colors, isDark }: SlideToConfirmProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const knobX = useRef(new Animated.Value(0)).current;
  const [completed, setCompleted] = useState(false);
  const maxTranslate = Math.max(trackWidth - 52, 0);

  const animateTo = (value: number) => {
    Animated.timing(knobX, {
      toValue: value,
      duration: 180,
      useNativeDriver: true,
    }).start();
  };

  const reset = () => {
    setCompleted(false);
    animateTo(0);
  };

  useEffect(() => {
    if (disabled) reset();
  }, [disabled]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderMove: (_, gesture) => {
        if (disabled || completed) return;
        const next = Math.min(Math.max(0, gesture.dx), maxTranslate);
        knobX.setValue(next);
      },
      onPanResponderRelease: (_, gesture) => {
        if (disabled || completed) {
          reset();
          return;
        }
        const passed = gesture.dx >= maxTranslate * 0.72;
        if (passed) {
          setCompleted(true);
          animateTo(maxTranslate);
          setTimeout(() => {
            onComplete();
            reset();
          }, 160);
          return;
        }
        reset();
      },
      onPanResponderTerminate: () => reset(),
    }),
  ).current;

  return (
    <View style={[stylesSlide.track, { borderColor: colors.border, backgroundColor: isDark ? colors.surface : colors.white }]} onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}>
      <Text style={[stylesSlide.label, { color: colors.body }]}>{label}</Text>
      <AnimatedView
        style={[
          stylesSlide.knob,
          { backgroundColor: disabled ? colors.muted : colors.primary, transform: [{ translateX: knobX }] },
        ]}
        {...panResponder.panHandlers}
      >
        <Ionicons name="arrow-forward" size={18} color={colors.white} />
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
  const safetyWarnings = Array.isArray(safety?.warnings)
    ? safety.warnings.filter((item: unknown) => typeof item === 'string')
    : [];
  const requiresSafetyConfirmation = Boolean(safety?.requires_confirmation);

  const activeCurrency = getActiveCurrency();
  const quoteCurrency = String(quote.currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const quoteCurrencyCode = quoteCurrency as any;

  const fee = useMemo(() => {
    const parsed = Number(quote.fee ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [quote.fee]);
  const total = useMemo(() => {
    const parsed = Number(quote.total_debit ?? Number(amount) + fee);
    const safe = Number.isFinite(parsed) ? parsed : Number(amount) + fee;
    return safe.toFixed(2);
  }, [amount, fee, quote.total_debit]);

  const [pin, setPin] = useState('');
  const [safetyConfirmed, setSafetyConfirmed] = useState(!requiresSafetyConfirmation);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showAuthSheet, setShowAuthSheet] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricChecking, setBiometricChecking] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);

  const sendMoneyIdempotencyKeyRef = useRef(`sm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      setBiometricChecking(true);
      try {
        const available = await canUseBiometrics();
        if (mounted) setBiometricAvailable(available);
      } finally {
        if (mounted) setBiometricChecking(false);
      }
    };
    void check();
    return () => {
      mounted = false;
    };
  }, []);

  const startTransferProcessing = (authMethod: 'pin' | 'biometric') => {
    setShowAuthSheet(false);
    setIsSubmitting(false);

    launchTransactionProcessing(navigation, {
      title: 'Sending Money',
      subtitle: 'NyZen is verifying the recipient and securing this transfer.',
      accent: colors.primary,
      steps: ['Verifying recipient', 'Authorizing transfer', 'Completing payment'],
      minDurationMs: 1800,
      execute: async () => {
        const idempotencyKey = sendMoneyIdempotencyKeyRef.current;
        const response = await userService.walletTransfer(
          {
            recipient: recipientIdentifier,
            amount: Number(amount),
            pin: authMethod === 'pin' ? pin.trim() : '',
            note: note || undefined,
            currency: quoteCurrency,
            safety_confirmed: safetyConfirmed,
            biometric_confirmed: authMethod === 'biometric',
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
            reference: transaction.reference,
            new_balance: newBalance,
            method: 'Wallet Transfer',
            transactionType: 'Send Money',
          },
        };
      },
    });
  };

  const submitTransfer = async (authMethod: 'pin' | 'biometric') => {
    if (!recipientIdentifier) {
      setSubmitError('Recipient is required.');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setSubmitError('Enter a valid amount.');
      return;
    }
    if (requiresSafetyConfirmation && !safetyConfirmed) {
      setSubmitError('Please confirm recipient details first.');
      return;
    }
    if (authMethod === 'pin' && !pin.trim()) {
      setSubmitError('Enter your transaction PIN.');
      return;
    }

    setSubmitError(null);
    setSubmitErrorCode(null);
    setIsSubmitting(true);
    startTransferProcessing(authMethod);
  };

  const handleBiometricSubmit = async () => {
    try {
      setBiometricBusy(true);
      const result = await promptBiometric('Authorize send money');
      if (!result.success) {
        setSubmitError('Biometric authentication was cancelled or failed.');
        return;
      }
      await submitTransfer('biometric');
    } finally {
      setBiometricBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Send Money" subtitle="Step 3 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Recipient</Text>
          <View style={styles.recipientRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{recipient.name.split(' ').map((n) => n[0]).join('')}</Text>
            </View>
            <View>
              <Text style={styles.recipientName}>{recipient.name}</Text>
              <Text style={styles.recipientPhone}>{recipientDisplayIdentifier || 'Identifier unavailable'}</Text>
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Transfer Summary</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Amount</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(amount, quoteCurrencyCode)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(fee.toFixed(2), quoteCurrencyCode)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Total</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(total, quoteCurrencyCode)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Receiver gets</Text>
            <Text style={styles.summaryValue}>
              {formatCurrencyAmount(
                quote.receiver_gets ?? amount,
                String(quote.receiver_currency ?? quoteCurrency) as any,
              )}
            </Text>
          </View>
          <Text style={styles.fxText}>{String(quote.fx_rate_label ?? '').trim() || `1 ${quoteCurrency} = 1 ${quoteCurrency}`}</Text>
          {note ? (
            <View style={styles.noteRow}>
              <Ionicons name="chatbox-ellipses-outline" size={16} color={colors.body} />
              <Text style={styles.noteText}>{note}</Text>
            </View>
          ) : null}
        </Card>

        {(safetyWarnings.length > 0 || requiresSafetyConfirmation) ? (
          <Card>
            <Text style={styles.sectionTitle}>Safety Check</Text>
            {safetyWarnings.length > 0 ? (
              safetyWarnings.map((warning: string, idx: number) => (
                <View key={`warning-${idx}`} style={styles.safetyRow}>
                  <Text style={styles.safetyBullet}>•</Text>
                  <Text style={styles.safetyText}>{warning}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.safetyText}>Please verify recipient details before sending.</Text>
            )}
            {requiresSafetyConfirmation ? (
              <Pressable
                style={styles.confirmRow}
                onPress={() => setSafetyConfirmed((prev) => !prev)}
              >
                <Ionicons
                  name={safetyConfirmed ? 'checkbox' : 'square-outline'}
                  size={18}
                  color={safetyConfirmed ? colors.primary : colors.muted}
                />
                <Text style={styles.confirmText}>
                  I confirmed this recipient and amount are correct.
                </Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        {submitError ? (
          <Card>
            <Text style={styles.errorTitle}>Transfer blocked</Text>
            <Text style={styles.errorText}>{submitError}</Text>
            <View style={styles.errorActionRow}>
              <Button
                label="Retry"
                size="sm"
                fullWidth={false}
                onPress={() => setShowAuthSheet(true)}
              />
              <Button
                label="Edit Amount"
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => navigation.goBack()}
              />
              <Button
                label="Change Recipient"
                variant="ghost"
                size="sm"
                fullWidth={false}
                onPress={() => navigation.navigate('SendMoneyScreen')}
              />
            </View>
            {submitErrorCode ? <Text style={styles.errorCode}>Code: {submitErrorCode}</Text> : null}
          </Card>
        ) : null}

        <SlideToConfirm
          label={isSubmitting ? 'Processing...' : 'Slide to send money'}
          disabled={isSubmitting}
          colors={colors}
          isDark={isDark}
          onComplete={() => setShowAuthSheet(true)}
        />
      </ScrollView>

      <Modal visible={showAuthSheet} transparent animationType="slide" onRequestClose={() => setShowAuthSheet(false)}>
        <View style={styles.sheetBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.sheetWrap}
          >
            <View style={styles.sheetCard}>
              <View style={styles.sheetHandle} />
              <Text style={styles.sheetTitle}>Authorize Transfer</Text>
              <Text style={styles.sheetSubtitle}>Use PIN or biometric to continue.</Text>

              {biometricChecking ? (
                <View style={styles.biometricLoading}>
                  <Ionicons name="finger-print-outline" size={18} color={colors.muted} />
                  <Text style={styles.biometricLoadingText}>Checking biometric availability...</Text>
                </View>
              ) : biometricAvailable ? (
                <Button
                  label={biometricBusy ? 'Verifying...' : 'Use Biometric'}
                  variant="secondary"
                  leftIcon={<Ionicons name="finger-print-outline" size={16} color={colors.primary} />}
                  disabled={biometricBusy || isSubmitting}
                  onPress={() => void handleBiometricSubmit()}
                />
              ) : null}

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>

              <TextInput
                style={styles.pinInput}
                placeholder="Enter PIN"
                placeholderTextColor={colors.muted}
                secureTextEntry
                keyboardType="numeric"
                value={pin}
                onChangeText={setPin}
                editable={!isSubmitting}
              />

              <View style={styles.sheetActionRow}>
                <Button
                  label="Cancel"
                  variant="ghost"
                  fullWidth={false}
                  onPress={() => setShowAuthSheet(false)}
                />
                <Button
                  label={isSubmitting ? 'Sending...' : 'Confirm with PIN'}
                  fullWidth={false}
                  onPress={() => void submitTransfer('pin')}
                  disabled={isSubmitting}
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const stylesSlide = StyleSheet.create({
  track: {
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    overflow: 'hidden',
    marginTop: spacing.s,
    marginBottom: spacing.m,
  },
  label: {
    alignSelf: 'center',
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  knob: {
    position: 'absolute',
    left: 2,
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    recipientRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: isDark ? colors.surfaceAlt : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontFamily: fonts.bold,
      color: colors.text,
      fontSize: 12,
    },
    recipientName: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    recipientPhone: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    fxText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    noteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    noteText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    safetyRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: spacing.xs,
    },
    safetyBullet: {
      width: 14,
      fontFamily: fonts.bold,
      color: colors.warning,
      fontSize: 12,
      lineHeight: 18,
    },
    safetyText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    confirmRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginTop: spacing.s,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: isDark ? colors.border : colors.borderLight,
    },
    confirmText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.text,
    },
    errorTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.danger,
      marginBottom: spacing.xs,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.s,
    },
    errorActionRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginBottom: spacing.xs,
    },
    errorCode: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    sheetBackdrop: {
      flex: 1,
      backgroundColor: colors.backdrop,
      justifyContent: 'flex-end',
    },
    sheetWrap: {
      width: '100%',
    },
    sheetCard: {
      backgroundColor: colors.background,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: spacing.l,
      gap: spacing.s,
      borderTopWidth: 1,
      borderTopColor: isDark ? colors.border : colors.borderLight,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 46,
      height: 5,
      borderRadius: 999,
      backgroundColor: colors.border,
      marginBottom: spacing.s,
    },
    sheetTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
      textAlign: 'center',
    },
    sheetSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.s,
    },
    biometricLoading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      justifyContent: 'center',
      marginBottom: spacing.s,
    },
    biometricLoadingText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.muted,
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.border,
    },
    dividerText: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    pinInput: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.border,
      borderRadius: 12,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      fontFamily: fonts.regular,
      color: colors.text,
      backgroundColor: isDark ? colors.surface : colors.white,
    },
    sheetActionRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      marginTop: spacing.s,
    },
  });

