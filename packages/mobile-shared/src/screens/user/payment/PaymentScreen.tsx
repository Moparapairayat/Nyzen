import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type Merchant = {
  name: string;
  phone: string;
  username?: string;
};

type SelectedCoupon = {
  id: string;
  code: string;
  title: string;
  minSpend?: string;
  status?: string;
};

type SelectedOffer = {
  id: string;
  title: string;
  badge?: string;
  reward?: string;
  minSpend?: string;
  claim_code?: string;
  code?: string;
};

export function PaymentScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const selectedCoupon: SelectedCoupon | null = route.params?.coupon
    ? {
        id: String(route.params.coupon.id ?? ''),
        code: String(route.params.coupon.code ?? ''),
        title: String(route.params.coupon.title ?? ''),
        minSpend: route.params.coupon.minSpend
          ? String(route.params.coupon.minSpend)
          : undefined,
        status: route.params.coupon.status
          ? String(route.params.coupon.status)
          : undefined,
      }
    : null;
  const selectedOffer: SelectedOffer | null = route.params?.offer
    ? {
        id: String(route.params.offer.id ?? ''),
        title: String(route.params.offer.title ?? route.params.offer.heading ?? ''),
        badge: route.params.offer.badge ? String(route.params.offer.badge) : undefined,
        reward: route.params.offer.reward ? String(route.params.offer.reward) : undefined,
        minSpend: route.params.offer.minSpend ? String(route.params.offer.minSpend) : undefined,
        claim_code: route.params.offer.claim_code ? String(route.params.offer.claim_code) : undefined,
        code: route.params.offer.code ? String(route.params.offer.code) : undefined,
      }
    : null;
  const [query, setQuery] = useState('');
  const [selectedMerchant, setSelectedMerchant] = useState<Merchant | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  const recipientsQuery = useQuery({
    queryKey: ['wallet-recipients', 'payment-merchants'],
    queryFn: () => userService.getWalletRecentRecipients({ limit: 40 }),
    staleTime: 30_000,
  });

  const merchants = useMemo(() => {
    const rows = Array.isArray(recipientsQuery.data?.recipients)
      ? recipientsQuery.data.recipients
      : [];
    return rows
      .map((row: any) => {
        const username = String(row?.username ?? '').trim();
        const mobile = String(row?.mobile ?? '').trim();
        if (!username && !mobile) return null;
        return {
          name: String(row?.display_name ?? '').trim() || (username ? `@${username}` : mobile),
          phone: mobile,
          username: username || undefined,
        } as Merchant;
      })
      .filter(Boolean) as Merchant[];
  }, [recipientsQuery.data]);

  const filteredMerchants = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return merchants;
    return merchants.filter((merchant) => {
      const username = merchant.username ? `@${merchant.username}` : '';
      return (
        merchant.name.toLowerCase().includes(text) ||
        merchant.phone.toLowerCase().includes(text) ||
        username.toLowerCase().includes(text)
      );
    });
  }, [merchants, query]);

  const recentMerchants = useMemo(() => filteredMerchants.slice(0, 2), [filteredMerchants]);
  const allMerchants = filteredMerchants;

  const canContinue = useMemo(() => Boolean(query.trim() || selectedMerchant), [query, selectedMerchant]);

  const avatar = (name: string) => (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{name.split(' ').map((n) => n[0]).join('')}</Text>
    </View>
  );

  const merchantSubtitle = (merchant: Merchant) =>
    merchant.username ? `@${merchant.username}` : merchant.phone;

  const renderMerchant = (merchant: Merchant) => {
    const merchantId = merchant.username || merchant.phone;
    const selected = (selectedMerchant?.username || selectedMerchant?.phone) === merchantId;
    return (
      <Pressable
        key={merchantId}
        onPress={() => {
          setSelectedMerchant(merchant);
          setLookupError(null);
          setQuery(merchantSubtitle(merchant));
        }}
      >
        <ListItem
          title={merchant.name}
          subtitle={merchantSubtitle(merchant)}
          left={avatar(merchant.name)}
          right={
            <Ionicons
              name={selected ? 'checkmark-circle' : 'ellipse-outline'}
              size={18}
              color={selected ? colors.primary : colors.borderLight}
            />
          }
        />
      </Pressable>
    );
  };

  const getMerchantIdentifier = () => {
    const typed = query.trim();
    if (typed) return typed;
    if (selectedMerchant?.username) return `@${selectedMerchant.username}`;
    return selectedMerchant?.phone || '';
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Payment"
        subtitle="Step 1 of 3"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('PaymentHistoryScreen')}>
            <Ionicons name="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroTitle}>Pay merchants instantly</Text>
          <Text style={styles.heroSubtitle}>Choose a merchant or scan their QR.</Text>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Merchant</Text>
          <Input
            label="Merchant ID or phone"
            placeholder="Enter @username or mobile"
            value={query}
            onChangeText={(value) => {
              setQuery(value);
              setLookupError(null);
              if (!value.trim()) {
                setSelectedMerchant(null);
              }
            }}
            keyboardType="default"
          />
          <Pressable style={styles.scanRow} onPress={() => navigation.navigate('ScanQrCodeScreen')}>
            <Ionicons name="qr-code-outline" size={18} color={colors.primary} />
            <Text style={styles.scanText}>Scan merchant QR</Text>
          </Pressable>
        </Card>

        {selectedOffer ? (
          <Card>
            <Text style={styles.sectionTitle}>Selected Offer</Text>
            <View style={styles.couponRow}>
              <View style={styles.couponBadge}>
                <Ionicons name="gift-outline" size={14} color={colors.primary} />
                <Text style={styles.couponCode}>{selectedOffer.badge ?? 'Offer'}</Text>
              </View>
              <Text style={styles.couponTitle}>{selectedOffer.title}</Text>
              {selectedOffer.reward ? (
                <Text style={styles.couponHint}>{selectedOffer.reward}</Text>
              ) : null}
              {selectedOffer.minSpend ? (
                <Text style={styles.couponHint}>Min spend: {selectedOffer.minSpend}</Text>
              ) : null}
            </View>
          </Card>
        ) : null}

        {selectedCoupon ? (
          <Card>
            <Text style={styles.sectionTitle}>Coupon</Text>
            <View style={styles.couponRow}>
              <View style={styles.couponBadge}>
                <Ionicons name="pricetag-outline" size={14} color={colors.primary} />
                <Text style={styles.couponCode}>{selectedCoupon.code}</Text>
              </View>
              <Text style={styles.couponTitle}>{selectedCoupon.title}</Text>
              {selectedCoupon.minSpend ? (
                <Text style={styles.couponHint}>Min spend: {selectedCoupon.minSpend}</Text>
              ) : null}
            </View>
          </Card>
        ) : null}

        {recentMerchants.length > 0 ? (
          <Card>
            <Text style={styles.sectionTitle}>Recent Merchants</Text>
            {recentMerchants.map(renderMerchant)}
          </Card>
        ) : null}

        {allMerchants.length > 0 ? (
          <Card>
            <Text style={styles.sectionTitle}>All Merchants</Text>
            {allMerchants.map(renderMerchant)}
          </Card>
        ) : (
          <Card>
            <Text style={styles.sectionTitle}>All Merchants</Text>
            <Text style={styles.emptyText}>No recent merchants yet.</Text>
          </Card>
        )}

        {lookupError ? <Text style={styles.errorText}>{lookupError}</Text> : null}

        <Button
          label={isResolving ? 'Checking...' : 'Continue'}
          disabled={isResolving || !canContinue}
          onPress={async () => {
            if (!canContinue) return;
            const identifier = getMerchantIdentifier();
            if (!identifier) {
              setLookupError('Merchant is required.');
              return;
            }

            try {
              setLookupError(null);
              setIsResolving(true);
              const resolved = await userService.resolveWalletRecipient(identifier);
              const recipient = resolved?.recipient ?? {};
              const resolvedUsername = String(recipient?.username ?? '').trim();
              const resolvedMobile = String(recipient?.mobile ?? '').trim();
              const resolvedName = String(recipient?.display_name ?? '').trim() || 'Merchant';
              navigation.navigate('PaymentAmountScreen', {
                merchant: {
                  name: resolvedName,
                  phone: resolvedMobile,
                  username: resolvedUsername || undefined,
                },
                merchantIdentifier: resolvedUsername ? `@${resolvedUsername}` : resolvedMobile,
                offer: selectedOffer,
                coupon: selectedCoupon,
              });
            } catch (error: any) {
              setLookupError(
                extractApiErrorMessage(error, 'Merchant not found. Check username/mobile.'),
              );
            } finally {
              setIsResolving(false);
            }
          }}
        />
      </ScrollView>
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
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: 22,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    avatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surfaceAlt : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontFamily: fonts.bold,
      color: colors.text,
      fontSize: 12,
    },
    scanRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    scanText: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    couponRow: {
      gap: spacing.xs,
    },
    couponBadge: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
    },
    couponCode: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    couponTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    couponHint: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
  });
