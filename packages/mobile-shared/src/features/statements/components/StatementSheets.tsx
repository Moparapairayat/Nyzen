import React, { useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { ActionButton, fonts, radius, spacing } from '../../../ui';
import { haptics } from '../../../lib/device/haptics';
import { useTheme } from '../../../lib/hooks/useTheme';
import { CATEGORIES, STATUSES, type Category, type Status, parseDate, shortDate } from '../statementEntries';

/*
 * The statement's bottom sheets: narrowing it down, choosing a custom period,
 * and where it is emailed.
 */

function useStyles() {
  const { colors } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) };
}

/** A sheet that slides up over a dimmed screen; tapping outside closes it. */
export function BottomSheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const { styles } = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
          <View style={styles.sheetHandle} />
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function OptionGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ key: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const { styles } = useStyles();
  return (
    <>
      <Text style={styles.filterLabel}>{label}</Text>
      <View style={styles.optionWrap}>
        {options.map((item) => {
          const on = value === item.key;
          return (
            <Pressable
              key={item.key}
              style={[styles.option, on && styles.optionOn]}
              onPress={() => {
                haptics.select();
                onChange(item.key);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.optionText, on && styles.optionTextOn]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

export function FilterSheetBody({
  category,
  status,
  onCategory,
  onStatus,
  onDone,
}: {
  category: Category;
  status: Status;
  onCategory: (value: Category) => void;
  onStatus: (value: Status) => void;
  onDone: () => void;
}) {
  const { styles } = useStyles();
  const filtered = category !== 'all' || status !== 'all';
  return (
    <>
      <View style={styles.sheetHeadRow}>
        <Text style={styles.sheetTitle}>Filters</Text>
        {filtered ? (
          <Pressable
            onPress={() => {
              onCategory('all');
              onStatus('all');
            }}
            hitSlop={8}
            accessibilityRole="button"
          >
            <Text style={styles.resetText}>Reset</Text>
          </Pressable>
        ) : null}
      </View>
      <OptionGroup label="Type" options={CATEGORIES} value={category} onChange={onCategory} />
      <OptionGroup label="Status" options={STATUSES} value={status} onChange={onStatus} />
      <Text style={styles.filterNote}>The PDF and email follow these filters too.</Text>
      <View style={styles.sheetAction}>
        <ActionButton label="Show results" onPress={onDone} />
      </View>
    </>
  );
}

export type DateRange = { from: string; to: string };

export function CustomPeriodSheetBody({
  draft,
  iosPicker,
  onPick,
  onDate,
  onApply,
}: {
  draft: DateRange;
  /** On iOS the picker shows inline, under the field being set. */
  iosPicker: 'from' | 'to' | null;
  onPick: (which: 'from' | 'to') => void;
  onDate: (which: 'from' | 'to', date?: Date) => void;
  onApply: () => void;
}) {
  const { styles } = useStyles();
  return (
    <>
      <Text style={styles.sheetTitle}>Custom period</Text>
      <Text style={styles.sheetBody}>Any range up to today.</Text>
      <View style={styles.dateRow}>
        {(['from', 'to'] as const).map((which) => (
          <Pressable
            key={which}
            style={[styles.dateField, iosPicker === which && styles.dateFieldOn]}
            onPress={() => onPick(which)}
            accessibilityRole="button"
          >
            <Text style={styles.dateLabel}>{which === 'from' ? 'From' : 'To'}</Text>
            <Text style={[styles.dateValue, !draft[which] && styles.dateEmpty]}>
              {shortDate(draft[which]) || 'Choose'}
            </Text>
          </Pressable>
        ))}
      </View>
      {iosPicker ? (
        <DateTimePicker
          value={parseDate(draft[iosPicker]) ?? parseDate(draft.from) ?? new Date()}
          mode="date"
          display="spinner"
          maximumDate={new Date()}
          minimumDate={iosPicker === 'to' ? (parseDate(draft.from) ?? undefined) : undefined}
          onChange={(_event: DateTimePickerEvent, date?: Date) => onDate(iosPicker, date)}
        />
      ) : null}
      <View style={styles.sheetAction}>
        <ActionButton label="Show statement" disabled={!draft.from || !draft.to} onPress={onApply} />
      </View>
    </>
  );
}

export function DeliverySheetBody({
  email,
  onEmail,
  autoSend,
  onAutoSend,
  lastSent,
  saving,
  onSave,
}: {
  email: string;
  onEmail: (value: string) => void;
  autoSend: boolean;
  onAutoSend: (value: boolean) => void;
  lastSent?: string;
  saving: boolean;
  onSave: () => void;
}) {
  const { colors, styles } = useStyles();
  return (
    <>
      <Text style={styles.sheetTitle}>Statement by email</Text>
      <Text style={styles.sheetBody}>Where statements go when you ask for one, or every month.</Text>
      <TextInput
        value={email}
        onChangeText={onEmail}
        placeholder="you@example.com"
        placeholderTextColor={colors.muted}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.emailInput}
      />
      <View style={styles.autoRow}>
        <View style={styles.autoText}>
          <Text style={styles.autoTitle}>Send every month</Text>
          <Text style={styles.autoSub}>
            {lastSent ? `Last sent: ${lastSent}` : 'Last month’s statement, on the 1st'}
          </Text>
        </View>
        <Switch
          value={autoSend}
          onValueChange={onAutoSend}
          trackColor={{ false: colors.border, true: colors.primaryLight }}
          thumbColor={autoSend ? colors.primary : '#FFFFFF'}
        />
      </View>
      <View style={styles.sheetAction}>
        <ActionButton label="Save" loading={saving} disabled={!/^\S+@\S+\.\S+$/.test(email.trim())} onPress={onSave} />
      </View>
    </>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    sheetHeadRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    resetText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    filterLabel: {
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
      height: 36,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    optionOn: {
      backgroundColor: colors.text,
    },
    optionText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    optionTextOn: {
      color: colors.background,
    },
    filterNote: {
      marginTop: spacing.m,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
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
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    sheetTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBody: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetAction: {
      marginTop: spacing.l,
    },
    dateRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    dateField: {
      flex: 1,
      padding: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    dateFieldOn: {
      borderColor: colors.primary,
    },
    dateLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    dateValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    dateEmpty: {
      color: colors.primary,
    },
    emailInput: {
      marginTop: spacing.m,
      height: 52,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    autoRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
    },
    autoText: {
      flex: 1,
    },
    autoTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    autoSub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
