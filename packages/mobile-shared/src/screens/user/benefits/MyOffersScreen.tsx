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
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Chip, Input, StatCard, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type PrimaryTab = 'all' | 'ready' | 'saved' | 'claimed' | 'used';
type StatusFilter = 'All' | 'Active' | 'Expiring' | 'Redeemed' | 'Expired';

type OfferCard = {
  id: string;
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
  code?: string;
  claimCode?: string;
  saved: boolean;
  savedAt?: string;
  claimed: boolean;
  claimedAt?: string;
  redeemedAt?: string;
  claimRequired: boolean;
  canUse: boolean;
  merchant?: { name?: string };
  isFeatured: boolean;
  lastPaymentReference?: string | null;
  redeemCount: number;
};

type ActivityItem = {
  type: string;
  title: string;
  message: string;
  timestamp?: string;
  relativeTime?: string;
  offerId?: string;
  color: string;
};

const PRIMARY_TABS: Array<{ key: PrimaryTab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'ready', label: 'Ready' },
  { key: 'saved', label: 'Saved' },
  { key: 'claimed', label: 'Claimed' },
  { key: 'used', label: 'Used' },
];

const STATUS_TABS: StatusFilter[] = ['All', 'Active', 'Expiring', 'Redeemed', 'Expired'];

const normalizeOffer = (row: any): OfferCard => ({
  id: String(row?.id ?? ''),
  title: String(row?.title ?? row?.heading ?? 'Offer'),
  subtitle: String(row?.subtitle ?? row?.description ?? row?.sub_heading ?? 'Special offer'),
  badge: String(row?.badge ?? row?.discount_text ?? 'Offer'),
  expires: String(row?.expires ?? 'Available now'),
  color: String(row?.color ?? '#8E44FF'),
  category: String(row?.category ?? 'General'),
  status: String(row?.status ?? 'Active'),
  minSpend: String(row?.minSpend ?? 'No minimum spend'),
  reward: String(row?.reward ?? row?.reward_text ?? row?.discount_text ?? 'Savings available'),
  channel: String(row?.channel ?? 'Wallet payment'),
  code: String(row?.code ?? '').trim() || undefined,
  claimCode: String(row?.claim_code ?? '').trim() || undefined,
  saved: Boolean(row?.saved),
  savedAt: typeof row?.saved_at === 'string' ? row.saved_at : undefined,
  claimed: Boolean(row?.claimed),
  claimedAt: typeof row?.claimed_at === 'string' ? row.claimed_at : undefined,
  redeemedAt: typeof row?.redeemed_at === 'string' ? row.redeemed_at : undefined,
  claimRequired: Boolean(row?.claim_required),
  canUse: Boolean(row?.can_use),
  merchant: row?.merchant && typeof row.merchant === 'object' ? row.merchant : undefined,
  isFeatured: Boolean(row?.is_featured),
  lastPaymentReference: typeof row?.last_payment_reference === 'string' ? row.last_payment_reference : undefined,
  redeemCount: Number(row?.redeem_count ?? 0),
});

const normalizeActivity = (row: any): ActivityItem => ({
  type: String(row?.type ?? 'saved'),
  title: String(row?.title ?? 'Offer'),
  message: String(row?.message ?? 'Offer activity'),
  timestamp: typeof row?.timestamp === 'string' ? row.timestamp : undefined,
  relativeTime: typeof row?.relative_time === 'string' ? row.relative_time : undefined,
  offerId: row?.offer_id !== undefined && row?.offer_id !== null ? String(row.offer_id) : undefined,
  color: String(row?.color ?? '#8E44FF'),
});

function getActivityIcon(type: string): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case 'claimed':
      return 'ticket-outline';
    case 'redeemed':
      return 'checkmark-done-outline';
    default:
      return 'bookmark-outline';
  }
}

function getStatusColors(status: string, colors: ReturnType<typeof useTheme>['colors']) {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'redeemed') {
    return { backgroundColor: `${colors.success}22`, borderColor: `${colors.success}40`, textColor: colors.success };
  }
  if (normalized === 'expired') {
    return { backgroundColor: `${colors.danger}18`, borderColor: `${colors.danger}3D`, textColor: colors.danger };
  }
  if (normalized === 'expiring') {
    return { backgroundColor: `${colors.warning}20`, borderColor: `${colors.warning}3D`, textColor: colors.warning };
  }

  return { backgroundColor: colors.primarySoft, borderColor: `${colors.primary}30`, textColor: colors.primary };
}

export function MyOffersScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, gradients, shadows, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, gradients, shadows, isDark), [colors, gradients, shadows, isDark]);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<PrimaryTab>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingSaveId, setPendingSaveId] = useState<string | null>(null);
  const [pendingClaimId, setPendingClaimId] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const params: Record<string, any> = {};

    if (search.trim()) params.search = search.trim();
    if (categoryFilter !== 'All') params.category = categoryFilter;

    if (activeTab === 'ready') {
      params.can_use = true;
    } else if (activeTab === 'saved') {
      params.saved = true;
    } else if (activeTab === 'claimed') {
      params.claimed = true;
    } else if (activeTab === 'used') {
      params.status = 'Redeemed';
    } else if (statusFilter !== 'All') {
      params.status = statusFilter;
    }

    return params;
  }, [activeTab, categoryFilter, search, statusFilter]);

  const offersQuery = useQuery({
    queryKey: ['benefit-offers', 'my', queryParams],
    queryFn: () => userService.getBenefitsOffers(queryParams),
  });

  const summary = useMemo(() => {
    const raw = offersQuery.data?.meta?.summary;

    return {
      all: Number(raw?.all ?? 0),
      active: Number(raw?.active ?? 0),
      expiring: Number(raw?.expiring ?? 0),
      redeemed: Number(raw?.redeemed ?? 0),
      expired: Number(raw?.expired ?? 0),
      saved: Number(raw?.saved ?? 0),
      claimed: Number(raw?.claimed ?? 0),
      readyToUse: Number(raw?.ready_to_use ?? 0),
    };
  }, [offersQuery.data?.meta?.summary]);

  const categories = useMemo(() => {
    const raw = Array.isArray(offersQuery.data?.meta?.categories) ? offersQuery.data?.meta?.categories : [];
    return ['All', ...raw.map((value: any) => String(value)).filter((value: string) => value.trim().length > 0)];
  }, [offersQuery.data?.meta?.categories]);

  const offerRows = useMemo(
    () => (Array.isArray(offersQuery.data?.offers) ? offersQuery.data.offers.map(normalizeOffer) : []),
    [offersQuery.data?.offers],
  );

  const displayOffers = useMemo(() => {
    if (activeTab === 'claimed') {
      return offerRows.filter((offer) => offer.claimed && offer.status !== 'Redeemed' && offer.status !== 'Expired');
    }

    if (activeTab === 'used') {
      return offerRows.filter((offer) => offer.status === 'Redeemed' || Boolean(offer.redeemedAt));
    }

    return offerRows;
  }, [activeTab, offerRows]);

  const recentActivity = useMemo(
    () =>
      Array.isArray(offersQuery.data?.recent_activity)
        ? offersQuery.data.recent_activity.map(normalizeActivity).slice(0, 4)
        : [],
    [offersQuery.data?.recent_activity],
  );

  const saveMutation = useMutation({
    mutationFn: async (payload: { id: string; saved: boolean }) =>
      payload.saved ? userService.unsaveBenefitOffer(payload.id) : userService.saveBenefitOffer(payload.id),
    onSuccess: async (_data, variables) => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['benefit-offers'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['benefit-offer', variables.id] });
    },
    onError: (error) => {
      setActionError(extractApiErrorMessage(error, 'Failed to update this offer.'));
    },
    onSettled: () => {
      setPendingSaveId(null);
    },
  });

  const claimMutation = useMutation({
    mutationFn: async (payload: { id: string }) => userService.claimBenefitOffer(payload.id),
    onSuccess: async (_data, variables) => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['benefit-offers'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['benefit-offer', variables.id] });
    },
    onError: (error) => {
      setActionError(extractApiErrorMessage(error, 'Failed to claim this offer.'));
    },
    onSettled: () => {
      setPendingClaimId(null);
    },
  });

  const isInitialLoading = offersQuery.isLoading && !offersQuery.data;
  const queryError = offersQuery.isError
    ? extractApiErrorMessage(offersQuery.error, 'Unable to load your offers right now.')
    : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="My Offers"
        subtitle="Saved rewards, claimed deals, and ready-to-use payment offers"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />

      {isInitialLoading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading your offers</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={offersQuery.isRefetching} onRefresh={() => offersQuery.refetch()} tintColor={colors.primary} />}
          showsVerticalScrollIndicator={false}
        >
          <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroPill}>
                <Ionicons name="sparkles-outline" size={14} color={colors.white} />
                <Text style={styles.heroPillText}>Payment Offers</Text>
              </View>
              <View style={styles.heroPill}>
                <Ionicons name="shield-checkmark-outline" size={14} color={colors.white} />
                <Text style={styles.heroPillText}>Real-time Status</Text>
              </View>
            </View>
            <Text style={styles.heroTitle}>Keep your best offers ready before you pay.</Text>
            <Text style={styles.heroSubtitle}>
              Save deals, claim limited rewards, and use them directly at payment confirmation.
            </Text>
            <View style={styles.heroStatsRow}>
              <View style={styles.heroStatBox}>
                <Text style={styles.heroStatValue}>{summary.readyToUse}</Text>
                <Text style={styles.heroStatLabel}>Ready</Text>
              </View>
              <View style={styles.heroStatBox}>
                <Text style={styles.heroStatValue}>{summary.saved}</Text>
                <Text style={styles.heroStatLabel}>Saved</Text>
              </View>
              <View style={styles.heroStatBox}>
                <Text style={styles.heroStatValue}>{summary.claimed}</Text>
                <Text style={styles.heroStatLabel}>Claimed</Text>
              </View>
            </View>
          </LinearGradient>

          <View style={styles.summaryRow}>
            <StatCard label="All Offers" value={String(summary.all)} helper="Live catalog" />
            <StatCard label="Expiring" value={String(summary.expiring)} helper="Needs attention" />
            <StatCard label="Redeemed" value={String(summary.redeemed)} helper="Already used" />
          </View>

          <Card style={styles.filterCard}>
            <Input
              label="Search offers"
              placeholder="Search merchant, code, or reward"
              value={search}
              onChangeText={setSearch}
              leftAdornment={<Ionicons name="search-outline" size={18} color={colors.muted} />}
              rightAdornment={
                search.trim() ? (
                  <Pressable onPress={() => setSearch('')}>
                    <Ionicons name="close-circle" size={18} color={colors.muted} />
                  </Pressable>
                ) : null
              }
              dense
              containerStyle={styles.searchField}
            />

            <Text style={styles.filterLabel}>Offer bucket</Text>
            <View style={styles.filterRow}>
              {PRIMARY_TABS.map((tab) => (
                <Chip key={tab.key} label={tab.label} selected={activeTab === tab.key} onPress={() => setActiveTab(tab.key)} />
              ))}
            </View>

            <Text style={styles.filterLabel}>Offer status</Text>
            <View style={styles.filterRow}>
              {STATUS_TABS.map((status) => (
                <Chip
                  key={status}
                  label={status}
                  selected={statusFilter === status}
                  onPress={() => setStatusFilter(status)}
                />
              ))}
            </View>

            <Text style={styles.filterLabel}>Category</Text>
            <View style={styles.filterRow}>
              {categories.map((category) => (
                <Chip
                  key={category}
                  label={category}
                  selected={categoryFilter === category}
                  onPress={() => setCategoryFilter(category)}
                />
              ))}
            </View>
          </Card>

          {recentActivity.length > 0 ? (
            <Card>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Recent Offer Activity</Text>
                <Pressable onPress={() => offersQuery.refetch()} style={styles.refreshAction}>
                  <Ionicons name="refresh-outline" size={14} color={colors.primary} />
                  <Text style={styles.refreshText}>Refresh</Text>
                </Pressable>
              </View>
              {recentActivity.map((activity) => (
                <Pressable
                  key={`${activity.type}-${activity.offerId ?? activity.timestamp}`}
                  onPress={() =>
                    activity.offerId
                      ? navigation.navigate('OfferDetailsScreen', { offerId: activity.offerId })
                      : undefined
                  }
                  style={styles.activityRow}
                >
                  <View style={[styles.activityIcon, { backgroundColor: `${activity.color}18` }]}>
                    <Ionicons name={getActivityIcon(activity.type)} size={16} color={activity.color} />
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

          {displayOffers.length > 0 ? (
            displayOffers.map((offer) => {
              const statusColors = getStatusColors(offer.status, colors);
              const isSaving = pendingSaveId === offer.id && saveMutation.isPending;
              const isClaiming = pendingClaimId === offer.id && claimMutation.isPending;

              return (
                <Pressable
                  key={offer.id}
                  onPress={() => navigation.navigate('OfferDetailsScreen', { offerId: offer.id, offer })}
                  style={[styles.offerCard, shadows.soft]}
                >
                  <LinearGradient colors={[offer.color, `${offer.color}CC`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.offerAccent} />
                  <View style={styles.offerContent}>
                    <View style={styles.offerHeader}>
                      <View style={styles.offerHeaderLeft}>
                        <View style={styles.offerCategoryPill}>
                          <Text style={styles.offerCategoryText}>{offer.category}</Text>
                        </View>
                        {offer.isFeatured ? (
                          <View style={styles.featuredPill}>
                            <Ionicons name="star" size={11} color={colors.warning} />
                            <Text style={styles.featuredText}>Featured</Text>
                          </View>
                        ) : null}
                      </View>
                      <Pressable
                        hitSlop={8}
                        onPress={() => {
                          setPendingSaveId(offer.id);
                          saveMutation.mutate({ id: offer.id, saved: offer.saved });
                        }}
                        style={styles.saveAction}
                      >
                        <Ionicons
                          name={offer.saved ? 'bookmark' : 'bookmark-outline'}
                          size={18}
                          color={offer.saved ? colors.primary : colors.muted}
                        />
                        <Text style={styles.saveActionText}>
                          {isSaving ? 'Saving...' : offer.saved ? 'Saved' : 'Save'}
                        </Text>
                      </Pressable>
                    </View>

                    <Text style={styles.offerTitle}>{offer.title}</Text>
                    <Text style={styles.offerSubtitle}>{offer.subtitle}</Text>

                    <View style={styles.metaRow}>
                      <View style={[styles.metaPill, { backgroundColor: statusColors.backgroundColor, borderColor: statusColors.borderColor }]}>
                        <Text style={[styles.metaPillText, { color: statusColors.textColor }]}>{offer.status}</Text>
                      </View>
                      <View style={styles.metaPill}>
                        <Ionicons name="pricetag-outline" size={12} color={colors.primary} />
                        <Text style={styles.metaNeutralText}>{offer.badge}</Text>
                      </View>
                      <View style={styles.metaPill}>
                        <Ionicons name="card-outline" size={12} color={colors.primary} />
                        <Text style={styles.metaNeutralText}>{offer.minSpend}</Text>
                      </View>
                    </View>

                    <View style={styles.offerMetricsRow}>
                      <View style={styles.metricBox}>
                        <Text style={styles.metricLabel}>Reward</Text>
                        <Text style={styles.metricValue}>{offer.reward}</Text>
                      </View>
                      <View style={styles.metricBox}>
                        <Text style={styles.metricLabel}>Channel</Text>
                        <Text style={styles.metricValue}>{offer.channel}</Text>
                      </View>
                    </View>

                    <View style={styles.offerFooter}>
                      <View style={styles.offerFooterLeft}>
                        <Text style={styles.footerLabel}>Expires</Text>
                        <Text style={styles.footerValue}>{offer.expires}</Text>
                        {offer.code ? <Text style={styles.footerCode}>Code: {offer.code}</Text> : null}
                      </View>
                      <View style={styles.offerFooterActions}>
                        {offer.claimRequired && !offer.claimed && offer.status !== 'Expired' ? (
                          <Button
                            label={isClaiming ? 'Claiming...' : 'Claim'}
                            size="sm"
                            fullWidth={false}
                            disabled={isClaiming}
                            onPress={() => {
                              setPendingClaimId(offer.id);
                              claimMutation.mutate({ id: offer.id });
                            }}
                          />
                        ) : null}
                        <Button
                          label={offer.canUse ? 'Use Now' : 'Details'}
                          size="sm"
                          variant={offer.canUse ? 'primary' : 'secondary'}
                          fullWidth={false}
                          onPress={() =>
                            offer.canUse
                              ? navigation.navigate('PaymentScreen', { offer })
                              : navigation.navigate('OfferDetailsScreen', { offerId: offer.id, offer })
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
              <View style={styles.emptyState}>
                <View style={styles.emptyIconWrap}>
                  <Ionicons name="pricetags-outline" size={24} color={colors.primary} />
                </View>
                <Text style={styles.emptyTitle}>No offers matched this view</Text>
                <Text style={styles.emptySubtitle}>
                  Change the bucket, category, or search term to load another set of payment offers.
                </Text>
                <Button
                  label="Reset Filters"
                  variant="secondary"
                  onPress={() => {
                    setSearch('');
                    setActiveTab('all');
                    setStatusFilter('All');
                    setCategoryFilter('All');
                  }}
                />
              </View>
            </Card>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const createStyles = (
  colors: ReturnType<typeof useTheme>['colors'],
  gradients: ReturnType<typeof useTheme>['gradients'],
  shadows: ReturnType<typeof useTheme>['shadows'],
  isDark: boolean,
) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    loadingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      padding: spacing.l,
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.body,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
      ...shadows.lift,
    },
    heroTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 22,
      lineHeight: 28,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 19,
      color: 'rgba(255,255,255,0.88)',
    },
    heroStatsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroStatBox: {
      flex: 1,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.14)',
      alignItems: 'center',
    },
    heroStatValue: {
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.white,
    },
    heroStatLabel: {
      marginTop: spacing.xxs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.86)',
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
      marginTop: spacing.s,
      marginBottom: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    refreshAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    refreshText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    activityRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    activityIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activityTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    activityTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    activityMessage: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 17,
      color: colors.body,
    },
    activityTime: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    errorText: {
      marginBottom: spacing.s,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    offerCard: {
      flexDirection: 'row',
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.borderLight,
      overflow: 'hidden',
      marginBottom: spacing.m,
    },
    offerAccent: {
      width: 8,
    },
    offerContent: {
      flex: 1,
      padding: spacing.m,
    },
    offerHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
    },
    offerHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.xs,
      flex: 1,
    },
    offerCategoryPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 1,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
    },
    offerCategoryText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.body,
    },
    featuredPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 1,
      borderRadius: radius.max,
      backgroundColor: `${colors.warning}18`,
    },
    featuredText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.warning,
    },
    saveAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xs,
    },
    saveActionText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    offerTitle: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 17,
      lineHeight: 22,
      color: colors.text,
    },
    offerSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 19,
      color: colors.body,
    },
    metaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
      marginTop: spacing.s + 2,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 1,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    metaPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    metaNeutralText: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    offerMetricsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    metricBox: {
      flex: 1,
      padding: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.background : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    metricLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    metricValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 12,
      lineHeight: 17,
      color: colors.text,
    },
    offerFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
      gap: spacing.s,
      marginTop: spacing.m,
      paddingTop: spacing.m,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    offerFooterLeft: {
      flex: 1,
      minWidth: 0,
    },
    footerLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    footerValue: {
      marginTop: spacing.xxs,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    footerCode: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    offerFooterActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      gap: spacing.s,
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: spacing.l,
    },
    emptyIconWrap: {
      width: 54,
      height: 54,
      borderRadius: 27,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.s,
    },
    emptyTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    emptySubtitle: {
      marginTop: spacing.xs,
      marginBottom: spacing.m,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 19,
      color: colors.body,
    },
  });
