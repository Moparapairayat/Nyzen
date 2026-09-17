import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../../auth/AuthProvider';
import { userImages } from '../../../media/userImages';
import {
  Card,
  ListItem,
  UserAvatar,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { applyThemeMode } from '../../../services/themeStore';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useQuery } from '@tanstack/react-query';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type ActionItem = {
  label: string;
  icon: string;
  screen: string;
};

type ServiceItem = {
  label: string;
  icon: string;
  color: string;
  screen?: string;
  toggle?: 'more' | 'less';
};

type OfferItem = {
  id: string;
  title: string;
  badge?: string;
  reward?: string;
  minSpend?: string;
  claim_code?: string;
  code?: string;
  discountText: string;
  merchant: string;
  color: string;
  description: string;
  image: any;
  imageUrl?: string;
};

type BannerItem = {
  id: string;
  title: string;
  subtitle: string;
  action: string;
  badge: string;
  colors: string[];
};

type FeatureTileItem = {
  id: string;
  label: string;
  icon: string;
  color: string;
  screen: string;
};

const fallbackQuickActions: ActionItem[] = [
  { label: 'Add Money', icon: 'add-circle-outline', screen: 'AddMoneyScreen' },
  { label: 'Send Money', icon: 'send', screen: 'SendMoneyScreen' },
  { label: 'Payment', icon: 'card-outline', screen: 'PaymentScreen' },
  { label: 'Request', icon: 'hand-right-outline', screen: 'RequestMoneyScreen' },
];

const fallbackFeatureTiles: FeatureTileItem[] = [
  {
    id: 'feature-offers',
    label: 'My Offers',
    icon: 'gift-outline',
    color: '#8E44FF',
    screen: 'MyOffersScreen',
  },
  {
    id: 'feature-coupons',
    label: 'Coupons',
    icon: 'pricetag-outline',
    color: '#6A38C2',
    screen: 'CouponsScreen',
  },
  {
    id: 'feature-rewards',
    label: 'Rewards',
    icon: 'trophy-outline',
    color: '#4A63D6',
    screen: 'RewardsScreen',
  },
];

const brandServicePalette = [
  '#5A3DCC',
  '#8E44FF',
  '#6A38C2',
  '#3F2B96',
  '#4A63D6',
  '#7C5CE0',
  '#A66BFF',
  '#4E3B9A',
  '#6E7CFF',
  '#7A52DB',
  '#5639AF',
  '#8C7BEE',
  '#6750C8',
  '#9A78F0',
  '#5B4BC0',
];

const brandOfferPalette = ['#8E44FF', '#6A38C2', '#4A63D6', '#A66BFF', '#5A3DCC', '#7C7BEA'];

const fallbackServices: ServiceItem[] = [
  { label: 'Airtime', icon: 'phone-portrait-outline', color: brandServicePalette[0], screen: 'AirtimeRechargeScreen' },
  { label: 'Bank Account', icon: 'business-outline', color: brandServicePalette[1], screen: 'BankAccountOpeningScreen' },
  { label: 'Card', icon: 'card-outline', color: brandServicePalette[2], screen: 'VirtualCardsScreen' },
  { label: 'Bank Transfer', icon: 'swap-horizontal-outline', color: brandServicePalette[3], screen: 'BankTransferScreen' },
  { label: 'Bill Pay', icon: 'receipt-outline', color: brandServicePalette[4], screen: 'BillPayScreen' },
  { label: 'Education', icon: 'school-outline', color: brandServicePalette[5], screen: 'EducationFeeScreen' },
  { label: 'Loan', icon: 'cash-outline', color: brandServicePalette[6], screen: 'LoanScreen' },
  { label: 'Remittance', icon: 'globe-outline', color: brandServicePalette[7], screen: 'RemittanceScreen' },
  { label: 'Investment', icon: 'trending-up-outline', color: brandServicePalette[8], screen: 'InvestmentScreen' },
  { label: 'Microfinance', icon: 'wallet-outline', color: brandServicePalette[9], screen: 'MicroFinanceScreen' },
  { label: 'Savings', icon: 'save-outline', color: brandServicePalette[10], screen: 'SavingsScreen' },
  { label: 'MFS', icon: 'phone-portrait-outline', color: brandServicePalette[11], screen: 'MfsScreen' },
  { label: 'Donation', icon: 'heart-outline', color: brandServicePalette[12], screen: 'DonationScreen' },
  { label: 'Gift Card', icon: 'gift-outline', color: brandServicePalette[13], screen: 'GiftScreen' },
];


export function HomeScreen() {
  const { session } = useAuth();
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const sessionUserId = String(session?.user?.id ?? 'guest');
  const [showBalance, setShowBalance] = useState(true);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const bannerScrollRef = useRef<ScrollView>(null);
  const floatAnim = useRef(new Animated.Value(0)).current;
  const shimmerAnim = useRef(new Animated.Value(0)).current;
  const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const {
    data: dashboardData,
    isLoading: isDashboardLoading,
    isError: isDashboardError,
    error: dashboardError,
    refetch: refetchDashboard,
  } = useQuery({
    queryKey: ['dashboard', sessionUserId],
    queryFn: () => userService.getDashboard(),
  });
  const { data: walletSummaryData } = useQuery({
    queryKey: ['wallet-summary', sessionUserId],
    queryFn: () => userService.getWalletSummary(),
  });

  useEffect(() => {
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 6000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 6000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    const shimmerLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 4200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(shimmerAnim, {
          toValue: 0,
          duration: 4200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );

    floatLoop.start();
    shimmerLoop.start();
    return () => {
      floatLoop.stop();
      shimmerLoop.stop();
    };
  }, [floatAnim, shimmerAnim]);

  const displayName =
    [dashboardData?.user?.firstname, dashboardData?.user?.lastname]
      .filter(Boolean)
      .join(' ') ||
    session?.user?.name ||
    'Guest User';
  const displayPhone =
    dashboardData?.user?.email || session?.user?.email || '+1 202 555 0102';
  const quickActions: ActionItem[] = useMemo(() => {
    const source = Array.isArray(dashboardData?.home?.quick_actions)
      ? dashboardData.home.quick_actions
      : fallbackQuickActions;

    const mapped = source
      .map((item: any) => ({
        label: String(item?.label ?? '').trim(),
        icon: String(item?.icon ?? '').trim() || 'ellipse-outline',
        screen: String(item?.screen ?? '').trim() || 'DashboardScreen',
      }))
      .filter((item) => item.label !== '');

    return mapped.length ? mapped : fallbackQuickActions;
  }, [dashboardData?.home?.quick_actions]);

  const allServices: ServiceItem[] = useMemo(() => {
    const source = Array.isArray(dashboardData?.home?.services)
      ? dashboardData.home.services
      : fallbackServices;

    const mapped = source
      .map((item: any, index: number) => ({
        label: String(item?.label ?? '').trim(),
        icon: String(item?.icon ?? '').trim() || 'grid-outline',
        color:
          String(item?.color ?? '').trim() ||
          brandServicePalette[index % brandServicePalette.length],
        screen: String(item?.screen ?? '').trim() || undefined,
      }))
      .filter((item) => {
        const label = item.label.toLowerCase();
        const screen = String(item.screen ?? '').toLowerCase();
        return item.label !== '' && label !== 'crypto' && !screen.includes('crypto');
      });

    return mapped.length ? mapped : fallbackServices;
  }, [dashboardData?.home?.services]);

  const visibleItemCount = 11;
  const visibleServices = isExpanded ? allServices : allServices.slice(0, visibleItemCount);
  const serviceItems = useMemo(() => {
    const items = [...visibleServices];
    if (allServices.length > visibleItemCount) {
      items.push({
        label: isExpanded ? 'Less' : 'More',
        icon: 'ellipsis-horizontal',
        color: '#8E44FF',
        toggle: isExpanded ? 'less' : 'more',
      });
    }
    return items;
  }, [visibleServices, allServices.length, isExpanded]);

  const kycValueRaw = dashboardData?.user?.kv ?? session?.user?.kv;
  const hasKycValue =
    kycValueRaw !== null &&
    kycValueRaw !== undefined &&
    String(kycValueRaw).trim() !== '';
  const kycValue = hasKycValue ? Number(kycValueRaw) : 0;
  const kycStatus: 'required' | 'pending' | 'rejected' | 'approved' =
    kycValue === 1 ? 'approved' : kycValue === 2 ? 'pending' : kycValue === 3 ? 'rejected' : 'required';
  const shouldShowKycCard = !isDashboardLoading && hasKycValue && kycStatus !== 'approved';
  const kycReason = String(
    dashboardData?.kyc_data?.rejection_reason_i18n?.en ??
      dashboardData?.kyc_data?.rejection_reason ??
      '',
  ).trim();
  const kycConfig = {
    required: {
      title: 'KYC Verification Required',
      subtitle: 'Complete verification to unlock full features.',
      color: colors.primary,
      icon: 'information-circle-outline' as const,
      gradient: isDark ? ['rgba(142, 68, 255, 0.28)', 'rgba(35, 29, 70, 0.96)'] : ['#F5EEFF', '#ECE2FF'],
      badge: 'Required',
      actionLabel: 'Start verification',
      hint: 'Takes about 2 minutes to finish.',
      badgeBackground: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.92)',
      actionBackground: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.9)',
      glow: isDark ? 'rgba(182, 144, 255, 0.18)' : 'rgba(143, 84, 255, 0.14)',
    },
    pending: {
      title: 'KYC Verification Pending',
      subtitle: 'We are reviewing your documents.',
      color: colors.warning,
      icon: 'time-outline' as const,
      gradient: isDark ? ['rgba(247, 199, 77, 0.22)', 'rgba(55, 45, 20, 0.95)'] : ['#FFF6DA', '#FFF0C0'],
      badge: 'Pending',
      actionLabel: 'View status',
      hint: 'Most reviews finish within 24 hours.',
      badgeBackground: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.9)',
      actionBackground: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.88)',
      glow: isDark ? 'rgba(252, 211, 77, 0.16)' : 'rgba(234, 179, 8, 0.12)',
    },
    rejected: {
      title: 'KYC Verification Rejected',
      subtitle: 'Please resubmit your documents.',
      color: colors.danger,
      icon: 'close-circle-outline' as const,
      gradient: isDark ? ['rgba(248, 113, 113, 0.24)', 'rgba(64, 27, 36, 0.95)'] : ['#FFE9ED', '#FFDCE3'],
      badge: 'Action needed',
      actionLabel: 'Resubmit now',
      hint: 'Fix the issue and try again.',
      badgeBackground: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.92)',
      actionBackground: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.9)',
      glow: isDark ? 'rgba(251, 146, 146, 0.18)' : 'rgba(244, 63, 94, 0.12)',
    },
    approved: {
      title: '',
      subtitle: '',
      color: colors.success,
      icon: 'checkmark-circle-outline' as const,
      gradient: ['rgba(16, 185, 129, 0.08)', 'rgba(16, 185, 129, 0.05)'],
      badge: '',
      actionLabel: '',
      hint: '',
      badgeBackground: 'rgba(255,255,255,0.9)',
      actionBackground: 'rgba(255,255,255,0.9)',
      glow: 'rgba(16, 185, 129, 0.08)',
    },
  }[kycStatus];

  const screenWidth = Dimensions.get('window').width;
  const bannerWidth = screenWidth - spacing.m * 2;
  const activeCurrency = getActiveCurrency();
  const walletBalanceValue = Number(
    walletSummaryData?.wallet?.available_balance ??
      dashboardData?.user?.balance ??
      session?.user?.balance ??
      0,
  );
  const walletBalance = formatCurrencyAmount(walletBalanceValue, activeCurrency);
  const floatY = floatAnim.interpolate({ inputRange: [0, 1], outputRange: [-8, 8] });
  const floatX = floatAnim.interpolate({ inputRange: [0, 1], outputRange: [-12, 12] });
  const shimmerX = shimmerAnim.interpolate({ inputRange: [0, 1], outputRange: [-60, 160] });
  const shimmerOpacity = shimmerAnim.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0.35] });
  const walletCardTitle = String(dashboardData?.home?.wallet_card_title ?? '').trim() || 'Your wallet balance';
  const walletCardGradient = useMemo(() => {
    const source = isDark
      ? dashboardData?.home?.wallet_card_gradient_dark
      : dashboardData?.home?.wallet_card_gradient_light;
    const fallback = isDark ? ['#17123A', '#3F2B96', '#8E44FF'] : ['#4B2FA3', '#6A38C2', '#A66BFF'];

    if (!Array.isArray(source)) return fallback;

    const normalized = source
      .map((color) => String(color ?? '').trim())
      .filter((color) => /^#[0-9A-Fa-f]{6}$/.test(color))
      .slice(0, 3);

    return normalized.length >= 2 ? normalized : fallback;
  }, [
    dashboardData?.home?.wallet_card_gradient_dark,
    dashboardData?.home?.wallet_card_gradient_light,
    isDark,
  ]);

  const bannerPalette = [
    ['#5A3DCC', '#8E44FF'],
    ['#3F2B96', '#6A38C2'],
    ['#2F459F', '#4A63D6'],
  ];
  const banners = useMemo(() => {
    const source = Array.isArray(dashboardData?.home?.banners)
      ? dashboardData.home.banners
      : Array.isArray(dashboardData?.banners)
        ? dashboardData.banners
        : [];

    return source
      .map((banner: any, index: number) => {
        const apiColors = Array.isArray(banner?.colors)
          ? banner.colors
              .map((color: unknown) => String(color ?? '').trim())
              .filter((color: string) => /^#[0-9A-Fa-f]{6}$/.test(color))
              .slice(0, 2)
          : [];
        const startColor = String(banner?.color_start ?? '').trim();
        const endColor = String(banner?.color_end ?? '').trim();
        const fallbackColors = bannerPalette[index % bannerPalette.length];
        const colors =
          apiColors.length >= 2
            ? apiColors
            : /^#[0-9A-Fa-f]{6}$/.test(startColor) && /^#[0-9A-Fa-f]{6}$/.test(endColor)
              ? [startColor, endColor]
              : fallbackColors;

        return {
          id: String(banner?.id ?? `banner-${index + 1}`),
          title: String(banner?.title ?? banner?.heading ?? '').trim(),
          subtitle: String(banner?.sub_heading ?? banner?.subtitle ?? '').trim(),
          action: String(banner?.action ?? '').trim() || 'PromotionalOffersScreen',
          badge: String(banner?.badge ?? '').trim() || 'New',
          colors,
        } as BannerItem;
      })
      .filter((banner) => banner.title !== '');
  }, [dashboardData?.banners, dashboardData?.home?.banners]);
  const bannerErrorText =
    isDashboardError && !banners.length
      ? extractApiErrorMessage(dashboardError, 'Failed to load banners.')
      : null;

  const offers = useMemo(() => {
    const source = Array.isArray(dashboardData?.home?.offers)
      ? dashboardData.home.offers
      : Array.isArray(dashboardData?.offers)
        ? dashboardData.offers
        : [];

    return source
      .map((offer: any, index: number) => ({
        id: String(offer?.id ?? `offer-${index + 1}`),
        title: String(offer?.title ?? offer?.heading ?? offer?.merchant?.name ?? offer?.merchant ?? '').trim() || 'Offer',
        badge: String(offer?.badge ?? '').trim() || undefined,
        reward: String(offer?.reward ?? '').trim() || undefined,
        minSpend: String(offer?.minSpend ?? '').trim() || undefined,
        claim_code: String(offer?.claim_code ?? '').trim() || undefined,
        code: String(offer?.code ?? '').trim() || undefined,
        discountText:
          String(offer?.discount_text ?? '').trim() ||
          (offer?.discount ? `${offer.discount}%` : 'Offer'),
        merchant: String(offer?.merchant?.name ?? offer?.merchant ?? offer?.title ?? '').trim() || 'Merchant',
        color:
          /^#[0-9A-Fa-f]{6}$/.test(String(offer?.color ?? '').trim())
            ? String(offer?.color ?? '').trim()
            : brandOfferPalette[index % brandOfferPalette.length],
        description:
          String(offer?.description ?? offer?.sub_heading ?? '').trim() ||
          'Exclusive offer available now.',
        image: userImages.logo,
        imageUrl: String(offer?.image_url ?? '').trim() || undefined,
      }))
      .filter((offer: OfferItem) => offer.merchant.trim() !== '');
  }, [dashboardData?.offers, dashboardData?.home?.offers]);
  const offerErrorText =
    isDashboardError && !offers.length
      ? extractApiErrorMessage(dashboardError, 'Failed to load payment offers.')
      : null;

  const featureTiles = useMemo(() => {
    const source = Array.isArray(dashboardData?.home?.feature_tiles)
      ? dashboardData.home.feature_tiles
      : fallbackFeatureTiles;

    const mapped = source
      .map((tile: any, index: number) => ({
        id: String(tile?.id ?? `feature-${index}`),
        label: String(tile?.label ?? '').trim(),
        icon: String(tile?.icon ?? '').trim() || 'apps-outline',
        color:
          /^#[0-9A-Fa-f]{6}$/.test(String(tile?.color ?? '').trim())
            ? String(tile?.color ?? '').trim()
            : fallbackFeatureTiles[index % fallbackFeatureTiles.length]?.color ?? '#8E44FF',
        screen: String(tile?.screen ?? '').trim() || fallbackFeatureTiles[index % fallbackFeatureTiles.length]?.screen || 'MyOffersScreen',
      }))
      .filter((tile) => tile.label !== '');

    return mapped.length ? mapped.slice(0, 3) : fallbackFeatureTiles;
  }, [dashboardData?.home?.feature_tiles]);

  useEffect(() => {
    if (banners.length <= 1) return;
    const interval = setInterval(() => {
      setBannerIndex((prev) => {
        const next = (prev + 1) % banners.length;
        bannerScrollRef.current?.scrollTo({ x: next * bannerWidth, animated: true });
        return next;
      });
    }, 4500);

    return () => clearInterval(interval);
  }, [bannerWidth, banners.length]);

  useEffect(() => {
    if (!banners.length) {
      setBannerIndex(0);
      return;
    }

    if (bannerIndex >= banners.length) {
      setBannerIndex(0);
      bannerScrollRef.current?.scrollTo({ x: 0, animated: false });
    }
  }, [bannerIndex, banners.length]);

  return (
    <View style={styles.screen}>
      <AnimatedView
        pointerEvents="none"
        style={[
          styles.backgroundGlow,
          {
            transform: [{ translateX: floatX }, { translateY: floatY }],
          },
        ]}
      />
      <AnimatedView
        pointerEvents="none"
        style={[
          styles.backgroundGlowSecondary,
          {
            transform: [{ translateX: floatX }, { translateY: floatY }],
          },
        ]}
      />
      <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Pressable style={styles.profile} onPress={() => navigation.navigate('ProfileInformationScreen')}>
          <UserAvatar
            user={dashboardData?.user ?? session?.user}
            name={displayName}
            size={48}
            imageSize={34}
            style={styles.avatar}
          />
          <View>
            <Text style={styles.userSubtitle}>{displayPhone}</Text>
            <Text style={styles.userTitle}>{displayName}</Text>
          </View>
        </Pressable>
        <View style={styles.headerActions}>
          <Pressable
            style={[styles.notification, isDark && styles.notificationDark]}
            onPress={() => applyThemeMode(isDark ? 'light' : 'dark')}
          >
            <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={20} color={colors.primary} />
          </Pressable>
          <Pressable
            style={[styles.notification, isDark && styles.notificationDark]}
            onPress={() => navigation.navigate('NotificationScreen')}
          >
            <Ionicons name="notifications-outline" size={22} color={colors.primary} />
          </Pressable>
        </View>
      </View>

      {shouldShowKycCard && (
        <Pressable onPress={() => navigation.navigate('KycDiditSessionScreen')}>
          <Card style={[styles.kycCard, { borderColor: kycConfig.color }]}>
            <LinearGradient
              colors={kycConfig.gradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.kycGradient}
            >
              <View pointerEvents="none" style={[styles.kycDecorOrb, { backgroundColor: kycConfig.glow }]} />
              <View style={styles.kycRow}>
                <View
                  style={[
                    styles.kycIconWrap,
                    isDark && styles.kycIconWrapDark,
                    { borderColor: kycConfig.color },
                  ]}
                >
                  <Ionicons name={kycConfig.icon} size={18} color={kycConfig.color} />
                </View>
                <View style={styles.kycTextBlock}>
                  <View style={styles.kycTitleRow}>
                    <View style={[styles.kycStatusDot, { backgroundColor: kycConfig.color }]} />
                    <Text style={styles.kycTitle}>{kycConfig.title}</Text>
                  </View>
                  <Text style={styles.kycSubtitle}>{kycConfig.subtitle}</Text>
                </View>
                <View
                  style={[
                    styles.kycBadge,
                    isDark && styles.kycBadgeDark,
                    {
                      borderColor: kycConfig.color,
                      backgroundColor: kycConfig.badgeBackground,
                    },
                  ]}
                >
                  <Text style={[styles.kycBadgeText, { color: kycConfig.color }]}>{kycConfig.badge}</Text>
                </View>
              </View>
              {kycStatus === 'rejected' ? (
                <Text style={styles.kycReason}>
                  Reason: {kycReason || 'Verification failed. Please review and resubmit.'}
                </Text>
              ) : null}
              <Text style={styles.kycHint}>{kycConfig.hint}</Text>
              <View style={styles.kycDivider} />
              <View
                style={[
                  styles.kycAction,
                  isDark && styles.kycActionDark,
                  {
                    borderColor: kycConfig.color,
                    backgroundColor: kycConfig.actionBackground,
                  },
                ]}
              >
                <Text style={[styles.kycActionText, { color: kycConfig.color }]}>{kycConfig.actionLabel}</Text>
                <Ionicons name="arrow-forward" size={16} color={kycConfig.color} />
              </View>
            </LinearGradient>
          </Card>
        </Pressable>
      )}

      <View style={styles.balanceCardWrap}>
        <LinearGradient
          colors={walletCardGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.balanceCard}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <AnimatedView
              style={[
                styles.balanceGlow,
                {
                  opacity: shimmerOpacity,
                  transform: [{ translateX: shimmerX }],
                },
              ]}
            />
            <AnimatedView
              style={[
                styles.balanceBeam,
                {
                  opacity: shimmerOpacity,
                  transform: [{ translateX: shimmerX }, { rotate: '-18deg' }],
                },
              ]}
            />
            <AnimatedView
              style={[
                styles.balanceOrb,
                {
                  transform: [{ translateY: floatY }],
                },
              ]}
            />
            <AnimatedView
              style={[
                styles.balanceOrbSecondary,
                {
                  transform: [{ translateX: floatX }],
                },
              ]}
            />
          </View>

          <View style={styles.balanceRow}>
            <View style={styles.walletLabel}>
              <MaterialCommunityIcons name="wallet-outline" size={20} color={colors.white} />
              <View>
                <Text style={styles.walletText}>{walletCardTitle}</Text>
                <Text style={styles.walletHint}>{activeCurrency} active</Text>
              </View>
            </View>
            <Pressable style={styles.qrButton} onPress={() => navigation.navigate('MyQrCodeScreen')}>
              <Ionicons name="qr-code-outline" size={22} color={colors.white} />
            </Pressable>
          </View>

          <Pressable onPress={() => setShowBalance((prev) => !prev)} style={styles.balanceValueRow}>
            <Text style={styles.balanceValue}>{showBalance ? walletBalance : '********'}</Text>
            <View style={styles.eyeButton}>
              <Ionicons name={showBalance ? 'eye-outline' : 'eye-off-outline'} size={18} color={colors.white} />
            </View>
          </Pressable>

          <View style={styles.actionRow}>
            {quickActions.map((action, index) => (
              <Pressable
                key={`${action.label}-${index}`}
                style={styles.actionItem}
                onPress={() => navigation.navigate(action.screen)}
              >
                <View style={styles.actionIcon}>
                  <Ionicons name={action.icon as any} size={20} color={colors.white} />
                </View>
                <Text style={styles.actionLabel}>{action.label}</Text>
              </Pressable>
            ))}
          </View>
        </LinearGradient>
      </View>

      <Card style={styles.serviceCard}>
        <Text style={styles.sectionTitle}>Other Services</Text>
        <View style={styles.serviceGrid}>
          {serviceItems.map((service, index) => {
            const isToggle = service.toggle === 'more' || service.toggle === 'less';
            return (
              <Pressable
                key={`${service.label}-${service.toggle ?? ''}-${index}`}
                style={styles.serviceItem}
                onPress={() => {
                  if (service.toggle === 'more') setIsExpanded(true);
                  else if (service.toggle === 'less') setIsExpanded(false);
                  else if (service.screen) navigation.navigate(service.screen);
                }}
              >
                <View
                  style={[
                    styles.serviceIconWrap,
                    { borderColor: service.color, backgroundColor: `${service.color}1A` },
                  ]}
                >
                  <Ionicons name={service.icon as any} size={20} color={service.color} />
                </View>
                <Text style={styles.serviceLabel}>{service.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <View style={styles.bannerWrapper}>
        {isDashboardLoading && !banners.length ? (
          <Card style={styles.bannerStateCard}>
            <View style={styles.bannerStateRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.bannerStateText}>Loading banners...</Text>
            </View>
          </Card>
        ) : bannerErrorText ? (
          <Card style={styles.bannerStateCard}>
            <Text style={styles.bannerStateText}>{bannerErrorText}</Text>
            <Pressable style={styles.bannerRetryButton} onPress={() => refetchDashboard()}>
              <Text style={styles.bannerRetryText}>Retry</Text>
            </Pressable>
          </Card>
        ) : !banners.length ? (
          <Card style={styles.bannerStateCard}>
            <Text style={styles.bannerStateText}>No banners available right now.</Text>
          </Card>
        ) : (
          <>
            <ScrollView
              horizontal
              pagingEnabled
              snapToInterval={bannerWidth}
              decelerationRate="fast"
              showsHorizontalScrollIndicator={false}
              ref={bannerScrollRef}
              onMomentumScrollEnd={(event) => {
                const nextIndex = Math.round(event.nativeEvent.contentOffset.x / bannerWidth);
                setBannerIndex(nextIndex);
              }}
            >
              {banners.map((banner, index) => (
                <Pressable
                  key={`${banner.id}-${index}`}
                  style={[styles.bannerCard, { width: bannerWidth }, isDark && styles.bannerCardDark]}
                  onPress={() => navigation.navigate(banner.action)}
                >
                  <LinearGradient
                    colors={banner.colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFillObject}
                  />
                  <Image
                    source={userImages.cardBgPattern}
                    style={[styles.bannerImage, isDark && styles.bannerImageDark]}
                    resizeMode="cover"
                  />
                  {isDark ? <View pointerEvents="none" style={styles.bannerDarken} /> : null}
                  <View style={styles.bannerContent}>
                    <View style={styles.bannerBadge}>
                      <Text style={styles.bannerBadgeText}>{banner.badge}</Text>
                    </View>
                    <Text style={styles.bannerTitle}>{banner.title}</Text>
                    <Text style={styles.bannerSubtitle}>{banner.subtitle}</Text>
                    <View style={styles.bannerAction}>
                      <Text style={styles.bannerActionText}>Get started</Text>
                      <Ionicons name="arrow-forward" size={14} color={colors.white} />
                    </View>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.bannerDots}>
              {banners.map((banner, index) => (
                <View
                  key={`${banner.id}-dot-${index}`}
                  style={[styles.bannerDot, index === bannerIndex && styles.bannerDotActive]}
                />
              ))}
            </View>
          </>
        )}
      </View>

      <Card style={styles.offerCard}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.sectionTitle}>Payment Offers</Text>
            <Text style={styles.sectionSubtitle}>Deals curated for your wallet</Text>
          </View>
          <Pressable onPress={() => navigation.navigate('PromotionalOffersScreen')}>
            <Text style={styles.link}>Show all</Text>
          </Pressable>
        </View>
        {isDashboardLoading && !offers.length ? (
          <View style={styles.offerStateRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.offerStateText}>Loading payment offers...</Text>
          </View>
        ) : offerErrorText ? (
          <View style={styles.offerStateBlock}>
            <Text style={styles.offerStateText}>{offerErrorText}</Text>
            <Pressable style={styles.offerRetryButton} onPress={() => refetchDashboard()}>
              <Text style={styles.offerRetryText}>Retry</Text>
            </Pressable>
          </View>
        ) : !offers.length ? (
          <Text style={styles.offerStateText}>No payment offers available right now.</Text>
        ) : (
          <View style={styles.offerGrid}>
            {offers.map((offer, index) => (
              <Pressable
                key={`${offer.id}-${index}`}
                style={[styles.offerItem, isDark && styles.offerItemDark]}
                onPress={() => navigation.navigate('OfferDetailsScreen', { offerId: offer.id, offer })}
              >
                <LinearGradient
                  colors={[offer.color, `${offer.color}99`]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.offerBadge, isDark && styles.offerBadgeDark]}
                >
                  <Text style={styles.offerBadgeText}>{offer.discountText}</Text>
                </LinearGradient>
                <Image
                  source={offer.imageUrl ? { uri: offer.imageUrl } : offer.image}
                  style={styles.offerImage}
                  resizeMode="contain"
                />
                <Text style={[styles.offerSubtitle, isDark && styles.offerSubtitleDark]}>{offer.merchant}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </Card>

      <Card style={styles.featureCard}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.sectionTitle}>More Benefits</Text>
            <Text style={styles.sectionSubtitle}>Unlock exclusive savings</Text>
          </View>
          <Pressable onPress={() => navigation.navigate('MyOffersScreen')}>
            <Text style={styles.link}>See more</Text>
          </Pressable>
        </View>
        <View style={styles.featureRow}>
          {featureTiles.map((tile, index) => (
            <Pressable
              key={`${tile.id}-${index}`}
              style={[
                styles.featureTile,
                index % 3 === 0
                  ? styles.featureTileWarm
                  : index % 3 === 1
                    ? styles.featureTileCool
                    : styles.featureTileGold,
              ]}
              onPress={() => navigation.navigate(tile.screen)}
            >
              <View style={styles.featureIcon}>
                <Ionicons name={tile.icon as any} size={20} color={tile.color} />
              </View>
              <Text style={styles.featureLabel}>{tile.label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      </ScrollView>
    </View>
  );
}

const createStyles = (
  colors: typeof import('../../../components/ui/theme').lightColors,
  isDark: boolean,
) =>
  StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    padding: spacing.m,
    paddingBottom: spacing.xxl + spacing.l,
  },
  backgroundGlow: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: colors.primarySoft,
    opacity: isDark ? 0.35 : 0.6,
  },
  backgroundGlowSecondary: {
    position: 'absolute',
    top: 220,
    left: -120,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: isDark ? 'rgba(142,68,255,0.22)' : 'rgba(106,56,194,0.14)',
    opacity: 0.8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.m,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userSubtitle: {
    fontFamily: fonts.regular,
    color: colors.body,
    fontSize: 12,
  },
  userTitle: {
    fontFamily: fonts.bold,
    color: colors.text,
    fontSize: 16,
  },
  notification: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationDark: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.borderLight,
  },
  kycCard: {
    marginBottom: spacing.m,
    padding: 0,
    borderWidth: 1,
    overflow: 'hidden',
  },
  kycGradient: {
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
    position: 'relative',
  },
  kycDecorOrb: {
    position: 'absolute',
    top: -48,
    right: -42,
    width: 128,
    height: 128,
    borderRadius: 64,
  },
  kycRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.s,
  },
  kycIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.82)',
  },
  kycIconWrapDark: {
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  kycTextBlock: {
    flex: 1,
  },
  kycTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  kycStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  kycTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  kycSubtitle: {
    marginTop: spacing.xs,
    fontFamily: fonts.regular,
    color: colors.body,
    fontSize: 12,
  },
  kycBadge: {
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.xs,
    borderRadius: radius.max,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  kycBadgeDark: {
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  kycBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  kycReason: {
    marginTop: spacing.xs,
    fontFamily: fonts.bold,
    color: colors.danger,
    fontSize: 11,
  },
  kycHint: {
    marginTop: spacing.xs,
    fontFamily: fonts.regular,
    color: colors.body,
    fontSize: 11,
  },
  kycDivider: {
    marginTop: spacing.s,
    marginBottom: spacing.s,
    height: 1,
    backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(32,26,61,0.08)',
  },
  kycAction: {
    borderRadius: radius.l,
    borderWidth: 1,
    paddingVertical: spacing.s - 1,
    paddingHorizontal: spacing.m,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kycActionDark: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  kycActionText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  balanceCardWrap: {
    marginBottom: spacing.m,
  },
  balanceCard: {
    padding: spacing.m,
    borderRadius: radius.xl,
    overflow: 'hidden',
    minHeight: 206,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  balanceGlow: {
    position: 'absolute',
    top: -20,
    left: -120,
    width: 180,
    height: 140,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  balanceBeam: {
    position: 'absolute',
    top: -60,
    left: -160,
    width: 140,
    height: 260,
    borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  balanceOrb: {
    position: 'absolute',
    top: -50,
    right: -40,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  balanceOrbSecondary: {
    position: 'absolute',
    bottom: -60,
    left: -40,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  walletLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  walletText: {
    fontFamily: fonts.regular,
    color: colors.white,
    fontSize: 13,
  },
  walletHint: {
    marginTop: 2,
    fontFamily: fonts.regular,
    color: 'rgba(255,255,255,0.78)',
    fontSize: 10,
  },
  qrButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  balanceValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.m,
    gap: spacing.s,
  },
  balanceValue: {
    fontFamily: fonts.bold,
    color: colors.white,
    fontSize: 30,
  },
  eyeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    marginTop: spacing.m,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.m,
  },
  actionItem: {
    flexBasis: '20%',
    maxWidth: '20%',
    alignItems: 'center',
  },
  actionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  actionLabel: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.white,
    textAlign: 'center',
  },
  serviceCard: {
    marginBottom: spacing.m,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
    marginBottom: spacing.s,
  },
  sectionSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.body,
    marginTop: 2,
  },
  serviceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  serviceItem: {
    flexBasis: '24%',
    maxWidth: '24%',
    alignItems: 'center',
    marginBottom: spacing.m,
  },
  serviceIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  serviceLabel: {
    fontSize: 11,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: 'center',
  },
  bannerWrapper: {
    marginBottom: spacing.m,
  },
  bannerStateCard: {
    minHeight: 110,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.s,
  },
  bannerStateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  bannerStateText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.body,
    textAlign: 'center',
  },
  bannerRetryButton: {
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
    borderRadius: radius.max,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
  },
  bannerRetryText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primary,
  },
  bannerCard: {
    borderRadius: radius.l,
    height: 170,
    padding: spacing.l,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  bannerCardDark: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  bannerImage: {
    position: 'absolute',
    right: -20,
    bottom: -10,
    width: 160,
    height: 160,
    opacity: 0.35,
  },
  bannerImageDark: {
    opacity: 0.2,
  },
  bannerDarken: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  bannerContent: {
    flex: 1,
    justifyContent: 'space-between',
  },
  bannerBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.xs,
    borderRadius: radius.max,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  bannerBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.white,
  },
  bannerTitle: {
    marginTop: spacing.s,
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.white,
  },
  bannerSubtitle: {
    marginTop: spacing.xs,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
  },
  bannerAction: {
    marginTop: spacing.s,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  bannerActionText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.white,
  },
  bannerDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.s,
    gap: spacing.xs,
  },
  bannerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  bannerDotActive: {
    width: 16,
    backgroundColor: colors.primary,
  },
  offerCard: {
    marginBottom: spacing.m,
  },
  featureCard: {
    marginBottom: spacing.m,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.s,
  },
  link: {
    color: colors.primary,
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  offerStateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingVertical: spacing.s,
  },
  offerStateBlock: {
    alignItems: 'center',
    gap: spacing.s,
    paddingVertical: spacing.s,
  },
  offerStateText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.body,
    textAlign: 'center',
  },
  offerRetryButton: {
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
    borderRadius: radius.max,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
  },
  offerRetryText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primary,
  },
  offerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  offerItem: {
    flexBasis: '32%',
    maxWidth: '32%',
    marginBottom: spacing.s,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.l,
    padding: spacing.s,
    backgroundColor: colors.surface,
    alignItems: 'flex-start',
  },
  offerItemDark: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.borderLight,
  },
  offerBadge: {
    alignSelf: 'stretch',
    borderRadius: radius.m,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.s,
    marginBottom: spacing.s,
  },
  offerBadgeDark: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  offerBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.white,
  },
  offerImage: {
    width: '100%',
    height: 44,
    marginBottom: spacing.xs,
  },
  offerSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.body,
    marginTop: 2,
  },
  offerSubtitleDark: {
    color: colors.text,
  },
  featureRow: {
    flexDirection: 'row',
    gap: spacing.s,
  },
  featureTile: {
    flex: 1,
    paddingVertical: spacing.m,
    borderRadius: radius.l,
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.surface,
  },
  featureTileWarm: {
    backgroundColor: isDark ? 'rgba(90,61,204,0.22)' : '#F0EAFF',
    borderColor: isDark ? 'rgba(142,117,230,0.34)' : '#DACEF6',
  },
  featureTileCool: {
    backgroundColor: isDark ? 'rgba(74,99,214,0.22)' : '#EDF1FF',
    borderColor: isDark ? 'rgba(126,139,238,0.3)' : '#D7DFF8',
  },
  featureTileGold: {
    backgroundColor: isDark ? 'rgba(166,107,255,0.22)' : '#F5EEFF',
    borderColor: isDark ? 'rgba(191,150,255,0.3)' : '#E4D5FF',
  },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.text,
  },
  });

