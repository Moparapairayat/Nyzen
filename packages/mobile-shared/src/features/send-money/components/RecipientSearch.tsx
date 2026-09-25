import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

type RecipientSearchBarProps = {
  inputRef: React.RefObject<TextInput | null>;
  query: string;
  onChangeQuery: (value: string) => void;
  onSubmit: () => void;
  /** Typing a number: show which country code it will get, and let it be changed. */
  country?: { flag: string; dial: string; loading: boolean; onPick: () => void };
  /** Paying rather than asking: a QR scanner beside the field. */
  onScan?: () => void;
};

/** One field for a name, a ZenTag or a phone number. */
export function RecipientSearchBar({ inputRef, query, onChangeQuery, onSubmit, country, onScan }: RecipientSearchBarProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.searchRow}>
      <View style={[styles.searchBox, focused && styles.searchBoxFocused]}>
        {country ? (
          <Pressable
            style={styles.countryPill}
            onPress={country.onPick}
            disabled={country.loading}
            accessibilityRole="button"
            accessibilityLabel="Change country code"
          >
            <Text style={styles.countryFlag}>{country.flag || '🌐'}</Text>
            <Text style={styles.countryDial}>{country.loading ? '…' : country.dial || '--'}</Text>
            <AppIcon name="chevronDown" size={12} color={colors.muted} weight="bold" />
          </Pressable>
        ) : (
          <AppIcon name="search" size={20} color={focused ? colors.primary : colors.muted} weight="regular" />
        )}
        <TextInput
          ref={inputRef}
          style={styles.searchInput}
          value={query}
          onChangeText={onChangeQuery}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmit}
          placeholder="Name, ZenTag or phone"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
        />
        {query ? (
          <Pressable
            onPress={() => onChangeQuery('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <AppIcon name="closeCircle" size={20} color={colors.muted} weight="fill" />
          </Pressable>
        ) : null}
      </View>
      {onScan ? (
        <Pressable
          style={({ pressed }) => [styles.scanButton, pressed && styles.pressed]}
          onPress={onScan}
          accessibilityRole="button"
          accessibilityLabel="Scan a QR code"
        >
          <AppIcon name="qr" size={22} color={colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

type RequestShortcutsProps = {
  /** "Sam is asking you to pay", when requests are waiting on you. */
  pendingLabel?: string;
  onReviewPending: () => void;
  onQr: () => void;
  onLink: () => void;
};

/** Asking for money without picking anyone: a QR to show, or a link to share. */
export function RequestShortcuts({ pendingLabel, onReviewPending, onQr, onLink }: RequestShortcutsProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const shortcut = (icon: 'qr' | 'external', title: string, body: string, onPress: () => void) => (
    <Pressable
      style={({ pressed }) => [styles.qrCard, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.qrIcon}>
        <AppIcon name={icon} size={22} color={colors.white} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {body}
        </Text>
      </View>
      <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
    </Pressable>
  );

  return (
    <>
      {pendingLabel ? (
        <Pressable
          style={({ pressed }) => [styles.pendingCard, pressed && styles.pressed]}
          onPress={onReviewPending}
          accessibilityRole="button"
        >
          <View style={styles.pendingDot} />
          <Text style={styles.pendingText} numberOfLines={1}>
            {pendingLabel}
          </Text>
          <Text style={styles.pendingAction}>Review</Text>
        </Pressable>
      ) : null}
      {shortcut('qr', 'Request with QR', 'Anyone nearby can scan it and pay you', onQr)}
      {shortcut('external', 'Request with a link', 'Share it anywhere · they can pay by card', onLink)}
    </>
  );
}

const createStyles = (colors: ThemeColors, isDark = false) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.7,
    },
    searchRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    searchBox: {
      flex: 1,
      height: 52,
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
    countryPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      height: 32,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    countryFlag: {
      fontSize: 15,
      lineHeight: 18,
    },
    countryDial: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    scanButton: {
      width: 52,
      height: 52,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    pendingCard: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      paddingHorizontal: spacing.m - 2,
      height: 48,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FEF3C7',
    },
    pendingDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.warning,
    },
    pendingText: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    pendingAction: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    qrCard: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    qrIcon: {
      width: 46,
      height: 46,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    text: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    meta: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
