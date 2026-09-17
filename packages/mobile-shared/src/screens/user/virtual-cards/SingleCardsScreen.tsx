import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, Input, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { VirtualCardView } from './components/VirtualCardView';
import { mapThemeFromApi, mapThemeToPalette } from './components/cardTheme';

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

type CardActionMode = 'fund' | 'withdraw' | 'freeze' | 'upgrade' | 'reveal';

function toCardRecord(raw: any): CardRecord {
  const controls =
    raw?.controls && typeof raw.controls === 'object' && !Array.isArray(raw.controls)
      ? raw.controls
      : {};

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
    theme: mapThemeFromApi(raw?.theme),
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

function formatUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDateTime(value?: string | null): string {
  if (!value) {
    return '--';
  }

  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  } catch {
    return String(value);
  }
}

function maskPan(cardNumber: string): string {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.length < 12) {
    return cardNumber;
  }

  const middleLength = Math.max(digits.length - 8, 0);
  const masked = `${digits.slice(0, 4)}${'*'.repeat(middleLength)}${digits.slice(-4)}`;
  return masked.match(/.{1,4}/g)?.join(' ') ?? masked;
}

function maskCvv(cvv: string): string {
  if (!cvv) {
    return '***';
  }
  return '*'.repeat(Math.max(cvv.length, 3));
}

export function SingleCardsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { width: viewportWidth } = useWindowDimensions();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [card, setCard] = useState<CardRecord | null>(null);
  const [transactions, setTransactions] = useState<CardTransaction[]>([]);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<RevealedCardDetails | null>(null);
  const [showSensitive, setShowSensitive] = useState(false);
  const [controlLoading, setControlLoading] = useState<'controls' | null>(null);
  const [controlMessage, setControlMessage] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [actionMode, setActionMode] = useState<CardActionMode>('fund');
  const [actionAmount, setActionAmount] = useState('');
  const [actionPin, setActionPin] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [actionLoading, setActionLoading] = useState<CardActionMode | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const cardId = String(
    route.params?.cardId
    ?? route.params?.id
    ?? route.params?.card?.cardId
    ?? route.params?.card?.card_id
    ?? '',
  ).trim();

  const loadCardData = useCallback(async () => {
    if (!cardId) {
      setErrorMessage('Invalid card reference.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const [cardData, txData] = await Promise.all([
        userService.getVirtualCardDetails(cardId, { sync: true, sync_transactions: true }),
        userService.getVirtualCardTransactions({ card_id: cardId, page: 1, limit: 30 }),
      ]);

      const mappedCard = toCardRecord(cardData?.card ?? {});
      const txRows = Array.isArray(txData?.transactions)
        ? txData.transactions.map((item: any) => toTransactionRecord(item)).slice(0, 8)
        : [];

      setCard(mappedCard);
      setTransactions(txRows);
      setRevealed(null);
      setShowSensitive(false);
      setActionPin('');
      setRevealError(null);
      setControlMessage(null);
      setControlError(null);
      setActionMessage(null);
      setActionError(null);
    } catch (error) {
      setErrorMessage(extractCardApiErrorMessage(error, 'details'));
    } finally {
      setLoading(false);
    }
  }, [cardId]);

  useFocusEffect(
    useCallback(() => {
      void loadCardData();
    }, [loadCardData]),
  );

  const handleRevealPress = useCallback(async () => {
    if (!card) {
      return;
    }

    if (revealed) {
      setShowSensitive((current) => !current);
      return;
    }

    const trimmedPin = actionPin.trim();
    if (trimmedPin.length < 4) {
      setRevealError('Enter your transaction PIN to reveal card details.');
      return;
    }

    setRevealLoading(true);
    setRevealError(null);

    try {
      const response = await userService.getVirtualCardConfidential(card.cardId, { pin: trimmedPin });
      const secured = response?.card ?? {};
      const next: RevealedCardDetails = {
        card_number: String(secured?.card_number ?? ''),
        cvv: String(secured?.cvv ?? ''),
        valid_thru: String(secured?.valid_thru ?? ''),
      };

      setRevealed(next);
      setShowSensitive(true);
      setActionPin('');
    } catch (error) {
      setRevealError(extractCardApiErrorMessage(error, 'confidential'));
    } finally {
      setRevealLoading(false);
    }
  }, [actionPin, card, revealed]);

  const handleControlSwitch = useCallback(
    async (field: 'online_enabled', value: boolean) => {
      if (!card || controlLoading) {
        return;
      }

      const prevControls = { ...card.controls };
      setCard((prev) =>
        prev
          ? {
              ...prev,
              controls: {
                ...prev.controls,
                [field]: value,
              },
            }
          : prev,
      );

      setControlError(null);
      setControlMessage(null);
      setControlLoading('controls');
      try {
        const response = await userService.updateVirtualCardControls(card.cardId, {
          [field]: value,
        });
        const updatedCard = response?.card ? toCardRecord(response.card) : null;
        if (updatedCard) {
          setCard((prev) => (prev ? { ...prev, ...updatedCard } : updatedCard));
        }
      } catch (error) {
        setCard((prev) =>
          prev
            ? {
                ...prev,
                controls: prevControls,
              }
            : prev,
        );
        setControlError(extractCardApiErrorMessage(error, 'controls'));
      } finally {
        setControlLoading(null);
      }
    },
    [card, controlLoading],
  );

  const applyCardResponse = useCallback((raw: any) => {
    if (!raw || typeof raw !== 'object') {
      return;
    }

    const mappedCard = toCardRecord(raw);
    setCard(mappedCard);
  }, []);

  const prependTransaction = useCallback((raw: any) => {
    if (!raw || typeof raw !== 'object') {
      return;
    }

    const nextTx = toTransactionRecord(raw);
    setTransactions((prev) => {
      const next = [nextTx, ...prev.filter((item) => item.id !== nextTx.id)];
      return next.slice(0, 8);
    });
  }, []);

  const handleActionModeChange = useCallback((mode: CardActionMode) => {
    setActionMode(mode);
    setActionMessage(null);
    setActionError(null);
    setRevealError(null);
  }, []);

  const isCardFrozen = Boolean(card?.controls.freeze_card || card?.status.includes('frozen'));

  const handleCardAction = useCallback(async () => {
    if (!card || actionLoading) {
      return;
    }

    setActionLoading(actionMode);
    setActionError(null);
    setActionMessage(null);

    try {
      if (actionMode === 'freeze') {
        const response = await userService.updateVirtualCardControls(card.cardId, {
          freeze: !isCardFrozen,
        });
        applyCardResponse(response?.card);
        setActionMessage(isCardFrozen ? 'Card unfrozen successfully.' : 'Card frozen successfully.');
        return;
      }

      const trimmedPin = actionPin.trim();
      if (trimmedPin.length < 4) {
        setActionError('Enter your transaction PIN to continue.');
        return;
      }

      if (actionMode === 'upgrade') {
        const response = await userService.upgradeVirtualCardLimit(card.cardId, { pin: trimmedPin });
        applyCardResponse(response?.card);
        setActionPin('');
        setActionMessage(
          String(response?.message ?? 'Card limit upgrade request submitted successfully.'),
        );
        return;
      }

      const amount = Number(actionAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        setActionError('Enter a valid amount.');
        return;
      }

      const payload = {
        amount,
        pin: trimmedPin,
        note: actionNote.trim() || undefined,
      };

      const response =
        actionMode === 'fund'
          ? await userService.addVirtualCardFund(card.cardId, payload)
          : await userService.withdrawVirtualCardFund(card.cardId, payload);

      applyCardResponse(response?.card);
      prependTransaction(response?.transaction);
      setActionAmount('');
      setActionPin('');
      setActionNote('');
      setActionMessage(
        String(
          response?.message
            ?? (actionMode === 'fund'
              ? 'Card funded successfully.'
              : 'Card withdrawal completed successfully.'),
        ),
      );
    } catch (error) {
      setActionError(
        extractCardApiErrorMessage(error, actionMode === 'fund' ? 'fund' : actionMode),
      );
    } finally {
      setActionLoading(null);
    }
  }, [
    actionAmount,
    actionLoading,
    actionMode,
    actionNote,
    actionPin,
    applyCardResponse,
    card,
    isCardFrozen,
    prependTransaction,
  ]);

  const cardStatus = String(card?.status ?? 'active').toUpperCase();
  const palette = mapThemeToPalette(mapThemeFromApi(card?.theme));
  const previewCardNumber = revealed?.card_number ?? card?.cardNumber ?? `**** **** **** ${card?.last4 ?? '----'}`;
  const previewExpiry = revealed?.valid_thru ?? card?.validThru ?? '--/--';
  const previewCvv = revealed?.cvv ?? card?.cvv ?? '***';
  const previewCardWidth = Math.min(Math.max(viewportWidth - spacing.m * 2, 280), 350);
  const needsAmount = actionMode === 'fund' || actionMode === 'withdraw';
  const needsPin = actionMode === 'fund' || actionMode === 'withdraw' || actionMode === 'upgrade';
  const actionPrimaryLabel =
    actionMode === 'fund'
      ? actionLoading === 'fund'
        ? 'Funding card...'
        : 'Fund card'
      : actionMode === 'withdraw'
        ? actionLoading === 'withdraw'
          ? 'Withdrawing...'
          : 'Withdraw from card'
        : actionMode === 'freeze'
          ? actionLoading === 'freeze'
            ? isCardFrozen
              ? 'Unfreezing card...'
              : 'Freezing card...'
            : isCardFrozen
              ? 'Unfreeze card'
              : 'Freeze card'
          : actionLoading === 'upgrade'
            ? 'Submitting upgrade...'
            : 'Upgrade card limit';
  const actionPanelTitle =
    actionMode === 'fund'
      ? 'Top up your card instantly'
      : actionMode === 'withdraw'
        ? 'Move card balance back to wallet'
        : actionMode === 'freeze'
          ? isCardFrozen
            ? 'Reactivate card access'
            : 'Lock card spending'
          : actionMode === 'upgrade'
            ? 'Request a higher card limit'
            : 'Reveal full card credentials';
  const actionPanelDescription =
    actionMode === 'fund'
      ? 'Add wallet funds to your card for online purchases right away.'
      : actionMode === 'withdraw'
        ? 'Return available card balance to your main wallet when needed.'
        : actionMode === 'freeze'
          ? isCardFrozen
            ? 'Your card is frozen now. Unfreeze it when you are ready to spend again.'
            : 'Freeze the card immediately if you want to pause transactions.'
          : actionMode === 'upgrade'
            ? 'Submit a limit upgrade request using your verified identity details.'
            : 'Use your transaction PIN to securely reveal the full card number and CVV.';
  const actionTiles = [
    {
      mode: 'fund' as CardActionMode,
      icon: 'add-circle-outline' as const,
      label: 'Fund',
    },
    {
      mode: 'withdraw' as CardActionMode,
      icon: 'arrow-down-circle-outline' as const,
      label: 'Withdraw',
    },
    {
      mode: 'freeze' as CardActionMode,
      icon: isCardFrozen ? 'lock-open-outline' as const : 'snow-outline' as const,
      label: isCardFrozen ? 'Unfreeze' : 'Freeze',
    },
    {
      mode: 'upgrade' as CardActionMode,
      icon: 'rocket-outline' as const,
      label: 'Upgrade',
    },
    {
      mode: 'reveal' as CardActionMode,
      icon: 'eye-outline' as const,
      label: 'Reveal',
    },
  ];
  const revealButtonLabel = revealed
    ? showSensitive
      ? 'Hide full details'
      : 'Show full details'
    : revealLoading
      ? 'Verifying PIN...'
      : 'Reveal card details';

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Card details"
        subtitle={card ? `${card.brand} | ${card.currency} | **** ${card.last4}` : 'Loading card'}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('VirtualCardsScreen'))}
        right={(
          <Pressable
            onPress={() => void loadCardData()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
          >
            <Ionicons color={colors.text} name="refresh-outline" size={18} />
          </Pressable>
        )}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={colors.primary} size="small" />
            <Text style={styles.loadingText}>Loading card data...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        {card ? (
          <>
            <View style={styles.cardWrap}>
              <VirtualCardView
                holderName={card.holderName}
                cardNumber={previewCardNumber}
                last4={card.last4}
                balance={`${card.currency} ${formatUsd(card.balance)}`}
                validFrom={card.validFrom}
                validThru={previewExpiry}
                cvv={previewCvv}
                showFullNumber={showSensitive}
                status={card.status.includes('cancel') ? 'canceled' : 'active'}
                width={previewCardWidth}
                cardName={card.name}
                brand={card.brand}
                palette={palette}
              />
            </View>

            <View style={styles.statusRow}>
              <View style={[styles.statusChip, isCardFrozen ? styles.statusChipFrozen : styles.statusChipLive]}>
                <View style={[styles.statusDot, isCardFrozen && styles.statusDotFrozen]} />
                <Text style={isCardFrozen ? styles.statusTextFrozen : styles.statusTextLive}>{cardStatus}</Text>
              </View>
              <View style={styles.statusChip}>
                <Text style={styles.statusText}>{card.currency} funding active</Text>
              </View>
            </View>

            <Card style={styles.actionCard}>
              <View style={styles.actionHeader}>
                <View style={styles.actionTitleWrap}>
                  <Text style={styles.sectionTitle}>Card actions</Text>
                  <Text style={styles.actionHint}>
                    Choose an action tile, then complete only the step you need.
                  </Text>
                </View>
                <View style={styles.actionBalanceBadge}>
                  <Text style={styles.actionBalanceLabel}>Card balance</Text>
                  <Text style={styles.actionBalanceValue}>
                    {card.currency} {formatUsd(card.balance)}
                  </Text>
                </View>
              </View>

              <View style={styles.actionGrid}>
                {actionTiles.map((item) => {
                  const selected = actionMode === item.mode;
                  return (
                    <Pressable
                      key={item.mode}
                      onPress={() => handleActionModeChange(item.mode)}
                      style={({ pressed }) => [
                        styles.actionTile,
                        selected && styles.actionTileSelected,
                        pressed && styles.actionTilePressed,
                      ]}
                    >
                      <View style={[styles.actionTileIconWrap, selected && styles.actionTileIconWrapSelected]}>
                        <Ionicons
                          color={selected ? colors.white : colors.primary}
                          name={item.icon}
                          size={14}
                        />
                      </View>
                      <Text style={[styles.actionTileLabel, selected && styles.actionTileLabelSelected]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.actionPanel}>
                <View style={styles.actionPanelHeader}>
                  <Text style={styles.actionPanelTitle}>{actionPanelTitle}</Text>
                  <Text style={styles.actionPanelDescription}>{actionPanelDescription}</Text>
                </View>

                {actionMode === 'reveal' ? (
                  <>
                    {!revealed ? (
                      <Input
                        keyboardType="numeric"
                        label="Transaction PIN"
                        maxLength={6}
                        onChangeText={setActionPin}
                        placeholder="Enter PIN"
                        secureTextEntry
                        value={actionPin}
                      />
                    ) : (
                      <>
                        <View style={styles.row}>
                          <Text style={styles.key}>Card number</Text>
                          <Text style={styles.val}>
                            {showSensitive ? revealed.card_number : maskPan(revealed.card_number)}
                          </Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.key}>Expiry</Text>
                          <Text style={styles.val}>{revealed.valid_thru || card.validThru}</Text>
                        </View>
                        <View style={styles.rowLast}>
                          <Text style={styles.key}>CVV</Text>
                          <Text style={styles.val}>{showSensitive ? revealed.cvv : maskCvv(revealed.cvv)}</Text>
                        </View>
                      </>
                    )}

                    {revealError ? <Text style={styles.revealError}>{revealError}</Text> : null}

                    <Button
                      label={revealButtonLabel}
                      disabled={revealLoading}
                      variant={revealed ? 'secondary' : 'primary'}
                      onPress={() => {
                        if (!revealLoading) {
                          void handleRevealPress();
                        }
                      }}
                    />
                  </>
                ) : null}

                {actionMode !== 'reveal' && needsAmount ? (
                  <Input
                    keyboardType="numeric"
                    label={actionMode === 'fund' ? 'Funding amount' : 'Withdraw amount'}
                    onChangeText={setActionAmount}
                    placeholder={`Enter ${card.currency} amount`}
                    value={actionAmount}
                  />
                ) : null}

                {actionMode !== 'reveal' && needsPin ? (
                  <Input
                    keyboardType="numeric"
                    label="Transaction PIN"
                    maxLength={6}
                    onChangeText={setActionPin}
                    placeholder="Enter PIN"
                    secureTextEntry
                    value={actionPin}
                  />
                ) : null}

                {actionMode !== 'reveal' && needsAmount ? (
                  <Input
                    label="Note (optional)"
                    onChangeText={setActionNote}
                    placeholder="Add a short internal note"
                    value={actionNote}
                  />
                ) : null}

                {actionMode === 'freeze' ? (
                  <View style={styles.actionInfoBox}>
                    <Ionicons color={isCardFrozen ? colors.warning : colors.primary} name="shield-half-outline" size={18} />
                    <Text style={styles.actionInfoText}>
                      {isCardFrozen
                        ? 'Card spending is paused right now. Unfreeze it to resume transactions.'
                        : 'Freeze keeps the card safe instantly without canceling it.'}
                    </Text>
                  </View>
                ) : null}

                {actionMode === 'upgrade' ? (
                  <View style={styles.actionInfoBox}>
                    <Ionicons color={colors.primary} name="shield-checkmark-outline" size={18} />
                    <Text style={styles.actionInfoText}>
                      Strowallet will use your approved verification data. Missing date of birth or address will block the request.
                    </Text>
                  </View>
                ) : null}

                {actionMode !== 'reveal' ? (
                  <>
                    {actionMessage ? <Text style={styles.actionSuccess}>{actionMessage}</Text> : null}
                    {actionError ? <Text style={styles.actionError}>{actionError}</Text> : null}

                    <Button
                      label={actionPrimaryLabel}
                      disabled={actionLoading !== null || controlLoading !== null}
                      onPress={() => void handleCardAction()}
                    />
                  </>
                ) : null}
              </View>
            </Card>

            <Card style={styles.controlCard}>
              <Text style={styles.sectionTitle}>Card controls</Text>
              <Text style={styles.controlHint}>Manage online spending access for this card.</Text>

              <View style={styles.switchGroup}>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Online payments</Text>
                  <Switch
                    value={card.controls.online_enabled}
                    disabled={controlLoading !== null}
                    onValueChange={(value) => void handleControlSwitch('online_enabled', value)}
                    trackColor={{ false: '#C6D5CC', true: '#B7DCC8' }}
                    thumbColor={card.controls.online_enabled ? colors.primary : '#FFFFFF'}
                  />
                </View>
              </View>

              {controlMessage ? <Text style={styles.controlSuccess}>{controlMessage}</Text> : null}
              {controlError ? <Text style={styles.controlError}>{controlError}</Text> : null}
            </Card>
            <Card style={styles.summaryCard}>
              <Text style={styles.sectionTitle}>Card summary</Text>

              <View style={styles.row}>
                <Text style={styles.key}>Card name</Text>
                <Text style={styles.val}>{card.name}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.key}>Cardholder</Text>
                <Text style={styles.val}>{card.holderName}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.key}>Masked number</Text>
                <Text style={styles.val}>**** **** **** {card.last4}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.key}>Expiry</Text>
                <Text style={styles.val}>{card.validThru}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.key}>Issued at</Text>
                <Text style={styles.val}>{formatDateTime(card.issuedAt)}</Text>
              </View>
              <View style={styles.rowLast}>
                <Text style={styles.key}>Card reference ID</Text>
                <Text style={styles.val}>{card.providerCardId ?? '--'}</Text>
              </View>
            </Card>

            <Card style={styles.txCard}>
              <View style={styles.txHeader}>
                <Text style={styles.sectionTitle}>Card activity</Text>
                <Pressable
                  onPress={() =>
                    navigation.navigate('CardTransactionHistoryScreen', {
                      cardId: card.cardId,
                      cardName: card.name,
                    })
                  }
                >
                  <Text style={styles.linkText}>Show all</Text>
                </Pressable>
              </View>
              {transactions.length === 0 ? (
                <Text style={styles.emptyText}>No card transactions yet.</Text>
              ) : (
                transactions.map((tx, index) => (
                  <View key={`${tx.id}_${index}`} style={[styles.txRow, index === transactions.length - 1 && styles.txRowLast]}>
                    <View style={[styles.txIconWrap, tx.direction === 'credit' && styles.txIconCredit]}>
                      <Ionicons
                        color={tx.direction === 'credit' ? colors.success : colors.primary}
                        name={tx.direction === 'credit' ? 'arrow-down-outline' : 'arrow-up-outline'}
                        size={16}
                      />
                    </View>

                    <View style={styles.txMeta}>
                      <Text style={styles.txMerchant}>{tx.merchant || tx.type.replace(/_/g, ' ')}</Text>
                      <Text style={styles.txTime}>{tx.time}</Text>
                    </View>

                    <Text style={[styles.txAmount, tx.direction === 'credit' && styles.txAmountCredit]}>
                      {tx.direction === 'credit' ? '+' : '-'} {card.currency} {formatUsd(tx.amount)}
                    </Text>
                  </View>
                ))
              )}
            </Card>

            <Button label="Back to cards" variant="secondary" onPress={() => navigation.navigate('VirtualCardsScreen')} />
          </>
        ) : null}
      </ScrollView>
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
      paddingBottom: spacing.xxl,
    },
    iconBtn: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.white,
      borderColor: colors.border,
      borderRadius: radius.max,
      borderWidth: 1,
      height: 38,
      justifyContent: 'center',
      width: 38,
    },
    iconBtnPressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    loadingWrap: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'center',
      marginBottom: spacing.m,
      marginTop: spacing.s,
    },
    loadingText: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
      marginLeft: spacing.s,
    },
    errorText: {
      color: colors.danger,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginBottom: spacing.m,
      textAlign: 'center',
    },
    cardWrap: {
      alignItems: 'center',
      marginBottom: spacing.m,
    },
    statusRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginBottom: spacing.l,
    },
    statusChip: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderColor: colors.border,
      borderRadius: radius.max,
      borderWidth: 1,
      flexDirection: 'row',
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    statusChipLive: {
      backgroundColor: isDark ? 'rgba(53, 200, 138, 0.12)' : '#EAF9F1',
      borderColor: isDark ? 'rgba(53, 200, 138, 0.35)' : '#C9ECD8',
    },
    statusChipFrozen: {
      backgroundColor: isDark ? 'rgba(240, 123, 123, 0.12)' : '#FFF1F1',
      borderColor: isDark ? 'rgba(240, 123, 123, 0.35)' : '#F1CACA',
    },
    statusDot: {
      backgroundColor: colors.success,
      borderRadius: radius.max,
      height: 6,
      marginRight: 6,
      width: 6,
    },
    statusDotFrozen: {
      backgroundColor: colors.danger,
    },
    statusText: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 11,
    },
    statusTextLive: {
      color: colors.success,
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    statusTextFrozen: {
      color: colors.danger,
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    sectionTitle: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 17,
      marginBottom: spacing.m,
    },
    actionCard: {
      marginBottom: spacing.l,
    },
    actionHeader: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.m,
      justifyContent: 'space-between',
      marginBottom: spacing.m,
    },
    actionTitleWrap: {
      flex: 1,
    },
    actionHint: {
      color: colors.muted,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
    },
    actionBalanceBadge: {
      alignItems: 'flex-end',
      alignSelf: 'flex-start',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderColor: colors.border,
      borderRadius: radius.l,
      borderWidth: 1,
      minWidth: 96,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
    },
    actionBalanceLabel: {
      color: colors.muted,
      fontFamily: fonts.regular,
      fontSize: 10,
      marginBottom: 2,
      textTransform: 'uppercase',
    },
    actionBalanceValue: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 13,
    },
    actionGrid: {
      flexDirection: 'row',
      flexWrap: 'nowrap',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
    },
    actionTile: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderColor: colors.border,
      borderRadius: radius.l,
      borderWidth: 1,
      flexGrow: 0,
      flexShrink: 1,
      flexBasis: '18.6%',
      minHeight: 70,
      minWidth: 0,
      paddingHorizontal: 2,
      paddingVertical: spacing.s,
    },
    actionTileSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    actionTilePressed: {
      opacity: 0.9,
      transform: [{ scale: 0.99 }],
    },
    actionTileIconWrap: {
      alignItems: 'center',
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F0EAFE',
      borderRadius: radius.max,
      height: 30,
      justifyContent: 'center',
      marginBottom: 3,
      width: 30,
    },
    actionTileIconWrapSelected: {
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    actionTileLabel: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 8,
      lineHeight: 10,
      textAlign: 'center',
    },
    actionTileLabelSelected: {
      color: colors.white,
    },
    actionPanel: {
      backgroundColor: isDark ? colors.surfaceAlt : colors.white,
      borderColor: colors.border,
      borderRadius: radius.xl,
      borderWidth: 1,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.m,
    },
    actionPanelHeader: {
      marginBottom: spacing.m,
    },
    actionPanelTitle: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 15,
      marginBottom: 6,
    },
    actionPanelDescription: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
    },
    actionInfoBox: {
      alignItems: 'flex-start',
      backgroundColor: isDark ? 'rgba(105, 84, 255, 0.12)' : 'rgba(111, 85, 255, 0.08)',
      borderColor: isDark ? 'rgba(120, 104, 255, 0.28)' : 'rgba(111, 85, 255, 0.14)',
      borderRadius: radius.l,
      borderWidth: 1,
      flexDirection: 'row',
      marginBottom: spacing.m,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
    },
    actionInfoText: {
      color: colors.body,
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      marginLeft: spacing.s,
    },
    actionSuccess: {
      color: colors.success,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginBottom: spacing.s,
    },
    actionError: {
      color: colors.danger,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginBottom: spacing.s,
    },
    controlCard: {
      marginBottom: spacing.l,
    },
    controlHint: {
      color: colors.muted,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginBottom: spacing.m,
    },
    switchGroup: {
      borderTopColor: isDark ? colors.border : '#E5ECE8',
      borderTopWidth: 1,
      paddingTop: spacing.m,
      gap: spacing.s,
    },
    switchRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    switchLabel: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
    },
    controlSuccess: {
      color: colors.success,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginTop: spacing.s,
    },
    controlError: {
      color: colors.danger,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginTop: spacing.s,
    },
    revealError: {
      color: colors.danger,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginBottom: spacing.m,
    },
    summaryCard: {
      marginBottom: spacing.l,
    },
    row: {
      borderBottomColor: isDark ? colors.border : '#E5ECE8',
      borderBottomWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
      paddingBottom: spacing.m,
    },
    rowLast: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    key: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
    },
    val: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 13,
      maxWidth: '58%',
      textAlign: 'right',
    },
    txCard: {
      marginBottom: spacing.l,
    },
    txHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
    },
    linkText: {
      color: colors.primary,
      fontFamily: fonts.bold,
      fontSize: 12,
    },
    emptyText: {
      color: colors.muted,
      fontFamily: fonts.regular,
      fontSize: 12,
    },
    txRow: {
      alignItems: 'center',
      borderBottomColor: isDark ? colors.border : '#E5ECE8',
      borderBottomWidth: 1,
      flexDirection: 'row',
      marginBottom: spacing.s,
      paddingBottom: spacing.s,
    },
    txRowLast: {
      borderBottomWidth: 0,
      marginBottom: 0,
      paddingBottom: 0,
    },
    txIconWrap: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : '#EAF4EE',
      borderRadius: radius.m,
      height: 34,
      justifyContent: 'center',
      marginRight: spacing.s,
      width: 34,
    },
    txIconCredit: {
      backgroundColor: isDark ? 'rgba(53, 200, 138, 0.14)' : '#E8FAF1',
    },
    txMeta: {
      flex: 1,
    },
    txMerchant: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 13,
      textTransform: 'capitalize',
    },
    txTime: {
      color: colors.muted,
      fontFamily: fonts.regular,
      fontSize: 11,
      marginTop: 1,
    },
    txAmount: {
      color: colors.primary,
      fontFamily: fonts.bold,
      fontSize: 12,
    },
    txAmountCredit: {
      color: colors.success,
    },
  });
