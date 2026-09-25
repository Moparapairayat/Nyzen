import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { SlideToConfirm, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';

/*
 * The review step of a transfer abroad, shared by bank and wallet payouts: the whole
 * transfer on one ticket, a caution for someone new, a footnote, and slide to confirm.
 */

type ThemeColors = typeof import('../../../ui/theme').lightColors;

function useStyles() {
  const { colors } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) };
}

export type TicketLine = { label: string; value: string; good?: boolean };

type TransferTicketProps = {
  send: { flag: string; amount: string };
  receive: { flag: string; amount: string };
  /** Who it goes to, usually a TicketRecipient. */
  recipient: React.ReactNode;
  lines: TicketLine[];
};

/** Both amounts on top, the recipient in the middle, the terms below, cut apart like a ticket. */
export function TransferTicket({ send, receive, recipient, lines }: TransferTicketProps) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.ticket}>
      <View style={styles.legs}>
        <View style={styles.leg}>
          <Text style={styles.legFlag}>{send.flag}</Text>
          <Text style={styles.legLabel}>You send</Text>
          <Text style={styles.legAmount} numberOfLines={1} adjustsFontSizeToFit>
            {send.amount}
          </Text>
        </View>
        <View style={styles.arrow}>
          <AppIcon name="arrowRight" size={16} color={colors.primary} weight="bold" />
        </View>
        <View style={[styles.leg, styles.legEnd]}>
          <Text style={styles.legFlag}>{receive.flag}</Text>
          <Text style={styles.legLabel}>They get</Text>
          <Text style={[styles.legAmount, styles.legAmountTo]} numberOfLines={1} adjustsFontSizeToFit>
            {receive.amount}
          </Text>
        </View>
      </View>

      <View style={styles.cut} />
      {recipient}
      <View style={styles.cut} />

      {lines.map((line) => (
        <View key={line.label} style={styles.line}>
          <Text style={styles.lineLabel}>{line.label}</Text>
          <Text style={[styles.lineValue, line.good && styles.lineGood]}>{line.value}</Text>
        </View>
      ))}
    </View>
  );
}

type TicketRecipientProps = {
  name: string;
  /** The account or number, large enough to read back digit by digit. */
  account: string;
  /** A logo beside the name, for wallets. */
  mark?: React.ReactNode;
  /** The name the provider has on file, when it was checked. */
  verifiedName?: string;
  meta?: string;
};

export function TicketRecipient({ name, account, mark, verifiedName, meta }: TicketRecipientProps) {
  const { styles } = useStyles();
  const text = (
    <View style={styles.flex}>
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      <Text style={[styles.account, mark ? styles.accountSmall : null]} selectable>
        {account}
      </Text>
      {verifiedName ? <Text style={styles.verified}>✓ Registered to {verifiedName}</Text> : null}
    </View>
  );
  return (
    <View>
      {mark ? (
        <View style={styles.who}>
          {mark}
          {text}
        </View>
      ) : (
        text
      )}
      {meta ? (
        <Text style={styles.meta} numberOfLines={3}>
          {meta}
        </Text>
      ) : null}
    </View>
  );
}

/** A warning for a first transfer to someone: money abroad is hard to get back. */
export function NewRecipientCaution({ title, children }: { title: string; children?: React.ReactNode }) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.caution}>
      <AppIcon name="shieldCheck" size={18} color={colors.warning} weight="fill" />
      <Text style={styles.cautionText}>
        <Text style={styles.cautionTitle}>{title} </Text>
        {children}
      </Text>
    </View>
  );
}

/** Small print under the ticket: the notes that apply, joined into one paragraph. */
export function ReviewFootnote({ notes }: { notes: Array<string | false | undefined> }) {
  const { styles } = useStyles();
  return <Text style={styles.footnote}>{notes.filter(Boolean).join(' ')}</Text>;
}

/** Slide to send, with the reminder that the PIN comes next. */
export function ConfirmFooter({
  label,
  disabled,
  onConfirm,
}: {
  label: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const { colors, styles } = useStyles();
  return (
    <View>
      <SlideToConfirm label={label} disabled={disabled} onComplete={onConfirm} />
      <View style={styles.secure}>
        <AppIcon name="lock" size={12} color={colors.muted} weight="fill" />
        <Text style={styles.secureText}>Protected by your PIN</Text>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    ticket: {
      marginTop: spacing.xs,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    legs: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    leg: {
      flex: 1,
    },
    legEnd: {
      alignItems: 'flex-end',
    },
    legFlag: {
      fontSize: 24,
    },
    legLabel: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    legAmount: {
      marginTop: 2,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    legAmountTo: {
      color: colors.primary,
    },
    arrow: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    cut: {
      marginVertical: spacing.m - 2,
      borderTopWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.border,
    },
    who: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    name: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    account: {
      marginTop: 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      letterSpacing: 0.5,
      color: colors.text,
    },
    accountSmall: {
      marginTop: 2,
      fontSize: 13,
      letterSpacing: 0,
      color: colors.body,
    },
    verified: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    meta: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    line: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: 5,
    },
    lineLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    lineValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    lineGood: {
      color: colors.success,
    },
    caution: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: 'rgba(251,191,36,0.14)',
    },
    cautionTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cautionText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    footnote: {
      marginTop: spacing.m,
      marginBottom: spacing.m,
      paddingHorizontal: 2,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    secure: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    secureText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
