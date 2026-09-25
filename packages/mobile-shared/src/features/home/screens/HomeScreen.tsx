import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { CardFace, CardFaceName } from '../../../ui/CardFace';
import { faceForTheme } from '../../cards/components/cardTheme';
import { useAuth } from '../../../app/providers/AuthProvider';
import { UserAvatar, fonts, radius, spacing } from '../../../ui';
import {
  CurrencyCode,
  applyCurrency,
  formatCurrencyAmount,
  getCurrencySnapshot,
  subscribeCurrency,
} from '../../../lib/money/currencyStore';
import {
  HistoryTransaction,
  buildTransactionRouteParams,
  mapHistoryTransaction,
} from '../../transactions/screens/TransactionHistoryScreen';
import { TransactionRow } from '../../transactions/components/TransactionRow';
import { SetupChecklist } from '../components/SetupChecklist';
import { AccountReadyBanner } from '../../accounts/components/AccountReadyBanner';
import { HomeActionGlyph, type HomeActionGlyphName } from '../components/HomeActionGlyph';
import { GetPaidSheet } from '../components/GetPaidSheet';
import {
  HERO_RIBBONS_FAN_HEIGHT,
  HERO_RIBBONS_FAN_REACH,
  HERO_RIBBONS_PIVOT_OUTSIDE,
  HERO_RIBBONS_PIVOT_Y,
  HeroRibbons,
} from '../components/HeroRibbons';
import { homeApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import { useTheme } from '../../../lib/hooks/useTheme';
import { useTabBarSpace } from '../tabBarSpace';
import { type Card, cardsFrom, cardsQueryOptions } from '../../cards/cardData';

type Contact = {
  key: string;
  name: string;
  username?: string;
  mobile?: string;
  avatarUrl?: string;
  countryCode?: string;
};

type HomeCard = {
  id: string;
  cardId: string;
  face: CardFaceName;
  last4: string;
  balance: number;
  currency: string;
  brand: 'visa' | 'mastercard';
  kind: 'Virtual' | 'Physical';
  frozen: boolean;
};

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const SUPPORTED_CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'BDT'];

// The hero ribbons fill the free space on the right: under the currency chips, above the
// action buttons and clear of the eye beside the balance, keeping these gaps.
const RIBBON_GAP = 6;
const RIBBON_TOP_GAP = 8;
const RIBBON_EYE_GAP = 14;
const RIBBON_MAX_SIZE = 1.2;

// Card faces cycle through these so several cards stay easy to tell apart.
const CARD_TILE = { width: 164, height: 104 };
const PROMO_GRADIENT = ['#062B27', '#00695D', '#14A58E'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Flag emoji for an ISO country code ("US") — regional indicator letters. */
function flagEmoji(countryCode?: string): string {
  const code = String(countryCode ?? '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((char) => 127397 + char.charCodeAt(0)));
}

// ISO 4217 codes start with the issuing country's code (EUR → EU).
const flagForCurrency = (currency: string) => flagEmoji(currency.slice(0, 2));

function parseDate(value?: string): Date | null {
  if (!value) return null;
  const date = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
}

function dayLabel(date: Date | null): string {
  if (!date) return 'Earlier';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

function toHomeCard(card: Card): HomeCard {
  return {
    id: card.id,
    cardId: card.cardId,
    face: faceForTheme(card.theme),
    last4: card.last4,
    balance: card.balance,
    currency: card.currency,
    brand: card.brand,
    kind: card.formFactor,
    frozen: card.frozen,
  };
}

/** Mastercard's two overlapping circles, drawn rather than shipped as an image. */
function MastercardMark() {
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#EB001B' }} />
      <View
        style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#F79E1B', marginLeft: -7, opacity: 0.92 }}
      />
    </View>
  );
}

export function HomeScreen() {
  const tabBarSpace = useTabBarSpace();
  const { session } = useAuth();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const sessionUserId = String(session?.user?.id ?? 'guest');
  const activeCurrency = useSyncExternalStore(subscribeCurrency, getCurrencySnapshot, getCurrencySnapshot);
  // The header is dark in both themes, so the status bar icons stay light
  // while Home is on screen. Mounted last, it wins over the app-wide setting.
  const isFocused = useIsFocused();

  const [showBalance, setShowBalance] = useState(true);
  const [getPaidOpen, setGetPaidOpen] = useState(false);
  // Where the action buttons start, so the ribbons can sit just above them on any phone.
  const [actionsTop, setActionsTop] = useState<number | null>(null);
  const [chipsBottom, setChipsBottom] = useState<number | null>(null);
  const [balanceRowX, setBalanceRowX] = useState(0);
  const [eyeRight, setEyeRight] = useState<number | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const {
    data: dashboardData,
    isLoading: isDashboardLoading,
    refetch: refetchDashboard,
  } = useQuery({
    queryKey: ['dashboard', sessionUserId],
    queryFn: () => homeApi.getDashboard(),
  });
  const {
    data: walletSummaryData,
    isLoading: isSummaryLoading,
    refetch: refetchWalletSummary,
  } = useQuery({
    queryKey: ['wallet-summary', sessionUserId, activeCurrency],
    queryFn: () => walletApi.getWalletSummary(),
  });
  const {
    data: cardsData,
    isLoading: isCardsLoading,
    refetch: refetchCards,
  } = useQuery(cardsQueryOptions(sessionUserId));
  const {
    data: recipientsData,
    isLoading: isContactsLoading,
    refetch: refetchContacts,
  } = useQuery({
    queryKey: ['home-recent-recipients', sessionUserId],
    queryFn: () => walletApi.getWalletRecentRecipients({ limit: 10 }),
  });
  const {
    data: recentTransactionsData,
    isLoading: isRecentLoading,
    refetch: refetchRecent,
  } = useQuery({
    queryKey: ['home-recent-transactions', sessionUserId, activeCurrency],
    queryFn: () => walletApi.getWalletTransactions({ page: 1, limit: 5 }),
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchDashboard(),
        refetchWalletSummary(),
        refetchCards(),
        refetchContacts(),
        refetchRecent(),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const user = dashboardData?.user ?? session?.user;
  const displayName =
    [dashboardData?.user?.firstname, dashboardData?.user?.lastname].filter(Boolean).join(' ') ||
    session?.user?.name ||
    'Guest User';
  const firstName = String(dashboardData?.user?.firstname ?? displayName.split(' ')[0] ?? '').trim();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const username = String(user?.username ?? '')
    .trim()
    .replace(/^@+/, '');
  const accountHandle = username ? `@${username}` : '';

  const walletBalanceValue = Number(
    walletSummaryData?.wallet?.available_balance ?? dashboardData?.user?.balance ?? session?.user?.balance ?? 0,
  );
  const walletBalance = formatCurrencyAmount(walletBalanceValue, activeCurrency);
  // About as wide as the amount it covers, so the eye beside it barely moves.
  const hiddenBalance = '•'.repeat(Math.min(10, Math.max(5, walletBalance.replace(/\D/g, '').length)));
  // Every currency balance valued in the selected one; shown when the user
  // holds more than one currency.
  const totalBalanceValue = Number(walletSummaryData?.total_balance ?? walletBalanceValue) || 0;
  const heldCurrencies = Array.isArray(walletSummaryData?.wallets)
    ? walletSummaryData.wallets.filter((row: any) => Number(row?.available_balance ?? 0) > 0).length
    : 0;
  const isBalanceLoading = (isDashboardLoading || isSummaryLoading) && !walletSummaryData && !dashboardData;

  // One balance shown in the currency the user picks; the chips switch it.
  const currencyOptions = useMemo(() => {
    const fromApi = [
      ...(Array.isArray(walletSummaryData?.wallets) ? walletSummaryData.wallets : []),
      ...(Array.isArray(walletSummaryData?.supported_currencies) ? walletSummaryData.supported_currencies : []),
    ]
      .map((item: any) =>
        String(item?.currency ?? item?.code ?? item ?? '')
          .trim()
          .toUpperCase(),
      )
      .filter((code: string): code is CurrencyCode => SUPPORTED_CURRENCIES.includes(code as CurrencyCode));
    const list = [...new Set<CurrencyCode>([activeCurrency, ...fromApi, ...SUPPORTED_CURRENCIES])];
    return SUPPORTED_CURRENCIES.filter((code) => list.includes(code));
  }, [walletSummaryData?.wallets, walletSummaryData?.supported_currencies, activeCurrency]);

  const cards: HomeCard[] = useMemo(() => {
    return cardsFrom(cardsData).map(toHomeCard);
  }, [cardsData]);

  const contacts: Contact[] = useMemo(() => {
    const rows = Array.isArray(recipientsData?.recipients) ? recipientsData.recipients : [];
    return rows
      .map((row: any, index: number) => {
        const rowUsername = String(row?.username ?? '')
          .trim()
          .replace(/^@+/, '');
        const rowMobile = String(row?.mobile ?? '').trim();
        const name =
          String(row?.display_name ?? row?.name ?? '').trim() || (rowUsername ? `@${rowUsername}` : rowMobile);
        return {
          key: rowUsername || rowMobile || `contact-${index}`,
          name,
          username: rowUsername || undefined,
          mobile: rowMobile || undefined,
          avatarUrl: String(row?.avatar_url ?? '').trim() || undefined,
          countryCode:
            String(row?.country_code ?? '')
              .trim()
              .toUpperCase() || undefined,
        };
      })
      .filter((contact: Contact) => contact.name !== '' && (contact.username || contact.mobile))
      .slice(0, 8);
  }, [recipientsData?.recipients]);

  const recentTransactions = useMemo(
    () =>
      Array.isArray(recentTransactionsData?.transactions)
        ? recentTransactionsData.transactions.slice(0, 5).map(mapHistoryTransaction)
        : [],
    [recentTransactionsData?.transactions],
  );

  const kycValueRaw = dashboardData?.user?.kv ?? session?.user?.kv;
  const hasKycValue = kycValueRaw !== null && kycValueRaw !== undefined && String(kycValueRaw).trim() !== '';
  const kycValue = hasKycValue ? Number(kycValueRaw) : 0;
  const kycStatus: 'required' | 'pending' | 'rejected' | 'approved' =
    kycValue === 1 ? 'approved' : kycValue === 2 ? 'pending' : kycValue === 3 ? 'rejected' : 'required';
  // New accounts see their first steps until all three are done.
  const showSetup = !isDashboardLoading && !isCardsLoading && hasKycValue;
  const kycReason = String(
    dashboardData?.kyc_data?.rejection_reason_i18n?.en ?? dashboardData?.kyc_data?.rejection_reason ?? '',
  ).trim();

  const ribbonSpace =
    actionsTop !== null && chipsBottom !== null ? actionsTop - RIBBON_GAP - chipsBottom - RIBBON_TOP_GAP : 0;
  const ribbonRoom =
    eyeRight !== null ? screenWidth + HERO_RIBBONS_PIVOT_OUTSIDE - (balanceRowX + eyeRight + RIBBON_EYE_GAP) : 0;
  const ribbonFit = Math.min(
    RIBBON_MAX_SIZE,
    ribbonSpace / HERO_RIBBONS_FAN_HEIGHT,
    ribbonRoom / HERO_RIBBONS_FAN_REACH,
  );
  // Too cramped to look like anything: leave it out.
  const ribbonSize = ribbonFit >= 0.55 ? ribbonFit : 0;

  const heroActions: Array<{ key: HomeActionGlyphName; label: string; onPress: () => void }> = [
    { key: 'add', label: 'Add', onPress: () => navigation.navigate('AddMoneyScreen') },
    { key: 'convert', label: 'Convert', onPress: () => navigation.navigate('ConvertScreen', { from: activeCurrency }) },
    { key: 'send', label: 'Send', onPress: () => navigation.navigate('SendMoneyScreen') },
    { key: 'more', label: 'More', onPress: () => openServices() },
  ];

  function openServices() {
    navigation.navigate('AllServicesScreen');
  }

  const sendToContact = (contact: Contact) => {
    const identifier = contact.username ? `@${contact.username}` : (contact.mobile ?? '');
    navigation.navigate('SendMoneyAmountScreen', {
      recipient: {
        name: contact.name,
        phone: contact.mobile ?? identifier,
        identifier,
        username: contact.username,
        avatar_url: contact.avatarUrl,
      },
      recipientIdentifier: identifier,
    });
  };

  let lastDay = '';

  return (
    <View style={styles.screen}>
      {isFocused ? <StatusBar barStyle="light-content" /> : null}
      {/* Keeps the header colour behind an iOS over-scroll bounce. */}
      <View pointerEvents="none" style={[styles.topFill, { backgroundColor: gradients.hero[0] }]} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.white}
            colors={[colors.primary]}
            progressViewOffset={insets.top}
          />
        }
      >
        <LinearGradient
          colors={gradients.hero}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[styles.hero, { paddingTop: insets.top + spacing.m }]}
        >
          {/* Lit jade ribbons on the right, lined up with the header whatever the status bar height. */}
          {ribbonSize ? (
            <HeroRibbons
              size={ribbonSize}
              style={[styles.heroRibbons, { top: (actionsTop ?? 0) - HERO_RIBBONS_PIVOT_Y - RIBBON_GAP }]}
            />
          ) : null}

          <View style={styles.headerRow}>
            <Pressable
              style={styles.profile}
              onPress={() => navigation.navigate('ProfileInformationScreen')}
              accessibilityRole="button"
              accessibilityLabel={`Profile, ${displayName}`}
            >
              <UserAvatar user={user} name={displayName} size={44} imageSize={44} style={styles.avatar} />
              <View style={styles.profileText}>
                <Text style={styles.greeting}>{greeting}</Text>
                <Text style={styles.userName} numberOfLines={1}>
                  {firstName || displayName}
                </Text>
              </View>
            </Pressable>
            <View style={styles.headerActions}>
              <Pressable
                style={styles.headerButton}
                onPress={() => setGetPaidOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Get paid: your QR code and ZenTag"
                hitSlop={6}
              >
                <AppIcon name="qr" size={20} color={colors.white} weight="regular" />
              </Pressable>
              <Pressable
                style={styles.headerButton}
                onPress={() => navigation.navigate('NotificationScreen')}
                accessibilityRole="button"
                accessibilityLabel="Notifications"
                hitSlop={6}
              >
                <AppIcon name="bell" size={20} color={colors.white} weight="regular" />
              </Pressable>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            onLayout={(event) => setChipsBottom(event.nativeEvent.layout.y + event.nativeEvent.layout.height)}
            style={styles.currencyScroller}
            contentContainerStyle={styles.currencyRow}
          >
            {currencyOptions.map((code) => {
              const selected = code === activeCurrency;
              return (
                <Pressable
                  key={code}
                  style={[styles.currencyChip, selected && styles.currencyChipActive]}
                  onPress={() => {
                    if (!selected) void applyCurrency(code);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Show balance in ${code}`}
                >
                  <Text style={styles.currencyFlag}>{flagForCurrency(code)}</Text>
                  <Text style={[styles.currencyChipText, selected && styles.currencyChipTextActive]}>{code}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={styles.balanceLabel}>{activeCurrency} balance</Text>
          <View style={styles.balanceRow} onLayout={(event) => setBalanceRowX(event.nativeEvent.layout.x)}>
            {isBalanceLoading ? (
              <View style={styles.balanceSkeleton} />
            ) : (
              <Text
                style={styles.balanceValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                accessibilityLabel={showBalance ? `Balance ${walletBalance}` : 'Balance hidden'}
              >
                {showBalance ? walletBalance : hiddenBalance}
              </Text>
            )}
            {/* Right beside the amount, so it's clear what it hides. */}
            <Pressable
              onPress={() => setShowBalance((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={showBalance ? 'Hide balance' : 'Show balance'}
              hitSlop={12}
              onLayout={(event) => setEyeRight(event.nativeEvent.layout.x + event.nativeEvent.layout.width)}
              style={({ pressed }) => [styles.eyeButton, pressed && styles.pressed]}
            >
              <AppIcon name={showBalance ? 'eye' : 'eyeOff'} size={20} color="rgba(255,255,255,0.8)" weight="regular" />
            </Pressable>
          </View>

          {heldCurrencies > 1 && showBalance ? (
            <Text style={styles.totalText}>
              ≈ {formatCurrencyAmount(totalBalanceValue, activeCurrency)} in all currencies
            </Text>
          ) : null}

          <View style={styles.actionsRow} onLayout={(event) => setActionsTop(event.nativeEvent.layout.y)}>
            {heroActions.map((action) => (
              <Pressable
                key={action.key}
                style={styles.action}
                onPress={action.onPress}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                hitSlop={6}
              >
                {({ pressed }) => (
                  <>
                    <View style={[styles.actionCircle, pressed && styles.actionCirclePressed]}>
                      <HomeActionGlyph name={action.key} color={colors.white} />
                    </View>
                    <Text style={styles.actionLabel} numberOfLines={1}>
                      {action.label}
                    </Text>
                  </>
                )}
              </Pressable>
            ))}
          </View>

          <View style={styles.sheetHandle} />
        </LinearGradient>

        <View style={[styles.sheet, { paddingBottom: tabBarSpace }]}>
          {showSetup ? (
            <SetupChecklist
              kyc={kycStatus}
              kycReason={kycReason}
              hasMoney={totalBalanceValue > 0 || recentTransactions.length > 0}
              hasCard={cards.length > 0}
              onVerify={() => navigation.navigate('KycScreen')}
              onAddMoney={() => navigation.navigate('AddMoneyScreen')}
              onGetCard={() => navigation.navigate('VirtualCardsScreen')}
            />
          ) : null}

          <AccountReadyBanner />

          {/* Cards */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>My Cards</Text>
            <Pressable
              style={styles.seeAll}
              onPress={() => navigation.navigate('DashboardScreen', { tab: 'Cards', at: Date.now() })}
              accessibilityRole="button"
              accessibilityLabel="See all cards"
              hitSlop={10}
            >
              <Text style={styles.seeAllText}>See all</Text>
              <AppIcon name="chevronRight" size={14} color={colors.body} weight="bold" />
            </Pressable>
          </View>

          {isCardsLoading ? (
            <View style={styles.cardsRow}>
              <View style={[styles.cardTile, styles.skeleton]} />
              <View style={[styles.cardTile, styles.skeleton]} />
            </View>
          ) : cards.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.cardsRow}
              style={styles.bleedRow}
            >
              {cards.map((card, index) => (
                <Pressable
                  key={card.id || `card-${index}`}
                  onPress={() => navigation.navigate('SingleCardsScreen', { cardId: card.cardId })}
                  accessibilityRole="button"
                  accessibilityLabel={`${card.brand === 'visa' ? 'Visa' : 'Mastercard'} ${card.kind.toLowerCase()} card ending ${card.last4}, balance ${formatCurrencyAmount(card.balance, card.currency as CurrencyCode)}${card.frozen ? ', frozen' : ''}`}
                  style={({ pressed }) => [pressed && styles.pressed]}
                >
                  <View style={styles.cardTile}>
                    <CardFace
                      width={CARD_TILE.width}
                      height={CARD_TILE.height}
                      face={card.face}
                      dimmed={card.frozen}
                      compact
                      style={StyleSheet.absoluteFill}
                    />
                    {/* The sunburst fills the right half, so text stays on the left. */}
                    <View style={styles.cardTop}>
                      {card.brand === 'visa' ? <Text style={styles.visaMark}>VISA</Text> : <MastercardMark />}
                    </View>
                    <View>
                      <Text style={styles.cardBalance} numberOfLines={1}>
                        {showBalance ? formatCurrencyAmount(card.balance, card.currency as CurrencyCode) : '••••'}
                      </Text>
                      <View style={styles.cardMetaRow}>
                        <Text style={styles.cardKind}>
                          •• {card.last4} · {card.kind}
                        </Text>
                        {card.frozen ? (
                          <View style={styles.frozenBadge}>
                            <AppIcon name="snow" size={10} color={colors.white} weight="bold" />
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </View>
                </Pressable>
              ))}
              <Pressable
                style={({ pressed }) => [styles.cardTile, styles.addCardTile, pressed && styles.pressed]}
                onPress={() => navigation.navigate('VirtualCardsScreen')}
                accessibilityRole="button"
                accessibilityLabel="Get a new card"
              >
                <View style={styles.addCardIcon}>
                  <AppIcon name="addMoney" size={20} color={colors.primary} weight="bold" />
                </View>
                <Text style={styles.addCardText}>Get a card</Text>
              </Pressable>
            </ScrollView>
          ) : (
            <Pressable
              style={({ pressed }) => [pressed && styles.pressed]}
              onPress={() => navigation.navigate('VirtualCardsScreen')}
              accessibilityRole="button"
              accessibilityLabel="Get your NyZen card"
            >
              <LinearGradient
                colors={PROMO_GRADIENT}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.cardPromo}
              >
                <View style={styles.cardPromoText}>
                  <Text style={styles.cardPromoTitle}>Get your NyZen card</Text>
                  <Text style={styles.cardPromoSubtitle}>
                    A virtual card in minutes. Pay online worldwide in any currency.
                  </Text>
                  <View style={styles.cardPromoButton}>
                    <Text style={styles.cardPromoButtonText}>Get a card</Text>
                    <AppIcon name="arrowRight" size={14} color="#0E1B1F" weight="bold" />
                  </View>
                </View>
                <View style={styles.cardPromoArt}>
                  <AppIcon name="card" size={44} color={colors.white} duotoneOpacity={0.3} />
                </View>
              </LinearGradient>
            </Pressable>
          )}

          {/* Quick transfer */}
          <View style={[styles.sectionHeader, styles.sectionSpacing]}>
            <Text style={styles.sectionTitle}>Quick Transfer</Text>
            <Pressable
              style={styles.seeAll}
              onPress={() => navigation.navigate('SendMoneyScreen')}
              accessibilityRole="button"
              accessibilityLabel="See all contacts"
              hitSlop={10}
            >
              <Text style={styles.seeAllText}>See all</Text>
              <AppIcon name="chevronRight" size={14} color={colors.body} weight="bold" />
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.contactsRow}
            style={styles.bleedRow}
          >
            <Pressable
              style={styles.contactItem}
              onPress={() => navigation.navigate('SendMoneyScreen')}
              accessibilityRole="button"
              accessibilityLabel="Send to someone new"
            >
              <View style={styles.newContact}>
                <AppIcon name="arrowRight" size={22} color={colors.white} weight="bold" />
              </View>
              <Text style={styles.contactName}>New</Text>
            </Pressable>
            {isContactsLoading
              ? [0, 1, 2, 3].map((key) => (
                  <View key={key} style={styles.contactItem}>
                    <View style={[styles.contactSkeleton, styles.skeleton]} />
                  </View>
                ))
              : contacts.map((contact) => {
                  const flag = flagEmoji(contact.countryCode);
                  return (
                    <Pressable
                      key={contact.key}
                      style={styles.contactItem}
                      onPress={() => sendToContact(contact)}
                      accessibilityRole="button"
                      accessibilityLabel={`Send money to ${contact.name}`}
                    >
                      <View>
                        <UserAvatar
                          user={{ avatar: contact.avatarUrl }}
                          name={contact.name}
                          size={52}
                          imageSize={52}
                          preferInitials
                        />
                        {flag ? (
                          <View style={styles.flagBadge}>
                            <Text style={styles.flagBadgeText}>{flag}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.contactName} numberOfLines={1}>
                        {contact.name.split(' ')[0]}
                      </Text>
                    </Pressable>
                  );
                })}
          </ScrollView>

          {/* Transactions */}
          <View style={[styles.sectionHeader, styles.sectionSpacing]}>
            <Text style={styles.sectionTitle}>Transactions</Text>
            <Pressable
              style={styles.seeAll}
              onPress={() => navigation.navigate('TransactionHistoryScreen')}
              accessibilityRole="button"
              accessibilityLabel="See all transactions"
              hitSlop={10}
            >
              <Text style={styles.seeAllText}>See all</Text>
              <AppIcon name="chevronRight" size={14} color={colors.body} weight="bold" />
            </Pressable>
          </View>

          {isRecentLoading ? (
            [0, 1, 2].map((key) => (
              <View key={key} style={styles.txRow}>
                <View style={[styles.txIcon, styles.skeleton]} />
                <View style={styles.txText}>
                  <View style={[styles.skeletonLine, styles.skeleton, { width: '55%' }]} />
                  <View style={[styles.skeletonLine, styles.skeleton, { width: '35%' }]} />
                </View>
              </View>
            ))
          ) : recentTransactions.length ? (
            recentTransactions.map((tx) => {
              const date = parseDate(tx.createdAt);
              const day = dayLabel(date);
              const showDay = day !== lastDay;
              lastDay = day;
              return (
                <View key={tx.id}>
                  {showDay ? <Text style={styles.dayLabel}>{day}</Text> : null}
                  <TransactionRow
                    tx={tx}
                    timeStyle="clock"
                    onPress={() => navigation.navigate(tx.detailScreen, buildTransactionRouteParams(tx))}
                  />
                </View>
              );
            })
          ) : (
            <Text style={styles.emptyText}>No transactions yet. Your activity will show up here.</Text>
          )}
        </View>
      </ScrollView>
      {/* Keeps the light status bar icons readable once the sheet scrolls under them. */}
      <View
        pointerEvents="none"
        style={[styles.statusBarBackdrop, { height: insets.top, backgroundColor: gradients.hero[0] }]}
      />

      <GetPaidSheet
        visible={getPaidOpen}
        onClose={() => setGetPaidOpen(false)}
        user={user as any}
        displayName={displayName}
        handle={accountHandle}
        onRequestAmount={() => {
          setGetPaidOpen(false);
          navigation.navigate('RequestMoneyScreen');
        }}
        onPaymentLink={() => {
          setGetPaidOpen(false);
          navigation.navigate('PaymentLinksScreen');
        }}
        onOpenFullQr={() => {
          setGetPaidOpen(false);
          navigation.navigate('MyQrCodeScreen');
        }}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    topFill: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 320,
    },
    scroll: {
      flex: 1,
    },
    statusBarBackdrop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    scrollContent: {
      flexGrow: 1,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },

    // Header
    hero: {
      paddingHorizontal: spacing.l - 4,
      paddingBottom: spacing.xl + spacing.s,
      overflow: 'hidden',
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    profile: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: spacing.s,
    },
    avatar: {
      borderWidth: 2,
      borderColor: 'rgba(255,255,255,0.35)',
    },
    profileText: {
      marginLeft: spacing.s + 4,
      flexShrink: 1,
    },
    greeting: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    userName: {
      marginTop: 1,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    headerActions: {
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.10)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    currencyScroller: {
      marginTop: spacing.l,
      marginHorizontal: -(spacing.l - 4),
    },
    currencyRow: {
      paddingHorizontal: spacing.l - 4,
      gap: spacing.s,
    },
    currencyChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 36,
      paddingHorizontal: spacing.m - 4,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.10)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
    },
    currencyChipActive: {
      backgroundColor: colors.white,
      borderColor: colors.white,
    },
    currencyFlag: {
      fontSize: 16,
    },
    currencyChipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.85)',
      letterSpacing: 0.3,
    },
    currencyChipTextActive: {
      color: '#0E1B1F',
    },
    heroRibbons: {
      position: 'absolute',
      right: 0,
    },
    balanceLabel: {
      marginTop: spacing.l - 4,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    balanceRow: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
    },
    eyeButton: {
      marginTop: 4,
    },
    balanceValue: {
      flexShrink: 1,
      fontSize: 38,
      fontFamily: fonts.bold,
      color: colors.white,
      letterSpacing: -0.5,
    },
    balanceSkeleton: {
      width: '60%',
      height: 40,
      borderRadius: radius.m,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    totalText: {
      marginTop: spacing.xs,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.7)',
      letterSpacing: 0.2,
    },
    // Glass rings with the label underneath: light, and short on height.
    actionsRow: {
      marginTop: spacing.m + 4,
      flexDirection: 'row',
      justifyContent: 'space-around',
    },
    action: {
      minWidth: 64,
      alignItems: 'center',
      gap: 6,
    },
    actionCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.08)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.34)',
    },
    actionCirclePressed: {
      backgroundColor: 'rgba(255,255,255,0.22)',
      borderColor: 'rgba(255,255,255,0.6)',
    },
    actionLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.92)',
    },
    sheetHandle: {
      alignSelf: 'center',
      marginTop: spacing.l,
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: 'rgba(255,255,255,0.55)',
    },

    // Sheet
    sheet: {
      flex: 1,
      marginTop: -spacing.l,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingTop: spacing.m + 4,
      paddingHorizontal: spacing.m,
    },
    bleedRow: {
      marginHorizontal: -spacing.m,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s + 4,
    },
    sectionSpacing: {
      marginTop: spacing.l,
    },
    sectionTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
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

    // Cards
    cardsRow: {
      flexDirection: 'row',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m,
    },
    cardTile: {
      width: CARD_TILE.width,
      height: CARD_TILE.height,
      borderRadius: radius.l + 2,
      padding: spacing.m - 4,
      justifyContent: 'space-between',
      overflow: 'hidden',
    },
    cardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    visaMark: {
      fontSize: 15,
      fontFamily: fonts.bold,
      fontStyle: 'italic',
      color: colors.white,
      letterSpacing: 0.5,
    },
    cardBalance: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.white,
      textShadowColor: 'rgba(0,0,0,0.35)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 3,
    },
    cardMetaRow: {
      marginTop: 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    cardKind: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    frozenBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.max,
      backgroundColor: 'rgba(96,165,250,0.35)',
    },
    frozenText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    addCardTile: {
      width: 112,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.border,
      backgroundColor: colors.surfaceAlt,
    },
    addCardIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    addCardText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cardPromo: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.xl,
      padding: spacing.m,
      overflow: 'hidden',
    },
    cardPromoText: {
      flex: 1,
    },
    cardPromoTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    cardPromoSubtitle: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.78)',
    },
    cardPromoButton: {
      marginTop: spacing.s + 4,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.m - 2,
      height: 34,
      borderRadius: radius.max,
      backgroundColor: colors.accent,
    },
    cardPromoButtonText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#0E1B1F',
    },
    cardPromoArt: {
      width: 72,
      height: 72,
      borderRadius: 36,
      marginLeft: spacing.s,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.10)',
    },

    // Quick transfer
    contactsRow: {
      flexDirection: 'row',
      gap: spacing.m - 2,
      paddingHorizontal: spacing.m,
    },
    contactItem: {
      width: 58,
      alignItems: 'center',
    },
    newContact: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    contactName: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.body,
      maxWidth: 60,
    },
    contactSkeleton: {
      width: 52,
      height: 52,
      borderRadius: 26,
    },
    flagBadge: {
      position: 'absolute',
      right: -2,
      bottom: -2,
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    flagBadgeText: {
      fontSize: 12,
    },

    // Transactions
    dayLabel: {
      marginTop: spacing.s,
      marginBottom: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    txRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      gap: spacing.s + 4,
    },
    txIcon: {
      width: 44,
      height: 44,
      borderRadius: radius.m + 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    txText: {
      flex: 1,
      gap: 3,
    },
    emptyText: {
      marginTop: spacing.m,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    skeleton: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : colors.border,
    },
    skeletonLine: {
      height: 10,
      borderRadius: 5,
    },

    // Services sheet
  });
