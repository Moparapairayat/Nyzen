import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** What a transaction shows as its picture. */
export type TransactionLook = {
  logoUrl?: string;
  counterparty?: { type?: string; name?: string; avatarUrl?: string };
  /** An Ionicons name, as the API sends it. */
  icon: string;
};

/** The fields a row needs; HistoryTransaction satisfies it. */
export type TransactionRowData = TransactionLook & {
  id: string;
  title: string;
  subtitle: string;
  note?: string;
  createdAt?: string;
  amount: number;
  currency: string;
  direction: 'credit' | 'debit';
  status?: string;
};

export function parseTxDate(value?: string): Date | null {
  if (!value) return null;
  const date = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function txDayLabel(date: Date | null): string {
  if (!date) return 'Earlier';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const sameYear = date.getFullYear() === now.getFullYear();
  return `${MONTHS[date.getMonth()]} ${date.getDate()}${sameYear ? '' : `, ${date.getFullYear()}`}`;
}

export function txClock(date: Date | null): string {
  if (!date) return '';
  const hours = date.getHours();
  return `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

export function txDateTime(date: Date | null): string {
  if (!date) return '';
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${txClock(date)}`;
}

export type StatusTone = 'success' | 'warning' | 'danger';

export function statusTone(status?: string): StatusTone {
  const value = String(status ?? '').toLowerCase();
  if (/pending|processing|review|hold|initiated/.test(value)) return 'warning';
  if (/fail|reject|cancel|error|declin|revers/.test(value)) return 'danger';
  return 'success';
}

export function statusLabel(status?: string): string {
  const tone = statusTone(status);
  if (tone === 'warning') return 'Pending';
  if (tone === 'danger') return /cancel/.test(String(status).toLowerCase()) ? 'Canceled' : 'Failed';
  return 'Completed';
}

/** Between people, the person is the headline and the action the detail. */
export function transactionHeadline(tx: TransactionRowData): { title: string; subtitle: string } {
  const person = tx.counterparty?.type === 'USER' ? tx.counterparty.name : undefined;
  if (person) {
    return { title: person, subtitle: tx.note ?? (tx.direction === 'credit' ? 'Received money' : 'Sent money') };
  }
  return { title: tx.title, subtitle: tx.note ?? tx.subtitle };
}

/**
 * What identifies a transaction at a glance: the merchant's logo, else the
 * person on the other side, else the kind of transaction.
 */
export function TransactionVisual({ look, size = 44 }: { look: TransactionLook; size?: number }) {
  const { colors } = useTheme();
  const [logoFailed, setLogoFailed] = useState(false);
  const corner = Math.round(size * 0.32);

  if (look.logoUrl && !logoFailed) {
    return (
      <View
        style={[
          visualStyles.logo,
          // Brand logos are drawn for a white background, in both themes.
          { width: size, height: size, borderRadius: corner, borderColor: colors.border },
        ]}
      >
        <Image
          source={{ uri: look.logoUrl }}
          style={{ width: size * 0.64, height: size * 0.64 }}
          resizeMode="contain"
          onError={() => setLogoFailed(true)}
        />
      </View>
    );
  }

  if (look.counterparty?.type === 'USER' && look.counterparty.name) {
    return (
      <UserAvatar
        user={{ avatar: look.counterparty.avatarUrl }}
        name={look.counterparty.name}
        size={size}
        imageSize={size}
        preferInitials
      />
    );
  }

  return (
    <View style={[visualStyles.icon, { width: size, height: size, borderRadius: corner, backgroundColor: colors.surfaceAlt }]}>
      <AppIcon ionicon={look.icon} size={Math.round(size * 0.5)} color={colors.primary} />
    </View>
  );
}

const visualStyles = StyleSheet.create({
  logo: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    overflow: 'hidden',
  },
  icon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

type TransactionRowProps = {
  tx: TransactionRowData;
  onPress: () => void;
  /** Time only (inside a day group) or the full date. */
  timeStyle?: 'clock' | 'date';
};

/** One line of activity: picture, who or what, amount, and when. */
export function TransactionRow({ tx, onPress, timeStyle = 'date' }: TransactionRowProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const date = parseTxDate(tx.createdAt);
  const incoming = tx.direction === 'credit';
  const amountText = formatCurrencyAmount(tx.amount, tx.currency as any);
  const { title, subtitle } = transactionHeadline(tx);
  const tone = statusTone(tx.status);
  const settled = tone === 'success';
  const when = timeStyle === 'clock' ? txClock(date) : date ? `${txDayLabel(date)}, ${txClock(date)}` : '';

  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${incoming ? 'received' : 'sent'} ${amountText}`}
    >
      <TransactionVisual look={tx} />
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <View style={styles.meta}>
        <Text
          style={[
            styles.amount,
            { color: tone === 'danger' ? colors.muted : incoming ? colors.success : colors.text },
            tone === 'danger' && styles.amountStruck,
          ]}
        >
          {incoming ? '+' : '−'}
          {amountText}
        </Text>
        {settled ? (
          when ? <Text style={styles.time}>{when}</Text> : null
        ) : (
          <View style={[styles.statusTag, tone === 'warning' ? styles.statusWarning : styles.statusDanger]}>
            <Text style={[styles.statusText, { color: tone === 'warning' ? colors.warning : colors.danger }]}>
              {statusLabel(tx.status)}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      gap: spacing.s + 4,
    },
    pressed: {
      opacity: 0.7,
    },
    text: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    title: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    meta: {
      alignItems: 'flex-end',
      gap: 3,
    },
    amount: {
      fontSize: 15,
      fontFamily: fonts.bold,
    },
    amountStruck: {
      textDecorationLine: 'line-through',
    },
    time: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    statusTag: {
      paddingHorizontal: 7,
      height: 18,
      borderRadius: radius.s,
      justifyContent: 'center',
    },
    statusWarning: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.16)' : '#FEF3C7',
    },
    statusDanger: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.16)' : '#FDECEC',
    },
    statusText: {
      fontSize: 10,
      fontFamily: fonts.bold,
    },
  });
