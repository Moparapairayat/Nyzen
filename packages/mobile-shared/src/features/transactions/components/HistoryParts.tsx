import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { CURRENCY_OPTIONS, type HistoryFilterOption, type Month, shiftMonth } from '../history';

/*
 * The pieces of the transaction history above and around the list: search, the month
 * being looked at, what came in and went out, and the filter sheet.
 */

function useStyles() {
  const { colors, isDark } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors, isDark), [colors, isDark]) };
}

export function HistorySearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { colors, styles } = useStyles();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.searchBox, focused && styles.searchBoxFocused]}>
      <AppIcon name="search" size={20} color={focused ? colors.primary : colors.muted} weight="regular" />
      <TextInput
        style={styles.searchInput}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Search name, note or reference"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {value ? (
        <Pressable
          onPress={() => onChange('')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
        >
          <AppIcon name="closeCircle" size={20} color={colors.muted} weight="fill" />
        </Pressable>
      ) : null}
    </View>
  );
}

/** One month at a time, or all time: arrows step through months, the middle switches between the two. */
export function PeriodBar({
  period,
  label,
  onChange,
}: {
  period: Month | null;
  label: string;
  onChange: (next: Month | null) => void;
}) {
  const { colors, styles } = useStyles();
  const now = new Date();
  const thisMonth: Month = { year: now.getFullYear(), month: now.getMonth() };
  const atThisMonth = period?.year === thisMonth.year && period?.month === thisMonth.month;
  return (
    <View style={styles.periodBar}>
      <Pressable
        style={({ pressed }) => [styles.periodArrow, pressed && styles.periodPressed]}
        onPress={() => onChange(shiftMonth(period ?? shiftMonth(thisMonth, 1), -1))}
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        hitSlop={6}
      >
        <AppIcon name="chevronLeft" size={16} color={colors.text} weight="bold" />
      </Pressable>
      <Pressable
        style={styles.periodCenter}
        onPress={() => onChange(period ? null : thisMonth)}
        accessibilityRole="button"
        accessibilityLabel={period ? 'Show all time' : 'Show this month'}
      >
        <AppIcon name="calendar" size={15} color={colors.primary} />
        <Text style={styles.periodText}>{label}</Text>
        {period ? (
          <View style={styles.periodClear}>
            <AppIcon name="close" size={10} color={colors.muted} weight="bold" />
          </View>
        ) : null}
      </Pressable>
      <Pressable
        style={({ pressed }) => [
          styles.periodArrow,
          (!period || atThisMonth) && styles.periodArrowOff,
          pressed && styles.periodPressed,
        ]}
        onPress={() => (period && !atThisMonth ? onChange(shiftMonth(period, 1)) : undefined)}
        disabled={!period || atThisMonth}
        accessibilityRole="button"
        accessibilityLabel="Next month"
        hitSlop={6}
      >
        <AppIcon name="chevronRight" size={16} color={colors.text} weight="bold" />
      </Pressable>
    </View>
  );
}

export function MoneyInOut({ totalIn, totalOut, currency }: { totalIn: number; totalOut: number; currency: string }) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.summaryRow}>
      <View style={styles.summaryCard}>
        <View style={[styles.summaryIcon, styles.summaryIconIn]}>
          <AppIcon name="incoming" size={16} color={colors.success} weight="bold" />
        </View>
        <Text style={styles.summaryLabel}>Money in</Text>
        <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
          {formatCurrencyAmount(totalIn, currency as any)}
        </Text>
      </View>
      <View style={styles.summaryCard}>
        <View style={styles.summaryIcon}>
          <AppIcon name="outgoing" size={16} color={colors.text} weight="bold" />
        </View>
        <Text style={styles.summaryLabel}>Money out</Text>
        <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
          {formatCurrencyAmount(totalOut, currency as any)}
        </Text>
      </View>
    </View>
  );
}

function Options({
  options,
  selected,
  onSelect,
}: {
  options: HistoryFilterOption[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  const { styles } = useStyles();
  return (
    <View style={styles.optionWrap}>
      {options.map((item) => {
        const active = selected === item.value;
        return (
          <Pressable
            key={item.value}
            style={[styles.option, active && styles.optionActive]}
            onPress={() => onSelect(item.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.optionText, active && styles.optionTextActive]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type Choice = { value: string; options: HistoryFilterOption[]; onChange: (value: string) => void };

type HistoryFilterSheetProps = {
  visible: boolean;
  onClose: () => void;
  onReset: () => void;
  currency: Omit<Choice, 'options'>;
  /** Left out when the history is already one type, e.g. bill payments. */
  category?: Choice;
  status: Choice;
  order: Choice;
};

export function HistoryFilterSheet({
  visible,
  onClose,
  onReset,
  currency,
  category,
  status,
  order,
}: HistoryFilterSheetProps) {
  const { styles } = useStyles();
  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Filters</Text>
            <Pressable onPress={onReset} hitSlop={8} accessibilityRole="button">
              <Text style={styles.resetText}>Reset</Text>
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.sheetLabel}>Currency</Text>
            <Options
              options={CURRENCY_OPTIONS.map((code) => ({ value: code, label: code === 'all' ? 'All' : code }))}
              selected={currency.value}
              onSelect={currency.onChange}
            />
            {category ? (
              <>
                <Text style={styles.sheetLabel}>Type</Text>
                <Options options={category.options} selected={category.value} onSelect={category.onChange} />
              </>
            ) : null}
            <Text style={styles.sheetLabel}>Status</Text>
            <Options options={status.options} selected={status.value} onSelect={status.onChange} />
            <Text style={styles.sheetLabel}>Order</Text>
            <Options
              options={order.options.map((item) => ({
                ...item,
                label: item.value === 'latest' ? 'Newest first' : item.value === 'oldest' ? 'Oldest first' : item.label,
              }))}
              selected={order.value}
              onSelect={order.onChange}
            />
          </ScrollView>
          <Pressable style={styles.applyButton} onPress={onClose} accessibilityRole="button">
            <Text style={styles.applyText}>Show results</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    searchBox: {
      marginTop: spacing.xs,
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    searchBoxFocused: {
      borderColor: colors.primary,
    },
    searchInput: {
      flex: 1,
      height: '100%',
      paddingVertical: 0,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    periodBar: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    periodArrow: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    periodArrowOff: {
      opacity: 0.35,
    },
    periodPressed: {
      opacity: 0.7,
    },
    periodCenter: {
      flex: 1,
      height: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderRadius: 18,
      backgroundColor: colors.primarySoft,
    },
    periodText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    periodClear: {
      width: 16,
      height: 16,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    summaryRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    summaryCard: {
      flex: 1,
      padding: spacing.s + 6,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    summaryIcon: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    summaryIconIn: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    summaryLabel: {
      marginTop: spacing.s,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    summaryValue: {
      marginTop: 2,
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      maxHeight: '82%',
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
      paddingBottom: spacing.xl,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    sheetHead: {
      marginTop: spacing.m,
      marginBottom: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sheetTitle: {
      fontSize: 19,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    resetText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    sheetLabel: {
      marginTop: spacing.m,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    optionWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    option: {
      paddingHorizontal: spacing.m,
      height: 38,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1.5,
      borderColor: colors.surfaceAlt,
    },
    optionActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    optionText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    optionTextActive: {
      color: colors.primary,
    },
    applyButton: {
      marginTop: spacing.l,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    applyText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
