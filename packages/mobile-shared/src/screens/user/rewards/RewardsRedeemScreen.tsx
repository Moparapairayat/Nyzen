import React, { useMemo, useState } from 'react';
import { Alert, ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Chip, Input, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type RedeemOption = {
  id: string;
  title: string;
  subtitle: string;
  points: number;
  value: string;
  eligible: boolean;
};

type RedeemPolicy = {
  can_redeem: boolean;
  blocked_reason: string | null;
  min_points_per_redeem: number;
  max_points_per_redeem: number;
  daily_remaining_points: number;
};

const formatPoints = (value: number) => `${Math.abs(Math.round(value)).toLocaleString()} pts`;

const normalizeOption = (row: any, index: number): RedeemOption => ({
  id: String(row?.id ?? `redeem-${index}`),
  title: String(row?.title ?? 'Reward option'),
  subtitle: String(row?.subtitle ?? ''),
  points: Number(row?.points ?? 0),
  value: String(row?.value ?? ''),
  eligible: Boolean(row?.eligible ?? false),
});

const normalizePolicy = (row: any): RedeemPolicy => ({
  can_redeem: Boolean(row?.can_redeem ?? false),
  blocked_reason: typeof row?.blocked_reason === 'string' ? row.blocked_reason : null,
  min_points_per_redeem: Number(row?.min_points_per_redeem ?? 100),
  max_points_per_redeem: Number(row?.max_points_per_redeem ?? 5000),
  daily_remaining_points: Number(row?.daily_remaining_points ?? 0),
});

export function RewardsRedeemScreen() {
  const queryClient = useQueryClient();
  const { colors, gradients, shadows, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, gradients, shadows, isDark), [colors, gradients, shadows, isDark]);
  const [pointsInput, setPointsInput] = useState('');
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);

  const redeemQuery = useQuery({
    queryKey: ['rewards-redeem'],
    queryFn: () => userService.getRewardsRedeemCatalog(),
  });

  const availablePoints = Number(redeemQuery.data?.available_points ?? 0);
  const currency = String(redeemQuery.data?.currency ?? 'USD');
  const rateLabel = String(redeemQuery.data?.rate_label ?? `100 points = 1.00 ${currency}`);
  const ratePerPoint = Number(redeemQuery.data?.rate_per_point ?? 0);
  const policy = useMemo(() => normalizePolicy(redeemQuery.data?.policy), [redeemQuery.data?.policy]);
  const options = useMemo(
    () => (Array.isArray(redeemQuery.data?.options) ? redeemQuery.data.options.map((row: any, index: number) => normalizeOption(row, index)) : []),
    [redeemQuery.data?.options],
  );

  const pointsValue = Number(pointsInput) || 0;
  const selectedOption = options.find((option) => option.id === selectedOptionId) ?? null;
  const estimatedValue = selectedOption?.value ?? `${(pointsValue * ratePerPoint).toFixed(2)} ${currency}`;
  const errorText = redeemQuery.isError
    ? extractApiErrorMessage(redeemQuery.error, 'Unable to load redeem options right now.')
    : null;

  const redeemMutation = useMutation({
    mutationFn: async (payload: { points: number; option?: RedeemOption | null }) =>
      userService.redeemRewardsPoints(
        {
          points: payload.points,
          option_id: payload.option?.id,
          option_title: payload.option?.title,
        },
        `reward-redeem:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      ),
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['rewards-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['rewards-history'] }),
        queryClient.invalidateQueries({ queryKey: ['rewards-redeem'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet-transactions-history'] }),
      ]);
      setPointsInput('');
      setSelectedOptionId(null);
      const cashValue = Number(data?.cash_value ?? 0);
      const successCredit =
        cashValue > 0
          ? `${cashValue.toFixed(2)} ${String(data?.currency ?? currency)}`
          : estimatedValue;
      Alert.alert(
        'Redeem Successful',
        `${formatPoints(Number(data?.points ?? 0))} redeemed for ${successCredit}.`,
      );
    },
    onError: (error) => {
      Alert.alert('Redeem Failed', extractApiErrorMessage(error, 'Redeem failed. Please try again.'));
    },
  });

  const canSubmit =
    policy.can_redeem &&
    pointsValue >= policy.min_points_per_redeem &&
    pointsValue <= policy.max_points_per_redeem &&
    pointsValue <= availablePoints &&
    pointsValue <= policy.daily_remaining_points;

  const handleSelectOption = (option: RedeemOption) => {
    setSelectedOptionId(option.id);
    setPointsInput(String(option.points));
  };

  const handleRedeem = () => {
    if (!policy.can_redeem) {
      Alert.alert('Redeem Unavailable', policy.blocked_reason ?? 'Redeem is currently unavailable.');
      return;
    }
    redeemMutation.mutate({ points: pointsValue, option: selectedOption });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Redeem Points" subtitle="Convert points into wallet rewards" />
      {redeemQuery.isLoading && !redeemQuery.data ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading redeem options</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
            <View style={styles.heroRow}>
              <View>
                <Text style={styles.heroLabel}>Available balance</Text>
                <Text style={styles.heroValue}>{formatPoints(availablePoints)}</Text>
                <Text style={styles.heroSubtitle}>{rateLabel}</Text>
              </View>
              <View style={styles.heroPill}>
                <AppIcon ionicon="wallet-outline" size={14} color={colors.white} />
                <Text style={styles.heroPillText}>{currency} wallet credit</Text>
              </View>
            </View>
          </LinearGradient>

          <Card>
            <Text style={styles.sectionTitle}>Redeem Rules</Text>
            {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
            <View style={styles.ruleRow}>
              <Text style={styles.ruleLabel}>Minimum</Text>
              <Text style={styles.ruleValue}>{formatPoints(policy.min_points_per_redeem)}</Text>
            </View>
            <View style={styles.ruleRow}>
              <Text style={styles.ruleLabel}>Maximum</Text>
              <Text style={styles.ruleValue}>{formatPoints(policy.max_points_per_redeem)}</Text>
            </View>
            <View style={styles.ruleRow}>
              <Text style={styles.ruleLabel}>Daily remaining</Text>
              <Text style={styles.ruleValue}>{formatPoints(policy.daily_remaining_points)}</Text>
            </View>
            {!policy.can_redeem ? <Text style={styles.warningText}>{policy.blocked_reason ?? 'Redeem is currently unavailable.'}</Text> : null}
          </Card>

          <Card>
            <Text style={styles.sectionTitle}>Featured Rewards</Text>
            <View style={styles.optionGrid}>
              {options.map((option) => {
                const active = option.id === selectedOptionId;
                return (
                  <Pressable
                    key={option.id}
                    style={[styles.optionCard, active && styles.optionCardActive, !option.eligible && styles.optionCardDisabled]}
                    onPress={() => handleSelectOption(option)}
                    disabled={!option.eligible || redeemMutation.isPending}
                  >
                    <View style={styles.optionHeader}>
                      <Text style={styles.optionTitle}>{option.title}</Text>
                      {active ? <AppIcon ionicon="checkmark-circle" size={18} color={colors.primary} /> : null}
                    </View>
                    <Text style={styles.optionSubtitle} numberOfLines={2}>{option.subtitle || 'Wallet cashback reward'}</Text>
                    <View style={styles.optionMetaRow}>
                      <Chip label={formatPoints(option.points)} />
                      <Chip label={option.value} />
                    </View>
                    {!option.eligible ? <Text style={styles.optionHint}>Not enough points</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          </Card>

          <Card>
            <Text style={styles.sectionTitle}>Custom Redeem</Text>
            <Input
              label="Points"
              placeholder="Enter redeem points"
              keyboardType="numeric"
              value={pointsInput}
              onChangeText={(value) => {
                setSelectedOptionId(null);
                setPointsInput(value);
              }}
            />
            <View style={styles.estimateRow}>
              <View>
                <Text style={styles.estimateLabel}>Estimated wallet credit</Text>
                <Text style={styles.estimateValue}>{estimatedValue}</Text>
              </View>
              <View style={styles.estimatePill}>
                <Text style={styles.estimatePillText}>{formatPoints(pointsValue)}</Text>
              </View>
            </View>
            <Button
              label={redeemMutation.isPending ? 'Processing...' : 'Redeem to Wallet'}
              onPress={handleRedeem}
              disabled={redeemMutation.isPending || !canSubmit}
            />
          </Card>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const createStyles = (
  colors: typeof import('../../../components/ui/theme').lightColors,
  gradients: typeof import('../../../components/ui/theme').lightGradients,
  shadows: typeof import('../../../components/ui/theme').lightShadows,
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
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 13,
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
    heroRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.8)',
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.86)',
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
    },
    ruleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.xs + 2,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    ruleLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    ruleValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    warningText: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.danger,
    },
    optionGrid: {
      gap: spacing.s,
    },
    optionCard: {
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      padding: spacing.s,
    },
    optionCardActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    optionCardDisabled: {
      opacity: 0.6,
    },
    optionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    optionTitle: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    optionSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    optionMetaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
      marginTop: spacing.s,
    },
    optionHint: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.warning,
    },
    estimateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    estimateLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    estimateValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    estimatePill: {
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    estimatePillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
  });
