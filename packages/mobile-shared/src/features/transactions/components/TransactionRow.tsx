import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../ui';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import {
  TransactionLook,
  TransactionRowData,
  parseTxDate,
  statusLabel,
  statusTone,
  transactionHeadline,
  txClock,
  txDayLabel,
} from '../txFormat';
export type { TransactionLook, TransactionRowData } from '../txFormat';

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
    <View
      style={[
        visualStyles.icon,
        { width: size, height: size, borderRadius: corner, backgroundColor: colors.surfaceAlt },
      ]}
    >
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
          when ? (
            <Text style={styles.time}>{when}</Text>
          ) : null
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

type ThemeColors = typeof import('../../../ui/theme').lightColors;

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
