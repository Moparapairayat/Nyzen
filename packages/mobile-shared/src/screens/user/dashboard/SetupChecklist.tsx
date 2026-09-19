import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

export type KycState = 'required' | 'pending' | 'rejected' | 'approved';

type SetupChecklistProps = {
  kyc: KycState;
  kycReason?: string;
  hasMoney: boolean;
  hasCard: boolean;
  onVerify: () => void;
  onAddMoney: () => void;
  onGetCard: () => void;
};

type Item = {
  key: string;
  icon: AppIconName;
  title: string;
  subtitle: string;
  done: boolean;
  tone?: 'warning' | 'danger';
  onPress: () => void;
};

/** A new account's first three steps on Home: verify, add money, get a card. Gone once all are done. */
export function SetupChecklist({
  kyc,
  kycReason,
  hasMoney,
  hasCard,
  onVerify,
  onAddMoney,
  onGetCard,
}: SetupChecklistProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const items: Item[] = [
    {
      key: 'verify',
      icon: kyc === 'pending' ? 'clock' : kyc === 'rejected' ? 'alertCircle' : 'shieldCheck',
      title:
        kyc === 'pending'
          ? 'Checking your identity'
          : kyc === 'rejected'
            ? 'Verify your identity again'
            : 'Verify your identity',
      subtitle:
        kyc === 'pending'
          ? 'Usually a few minutes. We will let you know.'
          : kyc === 'rejected'
            ? kycReason || "The last try didn't pass. It only takes 2 minutes."
            : 'About 2 minutes. Unlocks your card and transfers.',
      done: kyc === 'approved',
      tone: kyc === 'pending' ? 'warning' : kyc === 'rejected' ? 'danger' : undefined,
      onPress: onVerify,
    },
    {
      key: 'money',
      icon: 'addMoney',
      title: 'Add money',
      subtitle: 'From a card, bank or crypto wallet',
      done: hasMoney,
      onPress: onAddMoney,
    },
    {
      key: 'card',
      icon: 'card',
      title: 'Get your NyZen card',
      subtitle: kyc === 'approved' ? 'A virtual Visa or Mastercard in minutes' : 'Ready once you are verified',
      done: hasCard,
      onPress: onGetCard,
    },
  ];

  const doneCount = items.filter((item) => item.done).length;
  if (doneCount === items.length) return null;
  const nextKey = items.find((item) => !item.done)?.key;

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={styles.title}>Get set up</Text>
        <Text style={styles.count}>
          {doneCount} of {items.length} done
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(6, (doneCount / items.length) * 100)}%` }]} />
      </View>

      {items.map((item, index) => {
        const isNext = item.key === nextKey;
        const toneColor =
          item.tone === 'warning' ? colors.warning : item.tone === 'danger' ? colors.danger : colors.primary;
        return (
          <Pressable
            key={item.key}
            style={({ pressed }) => [
              styles.row,
              index > 0 && styles.rowBorder,
              pressed && !item.done && styles.pressed,
            ]}
            onPress={item.onPress}
            disabled={item.done}
            accessibilityRole="button"
            accessibilityState={{ disabled: item.done }}
            accessibilityLabel={`${item.title}${item.done ? ', done' : `. ${item.subtitle}`}`}
          >
            <View
              style={[
                styles.mark,
                item.done && { backgroundColor: colors.success },
                !item.done && isNext && { backgroundColor: toneColor },
              ]}
            >
              <AppIcon
                name={item.done ? 'check' : item.icon}
                size={item.done ? 15 : 17}
                color={item.done || isNext ? '#FFFFFF' : colors.muted}
                weight={item.done ? 'bold' : 'regular'}
              />
            </View>
            <View style={styles.text}>
              <Text style={[styles.rowTitle, item.done && styles.rowTitleDone]}>{item.title}</Text>
              {item.done ? null : (
                <Text
                  style={[styles.rowSubtitle, item.tone === 'danger' && { color: colors.danger }]}
                  numberOfLines={2}
                >
                  {item.subtitle}
                </Text>
              )}
            </View>
            {item.done ? null : (
              <AppIcon name="chevronRight" size={16} color={isNext ? toneColor : colors.muted} weight="bold" />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    wrap: {
      marginBottom: spacing.m + 4,
      paddingTop: spacing.m - 2,
      paddingHorizontal: spacing.m - 2,
      paddingBottom: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    title: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    count: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    track: {
      marginTop: spacing.s + 2,
      marginBottom: spacing.xs,
      height: 5,
      borderRadius: 3,
      overflow: 'hidden',
      backgroundColor: colors.surfaceAlt,
    },
    fill: {
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 4,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    pressed: {
      opacity: 0.7,
    },
    mark: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    text: {
      flex: 1,
    },
    rowTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowTitleDone: {
      fontFamily: fonts.regular,
      color: colors.muted,
      textDecorationLine: 'line-through',
    },
    rowSubtitle: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.body,
    },
  });
