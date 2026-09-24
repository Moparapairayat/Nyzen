import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { HeaderIconButton, PageHeader, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { PayLinkEntry } from '../payment-links/PayLinkEntry';
import { payLinkSlug } from '../payment-links/linkKit';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type Merchant = {
  name: string;
  phone: string;
  username?: string;
  avatarUrl?: string;
};

type SelectedCoupon = {
  id: string;
  code: string;
  title: string;
  minSpend?: string;
  status?: string;
};

// Typed text that could be a ZenTag or a mobile number, worth asking the server about.
const looksLikeId = (text: string) => /^@?[a-z0-9_.]{3,}$/i.test(text) || /^\+?\d{8,15}$/.test(text);

const toMerchant = (row: any): Merchant | null => {
  const username = String(row?.username ?? '')
    .trim()
    .replace(/^@+/, '');
  const mobile = String(row?.mobile ?? '').trim();
  if (!username && !mobile) return null;
  return {
    name: String(row?.display_name ?? row?.name ?? '').trim() || (username ? `@${username}` : mobile),
    phone: mobile,
    username: username || undefined,
    avatarUrl: String(row?.avatar_url ?? row?.avatar ?? '').trim() || undefined,
  };
};

const handleOf = (merchant: Merchant) => (merchant.username ? `@${merchant.username}` : merchant.phone);

/** Pay a shop or person: scan their QR, search their ZenTag, or tap someone you've paid before. */
export function PaymentScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const routeCoupon: SelectedCoupon | null = route.params?.coupon
    ? {
        id: String(route.params.coupon.id ?? ''),
        code: String(route.params.coupon.code ?? ''),
        title: String(route.params.coupon.title ?? ''),
        minSpend: route.params.coupon.minSpend ? String(route.params.coupon.minSpend) : undefined,
        status: route.params.coupon.status ? String(route.params.coupon.status) : undefined,
      }
    : null;
  const [coupon, setCoupon] = useState<SelectedCoupon | null>(routeCoupon);
  useEffect(() => {
    setCoupon(routeCoupon);
    // Only a new coupon from the Coupons screen replaces the current one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.coupon?.id, route.params?.coupon?.code]);

  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Merchant | null>(null);
  const [looking, setLooking] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lookupId = useRef(0);

  const recipientsQuery = useQuery({
    queryKey: ['wallet-recipients', 'payment-merchants'],
    queryFn: () => userService.getWalletRecentRecipients({ limit: 40 }),
    staleTime: 30_000,
  });

  const merchants = useMemo(() => {
    const rows = Array.isArray(recipientsQuery.data?.recipients) ? recipientsQuery.data.recipients : [];
    const seen = new Set<string>();
    return rows.map(toMerchant).filter((merchant: Merchant | null): merchant is Merchant => {
      if (!merchant) return false;
      const key = handleOf(merchant);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [recipientsQuery.data]);

  const text = query.trim();
  const matches = useMemo(() => {
    const needle = text.toLowerCase().replace(/^@/, '');
    if (!needle) return merchants;
    return merchants.filter(
      (merchant) =>
        merchant.name.toLowerCase().includes(needle) ||
        merchant.phone.includes(needle) ||
        (merchant.username ?? '').toLowerCase().includes(needle),
    );
  }, [merchants, text]);

  // A typed ZenTag or number that isn't in the list is looked up after a short pause.
  useEffect(() => {
    setFound(null);
    setError(null);
    if (!looksLikeId(text) || matches.some((merchant) => handleOf(merchant).toLowerCase() === text.toLowerCase())) {
      setLooking(false);
      return undefined;
    }
    const id = ++lookupId.current;
    setLooking(true);
    const timer = setTimeout(async () => {
      try {
        const resolved = await userService.resolveWalletRecipient(
          text.startsWith('+') || /^\d/.test(text) ? text : `@${text.replace(/^@/, '')}`,
        );
        if (id !== lookupId.current) return;
        setFound(toMerchant(resolved?.recipient ?? {}));
      } catch {
        if (id === lookupId.current) setFound(null);
      } finally {
        if (id === lookupId.current) setLooking(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [text, matches]);

  const pay = async (merchant: Merchant) => {
    const key = handleOf(merchant);
    haptics.select();
    setOpening(key);
    setError(null);
    try {
      const resolved = await userService.resolveWalletRecipient(key);
      const recipient = toMerchant(resolved?.recipient ?? {}) ?? merchant;
      navigation.navigate('PaymentAmountScreen', {
        merchant: { name: recipient.name, phone: recipient.phone, username: recipient.username },
        merchantIdentifier: handleOf(recipient),
        coupon,
      });
    } catch (err) {
      haptics.error();
      setError(extractApiErrorMessage(err, 'Could not open this merchant. Check the ZenTag or mobile number.'));
    } finally {
      setOpening(null);
    }
  };

  const onChange = (value: string) => {
    // A pasted NyZen pay link is paid on its own screen.
    const slug = payLinkSlug(value);
    if (slug) {
      setQuery('');
      navigation.navigate('PayLinkScreen', { slug });
      return;
    }
    setQuery(value);
  };

  const recent = merchants.slice(0, 10);
  const searching = text.length > 0;

  const renderRow = (merchant: Merchant, index: number) => {
    const key = handleOf(merchant);
    return (
      <Pressable
        key={key}
        style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}
        onPress={() => void pay(merchant)}
        disabled={opening !== null}
        accessibilityRole="button"
        accessibilityLabel={`Pay ${merchant.name}`}
      >
        <UserAvatar user={{ avatar_url: merchant.avatarUrl } as any} name={merchant.name} size={42} />
        <View style={styles.flex}>
          <Text style={styles.rowName} numberOfLines={1}>
            {merchant.name}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {key}
          </Text>
        </View>
        {opening === key ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Pay"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <HeaderIconButton
            icon="history"
            label="Payment history"
            onPress={() => navigation.navigate('PaymentHistoryScreen')}
          />
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {coupon ? (
          <View style={styles.coupon}>
            <AppIcon name="tag" size={16} color={isDark ? colors.accent : '#8A5A00'} weight="fill" />
            <View style={styles.flex}>
              <Text style={styles.couponTitle} numberOfLines={1}>
                {coupon.code} applied{coupon.title ? ` · ${coupon.title}` : ''}
              </Text>
              {coupon.minSpend ? <Text style={styles.couponHint}>Min spend {coupon.minSpend}</Text> : null}
            </View>
            <Pressable
              onPress={() => {
                haptics.select();
                setCoupon(null);
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Remove coupon"
            >
              <AppIcon name="close" size={16} color={colors.muted} weight="bold" />
            </Pressable>
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            haptics.select();
            navigation.navigate('ScanQrCodeScreen');
          }}
          accessibilityRole="button"
          accessibilityLabel="Scan to pay"
        >
          {({ pressed }) => (
            <LinearGradient
              colors={['#01443D', '#007A6C', '#14A58E']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.scan, pressed && styles.pressed]}
            >
              <View style={styles.scanText}>
                <Text style={styles.scanTitle}>Scan to pay</Text>
                <Text style={styles.scanBody}>Point at the shop's QR at the counter</Text>
                <View style={styles.scanPill}>
                  <AppIcon name="scan" size={14} color="#01443D" weight="bold" />
                  <Text style={styles.scanPillText}>Open scanner</Text>
                </View>
              </View>
              <View style={styles.scanIcon}>
                <AppIcon name="qr" size={46} color="#FFFFFF" />
              </View>
            </LinearGradient>
          )}
        </Pressable>

        <View style={styles.search}>
          <AppIcon name="search" size={18} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={onChange}
            placeholder="ZenTag, mobile or shop name"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search who to pay"
          />
          {looking ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          {query && !looking ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear">
              <AppIcon name="closeCircle" size={18} color={colors.muted} weight="fill" />
            </Pressable>
          ) : null}
        </View>

        {!coupon ? (
          <Pressable
            style={styles.couponChip}
            onPress={() => navigation.navigate('CouponsScreen')}
            accessibilityRole="button"
          >
            <AppIcon name="tag" size={13} color={colors.primary} />
            <Text style={styles.couponChipText}>Have a coupon?</Text>
          </Pressable>
        ) : null}

        {found ? (
          <Pressable
            style={({ pressed }) => [styles.found, pressed && styles.pressed]}
            onPress={() => void pay(found)}
            disabled={opening !== null}
            accessibilityRole="button"
          >
            <UserAvatar user={{ avatar_url: found.avatarUrl } as any} name={found.name} size={46} />
            <View style={styles.flex}>
              <Text style={styles.rowName} numberOfLines={1}>
                {found.name}
              </Text>
              <Text style={styles.rowMeta}>{handleOf(found)}</Text>
            </View>
            <View style={styles.foundPay}>
              {opening === handleOf(found) ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.foundPayText}>Pay</Text>
              )}
            </View>
          </Pressable>
        ) : searching && !looking && !matches.length ? (
          <Text style={styles.noMatch}>
            {looksLikeId(text) ? 'No NyZen account found for this.' : 'No one matches. Try their ZenTag or mobile.'}
          </Text>
        ) : null}

        {error ? (
          <View style={styles.error}>
            <AppIcon name="alertCircle" size={16} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {!searching && recent.length ? (
          <>
            <Text style={styles.sectionTitle}>Pay again</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recentRow}
              style={styles.bleed}
            >
              {recent.map((merchant) => {
                const key = handleOf(merchant);
                return (
                  <Pressable
                    key={key}
                    style={styles.recent}
                    onPress={() => void pay(merchant)}
                    disabled={opening !== null}
                    accessibilityRole="button"
                    accessibilityLabel={`Pay ${merchant.name}`}
                  >
                    <View>
                      <UserAvatar user={{ avatar_url: merchant.avatarUrl } as any} name={merchant.name} size={56} />
                      {opening === key ? (
                        <View style={styles.recentBusy}>
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.recentName} numberOfLines={1}>
                      {merchant.name.split(' ')[0]}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {!searching ? (
          <View style={recent.length ? undefined : styles.linkGap}>
            <PayLinkEntry />
          </View>
        ) : null}

        {matches.length ? (
          <>
            <Text style={styles.sectionTitle}>{searching ? 'Matches' : "Everyone you've paid"}</Text>
            <View style={styles.list}>{matches.map(renderRow)}</View>
          </>
        ) : !searching && !recipientsQuery.isLoading ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon name="store" size={26} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Pay shops with NyZen</Text>
            <Text style={styles.emptyBody}>
              Scan a shop's QR, or search their ZenTag above. People you pay will show up here.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.8,
    },
    coupon: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FFF6E0',
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: isDark ? 'rgba(251,191,36,0.4)' : '#F0C36A',
    },
    couponTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    couponHint: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    scan: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.m + 2,
      borderRadius: radius.xl,
      overflow: 'hidden',
    },
    scanText: {
      flex: 1,
    },
    scanTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    scanBody: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.82)',
    },
    scanPill: {
      marginTop: spacing.m,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.max,
      backgroundColor: '#FFFFFF',
    },
    scanPillText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#01443D',
    },
    scanIcon: {
      width: 84,
      height: 84,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.25)',
    },
    search: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    searchInput: {
      flex: 1,
      paddingVertical: spacing.s + 6,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    couponChip: {
      marginTop: spacing.s,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    couponChipText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    found: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: isDark ? colors.border : '#CFE8E2',
    },
    foundPay: {
      minWidth: 64,
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    foundPayText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    noMatch: {
      marginTop: spacing.m,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    error: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 2,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    linkGap: {
      marginTop: spacing.l,
    },
    bleed: {
      marginHorizontal: -spacing.m,
      marginBottom: spacing.m,
    },
    recentRow: {
      paddingHorizontal: spacing.m,
      gap: spacing.m,
    },
    recent: {
      width: 64,
      alignItems: 'center',
    },
    recentBusy: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.35)',
    },
    recentName: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    list: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 4,
    },
    divider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    empty: {
      marginTop: spacing.l,
      alignItems: 'center',
      paddingHorizontal: spacing.l,
    },
    emptyIcon: {
      width: 60,
      height: 60,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.m,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
  });
