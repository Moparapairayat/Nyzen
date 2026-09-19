import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type EducationRecord = Record<string, any>;

const filters = ['All', 'Processing', 'Completed', 'Failed'];

function normalizeStatus(value: unknown): string {
  return String(value ?? '').trim().toUpperCase();
}

function statusTone(status: string, colors: any) {
  const normalized = normalizeStatus(status);
  if (normalized.includes('FAIL') || normalized.includes('REJECT')) {
    return { text: colors.danger, bg: 'rgba(220, 38, 38, 0.12)' };
  }
  if (normalized.includes('PROCESS') || normalized.includes('PENDING')) {
    return { text: colors.warning, bg: 'rgba(180, 83, 9, 0.12)' };
  }
  return { text: colors.success, bg: 'rgba(21, 128, 61, 0.12)' };
}

export function EducationFeeHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const historyQuery = useQuery({
    queryKey: ['education-fee-history'],
    queryFn: () => userService.getEducationFeeHistory(),
    staleTime: 20_000,
  });

  const records = useMemo<EducationRecord[]>(() => {
    return Array.isArray(historyQuery.data?.education_fees) ? historyQuery.data.education_fees : [];
  }, [historyQuery.data?.education_fees]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return records.filter((item) => {
      const status = normalizeStatus(item.status_text ?? item.status);
      const byStatus =
        statusFilter === 'All' ||
        (statusFilter === 'Processing' && (status.includes('PROCESS') || status.includes('PENDING'))) ||
        (statusFilter === 'Completed' && (status.includes('COMPLETED') || status.includes('SUCCESS'))) ||
        (statusFilter === 'Failed' && (status.includes('FAIL') || status.includes('REJECT')));
      const bySearch =
        !term ||
        String(item.institution ?? '').toLowerCase().includes(term) ||
        String(item.student_id ?? '').toLowerCase().includes(term) ||
        String(item.reference ?? item.trx ?? '').toLowerCase().includes(term);
      return byStatus && bySearch;
    });
  }, [records, search, statusFilter]);

  const overview = useMemo(() => {
    return records.reduce(
      (acc, item) => {
        const status = normalizeStatus(item.status_text ?? item.status);
        acc.total += 1;
        if (status.includes('PROCESS') || status.includes('PENDING')) acc.processing += 1;
        else if (status.includes('FAIL') || status.includes('REJECT')) acc.failed += 1;
        else acc.completed += 1;
        return acc;
      },
      { total: 0, processing: 0, completed: 0, failed: 0 },
    );
  }, [records]);

  const errorText = historyQuery.isError ? extractApiErrorMessage(historyQuery.error, 'Failed to load education fee history.') : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Education Fee History" subtitle="Bangladesh institution payment updates" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Overview</Text>
          <View style={styles.overviewRow}>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Total</Text>
              <Text style={styles.overviewValue}>{overview.total}</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Processing</Text>
              <Text style={[styles.overviewValue, { color: colors.warning }]}>{overview.processing}</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Completed</Text>
              <Text style={[styles.overviewValue, { color: colors.success }]}>{overview.completed}</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Failed</Text>
              <Text style={[styles.overviewValue, { color: colors.danger }]}>{overview.failed}</Text>
            </View>
          </View>
        </Card>

        <Card>
          <Input label="Search" placeholder="Institution, student ID, reference" value={search} onChangeText={setSearch} />
          <View style={styles.filterRow}>
            {filters.map((filter) => (
              <Chip key={filter} label={filter} selected={statusFilter === filter} onPress={() => setStatusFilter(filter)} />
            ))}
          </View>
        </Card>

        {historyQuery.isLoading ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading education fee history...</Text>
            </View>
          </Card>
        ) : null}
        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}
        {!historyQuery.isLoading && !errorText && filtered.length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle}>No education fee requests yet</Text>
            <Text style={styles.emptyText}>Submitted Bangladesh education fee requests will appear here with processing updates.</Text>
          </Card>
        ) : null}

        {filtered.map((item) => {
          const tone = statusTone(String(item.status_text ?? item.status ?? ''), colors);
          const sourceCurrency = String(item.source_currency ?? item.currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
          const payoutCurrency = String(item.payout_currency ?? 'BDT').trim().toUpperCase() || 'BDT';
          const timeline = Array.isArray(item.timeline) ? item.timeline : [];
          const activeStep = timeline.find((step: any) => String(step?.state ?? '').toLowerCase() === 'active');

          return (
            <Pressable
              key={String(item.reference ?? item.trx ?? item.id)}
              onPress={() =>
                navigation.navigate('TransactionDetailsScreen', {
                  txReference: String(item.reference ?? item.trx ?? ''),
                  preferRemoteDetails: true,
                  transaction: {
                    trx: item.trx ?? item.reference,
                    reference: item.reference ?? item.trx,
                    trx_type: item.trx_type ?? '-',
                    amount: Number(item.source_total_debit ?? item.total_amount ?? item.amount ?? 0),
                    charge: Number(item.source_fee ?? item.charge ?? item.fee ?? 0),
                    total_amount: Number(item.source_total_debit ?? item.total_amount ?? item.amount ?? 0),
                    final_amount: Number(item.payout_amount ?? item.final_amount ?? item.amount ?? 0),
                    remark: 'education_fee',
                    details: [item.institution, item.fee_type, item.student_id].filter(Boolean).join(' | '),
                    status: item.status,
                    status_text: item.status_text,
                    created_at: item.created_at,
                    created_at_diff: item.created_at_diff,
                    note: item.note,
                    other_data: {
                      title: 'Education Fee',
                      subtitle: item.institution ?? 'Institution',
                      note: item.note,
                    },
                  },
                })
              }
            >
              <Card style={styles.historyCard}>
                <View style={styles.headerRow}>
                  <View style={styles.headerLeft}>
                    <Text style={styles.institutionName}>{item.institution ?? 'Institution'}</Text>
                    <Text style={styles.metaText}>{item.fee_type ?? 'Education Fee'} | {item.student_id ?? 'Student ID unavailable'}</Text>
                  </View>
                  <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.statusChipText, { color: tone.text }]}>{item.status_text ?? item.status ?? 'Processing'}</Text>
                  </View>
                </View>

                <View style={styles.amountRow}>
                  <Text style={styles.amountText}>{formatCurrencyAmount(Number(item.source_total_debit ?? item.total_amount ?? item.amount ?? 0), sourceCurrency as any)}</Text>
                  <Text style={styles.amountMeta}>Institution gets {formatCurrencyAmount(Number(item.payout_amount ?? item.final_amount ?? item.amount ?? 0), payoutCurrency as any)}</Text>
                </View>

                {item.student_name ? (
                  <View style={styles.infoRow}>
                    <AppIcon ionicon="person-outline" size={14} color={colors.body} />
                    <Text style={styles.infoText}>{String(item.student_name)}</Text>
                  </View>
                ) : null}
                {activeStep?.description ? (
                  <View style={styles.infoRow}>
                    <AppIcon ionicon="time-outline" size={14} color={colors.body} />
                    <Text style={styles.infoText}>{String(activeStep.description)}</Text>
                  </View>
                ) : null}
                {item.settlement_eta ? (
                  <View style={styles.infoRow}>
                    <AppIcon ionicon="git-branch-outline" size={14} color={colors.body} />
                    <Text style={styles.infoText}>{String(item.settlement_eta)}</Text>
                  </View>
                ) : null}
                {item.fx_label ? (
                  <View style={styles.infoRow}>
                    <AppIcon ionicon="swap-horizontal-outline" size={14} color={colors.body} />
                    <Text style={styles.infoText}>{String(item.fx_label)}</Text>
                  </View>
                ) : null}

                <Text style={styles.referenceText}>Ref: {String(item.reference ?? item.trx ?? '')}</Text>
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    overviewRow: { flexDirection: 'row', gap: spacing.s },
    overviewItem: { flex: 1, backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft, borderRadius: 14, padding: spacing.s },
    overviewLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    overviewValue: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    filterRow: { flexDirection: 'row', flexWrap: 'wrap' },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.bold, fontSize: 12, color: colors.danger },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.xs },
    emptyText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    historyCard: { marginBottom: spacing.s },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s },
    headerLeft: { flex: 1 },
    institutionName: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    metaText: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    statusChip: { borderRadius: 999, paddingHorizontal: spacing.s, paddingVertical: 6 },
    statusChipText: { fontFamily: fonts.bold, fontSize: 11 },
    amountRow: { marginTop: spacing.m, gap: spacing.xs },
    amountText: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    amountMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    infoText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    referenceText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
  });
