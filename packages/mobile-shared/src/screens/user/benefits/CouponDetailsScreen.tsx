import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type CouponPayload = {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  badge: string;
  expires: string;
  color: string;
  category: string;
  status: string;
  minSpend: string;
  reward: string;
  channel: string;
  terms?: string;
  saved?: boolean;
  saved_at?: string;
  redeem_count?: number;
  redeemed_at?: string;
  last_payment_reference?: string;
  last_discount_amount?: number | null;
  can_use?: boolean;
  partner_name?: string;
  how_to_use?: string[];
};

const normalizeCoupon = (row: any): CouponPayload => ({
  id: String(row?.id ?? ''),
  code: String(row?.code ?? row?.coupon_code ?? '').trim(),
  title: String(row?.title ?? 'Coupon'),
  subtitle: String(row?.subtitle ?? row?.description ?? 'Use this coupon on eligible payments.'),
  badge: String(row?.badge ?? 'Coupon'),
  expires: String(row?.expires ?? 'Available now'),
  color: String(row?.color ?? '#007A6C'),
  category: String(row?.category ?? 'General'),
  status: String(row?.status ?? 'Active'),
  minSpend: String(row?.minSpend ?? 'Min spend: 0.00'),
  reward: String(row?.reward ?? row?.reward_text ?? 'Savings available'),
  channel: String(row?.channel ?? 'Wallet payment'),
  terms: typeof row?.terms === 'string' ? row.terms : undefined,
  saved: Boolean(row?.saved),
  saved_at: typeof row?.saved_at === 'string' ? row.saved_at : undefined,
  redeem_count: Number(row?.redeem_count ?? 0),
  redeemed_at: typeof row?.redeemed_at === 'string' ? row.redeemed_at : undefined,
  last_payment_reference: typeof row?.last_payment_reference === 'string' ? row.last_payment_reference : undefined,
  last_discount_amount: Number.isFinite(Number(row?.last_discount_amount)) ? Number(row.last_discount_amount) : undefined,
  can_use: Boolean(row?.can_use),
  partner_name: typeof row?.partner_name === 'string' ? row.partner_name : undefined,
  how_to_use: Array.isArray(row?.how_to_use) ? row.how_to_use.map((item: any) => String(item)) : undefined,
});

function getStatusTone(status: string, colors: ReturnType<typeof useTheme>['colors']) {
  const value = status.trim().toLowerCase();
  if (value === 'expired') {
    return { background: `${colors.danger}18`, border: `${colors.danger}40`, text: colors.danger };
  }
  if (value === 'used') {
    return { background: `${colors.success}18`, border: `${colors.success}40`, text: colors.success };
  }
  if (value === 'expiring') {
    return { background: `${colors.warning}20`, border: `${colors.warning}45`, text: colors.warning };
  }

  return { background: colors.primarySoft, border: `${colors.primary}35`, text: colors.primary };
}

export function CouponDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, gradients, shadows, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, gradients, shadows, isDark), [colors, gradients, shadows, isDark]);
  const seededCoupon = route.params?.coupon ? normalizeCoupon(route.params.coupon) : null;
  const couponId = String(route.params?.couponId ?? seededCoupon?.id ?? '').trim();
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const detailsQuery = useQuery({
    queryKey: ['benefit-coupon', couponId],
    queryFn: () => userService.getBenefitCouponDetails(couponId),
    enabled: couponId.length > 0,
  });

  const coupon = useMemo(() => {
    const live = detailsQuery.data?.coupon ? normalizeCoupon(detailsQuery.data.coupon) : null;
    return live ?? seededCoupon;
  }, [detailsQuery.data?.coupon, seededCoupon]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!coupon?.id) throw new Error('Coupon not found.');
      return coupon.saved ? userService.unsaveBenefitCoupon(coupon.id) : userService.saveBenefitCoupon(coupon.id);
    },
    onSuccess: async (data) => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['benefit-coupons'] });
      if (coupon?.id) {
        queryClient.setQueryData(['benefit-coupon', coupon.id], data);
      }
    },
    onError: (error) => {
      setActionError(extractApiErrorMessage(error, 'Failed to update this coupon.'));
    },
  });

  const handleCopy = async () => {
    if (!coupon?.code) return;
    await Clipboard.setStringAsync(coupon.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (!coupon && !detailsQuery.isLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <TopBar title="Coupon Details" subtitle="Unavailable" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyText}>Coupon not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const tone = getStatusTone(coupon?.status ?? 'Active', colors);
  const canUse = Boolean(coupon?.can_use);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Coupon Details"
        subtitle={coupon?.title ?? 'Coupon'}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroBadgeWrap}>
              <Text style={styles.heroBadge}>{coupon?.badge}</Text>
            </View>
            <View style={[styles.statusPill, { backgroundColor: 'rgba(255,255,255,0.18)', borderColor: 'rgba(255,255,255,0.25)' }]}>
              <Text style={styles.heroStatusText}>{coupon?.status}</Text>
            </View>
          </View>
          <Text style={styles.heroCode}>{coupon?.code}</Text>
          <Text style={styles.heroTitle}>{coupon?.title}</Text>
          <Text style={styles.heroSubtitle}>{coupon?.subtitle}</Text>
          <View style={styles.heroMetaRow}>
            <View style={styles.heroMetaPill}>
              <AppIcon ionicon="sparkles-outline" size={12} color={colors.white} />
              <Text style={styles.heroMetaText}>{coupon?.reward}</Text>
            </View>
            <View style={styles.heroMetaPill}>
              <AppIcon ionicon="card-outline" size={12} color={colors.white} />
              <Text style={styles.heroMetaText}>{coupon?.minSpend}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Coupon Summary</Text>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Status</Text>
            <View style={[styles.inlineStatusPill, { backgroundColor: tone.background, borderColor: tone.border }]}>
              <Text style={[styles.inlineStatusText, { color: tone.text }]}>{coupon?.status}</Text>
            </View>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Category</Text>
            <Text style={styles.detailValue}>{coupon?.category}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Channel</Text>
            <Text style={styles.detailValue}>{coupon?.channel}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Partner</Text>
            <Text style={styles.detailValue}>{coupon?.partner_name ?? 'NyZen'}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Times Used</Text>
            <Text style={styles.detailValue}>{coupon?.redeem_count ?? 0}</Text>
          </View>
          {coupon?.last_payment_reference ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Last Payment</Text>
              <Text style={styles.detailValue}>{coupon.last_payment_reference}</Text>
            </View>
          ) : null}
        </Card>

        <Card>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Coupon Code</Text>
            <Pressable style={styles.copyAction} onPress={handleCopy}>
              <AppIcon ionicon={copied ? 'checkmark-circle' : 'copy-outline'} size={16} color={colors.primary} />
              <Text style={styles.copyActionText}>{copied ? 'Copied' : 'Copy'}</Text>
            </Pressable>
          </View>
          <View style={styles.codeWrap}>
            <Text style={styles.codeValue}>{coupon?.code}</Text>
          </View>
          <Text style={styles.codeHint}>Use this coupon directly in NyZen payment checkout.</Text>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>How to use</Text>
          {(coupon?.how_to_use?.length ? coupon.how_to_use : [
            'Open an eligible payment in NyZen.',
            'Apply this coupon during payment review.',
            'Complete the payment to receive the discount instantly.',
          ]).map((step, index) => (
            <View key={`${step}-${index}`} style={styles.stepRow}>
              <View style={styles.stepIcon}>
                <Text style={styles.stepNumber}>{index + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Terms</Text>
          <Text style={styles.termsText}>{coupon?.terms ?? 'Valid on eligible NyZen wallet payments only.'}</Text>
        </Card>

        {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}

        <View style={styles.actionRow}>
          <Button
            label={canUse ? 'Use Coupon' : 'Coupon Unavailable'}
            disabled={!canUse}
            onPress={() =>
              navigation.navigate('PaymentScreen', {
                coupon: {
                  id: coupon?.id,
                  code: coupon?.code,
                  title: coupon?.title,
                  minSpend: coupon?.minSpend,
                  status: coupon?.status,
                },
              })
            }
          />
          <Button
            label={coupon?.saved ? 'Remove Saved' : 'Save Coupon'}
            variant="secondary"
            disabled={saveMutation.isPending}
            onPress={() => saveMutation.mutate()}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type ThemeGradients = typeof import('../../../components/ui/theme').lightGradients;
type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (
  colors: ThemeColors,
  gradients: ThemeGradients,
  shadows: ThemeShadows,
  isDark: boolean,
) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    emptyWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.l,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.body,
    },
    heroCard: {
      borderRadius: 24,
      padding: spacing.l,
      marginBottom: spacing.m,
      ...shadows.soft,
    },
    heroTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
    },
    heroBadgeWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    heroBadge: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.18)',
      overflow: 'hidden',
    },
    statusPill: {
      borderWidth: 1,
      borderRadius: radius.max,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
    },
    heroStatusText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroCode: {
      marginTop: spacing.m,
      fontFamily: fonts.bold,
      fontSize: 26,
      letterSpacing: 1.5,
      color: colors.white,
    },
    heroTitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.88)',
    },
    heroMetaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroMetaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroMetaText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.s,
      gap: spacing.s,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    detailLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    detailValue: {
      flex: 1,
      textAlign: 'right',
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    inlineStatusPill: {
      borderWidth: 1,
      borderRadius: radius.max,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
    },
    inlineStatusText: {
      fontFamily: fonts.bold,
      fontSize: 10,
    },
    copyAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    copyActionText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    codeWrap: {
      borderRadius: radius.l,
      padding: spacing.m,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    codeValue: {
      fontFamily: fonts.bold,
      fontSize: 24,
      letterSpacing: 1.4,
      color: colors.primary,
    },
    codeHint: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    stepRow: {
      flexDirection: 'row',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    stepIcon: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNumber: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    stepText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    termsText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
      textAlign: 'center',
    },
    actionRow: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
  });
