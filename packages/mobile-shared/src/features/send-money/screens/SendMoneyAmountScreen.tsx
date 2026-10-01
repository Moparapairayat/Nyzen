import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { sendMoneyApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import {
  CurrencyCode,
  formatCurrencyAmount,
  getCurrencySnapshot,
  getCurrencySymbol,
  subscribeCurrency,
} from '../../../lib/money/currencyStore';

type Recipient = {
  name: string;
  phone: string;
  identifier?: string;
  username?: string;
  avatar_url?: string;
  is_favorite?: boolean;
  is_verified?: boolean;
};

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const CURRENCIES: CurrencyCode[] = ['USD', 'USDT', 'GBP', 'BDT'];

const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US Dollar',
  USDT: 'Tether USD',
  GBP: 'British Pound',
  BDT: 'Bangladeshi Taka',
};

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;

// Ruler geometry: one tick per step, a label every fifth tick.
const TICK_GAP = 14;
const RULER_TICKS = 200;

/** Amount a single ruler tick is worth, scaled to the currency's size. */
function rulerStep(currency: string): number {
  return currency === 'BDT' ? 100 : 10;
}

function flagForCurrency(currency: string): string {
  const code = currency.slice(0, 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((char) => 127397 + char.charCodeAt(0)));
}

export function SendMoneyAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { width: screenWidth } = useWindowDimensions();
  const sessionUserId = String(session?.user?.id ?? 'guest');
  const activeCurrency = useSyncExternalStore(subscribeCurrency, getCurrencySnapshot, getCurrencySnapshot);

  const recipient: Recipient = route.params?.recipient ?? { name: 'Recipient', phone: '' };
  const recipientIdentifier = String(
    route.params?.recipientIdentifier ?? recipient.identifier ?? recipient.phone ?? '',
  ).trim();
  const recipientDisplayIdentifier = String(recipient.identifier ?? recipient.phone ?? '').trim();

  const [currency, setCurrency] = useState<CurrencyCode>(
    CURRENCIES.includes(route.params?.currency) ? route.params.currency : activeCurrency,
  );
  const [amountInput, setAmountInput] = useState(String(route.params?.initialAmount ?? '').trim());
  const [note, setNote] = useState(String(route.params?.initialNote ?? '').trim());
  const [noteOpen, setNoteOpen] = useState(Boolean(route.params?.initialNote));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [preview, setPreview] = useState<Record<string, any> | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isContinuing, setIsContinuing] = useState(false);

  const rulerRef = useRef<ScrollView>(null);
  const draggingRuler = useRef(false);

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', sessionUserId, activeCurrency],
    queryFn: () => walletApi.getWalletSummary(),
  });
  const balances = useMemo(() => {
    const rows: any[] = Array.isArray(summaryQuery.data?.wallets) ? summaryQuery.data.wallets : [];
    const map: Record<string, number> = {};
    rows.forEach((row) => {
      map[String(row?.currency ?? '').toUpperCase()] = Number(row?.available_balance ?? row?.balance ?? 0) || 0;
    });
    return map;
  }, [summaryQuery.data?.wallets]);
  const availableBalance = balances[currency] ?? 0;

  const amountValue = Number(amountInput) || 0;
  const overBalance = amountValue > availableBalance;
  const step = rulerStep(currency);

  const quote = preview?.quote ?? {};
  const warnings: string[] = Array.isArray(preview?.safety?.warnings) ? preview.safety.warnings : [];
  const fee = Number(quote.fee ?? 0) || 0;
  const receiverGets = Number(quote.receiver_gets ?? amountValue) || 0;
  const receiverCurrency = String(quote.receiver_currency ?? currency).toUpperCase() as CurrencyCode;

  // Fee and safety check shortly after the amount settles.
  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    if (!recipientIdentifier || amountValue <= 0 || overBalance) {
      setIsPreviewing(false);
      return;
    }
    let cancelled = false;
    setIsPreviewing(true);
    const timer = setTimeout(async () => {
      try {
        const data = await sendMoneyApi.getWalletTransferPreview({
          recipient: recipientIdentifier,
          amount: amountValue,
          currency,
        });
        if (!cancelled) setPreview(data ?? {});
      } catch (error) {
        if (!cancelled) setPreviewError(extractApiErrorMessage(error, 'Unable to check this transfer.'));
      } finally {
        if (!cancelled) setIsPreviewing(false);
      }
    }, 420);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [recipientIdentifier, amountValue, currency, overBalance]);

  // Keep the ruler under the amount when it is typed on the keypad.
  useEffect(() => {
    if (draggingRuler.current) return;
    const x = Math.min(amountValue / step, RULER_TICKS) * TICK_GAP;
    rulerRef.current?.scrollTo({ x, animated: true });
  }, [amountValue, step]);

  const onRulerScroll = (offsetX: number) => {
    if (!draggingRuler.current) return;
    const ticks = Math.max(0, Math.min(RULER_TICKS, Math.round(offsetX / TICK_GAP)));
    const next = ticks * step;
    setAmountInput(next > 0 ? String(next) : '');
  };

  const pressKey = (key: (typeof KEYS)[number]) => {
    setAmountInput((value) => {
      if (key === 'back') return value.slice(0, -1);
      if (key === '.') return value.includes('.') ? value : `${value || '0'}.`;
      const [whole, fraction] = value.split('.');
      if (fraction !== undefined && fraction.length >= 2) return value;
      if (fraction === undefined && whole.length >= 9) return value;
      if (value === '0') return key;
      return value + key;
    });
  };

  const canContinue = amountValue > 0 && !overBalance && !isPreviewing && !previewError && quote.can_send !== false;

  const onContinue = async () => {
    if (!recipientIdentifier) {
      setPreviewError('Choose who to send to first.');
      return;
    }
    setIsContinuing(true);
    try {
      const latest =
        preview ??
        (await sendMoneyApi.getWalletTransferPreview({ recipient: recipientIdentifier, amount: amountValue, currency }));
      const latestQuote = latest?.quote ?? {};
      if (latestQuote.can_send === false) {
        setPreviewError(
          String(latest?.safety?.message ?? '').trim() || 'This transfer is blocked by safety rules. Try a lower amount.',
        );
        return;
      }
      navigation.navigate('SendMoneyReviewScreen', {
        recipient,
        recipientIdentifier,
        amount: Number(latestQuote.amount ?? amountValue).toFixed(2),
        note,
        quote: { currency, ...latestQuote },
        safety: latest?.safety ?? {},
      });
    } catch (error) {
      setPreviewError(extractApiErrorMessage(error, 'Unable to check this transfer right now.'));
    } finally {
      setIsContinuing(false);
    }
  };

  const symbol = getCurrencySymbol(currency);
  const rulerPad = screenWidth / 2 - spacing.m;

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
        <Text style={styles.headerTitle}>Send Money</Text>
        <Pressable
          style={styles.headerButton}
          onPress={() => navigation.navigate('SendMoneyHistoryScreen')}
          accessibilityRole="button"
          accessibilityLabel="Send history"
          hitSlop={6}
        >
          <AppIcon name="history" size={20} color={colors.text} weight="regular" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.recipientCard}>
          <UserAvatar
            user={{ avatar: recipient.avatar_url }}
            name={recipient.name}
            size={48}
            imageSize={48}
            preferInitials
          />
          <View style={styles.recipientText}>
            <View style={styles.recipientNameRow}>
              <Text style={styles.recipientName} numberOfLines={1}>
                {recipient.name}
              </Text>
              {recipient.is_verified ? <AppIcon name="shieldCheck" size={16} color={colors.success} weight="fill" /> : null}
            </View>
            <Text style={styles.recipientId} numberOfLines={1}>
              {recipientDisplayIdentifier || 'No identifier'}
            </Text>
          </View>
          <Pressable
            style={styles.editButton}
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('SendMoneyScreen'))}
            accessibilityRole="button"
            accessibilityLabel="Change recipient"
          >
            <AppIcon name="edit" size={14} color={colors.text} weight="regular" />
            <Text style={styles.editText}>Edit</Text>
          </Pressable>
        </View>

        <Text style={styles.enterLabel}>Enter amount</Text>
        <Text
          style={[styles.amountText, !amountInput && styles.amountPlaceholder, overBalance && styles.amountError]}
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityLabel={`Amount ${amountInput || '0'} ${currency}`}
        >
          {symbol}
          {amountInput || '0'}
        </Text>
        <View style={styles.quoteLine}>
          {overBalance ? (
            <Text style={styles.errorText}>More than your {currency} balance</Text>
          ) : previewError ? (
            <Text style={styles.errorText}>{previewError}</Text>
          ) : isPreviewing ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : amountValue > 0 ? (
            <Text style={styles.quoteText}>
              Fee {formatCurrencyAmount(fee, currency)} · {recipient.name.split(' ')[0]} gets{' '}
              {formatCurrencyAmount(receiverGets, receiverCurrency)}
            </Text>
          ) : (
            <Text style={styles.quoteText}>Type an amount or slide the ruler</Text>
          )}
        </View>

        <View style={styles.rulerWrap}>
          <ScrollView
            ref={rulerRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: rulerPad }}
            scrollEventThrottle={16}
            onScrollBeginDrag={() => {
              draggingRuler.current = true;
            }}
            onScroll={(event) => onRulerScroll(event.nativeEvent.contentOffset.x)}
            onMomentumScrollEnd={() => {
              draggingRuler.current = false;
            }}
            onScrollEndDrag={(event) => {
              onRulerScroll(event.nativeEvent.contentOffset.x);
              // A drag without a fling ends here; one with a fling ends on momentum.
              if (!event.nativeEvent.velocity || Math.abs(event.nativeEvent.velocity.x) < 0.05) {
                draggingRuler.current = false;
              }
            }}
            accessibilityLabel="Amount ruler"
          >
            {Array.from({ length: RULER_TICKS + 1 }, (_, index) => {
              const major = index % 5 === 0;
              return (
                <View key={index} style={styles.tickSlot}>
                  <View style={[styles.tick, major && styles.tickMajor]} />
                  {major ? (
                    <Text style={styles.tickLabel} numberOfLines={1}>
                      {index * step}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
          <View pointerEvents="none" style={styles.rulerMarker} />
        </View>

        <Pressable
          style={({ pressed }) => [styles.sourceCard, pressed && styles.pressed]}
          onPress={() => setPickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Send from your ${currency} balance. Change`}
        >
          <View style={styles.sourceFlag}>
            <Text style={styles.sourceFlagText}>{flagForCurrency(currency)}</Text>
          </View>
          <View style={styles.sourceText}>
            <Text style={styles.sourceAmount}>{formatCurrencyAmount(availableBalance, currency)}</Text>
            <Text style={styles.sourceLabel}>{currency} balance</Text>
          </View>
          <View style={styles.sourceChevron}>
            <AppIcon name="chevronDown" size={16} color={colors.text} weight="bold" />
          </View>
        </Pressable>

        {noteOpen ? (
          <View style={styles.noteBox}>
            <AppIcon name="edit" size={16} color={colors.muted} weight="regular" />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="What's it for?"
              placeholderTextColor={colors.muted}
              style={styles.noteInput}
              maxLength={120}
              autoFocus={!note}
            />
          </View>
        ) : (
          <Pressable style={styles.noteLink} onPress={() => setNoteOpen(true)} accessibilityRole="button" hitSlop={8}>
            <AppIcon name="addMoney" size={14} color={colors.primary} weight="bold" />
            <Text style={styles.noteLinkText}>Add a note</Text>
          </Pressable>
        )}

        {warnings.length ? (
          <View style={styles.warningBox}>
            <AppIcon name="warning" size={16} color={colors.warning} weight="fill" />
            <Text style={styles.warningText}>{warnings[0]}</Text>
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [styles.sendButton, !canContinue && styles.sendButtonDisabled, pressed && canContinue && styles.pressed]}
          onPress={onContinue}
          disabled={!canContinue || isContinuing}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canContinue }}
        >
          {isContinuing ? <ActivityIndicator color={colors.white} /> : <Text style={styles.sendButtonText}>Send Money</Text>}
        </Pressable>

        <View style={styles.keypad}>
          {KEYS.map((key) => (
            <Pressable
              key={key}
              style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
              onPress={() => pressKey(key)}
              accessibilityRole="button"
              accessibilityLabel={key === 'back' ? 'Delete' : key}
            >
              {key === 'back' ? (
                <AppIcon name="backspace" size={24} color={colors.text} weight="regular" />
              ) : (
                <Text style={styles.keyText}>{key === '.' ? '·' : key}</Text>
              )}
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <Modal visible={pickerOpen} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setPickerOpen(false)} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Send from</Text>
            {CURRENCIES.map((code) => {
              const selected = code === currency;
              const balance = balances[code] ?? 0;
              return (
                <Pressable
                  key={code}
                  style={[styles.sheetRow, selected && styles.sheetRowSelected]}
                  onPress={() => {
                    setCurrency(code);
                    setPickerOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text style={styles.sheetFlag}>{flagForCurrency(code)}</Text>
                  <View style={styles.sheetText}>
                    <Text style={styles.sheetName}>{CURRENCY_NAMES[code]}</Text>
                    <Text style={styles.sheetBalance}>{formatCurrencyAmount(balance, code)}</Text>
                  </View>
                  {selected ? <AppIcon name="checkCircle" size={22} color={colors.primary} weight="fill" /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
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
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    recipientCard: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    recipientText: {
      flex: 1,
    },
    recipientNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    recipientName: {
      flexShrink: 1,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    recipientId: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    editButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s + 2,
      height: 32,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    editText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    enterLabel: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    amountText: {
      marginTop: 2,
      textAlign: 'center',
      fontSize: 48,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    amountPlaceholder: {
      color: colors.muted,
    },
    amountError: {
      color: colors.danger,
    },
    quoteLine: {
      minHeight: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quoteText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.body,
      textAlign: 'center',
    },
    errorText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
      textAlign: 'center',
    },
    rulerWrap: {
      marginTop: spacing.s,
      marginHorizontal: -spacing.m,
      height: 64,
      justifyContent: 'center',
    },
    tickSlot: {
      width: TICK_GAP,
      height: 64,
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingBottom: 22,
    },
    tick: {
      width: 1.5,
      height: 16,
      borderRadius: 1,
      backgroundColor: colors.border,
    },
    tickMajor: {
      height: 28,
      backgroundColor: colors.muted,
    },
    tickLabel: {
      position: 'absolute',
      top: 0,
      width: 60,
      textAlign: 'center',
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rulerMarker: {
      position: 'absolute',
      left: '50%',
      marginLeft: -1.5,
      bottom: 16,
      width: 3,
      height: 38,
      borderRadius: 2,
      backgroundColor: colors.primary,
    },
    sourceCard: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    sourceFlag: {
      width: 48,
      height: 34,
      borderRadius: radius.s,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : '#0E1B1F',
    },
    sourceFlagText: {
      fontSize: 20,
    },
    sourceText: {
      flex: 1,
    },
    sourceAmount: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sourceLabel: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sourceChevron: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    noteLink: {
      marginTop: spacing.s + 4,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    noteLinkText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    noteBox: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      height: 46,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    noteInput: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
      paddingVertical: 0,
    },
    warningBox: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FEF3C7',
    },
    warningText: {
      flex: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    sendButton: {
      marginTop: spacing.m,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    sendButtonDisabled: {
      opacity: 0.45,
    },
    sendButtonText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    // Three keys a row on any width: fixed thirds with the slack spread between them.
    keypad: {
      marginTop: spacing.m,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: spacing.s,
    },
    key: {
      width: '31.5%',
      height: 54,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    keyPressed: {
      backgroundColor: colors.primarySoft,
    },
    keyText: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
      paddingBottom: spacing.xl,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    sheetTitle: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
      marginBottom: spacing.s + 4,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m - 4,
      borderRadius: radius.l,
      marginBottom: spacing.xs,
    },
    sheetRowSelected: {
      backgroundColor: colors.primarySoft,
    },
    sheetFlag: {
      fontSize: 26,
    },
    sheetText: {
      flex: 1,
    },
    sheetName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBalance: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
