import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import { Button, Card, Chip, Input, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, formatSignedAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import type { StatementEntry, StatementPeriod, StatementPreferences, StatementResponse } from '../../../services/ui/types';
import { useTheme } from '../../../hooks/useTheme';

type StatementFilters = {
  period: 'monthly' | 'custom';
  month?: number;
  year?: number;
  from?: string;
  to?: string;
  direction: 'all' | 'credit' | 'debit';
  category: 'all' | 'wallet' | 'payments' | 'banking' | 'growth';
  status: 'all' | 'pending' | 'completed' | 'failed';
  order: 'latest' | 'oldest';
  display_currency: string;
  page: number;
  limit: number;
};

const knownDetailScreens = new Set([
  'TransactionDetailsScreen',
  'BankTransferTransactionDetailsScreen',
  'RemittanceTransactionDetailsScreen',
  'DonationTransactionDetailsScreen',
  'GiftDetailsScreen',
  'MfsTransactionDetailsScreen',
  'MicroFinanceTransactionDetailsScreen',
  'LoanDetailsScreen',
  'SavingsDetailsScreen',
  'InvestmentDetailsScreen',
]);

const toIsoDate = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
const parseDateValue = (value?: string) => {
  const parsed = new Date(String(value ?? '').trim());
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
const formatDateLabel = (value?: string, fallback = 'Select date') => {
  const parsed = parseDateValue(value);
  if (!parsed) return fallback;
  return parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const statusTone = (value?: string) => {
  const text = String(value ?? '').toLowerCase();
  if (text.includes('pending') || text.includes('review') || text.includes('process')) return 'warning';
  if (text.includes('fail') || text.includes('reject') || text.includes('cancel') || text.includes('error')) return 'danger';
  return 'success';
};
const sanitizeStatementErrorMessage = (error: unknown, fallback: string) => {
  const message = extractApiErrorMessage(error, fallback).trim();
  const lowered = message.toLowerCase();
  if (
    message.includes('.php') ||
    message.includes('App\\') ||
    message.includes('Illuminate\\') ||
    message.includes('vendor\\') ||
    /^[A-Z]:\\/.test(message) ||
    lowered.includes('stack trace') ||
    lowered.includes('argument #') ||
    lowered.includes('must be of type')
  ) {
    return fallback;
  }
  return message;
};
const normalizeStatus = (value?: string) => String(value ?? '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()).trim();
const buildTransactionRouteParams = (entry: StatementEntry) => {
  const target = String(entry.detail_screen ?? 'TransactionDetailsScreen').trim();
  const reference = String(entry.detail_reference ?? entry.reference ?? '').trim();
  if (target === 'TransactionDetailsScreen') {
    return {
      txReference: reference || undefined,
      preferRemoteDetails: Boolean(reference),
      transaction: {
        trx: reference || undefined,
        reference: reference || undefined,
        amount: entry.amount ?? entry.net_amount,
        final_amount: entry.net_amount,
        charge: entry.fee,
        currency: entry.currency,
        status: entry.status,
        status_text: entry.status_text,
        created_at: entry.created_at,
        details: entry.subtitle,
        note: entry.note,
        remark: entry.type,
      },
    };
  }
  return { reference: reference || undefined, id: reference || undefined };
};

export function StatementScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const activeCurrency = getActiveCurrency();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const now = new Date();
  const [mode, setMode] = useState<'monthly' | 'custom'>('monthly');
  const [selectedPeriodKey, setSelectedPeriodKey] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePicker, setActivePicker] = useState<'start' | 'end' | null>(null);
  const [direction, setDirection] = useState<'all' | 'credit' | 'debit'>('all');
  const [category, setCategory] = useState<'all' | 'wallet' | 'payments' | 'banking' | 'growth'>('all');
  const [status, setStatus] = useState<'all' | 'pending' | 'completed' | 'failed'>('all');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StatementEntry[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [autoSend, setAutoSend] = useState(false);
  const [hasManualPreferenceEdit, setHasManualPreferenceEdit] = useState(false);

  const monthlySelection = useMemo(() => {
    const [yearText, monthText] = selectedPeriodKey.split('-');
    return { month: Number(monthText || now.getMonth() + 1), year: Number(yearText || now.getFullYear()) };
  }, [now, selectedPeriodKey]);

  const filters = useMemo<StatementFilters>(() => ({
    period: mode,
    month: mode === 'monthly' ? monthlySelection.month : undefined,
    year: mode === 'monthly' ? monthlySelection.year : undefined,
    from: mode === 'custom' ? startDate || undefined : undefined,
    to: mode === 'custom' ? endDate || undefined : undefined,
    direction,
    category,
    status,
    order: 'latest',
    display_currency: activeCurrency,
    page,
    limit: 20,
  }), [mode, monthlySelection, startDate, endDate, direction, category, status, activeCurrency, page]);

  const statementQuery = useQuery({
    queryKey: ['statement', filters],
    queryFn: () => userService.getStatements(filters),
    enabled: mode === 'monthly' || Boolean(startDate && endDate),
  });
  const preferencesQuery = useQuery({ queryKey: ['statement-preferences'], queryFn: () => userService.getStatementPreferences() });
  const savePreferencesMutation = useMutation({
    mutationFn: (payload: { statement_email?: string; statement_auto_send?: boolean }) => userService.updateStatementPreferences(payload),
    onSuccess: (response) => {
      const preferences = (response?.preferences ?? {}) as StatementPreferences;
      setEmailInput(String(preferences.statement_email ?? ''));
      setAutoSend(Boolean(preferences.statement_auto_send));
      setHasManualPreferenceEdit(false);
      void queryClient.invalidateQueries({ queryKey: ['statement-preferences'] });
      void queryClient.invalidateQueries({ queryKey: ['statement'] });
      Alert.alert('Saved', 'Statement delivery preferences were updated.');
    },
    onError: (error) => Alert.alert('Unable to save', sanitizeStatementErrorMessage(error, 'Failed to update statement preferences.')),
  });

  const emailMutation = useMutation({
    mutationFn: () => userService.emailStatement({
      email: emailInput.trim() || undefined,
      period: filters.period,
      month: filters.month,
      year: filters.year,
      from: filters.from,
      to: filters.to,
      direction: filters.direction,
      category: filters.category,
      status: filters.status,
      order: filters.order,
      display_currency: filters.display_currency,
    }),
    onSuccess: (response) => {
      Alert.alert('Statement emailed', `${response?.period_label ?? 'Statement'} was sent to ${response?.email ?? emailInput}.`);
      void queryClient.invalidateQueries({ queryKey: ['statement-preferences'] });
    },
    onError: (error) => Alert.alert('Email failed', sanitizeStatementErrorMessage(error, 'Unable to email the statement right now.')),
  });

  useEffect(() => {
    setPage(1);
    setRows([]);
  }, [mode, selectedPeriodKey, startDate, endDate, direction, category, status, activeCurrency]);

  useEffect(() => {
    const incoming = Array.isArray((statementQuery.data as StatementResponse | undefined)?.entries)
      ? ((statementQuery.data as StatementResponse).entries as StatementEntry[])
      : [];
    setRows((current) => {
      if (page <= 1) return incoming;
      const merged = [...current];
      for (const item of incoming) {
        const key = `${item.id ?? ''}:${item.reference ?? ''}:${item.created_at ?? ''}`;
        if (!merged.some((existing) => `${existing.id ?? ''}:${existing.reference ?? ''}:${existing.created_at ?? ''}` === key)) {
          merged.push(item);
        }
      }
      return merged;
    });
  }, [statementQuery.data, page]);

  useEffect(() => {
    if (hasManualPreferenceEdit) return;
    const responsePreferences = (statementQuery.data as StatementResponse | undefined)?.delivery_preferences;
    const queryPreferences = preferencesQuery.data?.preferences;
    const preferences = (queryPreferences ?? responsePreferences ?? {}) as StatementPreferences;
    setEmailInput(String(preferences.statement_email ?? ''));
    setAutoSend(Boolean(preferences.statement_auto_send));
  }, [hasManualPreferenceEdit, preferencesQuery.data, statementQuery.data]);

  const statement = (statementQuery.data as StatementResponse | undefined) ?? {};
  const summary = statement.summary ?? {};
  const periods = Array.isArray(statement.periods) ? statement.periods : [];
  const pagination = statement.pagination;
  const displayCurrency = String(summary.display_currency ?? activeCurrency).toUpperCase();
  const openingBalance = Number(summary.opening_balance ?? summary.starting_balance ?? 0);
  const closingBalance = Number(summary.closing_balance ?? summary.current_balance ?? 0);
  const credits = Number(summary.total_credit_amount ?? 0);
  const debits = Number(summary.total_debit_amount ?? 0);
  const netChange = Number(summary.net_change_amount ?? credits - debits);
  const attentionRows = rows.filter((item) => statusTone(item.status_text ?? item.status) !== 'success');
  const regularRows = rows.filter((item) => statusTone(item.status_text ?? item.status) === 'success');
  const hasMore = Boolean(pagination?.has_more || ((pagination?.current_page ?? 1) < (pagination?.last_page ?? 1)));
  const pickerStartValue = parseDateValue(startDate) ?? new Date();
  const pickerEndValue = parseDateValue(endDate) ?? pickerStartValue;
  const currentPreferences = ((preferencesQuery.data?.preferences ?? statement.delivery_preferences ?? {}) as StatementPreferences) ?? {};

  const applyDateSelection = (picker: 'start' | 'end', selectedDate?: Date) => {
    if (Platform.OS === 'android') setActivePicker(null);
    if (!selectedDate) return;
    if (picker === 'start') {
      const next = toIsoDate(selectedDate);
      setStartDate(next);
      const currentEnd = parseDateValue(endDate);
      if (currentEnd && selectedDate > currentEnd) setEndDate(next);
      return;
    }
    setEndDate(toIsoDate(selectedDate));
  };

  const openDatePicker = (picker: 'start' | 'end') => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: picker === 'start' ? pickerStartValue : pickerEndValue,
        mode: 'date',
        maximumDate: new Date(),
        minimumDate: picker === 'end' && startDate ? pickerStartValue : undefined,
        onChange: (_event, selectedDate) => applyDateSelection(picker, selectedDate),
      });
      return;
    }
    setActivePicker(picker);
  };

  const handleDateChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (!activePicker) return;
    applyDateSelection(activePicker, selectedDate);
  };

  const loadCustomRange = () => {
    const start = parseDateValue(startDate);
    const end = parseDateValue(endDate);
    if (!startDate || !endDate || !start || !end) {
      Alert.alert('Range required', 'Select both start and end dates first.');
      return;
    }
    if (start > end) {
      Alert.alert('Invalid range', 'Start date cannot be after end date.');
      return;
    }
    setMode('custom');
  };

  const openEntry = (entry: StatementEntry) => {
    const routeName = String(entry.detail_screen ?? 'TransactionDetailsScreen').trim();
    const target = knownDetailScreens.has(routeName) ? routeName : 'TransactionDetailsScreen';
    navigation.navigate(target, buildTransactionRouteParams(entry));
  };

  const shareSummary = async () => {
    try {
      await Share.share({
        title: 'NyZen Statement',
        message: [
          `NyZen ${summary.period_label ?? 'Statement'}`,
          `Opening Balance: ${formatCurrencyAmount(openingBalance, displayCurrency as any)}`,
          `Closing Balance: ${formatCurrencyAmount(closingBalance, displayCurrency as any)}`,
          `Credits: ${formatCurrencyAmount(credits, displayCurrency as any)}`,
          `Debits: ${formatCurrencyAmount(debits, displayCurrency as any)}`,
          `Transactions: ${summary.total_transaction_count ?? 0}`,
        ].join('\n'),
      });
    } catch (error) {
      Alert.alert('Share failed', extractApiErrorMessage(error, 'Unable to share the statement.'));
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Statements" subtitle="Real statements, entries, and delivery" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroRow}>
            <View style={styles.heroCopy}>
              <Text style={styles.heroLabel}>Statement Overview</Text>
              <Text style={styles.heroTitle}>{summary.period_label ?? 'Monthly Statement'}</Text>
              <Text style={styles.heroSubtitle}>{summary.period_start && summary.period_end ? `${formatDateLabel(summary.period_start, '')} - ${formatDateLabel(summary.period_end, '')}` : 'Live wallet statement summary'}</Text>
            </View>
            <View style={styles.heroBadge}><Text style={styles.heroBadgeText}>{displayCurrency}</Text></View>
          </View>
          <View style={styles.statsRow}>
            <HeroStat label="Opening" value={formatCurrencyAmount(openingBalance, displayCurrency as any)} styles={styles} />
            <HeroStat label="Closing" value={formatCurrencyAmount(closingBalance, displayCurrency as any)} styles={styles} />
          </View>
          <View style={styles.metricsRow}>
            <Metric label="Credits" value={formatCurrencyAmount(credits, displayCurrency as any)} styles={styles} tone="success" />
            <Metric label="Debits" value={formatCurrencyAmount(debits, displayCurrency as any)} styles={styles} tone="danger" />
            <Metric label="Net" value={formatSignedAmount(netChange, displayCurrency as any)} styles={styles} tone={netChange >= 0 ? 'success' : 'danger'} />
            <Metric label="Count" value={String(summary.total_transaction_count ?? 0)} styles={styles} tone="neutral" />
          </View>
        </LinearGradient>

        <Card>
          <View style={styles.headerRow}><Text style={styles.sectionTitle}>Statement Periods</Text><Pressable onPress={() => void statementQuery.refetch()}><Text style={styles.link}>Refresh</Text></Pressable></View>
          <View style={styles.chipRow}>{periods.map((period: StatementPeriod) => <Chip key={period.key} label={period.short_label ?? period.label} selected={mode === 'monthly' && period.key === selectedPeriodKey} onPress={() => { setMode('monthly'); setSelectedPeriodKey(period.key); }} />)}</View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Custom Range</Text>
          <Text style={styles.subtle}>Generate a statement for any date range.</Text>
          <Pressable style={styles.dateField} onPress={() => openDatePicker('start')}><Text style={[styles.dateText, !startDate && styles.muted]}>{formatDateLabel(startDate)}</Text><AppIcon ionicon="calendar-outline" size={18} color={colors.primary} /></Pressable>
          <Pressable style={styles.dateField} onPress={() => openDatePicker('end')}><Text style={[styles.dateText, !endDate && styles.muted]}>{formatDateLabel(endDate)}</Text><AppIcon ionicon="calendar-outline" size={18} color={colors.primary} /></Pressable>
          {activePicker ? <View style={styles.pickerWrap}><DateTimePicker value={activePicker === 'start' ? pickerStartValue : pickerEndValue} mode="date" display={Platform.OS === 'ios' ? 'spinner' : 'default'} maximumDate={new Date()} minimumDate={activePicker === 'end' && startDate ? pickerStartValue : undefined} onChange={handleDateChange} />{Platform.OS === 'ios' ? <Button label="Done" size="sm" fullWidth={false} onPress={() => setActivePicker(null)} /> : null}</View> : null}
          <Button label="Load Custom Statement" variant="secondary" onPress={loadCustomRange} />
        </Card>
        <Card>
          <View style={styles.headerRow}><Text style={styles.sectionTitle}>Delivery Preferences</Text><Pressable onPress={() => void preferencesQuery.refetch()}><Text style={styles.link}>Reload</Text></Pressable></View>
          <Input label="Statement Email" placeholder="Enter statement email" value={emailInput} onChangeText={(value) => { setHasManualPreferenceEdit(true); setEmailInput(value); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          <Pressable style={styles.preferenceRow} onPress={() => { setHasManualPreferenceEdit(true); setAutoSend((current) => !current); }}>
            <View style={styles.preferenceCopy}>
              <Text style={styles.preferenceTitle}>Auto-send Monthly</Text>
              <Text style={styles.preferenceSubtitle}>{currentPreferences.statement_last_sent_period ? `Last sent: ${currentPreferences.statement_last_sent_period}` : 'Send the latest monthly statement on the 1st of each month'}</Text>
            </View>
            <View style={[styles.togglePill, autoSend && styles.togglePillActive]}><Text style={[styles.toggleText, autoSend && styles.toggleTextActive]}>{autoSend ? 'On' : 'Off'}</Text></View>
          </Pressable>
          <View style={styles.buttonGap}>
            <Button label="Save Preferences" variant="secondary" onPress={() => savePreferencesMutation.mutate({ statement_email: emailInput.trim(), statement_auto_send: autoSend })} loading={savePreferencesMutation.isPending} />
            <Button label="Email This Statement" onPress={() => emailMutation.mutate()} loading={emailMutation.isPending} disabled={statementQuery.isLoading} />
            <Button label="Share Summary" variant="ghost" onPress={() => void shareSummary()} />
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Filters</Text>
          <Text style={styles.filterLabel}>Direction</Text>
          <View style={styles.chipRow}>{[{ value: 'all', label: 'All' }, { value: 'credit', label: 'Money In' }, { value: 'debit', label: 'Money Out' }].map((item) => <Chip key={item.value} label={item.label} selected={direction === item.value} onPress={() => setDirection(item.value as typeof direction)} />)}</View>
          <Text style={styles.filterLabel}>Category</Text>
          <View style={styles.chipRow}>{[{ value: 'all', label: 'All' }, { value: 'wallet', label: 'Wallet' }, { value: 'payments', label: 'Payments' }, { value: 'banking', label: 'Banking' }, { value: 'growth', label: 'Growth' }].map((item) => <Chip key={item.value} label={item.label} selected={category === item.value} onPress={() => setCategory(item.value as typeof category)} />)}</View>
          <Text style={styles.filterLabel}>Status</Text>
          <View style={styles.chipRow}>{[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'completed', label: 'Completed' }, { value: 'failed', label: 'Failed' }].map((item) => <Chip key={item.value} label={item.label} selected={status === item.value} onPress={() => setStatus(item.value as typeof status)} />)}</View>
        </Card>

        {statementQuery.isLoading && page === 1 ? <Card><View style={styles.center}><ActivityIndicator size="small" color={colors.primary} /><Text style={styles.subtle}>Loading real statement data...</Text></View></Card> : null}
        {statementQuery.isError ? <Card><Text style={styles.errorText}>{sanitizeStatementErrorMessage(statementQuery.error, 'Failed to load statement data.')}</Text></Card> : null}

        {attentionRows.length > 0 ? (
          <Card>
            <Text style={styles.sectionTitle}>Needs Attention</Text>
            {attentionRows.map((entry) => (
              <View key={`${entry.id ?? ''}:${entry.reference ?? ''}:${entry.created_at ?? ''}:attention`}>
                <StatementRow entry={entry} styles={styles} colors={colors} onPress={() => openEntry(entry)} />
              </View>
            ))}
          </Card>
        ) : null}

        <Card>
          <View style={styles.headerRow}><Text style={styles.sectionTitle}>Recent Activity</Text><Text style={styles.subtleSmall}>{rows.length} loaded</Text></View>
          {regularRows.length === 0 && attentionRows.length === 0 && !statementQuery.isLoading ? <View style={styles.emptyWrap}><AppIcon ionicon="swap-horizontal-outline" size={28} color={colors.primary} /><Text style={styles.emptyTitle}>No statement entries found</Text><Text style={styles.subtleCenter}>Transactions in the selected period will appear here.</Text></View> : null}
          {regularRows.map((entry) => (
            <View key={`${entry.id ?? ''}:${entry.reference ?? ''}:${entry.created_at ?? ''}:regular`}>
              <StatementRow entry={entry} styles={styles} colors={colors} onPress={() => openEntry(entry)} />
            </View>
          ))}
          {hasMore ? <Button label={statementQuery.isFetching && page > 1 ? 'Loading...' : 'Load More'} variant="secondary" onPress={() => setPage((current) => current + 1)} disabled={statementQuery.isFetching} /> : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatementRow({ entry, styles, colors, onPress }: { entry: StatementEntry; styles: ReturnType<typeof createStyles>; colors: any; onPress: () => void }) {
  const amount = Number(entry.net_amount ?? entry.amount ?? 0);
  const currency = String(entry.currency ?? 'USD').toUpperCase();
  const tone = statusTone(entry.status_text ?? entry.status);
  return (
    <Pressable style={styles.entryRow} onPress={onPress}>
      <View style={styles.entryIcon}><AppIcon ionicon={(entry.icon as any) || 'wallet-outline'} size={18} color={colors.primary} /></View>
      <View style={styles.entryBody}>
        <View style={styles.entryTop}><Text style={styles.entryTitle} numberOfLines={1}>{entry.title ?? 'Transaction'}</Text>{normalizeStatus(entry.status_text ?? entry.status) ? <View style={[styles.statusPill, tone === 'danger' ? styles.statusDanger : tone === 'warning' ? styles.statusWarning : styles.statusSuccess]}><Text style={[styles.statusText, tone === 'danger' ? styles.statusDangerText : tone === 'warning' ? styles.statusWarningText : styles.statusSuccessText]}>{normalizeStatus(entry.status_text ?? entry.status)}</Text></View> : null}</View>
        <Text style={styles.entrySubtitle} numberOfLines={2}>{entry.subtitle ?? entry.reference ?? 'Wallet activity'}</Text>
        <View style={styles.entryBottom}><Text style={styles.subtleSmall}>{formatDateLabel(entry.created_at, 'Recent')}</Text><Text style={styles.entryAmount}>{formatSignedAmount(String(entry.direction).toLowerCase() === 'debit' ? -Math.abs(amount) : Math.abs(amount), currency as any)}</Text></View>
      </View>
    </Pressable>
  );
}

function HeroStat({ label, value, styles }: { label: string; value: string; styles: ReturnType<typeof createStyles> }) {
  return <View style={styles.statCard}><Text style={styles.statLabel}>{label}</Text><Text style={styles.statValue}>{value}</Text></View>;
}

function Metric({ label, value, styles, tone }: { label: string; value: string; styles: ReturnType<typeof createStyles>; tone: 'success' | 'danger' | 'neutral' }) {
  return <View style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={[styles.metricValue, tone === 'success' && styles.metricSuccess, tone === 'danger' && styles.metricDanger]}>{value}</Text></View>;
}

const createStyles = (colors: any, isDark: boolean) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, gap: spacing.l, paddingBottom: spacing.xxl },
  hero: { borderRadius: radius.xl, padding: spacing.l, gap: spacing.m },
  heroRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.m },
  heroCopy: { flex: 1, minWidth: 0 },
  heroLabel: { color: colors.white, opacity: 0.82, fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: spacing.xs },
  heroTitle: { color: colors.white, fontFamily: fonts.bold, fontSize: 28, lineHeight: 34 },
  heroSubtitle: { marginTop: spacing.xs, color: colors.white, opacity: 0.86, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  heroBadge: { alignSelf: 'flex-start', borderRadius: radius.max, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', paddingHorizontal: spacing.s + 2, paddingVertical: spacing.xs + 1 },
  heroBadgeText: { color: colors.white, fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  statsRow: { flexDirection: 'row', gap: spacing.s },
  statCard: { flex: 1, borderRadius: radius.l, padding: spacing.m, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  statLabel: { color: colors.white, opacity: 0.74, fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, marginBottom: spacing.xs },
  statValue: { color: colors.white, fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.m },
  metric: { minWidth: 70 },
  metricLabel: { color: colors.white, opacity: 0.74, fontFamily: fonts.regular, fontSize: 11, lineHeight: 15, marginBottom: 2 },
  metricValue: { color: colors.white, fontFamily: fonts.bold, fontSize: 13, lineHeight: 17 },
  metricSuccess: { color: '#CFFFE3' },
  metricDanger: { color: '#FFE0E0' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.m, marginBottom: spacing.s },
  sectionTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 16, lineHeight: 22 },
  subtle: { color: colors.body, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, marginBottom: spacing.m },
  subtleSmall: { color: colors.body, fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  subtleCenter: { color: colors.body, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, textAlign: 'center', maxWidth: 260 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.s },
  dateField: { minHeight: 48, borderRadius: radius.l, borderWidth: 1, borderColor: colors.borderLight, backgroundColor: colors.surfaceAlt, paddingHorizontal: spacing.m, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.m },
  dateText: { color: colors.text, fontFamily: fonts.regular, fontSize: 15, lineHeight: 20 },
  muted: { color: colors.muted },
  pickerWrap: { marginBottom: spacing.m, borderRadius: radius.l, overflow: 'hidden', backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.borderLight, padding: spacing.s },
  preferenceRow: { borderRadius: radius.l, borderWidth: 1, borderColor: colors.borderLight, backgroundColor: colors.surfaceAlt, padding: spacing.m, flexDirection: 'row', alignItems: 'center', gap: spacing.m, marginBottom: spacing.m },
  preferenceCopy: { flex: 1, minWidth: 0 },
  preferenceTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, marginBottom: spacing.xs },
  preferenceSubtitle: { color: colors.body, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
  togglePill: { minWidth: 54, borderRadius: radius.max, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.s + 2, paddingVertical: spacing.xs + 1, alignItems: 'center' },
  togglePillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  toggleText: { color: colors.body, fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  toggleTextActive: { color: colors.white },
  buttonGap: { gap: spacing.s },
  filterLabel: { color: colors.body, fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, marginBottom: spacing.xs },
  center: { minHeight: 84, alignItems: 'center', justifyContent: 'center', gap: spacing.s },
  errorText: { color: colors.danger, fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
  emptyWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xl, gap: spacing.s },
  emptyTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 16, lineHeight: 22 },
  entryRow: { flexDirection: 'row', gap: spacing.m, paddingVertical: spacing.m, borderTopWidth: 1, borderTopColor: colors.borderLight },
  entryIcon: { width: 40, height: 40, borderRadius: radius.max, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.borderLight, marginTop: 2 },
  entryBody: { flex: 1, minWidth: 0 },
  entryTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.s, marginBottom: spacing.xs },
  entryTitle: { flex: 1, color: colors.text, fontFamily: fonts.bold, fontSize: 14, lineHeight: 19 },
  entrySubtitle: { color: colors.body, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, marginBottom: spacing.s },
  entryBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.s },
  entryAmount: { color: colors.text, fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, textAlign: 'right', flexShrink: 1 },
  statusPill: { borderRadius: radius.max, paddingHorizontal: spacing.s, paddingVertical: 4, borderWidth: 1, alignSelf: 'flex-start' },
  statusText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14 },
  statusSuccess: { backgroundColor: isDark ? 'rgba(25,135,84,0.18)' : '#EBFFF4', borderColor: isDark ? 'rgba(25,135,84,0.28)' : '#B9F0CF' },
  statusSuccessText: { color: isDark ? '#8EF2B5' : '#18794E' },
  statusWarning: { backgroundColor: isDark ? 'rgba(255,193,7,0.18)' : '#FFF9E8', borderColor: isDark ? 'rgba(255,193,7,0.28)' : '#FFE39C' },
  statusWarningText: { color: isDark ? '#FFD76A' : '#A56900' },
  statusDanger: { backgroundColor: isDark ? 'rgba(220,53,69,0.18)' : '#FFF0F3', borderColor: isDark ? 'rgba(220,53,69,0.28)' : '#FFC6CF' },
  statusDangerText: { color: isDark ? '#FF9EAE' : '#B42318' },
  link: { color: colors.primary, fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
});

