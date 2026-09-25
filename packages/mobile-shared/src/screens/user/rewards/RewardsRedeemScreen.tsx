import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  ChoiceChip,
  SectionLabel,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatMoney } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { type RedeemOption, formatPoints, useRewardsRedeem } from './rewardsData';

/** Turn points into money in your balance: pick a reward or an amount, see what it's worth, redeem. */
export function RewardsRedeemScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const redeem = useRewardsRedeem();
  const { policy } = redeem;
  const [pointsText, setPointsText] = useState('');
  const [optionId, setOptionId] = useState<string | null>(null);
  const [done, setDone] = useState<{ points: number; value: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(`reward-redeem:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`);

  const points = Number(pointsText) || 0;
  const option = redeem.options.find((item) => item.id === optionId) ?? null;
  const value = redeem.ratePerPoint > 0 ? points * redeem.ratePerPoint : 0;
  const valueText = option?.value || formatMoney(value, redeem.currency);
  const cap = Math.min(redeem.available, policy.max, policy.dailyLeft || policy.max);
  const problem =
    points <= 0
      ? null
      : points < policy.min
        ? `Redeem at least ${formatPoints(policy.min)}.`
        : points > redeem.available
          ? `You have ${formatPoints(redeem.available)}.`
          : points > policy.max
            ? `Up to ${formatPoints(policy.max)} at a time.`
            : policy.dailyLeft && points > policy.dailyLeft
              ? `You can redeem ${formatPoints(policy.dailyLeft)} more today.`
              : null;
  const ready = policy.canRedeem && points > 0 && !problem;

  const mutation = useMutation({
    mutationFn: () =>
      userService.redeemRewardsPoints({ points, option_id: option?.id, option_title: option?.title }, key.current),
    onSuccess: async (data) => {
      haptics.success();
      const cash = Number(data?.cash_value ?? 0);
      setDone({
        points: Number(data?.points ?? points) || points,
        value: cash > 0 ? formatMoney(cash, String(data?.currency ?? redeem.currency)) : valueText,
      });
      key.current = `reward-redeem:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
      await Promise.all(
        [['rewards-overview'], ['rewards-history'], ['rewards-redeem'], ['wallet-summary']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
    },
    onError: (err) => {
      haptics.error();
      setError(extractApiErrorMessage(err, 'We couldn’t redeem your points. Please try again.'));
    },
  });

  const pick = (item: RedeemOption) => {
    setOptionId(item.id);
    setPointsText(String(item.points));
    setError(null);
  };
  const type = (raw: string) => {
    setPointsText(raw.replace(/\D/g, '').slice(0, 7));
    setOptionId(null);
    setError(null);
  };

  if (done) {
    return (
      <ServicePage
        title="Redeemed"
        onBack={() => navigation.goBack()}
        footer={<ActionButton label="Back to rewards" onPress={() => navigation.goBack()} />}
      >
        <View style={styles.success}>
          <View style={styles.successBadge}>
            <AppIcon name="check" size={32} color="#FFFFFF" weight="bold" />
          </View>
          <Text style={styles.successValue}>{done.value}</Text>
          <Text style={styles.successText}>
            added to your {redeem.currency} balance for {formatPoints(done.points)}.
          </Text>
        </View>
        <Pressable
          style={styles.again}
          onPress={() => {
            setDone(null);
            setPointsText('');
            setOptionId(null);
          }}
          accessibilityRole="button"
        >
          <Text style={styles.againText}>Redeem more</Text>
        </Pressable>
      </ServicePage>
    );
  }

  return (
    <ServicePage
      title="Redeem points"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={
        <ActionButton
          label={ready ? `Redeem ${formatPoints(points)} for ${valueText}` : 'Redeem'}
          onPress={() => {
            setError(null);
            mutation.mutate();
          }}
          loading={mutation.isPending}
          loadingLabel="Redeeming…"
          disabled={!ready}
        />
      }
    >
      {redeem.error ? <ServiceNote tone="danger">{redeem.error}</ServiceNote> : null}
      {!policy.canRedeem && !redeem.isLoading ? (
        <ServiceNote tone="warning">{policy.blockedReason ?? 'Redeeming isn’t available right now.'}</ServiceNote>
      ) : null}

      <View style={styles.balance}>
        <View style={styles.flex}>
          <Text style={styles.balanceLabel}>You have</Text>
          <Text style={styles.balancePoints}>{formatPoints(redeem.available)}</Text>
        </View>
        {redeem.ratePerPoint > 0 ? (
          <View style={styles.rate}>
            <Text style={styles.rateText}>100 pts = {formatMoney(100 * redeem.ratePerPoint, redeem.currency)}</Text>
          </View>
        ) : null}
      </View>

      {redeem.options.length ? (
        <>
          <SectionLabel>Pick a reward</SectionLabel>
          <View style={styles.options}>
            {redeem.options.map((item) => {
              const selected = item.id === optionId;
              const affordable = item.eligible && item.points <= redeem.available;
              return (
                <Pressable
                  key={item.id}
                  style={({ pressed }) => [
                    styles.option,
                    selected && styles.optionOn,
                    !affordable && styles.optionOff,
                    pressed && affordable && styles.pressed,
                  ]}
                  onPress={() => affordable && pick(item)}
                  disabled={!affordable}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: !affordable }}
                >
                  <View style={styles.optionIcon}>
                    <AppIcon name="wallet" size={18} color={colors.primary} weight="fill" />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.optionTitle}>{item.title}</Text>
                    <Text style={styles.optionBody} numberOfLines={2}>
                      {affordable ? item.subtitle : `Needs ${formatPoints(item.points)}`}
                    </Text>
                  </View>
                  <View style={styles.optionRight}>
                    <Text style={styles.optionValue}>{item.value}</Text>
                    <Text style={styles.optionPoints}>{formatPoints(item.points)}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <SectionLabel style={styles.gap}>Or choose how many</SectionLabel>
      <View style={[styles.amount, problem ? styles.amountError : null]}>
        <TextInput
          style={styles.amountInput}
          value={pointsText}
          onChangeText={type}
          placeholder="0"
          placeholderTextColor={colors.muted}
          keyboardType="number-pad"
          accessibilityLabel="Points to redeem"
        />
        <Text style={styles.amountUnit}>pts</Text>
      </View>
      <Text style={[styles.hint, problem ? styles.hintError : null]}>
        {problem ??
          (points > 0
            ? `You’ll get ${valueText} in your ${redeem.currency} balance`
            : `From ${formatPoints(policy.min)}`)}
      </Text>
      <View style={styles.chips}>
        {[policy.min, 500, 1000]
          .filter((item, index, list) => item <= cap && list.indexOf(item) === index)
          .map((item) => (
            <ChoiceChip
              key={String(item)}
              label={formatPoints(item)}
              selected={points === item && !optionId}
              onPress={() => type(String(item))}
            />
          ))}
        {cap >= policy.min ? (
          <ChoiceChip
            label={`All · ${formatPoints(cap)}`}
            selected={points === cap && !optionId}
            onPress={() => type(String(cap))}
          />
        ) : null}
      </View>

      {error ? (
        <ServiceNote tone="danger" style={styles.gap}>
          {error}
        </ServiceNote>
      ) : null}
      <Text style={styles.rules}>
        {formatPoints(policy.min)} to {formatPoints(policy.max)} at a time
        {policy.dailyLeft ? ` · ${formatPoints(policy.dailyLeft)} left today` : ''}. Money lands in your balance
        straight away.
      </Text>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    gap: {
      marginTop: spacing.m,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    balance: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
    },
    balanceLabel: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    balancePoints: {
      marginTop: 2,
      fontSize: 26,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rate: {
      paddingHorizontal: spacing.s + 2,
      paddingVertical: 6,
      borderRadius: radius.m,
      backgroundColor: colors.surface,
    },
    rateText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    options: {
      gap: spacing.s,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    optionOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    optionOff: {
      opacity: 0.5,
    },
    optionIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    optionTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    optionBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    optionRight: {
      alignItems: 'flex-end',
    },
    optionValue: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    optionPoints: {
      marginTop: 2,
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    amount: {
      height: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    amountError: {
      borderColor: colors.danger,
    },
    amountInput: {
      flex: 1,
      height: '100%',
      fontSize: 28,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    amountUnit: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    hint: {
      marginTop: spacing.s,
      marginLeft: 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    hintError: {
      color: colors.danger,
    },
    chips: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    rules: {
      marginTop: spacing.m,
      marginBottom: spacing.m,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    success: {
      alignItems: 'center',
      paddingTop: spacing.xl,
    },
    successBadge: {
      width: 72,
      height: 72,
      borderRadius: 36,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.success,
    },
    successValue: {
      marginTop: spacing.m,
      fontSize: 38,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    successText: {
      marginTop: 4,
      textAlign: 'center',
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    again: {
      alignSelf: 'center',
      marginTop: spacing.l,
      paddingVertical: spacing.xs,
    },
    againText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
