import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type OfferPayload = {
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
  claim_code?: string;
  saved?: boolean;
  claimed?: boolean;
  claim_required?: boolean;
  can_use?: boolean;
  merchant?: { name?: string };
  terms?: string;
  how_to_use?: string[];
};

const normalizeOffer = (row: any): OfferPayload => ({
  id: String(row?.id ?? ''),
  title: String(row?.title ?? row?.heading ?? 'Offer'),
  subtitle: String(row?.subtitle ?? row?.description ?? row?.sub_heading ?? 'Special offer'),
  badge: String(row?.badge ?? row?.discount_text ?? 'Offer'),
  expires: String(row?.expires ?? 'Available now'),
  color: String(row?.color ?? '#8E44FF'),
  category: String(row?.category ?? 'General'),
  status: String(row?.status ?? 'Active'),
  minSpend: String(row?.minSpend ?? 'No minimum spend'),
  reward: String(row?.reward ?? row?.reward_text ?? row?.discount_text ?? 'Save more'),
  channel: String(row?.channel ?? 'In-app payment'),
  code: String(row?.code ?? row?.claim_code ?? '').trim() || undefined,
  claim_code: String(row?.claim_code ?? '').trim() || undefined,
  saved: Boolean(row?.saved),
  claimed: Boolean(row?.claimed),
  claim_required: Boolean(row?.claim_required),
  can_use: Boolean(row?.can_use ?? true),
  merchant: row?.merchant && typeof row.merchant === 'object' ? row.merchant : undefined,
  terms: typeof row?.terms === 'string' ? row.terms : undefined,
  how_to_use: Array.isArray(row?.how_to_use) ? row.how_to_use.map((item: any) => String(item)) : undefined,
});

export function OfferDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const seededOffer = route.params?.offer ? normalizeOffer(route.params.offer) : null;
  const offerId = String(route.params?.offerId ?? seededOffer?.id ?? '').trim();
  const [actionError, setActionError] = useState<string | null>(null);

  const detailsQuery = useQuery({
    queryKey: ['benefit-offer', offerId],
    queryFn: () => userService.getBenefitOfferDetails(offerId),
    enabled: offerId.length > 0,
  });

  const offer = useMemo(() => {
    const live = detailsQuery.data?.offer ? normalizeOffer(detailsQuery.data.offer) : null;
    return live ?? seededOffer;
  }, [detailsQuery.data?.offer, seededOffer]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!offer?.id) throw new Error('Offer not found.');
      return offer.saved ? userService.unsaveBenefitOffer(offer.id) : userService.saveBenefitOffer(offer.id);
    },
    onSuccess: async (data) => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['benefit-offers'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (offer?.id) {
        queryClient.setQueryData(['benefit-offer', offer.id], data);
      }
    },
    onError: (error) => {
      setActionError(extractApiErrorMessage(error, 'Failed to update this offer.'));
    },
  });

  const claimMutation = useMutation({
    mutationFn: async () => {
      if (!offer?.id) throw new Error('Offer not found.');
      return userService.claimBenefitOffer(offer.id);
    },
    onSuccess: async (data) => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['benefit-offers'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (offer?.id) {
        queryClient.setQueryData(['benefit-offer', offer.id], data);
      }
    },
    onError: (error) => {
      setActionError(extractApiErrorMessage(error, 'Failed to claim this offer.'));
    },
  });

  if (!offer && !detailsQuery.isLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <TopBar title="Offer Details" subtitle="Unavailable" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyText}>Offer not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const heroColors = useMemo(() => [offer?.color ?? '#8E44FF', `${offer?.color ?? '#8E44FF'}B3`], [offer?.color]);
  const canClaim = Boolean(offer?.claim_required && !offer?.claimed && String(offer?.status ?? '').toLowerCase() !== 'expired');
  const canUse = Boolean(offer?.can_use);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Offer Details" subtitle={offer?.title ?? 'Offer'} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={heroColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroBadge}>{offer?.badge}</Text>
              <Text style={styles.heroTitle}>{offer?.title}</Text>
              <Text style={styles.heroSubtitle}>{offer?.subtitle}</Text>
            </View>
            <View style={styles.heroStatus}>
              <Ionicons name="checkmark-circle-outline" size={16} color={colors.white} />
              <Text style={styles.heroStatusText}>{offer?.status}</Text>
            </View>
          </View>
          <View style={styles.heroMetaRow}>
            <View style={styles.heroPill}>
              <Ionicons name="calendar-outline" size={12} color={colors.white} />
              <Text style={styles.heroPillText}>{offer?.expires}</Text>
            </View>
            <View style={styles.heroPill}>
              <Ionicons name="card-outline" size={12} color={colors.white} />
              <Text style={styles.heroPillText}>{offer?.minSpend}</Text>
            </View>
            <View style={styles.heroPill}>
              <Ionicons name="location-outline" size={12} color={colors.white} />
              <Text style={styles.heroPillText}>{offer?.channel}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Benefits</Text>
          <View style={styles.detailRow}><Text style={styles.detailLabel}>Reward</Text><Text style={styles.detailValue}>{offer?.reward}</Text></View>
          <View style={styles.detailRow}><Text style={styles.detailLabel}>Category</Text><Text style={styles.detailValue}>{offer?.category}</Text></View>
          <View style={styles.detailRow}><Text style={styles.detailLabel}>Merchant</Text><Text style={styles.detailValue}>{offer?.merchant?.name ?? offer?.title}</Text></View>
          {offer?.code ? <View style={styles.detailRow}><Text style={styles.detailLabel}>Offer Code</Text><Text style={styles.detailValue}>{offer.code}</Text></View> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>How to use</Text>
          {(offer?.how_to_use?.length ? offer.how_to_use : [
            'Open NyZen payment and select this offer.',
            offer?.claim_required ? 'Claim the offer before paying.' : 'Continue to merchant payment.',
            'Savings will be applied automatically at confirmation.',
          ]).map((step, index) => (
            <View key={`${step}-${index}`} style={styles.stepRow}>
              <View style={styles.stepIcon}><Text style={styles.stepNumber}>{index + 1}</Text></View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Terms</Text>
          <Text style={styles.termsText}>{offer?.terms ?? 'Offer valid on eligible NyZen wallet payments only.'}</Text>
        </Card>

        {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}

        <View style={styles.actionRow}>
          {canClaim ? (
            <Button label={claimMutation.isPending ? 'Claiming...' : 'Claim Offer'} disabled={claimMutation.isPending} onPress={() => claimMutation.mutate()} />
          ) : null}
          <Button
            label={canUse ? 'Use Offer' : 'Offer Unavailable'}
            disabled={!canUse}
            onPress={() => navigation.navigate('PaymentScreen', { offer })}
          />
          <Pressable style={styles.secondaryAction} onPress={() => saveMutation.mutate()}>
            <Ionicons name={offer?.saved ? 'bookmark' : 'bookmark-outline'} size={16} color={colors.primary} />
            <Text style={styles.secondaryText}>{offer?.saved ? 'Saved' : 'Save for later'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.l },
    emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.body },
    heroCard: { borderRadius: radius.xl, padding: spacing.m, marginBottom: spacing.m },
    heroRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.m },
    heroBadge: {
      fontFamily: fonts.bold, fontSize: 11, color: colors.white, paddingHorizontal: spacing.s, paddingVertical: 4,
      borderRadius: radius.max, backgroundColor: 'rgba(255,255,255,0.2)', alignSelf: 'flex-start',
    },
    heroTitle: { marginTop: spacing.s, fontFamily: fonts.bold, fontSize: 18, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.86)' },
    heroStatus: {
      flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.s, paddingVertical: 4,
      borderRadius: radius.max, backgroundColor: 'rgba(255,255,255,0.2)',
    },
    heroStatusText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroMetaRow: { marginTop: spacing.m, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
    heroPill: {
      flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.s, paddingVertical: 4,
      borderRadius: radius.max, backgroundColor: 'rgba(255,255,255,0.18)',
    },
    heroPillText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    detailRow: {
      flexDirection: 'row', justifyContent: 'space-between', gap: spacing.s, paddingVertical: spacing.s,
      borderBottomWidth: 1, borderBottomColor: colors.borderLight,
    },
    detailLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    detailValue: { flex: 1, textAlign: 'right', fontFamily: fonts.bold, fontSize: 12, color: colors.text },
    stepRow: { flexDirection: 'row', gap: spacing.s, paddingVertical: spacing.s },
    stepIcon: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
    stepNumber: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
    stepText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    termsText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    errorText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.danger, textAlign: 'center' },
    actionRow: { marginTop: spacing.m, gap: spacing.s },
    secondaryAction: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'center' },
    secondaryText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  });
