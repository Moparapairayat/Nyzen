import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Recipient = {
  name: string;
  phone: string;
  identifier?: string;
  username?: string;
  is_favorite?: boolean;
  is_verified?: boolean;
};

const amountOptions = ['10', '20', '50', '100', '200', '500'];

export function SendMoneyAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);

  const recipient: Recipient = route.params?.recipient ?? { name: 'Recipient', phone: '' };
  const recipientIdentifier = String(
    route.params?.recipientIdentifier ?? recipient.identifier ?? recipient.phone ?? '',
  ).trim();
  const recipientDisplayIdentifier = String(recipient.identifier ?? recipient.phone ?? '').trim();
  const initialAmount = String(route.params?.initialAmount ?? '').trim();
  const initialNote = String(route.params?.initialNote ?? '').trim();

  const { data: walletSummaryData } = useQuery({
    queryKey: ['wallet-summary'],
    queryFn: () => userService.getWalletSummary(),
  });

  const activeCurrency = getActiveCurrency();
  const [amountInput, setAmountInput] = useState(initialAmount || '0');
  const [note, setNote] = useState(initialNote);
  const [preview, setPreview] = useState<Record<string, any> | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);

  const availableBalance = Number(walletSummaryData?.wallet?.available_balance ?? 0);
  const amountValue = useMemo(() => {
    const value = Number(amountInput);
    return Number.isFinite(value) ? value : 0;
  }, [amountInput]);

  const quote = preview?.quote ?? {};
  const safety = preview?.safety ?? {};
  const quoteCurrency = String(quote.currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const fee = Number(quote.fee ?? 0);
  const totalDebit = Number(quote.total_debit ?? amountValue + fee);
  const receiverGets = Number(quote.receiver_gets ?? amountValue);
  const receiverCurrency = String(quote.receiver_currency ?? quoteCurrency).trim().toUpperCase() || quoteCurrency;
  const fxRateLabel =
    String(quote.fx_rate_label ?? '').trim() || `1 ${quoteCurrency} = 1 ${receiverCurrency}`;
  const canSend = quote.can_send !== false;

  useEffect(() => {
    if (!recipientIdentifier) return;
    if (!Number.isFinite(amountValue) || amountValue <= 0) {
      setPreview(null);
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setIsPreviewing(true);
        setPreviewError(null);
        const data = await userService.getWalletTransferPreview({
          recipient: recipientIdentifier,
          amount: amountValue,
          currency: activeCurrency,
        });
        if (cancelled) return;
        setPreview(data ?? {});
      } catch (error) {
        if (cancelled) return;
        setPreview(null);
        setPreviewError(extractApiErrorMessage(error, 'Unable to fetch transfer preview.'));
      } finally {
        if (!cancelled) setIsPreviewing(false);
      }
    }, 420);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [recipientIdentifier, amountValue, activeCurrency]);

  const setAmountFromQuickChip = (value: string) => {
    const clean = String(value).trim();
    if (!clean) return;
    setAmountInput(clean);
  };

  const appendDigit = (digit: string) => {
    setAmountInput((prev) => {
      const current = prev === '0' ? '' : prev;
      const next = `${current}${digit}`;
      return next.length > 12 ? current || '0' : next;
    });
  };

  const appendDot = () => {
    setAmountInput((prev) => {
      if (prev.includes('.')) return prev;
      return `${prev || '0'}.`;
    });
  };

  const backspace = () => {
    setAmountInput((prev) => {
      const next = prev.slice(0, -1);
      return next.length ? next : '0';
    });
  };

  const clearAmount = () => setAmountInput('0');

  const keypadRows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Send Money" subtitle="Step 2 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Recipient</Text>
          <View style={styles.recipientRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{recipient.name.split(' ').map((n) => n[0]).join('')}</Text>
            </View>
            <View style={styles.recipientInfo}>
              <Text style={styles.recipientName}>{recipient.name}</Text>
              <Text style={styles.recipientPhone}>{recipientDisplayIdentifier || 'Identifier unavailable'}</Text>
              <View style={styles.recipientBadges}>
                {recipient.is_verified ? (
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="checkmark-circle" size={12} color={colors.success} />
                    <Text style={styles.verifiedText}>Verified</Text>
                  </View>
                ) : null}
                {recipient.is_favorite ? <Chip label="Favorite" selected={false} /> : null}
              </View>
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Enter Amount</Text>
          <View style={styles.amountDisplayWrap}>
            <Text style={styles.amountCurrency}>{quoteCurrency}</Text>
            <Text style={styles.amountDisplay}>{amountInput}</Text>
          </View>
          <Text style={styles.balanceText}>
            Available balance: {formatCurrencyAmount(availableBalance, activeCurrency)}
          </Text>

          <View style={styles.chipRow}>
            {amountOptions.map((value) => (
              <Chip
                key={value}
                label={formatCurrencyAmount(value, activeCurrency)}
                selected={Number(value) === Number(amountInput)}
                onPress={() => setAmountFromQuickChip(value)}
              />
            ))}
          </View>

          <View style={styles.keypadWrap}>
            {keypadRows.map((row, idx) => (
              <View key={`row-${idx}`} style={styles.keypadRow}>
                {row.map((digit) => (
                  <Pressable key={digit} style={styles.keypadKey} onPress={() => appendDigit(digit)}>
                    <Text style={styles.keypadKeyText}>{digit}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
            <View style={styles.keypadRow}>
              <Pressable style={styles.keypadKey} onPress={appendDot}>
                <Text style={styles.keypadKeyText}>.</Text>
              </Pressable>
              <Pressable style={styles.keypadKey} onPress={() => appendDigit('0')}>
                <Text style={styles.keypadKeyText}>0</Text>
              </Pressable>
              <Pressable style={styles.keypadKey} onPress={backspace}>
                <Ionicons name="backspace-outline" size={20} color={colors.text} />
              </Pressable>
            </View>
          </View>

          <Pressable style={styles.clearRow} onPress={clearAmount}>
            <Ionicons name="close-circle-outline" size={14} color={colors.muted} />
            <Text style={styles.clearText}>Clear amount</Text>
          </Pressable>

          <Input label="Note (optional)" placeholder="Add a note" value={note} onChangeText={setNote} />
        </Card>

        {previewError ? <Text style={styles.errorText}>{previewError}</Text> : null}
        {Array.isArray(safety?.warnings) && safety.warnings.length > 0 ? (
          <Card>
            <Text style={styles.sectionTitle}>Safety Hint</Text>
            {safety.warnings.map((warning: string, idx: number) => (
              <View key={`warning-${idx}`} style={styles.warningRow}>
                <Text style={styles.warningBullet}>•</Text>
                <Text style={styles.warningText}>{warning}</Text>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      <View style={styles.stickyPreview}>
        <View style={styles.previewRow}>
          <Text style={styles.previewLabel}>You send</Text>
          <Text style={styles.previewValue}>{formatCurrencyAmount(amountValue || 0, quoteCurrency as any)}</Text>
        </View>
        <View style={styles.previewRow}>
          <Text style={styles.previewLabel}>Fee</Text>
          <Text style={styles.previewValue}>{formatCurrencyAmount(fee || 0, quoteCurrency as any)}</Text>
        </View>
        <View style={styles.previewRow}>
          <Text style={styles.previewLabel}>Receiver gets</Text>
          <Text style={styles.previewValue}>{formatCurrencyAmount(receiverGets || 0, receiverCurrency as any)}</Text>
        </View>
        <Text style={styles.fxText}>{fxRateLabel}</Text>

        <Button
          label={isPreviewing ? 'Checking...' : 'Continue'}
          disabled={isPreviewing}
          onPress={async () => {
            if (!recipientIdentifier) {
              setPreviewError('Recipient is required.');
              return;
            }
            if (!Number.isFinite(amountValue) || amountValue <= 0) {
              setPreviewError('Enter a valid amount.');
              return;
            }

            try {
              setPreviewError(null);
              let latestPreview = preview;
              if (!latestPreview) {
                latestPreview = await userService.getWalletTransferPreview({
                  recipient: recipientIdentifier,
                  amount: amountValue,
                  currency: activeCurrency,
                });
              }
              const latestQuote = latestPreview?.quote ?? {};
              const latestSafety = latestPreview?.safety ?? {};
              if (latestQuote.can_send === false) {
                const blockedMessage =
                  String(latestSafety?.message ?? '').trim() ||
                  'Transfer is blocked by safety rules. Try a lower amount or retry later.';
                setPreviewError(blockedMessage);
                return;
              }

              navigation.navigate('SendMoneyReviewScreen', {
                recipient,
                recipientIdentifier,
                amount: String(Number(latestQuote.amount ?? amountValue).toFixed(2)),
                note,
                quote: latestQuote,
                safety: latestSafety,
              });
            } catch (error: any) {
              setPreviewError(extractApiErrorMessage(error, 'Unable to validate transfer right now.'));
            }
          }}
        />
      </View>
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
      paddingBottom: 290,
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
    recipientInfo: {
      flex: 1,
    },
    recipientName: {
      fontFamily: fonts.bold,
      color: colors.text,
      fontSize: 14,
    },
    recipientPhone: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    recipientBadges: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    verifiedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: 'rgba(43,182,115,0.35)',
      backgroundColor: 'rgba(43,182,115,0.12)',
      paddingHorizontal: spacing.xs + 2,
      paddingVertical: 2,
    },
    verifiedText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.success,
    },
    amountDisplayWrap: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      padding: spacing.m,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.s,
      backgroundColor: isDark ? colors.surfaceAlt : colors.white,
    },
    amountCurrency: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.body,
    },
    amountDisplay: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 30,
      color: colors.text,
    },
    balanceText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.s,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.s,
    },
    keypadWrap: {
      marginTop: spacing.xs,
      marginBottom: spacing.xs,
      gap: spacing.xs,
    },
    keypadRow: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    keypadKey: {
      flex: 1,
      minHeight: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surface : colors.white,
    },
    keypadKeyText: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
    },
    clearRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.xs,
      marginBottom: spacing.s,
    },
    clearText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.muted,
    },
    stickyPreview: {
      position: 'absolute',
      left: spacing.m,
      right: spacing.m,
      bottom: spacing.m,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.white,
      padding: spacing.m,
      ...shadows.lift,
      gap: spacing.xs,
    },
    previewRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    previewLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    previewValue: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    fxText: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
      marginBottom: spacing.s,
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    warningRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: spacing.xs,
    },
    warningBullet: {
      width: 14,
      fontFamily: fonts.bold,
      color: colors.warning,
      fontSize: 12,
      lineHeight: 18,
    },
    warningText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
  });

