import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { ACCOUNT_FIELDS } from './accountKit';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type Step = { text: string; fields?: string[] };
type Source = { key: string; label: string; icon: AppIconName; steps: Step[] };

// The local rail each currency's details are paid over.
const RAIL: Record<string, string> = {
  USD: 'ACH',
  EUR: 'SEPA',
  GBP: 'Faster Payments',
};

// The details each payer asks for, per currency.
const PAYER_FIELDS: Record<string, string[]> = {
  USD: ['account_holder', 'routing_number', 'account_number', 'account_type'],
  EUR: ['account_holder', 'iban', 'bic'],
  GBP: ['account_holder', 'sort_code', 'account_number'],
};

function sourcesFor(code: string): Source[] {
  const fields = PAYER_FIELDS[code] ?? [];
  const rail = RAIL[code] ?? 'bank';
  const client: Source = {
    key: 'client',
    label: 'Client or employer',
    icon: 'briefcase',
    steps: [
      { text: 'Send your client these details, or tap "Copy for invoice" below and paste them into your invoice.' },
      { text: 'They need:', fields },
      {
        text: `Ask for a local ${rail} transfer in ${code}, not an international wire. It usually arrives faster and costs less.`,
      },
      { text: `We'll notify you as soon as the money lands in your ${code} balance.` },
    ],
  };
  const deel: Source = {
    key: 'deel',
    label: 'Deel',
    icon: 'laptop',
    steps: [
      { text: 'In Deel, open Withdraw and add a new withdrawal method.' },
      { text: `Choose a bank transfer in ${code} and enter:`, fields },
      { text: `Save it, then withdraw. The money comes into your NyZen ${code} balance.` },
    ],
  };
  if (code === 'USD') {
    return [
      {
        key: 'upwork',
        label: 'Upwork',
        icon: 'laptop',
        steps: [
          { text: 'On Upwork, go to Settings → Get Paid → Add a method.' },
          { text: 'Choose "Direct to U.S. Bank (USD)" and enter:', fields },
          { text: 'Upwork checks new methods for a few days. Once approved, set it as your preferred method.' },
        ],
      },
      deel,
      client,
    ];
  }
  return [client, deel];
}

/** Step-by-step help for putting issued account details into the apps people get paid through. */
export function GetPaidGuide({ code, details }: { code: string; details: Record<string, any> }) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const sources = useMemo(() => sourcesFor(code), [code]);
  const [active, setActive] = useState(sources[0]?.key);
  const [copied, setCopied] = useState<string | null>(null);
  const source = sources.find((item) => item.key === active) ?? sources[0];
  const labels = useMemo(
    () => Object.fromEntries((ACCOUNT_FIELDS[code] ?? []).map((field) => [field.key, field.label])),
    [code],
  );

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (key: string, value: string) => {
    await Clipboard.setStringAsync(value).catch(() => undefined);
    haptics.select();
    setCopied(key);
  };

  const invoiceText = () =>
    [
      `Payment details (${code})`,
      ...(ACCOUNT_FIELDS[code] ?? [])
        .map((field) => [field.label, String(details[field.key] ?? '').trim()] as const)
        .filter(([, value]) => value)
        .map(([label, value]) => `${label}: ${value}`),
    ].join('\n');

  if (!source) return null;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headIcon}>
          <AppIcon name="book" size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.title}>How to get paid</Text>
          <Text style={styles.subtitle}>Where are you getting paid from?</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        {sources.map((item) => {
          const on = item.key === source.key;
          return (
            <Pressable
              key={item.key}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => {
                haptics.select();
                setActive(item.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {source.steps.map((step, index) => (
        <View key={`${source.key}-${index}`} style={styles.step}>
          <View style={styles.stepNumber}>
            <Text style={styles.stepNumberText}>{index + 1}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.stepText}>{step.text}</Text>
            {step.fields?.length ? (
              <View style={styles.fields}>
                {step.fields.map((key) => {
                  const value = String(details[key] ?? '').trim();
                  if (!value) return null;
                  const id = `${source.key}-${key}`;
                  return (
                    <Pressable
                      key={key}
                      style={styles.field}
                      onPress={() => void copy(id, value)}
                      accessibilityRole="button"
                      accessibilityLabel={`Copy ${labels[key] ?? key}`}
                    >
                      <View style={styles.flex}>
                        <Text style={styles.fieldLabel}>{labels[key] ?? key}</Text>
                        <Text style={styles.fieldValue} numberOfLines={1}>
                          {value}
                        </Text>
                      </View>
                      <AppIcon
                        name={copied === id ? 'check' : 'copy'}
                        size={15}
                        color={copied === id ? colors.success : colors.primary}
                      />
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>
      ))}

      <Pressable
        style={({ pressed }) => [styles.invoice, pressed && styles.pressed]}
        onPress={() => void copy('invoice', invoiceText())}
        accessibilityRole="button"
      >
        <AppIcon name={copied === 'invoice' ? 'check' : 'copy'} size={16} color={colors.primary} />
        <Text style={styles.invoiceText}>{copied === 'invoice' ? 'Copied' : 'Copy for invoice'}</Text>
      </Pressable>
      <Text style={styles.hint}>Menu names can differ a little between app versions.</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    card: {
      marginTop: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    headIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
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
    tabs: {
      marginTop: spacing.m,
      marginBottom: spacing.s,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    tab: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.max,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    tabOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    tabText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    tabTextOn: {
      color: colors.primary,
    },
    step: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    stepNumber: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    stepNumberText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    stepText: {
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    fields: {
      marginTop: spacing.s,
      gap: 6,
    },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s,
      borderRadius: radius.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
    },
    fieldLabel: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    fieldValue: {
      marginTop: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    invoice: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    pressed: {
      opacity: 0.8,
    },
    invoiceText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    hint: {
      marginTop: spacing.s,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
  });
