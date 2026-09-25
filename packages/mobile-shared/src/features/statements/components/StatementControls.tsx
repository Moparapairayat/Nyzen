import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { ReceiptActions, fonts, radius, spacing } from '../../../ui';
import type { SuccessDetail } from '../../../ui/SuccessDetailsCard';
import { haptics } from '../../../lib/device/haptics';
import { useTheme } from '../../../lib/hooks/useTheme';
import { DIRECTIONS, type Direction } from '../statementEntries';

function useStyles() {
  const { colors, isDark } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors, isDark), [colors, isDark]) };
}

type StatementActionsProps = {
  disabled: boolean;
  pdfBusy: boolean;
  onPdf: () => void;
  shareRows: SuccessDetail[];
  emailBusy: boolean;
  onEmail: () => void;
  /** Where "Email it to me" sends it; without one the button sets it up. */
  savedEmail: string;
  autoSend: boolean;
};

/** Getting the statement out: a PDF, a picture to share, or an email. */
export function StatementActions(props: StatementActionsProps) {
  const { colors, styles } = useStyles();
  const { savedEmail } = props;
  return (
    <>
      <Pressable
        style={({ pressed }) => [
          styles.pdfButton,
          pressed && styles.pressed,
          (props.pdfBusy || props.disabled) && styles.dim,
        ]}
        onPress={props.onPdf}
        disabled={props.pdfBusy || props.disabled}
        accessibilityRole="button"
      >
        {props.pdfBusy ? (
          <ActivityIndicator size="small" color={colors.white} />
        ) : (
          <AppIcon name="download" size={18} color={colors.white} />
        )}
        <Text style={styles.pdfText}>{props.pdfBusy ? 'Preparing PDF…' : 'Download PDF'}</Text>
      </Pressable>

      <View style={styles.actions}>
        <ReceiptActions
          details={props.shareRows}
          receiptTitle="NyZen statement"
          filePrefix="nyzen-statement"
          renderTrigger={({ share, busy }) => (
            <Pressable
              style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}
              onPress={share}
              disabled={busy}
              accessibilityRole="button"
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <AppIcon name="share" size={18} color={colors.primary} />
              )}
              <Text style={styles.shareText}>Share</Text>
            </Pressable>
          )}
        />
        <Pressable
          style={({ pressed }) => [styles.emailButton, pressed && styles.pressed]}
          onPress={props.onEmail}
          disabled={props.emailBusy || props.disabled}
          accessibilityRole="button"
        >
          {props.emailBusy ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <AppIcon name="mail" size={18} color={colors.primary} />
          )}
          <Text style={styles.emailText} numberOfLines={1}>
            {savedEmail ? 'Email it to me' : 'Set up email'}
          </Text>
        </Pressable>
      </View>
      {savedEmail ? (
        <Text style={styles.emailHint} numberOfLines={1}>
          Goes to {savedEmail}
          {props.autoSend ? '  ·  Sent monthly' : ''}
        </Text>
      ) : null}
    </>
  );
}

/** Money in, money out or both, and a filter button that shows how many filters are on. */
export function DirectionBar({
  direction,
  onDirection,
  filterCount,
  onFilters,
}: {
  direction: Direction;
  onDirection: (value: Direction) => void;
  filterCount: number;
  onFilters: () => void;
}) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.segmentRow}>
      <View style={styles.segment}>
        {DIRECTIONS.map((item) => {
          const active = direction === item.key;
          return (
            <Pressable
              key={item.key}
              style={[styles.segmentItem, active && styles.segmentItemOn]}
              onPress={() => {
                haptics.select();
                onDirection(item.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        style={({ pressed }) => [
          styles.filterButton,
          filterCount > 0 && styles.filterButtonOn,
          pressed && styles.pressed,
        ]}
        onPress={onFilters}
        accessibilityRole="button"
        accessibilityLabel="Filters"
      >
        <AppIcon name="filter" size={18} color={filterCount > 0 ? colors.white : colors.text} />
        {filterCount > 0 ? (
          <View style={styles.filterBadge}>
            <Text style={styles.filterBadgeText}>{filterCount}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    actions: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    pdfButton: {
      marginTop: spacing.m,
      height: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    pdfText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    dim: {
      opacity: 0.6,
    },
    segmentRow: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    filterButton: {
      width: 46,
      height: 46,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    filterButtonOn: {
      backgroundColor: colors.text,
    },
    filterBadge: {
      position: 'absolute',
      top: -4,
      right: -4,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.background,
    },
    filterBadgeText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    shareButton: {
      height: 50,
      paddingHorizontal: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    shareText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    emailButton: {
      flex: 1,
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    emailText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    emailHint: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    segment: {
      flex: 1,
      flexDirection: 'row',
      padding: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    segmentItem: {
      flex: 1,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.m,
    },
    segmentItemOn: {
      backgroundColor: colors.surface,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0 : 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: isDark ? 0 : 2,
    },
    segmentText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    segmentTextOn: {
      color: colors.text,
    },
  });
