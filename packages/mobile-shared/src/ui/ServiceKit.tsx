import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon, type AppIconName } from './AppIcon';
import { PageHeader } from './SettingsKit';
import { fonts, radius, spacing } from './theme';
import { useTheme } from '../lib/hooks/useTheme';
import { haptics } from '../lib/device/haptics';

/*
 * Building blocks for the money services (bills, recharge and the rest): the page frame
 * with a pinned action, the big amount, a details card, a provider mark and small notes.
 */

type ThemeColors = typeof import('./theme').lightColors;

type ServicePageProps = {
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
  children?: React.ReactNode;
  /** Pinned under the content, above the keyboard. */
  footer?: React.ReactNode;
};

/** A service screen: header, scrolling content, and one action pinned at the bottom. */
export function ServicePage({ title, onBack, right, children, footer }: ServicePageProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title={title} onBack={onBack} right={right} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

/** A bold label over a group of choices or fields. */
export function SectionLabel({ children, style }: { children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={style}>
      <Text style={styles.sectionLabel}>{children}</Text>
    </View>
  );
}

// A company without its own colour gets one of these, always the same one for the same name.
const MARK_PALETTE = ['#0E8C78', '#2563EB', '#D97706', '#DB2777', '#7C3AED', '#0891B2', '#059669', '#DC2626'];

function paletteFor(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return MARK_PALETTE[hash % MARK_PALETTE.length];
}

/** What a company is called in short: "DPDC", "TG" for Titas Gas, "L3" for Link3. */
export function markInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '•';
  if (words.length === 1) {
    const word = words[0];
    // Already an acronym: show it whole.
    if (/^[A-Z0-9]{2,5}$/.test(word)) return word;
    const second = word.slice(1).match(/[A-Z0-9]/)?.[0];
    return (word[0] + (second ?? '')).toUpperCase();
  }
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}

type ProviderMarkProps = {
  name: string;
  icon?: AppIconName;
  /** Ionicons name, for catalogs that send one. */
  ionicon?: string;
  /** The company's own logo; its initials show until it loads, or if it can't. */
  imageUrl?: string | null;
  color?: string;
  size?: number;
  /** Anything else to draw inside, e.g. a custom glyph. */
  children?: React.ReactNode;
};

/** A company or category as a rounded tile: its logo, its icon, or its initials. */
export function ProviderMark({ name, icon, ionicon, imageUrl, color, size = 44, children }: ProviderMarkProps) {
  const [logoFailed, setLogoFailed] = useState(false);
  const tint = color || paletteFor(name);
  const initials = markInitials(name);
  const showLogo = Boolean(imageUrl) && !logoFailed;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: showLogo ? '#FFFFFF' : `${tint}1F`,
      }}
    >
      {showLogo ? (
        <Image
          source={{ uri: String(imageUrl) }}
          style={{ width: size * 0.86, height: size * 0.86 }}
          resizeMode="contain"
          onError={() => setLogoFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : children ? (
        children
      ) : icon || ionicon ? (
        <AppIcon name={icon} ionicon={ionicon} size={size * 0.48} color={tint} />
      ) : (
        <Text
          style={{
            fontSize: size * (initials.length > 3 ? 0.24 : initials.length > 2 ? 0.28 : 0.34),
            fontFamily: fonts.bold,
            color: tint,
            letterSpacing: initials.length > 2 ? -0.3 : 0,
          }}
          numberOfLines={1}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}

type HeroAmountProps = {
  label: string;
  amount: string;
  sub?: string;
  mark?: React.ReactNode;
};

/** The one number a review is about, large and centred. */
export function HeroAmount({ label, amount, sub, mark }: HeroAmountProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.hero}>
      {mark ? <View style={styles.heroMark}>{mark}</View> : null}
      <Text style={styles.heroLabel}>{label}</Text>
      <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
        {amount}
      </Text>
      {sub ? <Text style={styles.heroSub}>{sub}</Text> : null}
    </View>
  );
}

/** A plain card for content that isn't label and value rows. */
export function Panel({ children, style }: { children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return <View style={[styles.card, styles.panel, style]}>{children}</View>;
}

export type DetailRow = { label: string; value: string; free?: boolean; muted?: boolean };

/** Label and value rows in a card; the total, when given, closes it in bold. */
export function DetailCard({
  rows,
  total,
  style,
}: {
  rows: DetailRow[];
  total?: { label: string; value: string };
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={[styles.card, style]}>
      {rows.map((row, index) => (
        <View key={`${row.label}-${index}`} style={[styles.row, index > 0 && styles.rowBorder]}>
          <Text style={styles.rowLabel}>{row.label}</Text>
          {row.free ? (
            <View style={styles.freePill}>
              <Text style={styles.freeText}>Free</Text>
            </View>
          ) : (
            <Text style={[styles.rowValue, row.muted && styles.rowValueMuted]} numberOfLines={2}>
              {row.value}
            </Text>
          )}
        </View>
      ))}
      {total ? (
        <View style={[styles.row, styles.rowBorder]}>
          <Text style={styles.totalLabel}>{total.label}</Text>
          <Text style={styles.totalValue}>{total.value}</Text>
        </View>
      ) : null}
    </View>
  );
}

type NoteProps = {
  icon?: AppIconName;
  tone?: 'info' | 'warning' | 'danger';
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** A short line of context: what happens next, or what is wrong. */
export function ServiceNote({ icon, tone = 'info', children, style }: NoteProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const color = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.primary;
  const background =
    tone === 'danger' ? 'rgba(248,113,113,0.12)' : tone === 'warning' ? 'rgba(251,191,36,0.14)' : colors.primarySoft;
  return (
    <View style={[styles.note, { backgroundColor: background }, style]}>
      <AppIcon
        name={icon ?? (tone === 'info' ? 'info' : 'alertCircle')}
        size={18}
        color={color}
        weight={tone === 'info' ? 'regular' : 'fill'}
      />
      <Text style={[styles.noteText, tone === 'danger' && { color: colors.danger }]}>{children}</Text>
    </View>
  );
}

/** A rounded choice, e.g. a quick amount or a billing month. */
export function ChoiceChip({
  label,
  selected,
  onPress,
}: {
  key?: string;
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Pressable
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

type ActionButtonProps = {
  label: string;
  onPress: () => void;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  /** "Secure payment" under the button, for anything that moves money. */
  secure?: boolean;
  /** Red for actions that remove something; secondary for the quieter of two actions. */
  tone?: 'primary' | 'secondary' | 'danger';
};

/** The screen's one main action. */
export function ActionButton({
  label,
  onPress,
  loading,
  loadingLabel,
  disabled,
  secure,
  tone = 'primary',
}: ActionButtonProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const inactive = Boolean(disabled || loading);
  return (
    <View>
      <Pressable
        style={({ pressed }) => [
          styles.button,
          tone === 'danger' && { backgroundColor: colors.danger },
          tone === 'secondary' && styles.buttonSecondary,
          inactive && styles.buttonOff,
          pressed && !inactive && styles.pressed,
        ]}
        onPress={() => {
          haptics.tap();
          onPress();
        }}
        disabled={inactive}
        accessibilityRole="button"
        accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
      >
        {loading ? (
          <View style={styles.buttonRow}>
            <ActivityIndicator color={tone === 'secondary' ? colors.primary : colors.white} />
            {loadingLabel ? (
              <Text style={[styles.buttonText, tone === 'secondary' && styles.buttonTextSecondary]}>{loadingLabel}</Text>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.buttonText, tone === 'secondary' && styles.buttonTextSecondary]}>{label}</Text>
        )}
      </Pressable>
      {secure ? (
        <View style={styles.secure}>
          <AppIcon name="lock" size={13} color={colors.muted} weight="fill" />
          <Text style={styles.secureText}>Secure payment</Text>
        </View>
      ) : null}
    </View>
  );
}

type AmountKey = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '0' | 'back';

const KEY_ROWS: AmountKey[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
];

/** Applies one keypad press to an amount string: at most two decimals and seven whole digits. */
export function applyAmountKey(previous: string, key: AmountKey, maxWholeDigits = 7) {
  if (key === 'back') return previous.slice(0, -1);
  if (key === '.') {
    if (previous.includes('.')) return previous;
    return previous ? `${previous}.` : '0.';
  }
  const [whole, fraction] = previous.split('.');
  if (fraction !== undefined && fraction.length >= 2) return previous;
  if (fraction === undefined && whole.length >= maxWholeDigits) return previous;
  if (previous === '0') return key;
  return previous + key;
}

/** Big number keys for typing money, in fixed rows of three so they never wrap. */
export function AmountKeypad({
  onKey,
  allowDecimal = true,
}: {
  onKey: (key: AmountKey) => void;
  allowDecimal?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.keypad}>
      {KEY_ROWS.map((row) => (
        <View key={row.join('')} style={styles.keyRow}>
          {row.map((key) =>
            key === '.' && !allowDecimal ? (
              <View key={key} style={styles.keySpacer} />
            ) : (
              <Pressable
                key={key}
                style={({ pressed }) => [
                  styles.key,
                  { backgroundColor: isDark ? colors.surface : colors.surfaceAlt },
                  pressed && styles.keyPressed,
                ]}
                onPress={() => onKey(key)}
                accessibilityRole="button"
                accessibilityLabel={key === 'back' ? 'Delete' : key === '.' ? 'Decimal point' : key}
              >
                {key === 'back' ? (
                  <AppIcon name="backspace" size={24} color={colors.text} weight="regular" />
                ) : (
                  <Text style={styles.keyText}>{key === '.' ? '·' : key}</Text>
                )}
              </Pressable>
            ),
          )}
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
      backgroundColor: colors.background,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    sectionLabel: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    hero: {
      marginTop: spacing.s,
      marginBottom: spacing.l,
      alignItems: 'center',
    },
    heroMark: {
      marginBottom: spacing.m,
    },
    heroLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    heroAmount: {
      marginTop: 4,
      fontSize: 40,
      lineHeight: 48,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    heroSub: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    card: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    panel: {
      paddingVertical: spacing.m,
    },
    row: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      paddingVertical: spacing.s + 4,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    rowValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowValueMuted: {
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    totalLabel: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    totalValue: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    freePill: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: radius.max,
      backgroundColor: 'rgba(52,211,153,0.14)',
    },
    freeText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    note: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 2,
      padding: spacing.s + 6,
      borderRadius: radius.l,
    },
    noteText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    chip: {
      height: 38,
      paddingHorizontal: spacing.m,
      justifyContent: 'center',
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chipOn: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    chipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    chipTextOn: {
      color: colors.primary,
    },
    button: {
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    buttonSecondary: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    buttonTextSecondary: {
      color: colors.primary,
    },
    buttonOff: {
      opacity: 0.45,
    },
    buttonRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    buttonText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    secure: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    keypad: {
      gap: spacing.s,
    },
    keyRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    key: {
      flex: 1,
      height: 54,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
    },
    keySpacer: {
      flex: 1,
    },
    keyPressed: {
      backgroundColor: colors.primarySoft,
    },
    keyText: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    secureText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
