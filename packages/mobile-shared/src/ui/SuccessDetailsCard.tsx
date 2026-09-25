import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getActiveSession } from '../lib/api/sessionHolder';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppIcon } from './AppIcon';
import { formatCurrencyAmount } from '../lib/money/currencyStore';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, radius, spacing } from './theme';

export type SuccessDetail = {
  label: string;
  value: string;
};

function formatValue(value: unknown, activeCurrency: string): string {
  if (value === undefined || value === null || value === '') {
    return '';
  }
  if (typeof value === 'number') {
    return formatCurrencyAmount(value, activeCurrency as any);
  }
  const text = String(value).trim();
  const numeric = Number(text.replace(/,/g, ''));
  if (!Number.isNaN(numeric) && /^[0-9]+(\.[0-9]+)?$/.test(text.replace(/,/g, ''))) {
    return formatCurrencyAmount(numeric, activeCurrency as any);
  }
  return text;
}

export function buildSuccessDetails(
  params: Record<string, any>,
  activeCurrency: string,
  extra: SuccessDetail[] = [],
) {
  const amount =
    params?.amount ??
    params?.total_amount ??
    params?.payable ??
    params?.final_amount ??
    params?.price;
  const fee = params?.fee ?? params?.charge ?? params?.processing_fee ?? params?.service_charge;
  const discount =
    params?.discount ??
    params?.coupon_discount ??
    params?.discount_amount;
  const parsedDiscount = Number(discount ?? 0);
  const hasDiscount = Number.isFinite(parsedDiscount) && parsedDiscount > 0;
  const total =
    params?.total ??
    params?.payable ??
    params?.final_amount ??
    (amount !== undefined && fee !== undefined ? Number(amount) + Number(fee) : undefined);
  const method =
    params?.method?.name ??
    params?.method ??
    params?.provider?.name ??
    params?.gateway ??
    params?.bank ??
    params?.network;
  const transactionType =
    params?.transactionType ??
    params?.type ??
    params?.serviceType ??
    params?.action ??
    params?.remark ??
    params?.title ??
    params?.category;
  let transactionId =
    params?.transaction_id ??
    params?.trx ??
    params?.reference ??
    params?.ref ??
    params?.id;
  if (!transactionId) {
    if (!params.__generated_trx) {
      const seed = Date.now().toString(36).toUpperCase().slice(-8);
      params.__generated_trx = `TRX-${seed}`;
    }
    transactionId = params.__generated_trx;
  }
  const account =
    params?.accountNumber ??
    params?.account ??
    params?.to ??
    params?.recipient ??
    params?.receiver ??
    params?.wallet;
  const status = params?.status ?? params?.status_text ?? 'Success';
  const date =
    params?.date ??
    params?.created_at ??
    params?.created_at_diff ??
    params?.time ??
    new Date().toLocaleString();
  const sessionBalance =
    getActiveSession()?.user?.balance ??
    getActiveSession()?.user?.wallet_balance ??
    getActiveSession()?.user?.available_balance ??
    getActiveSession()?.user?.current_balance;
  const newBalance =
    params?.newBalance ??
    params?.balance ??
    params?.available_balance ??
    params?.wallet_balance ??
    params?.current_balance ??
    sessionBalance;
  const reference =
    params?.reference ??
    params?.reference_no ??
    params?.ref ??
    params?.ref_no;
  const note =
    params?.note ??
    params?.remark ??
    params?.message ??
    params?.description;

  const rows: SuccessDetail[] = [
    { label: 'Amount', value: formatValue(amount, activeCurrency) },
    {
      label: 'Discount',
      value: hasDiscount ? `- ${formatValue(parsedDiscount, activeCurrency)}` : '',
    },
    { label: 'Charge', value: formatValue(fee, activeCurrency) },
    { label: 'Total', value: formatValue(total, activeCurrency) },
    { label: 'Transaction Type', value: transactionType ? String(transactionType) : '' },
    { label: 'Transaction ID', value: transactionId ? String(transactionId) : '' },
    { label: 'Method', value: method ? String(method) : '' },
    { label: 'Account', value: account ? String(account) : '' },
    { label: 'Reference', value: reference ? String(reference) : '' },
    { label: 'New Balance', value: formatValue(newBalance, activeCurrency) },
    { label: 'Note', value: note ? String(note) : '' },
    { label: 'Status', value: status ? String(status) : '' },
    { label: 'Time', value: date ? String(date) : '' },
    ...extra,
  ];

  return rows.filter((row) => row.value);
}

export function SuccessDetailsCard({
  title = 'Transaction Details',
  details,
}: {
  title?: string;
  details: SuccessDetail[];
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [copiedValue, setCopiedValue] = useState<string | null>(null);

  useEffect(() => {
    if (!copiedValue) return undefined;
    const timer = setTimeout(() => setCopiedValue(null), 1500);
    return () => clearTimeout(timer);
  }, [copiedValue]);

  const handleCopy = useCallback(async (value: string) => {
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      setCopiedValue(value);
    } catch {
      setCopiedValue(null);
    }
  }, []);

  if (!details?.length) {
    return null;
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      {details.map((row, index) => (
        <View key={`${row.label}-${row.value}`} style={[styles.row, index > 0 && styles.rowBorder]}>
          <Text style={styles.label}>{row.label}</Text>
          <View style={styles.valueRow}>
            <Text style={styles.value}>{row.value}</Text>
            {row.label === 'Transaction ID' && row.value ? (
              <Pressable style={styles.copyButton} onPress={() => handleCopy(row.value)}>
                <AppIcon
                  ionicon={copiedValue === row.value ? 'checkmark' : 'copy-outline'}
                  size={14}
                  color={copiedValue === row.value ? colors.success : colors.primary}
                />
                <Text style={styles.copyText}>{copiedValue === row.value ? 'Copied' : 'Copy'}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: typeof import('./theme').lightColors) =>
  StyleSheet.create({
    card: {
      width: '100%',
      marginTop: spacing.m,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.m,
      paddingBottom: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    row: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.s + 2,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    label: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    valueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 1,
    },
    value: {
      fontFamily: fonts.bold,
      color: colors.text,
      marginLeft: spacing.s,
      textAlign: 'right',
      flexShrink: 1,
    },
    copyButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.xs,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
    },
    copyText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.primary,
    },
  });
