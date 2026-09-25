import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

export type BankTransferTimelineStep = {
  code?: string;
  label?: string;
  description?: string;
  at?: string | null;
  state?: 'done' | 'active' | 'todo' | 'failed' | string;
};

export function normalizeBankTransferTimeline(raw: unknown): BankTransferTimelineStep[] {
  if (!Array.isArray(raw)) return [];

  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item: any) => ({
      code: String(item.code ?? '').trim(),
      label: String(item.label ?? '').trim() || 'Update',
      description: String(item.description ?? '').trim(),
      at: String(item.at ?? '').trim() || null,
      state:
        String(item.state ?? '')
          .trim()
          .toLowerCase() || 'todo',
    }));
}

export function formatBankTransferTimelineTime(value?: string | null): string {
  if (!value) return 'Waiting for update';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function BankTransferTimelineCard({
  title = 'Processing Timeline',
  steps,
}: {
  title?: string;
  steps: BankTransferTimelineStep[];
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  if (!steps.length) return null;

  return (
    <Card style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      {steps.map((step, index) => {
        const state = String(step.state ?? 'todo').toLowerCase();
        const isDone = state === 'done';
        const isActive = state === 'active';
        const isFailed = state === 'failed';

        return (
          <View key={`${step.code ?? step.label}-${index}`} style={styles.row}>
            <View style={styles.rail}>
              <View
                style={[
                  styles.dot,
                  isDone && styles.dotDone,
                  isActive && styles.dotActive,
                  isFailed && styles.dotFailed,
                ]}
              />
              {index < steps.length - 1 ? <View style={styles.line} /> : null}
            </View>
            <View style={styles.body}>
              <Text style={styles.label}>{step.label}</Text>
              <Text style={styles.time}>{formatBankTransferTimelineTime(step.at)}</Text>
              {step.description ? <Text style={styles.description}>{step.description}</Text> : null}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    card: { width: '100%', marginBottom: spacing.m },
    title: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.m },
    row: { flexDirection: 'row', alignItems: 'stretch' },
    rail: { width: 24, alignItems: 'center' },
    dot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      marginTop: 4,
    },
    dotDone: { backgroundColor: colors.success },
    dotActive: { backgroundColor: colors.warning },
    dotFailed: { backgroundColor: colors.danger },
    line: {
      flex: 1,
      width: 2,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      marginTop: 6,
      marginBottom: 4,
    },
    body: {
      flex: 1,
      paddingBottom: spacing.m,
      marginLeft: spacing.s,
    },
    label: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, marginBottom: spacing.xs },
    time: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    description: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
  });
