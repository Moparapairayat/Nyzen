import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  HeaderIconButton,
  PageHeader,
  ReceiptActions,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import type { SuccessDetail } from '../../../components/ui/SuccessDetailsCard';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { haptics } from '../../../services/haptics';
import { shareStatementPdf } from '../../../services/statementPdf';
import { useAuth } from '../../../auth/AuthProvider';
import { userService } from '../../../services/ui/user';
import type {
  StatementEntry,
  StatementPeriod,
  StatementPreferences,
  StatementResponse,
} from '../../../services/ui/types';
import { useTheme } from '../../../hooks/useTheme';
import { TransactionRow, type TransactionRowData, parseTxDate, txDayLabel } from '../transactions/TransactionRow';

type Direction = 'all' | 'credit' | 'debit';
type Sheet = 'custom' | 'delivery' | 'filters' | null;
type Category = 'all' | 'wallet' | 'payments' | 'banking' | 'growth';
type Status = 'all' | 'pending' | 'completed' | 'failed';

const CATEGORIES: Array<{ key: Category; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'wallet', label: 'Wallet' },
  { key: 'payments', label: 'Payments' },
  { key: 'banking', label: 'Banking' },
  { key: 'growth', label: 'Savings & growth' },
];

const STATUSES: Array<{ key: Status; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'completed', label: 'Completed' },
  { key: 'pending', label: 'Pending' },
  { key: 'failed', label: 'Failed' },
];

const DIRECTIONS: Array<{ key: Direction; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'credit', label: 'Money in' },
  { key: 'debit', label: 'Money out' },
];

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

const toIsoDate = (value: Date) =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

const parseDate = (value?: string) => {
  const parsed = new Date(String(value ?? '').trim());
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const shortDate = (value?: string) => {
  const parsed = parseDate(value);
  return parsed ? parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

/** Keeps server paths and stack traces out of what the customer reads. */
const cleanError = (error: unknown, fallback: string) => {
  const message = extractApiErrorMessage(error, fallback).trim();
  return /\.php|App\\|Illuminate\\|vendor\\|^[A-Z]:\\|stack trace|argument #|must be of type/i.test(message)
    ? fallback
    : message;
};

const entryKey = (entry: StatementEntry) => `${entry.id ?? ''}:${entry.reference ?? ''}:${entry.created_at ?? ''}`;

/** A statement line drawn the same way as a transaction in the history. */
const toRow = (entry: StatementEntry): TransactionRowData => {
  const counterparty = entry.counterparty && typeof entry.counterparty === 'object' ? entry.counterparty : null;
  return {
    id: entryKey(entry),
    title: String(entry.title ?? 'Transaction'),
    subtitle: String(entry.subtitle ?? entry.reference ?? 'Wallet activity'),
    note: String(entry.note ?? '').trim() || undefined,
    createdAt: entry.created_at,
    amount: Math.abs(Number(entry.amount ?? entry.net_amount ?? 0)) || 0,
    currency: String(entry.currency ?? 'USD').toUpperCase(),
    direction: String(entry.direction).toLowerCase() === 'debit' ? 'debit' : 'credit',
    status: entry.status_text ?? entry.status,
    icon: String(entry.icon ?? '') || 'wallet-outline',
    logoUrl: String(entry.meta?.logo_url ?? '').trim() || undefined,
    counterparty: counterparty
      ? {
          type: String(counterparty.type ?? '').toUpperCase() || undefined,
          name: String(counterparty.name ?? counterparty.username ?? '').trim() || undefined,
          avatarUrl: String(counterparty.avatar_url ?? '').trim() || undefined,
        }
      : undefined,
  };
};

const routeParamsFor = (entry: StatementEntry) => {
  const target = String(entry.detail_screen ?? 'TransactionDetailsScreen').trim();
  const reference = String(entry.detail_reference ?? entry.reference ?? '').trim();
  if (target !== 'TransactionDetailsScreen') return { reference: reference || undefined, id: reference || undefined };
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
      trx_type: String(entry.direction).toLowerCase() === 'debit' ? '-' : '+',
    },
  };
};

/** A month (or any range) of the wallet: where it started, where it ended, and every line between. */
export function StatementScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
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
    queryFn: () => userService.getStatements(filters),
    enabled: mode === 'monthly' || Boolean(range.from && range.to),
  });
  const preferencesQuery = useQuery({
    queryKey: ['statement-preferences'],
    queryFn: () => userService.getStatementPreferences(),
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
      userService.updateStatementPreferences(payload),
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
      userService.emailStatement({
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
  const inShare = moneyIn + moneyOut > 0 ? moneyIn / (moneyIn + moneyOut) : 0.5;
  const hasMore = Boolean(pagination?.has_more || (pagination?.current_page ?? 1) < (pagination?.last_page ?? 1));
  const periodLabel =
    mode === 'custom'
      ? `${shortDate(range.from)} – ${shortDate(range.to)}`
      : String(summary.period_label ?? periods.find((item) => item.key === periodKey)?.label ?? 'This month');
  const periodDates =
    mode === 'monthly' && summary.period_start && summary.period_end
      ? `${shortDate(summary.period_start)} – ${shortDate(summary.period_end)}`
      : '';

  const groups = useMemo(() => {
    const out: Array<{ title: string; items: StatementEntry[] }> = [];
    rows.forEach((entry) => {
      const title = txDayLabel(parseTxDate(entry.created_at));
      const last = out[out.length - 1];
      if (last && last.title === title) last.items.push(entry);
      else out.push({ title, items: [entry] });
    });
    return out;
  }, [rows]);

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
    const name = String(entry.detail_screen ?? 'TransactionDetailsScreen').trim();
    navigation.navigate(knownDetailScreens.has(name) ? name : 'TransactionDetailsScreen', routeParamsFor(entry));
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
        const response = (await userService.getStatements({ ...filters, page: next, limit: 100 })) as StatementResponse;
        const entries = Array.isArray(response?.entries) ? (response.entries as StatementEntry[]) : [];
        all.push(...entries);
        const more = response?.pagination;
        if (!(more?.has_more || (more?.current_page ?? 1) < (more?.last_page ?? 1)) || !entries.length) break;
      }
      const user = session?.user as any;
      await shareStatementPdf(
        {
          holder: {
            name:
              String(user?.name ?? '').trim() ||
              [user?.firstname, user?.lastname].filter(Boolean).join(' ').trim() ||
              'NyZen customer',
            zenTag: user?.username ? `@${String(user.username).replace(/^@+/, '')}` : undefined,
            mobile: String(user?.mobile ?? user?.phone ?? '').trim() || undefined,
            email: String(user?.email ?? '').trim() || undefined,
            address:
              [user?.address, user?.city, user?.state, user?.zip, user?.country_name ?? user?.country]
                .map((part: unknown) => (typeof part === 'string' ? part.trim() : ''))
                .filter(Boolean)
                .join(', ') || undefined,
          },
          walletId: String((summary as any).wallet_id ?? user?.wallet_id ?? '').trim() || undefined,
          periodLabel,
          periodStart: mode === 'custom' ? range.from : String(summary.period_start ?? ''),
          periodEnd: mode === 'custom' ? range.to : String(summary.period_end ?? ''),
          currency: String(currency),
          opening,
          closing,
          moneyIn,
          moneyOut,
          entries: all,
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

        <View style={styles.summary}>
          <View style={styles.summaryHead}>
            <View style={styles.summaryTitleWrap}>
              <Text style={styles.summaryTitle} numberOfLines={1}>
                {periodLabel}
              </Text>
              {periodDates ? <Text style={styles.summaryDates}>{periodDates}</Text> : null}
            </View>
            <View style={styles.currencyTag}>
              <Text style={styles.currencyTagText}>{String(currency)}</Text>
            </View>
          </View>

          {loading ? (
            <View style={styles.summaryLoading}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : (
            <>
              <View style={styles.balances}>
                <View style={styles.balanceSide}>
                  <Text style={styles.balanceLabel}>Opening</Text>
                  <Text style={styles.balanceValue} numberOfLines={1} adjustsFontSizeToFit>
                    {formatCurrencyAmount(opening, currency)}
                  </Text>
                </View>
                <View style={styles.balanceArrow}>
                  <AppIcon name="arrowRight" size={16} color={colors.primary} weight="bold" />
                </View>
                <View style={[styles.balanceSide, styles.balanceEnd]}>
                  <Text style={styles.balanceLabel}>Closing</Text>
                  <Text style={[styles.balanceValue, styles.balanceClosing]} numberOfLines={1} adjustsFontSizeToFit>
                    {formatCurrencyAmount(closing, currency)}
                  </Text>
                </View>
              </View>

              <View style={styles.ratio}>
                <View style={[styles.ratioIn, { flex: Math.max(inShare, 0.02) }]} />
                <View style={[styles.ratioOut, { flex: Math.max(1 - inShare, 0.02) }]} />
              </View>

              <View style={styles.figures}>
                <View style={styles.figure}>
                  <View style={styles.figureHead}>
                    <View style={[styles.legend, { backgroundColor: colors.success }]} />
                    <Text style={styles.figureLabel}>Money in</Text>
                  </View>
                  <Text style={styles.figureValue} numberOfLines={1} adjustsFontSizeToFit>
                    {formatCurrencyAmount(moneyIn, currency)}
                  </Text>
                </View>
                <View style={styles.figure}>
                  <View style={styles.figureHead}>
                    <View style={[styles.legend, { backgroundColor: colors.text }]} />
                    <Text style={styles.figureLabel}>Money out</Text>
                  </View>
                  <Text style={styles.figureValue} numberOfLines={1} adjustsFontSizeToFit>
                    {formatCurrencyAmount(moneyOut, currency)}
                  </Text>
                </View>
                <View style={[styles.figure, styles.figureEnd]}>
                  <Text style={styles.figureLabel}>Net</Text>
                  <Text
                    style={[styles.figureValue, { color: net >= 0 ? colors.success : colors.danger }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {net > 0 ? '+' : net < 0 ? '−' : ''}
                    {formatCurrencyAmount(Math.abs(net), currency)}
                  </Text>
                </View>
              </View>
              <Text style={styles.countText}>
                {count} {count === 1 ? 'transaction' : 'transactions'}
              </Text>
            </>
          )}
        </View>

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

        <Pressable
          style={({ pressed }) => [styles.pdfButton, pressed && styles.pressed, (pdfBusy || loading) && styles.dim]}
          onPress={() => void downloadPdf()}
          disabled={pdfBusy || loading}
          accessibilityRole="button"
        >
          {pdfBusy ? (
            <ActivityIndicator size="small" color={colors.white} />
          ) : (
            <AppIcon name="download" size={18} color={colors.white} />
          )}
          <Text style={styles.pdfText}>{pdfBusy ? 'Preparing PDF…' : 'Download PDF'}</Text>
        </Pressable>

        <View style={styles.actions}>
          <ReceiptActions
            details={shareRows}
            receiptTitle="NyZen statement"
            filePrefix="nyzen-statement"
            renderTrigger={({ share, busy }) => (
              <Pressable
                style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}
                onPress={share}
                disabled={busy}
                accessibilityRole="button"
              >
                {busy ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <AppIcon name="share" size={18} color={colors.primary} />
                )}
                <Text style={styles.shareText}>Share</Text>
              </Pressable>
            )}
          />
          <Pressable
            style={({ pressed }) => [styles.emailButton, pressed && styles.pressed]}
            onPress={sendEmail}
            disabled={emailStatement.isPending || loading}
            accessibilityRole="button"
          >
            {emailStatement.isPending ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <AppIcon name="mail" size={18} color={colors.primary} />
            )}
            <Text style={styles.emailText} numberOfLines={1}>
              {savedEmail ? 'Email it to me' : 'Set up email'}
            </Text>
          </Pressable>
        </View>
        {savedEmail ? (
          <Text style={styles.emailHint} numberOfLines={1}>
            Goes to {savedEmail}
            {preferences.statement_auto_send ? '  ·  Sent monthly' : ''}
          </Text>
        ) : null}

        <View style={styles.segmentRow}>
          <View style={styles.segment}>
            {DIRECTIONS.map((item) => {
              const active = direction === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={[styles.segmentItem, active && styles.segmentItemOn]}
                  onPress={() => {
                    haptics.select();
                    setDirection(item.key);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.filterButton,
              filterCount > 0 && styles.filterButtonOn,
              pressed && styles.pressed,
            ]}
            onPress={() => setSheet('filters')}
            accessibilityRole="button"
            accessibilityLabel="Filters"
          >
            <AppIcon name="filter" size={18} color={filterCount > 0 ? colors.white : colors.text} />
            {filterCount > 0 ? (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{filterCount}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>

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

      <Modal
        visible={sheet !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSheet(null)}
      >
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setSheet(null)} accessibilityLabel="Close" />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
            <View style={styles.sheetHandle} />
            {sheet === 'filters' ? (
              <>
                <View style={styles.sheetHeadRow}>
                  <Text style={styles.sheetTitle}>Filters</Text>
                  {filterCount > 0 ? (
                    <Pressable
                      onPress={() => {
                        setCategory('all');
                        setStatus('all');
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                    >
                      <Text style={styles.resetText}>Reset</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Text style={styles.filterLabel}>Type</Text>
                <View style={styles.optionWrap}>
                  {CATEGORIES.map((item) => {
                    const on = category === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        style={[styles.option, on && styles.optionOn]}
                        onPress={() => {
                          haptics.select();
                          setCategory(item.key);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={[styles.optionText, on && styles.optionTextOn]}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.filterLabel}>Status</Text>
                <View style={styles.optionWrap}>
                  {STATUSES.map((item) => {
                    const on = status === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        style={[styles.option, on && styles.optionOn]}
                        onPress={() => {
                          haptics.select();
                          setStatus(item.key);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={[styles.optionText, on && styles.optionTextOn]}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.filterNote}>The PDF and email follow these filters too.</Text>
                <View style={styles.sheetAction}>
                  <ActionButton label="Show results" onPress={() => setSheet(null)} />
                </View>
              </>
            ) : sheet === 'custom' ? (
              <>
                <Text style={styles.sheetTitle}>Custom period</Text>
                <Text style={styles.sheetBody}>Any range up to today.</Text>
                <View style={styles.dateRow}>
                  {(['from', 'to'] as const).map((which) => (
                    <Pressable
                      key={which}
                      style={[styles.dateField, iosPicker === which && styles.dateFieldOn]}
                      onPress={() => pickDate(which)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.dateLabel}>{which === 'from' ? 'From' : 'To'}</Text>
                      <Text style={[styles.dateValue, !draft[which] && styles.dateEmpty]}>
                        {shortDate(draft[which]) || 'Choose'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {iosPicker ? (
                  <DateTimePicker
                    value={parseDate(draft[iosPicker]) ?? parseDate(draft.from) ?? new Date()}
                    mode="date"
                    display="spinner"
                    maximumDate={new Date()}
                    minimumDate={iosPicker === 'to' ? (parseDate(draft.from) ?? undefined) : undefined}
                    onChange={(_event: DateTimePickerEvent, date?: Date) => setDraftDate(iosPicker, date)}
                  />
                ) : null}
                <View style={styles.sheetAction}>
                  <ActionButton label="Show statement" disabled={!draft.from || !draft.to} onPress={applyCustom} />
                </View>
              </>
            ) : (
              <>
                <Text style={styles.sheetTitle}>Statement by email</Text>
                <Text style={styles.sheetBody}>Where statements go when you ask for one, or every month.</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.muted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.emailInput}
                />
                <View style={styles.autoRow}>
                  <View style={styles.autoText}>
                    <Text style={styles.autoTitle}>Send every month</Text>
                    <Text style={styles.autoSub}>
                      {preferences.statement_last_sent_period
                        ? `Last sent: ${preferences.statement_last_sent_period}`
                        : 'Last month’s statement, on the 1st'}
                    </Text>
                  </View>
                  <Switch
                    value={autoSend}
                    onValueChange={setAutoSend}
                    trackColor={{ false: colors.border, true: colors.primaryLight }}
                    thumbColor={autoSend ? colors.primary : '#FFFFFF'}
                  />
                </View>
                <View style={styles.sheetAction}>
                  <ActionButton
                    label="Save"
                    loading={savePreferences.isPending}
                    disabled={!/^\S+@\S+\.\S+$/.test(email.trim())}
                    onPress={() =>
                      savePreferences.mutate({ statement_email: email.trim(), statement_auto_send: autoSend })
                    }
                  />
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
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
    summary: {
      marginTop: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    summaryHead: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    summaryTitleWrap: {
      flex: 1,
    },
    summaryTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    summaryDates: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    currencyTag: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    currencyTagText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    summaryLoading: {
      height: 150,
      alignItems: 'center',
      justifyContent: 'center',
    },
    balances: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    balanceSide: {
      flex: 1,
    },
    balanceEnd: {
      alignItems: 'flex-end',
    },
    balanceLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceValue: {
      marginTop: 2,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    balanceClosing: {
      fontSize: 24,
      color: colors.text,
    },
    balanceArrow: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    ratio: {
      marginTop: spacing.m,
      height: 6,
      flexDirection: 'row',
      gap: 3,
    },
    ratioIn: {
      borderRadius: 3,
      backgroundColor: colors.success,
    },
    ratioOut: {
      borderRadius: 3,
      backgroundColor: colors.text,
      opacity: isDark ? 0.7 : 0.85,
    },
    figures: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      gap: spacing.s,
    },
    figure: {
      flex: 1,
    },
    figureEnd: {
      alignItems: 'flex-end',
    },
    figureHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    legend: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    figureLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    figureValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    countText: {
      marginTop: spacing.s + 4,
      paddingTop: spacing.s + 2,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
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
    actions: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    pdfButton: {
      marginTop: spacing.m,
      height: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    pdfText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    dim: {
      opacity: 0.6,
    },
    segmentRow: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    filterButton: {
      width: 46,
      height: 46,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    filterButtonOn: {
      backgroundColor: colors.text,
    },
    filterBadge: {
      position: 'absolute',
      top: -4,
      right: -4,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.background,
    },
    filterBadgeText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    sheetHeadRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    resetText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    filterLabel: {
      marginTop: spacing.m,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    optionWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    option: {
      height: 36,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    optionOn: {
      backgroundColor: colors.text,
    },
    optionText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    optionTextOn: {
      color: colors.background,
    },
    filterNote: {
      marginTop: spacing.m,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    shareButton: {
      height: 50,
      paddingHorizontal: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    shareText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    emailButton: {
      flex: 1,
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    emailText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    emailHint: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    segment: {
      flex: 1,
      flexDirection: 'row',
      padding: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    segmentItem: {
      flex: 1,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.m,
    },
    segmentItemOn: {
      backgroundColor: colors.surface,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0 : 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: isDark ? 0 : 2,
    },
    segmentText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    segmentTextOn: {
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
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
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
    sheetTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBody: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetAction: {
      marginTop: spacing.l,
    },
    dateRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    dateField: {
      flex: 1,
      padding: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    dateFieldOn: {
      borderColor: colors.primary,
    },
    dateLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    dateValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    dateEmpty: {
      color: colors.primary,
    },
    emailInput: {
      marginTop: spacing.m,
      height: 52,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    autoRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
    },
    autoText: {
      flex: 1,
    },
    autoTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    autoSub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
