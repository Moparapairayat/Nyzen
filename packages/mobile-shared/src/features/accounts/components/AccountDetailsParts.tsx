import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { BENEFITS, formatDay } from '../accountDetailsState';

/* The cards of the account details screen, from asking for details to paying the monthly fee. */

function useStyles() {
  const { colors, isDark } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors, isDark), [colors, isDark]) };
}

/** Asked for, being checked, ready: where a request is. */
export function RequestTimeline({ requestedAt, underReview }: { requestedAt: string; underReview: boolean }) {
  const { styles } = useStyles();
  const items = [
    { title: 'Request submitted', body: requestedAt || 'We have your request', state: 'done' },
    {
      title: 'Under review',
      body: underReview ? 'Our team is checking your request' : 'Usually within 1–2 working days',
      state: 'active',
    },
    { title: 'Details ready', body: "We'll send you a notification", state: 'todo' },
  ];
  return (
    <View style={styles.timeline}>
      {items.map((item, index) => (
        <View key={item.title} style={styles.stepRow}>
          <View style={styles.stepRail}>
            <View
              style={[
                styles.stepDot,
                item.state === 'done' && styles.stepDotDone,
                item.state === 'active' && styles.stepDotActive,
              ]}
            >
              {item.state === 'done' ? (
                <AppIcon name="check" size={12} color="#FFFFFF" weight="bold" />
              ) : item.state === 'active' ? (
                <View style={styles.stepPulse} />
              ) : null}
            </View>
            {index < items.length - 1 ? (
              <View style={[styles.stepLine, item.state === 'done' && styles.stepLineDone]} />
            ) : null}
          </View>
          <View style={styles.stepText}>
            <Text style={[styles.stepTitle, item.state === 'todo' && styles.stepTitleTodo]}>{item.title}</Text>
            <Text style={styles.stepBody}>{item.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function RejectedCard({ reason, onContact }: { reason: string; onContact: () => void }) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.rejected}>
      <View style={styles.rejectedHead}>
        <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
        <Text style={styles.rejectedTitle}>We couldn't issue your details</Text>
      </View>
      <Text style={styles.rejectedBody}>
        {reason || 'Your last request was not approved. Check your profile details and try again.'}
      </Text>
      <Pressable onPress={onContact} hitSlop={8} accessibilityRole="button">
        <Text style={styles.rejectedLink}>Contact support</Text>
      </Pressable>
    </View>
  );
}

/** A short card with an icon, e.g. "Verify your identity first". */
export function InfoCard({ icon, title, body }: { icon: AppIconName; title: string; body: string }) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.kycCard}>
      <View style={styles.benefitIcon}>
        <AppIcon name={icon} size={18} color={colors.primary} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.benefitTitle}>{title}</Text>
        <Text style={styles.benefitBody}>{body}</Text>
      </View>
    </View>
  );
}

/** Every detail with a copy button once issued; locked grey bars until then. */
export function DetailsList({
  fields,
  values,
  issued,
  copied,
  onCopy,
}: {
  fields: Array<{ key: string; label: string }>;
  values: Record<string, unknown> | null;
  issued: boolean;
  copied: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.card}>
      {fields.map((field, index) => {
        const value = issued ? String(values?.[field.key] ?? '').trim() : '';
        if (issued && !value) return null;
        return (
          <View key={field.key} style={[styles.row, index > 0 && styles.rowDivider]}>
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>{field.label}</Text>
              {issued ? (
                <Text style={styles.rowValue} selectable>
                  {value}
                </Text>
              ) : (
                <View style={styles.placeholder} />
              )}
            </View>
            {issued ? (
              <Pressable
                style={styles.copy}
                onPress={() => onCopy(field.key, value)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Copy ${field.label}`}
              >
                <AppIcon
                  name={copied === field.key ? 'check' : 'copy'}
                  size={16}
                  color={copied === field.key ? colors.success : colors.primary}
                />
              </Pressable>
            ) : (
              <AppIcon name="lock" size={14} color={colors.muted} />
            )}
          </View>
        );
      })}
    </View>
  );
}

/** The monthly fee is due, or the account is paused until it's paid. */
export function BillingNotice({
  suspended,
  billing,
  money,
  paying,
  onPay,
}: {
  suspended: boolean;
  billing: { payment_due_amount: number; closure_date?: string | null; grace_expires_at?: string | null };
  money: (value: number) => string;
  paying: boolean;
  onPay: () => void;
}) {
  const { colors, styles } = useStyles();
  const { isDark } = useTheme();
  const due = money(billing.payment_due_amount);
  return (
    <View style={[styles.billing, suspended && styles.billingBad]}>
      <View style={styles.rejectedHead}>
        <AppIcon
          name={suspended ? 'pause' : 'warning'}
          size={18}
          color={suspended ? colors.danger : isDark ? colors.warning : '#B45309'}
          weight="fill"
        />
        <Text style={styles.rejectedTitle}>{suspended ? 'Account paused' : 'Monthly fee is due'}</Text>
      </View>
      <Text style={styles.rejectedBody}>
        {suspended
          ? `Payers can't send money here until the ${due} fee is paid${
              billing.closure_date ? `. The account closes on ${formatDay(billing.closure_date)}` : ''
            }.`
          : `Pay ${due} ${billing.grace_expires_at ? `before ${formatDay(billing.grace_expires_at)} ` : ''}to keep receiving money.`}
      </Text>
      <Pressable style={styles.billingButton} onPress={onPay} disabled={paying} accessibilityRole="button">
        <Text style={styles.billingButtonText}>{paying ? 'Paying…' : `Pay ${due} now`}</Text>
      </Pressable>
    </View>
  );
}

/** What it costs: to open, each month, and per transfer. */
export function PricingStrip({
  pricing,
  money,
}: {
  pricing: { setup_fee: number; monthly_fee: number; transfer_fee_label?: string | null };
  money: (value: number) => string;
}) {
  const { styles } = useStyles();
  const item = (value: string, label: string) => (
    <View style={styles.priceItem}>
      <Text style={styles.priceValue}>{value}</Text>
      <Text style={styles.priceLabel}>{label}</Text>
    </View>
  );
  return (
    <View style={styles.pricing}>
      {item(pricing.setup_fee > 0 ? money(pricing.setup_fee) : 'Free', 'To open')}
      <View style={styles.priceDivider} />
      {item(pricing.monthly_fee > 0 ? money(pricing.monthly_fee) : 'Free', 'Each month')}
      {pricing.transfer_fee_label ? (
        <>
          <View style={styles.priceDivider} />
          {item(pricing.transfer_fee_label, 'Per transfer')}
        </>
      ) : null}
    </View>
  );
}

export function BenefitsList() {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.benefits}>
      {BENEFITS.map((item) => (
        <View key={item.title} style={styles.benefit}>
          <View style={styles.benefitIcon}>
            <AppIcon name={item.icon} size={18} color={colors.primary} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.benefitTitle}>{item.title}</Text>
            <Text style={styles.benefitBody}>{item.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    card: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s + 6,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowText: {
      flex: 1,
    },
    rowLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    placeholder: {
      marginTop: 6,
      width: '55%',
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.surfaceAlt,
    },
    copy: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    benefits: {
      marginTop: spacing.l,
      gap: spacing.m,
    },
    benefit: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    benefitIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    benefitTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    benefitBody: {
      marginTop: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    billing: {
      marginBottom: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FFF6E0',
    },
    billingBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    billingButton: {
      marginTop: spacing.s + 4,
      alignSelf: 'flex-start',
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    billingButtonText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    pricing: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    priceItem: {
      flex: 1,
      alignItems: 'center',
    },
    priceDivider: {
      width: 1,
      height: 28,
      backgroundColor: colors.borderLight,
    },
    priceValue: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    priceLabel: {
      marginTop: 2,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    timeline: {
      marginBottom: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    stepRow: {
      flexDirection: 'row',
      gap: spacing.s + 4,
    },
    stepRail: {
      alignItems: 'center',
    },
    stepDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    stepDotDone: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    stepDotActive: {
      borderColor: colors.primary,
    },
    stepPulse: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    stepLine: {
      flex: 1,
      width: 2,
      minHeight: 20,
      marginVertical: 3,
      backgroundColor: colors.borderLight,
    },
    stepLineDone: {
      backgroundColor: colors.primary,
    },
    stepText: {
      flex: 1,
      paddingBottom: spacing.m,
    },
    stepTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepTitleTodo: {
      color: colors.muted,
    },
    stepBody: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rejected: {
      marginBottom: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    rejectedHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    rejectedTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rejectedBody: {
      marginTop: spacing.xs + 2,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    rejectedLink: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    kycCard: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
    },
  });
