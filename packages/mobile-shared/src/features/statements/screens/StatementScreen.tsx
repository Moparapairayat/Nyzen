import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { HeaderIconButton, PageHeader, fonts, radius, spacing } from '../../../ui';
import type { SuccessDetail } from '../../../ui/SuccessDetailsCard';
import { formatCurrencyAmount, getActiveCurrency } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { shareStatementPdf } from '../statementPdf';
import { useAuth } from '../../../app/providers/AuthProvider';
import { statementsApi } from '../api';
import type { StatementEntry, StatementPeriod, StatementPreferences, StatementResponse } from '../../../lib/api/types';
import { useTheme } from '../../../lib/hooks/useTheme';
import { BottomSheet, CustomPeriodSheetBody, DeliverySheetBody, FilterSheetBody } from '../components/StatementSheets';
import { DirectionBar, StatementActions } from '../components/StatementControls';
import { StatementSummary } from '../components/StatementSummary';
import {
  type Category,
  type Direction,
  type Status,
  cleanError,
  detailRouteFor,
  entryKey,
  groupByDay,
  parseDate,
  shortDate,
  statementHolder,
  toIsoDate,
  toRow,
} from '../statementEntries';
import { TransactionRow } from '../../transactions/components/TransactionRow';
import { parseTxDate, txDayLabel } from '../../transactions/txFormat';

type Sheet = 'custom' | 'delivery' | 'filters' | null;

/** A month (or any range) of the wallet: where it started, where it ended, and every line between. */
export function StatementScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const activeCurrency = getActiveCurrency();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const today = new Date();
  const [mode, setMode] = useState<'monthly' | 'custom'>('monthly');
  const [periodKey, setPeriodKey] = useState(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`);
  const [range, setRange] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [draft, setDraft] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [iosPicker, setIosPicker] = useState<'from' | 'to' | null>(null);
  const [direction, setDirection] = useState<Direction>('all');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StatementEntry[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [email, setEmail] = useState('');
  const [autoSend, setAutoSend] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState<Category>('all');
  const [status, setStatus] = useState<Status>('all');
  const [pdfBusy, setPdfBusy] = useState(false);
  const { session } = useAuth();

  // Opened for a given month, e.g. from "Your September statement is ready".
  useEffect(() => {
    const wantMonth = Number(route.params?.month);
    const wantYear = Number(route.params?.year);
    if (wantMonth >= 1 && wantMonth <= 12 && wantYear > 2000) {
      setMode('monthly');
      setPeriodKey(`${wantYear}-${String(wantMonth).padStart(2, '0')}`);
    }
  }, [route.params?.month, route.params?.year, route.params?.at]);

  const [year, month] = periodKey.split('-').map(Number);
  const filters = useMemo(
    () => ({
      period: mode,
      month: mode === 'monthly' ? month : undefined,
      year: mode === 'monthly' ? year : undefined,
      from: mode === 'custom' ? range.from : undefined,
      to: mode === 'custom' ? range.to : undefined,
      direction,
      category,
      status,
      order: 'latest' as const,
      display_currency: activeCurrency,
      page,
      limit: 30,
    }),
    [mode, month, year, range, direction, category, status, activeCurrency, page],
  );

  const statementQuery = useQuery({
    queryKey: ['statement', filters],
    queryFn: () => statementsApi.getStatements(filters),
    enabled: mode === 'monthly' || Boolean(range.from && range.to),
  });
  const preferencesQuery = useQuery({
    queryKey: ['statement-preferences'],
    queryFn: () => statementsApi.getStatementPreferences(),
  });

  const statement = (statementQuery.data as StatementResponse | undefined) ?? {};
  const preferences = (preferencesQuery.data?.preferences ??
    statement.delivery_preferences ??
    {}) as StatementPreferences;
  const savedEmail = String(preferences.statement_email ?? '').trim();

  // The delivery sheet starts from what is saved.
  useEffect(() => {
    if (sheet === 'delivery') {
      setEmail(savedEmail);
      setAutoSend(Boolean(preferences.statement_auto_send));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  useEffect(() => {
    setPage(1);
    setRows([]);
  }, [mode, periodKey, range, direction, category, status, activeCurrency]);

  useEffect(() => {
    const incoming = Array.isArray(statement.entries) ? (statement.entries as StatementEntry[]) : [];
    setRows((current) => {
      if (page <= 1) return incoming;
      const seen = new Set(current.map(entryKey));
      return [...current, ...incoming.filter((item) => !seen.has(entryKey(item)))];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statementQuery.data]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  const savePreferences = useMutation({
    mutationFn: (payload: { statement_email?: string; statement_auto_send?: boolean }) =>
      statementsApi.updateStatementPreferences(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['statement-preferences'] });
      setSheet(null);
      haptics.success();
      setNotice({ tone: 'success', text: 'Delivery settings saved.' });
    },
    onError: (error) => setNotice({ tone: 'error', text: cleanError(error, 'Could not save your delivery settings.') }),
  });

  const emailStatement = useMutation({
    mutationFn: (target: string) =>
      statementsApi.emailStatement({
        email: target || undefined,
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
      haptics.success();
      setNotice({ tone: 'success', text: `Sent to ${response?.email ?? savedEmail}.` });
      void queryClient.invalidateQueries({ queryKey: ['statement-preferences'] });
    },
    onError: (error) =>
      setNotice({ tone: 'error', text: cleanError(error, 'Could not email the statement right now.') }),
  });

  const summary = statement.summary ?? {};
  const periods: StatementPeriod[] = Array.isArray(statement.periods) ? statement.periods : [];
  const pagination = statement.pagination;
  const currency = String(summary.display_currency ?? activeCurrency).toUpperCase() as any;
  const opening = Number(summary.opening_balance ?? summary.starting_balance ?? 0) || 0;
  const closing = Number(summary.closing_balance ?? summary.current_balance ?? 0) || 0;
  const moneyIn = Number(summary.total_credit_amount ?? 0) || 0;
  const moneyOut = Number(summary.total_debit_amount ?? 0) || 0;
  const net = Number(summary.net_change_amount ?? moneyIn - moneyOut) || 0;
  const count = Number(summary.total_transaction_count ?? 0) || 0;
  const hasMore = Boolean(pagination?.has_more || (pagination?.current_page ?? 1) < (pagination?.last_page ?? 1));
  const periodLabel =
    mode === 'custom'
      ? `${shortDate(range.from)} – ${shortDate(range.to)}`
      : String(summary.period_label ?? periods.find((item) => item.key === periodKey)?.label ?? 'This month');
  const periodDates =
    mode === 'monthly' && summary.period_start && summary.period_end
      ? `${shortDate(summary.period_start)} – ${shortDate(summary.period_end)}`
      : '';

  const groups = useMemo(
    () => groupByDay<StatementEntry>(rows, (entry) => txDayLabel(parseTxDate(entry.created_at))),
    [rows],
  );

  const shareRows: SuccessDetail[] = [
    { label: 'Period', value: periodLabel },
    { label: 'Opening balance', value: formatCurrencyAmount(opening, currency) },
    { label: 'Money in', value: formatCurrencyAmount(moneyIn, currency) },
    { label: 'Money out', value: formatCurrencyAmount(moneyOut, currency) },
    { label: 'Closing balance', value: formatCurrencyAmount(closing, currency) },
    { label: 'Transactions', value: String(count) },
  ];

  const loadMore = () => {
    if (hasMore && !statementQuery.isFetching) setPage((current) => current + 1);
  };

  const onScroll = (event: any) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 480) loadMore();
  };

  const onRefresh = async () => {
    setRefreshing(true);
    setPage(1);
    await statementQuery.refetch();
    setRefreshing(false);
  };

  const openEntry = (entry: StatementEntry) => {
    const { screen, params } = detailRouteFor(entry);
    navigation.navigate(screen, params);
  };

  const pickMonth = (key: string) => {
    haptics.select();
    setMode('monthly');
    setPeriodKey(key);
  };

  const openCustom = () => {
    haptics.select();
    setDraft(range.from && range.to ? range : { from: '', to: '' });
    setIosPicker(null);
    setSheet('custom');
  };

  const setDraftDate = (which: 'from' | 'to', value?: Date) => {
    if (!value) return;
    const iso = toIsoDate(value);
    setDraft((current) => {
      if (which === 'from') {
        const end = parseDate(current.to);
        return { from: iso, to: end && value > end ? iso : current.to };
      }
      return { ...current, to: iso };
    });
  };

  const pickDate = (which: 'from' | 'to') => {
    const start = parseDate(draft.from);
    const value = (which === 'from' ? start : parseDate(draft.to)) ?? start ?? new Date();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        maximumDate: new Date(),
        minimumDate: which === 'to' && start ? start : undefined,
        onChange: (_event, date) => setDraftDate(which, date),
      });
      return;
    }
    setIosPicker(which);
  };

  const applyCustom = () => {
    if (!draft.from || !draft.to) return;
    setRange(draft);
    setMode('custom');
    setSheet(null);
  };

  const sendEmail = () => {
    if (!savedEmail) {
      setSheet('delivery');
      return;
    }
    emailStatement.mutate(savedEmail);
  };

  const filterCount = (category !== 'all' ? 1 : 0) + (status !== 'all' ? 1 : 0);

  // The PDF carries the whole period, not just the lines loaded on screen.
  const downloadPdf = async () => {
    if (pdfBusy) return;
    try {
      setPdfBusy(true);
      const all: StatementEntry[] = [];
      for (let next = 1; next <= 20; next += 1) {
        const response = (await statementsApi.getStatements({
          ...filters,
          page: next,
          limit: 100,
        })) as StatementResponse;
        const entries = Array.isArray(response?.entries) ? (response.entries as StatementEntry[]) : [];
        all.push(...entries);
        const more = response?.pagination;
        if (!(more?.has_more || (more?.current_page ?? 1) < (more?.last_page ?? 1)) || !entries.length) break;
      }
      // The server numbers and seals the statement with its own figures; offline, the PDF is an
      // unsealed copy and says so.
      const issued = await statementsApi
        .issueStatement({
          period: filters.period,
          month: filters.month,
          year: filters.year,
          from: filters.from,
          to: filters.to,
          display_currency: filters.display_currency,
        })
        .catch(() => null);
      const sealed = issued?.statement_no && issued?.seal && issued?.verify_url;
      await shareStatementPdf(
        {
          holder: statementHolder(session?.user),
          walletId: String((summary as any).wallet_id ?? (session?.user as any)?.wallet_id ?? '').trim() || undefined,
          periodLabel,
          periodStart: mode === 'custom' ? range.from : String(summary.period_start ?? ''),
          periodEnd: mode === 'custom' ? range.to : String(summary.period_end ?? ''),
          currency: String(currency),
          opening: sealed ? Number(issued.opening_balance) : opening,
          closing: sealed ? Number(issued.closing_balance) : closing,
          moneyIn: sealed ? Number(issued.money_in) : moneyIn,
          moneyOut: sealed ? Number(issued.money_out) : moneyOut,
          entries: all,
          issued: sealed
            ? { statementNo: String(issued.statement_no), seal: String(issued.seal), verifyUrl: String(issued.verify_url) }
            : null,
        },
        `NyZen statement ${periodLabel}`,
      );
      haptics.success();
    } catch (error: any) {
      setNotice({ tone: 'error', text: cleanError(error, 'Could not make the PDF right now.') });
    } finally {
      setPdfBusy(false);
    }
  };

  const loading = statementQuery.isLoading && page === 1 && (mode === 'monthly' || Boolean(range.from));

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Statement"
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        right={<HeaderIconButton icon="settings" label="Delivery settings" onPress={() => setSheet('delivery')} />}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={200}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.monthsWrap}
          contentContainerStyle={styles.months}
        >
          {(periods.length
            ? periods
            : [{ key: periodKey, label: '', short_label: today.toLocaleString('en-GB', { month: 'short' }) }]
          ).map((period) => {
            const active = mode === 'monthly' && period.key === periodKey;
            return (
              <Pressable
                key={period.key}
                style={[styles.chip, active && styles.chipOn]}
                onPress={() => pickMonth(period.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextOn]}>{period.short_label ?? period.label}</Text>
              </Pressable>
            );
          })}
          <Pressable
            style={[styles.chip, mode === 'custom' && styles.chipOn]}
            onPress={openCustom}
            accessibilityRole="button"
          >
            <AppIcon name="calendar" size={14} color={mode === 'custom' ? colors.background : colors.body} />
            <Text style={[styles.chipText, mode === 'custom' && styles.chipTextOn]}>Custom</Text>
          </Pressable>
        </ScrollView>

        <StatementSummary
          periodLabel={periodLabel}
          periodDates={periodDates}
          currency={currency}
          loading={loading}
          opening={opening}
          closing={closing}
          moneyIn={moneyIn}
          moneyOut={moneyOut}
          net={net}
          count={count}
        />

        {notice ? (
          <View style={[styles.notice, notice.tone === 'error' && styles.noticeError]}>
            <AppIcon
              name={notice.tone === 'error' ? 'alertCircle' : 'checkCircle'}
              size={16}
              color={notice.tone === 'error' ? colors.danger : colors.success}
              weight="fill"
            />
            <Text style={styles.noticeText}>{notice.text}</Text>
          </View>
        ) : null}

        <StatementActions
          disabled={loading}
          pdfBusy={pdfBusy}
          onPdf={() => void downloadPdf()}
          shareRows={shareRows}
          emailBusy={emailStatement.isPending}
          onEmail={sendEmail}
          savedEmail={savedEmail}
          autoSend={Boolean(preferences.statement_auto_send)}
        />

        <DirectionBar
          direction={direction}
          onDirection={setDirection}
          filterCount={filterCount}
          onFilters={() => setSheet('filters')}
        />

        {statementQuery.isError ? (
          <Pressable
            style={styles.errorBanner}
            onPress={() => void statementQuery.refetch()}
            accessibilityRole="button"
          >
            <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{cleanError(statementQuery.error, 'Could not load this statement.')}</Text>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        ) : null}

        {loading ? (
          <View style={styles.listCard}>
            {[0, 1, 2].map((item) => (
              <View key={item} style={styles.skeletonRow}>
                <View style={styles.skeletonIcon} />
                <View style={styles.skeletonText}>
                  <View style={[styles.skeletonBar, { width: '55%' }]} />
                  <View style={[styles.skeletonBar, styles.skeletonThin, { width: '35%' }]} />
                </View>
              </View>
            ))}
          </View>
        ) : !rows.length && !statementQuery.isError ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon name="statement" size={26} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>
              {mode === 'custom' && !range.from ? 'Pick your dates' : 'Nothing in this period'}
            </Text>
            <Text style={styles.emptyBody}>
              {mode === 'custom' && !range.from
                ? 'Choose a start and end date to see that statement.'
                : direction === 'all'
                  ? 'Money you add, send or spend in this period will show up here.'
                  : 'Try All to see every transaction in this period.'}
            </Text>
          </View>
        ) : (
          groups.map((group) => (
            <View key={group.title}>
              <Text style={styles.groupTitle}>{group.title}</Text>
              <View style={styles.listCard}>
                {group.items.map((entry, index) => (
                  <View key={entryKey(entry)}>
                    {index > 0 ? <View style={styles.divider} /> : null}
                    <TransactionRow tx={toRow(entry)} timeStyle="clock" onPress={() => openEntry(entry)} />
                  </View>
                ))}
              </View>
            </View>
          ))
        )}

        {hasMore ? (
          <Pressable style={styles.loadMore} onPress={loadMore} disabled={statementQuery.isFetching}>
            {statementQuery.isFetching ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Text style={styles.loadMoreText}>Show more</Text>
            )}
          </Pressable>
        ) : null}
      </ScrollView>

      <BottomSheet visible={sheet !== null} onClose={() => setSheet(null)}>
        {sheet === 'filters' ? (
          <FilterSheetBody
            category={category}
            status={status}
            onCategory={setCategory}
            onStatus={setStatus}
            onDone={() => setSheet(null)}
          />
        ) : sheet === 'custom' ? (
          <CustomPeriodSheetBody
            draft={draft}
            iosPicker={iosPicker}
            onPick={pickDate}
            onDate={setDraftDate}
            onApply={applyCustom}
          />
        ) : (
          <DeliverySheetBody
            email={email}
            onEmail={setEmail}
            autoSend={autoSend}
            onAutoSend={setAutoSend}
            lastSent={preferences.statement_last_sent_period ?? undefined}
            saving={savePreferences.isPending}
            onSave={() => savePreferences.mutate({ statement_email: email.trim(), statement_auto_send: autoSend })}
          />
        )}
      </BottomSheet>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    monthsWrap: {
      marginHorizontal: -spacing.m,
      flexGrow: 0,
    },
    months: {
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.xs,
    },
    chip: {
      height: 36,
      paddingHorizontal: spacing.m - 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chipOn: {
      backgroundColor: colors.text,
      borderColor: colors.text,
    },
    chipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    chipTextOn: {
      color: colors.background,
    },
    notice: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8',
    },
    noticeError: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    noticeText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    errorBanner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    retryText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    groupTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    listCard: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    divider: {
      height: 1,
      marginLeft: 44 + spacing.s + 4,
      backgroundColor: colors.borderLight,
    },
    skeletonRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    skeletonIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonText: {
      flex: 1,
    },
    skeletonBar: {
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonThin: {
      marginTop: 8,
      height: 10,
    },
    empty: {
      marginTop: spacing.l,
      alignItems: 'center',
      paddingVertical: spacing.l,
      paddingHorizontal: spacing.l,
    },
    emptyIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    loadMore: {
      marginTop: spacing.m,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadMoreText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
