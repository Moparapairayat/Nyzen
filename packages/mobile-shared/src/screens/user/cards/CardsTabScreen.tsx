import React, { useMemo, useState } from 'react';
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
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon, AppIconName } from '../../../components/ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { CurrencyCode, formatCurrencyAmount } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { VirtualCardView } from '../virtual-cards/components/VirtualCardView';
import { CardPreviewTheme } from '../virtual-cards/components/cardTheme';
import { useTabBarSpace } from '../dashboard/tabBarSpace';
import { type Card, cardsFrom, cardsQueryOptions, refreshCardData } from '../virtual-cards/cardData';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type TabCard = {
  id: string;
  theme: CardPreviewTheme;
  cardId: string;
  name: string;
  holderName: string;
  last4: string;
  balance: number;
  currency: string;
  brand: 'VISA' | 'MASTERCARD';
  kind: string;
  validFrom: string;
  validThru: string;
  frozen: boolean;
};

type CardActivity = {
  id: string;
  merchant: string;
  note: string;
  amount: number;
  currency: string;
  incoming: boolean;
  createdAt: string;
  raw: any;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toTabCard(card: Card): TabCard {
  return {
    id: card.id,
    theme: card.theme as CardPreviewTheme,
    cardId: card.cardId,
    name: card.name,
    holderName: card.holderName,
    last4: card.last4,
    balance: card.balance,
    currency: card.currency,
    kind: card.kind,
    brand: card.brand === 'mastercard' ? 'MASTERCARD' : 'VISA',
    validFrom: card.validFrom,
    validThru: card.validThru,
    frozen: card.frozen,
  };
}

function toActivity(raw: any, index: number): CardActivity {
  return {
    id: String(raw?.id ?? raw?.transaction_id ?? `card-tx-${index}`),
    merchant: String(raw?.merchant ?? raw?.description ?? 'Card activity').trim() || 'Card activity',
    note: String(raw?.note ?? raw?.type ?? '').trim(),
    amount: Math.abs(Number(raw?.amount ?? 0)) || 0,
    currency: String(raw?.currency ?? 'USD').toUpperCase(),
    incoming: String(raw?.direction ?? '').toLowerCase() === 'credit',
    createdAt: String(raw?.created_at ?? ''),
    raw,
  };
}

function shortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

function humanize(value: string): string {
  const text = value.replace(/[_-]+/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

export function CardsTabScreen() {
  const tabBarSpace = useTabBarSpace();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { width: viewportWidth } = useWindowDimensions();
  const sessionUserId = String(session?.user?.id ?? 'guest');

  const cardWidth = Math.min(viewportWidth - spacing.m * 2, 400);
  const cardHeight = Math.round(cardWidth * 0.62);
  const snapInterval = cardWidth + spacing.s + 4;

  const [activeIndex, setActiveIndex] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [freezeBusy, setFreezeBusy] = useState(false);

  const cardsQuery = useQuery(cardsQueryOptions(sessionUserId));
  const cards: TabCard[] = useMemo(() => cardsFrom(cardsQuery.data).map(toTabCard), [cardsQuery.data]);

  const selected = cards[Math.min(activeIndex, Math.max(cards.length - 1, 0))];

  const activityQuery = useQuery({
    queryKey: ['cards-tab-activity', sessionUserId, selected?.cardId ?? 'none'],
    queryFn: () => userService.getVirtualCardTransactions({ card_id: selected?.cardId, page: 1, limit: 5 }),
    enabled: Boolean(selected?.cardId),
    // Another card's payments must not stand in while this card's load.
    placeholderData: undefined,
  });
  const activity = useMemo(
    () =>
      (Array.isArray(activityQuery.data?.transactions) ? activityQuery.data.transactions : [])
        .slice(0, 5)
        .map(toActivity),
    [activityQuery.data?.transactions],
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([cardsQuery.refetch(), selected ? activityQuery.refetch() : Promise.resolve()]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const onCarouselScroll = (offsetX: number) => {
    const index = Math.round(offsetX / snapInterval);
    if (index !== activeIndex) setActiveIndex(Math.max(0, Math.min(index, cards.length - 1)));
  };

  const toggleFreeze = () => {
    if (!selected || freezeBusy) return;
    const willFreeze = !selected.frozen;
    Alert.alert(
      willFreeze ? 'Freeze this card?' : 'Unfreeze this card?',
      willFreeze
        ? `Payments with the card ending ${selected.last4} will be declined until you unfreeze it.`
        : `The card ending ${selected.last4} will work again straight away.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: willFreeze ? 'Freeze' : 'Unfreeze',
          style: willFreeze ? 'destructive' : 'default',
          onPress: async () => {
            setFreezeBusy(true);
            try {
              await userService.updateVirtualCardControls(selected.cardId, { freeze: willFreeze });
              refreshCardData(queryClient);
            } catch (error) {
              Alert.alert('Could not update the card', extractApiErrorMessage(error, 'Please try again.'));
            } finally {
              setFreezeBusy(false);
            }
          },
        },
      ],
    );
  };

  const openCard = (action?: 'fund' | 'withdraw' | 'reveal') => {
    if (!selected) return;
    navigation.navigate('SingleCardsScreen', { cardId: selected.cardId, action });
  };

  const actions: Array<{ key: string; label: string; icon: AppIconName; onPress: () => void; busy?: boolean }> = [
    { key: 'fund', label: 'Add funds', icon: 'addMoney', onPress: () => openCard('fund') },
    { key: 'withdraw', label: 'Withdraw', icon: 'incoming', onPress: () => openCard('withdraw') },
    {
      key: 'freeze',
      label: selected?.frozen ? 'Unfreeze' : 'Freeze',
      icon: selected?.frozen ? 'lockOpen' : 'snow',
      onPress: toggleFreeze,
      busy: freezeBusy,
    },
    { key: 'reveal', label: 'Card details', icon: 'eye', onPress: () => openCard('reveal') },
    {
      key: 'history',
      label: 'Transactions',
      icon: 'history',
      onPress: () =>
        selected &&
        navigation.navigate('CardTransactionHistoryScreen', { cardId: selected.cardId, cardName: selected.name }),
    },
    {
      key: 'manage',
      label: 'Manage',
      icon: 'settings',
      onPress: () => selected && navigation.navigate('CardSettingsScreen', { cardId: selected.cardId }),
    },
    { key: 'new', label: 'New card', icon: 'card', onPress: () => navigation.navigate('VirtualCardsScreen') },
  ];

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Cards</Text>
            <Text style={styles.subtitle}>Spend worldwide, in any currency</Text>
          </View>
        </View>

        {cardsQuery.isLoading ? (
          <View style={[styles.cardSkeleton, { width: cardWidth, height: cardHeight }]} />
        ) : cards.length ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={snapInterval}
              decelerationRate="fast"
              contentContainerStyle={styles.carousel}
              style={styles.bleed}
              onMomentumScrollEnd={(event) => onCarouselScroll(event.nativeEvent.contentOffset.x)}
            >
              {cards.map((card, index) => (
                <Pressable
                  key={card.id || `card-${index}`}
                  onPress={() => navigation.navigate('SingleCardsScreen', { cardId: card.cardId })}
                  accessibilityRole="button"
                  accessibilityLabel={`${card.brand === 'VISA' ? 'Visa' : 'Mastercard'} card ending ${card.last4}${card.frozen ? ', frozen' : ''}`}
                >
                  <View style={{ width: cardWidth, height: cardHeight }}>
                    <VirtualCardView
                      holderName={card.holderName}
                      last4={card.last4}
                      balance={formatCurrencyAmount(card.balance, card.currency as CurrencyCode)}
                      validFrom={card.validFrom}
                      validThru={card.validThru}
                      brand={card.brand}
                      kind={card.kind}
                      width={cardWidth}
                      height={cardHeight}
                      palette={card.theme}
                    />
                    {/* A frozen card is shown the same way here as on the card's own screen. */}
                    {card.frozen ? (
                      <View pointerEvents="none" style={styles.frozenVeil}>
                        <View style={styles.frozenChip}>
                          <AppIcon name="snow" size={16} color={colors.info} weight="bold" />
                          <Text style={styles.frozenText}>Frozen</Text>
                        </View>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </ScrollView>

            {cards.length > 1 ? (
              <View style={styles.dots}>
                {cards.map((card, index) => (
                  <View
                    key={card.id || `dot-${index}`}
                    style={[styles.dot, index === activeIndex && styles.dotActive]}
                  />
                ))}
              </View>
            ) : null}

            {selected ? (
              <View style={styles.summary}>
                <View style={styles.summaryText}>
                  <Text style={styles.summaryLabel} numberOfLines={1}>
                    {selected.name} · •••• {selected.last4}
                  </Text>
                  <Text style={styles.summaryValue}>
                    {formatCurrencyAmount(selected.balance, selected.currency as CurrencyCode)}
                  </Text>
                </View>
                <View style={[styles.statusChip, selected.frozen ? styles.statusFrozen : styles.statusActive]}>
                  <View
                    style={[styles.statusDot, { backgroundColor: selected.frozen ? colors.info : colors.success }]}
                  />
                  <Text style={[styles.statusText, { color: selected.frozen ? colors.info : colors.success }]}>
                    {selected.frozen ? 'Frozen' : 'Active'}
                  </Text>
                </View>
              </View>
            ) : null}

            <Text style={styles.sectionTitle}>Quick actions</Text>
            <View style={styles.actionsGrid}>
              {actions.map((action) => (
                <Pressable
                  key={action.key}
                  style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
                  onPress={action.onPress}
                  disabled={action.busy}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                >
                  <View style={[styles.actionIcon, action.key === 'freeze' && selected?.frozen && styles.actionIconOn]}>
                    {action.busy ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <AppIcon name={action.icon} size={24} color={colors.primary} />
                    )}
                  </View>
                  <Text style={styles.actionLabel} numberOfLines={1}>
                    {action.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : (
          <LinearGradient
            colors={['#062B27', '#00695D', '#14A58E']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.emptyHero}
          >
            <View style={styles.emptyIcon}>
              <AppIcon name="card" size={34} color={colors.white} duotoneOpacity={0.3} />
            </View>
            <Text style={styles.emptyTitle}>Get your first NyZen card</Text>
            <Text style={styles.emptyText}>A virtual card ready in minutes. Pay online anywhere in the world.</Text>
            {['Spend in any currency', 'Freeze and unfreeze instantly', 'Set your own limits'].map((line) => (
              <View key={line} style={styles.benefitRow}>
                <AppIcon name="checkCircle" size={16} color={colors.accent} weight="fill" />
                <Text style={styles.benefitText}>{line}</Text>
              </View>
            ))}
            <Pressable
              style={({ pressed }) => [styles.emptyButton, pressed && styles.pressed]}
              onPress={() => navigation.navigate('VirtualCardsScreen')}
              accessibilityRole="button"
              accessibilityLabel="Get a card"
            >
              <Text style={styles.emptyButtonText}>Get a card</Text>
              <AppIcon name="arrowRight" size={16} color="#0E1B1F" weight="bold" />
            </Pressable>
          </LinearGradient>
        )}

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
            <Text style={styles.physicalSubtitle}>Tap to pay in shops and withdraw cash at ATMs worldwide.</Text>
          </View>
          <View style={styles.physicalArt}>
            <AppIcon name="card" size={30} color={colors.accent} weight="duotone" duotoneOpacity={0.3} />
          </View>
        </LinearGradient>

        {selected ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>Recent card activity</Text>
              <Pressable
                style={styles.seeAll}
                onPress={() =>
                  navigation.navigate('CardTransactionHistoryScreen', {
                    cardId: selected.cardId,
                    cardName: selected.name,
                  })
                }
                accessibilityRole="button"
                accessibilityLabel="See all card transactions"
                hitSlop={10}
              >
                <Text style={styles.seeAllText}>See all</Text>
                <AppIcon name="chevronRight" size={14} color={colors.body} weight="bold" />
              </Pressable>
            </View>
            {activityQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} style={styles.activityLoader} />
            ) : activity.length ? (
              activity.map((item) => (
                <Pressable
                  key={item.id}
                  style={({ pressed }) => [styles.activityRow, pressed && styles.pressed]}
                  onPress={() =>
                    navigation.navigate('VirtualCardTransactionDetailsScreen', {
                      transactionId: item.id,
                      cardId: selected?.cardId,
                      transaction: {
                        ...item.raw,
                        merchant: item.merchant,
                        time: item.createdAt,
                        currency: item.currency,
                        amount: item.incoming ? item.amount : -item.amount,
                      },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${item.merchant}, ${item.incoming ? 'received' : 'paid'} ${item.amount}`}
                >
                  <UserAvatar name={item.merchant} size={44} imageSize={44} preferInitials />
                  <View style={styles.activityText}>
                    <Text style={styles.activityTitle} numberOfLines={1}>
                      {item.merchant}
                    </Text>
                    <Text style={styles.activitySubtitle} numberOfLines={1}>
                      {[humanize(item.note), shortDate(item.createdAt)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Text style={[styles.activityAmount, { color: item.incoming ? colors.success : colors.text }]}>
                    {item.incoming ? '+' : '−'}
                    {formatCurrencyAmount(item.amount, item.currency as CurrencyCode)}
                  </Text>
                </Pressable>
              ))
            ) : (
              <Text style={styles.emptyActivity}>No payments with this card yet.</Text>
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.m,
      // Clears the Scan QR button that rises above the tab bar.
      paddingBottom: spacing.xxl * 2,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.m + 4,
    },
    title: {
      fontSize: 26,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    bleed: {
      marginHorizontal: -spacing.m,
    },
    carousel: {
      paddingHorizontal: spacing.m,
      gap: spacing.s + 4,
    },
    cardSkeleton: {
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : colors.border,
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
    dots: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 6,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.border,
    },
    dotActive: {
      width: 18,
      backgroundColor: colors.primary,
    },
    summary: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    summaryText: {
      flex: 1,
      marginRight: spacing.s,
    },
    summaryLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    summaryValue: {
      marginTop: 2,
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: 6,
      borderRadius: radius.max,
    },
    statusActive: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E6F6EA',
    },
    statusFrozen: {
      backgroundColor: isDark ? 'rgba(96,165,250,0.16)' : '#E3ECFF',
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    statusText: {
      fontSize: 12,
      fontFamily: fonts.bold,
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sectionTitleInline: {
      marginTop: 0,
      marginBottom: 0,
    },
    sectionRow: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    seeAll: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    seeAllText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    actionsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      rowGap: spacing.m,
      paddingVertical: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    actionItem: {
      width: '25%',
      alignItems: 'center',
    },
    actionIcon: {
      width: 52,
      height: 52,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    actionIconOn: {
      backgroundColor: isDark ? 'rgba(96,165,250,0.18)' : '#DCE7FF',
    },
    actionLabel: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    emptyHero: {
      borderRadius: radius.xl + 4,
      padding: spacing.l - 4,
    },
    emptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.12)',
      marginBottom: spacing.m,
    },
    emptyTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    emptyText: {
      marginTop: 6,
      marginBottom: spacing.m,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.8)',
    },
    benefitRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    benefitText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.white,
    },
    emptyButton: {
      marginTop: spacing.s + 4,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 44,
      paddingHorizontal: spacing.m + 4,
      borderRadius: radius.max,
      backgroundColor: colors.accent,
    },
    emptyButtonText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: '#0E1B1F',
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
      paddingHorizontal: spacing.s,
      paddingVertical: 2,
      borderRadius: radius.max,
      backgroundColor: 'rgba(232,182,90,0.2)',
      marginBottom: spacing.s,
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
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    physicalArt: {
      width: 60,
      height: 60,
      borderRadius: 30,
      marginLeft: spacing.s,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.08)',
    },
    activityLoader: {
      marginVertical: spacing.l,
    },
    activityRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    activityText: {
      flex: 1,
      gap: 3,
    },
    activityTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    activitySubtitle: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    activityAmount: {
      fontSize: 15,
      fontFamily: fonts.bold,
    },
    emptyActivity: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
  });
