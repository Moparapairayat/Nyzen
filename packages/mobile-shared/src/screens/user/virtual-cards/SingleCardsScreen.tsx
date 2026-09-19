import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { PinSheet, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { formatCurrencyAmount, getCurrencySymbol } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { VirtualCardView } from './components/VirtualCardView';
import { mapThemeFromApi, networkFromApi, themeForCard } from './components/cardTheme';

type CardRecord = {
  id: string;
  cardId: string;
  name: string;
  holderName: string;
  brand: string;
  status: string;
  last4: string;
  cardNumber?: string;
  validFrom: string;
  validThru: string;
  cvv: string;
  currency: string;
  balance: number;
  issuedAt?: string;
  providerCardId?: string;
  controls: {
    freeze_card: boolean;
    online_enabled: boolean;
  };
  theme: string;
};

type CardTransaction = {
  id: string;
  merchant: string;
  time: string;
  amount: number;
  direction: 'credit' | 'debit';
  type: string;
};

type RevealedCardDetails = {
  card_number: string;
  cvv: string;
  valid_thru: string;
};

type MoveMode = 'fund' | 'withdraw';
type PinTask = { kind: 'reveal' } | { kind: 'upgrade' } | { kind: MoveMode; amount: number; note: string };
type Banner = { tone: 'success' | 'error'; text: string };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const REVEAL_SECONDS = 60;
const AMOUNT_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
] as const;
type AmountKey = (typeof AMOUNT_ROWS)[number][number];

function toCardRecord(raw: any): CardRecord {
  const controls =
    raw?.controls && typeof raw.controls === 'object' && !Array.isArray(raw.controls) ? raw.controls : {};

  return {
    id: String(raw?.id ?? raw?.card_id ?? ''),
    cardId: String(raw?.card_id ?? raw?.id ?? ''),
    name: String(raw?.name ?? raw?.card_name ?? 'NyZen Card'),
    holderName: String(raw?.holder_name ?? 'NYZEN USER'),
    brand: String(raw?.brand ?? 'Visa'),
    status: String(raw?.status ?? 'active').toLowerCase(),
    last4: String(raw?.last4 ?? raw?.last_4 ?? '0000'),
    cardNumber: String(raw?.card_pan ?? '').trim() || undefined,
    validFrom: String(raw?.valid_from ?? '--/--'),
    validThru: String(raw?.valid_thru ?? '--/--'),
    cvv: String(raw?.cvv ?? '***'),
    currency: String(raw?.currency ?? 'USD'),
    balance: Number(raw?.balance ?? 0),
    issuedAt: String(raw?.created_at ?? raw?.issued_at ?? '').trim() || undefined,
    providerCardId: String(raw?.provider_card_id ?? '').trim() || undefined,
    controls: {
      freeze_card: Boolean(controls?.freeze_card),
      online_enabled: controls?.online_enabled !== false,
    },
    theme: themeForCard(raw),
  };
}

function toTransactionRecord(raw: any): CardTransaction {
  const direction = String(raw?.direction ?? '').toLowerCase() === 'credit' ? 'credit' : 'debit';
  const amount = Math.abs(Number(raw?.amount ?? 0));
  return {
    id: String(raw?.transaction_id ?? raw?.id ?? raw?.provider_ref ?? `${Date.now()}`),
    merchant: String(raw?.merchant ?? raw?.note ?? 'Card activity'),
    time: formatDateTime(raw?.created_at ?? raw?.created_at_diff ?? raw?.occurred_at),
    amount,
    direction,
    type: String(raw?.type ?? 'transaction'),
  };
}

function formatDateTime(value?: string | null): string {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${hours}:${minutes}`;
}

function formatDate(value?: string | null): string {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** "4111203277881234" -> "4111 2032 7788 1234" */
function groupPan(cardNumber: string): string {
  const digits = cardNumber.replace(/\D/g, '');
  if (!digits) return cardNumber;
  return digits.match(/.{1,4}/g)?.join(' ') ?? digits;
}

type AmountSheetProps = {
  mode: MoveMode | null;
  currency: string;
  cardBalance: number;
  walletBalance: number | null;
  onClose: () => void;
  onContinue: (amount: number, note: string) => void;
};

/** Amount entry for moving money onto or off the card. */
function AmountSheet({ mode, currency, cardBalance, walletBalance, onClose, onContinue }: AmountSheetProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createSheetStyles(colors), [colors]);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode) {
      setAmount('');
      setNote('');
      setError(null);
    }
  }, [mode]);

  const funding = mode === 'fund';
  const available = funding ? walletBalance : cardBalance;
  const symbol = getCurrencySymbol(currency as any);
  const presets = funding ? [10, 25, 50, 100] : [];

  const pressKey = (key: AmountKey) => {
    setError(null);
    setAmount((previous) => {
      if (key === 'back') return previous.slice(0, -1);
      if (key === '.') {
        if (previous.includes('.')) return previous;
        return previous ? `${previous}.` : '0.';
      }
      const [whole, fraction] = previous.split('.');
      if (fraction !== undefined && fraction.length >= 2) return previous;
      if (fraction === undefined && whole.length >= 7) return previous;
      if (previous === '0') return key;
      return previous + key;
    });
  };

  const submit = () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount.');
      return;
    }
    if (available !== null && value > available) {
      setError(
        funding
          ? `Your USD balance has ${formatCurrencyAmount(available, currency as any)}.`
          : `The card has ${formatCurrencyAmount(available, currency as any)}.`,
      );
      return;
    }
    onContinue(Number(value.toFixed(2)), note.trim());
  };

  return (
    <Modal visible={mode !== null} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.headRow}>
            <Text style={styles.title}>{funding ? 'Add funds' : 'Withdraw to wallet'}</Text>
            <Pressable
              style={styles.close}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
            >
              <AppIcon name="close" size={18} color={colors.text} weight="bold" />
            </Pressable>
          </View>
          <Text style={styles.caption}>
            {funding ? 'From your USD balance' : 'To your USD balance'}
            {available !== null ? ` · ${formatCurrencyAmount(available, currency as any)} available` : ''}
          </Text>

          <Text
            style={[styles.amount, !amount && styles.amountEmpty, error ? { color: colors.danger } : null]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {symbol}
            {amount || '0'}
          </Text>
          <Text style={[styles.error, !error && styles.errorHidden]}>{error ?? ' '}</Text>

          <View style={styles.presets}>
            {presets.map((value) => (
              <Pressable
                key={value}
                style={styles.preset}
                onPress={() => {
                  setError(null);
                  setAmount(String(value));
                }}
              >
                <Text style={styles.presetText}>
                  {symbol}
                  {value}
                </Text>
              </Pressable>
            ))}
            {!funding && cardBalance > 0 ? (
              <Pressable
                style={styles.preset}
                onPress={() => {
                  setError(null);
                  setAmount(cardBalance.toFixed(2));
                }}
              >
                <Text style={styles.presetText}>Withdraw all</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.noteBox}>
            <AppIcon name="edit" size={16} color={colors.muted} weight="regular" />
            <TextInput
              style={styles.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder="Add a note (optional)"
              placeholderTextColor={colors.muted}
              maxLength={80}
            />
          </View>

          <View style={styles.keypad}>
            {AMOUNT_ROWS.map((row) => (
              <View key={row.join('')} style={styles.keyRow}>
                {row.map((key) => (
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
            ))}
          </View>

          <Pressable
            style={[styles.continue, !amount && styles.continueDisabled]}
            disabled={!amount}
            onPress={submit}
            accessibilityRole="button"
          >
            <Text style={styles.continueText}>Continue</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function SingleCardsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { width: viewportWidth } = useWindowDimensions();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [card, setCard] = useState<CardRecord | null>(null);
  const [transactions, setTransactions] = useState<CardTransaction[]>([]);
  const [revealed, setRevealed] = useState<RevealedCardDetails | null>(null);
  const [showSensitive, setShowSensitive] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [freezeBusy, setFreezeBusy] = useState(false);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [amountMode, setAmountMode] = useState<MoveMode | null>(null);
  const [pinTask, setPinTask] = useState<PinTask | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  // The Cards tab can open this screen on a specific action, once.
  const pendingAction = useRef<string | undefined>(route.params?.action);

  const cardId = String(
    route.params?.cardId ?? route.params?.id ?? route.params?.card?.cardId ?? route.params?.card?.card_id ?? '',
  ).trim();

  const refreshCardLists = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['cards-tab'] });
    void queryClient.invalidateQueries({ queryKey: ['cards-tab-activity'] });
    void queryClient.invalidateQueries({ queryKey: ['home-virtual-cards'] });
  }, [queryClient]);

  const loadWalletBalance = useCallback(async () => {
    try {
      const summary = await userService.getWalletSummary();
      const rows: any[] = Array.isArray(summary?.wallets) ? summary.wallets : [];
      const usd = rows.find((row) => String(row?.currency ?? '').toUpperCase() === 'USD');
      const balance = Number(usd?.available_balance ?? usd?.balance ?? NaN);
      setWalletBalance(Number.isFinite(balance) ? balance : null);
    } catch {
      setWalletBalance(null);
    }
  }, []);

  const loadCardData = useCallback(async () => {
    if (!cardId) {
      setErrorMessage('Invalid card reference.');
      setLoading(false);
      return;
    }

    setErrorMessage(null);
    try {
      const [cardData, txData] = await Promise.all([
        userService.getVirtualCardDetails(cardId, {
          sync: true,
          sync_transactions: true,
        }),
        userService.getVirtualCardTransactions({
          card_id: cardId,
          page: 1,
          limit: 30,
        }),
      ]);

      setCard(toCardRecord(cardData?.card ?? {}));
      setTransactions(
        Array.isArray(txData?.transactions)
          ? txData.transactions.map((item: any) => toTransactionRecord(item)).slice(0, 6)
          : [],
      );
      setRevealed(null);
      setShowSensitive(false);
    } catch (error) {
      setErrorMessage(extractCardApiErrorMessage(error, 'details'));
    } finally {
      setLoading(false);
    }
  }, [cardId]);

  useFocusEffect(
    useCallback(() => {
      void loadCardData();
      void loadWalletBalance();
    }, [loadCardData, loadWalletBalance]),
  );

  const isFrozen = Boolean(card?.controls.freeze_card || card?.status.includes('frozen'));
  const isCanceled = Boolean(card?.status.includes('cancel') || card?.status.includes('terminat'));

  // Open the action the caller asked for once the card is here.
  useEffect(() => {
    if (!card || !pendingAction.current || isCanceled) return;
    const action = pendingAction.current;
    pendingAction.current = undefined;
    if (action === 'fund' || action === 'withdraw') setAmountMode(action);
    if (action === 'reveal') setPinTask({ kind: 'reveal' });
    if (action === 'upgrade') setPinTask({ kind: 'upgrade' });
  }, [card, isCanceled]);

  useEffect(() => {
    if (!banner) return undefined;
    const timer = setTimeout(() => setBanner(null), 3500);
    return () => clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    if (!copiedField) return undefined;
    const timer = setTimeout(() => setCopiedField(null), 1500);
    return () => clearTimeout(timer);
  }, [copiedField]);

  // Card details hide themselves again after a minute.
  useEffect(() => {
    if (!showSensitive) return undefined;
    const timer = setTimeout(() => setShowSensitive(false), REVEAL_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [showSensitive]);

  const applyCardResponse = useCallback((raw: any) => {
    if (raw && typeof raw === 'object') setCard(toCardRecord(raw));
  }, []);

  const prependTransaction = useCallback((raw: any) => {
    if (!raw || typeof raw !== 'object') return;
    const nextTx = toTransactionRecord(raw);
    setTransactions((previous) => [nextTx, ...previous.filter((item) => item.id !== nextTx.id)].slice(0, 6));
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadCardData(), loadWalletBalance()]);
    setRefreshing(false);
  };

  const toggleFreeze = () => {
    if (!card || freezeBusy) return;
    const willFreeze = !isFrozen;
    Alert.alert(
      willFreeze ? 'Freeze this card?' : 'Unfreeze this card?',
      willFreeze
        ? `Payments with the card ending ${card.last4} will be declined until you unfreeze it.`
        : `The card ending ${card.last4} will work again straight away.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: willFreeze ? 'Freeze' : 'Unfreeze',
          style: willFreeze ? 'destructive' : 'default',
          onPress: async () => {
            setFreezeBusy(true);
            try {
              const response = await userService.updateVirtualCardControls(card.cardId, { freeze: willFreeze });
              if (response?.card) {
                applyCardResponse(response.card);
              } else {
                setCard((previous) =>
                  previous
                    ? {
                        ...previous,
                        controls: {
                          ...previous.controls,
                          freeze_card: willFreeze,
                        },
                      }
                    : previous,
                );
              }
              setBanner({
                tone: 'success',
                text: willFreeze ? 'Card frozen.' : 'Card unfrozen.',
              });
              refreshCardLists();
            } catch (error) {
              setBanner({
                tone: 'error',
                text: extractCardApiErrorMessage(error, 'controls'),
              });
            } finally {
              setFreezeBusy(false);
            }
          },
        },
      ],
    );
  };

  const toggleOnline = async (value: boolean) => {
    if (!card || onlineBusy) return;
    const previousControls = { ...card.controls };
    setCard((previous) =>
      previous
        ? {
            ...previous,
            controls: { ...previous.controls, online_enabled: value },
          }
        : previous,
    );
    setOnlineBusy(true);
    try {
      const response = await userService.updateVirtualCardControls(card.cardId, { online_enabled: value });
      if (response?.card) {
        const updated = toCardRecord(response.card);
        setCard((previous) => (previous ? { ...previous, ...updated } : updated));
      }
    } catch (error) {
      setCard((previous) => (previous ? { ...previous, controls: previousControls } : previous));
      setBanner({
        tone: 'error',
        text: extractCardApiErrorMessage(error, 'controls'),
      });
    } finally {
      setOnlineBusy(false);
    }
  };

  const toggleDetails = () => {
    if (!card) return;
    if (revealed) {
      setShowSensitive((current) => !current);
      return;
    }
    setPinTask({ kind: 'reveal' });
  };

  const submitPin = async (pin: string) => {
    if (!card || !pinTask || pinBusy) return;
    setPinBusy(true);
    setPinError(null);
    try {
      if (pinTask.kind === 'reveal') {
        const response = await userService.getVirtualCardConfidential(card.cardId, { pin });
        const secured = response?.card ?? {};
        setRevealed({
          card_number: String(secured?.card_number ?? ''),
          cvv: String(secured?.cvv ?? ''),
          valid_thru: String(secured?.valid_thru ?? ''),
        });
        setShowSensitive(true);
        setPinTask(null);
        return;
      }

      if (pinTask.kind === 'upgrade') {
        const response = await userService.upgradeVirtualCardLimit(card.cardId, { pin });
        applyCardResponse(response?.card);
        setPinTask(null);
        setBanner({
          tone: 'success',
          text: String(response?.message ?? 'Limit upgrade requested.'),
        });
        return;
      }

      const payload = {
        amount: pinTask.amount,
        pin,
        note: pinTask.note || undefined,
      };
      const response =
        pinTask.kind === 'fund'
          ? await userService.addVirtualCardFund(card.cardId, payload)
          : await userService.withdrawVirtualCardFund(card.cardId, payload);
      applyCardResponse(response?.card);
      prependTransaction(response?.transaction);
      const moved = formatCurrencyAmount(pinTask.amount, card.currency as any);
      setBanner({
        tone: 'success',
        text: pinTask.kind === 'fund' ? `${moved} added to your card.` : `${moved} moved to your USD balance.`,
      });
      setPinTask(null);
      refreshCardLists();
      void loadWalletBalance();
    } catch (error) {
      const context = pinTask.kind === 'reveal' ? 'confidential' : pinTask.kind;
      setPinError(extractCardApiErrorMessage(error, context as any));
    } finally {
      setPinBusy(false);
    }
  };

  const copyValue = async (field: string, value: string) => {
    try {
      await Clipboard.setStringAsync(value.replace(/\s+/g, field === 'number' ? '' : ' '));
      setCopiedField(field);
    } catch {
      setCopiedField(null);
    }
  };

  const network = networkFromApi(card?.brand);
  const cardWidth = Math.min(viewportWidth - spacing.m * 2, 380);
  const cardHeight = Math.round(cardWidth * 0.63);
  const showingDetails = Boolean(revealed && showSensitive);
  const pinCopy =
    pinTask?.kind === 'reveal'
      ? {
          title: 'Show card details',
          subtitle: 'Enter your PIN to see the card number, expiry and CVV.',
          icon: 'eye' as AppIconName,
        }
      : pinTask?.kind === 'upgrade'
        ? {
            title: 'Raise your card limit',
            subtitle:
              'We send your verified details to the card provider. A missing date of birth or address will stop the request.',
            icon: 'rocket' as AppIconName,
          }
        : pinTask?.kind === 'fund'
          ? {
              title: `Add ${formatCurrencyAmount(pinTask.amount, (card?.currency ?? 'USD') as any)}`,
              subtitle: 'From your USD balance to this card.',
              icon: 'addMoney' as AppIconName,
            }
          : pinTask?.kind === 'withdraw'
            ? {
                title: `Withdraw ${formatCurrencyAmount(pinTask.amount, (card?.currency ?? 'USD') as any)}`,
                subtitle: 'From this card to your USD balance.',
                icon: 'incoming' as AppIconName,
              }
            : { title: '', subtitle: '', icon: 'lock' as AppIconName };

  const quickActions: Array<{
    key: string;
    label: string;
    icon: AppIconName;
    onPress: () => void;
    busy?: boolean;
    active?: boolean;
  }> = [
    {
      key: 'fund',
      label: 'Add funds',
      icon: 'addMoney',
      onPress: () => setAmountMode('fund'),
    },
    {
      key: 'withdraw',
      label: 'Withdraw',
      icon: 'incoming',
      onPress: () => setAmountMode('withdraw'),
    },
    {
      key: 'freeze',
      label: isFrozen ? 'Unfreeze' : 'Freeze',
      icon: isFrozen ? 'lockOpen' : 'snow',
      onPress: toggleFreeze,
      busy: freezeBusy,
      active: isFrozen,
    },
    {
      key: 'details',
      label: showingDetails ? 'Hide' : 'Details',
      icon: showingDetails ? 'eyeOff' : 'eye',
      onPress: toggleDetails,
      active: showingDetails,
    },
  ];

  const statusTone = isCanceled
    ? {
        label: 'Canceled',
        color: colors.danger,
        soft: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC',
      }
    : isFrozen
      ? {
          label: 'Frozen',
          color: colors.info,
          soft: isDark ? 'rgba(96,165,250,0.14)' : '#E3ECFF',
        }
      : {
          label: 'Active',
          color: colors.success,
          soft: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
        };

  const infoRows: Array<{ label: string; value: string; copy?: string }> = card
    ? [
        { label: 'Card name', value: card.name },
        { label: 'Name on card', value: card.holderName },
        {
          label: 'Network',
          value: network === 'mastercard' ? 'Mastercard' : 'Visa',
        },
        { label: 'Expires', value: revealed?.valid_thru || card.validThru },
        { label: 'Issued', value: formatDate(card.issuedAt) },
        ...(card.providerCardId
          ? [
              {
                label: 'Card reference',
                value: card.providerCardId,
                copy: card.providerCardId,
              },
            ]
          : []),
      ]
    : [];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          onPress={() =>
            navigation.canGoBack()
              ? navigation.goBack()
              : navigation.navigate('DashboardScreen', {
                  tab: 'Cards',
                  at: Date.now(),
                })
          }
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {card?.name ?? 'Card'}
        </Text>
        <Pressable
          style={styles.headerButton}
          onPress={() => void onRefresh()}
          disabled={refreshing}
          accessibilityRole="button"
          accessibilityLabel="Refresh"
          hitSlop={6}
        >
          {refreshing ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <AppIcon name="refresh" size={20} color={colors.text} weight="regular" />
          )}
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {banner ? (
          <View style={[styles.banner, banner.tone === 'error' ? styles.bannerError : styles.bannerSuccess]}>
            <AppIcon
              name={banner.tone === 'error' ? 'alertCircle' : 'checkCircle'}
              size={18}
              color={banner.tone === 'error' ? colors.danger : colors.success}
              weight="fill"
            />
            <Text
              style={[
                styles.bannerText,
                {
                  color: banner.tone === 'error' ? colors.danger : colors.text,
                },
              ]}
            >
              {banner.text}
            </Text>
          </View>
        ) : null}

        {loading && !card ? (
          <View style={styles.loadingWrap}>
            <View style={[styles.skeletonCard, { width: cardWidth, height: cardHeight }]} />
            <ActivityIndicator color={colors.primary} style={styles.loadingSpinner} />
          </View>
        ) : null}

        {errorMessage && !card ? (
          <View style={styles.errorCard}>
            <AppIcon name="alertCircle" size={28} color={colors.danger} />
            <Text style={styles.errorTitle}>Couldn't load this card</Text>
            <Text style={styles.errorBody}>{errorMessage}</Text>
            <Pressable style={styles.retryButton} onPress={() => void onRefresh()} accessibilityRole="button">
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {card ? (
          <>
            <View style={styles.stage}>
              <View style={{ width: cardWidth, height: cardHeight }}>
                <VirtualCardView
                  holderName={card.holderName}
                  cardNumber={showingDetails ? revealed?.card_number : undefined}
                  last4={card.last4}
                  balance={formatCurrencyAmount(card.balance, card.currency as any)}
                  validFrom={card.validFrom}
                  validThru={revealed?.valid_thru || card.validThru}
                  cvv={revealed?.cvv}
                  showFullNumber={showingDetails}
                  status={isCanceled ? 'canceled' : 'active'}
                  width={cardWidth}
                  height={cardHeight}
                  cardName={card.name}
                  brand={network === 'mastercard' ? 'MASTERCARD' : 'VISA'}
                  palette={mapThemeFromApi(card.theme)}
                />
                {isFrozen && !isCanceled ? (
                  <View pointerEvents="none" style={styles.frozenVeil}>
                    <View style={styles.frozenChip}>
                      <AppIcon name="snow" size={16} color={colors.info} weight="bold" />
                      <Text style={styles.frozenText}>Frozen</Text>
                    </View>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.balanceRow}>
              <View>
                <Text style={styles.balanceLabel}>Card balance</Text>
                <Text style={styles.balanceValue}>{formatCurrencyAmount(card.balance, card.currency as any)}</Text>
              </View>
              <View style={[styles.statusPill, { backgroundColor: statusTone.soft }]}>
                <View style={[styles.statusDot, { backgroundColor: statusTone.color }]} />
                <Text style={[styles.statusText, { color: statusTone.color }]}>{statusTone.label}</Text>
              </View>
            </View>

            {isCanceled ? (
              <View style={styles.canceledNote}>
                <AppIcon name="info" size={18} color={colors.muted} />
                <Text style={styles.canceledText}>This card was canceled and can no longer be used or topped up.</Text>
              </View>
            ) : (
              <View style={styles.actions}>
                {quickActions.map((action) => (
                  <Pressable
                    key={action.key}
                    style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                    onPress={action.onPress}
                    disabled={action.busy}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                  >
                    <View style={[styles.actionCircle, action.active && styles.actionCircleActive]}>
                      {action.busy ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <AppIcon name={action.icon} size={22} color={action.active ? colors.white : colors.primary} />
                      )}
                    </View>
                    <Text style={styles.actionLabel}>{action.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {showingDetails && revealed ? (
              <View style={[styles.card, styles.cardSpaced]}>
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>Card details</Text>
                  <Text style={styles.cardHint}>Hides in {REVEAL_SECONDS}s</Text>
                </View>
                {[
                  {
                    key: 'number',
                    label: 'Card number',
                    value: groupPan(revealed.card_number),
                  },
                  {
                    key: 'expiry',
                    label: 'Expiry',
                    value: revealed.valid_thru || card.validThru,
                  },
                  { key: 'cvv', label: 'CVV', value: revealed.cvv },
                ].map((row) => (
                  <View key={row.key} style={styles.row}>
                    <Text style={styles.rowLabel}>{row.label}</Text>
                    <Pressable
                      style={styles.copyRow}
                      onPress={() => void copyValue(row.key, row.value)}
                      accessibilityRole="button"
                      accessibilityLabel={`Copy ${row.label}`}
                      hitSlop={6}
                    >
                      <Text style={styles.secretValue}>{row.value}</Text>
                      <AppIcon
                        name={copiedField === row.key ? 'check' : 'copy'}
                        size={16}
                        color={copiedField === row.key ? colors.success : colors.primary}
                        weight={copiedField === row.key ? 'bold' : 'regular'}
                      />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}

            <Text style={styles.sectionTitle}>Settings</Text>
            <View style={styles.card}>
              <View style={[styles.settingRow, styles.settingRowFirst]}>
                <View style={styles.settingIcon}>
                  <AppIcon name="laptop" size={18} color={colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.settingTitle}>Online payments</Text>
                  <Text style={styles.settingBody}>Shops, apps and subscriptions</Text>
                </View>
                <Switch
                  value={card.controls.online_enabled}
                  disabled={onlineBusy || isCanceled}
                  onValueChange={(value) => void toggleOnline(value)}
                  trackColor={{
                    false: colors.border,
                    true: colors.primaryLight,
                  }}
                  thumbColor={card.controls.online_enabled ? colors.primary : '#FFFFFF'}
                />
              </View>
              {!isCanceled ? (
                <Pressable
                  style={({ pressed }) => [styles.settingRow, pressed && styles.rowPressed]}
                  onPress={() => setPinTask({ kind: 'upgrade' })}
                  accessibilityRole="button"
                >
                  <View style={styles.settingIcon}>
                    <AppIcon name="rocket" size={18} color={colors.primary} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.settingTitle}>Raise your limit</Text>
                    <Text style={styles.settingBody}>Ask for a higher card limit</Text>
                  </View>
                  <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
                </Pressable>
              ) : null}
              <Pressable
                style={({ pressed }) => [styles.settingRow, pressed && styles.rowPressed]}
                onPress={() =>
                  navigation.navigate('CardTransactionHistoryScreen', {
                    cardId: card.cardId,
                    cardName: card.name,
                  })
                }
                accessibilityRole="button"
              >
                <View style={styles.settingIcon}>
                  <AppIcon name="history" size={18} color={colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.settingTitle}>All transactions</Text>
                  <Text style={styles.settingBody}>Search and export card activity</Text>
                </View>
                <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
              </Pressable>
            </View>

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitleInline}>Recent activity</Text>
              {transactions.length > 0 ? (
                <Pressable
                  onPress={() =>
                    navigation.navigate('CardTransactionHistoryScreen', {
                      cardId: card.cardId,
                      cardName: card.name,
                    })
                  }
                  hitSlop={8}
                >
                  <Text style={styles.linkText}>See all</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.card}>
              {transactions.length === 0 ? (
                <View style={styles.emptyActivity}>
                  <AppIcon name="card" size={24} color={colors.muted} />
                  <Text style={styles.emptyText}>No card activity yet. Payments and top-ups show up here.</Text>
                </View>
              ) : (
                transactions.map((tx, index) => {
                  const credit = tx.direction === 'credit';
                  return (
                    <View key={`${tx.id}_${index}`} style={[styles.txRow, index === 0 && styles.settingRowFirst]}>
                      <View style={[styles.txIcon, credit && styles.txIconCredit]}>
                        <AppIcon
                          name={credit ? 'incoming' : 'outgoing'}
                          size={18}
                          color={credit ? colors.success : colors.text}
                        />
                      </View>
                      <View style={styles.rowText}>
                        <Text style={styles.txMerchant} numberOfLines={1}>
                          {tx.merchant || tx.type.replace(/_/g, ' ')}
                        </Text>
                        <Text style={styles.txTime}>{tx.time}</Text>
                      </View>
                      <Text style={[styles.txAmount, credit && { color: colors.success }]}>
                        {credit ? '+' : '−'}
                        {formatCurrencyAmount(tx.amount, card.currency as any)}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>

            <Text style={styles.sectionTitle}>About this card</Text>
            <View style={styles.card}>
              {infoRows.map((row, index) => (
                <View key={row.label} style={[styles.row, index === 0 && styles.settingRowFirst]}>
                  <Text style={styles.rowLabel}>{row.label}</Text>
                  {row.copy ? (
                    <Pressable
                      style={styles.copyRow}
                      onPress={() => void copyValue(row.label, row.copy!)}
                      accessibilityRole="button"
                      accessibilityLabel={`Copy ${row.label}`}
                      hitSlop={6}
                    >
                      <Text style={styles.rowValue} numberOfLines={1}>
                        {row.value}
                      </Text>
                      <AppIcon
                        name={copiedField === row.label ? 'check' : 'copy'}
                        size={15}
                        color={copiedField === row.label ? colors.success : colors.primary}
                      />
                    </Pressable>
                  ) : (
                    <Text style={styles.rowValue} numberOfLines={1}>
                      {row.value}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>

      <AmountSheet
        mode={amountMode}
        currency={card?.currency ?? 'USD'}
        cardBalance={card?.balance ?? 0}
        walletBalance={walletBalance}
        onClose={() => setAmountMode(null)}
        onContinue={(amount, note) => {
          const mode = amountMode;
          setAmountMode(null);
          if (mode) {
            setPinError(null);
            setPinTask({ kind: mode, amount, note });
          }
        }}
      />

      <PinSheet
        visible={pinTask !== null}
        title={pinCopy.title}
        subtitle={pinCopy.subtitle}
        icon={pinCopy.icon}
        busy={pinBusy}
        error={pinError}
        onClose={() => {
          if (pinBusy) return;
          setPinTask(null);
          setPinError(null);
        }}
        onSubmit={(pin) => void submitPin(pin)}
      />
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createSheetStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: {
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
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    headRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: {
      fontSize: 19,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    close: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    caption: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    amount: {
      marginTop: spacing.m,
      textAlign: 'center',
      fontSize: 44,
      lineHeight: 52,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    amountEmpty: {
      color: colors.border,
    },
    error: {
      marginTop: 2,
      minHeight: 18,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    errorHidden: {
      opacity: 0,
    },
    presets: {
      marginTop: spacing.s,
      flexDirection: 'row',
      justifyContent: 'center',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    preset: {
      paddingHorizontal: spacing.m,
      height: 34,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    presetText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    noteBox: {
      marginTop: spacing.m,
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    noteInput: {
      flex: 1,
      height: '100%',
      paddingVertical: 0,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    // Fixed rows of three so the keypad never wraps.
    keypad: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
    keyRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    key: {
      flex: 1,
      height: 54,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    keyPressed: {
      backgroundColor: colors.primarySoft,
    },
    keyText: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    continue: {
      marginTop: spacing.m,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    continueDisabled: {
      opacity: 0.45,
    },
    continueText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.97 }],
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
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
      flex: 1,
      textAlign: 'center',
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    banner: {
      marginBottom: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
    },
    bannerSuccess: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    bannerError: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC',
    },
    bannerText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.bold,
    },
    loadingWrap: {
      marginTop: spacing.s,
      alignItems: 'center',
    },
    skeletonCard: {
      borderRadius: radius.xl,
      backgroundColor: colors.surfaceAlt,
    },
    loadingSpinner: {
      marginTop: spacing.l,
    },
    errorCard: {
      marginTop: spacing.l,
      alignItems: 'center',
      padding: spacing.l,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    errorTitle: {
      marginTop: spacing.s + 4,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    errorBody: {
      marginTop: 4,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    retryButton: {
      marginTop: spacing.m,
      paddingHorizontal: spacing.l,
      height: 42,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    retryText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    stage: {
      marginTop: spacing.xs,
      alignItems: 'center',
    },
    frozenVeil: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: radius.xl,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(8,20,24,0.45)',
    },
    frozenChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.m,
      height: 34,
      borderRadius: radius.max,
      backgroundColor: '#FFFFFF',
    },
    frozenText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: '#0E1B1F',
    },
    balanceRow: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    balanceLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceValue: {
      marginTop: 2,
      fontSize: 30,
      lineHeight: 36,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 4,
      height: 30,
      borderRadius: radius.max,
    },
    statusDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    statusText: {
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    canceledNote: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    canceledText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    actions: {
      marginTop: spacing.l,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    action: {
      flex: 1,
      alignItems: 'center',
    },
    actionCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    actionCircleActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    actionLabel: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sectionHead: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionTitleInline: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    linkText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    card: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cardSpaced: {
      marginTop: spacing.l,
    },
    cardHead: {
      paddingTop: spacing.m,
      paddingBottom: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    cardTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cardHint: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    row: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowPressed: {
      opacity: 0.7,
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
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    copyRow: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    secretValue: {
      fontSize: 15,
      fontFamily: fonts.bold,
      letterSpacing: 1,
      color: colors.text,
    },
    settingRow: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    settingRowFirst: {
      borderTopWidth: 0,
    },
    settingIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    settingTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    settingBody: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    emptyActivity: {
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.l,
    },
    emptyText: {
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    txRow: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    txIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    txIconCredit: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    txMerchant: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    txTime: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    txAmount: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
  });
