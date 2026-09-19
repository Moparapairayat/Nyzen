import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon, IoniconName } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Chip, Input, StatCard, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type PrimaryTab = 'all' | 'ready' | 'saved' | 'used';
type StatusFilter = 'All' | 'Active' | 'Expiring' | 'Used' | 'Expired';

type CouponCard = {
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
  saved: boolean;
  savedAt?: string;
  redeemCount: number;
  redeemedAt?: string;
  lastPaymentReference?: string | null;
  lastDiscountAmount?: number | null;
  canUse: boolean;
  isFeatured: boolean;
};

type ActivityItem = {
  type: string;
  title: string;
  message: string;
  relativeTime?: string;
  couponId?: string;
  color: string;
};

const PRIMARY_TABS: Array<{ key: PrimaryTab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'ready', label: 'Ready' },
  { key: 'saved', label: 'Saved' },
  { key: 'used', label: 'Used' },
];

const STATUS_TABS: StatusFilter[] = ['All', 'Active', 'Expiring', 'Used', 'Expired'];

const normalizeCoupon = (row: any): CouponCard => ({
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
  savedAt: typeof row?.saved_at === 'string' ? row.saved_at : undefined,
  redeemCount: Number(row?.redeem_count ?? 0),
  redeemedAt: typeof row?.redeemed_at === 'string' ? row.redeemed_at : undefined,
  lastPaymentReference: typeof row?.last_payment_reference === 'string' ? row.last_payment_reference : undefined,
  lastDiscountAmount: Number.isFinite(Number(row?.last_discount_amount)) ? Number(row.last_discount_amount) : undefined,
  canUse: Boolean(row?.can_use),
  isFeatured: Boolean(row?.is_featured),
});

const normalizeActivity = (row: any): ActivityItem => ({
  type: String(row?.type ?? 'saved'),
  title: String(row?.title ?? 'Coupon activity'),
  message: String(row?.message ?? ''),
  relativeTime: typeof row?.relative_time === 'string' ? row.relative_time : undefined,
  couponId: row?.coupon_id !== undefined && row?.coupon_id !== null ? String(row.coupon_id) : undefined,
  color: String(row?.color ?? '#007A6C'),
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

function getActivityIcon(type: string): IoniconName {
  if (type === 'redeemed') return 'checkmark-done-outline';
  return 'bookmark-outline';
}

export function CouponsScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, gradients, shadows, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, gradients, shadows, isDark), [colors, gradients, shadows, isDark]);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<PrimaryTab>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [copiedCode, setCopiedCode] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingSaveId, setPendingSaveId] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const params: Record<string, any> = {};
    if (search.trim()) params.search = search.trim();
    if (categoryFilter !== 'All') params.category = categoryFilter;

    if (activeTab === 'ready') {
      params.can_use = true;
    } else if (activeTab === 'saved') {
      params.saved = true;
    } else if (activeTab === 'used') {
      params.used = true;
    } else if (statusFilter !== 'All') {
      params.status = statusFilter;
    }

    return params;
  }, [activeTab, categoryFilter, search, statusFilter]);

  const couponsQuery = useQuery({
    queryKey: ['benefit-coupons', queryParams],
    queryFn: () => userService.getBenefitsCoupons(queryParams),
  });

  const coupons = useMemo(
    () => (Array.isArray(couponsQuery.data?.coupons) ? couponsQuery.data.coupons.map(normalizeCoupon) : []),
    [couponsQuery.data?.coupons],
  );

  const summary = useMemo(() => {
    const raw = couponsQuery.data?.meta?.summary;
    return {
      all: Number(raw?.all ?? 0),
      active: Number(raw?.active ?? 0),
      expiring: Number(raw?.expiring ?? 0),
      expired: Number(raw?.expired ?? 0),
      saved: Number(raw?.saved ?? 0),
      used: Number(raw?.used ?? 0),
      readyToUse: Number(raw?.ready_to_use ?? 0),
    };
  }, [couponsQuery.data?.meta?.summary]);

  const categories = useMemo(() => {
    const raw = Array.isArray(couponsQuery.data?.meta?.categories) ? couponsQuery.data.meta.categories : [];
    return ['All', ...raw.map((item: any) => String(item)).filter((item: string) => item.trim().length > 0)];
  }, [couponsQuery.data?.meta?.categories]);

  const recentActivity = useMemo(
    () => (Array.isArray(couponsQuery.data?.recent_activity) ? couponsQuery.data.recent_activity.map(normalizeActivity).slice(0, 4) : []),
    [couponsQuery.data?.recent_activity],
  );

  const saveMutation = useMutation({
    mutationFn: async (payload: { id: string; saved: boolean }) =>
      payload.saved ? userService.unsaveBenefitCoupon(payload.id) : userService.saveBenefitCoupon(payload.id),
    onSuccess: async (_data, variables) => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['benefit-coupons'] });
      await queryClient.invalidateQueries({ queryKey: ['benefit-coupon', variables.id] });
    },
    onError: (error) => {
      setActionError(extractApiErrorMessage(error, 'Failed to update this coupon.'));
    },
    onSettled: () => {
      setPendingSaveId(null);
    },
  });

  const isInitialLoading = couponsQuery.isLoading && !couponsQuery.data;
  const queryError = couponsQuery.isError
    ? extractApiErrorMessage(couponsQuery.error, 'Unable to load coupons right now.')
    : null;

  const handleCopy = async (coupon: CouponCard) => {
    await Clipboard.setStringAsync(coupon.code);
    setCopiedCode(coupon.code);
    setTimeout(() => setCopiedCode(''), 1500);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Coupons"
        subtitle="Live savings you can save now and use during payment"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />

      {isInitialLoading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading coupons</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={couponsQuery.isRefetching} onRefresh={() => couponsQuery.refetch()} tintColor={colors.primary} />}
          showsVerticalScrollIndicator={false}
        >
          <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroPill}>
                <AppIcon ionicon="pricetags-outline" size={14} color={colors.white} />
                <Text style={styles.heroPillText}>Coupon Wallet</Text>
              </View>
              <View style={styles.heroPill}>
                <AppIcon ionicon="flash-outline" size={14} color={colors.white} />
                <Text style={styles.heroPillText}>{summary.readyToUse} ready</Text>
              </View>
            </View>
            <Text style={styles.heroTitle}>Keep your best coupon codes ready before checkout.</Text>
            <Text style={styles.heroSubtitle}>Save codes, review limits, copy instantly, and move straight to payment.</Text>
            <View style={styles.heroStatsRow}>
              <View style={styles.heroStatBox}>
                <Text style={styles.heroStatValue}>{summary.active}</Text>
                <Text style={styles.heroStatLabel}>Active</Text>
              </View>
              <View style={styles.heroStatBox}>
                <Text style={styles.heroStatValue}>{summary.saved}</Text>
                <Text style={styles.heroStatLabel}>Saved</Text>
              </View>
              <View style={styles.heroStatBox}>
                <Text style={styles.heroStatValue}>{summary.used}</Text>
                <Text style={styles.heroStatLabel}>Used</Text>
              </View>
            </View>
          </LinearGradient>

          <View style={styles.summaryRow}>
            <StatCard label="All Coupons" value={String(summary.all)} helper="Live catalog" />
            <StatCard label="Expiring" value={String(summary.expiring)} helper="Needs attention" />
            <StatCard label="Expired" value={String(summary.expired)} helper="Unavailable" />
          </View>

          <Card style={styles.filterCard}>
            <Input
              label="Search coupons"
              placeholder="Search code, category, or reward"
              value={search}
              onChangeText={setSearch}
              leftAdornment={<AppIcon ionicon="search-outline" size={18} color={colors.muted} />}
              rightAdornment={
                search.trim() ? (
                  <Pressable onPress={() => setSearch('')}>
                    <AppIcon ionicon="close-circle" size={18} color={colors.muted} />
                  </Pressable>
                ) : null
              }
              dense
              containerStyle={styles.searchField}
            />

            <Text style={styles.filterLabel}>Coupon bucket</Text>
            <View style={styles.filterRow}>
              {PRIMARY_TABS.map((tab) => (
                <Chip key={tab.key} label={tab.label} selected={activeTab === tab.key} onPress={() => setActiveTab(tab.key)} />
              ))}
            </View>

            <Text style={styles.filterLabel}>Coupon status</Text>
            <View style={styles.filterRow}>
              {STATUS_TABS.map((status) => (
                <Chip key={status} label={status} selected={statusFilter === status} onPress={() => setStatusFilter(status)} />
              ))}
            </View>

            <Text style={styles.filterLabel}>Category</Text>
            <View style={styles.filterRow}>
              {categories.map((category) => (
                <Chip key={category} label={category} selected={categoryFilter === category} onPress={() => setCategoryFilter(category)} />
              ))}
            </View>
          </Card>

          {recentActivity.length > 0 ? (
            <Card>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Recent Coupon Activity</Text>
                <Pressable onPress={() => couponsQuery.refetch()} style={styles.refreshAction}>
                  <AppIcon ionicon="refresh-outline" size={14} color={colors.primary} />
                  <Text style={styles.refreshText}>Refresh</Text>
                </Pressable>
              </View>
              {recentActivity.map((activity) => (
                <Pressable
                  key={`${activity.type}-${activity.couponId ?? activity.title}`}
                  style={styles.activityRow}
                  onPress={() =>
                    activity.couponId ? navigation.navigate('CouponDetailsScreen', { couponId: activity.couponId }) : undefined
                  }
                >
                  <View style={[styles.activityIcon, { backgroundColor: `${activity.color}18` }]}>
                    <AppIcon ionicon={getActivityIcon(activity.type)} size={16} color={activity.color} />
                  </View>
                  <View style={styles.activityTextWrap}>
                    <Text style={styles.activityTitle}>{activity.title}</Text>
                    <Text style={styles.activityMessage}>{activity.message}</Text>
                  </View>
                  <Text style={styles.activityTime}>{activity.relativeTime ?? 'Just now'}</Text>
                </Pressable>
              ))}
            </Card>
          ) : null}

          {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}
          {queryError ? <Text style={styles.errorText}>{queryError}</Text> : null}

          {coupons.length > 0 ? (
            coupons.map((coupon) => {
              const tone = getStatusTone(coupon.status, colors);
              const isSaving = pendingSaveId === coupon.id && saveMutation.isPending;

              return (
                <Pressable
                  key={coupon.id}
                  style={[styles.couponCard, shadows.soft]}
                  onPress={() => navigation.navigate('CouponDetailsScreen', { couponId: coupon.id, coupon })}
                >
                  <LinearGradient colors={[coupon.color, `${coupon.color}CC`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.couponAccent} />
                  <View style={styles.couponContent}>
                    <View style={styles.couponHeader}>
                      <View style={styles.couponHeaderLeft}>
                        <View style={styles.couponCategoryPill}>
                          <Text style={styles.couponCategoryText}>{coupon.category}</Text>
                        </View>
                        {coupon.isFeatured ? (
                          <View style={styles.featuredPill}>
                            <AppIcon ionicon="sparkles" size={11} color={colors.warning} />
                          <Text style={styles.featuredText} numberOfLines={1}>
                            Featured
                          </Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={[styles.statusPill, { backgroundColor: tone.background, borderColor: tone.border }]}>
                        <Text style={[styles.statusText, { color: tone.text }]} numberOfLines={1}>
                          {coupon.status}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.couponTitle} numberOfLines={1}>
                      {coupon.title}
                    </Text>
                    <Text style={styles.couponSubtitle} numberOfLines={1}>
                      {coupon.subtitle}
                    </Text>

                    <View style={styles.codeRow}>
                      <View style={styles.codeBadge}>
                        <AppIcon ionicon="pricetag-outline" size={14} color={colors.primary} />
                        <Text style={styles.codeText} numberOfLines={1}>
                          {coupon.code}
                        </Text>
                      </View>
                      <Pressable style={styles.copyAction} onPress={() => handleCopy(coupon)}>
                        <AppIcon ionicon={copiedCode === coupon.code ? 'checkmark-circle' : 'copy-outline'} size={15} color={colors.primary} />
                        <Text style={styles.copyText} numberOfLines={1}>
                          {copiedCode === coupon.code ? 'Copied' : 'Copy'}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.metricsRow}>
                      <View style={styles.metricPill}>
                        <Text style={styles.metricPillLabel}>Reward</Text>
                        <Text style={styles.metricPillValue} numberOfLines={1}>
                          {coupon.reward}
                        </Text>
                      </View>
                      <View style={styles.metricPill}>
                        <Text style={styles.metricPillLabel}>Minimum</Text>
                        <Text style={styles.metricPillValue} numberOfLines={1}>
                          {coupon.minSpend}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.footerRow}>
                      <Text style={styles.expiresText} numberOfLines={2}>
                        {coupon.expires}
                      </Text>
                      <View style={styles.footerActions}>
                        <Pressable
                          style={styles.footerAction}
                          onPress={() => {
                            setPendingSaveId(coupon.id);
                            saveMutation.mutate({ id: coupon.id, saved: coupon.saved });
                          }}
                          disabled={isSaving}
                        >
                          <AppIcon ionicon={coupon.saved ? 'bookmark' : 'bookmark-outline'} size={16} color={colors.primary} />
                          <Text style={styles.footerActionText}>{isSaving ? 'Saving...' : coupon.saved ? 'Saved' : 'Save'}</Text>
                        </Pressable>
                        <Button
                          label={coupon.canUse ? 'Use Now' : 'View'}
                          size="sm"
                          fullWidth={false}
                          variant={coupon.canUse ? 'primary' : 'secondary'}
                          style={styles.useNowButton}
                          labelStyle={styles.useNowButtonLabel}
                          onPress={() =>
                            coupon.canUse
                              ? navigation.navigate('PaymentScreen', {
                                  coupon: {
                                    id: coupon.id,
                                    code: coupon.code,
                                    title: coupon.title,
                                    minSpend: coupon.minSpend,
                                    status: coupon.status,
                                  },
                                })
                              : navigation.navigate('CouponDetailsScreen', { couponId: coupon.id, coupon })
                          }
                        />
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })
          ) : (
            <Card>
              <Text style={styles.sectionTitle}>No coupons found</Text>
              <Text style={styles.emptyText}>Try changing filters or refresh the coupon catalog.</Text>
            </Card>
          )}
        </ScrollView>
      )}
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
    loadingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
    },
    heroCard: {
      borderRadius: 24,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroTitle: {
      marginTop: spacing.m,
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.88)',
    },
    heroStatsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroStatBox: {
      flex: 1,
      borderRadius: radius.l,
      paddingVertical: spacing.s,
      alignItems: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroStatValue: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroStatLabel: {
      marginTop: 4,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.8)',
    },
    summaryRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    filterCard: {
      marginBottom: spacing.m,
    },
    searchField: {
      marginBottom: spacing.s,
    },
    filterLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      marginTop: spacing.s,
      marginBottom: spacing.xs,
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.s,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    refreshAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    refreshText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    activityRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    activityIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activityTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    activityTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    activityMessage: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    activityTime: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
      textAlign: 'center',
    },
    couponCard: {
      flexDirection: 'row',
      borderRadius: radius.xl,
      overflow: 'hidden',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      marginBottom: spacing.s,
    },
    couponAccent: {
      width: 8,
    },
    couponContent: {
      flex: 1,
      padding: spacing.s + 2,
    },
    couponHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
    },
    couponHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexWrap: 'wrap',
      flex: 1,
      minWidth: 0,
    },
    couponCategoryPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: isDark ? colors.background : colors.surfaceAlt,
      maxWidth: '100%',
    },
    couponCategoryText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.text,
    },
    featuredPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: `${colors.warning}18`,
      maxWidth: '100%',
    },
    featuredText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.warning,
    },
    statusPill: {
      borderRadius: radius.max,
      borderWidth: 1,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      flexShrink: 0,
      maxWidth: '42%',
    },
    statusText: {
      fontFamily: fonts.bold,
      fontSize: 10,
    },
    couponTitle: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    couponSubtitle: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 10,
      lineHeight: 14,
      color: colors.body,
    },
    codeRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
      minWidth: 0,
    },
    codeBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
      flex: 1,
      minWidth: 0,
    },
    codeText: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.primary,
      letterSpacing: 0.8,
    },
    copyAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 0,
    },
    copyText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    metricsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    metricPill: {
      flex: 1,
      borderRadius: radius.l,
      paddingHorizontal: spacing.s,
      paddingVertical: 7,
      backgroundColor: isDark ? colors.background : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderLight,
      minWidth: 0,
    },
    metricPillLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.body,
    },
    metricPillValue: {
      marginTop: 2,
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
      flexShrink: 1,
    },
    footerRow: {
      marginTop: 6,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
      minWidth: 0,
    },
    expiresText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.body,
      minWidth: 0,
    },
    footerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 1,
      minWidth: 0,
    },
    footerAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 4,
      flexShrink: 1,
      minWidth: 0,
    },
    footerActionText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.primary,
      flexShrink: 1,
    },
    useNowButton: {
      minHeight: 32,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.m,
    },
    useNowButtonLabel: {
      fontSize: 11,
      lineHeight: 14,
    },
    emptyText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
  });
