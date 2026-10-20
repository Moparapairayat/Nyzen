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
import { useAuth } from '../../../app/providers/AuthProvider';
import { UserAvatar, fonts, hasAvatarPhoto, radius, spacing } from '../../../ui';
import {
  applyCurrency,
  formatCurrencyAmount,
  getCurrencySnapshot,
  subscribeCurrency,
} from '../../../lib/money/currencyStore';
import { buildTransactionRouteParams, mapHistoryTransaction } from '../../transactions/history';
import { SetupChecklist } from '../components/SetupChecklist';
import { AccountReadyBanner } from '../../accounts/components/AccountReadyBanner';
import { HomeActionGlyph, type HomeActionGlyphName } from '../components/HomeActionGlyph';
import { GetPaidSheet } from '../components/GetPaidSheet';
import { CurrencySheet } from '../components/CurrencySheet';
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
import { CardsStrip, QuickTransferRow, RecentActivity, SectionHeader } from '../components/HomeSections';
import {
  currencyChips,
  greetingEmojiFor,
  greetingFor,
  hiddenBalance,
  kycStatusOf,
  quickContactsFrom,
  sendParamsFor,
  toHomeCard,
  type HomeCard,
} from '../homeData';
import { flagForCurrency } from '../../accounts/accountKit';
import { cardsFrom, cardsQueryOptions } from '../../cards/cardData';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

// The hero ribbons fill the free space on the right: under the header row and above the
// action buttons, keeping these gaps. Their size depends on the phone only, never on the
// amount, so switching currency doesn't make them grow or shrink.
const RIBBON_GAP = 6;
const RIBBON_TOP_GAP = 8;
const RIBBON_MAX_SIZE = 1.2;
/** How far left the ribbons may reach, as a share of the screen width. */
const RIBBON_REACH_FROM = 0.56;
/** When a long amount runs under them, they fade back rather than shrink. */
const RIBBON_FADED = 0.3;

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
  const [headerBottom, setHeaderBottom] = useState<number | null>(null);
  const [currencySheetOpen, setCurrencySheetOpen] = useState(false);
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
    queryFn: () => walletApi.getWalletSummary(activeCurrency),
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
  // The first name as the account has it, from the session until the dashboard arrives: a first
  // name of two words ("Mopara Pair") is never cut to its first word and then grown back.
  const firstName = String(
    dashboardData?.user?.firstname ?? session?.user?.firstname ?? displayName.split(' ')[0] ?? '',
  ).trim();
  const hour = new Date().getHours();
  const greeting = `${greetingFor(hour)} ${greetingEmojiFor(hour)}`;

  const username = String(user?.username ?? '')
    .trim()
    .replace(/^@+/, '');
  const accountHandle = username ? `@${username}` : '';

  const activeWalletRow = Array.isArray(walletSummaryData?.wallets)
    ? walletSummaryData.wallets.find(
        (row: any) => String(row?.currency ?? '').toUpperCase() === activeCurrency,
      )
    : null;

  const walletBalanceValue = Number(
    activeWalletRow?.available_balance ??
      (String(walletSummaryData?.wallet?.currency ?? '').toUpperCase() === activeCurrency
        ? walletSummaryData?.wallet?.available_balance
        : 0),
  );
  const walletBalance = formatCurrencyAmount(walletBalanceValue, activeCurrency);
  // About as wide as the amount it covers, so the eye beside it barely moves.
  const hiddenAmount = hiddenBalance(walletBalance);
  // Every currency balance valued in the selected one; shown when the user
  // holds more than one currency or holds funds in another currency.
  const totalBalanceValue = Number(walletSummaryData?.total_balance ?? walletBalanceValue) || 0;
  const heldCurrencies = Array.isArray(walletSummaryData?.wallets)
    ? walletSummaryData.wallets.filter((row: any) => Number(row?.available_balance ?? 0) > 0).length
    : 0;
  const hasFundsInOtherCurrencies = Array.isArray(walletSummaryData?.wallets)
    ? walletSummaryData.wallets.some(
        (row: any) =>
          String(row?.currency ?? '').toUpperCase() !== activeCurrency &&
          Number(row?.available_balance ?? 0) > 0,
      )
    : false;
  const isBalanceLoading = (isDashboardLoading || isSummaryLoading) && !walletSummaryData && !dashboardData;

  // One balance shown in the currency the user picks, chosen from the wallets sheet.
  const currencyOptions = useMemo(
    () => currencyChips(walletSummaryData, activeCurrency),
    [walletSummaryData, activeCurrency],
  );
  const walletBalances = useMemo(() => {
    const byCode: Record<string, number> = {};
    for (const row of Array.isArray(walletSummaryData?.wallets) ? walletSummaryData.wallets : []) {
      byCode[String(row?.currency ?? '').toUpperCase()] = Number(row?.available_balance ?? 0) || 0;
    }
    return byCode;
  }, [walletSummaryData]);

  const cards: HomeCard[] = useMemo(() => {
    return cardsFrom(cardsData).map(toHomeCard);
  }, [cardsData]);

  const contacts = useMemo(() => quickContactsFrom(recipientsData?.recipients), [recipientsData?.recipients]);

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
  const kycStatus = kycStatusOf(kycValue);
  // New accounts see their first steps until all three are done.
  const showSetup = !isDashboardLoading && !isCardsLoading && hasKycValue;
  const kycReason = String(
    dashboardData?.kyc_data?.rejection_reason_i18n?.en ?? dashboardData?.kyc_data?.rejection_reason ?? '',
  ).trim();

  const ribbonSpace =
    actionsTop !== null && headerBottom !== null ? actionsTop - RIBBON_GAP - headerBottom - RIBBON_TOP_GAP : 0;
  const ribbonRoom = screenWidth + HERO_RIBBONS_PIVOT_OUTSIDE - screenWidth * RIBBON_REACH_FROM;
  const ribbonFit = Math.min(
    RIBBON_MAX_SIZE,
    ribbonSpace / HERO_RIBBONS_FAN_HEIGHT,
    ribbonRoom / HERO_RIBBONS_FAN_REACH,
  );
  // Too cramped to look like anything: leave it out.
  const ribbonSize = ribbonFit >= 0.55 ? ribbonFit : 0;
  const ribbonLeft = screenWidth + HERO_RIBBONS_PIVOT_OUTSIDE - HERO_RIBBONS_FAN_REACH * ribbonSize;
  const ribbonCovered = eyeRight !== null && balanceRowX + eyeRight > ribbonLeft;

  const heroActions: Array<{ key: HomeActionGlyphName; label: string; onPress: () => void }> = [
    { key: 'add', label: 'Add', onPress: () => navigation.navigate('AddMoneyScreen') },
    { key: 'send', label: 'Send', onPress: () => navigation.navigate('SendMoneyScreen') },
    { key: 'request', label: 'Request', onPress: () => navigation.navigate('RequestMoneyScreen') },
    { key: 'more', label: 'More', onPress: () => openServices() },
  ];

  function openServices() {
    navigation.navigate('AllServicesScreen');
  }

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
            progressBackgroundColor={colors.surface}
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
              style={[
                styles.heroRibbons,
                { top: (actionsTop ?? 0) - HERO_RIBBONS_PIVOT_Y - RIBBON_GAP, opacity: ribbonCovered ? RIBBON_FADED : 1 },
              ]}
            />
          ) : null}

          <View
            style={styles.headerRow}
            onLayout={(event) => setHeaderBottom(event.nativeEvent.layout.y + event.nativeEvent.layout.height)}
          >
            <Pressable
              style={styles.profile}
              onPress={() => navigation.navigate('ProfileInformationScreen')}
              accessibilityRole="button"
              accessibilityLabel={`Profile, ${displayName}`}
            >
              <UserAvatar user={user} name={displayName} size={44} imageSize={44} style={styles.avatar} self />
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

          {/* The balance names its wallet; tapping it opens every wallet to switch between. */}
          <Pressable
            onPress={() => setCurrencySheetOpen(true)}
            style={({ pressed }) => [styles.walletPicker, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${activeCurrency} balance. Change wallet`}
            hitSlop={8}
          >
            <Text style={styles.walletFlag}>{flagForCurrency(activeCurrency)}</Text>
            <Text style={styles.balanceLabel}>{activeCurrency} balance</Text>
            <AppIcon name="chevronDown" size={14} color="rgba(255,255,255,0.8)" weight="bold" />
          </Pressable>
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
                {showBalance ? walletBalance : hiddenAmount}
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

          {/* Kept while the balance is hidden, dotted out, so the hero (and the fan sized to it)
              stays the same height. */}
          {heldCurrencies > 1 || hasFundsInOtherCurrencies ? (
            <Text style={styles.totalText}>
              ≈ {showBalance ? formatCurrencyAmount(totalBalanceValue, activeCurrency) : '•••••'} total across all
              wallets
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
              hasPhoto={hasAvatarPhoto(user)}
              onVerify={() => navigation.navigate('KycScreen')}
              onAddMoney={() => navigation.navigate('AddMoneyScreen')}
              onGetCard={() => navigation.navigate('VirtualCardsScreen')}
              onAddPhoto={() => navigation.navigate('ProfileEditScreen', { pickPhoto: true })}
            />
          ) : null}

          <AccountReadyBanner />

          <SectionHeader
            title="My Cards"
            seeAllLabel="See all cards"
            onSeeAll={() => navigation.navigate('DashboardScreen', { tab: 'Cards', at: Date.now() })}
          />
          <CardsStrip
            cards={cards}
            loading={isCardsLoading}
            showBalance={showBalance}
            onOpen={(card) => navigation.navigate('SingleCardsScreen', { cardId: card.cardId })}
            onGetCard={() => navigation.navigate('VirtualCardsScreen')}
          />

          <SectionHeader
            spaced
            title="Quick Transfer"
            seeAllLabel="See all contacts"
            onSeeAll={() => navigation.navigate('SendMoneyScreen')}
          />
          <QuickTransferRow
            contacts={contacts}
            loading={isContactsLoading}
            onNew={() => navigation.navigate('SendMoneyScreen')}
            onPick={(contact) => navigation.navigate('SendMoneyAmountScreen', sendParamsFor(contact))}
          />

          <SectionHeader
            spaced
            title="Transactions"
            seeAllLabel="See all transactions"
            onSeeAll={() => navigation.navigate('TransactionHistoryScreen')}
          />
          <RecentActivity
            transactions={recentTransactions}
            loading={isRecentLoading}
            onOpen={(tx) => navigation.navigate(tx.detailScreen, buildTransactionRouteParams(tx))}
          />
        </View>
      </ScrollView>
      {/* Keeps the light status bar icons readable once the sheet scrolls under them. */}
      <View
        pointerEvents="none"
        style={[styles.statusBarBackdrop, { height: insets.top, backgroundColor: gradients.hero[0] }]}
      />

      <CurrencySheet
        visible={currencySheetOpen}
        onClose={() => setCurrencySheetOpen(false)}
        currencies={currencyOptions}
        active={activeCurrency}
        balances={walletBalances}
        showBalance={showBalance}
        onPick={(code) => void applyCurrency(code)}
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
    walletPicker: {
      marginTop: spacing.l,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingLeft: 8,
      paddingRight: 10,
      height: 32,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.10)',
    },
    walletFlag: {
      fontSize: 15,
      color: '#7FE3C4',
    },
    heroRibbons: {
      position: 'absolute',
      right: 0,
    },
    balanceLabel: {
      fontSize: 13.5,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.9)',
    },
    balanceRow: {
      marginTop: spacing.s,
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

    // Cards

    // Quick transfer

    // Transactions

    // Services sheet
  });
