import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { haptics } from '../../../services/haptics';
import { userService } from '../../../services/ui/user';
import { railLabel } from './accountKit';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type Payment = { reference: string; amount: number; date: string; rail: string };
type Payer = {
  id: string;
  name: string;
  bank: string;
  rail: string;
  total: number;
  count: number;
  lastPaid: string;
  payments: Payment[];
};

const SHOWN = 4;

const formatDay = (value: unknown) => {
  const date = value ? new Date(String(value)) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

function toPayers(data: Record<string, any> | undefined): Payer[] {
  const rows = Array.isArray(data?.payers) ? data.payers : Array.isArray(data?.data) ? data.data : [];
  return rows
    .filter((row: any) => row && typeof row === 'object')
    .map((row: any, index: number) => {
      const payments: Payment[] = (Array.isArray(row.payments) ? row.payments : [])
        .filter((item: any) => item && typeof item === 'object')
        .map((item: any) => ({
          reference: String(item.reference ?? item.trx ?? item.id ?? '').trim(),
          amount: Math.abs(Number(item.amount ?? 0)) || 0,
          date: formatDay(item.created_at ?? item.date),
          rail: railLabel(item.rail),
        }));
      return {
        id: String(row.id ?? row.name ?? index),
        name: String(row.name ?? row.payer_name ?? 'Unknown payer').trim(),
        bank: String(row.bank ?? row.payer_bank ?? '').trim(),
        rail: railLabel(row.rail),
        total: Math.abs(Number(row.total ?? row.total_amount ?? 0)) || 0,
        count: Number(row.count ?? row.payments_count ?? payments.length) || 0,
        lastPaid: formatDay(row.last_paid_at ?? row.last_payment_at),
        payments,
      };
    })
    .sort((a: Payer, b: Payer) => b.total - a.total);
}

/** Who has paid into a currency's account details: totals, last payment and a sheet of their payments. */
export function PayersSection({ code }: { code: string }) {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<Payer | null>(null);

  const payersQuery = useQuery({
    queryKey: ['account-payers', code],
    queryFn: () => userService.getAccountPayers(code),
    retry: false,
  });
  const payers = useMemo(() => toPayers(payersQuery.data), [payersQuery.data]);
  const grandTotal = payers.reduce((sum, payer) => sum + payer.total, 0);
  const money = (value: number) => formatCurrencyAmount(value, code as any);
  const visible = showAll ? payers : payers.slice(0, SHOWN);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={styles.title}>Who pays you</Text>
          <Text style={styles.subtitle}>
            {payers.length
              ? `${money(grandTotal)} from ${payers.length} ${payers.length === 1 ? 'payer' : 'payers'}`
              : 'Payers show up here after their first transfer.'}
          </Text>
        </View>
        <AppIcon name="users" size={20} color={colors.primary} />
      </View>

      {payersQuery.isLoading ? (
        <View style={styles.skeletonWrap}>
          {[0, 1].map((item) => (
            <View key={item} style={styles.skeleton} />
          ))}
        </View>
      ) : payers.length ? (
        <>
          {visible.map((payer, index) => {
            const share = grandTotal > 0 ? payer.total / grandTotal : 0;
            return (
              <Pressable
                key={payer.id}
                style={({ pressed }) => [styles.row, index > 0 && styles.rowDivider, pressed && styles.pressed]}
                onPress={() => {
                  haptics.select();
                  setOpen(payer);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${payer.name}, ${money(payer.total)} in ${payer.count} payments`}
              >
                <UserAvatar name={payer.name} size={40} preferInitials />
                <View style={styles.flex}>
                  <View style={styles.rowTop}>
                    <Text style={styles.name} numberOfLines={1}>
                      {payer.name}
                    </Text>
                    <Text style={styles.total}>{money(payer.total)}</Text>
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>
                    {[
                      `${payer.count} ${payer.count === 1 ? 'payment' : 'payments'}`,
                      payer.lastPaid && `last ${payer.lastPaid}`,
                      payer.rail,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <View style={styles.shareTrack}>
                    <View style={[styles.shareFill, { width: `${Math.max(4, Math.round(share * 100))}%` }]} />
                  </View>
                </View>
              </Pressable>
            );
          })}
          {payers.length > SHOWN ? (
            <Pressable style={styles.more} onPress={() => setShowAll((value) => !value)} accessibilityRole="button">
              <Text style={styles.moreText}>{showAll ? 'Show less' : `Show all ${payers.length}`}</Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <View style={styles.empty}>
          <AppIcon name="incoming" size={18} color={colors.muted} />
          <Text style={styles.emptyText}>No payments yet. Share your details to get your first one.</Text>
        </View>
      )}

      <Modal
        visible={open !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setOpen(null)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(null)} accessibilityLabel="Close" />
          {open ? (
            <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHead}>
                <UserAvatar name={open.name} size={52} preferInitials />
                <View style={styles.flex}>
                  <Text style={styles.sheetTitle} numberOfLines={1}>
                    {open.name}
                  </Text>
                  <Text style={styles.meta}>
                    {[open.bank, open.rail].filter(Boolean).join(' · ') || 'Bank transfer'}
                  </Text>
                </View>
              </View>

              <View style={styles.stats}>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{money(open.total)}</Text>
                  <Text style={styles.statLabel}>Total received</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{open.count}</Text>
                  <Text style={styles.statLabel}>Payments</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{open.count ? money(open.total / open.count) : '—'}</Text>
                  <Text style={styles.statLabel}>Average</Text>
                </View>
              </View>

              <Text style={styles.listTitle}>Payments</Text>
              <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
                {open.payments.length ? (
                  open.payments.map((payment, index) => (
                    <Pressable
                      key={payment.reference || index}
                      style={({ pressed }) => [
                        styles.payment,
                        index > 0 && styles.rowDivider,
                        pressed && styles.pressed,
                      ]}
                      disabled={!payment.reference}
                      onPress={() => {
                        setOpen(null);
                        navigation.navigate('TransactionDetailsScreen', {
                          txReference: payment.reference,
                          preferRemoteDetails: true,
                        });
                      }}
                      accessibilityRole="button"
                    >
                      <View style={styles.flex}>
                        <Text style={styles.paymentDate}>{payment.date || 'Payment'}</Text>
                        {payment.rail ? <Text style={styles.meta}>via {payment.rail}</Text> : null}
                      </View>
                      <Text style={styles.paymentAmount}>+{money(payment.amount)}</Text>
                      {payment.reference ? (
                        <AppIcon name="chevronRight" size={14} color={colors.muted} weight="bold" />
                      ) : null}
                    </Pressable>
                  ))
                ) : (
                  <Text style={styles.emptyText}>Their payments will show here.</Text>
                )}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    card: {
      marginTop: spacing.m,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.m,
      paddingBottom: spacing.s,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.xs,
    },
    flex: {
      flex: 1,
    },
    title: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    skeletonWrap: {
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    skeleton: {
      height: 44,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 4,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    pressed: {
      opacity: 0.75,
    },
    rowTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    name: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    total: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    meta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    shareTrack: {
      marginTop: 6,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderLight,
      overflow: 'hidden',
    },
    shareFill: {
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.primary,
    },
    more: {
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    moreText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    empty: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.m,
    },
    emptyText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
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
      maxHeight: '80%',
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
    sheetHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    sheetTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stats: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    stat: {
      flex: 1,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
    },
    statValue: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statLabel: {
      marginTop: 2,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    listTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.xs,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    list: {
      flexGrow: 0,
    },
    payment: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s + 4,
    },
    paymentDate: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    paymentAmount: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.success,
    },
  });
