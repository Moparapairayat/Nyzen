import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import {
  HeaderIconButton,
  PageHeader,
  PinSheet,
  SettingsGroup,
  SettingsRow,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { haptics } from '../../../services/haptics';
import { userService } from '../../../services/ui/user';
import { VirtualCardView } from './components/VirtualCardView';
import { cardDesignLabel, mapThemeFromApi, networkFromApi, themeForCard } from './components/cardTheme';

type CardRecord = {
  id: string;
  cardId: string;
  name: string;
  holderName: string;
  brand: string;
  kind: string;
  status: string;
  last4: string;
  validFrom: string;
  validThru: string;
  currency: string;
  balance: number;
  issuedAt?: string;
  providerCardId?: string;
  controls: { freeze_card: boolean; online_enabled: boolean };
  theme: string;
};

type CardTransaction = {
  id: string;
  merchant: string;
  time: string;
  amount: number;
  direction: 'credit' | 'debit';
};

type RevealedCardDetails = { card_number: string; cvv: string; valid_thru: string };
type PinTask = { kind: 'reveal' } | { kind: 'upgrade' };
type Banner = { tone: 'success' | 'error'; text: string };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Card details cover themselves again after this long. */
const REVEAL_SECONDS = 60;

function toCardRecord(raw: any): CardRecord {
  const controls =
    raw?.controls && typeof raw.controls === 'object' && !Array.isArray(raw.controls) ? raw.controls : {};

  return {
    id: String(raw?.id ?? raw?.card_id ?? ''),
    cardId: String(raw?.card_id ?? raw?.id ?? ''),
    name: String(raw?.name ?? raw?.card_name ?? 'NyZen Card'),
    holderName: String(raw?.holder_name ?? 'NYZEN USER'),
    brand: String(raw?.brand ?? 'Visa'),
    kind: String(raw?.kind ?? 'Debit'),
    status: String(raw?.status ?? 'active').toLowerCase(),
    last4: String(raw?.last4 ?? raw?.last_4 ?? '0000'),
    validFrom: String(raw?.valid_from ?? '--/--'),
    validThru: String(raw?.valid_thru ?? '--/--'),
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
  return {
    id: String(raw?.transaction_id ?? raw?.id ?? raw?.provider_ref ?? `${Date.now()}`),
    merchant: String(raw?.merchant ?? raw?.note ?? 'Card activity'),
    time: formatDateTime(raw?.created_at ?? raw?.created_at_diff ?? raw?.occurred_at),
    amount: Math.abs(Number(raw?.amount ?? 0)),
    direction: String(raw?.direction ?? '').toLowerCase() === 'credit' ? 'credit' : 'debit',
  };
}

function formatDate(value?: string) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '—';
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function formatDateTime(value?: string) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const hours = date.getHours() % 12 || 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = date.getHours() >= 12 ? 'PM' : 'AM';
  return `${date.getDate()} ${MONTHS[date.getMonth()]}, ${hours}:${minutes} ${suffix}`;
}

/** Everything one card can do: what is on it, how it is spent, and its own details. */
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
  const [pinTask, setPinTask] = useState<PinTask | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  // The Cards tab can open this screen on a specific action, once.
  const pendingAction = useRef<string | undefined>(route.params?.action);
  const flashed = useRef<string | undefined>(undefined);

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
        userService.getVirtualCardDetails(cardId, { sync: true, sync_transactions: true }),
        userService.getVirtualCardTransactions({ card_id: cardId, page: 1, limit: 30 }),
      ]);

      setCard(toCardRecord(cardData?.card ?? {}));
      setTransactions(
        Array.isArray(txData?.transactions)
          ? txData.transactions.map((item: any) => toTransactionRecord(item)).slice(0, 5)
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

  // A move of money returns here with a line to show, once.
  const flash = route.params?.flash as string | undefined;
  useEffect(() => {
    if (!flash || flashed.current === flash) return;
    flashed.current = flash;
    setBanner({ tone: 'success', text: flash });
    refreshCardLists();
  }, [flash, refreshCardLists]);

  const isFrozen = Boolean(card?.controls.freeze_card || card?.status.includes('frozen'));
  const isCanceled = Boolean(card?.status.includes('cancel') || card?.status.includes('terminat'));

  const openMove = useCallback(
    (mode: 'fund' | 'withdraw') => {
      if (!card) return;
      navigation.navigate('CardMoveMoneyScreen', {
        cardId: card.cardId,
        cardName: card.name,
        last4: card.last4,
        mode,
        currency: card.currency,
        cardBalance: card.balance,
        walletBalance,
      });
    },
    [card, navigation, walletBalance],
  );

  // Open the action the caller asked for once the card is here.
  useEffect(() => {
    if (!card || !pendingAction.current || isCanceled) return;
    const action = pendingAction.current;
    pendingAction.current = undefined;
    if (action === 'fund' || action === 'withdraw') openMove(action);
    if (action === 'reveal') setPinTask({ kind: 'reveal' });
    if (action === 'upgrade') setPinTask({ kind: 'upgrade' });
  }, [card, isCanceled, openMove]);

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

  useEffect(() => {
    if (!showSensitive) return undefined;
    const timer = setTimeout(() => setShowSensitive(false), REVEAL_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [showSensitive]);

  const applyCardResponse = useCallback((raw: any) => {
    if (raw && typeof raw === 'object') setCard(toCardRecord(raw));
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
              if (response?.card) applyCardResponse(response.card);
              else
                setCard((previous) =>
                  previous ? { ...previous, controls: { ...previous.controls, freeze_card: willFreeze } } : previous,
                );
              haptics.press();
              setBanner({ tone: 'success', text: willFreeze ? 'Card frozen.' : 'Card unfrozen.' });
              refreshCardLists();
            } catch (error) {
              setBanner({ tone: 'error', text: extractCardApiErrorMessage(error, 'controls') });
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
      previous ? { ...previous, controls: { ...previous.controls, online_enabled: value } } : previous,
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
      setBanner({ tone: 'error', text: extractCardApiErrorMessage(error, 'controls') });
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

      const response = await userService.upgradeVirtualCardLimit(card.cardId, { pin });
      applyCardResponse(response?.card);
      setPinTask(null);
      setBanner({ tone: 'success', text: String(response?.message ?? 'Limit upgrade requested.') });
    } catch (error) {
      setPinError(extractCardApiErrorMessage(error, pinTask.kind === 'reveal' ? 'confidential' : 'upgrade'));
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

  const actions: Array<{
    key: string;
    label: string;
    icon: AppIconName;
    onPress: () => void;
    busy?: boolean;
    on?: boolean;
  }> = [
    { key: 'fund', label: 'Add funds', icon: 'addMoney', onPress: () => openMove('fund') },
    { key: 'withdraw', label: 'Withdraw', icon: 'incoming', onPress: () => openMove('withdraw') },
    {
      key: 'freeze',
      label: isFrozen ? 'Unfreeze' : 'Freeze',
      icon: isFrozen ? 'lockOpen' : 'snow',
      onPress: toggleFreeze,
      busy: freezeBusy,
      on: isFrozen,
    },
    {
      key: 'details',
      label: showingDetails ? 'Hide' : 'Details',
      icon: showingDetails ? 'eyeOff' : 'eye',
      onPress: toggleDetails,
      on: showingDetails,
    },
  ];

  const statusTone = isCanceled
    ? { label: 'Canceled', color: colors.danger, soft: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC' }
    : isFrozen
      ? { label: 'Frozen', color: colors.info, soft: isDark ? 'rgba(96,165,250,0.14)' : '#E3ECFF' }
      : { label: 'Active', color: colors.success, soft: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8' };

  const secretRows = revealed
    ? [
        { key: 'number', label: 'Card number', value: revealed.card_number.replace(/(.{4})/g, '$1 ').trim() },
        { key: 'expiry', label: 'Expiry', value: revealed.valid_thru || card?.validThru || '--/--' },
        { key: 'cvv', label: 'CVV', value: revealed.cvv },
      ]
    : [];

  const infoRows: Array<{ label: string; value: string; copy?: string }> = card
    ? [
        { label: 'Card name', value: card.name },
        { label: 'Name on card', value: card.holderName },
        { label: 'Network', value: network === 'mastercard' ? 'Mastercard' : 'Visa' },
        { label: 'Design', value: cardDesignLabel(mapThemeFromApi(card.theme)) },
        { label: 'Expires', value: revealed?.valid_thru || card.validThru },
        { label: 'Issued', value: formatDate(card.issuedAt) },
        ...(card.providerCardId
          ? [{ label: 'Card reference', value: card.providerCardId, copy: card.providerCardId }]
          : []),
      ]
    : [];

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title={card?.name ?? 'Card'}
        onBack={() =>
          navigation.canGoBack()
            ? navigation.goBack()
            : navigation.navigate('DashboardScreen', { tab: 'Cards', at: Date.now() })
        }
        right={
          <HeaderIconButton
            icon="refresh"
            label="Refresh this card"
            busy={refreshing}
            onPress={() => void onRefresh()}
          />
        }
      />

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
            <Text style={styles.bannerText}>{banner.text}</Text>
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
                  brand={network === 'mastercard' ? 'MASTERCARD' : 'VISA'}
                  kind={card.kind}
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
                <AppIcon name="alertCircle" size={16} color={colors.danger} />
                <Text style={styles.canceledText}>
                  This card is closed. Anything left on it returns to your balance.
                </Text>
              </View>
            ) : (
              <View style={styles.actions}>
                {actions.map((action) => (
                  <Pressable
                    key={action.key}
                    style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                    onPress={action.onPress}
                    disabled={action.busy}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                  >
                    <View style={[styles.actionRing, action.on && styles.actionRingOn]}>
                      {action.busy ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <AppIcon
                          name={action.icon}
                          size={20}
                          color={action.on ? colors.white : colors.primary}
                          weight="bold"
                        />
                      )}
                    </View>
                    <Text style={styles.actionLabel}>{action.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {showingDetails && secretRows.length ? (
              <SettingsGroup
                title="Card details"
                footer={`These hide themselves again after ${REVEAL_SECONDS} seconds.`}
              >
                {secretRows.map((row) => (
                  <SettingsRow
                    key={row.key}
                    title={row.label}
                    subtitle={row.value}
                    right={
                      <Pressable
                        onPress={() => void copyValue(row.key, row.value)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={`Copy ${row.label}`}
                      >
                        <AppIcon
                          name={copiedField === row.key ? 'check' : 'copy'}
                          size={18}
                          color={copiedField === row.key ? colors.success : colors.primary}
                        />
                      </Pressable>
                    }
                  />
                ))}
              </SettingsGroup>
            ) : null}

            <SettingsGroup title="Card settings" style={styles.group}>
              <SettingsRow
                icon="laptop"
                title="Online payments"
                subtitle="Shops, apps and subscriptions"
                toggle={{
                  value: card.controls.online_enabled,
                  onChange: (value) => void toggleOnline(value),
                  disabled: onlineBusy || isCanceled,
                }}
              />
              {!isCanceled ? (
                <SettingsRow
                  icon="rocket"
                  title="Raise your limit"
                  subtitle="Ask the card provider for a higher limit"
                  onPress={() => setPinTask({ kind: 'upgrade' })}
                />
              ) : null}
              <SettingsRow
                icon="history"
                title="All transactions"
                subtitle="Search and export card activity"
                onPress={() =>
                  navigation.navigate('CardTransactionHistoryScreen', { cardId: card.cardId, cardName: card.name })
                }
              />
            </SettingsGroup>

            <LinearGradient
              colors={isDark ? ['#15181C', '#23282E'] : ['#111418', '#2B3036']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.physical}
            >
              <View style={styles.physicalText}>
                <View style={styles.soonPill}>
                  <Text style={styles.soonText}>Coming soon</Text>
                </View>
                <Text style={styles.physicalTitle}>NyZen physical card</Text>
                <Text style={styles.physicalSubtitle}>
                  Want this card in plastic? Tap to pay in shops and withdraw cash at ATMs worldwide.
                </Text>
              </View>
              <View style={styles.physicalArt}>
                <AppIcon name="card" size={30} color={colors.accent} weight="duotone" duotoneOpacity={0.3} />
              </View>
            </LinearGradient>

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Recent activity</Text>
              {transactions.length ? (
                <Pressable
                  onPress={() =>
                    navigation.navigate('CardTransactionHistoryScreen', { cardId: card.cardId, cardName: card.name })
                  }
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={styles.link}>See all</Text>
                </Pressable>
              ) : null}
            </View>
            <SettingsGroup>
              {transactions.length ? (
                transactions.map((item) => (
                  <SettingsRow
                    key={item.id}
                    icon={item.direction === 'credit' ? 'incoming' : 'outgoing'}
                    title={item.merchant}
                    subtitle={item.time || undefined}
                    right={
                      <Text
                        style={[styles.txAmount, item.direction === 'credit' ? styles.txIn : styles.txOut]}
                        numberOfLines={1}
                      >
                        {item.direction === 'credit' ? '+' : '−'}
                        {formatCurrencyAmount(item.amount, card.currency as any)}
                      </Text>
                    }
                  />
                ))
              ) : (
                <SettingsRow icon="card" title="No card activity yet" subtitle="Spending shows up here" />
              )}
            </SettingsGroup>

            <SettingsGroup title="About this card" style={styles.group}>
              {infoRows.map((row) => (
                <SettingsRow
                  key={row.label}
                  title={row.label}
                  subtitle={row.value}
                  right={
                    row.copy ? (
                      <Pressable
                        onPress={() => void copyValue(row.label, row.copy!)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={`Copy ${row.label}`}
                      >
                        <AppIcon
                          name={copiedField === row.label ? 'check' : 'copy'}
                          size={18}
                          color={copiedField === row.label ? colors.success : colors.primary}
                        />
                      </Pressable>
                    ) : (
                      <View />
                    )
                  }
                />
              ))}
            </SettingsGroup>
          </>
        ) : null}
      </ScrollView>

      <PinSheet
        visible={pinTask !== null}
        title={pinTask?.kind === 'upgrade' ? 'Raise your card limit' : 'Show card details'}
        subtitle={
          pinTask?.kind === 'upgrade'
            ? 'We send your verified details to the card provider. A missing date of birth or address will stop the request.'
            : 'Enter your PIN to see the card number, expiry and CVV.'
        }
        icon={pinTask?.kind === 'upgrade' ? 'rocket' : 'eye'}
        busy={pinBusy}
        error={pinError}
        onClose={() => {
          setPinTask(null);
          setPinError(null);
        }}
        onSubmit={submitPin}
      />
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
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.97 }],
    },
    banner: {
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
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
      fontFamily: fonts.regular,
      color: colors.text,
    },
    loadingWrap: {
      alignItems: 'center',
      paddingVertical: spacing.l,
    },
    skeletonCard: {
      borderRadius: radius.xl,
      backgroundColor: colors.surfaceAlt,
    },
    loadingSpinner: {
      marginTop: spacing.m,
    },
    errorCard: {
      marginTop: spacing.l,
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.l,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    errorTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    errorBody: {
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    retryButton: {
      marginTop: spacing.xs,
      paddingHorizontal: spacing.l,
      paddingVertical: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    retryText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    stage: {
      alignItems: 'center',
      paddingTop: spacing.xs,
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
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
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
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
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
      marginBottom: spacing.s,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    action: {
      flex: 1,
      alignItems: 'center',
      gap: 8,
    },
    actionRing: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    actionRingOn: {
      backgroundColor: colors.primary,
    },
    actionLabel: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    group: {
      marginTop: spacing.m,
    },
    sectionHead: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    link: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    txAmount: {
      fontSize: 14,
      fontFamily: fonts.bold,
    },
    txIn: {
      color: colors.success,
    },
    txOut: {
      color: colors.text,
    },
    physical: {
      marginTop: spacing.m + 4,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.xl,
      padding: spacing.m,
    },
    physicalText: {
      flex: 1,
    },
    soonPill: {
      alignSelf: 'flex-start',
      marginBottom: spacing.s,
      paddingHorizontal: spacing.s,
      paddingVertical: 2,
      borderRadius: radius.max,
      backgroundColor: 'rgba(232,182,90,0.2)',
    },
    soonText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.accent,
    },
    physicalTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    physicalSubtitle: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    physicalArt: {
      width: 60,
      height: 60,
      marginLeft: spacing.s,
      borderRadius: 30,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.08)',
    },
  });
