import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../components/ui/AppIcon';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  ListItem,
  StatCard,
  TopBar,
  fonts,
  spacing,
} from '../../components/ui';
import { getApiMessage } from '../../services/ui/helpers';
import { formatCurrencyAmount, formatSignedAmount, getActiveCurrency } from '../../services/currencyStore';
import { useTheme } from '../../hooks/useTheme';

export type ScreenVariant = 'form' | 'list' | 'details' | 'dashboard' | 'content' | 'qr';

type SummaryConfig = {
  title: string;
  value: string;
  caption?: string;
  badge?: string;
  stats?: Array<{ label: string; value: string }>;
};

type ListItemConfig = {
  title: string;
  subtitle?: string;
  right?: string;
  icon?: string;
  tone?: 'positive' | 'negative' | 'neutral';
  route?: string;
  routeParams?: Record<string, any>;
};

type ContentSection = {
  title?: string;
  body: string;
};

type FieldConfig = {
  key?: string;
  label: string;
  placeholder?: string;
  secure?: boolean;
  type?: 'default' | 'email-address' | 'numeric' | 'phone-pad';
  defaultValue?: string;
};

type ApiConfig = {
  queryKey?: (string | number)[] | ((routeParams?: Record<string, any>) => (string | number)[]);
  queryFn?: (routeParams?: Record<string, any>) => Promise<any>;
  mapSummary?: (data: any, routeParams?: Record<string, any>) => SummaryConfig | undefined;
  mapItems?: (data: any, routeParams?: Record<string, any>) => Array<ListItemConfig>;
  mapDetails?: (data: any, routeParams?: Record<string, any>) => Array<{ label: string; value: string }>;
  mapContent?: (data: any, routeParams?: Record<string, any>) => Array<ContentSection>;
  mapFilters?: (data: any, routeParams?: Record<string, any>) => string[];
  mapChips?: (data: any, routeParams?: Record<string, any>) => string[];
  submit?: (payload: Record<string, string>) => Promise<any>;
  successRoute?: string;
};

export type ScreenConfig = {
  title: string;
  subtitle?: string;
  variant: ScreenVariant;
  fields?: FieldConfig[];
  primaryActionLabel?: string;
  secondaryActionLabel?: string;
  primaryActionRoute?: string;
  secondaryActionRoute?: string;
  helperText?: string;
  chips?: string[];
  summary?: SummaryConfig;
  items?: Array<ListItemConfig>;
  details?: Array<{ label: string; value: string }>;
  showSearch?: boolean;
  filters?: string[];
  emptyState?: { title: string; subtitle?: string };
  content?: Array<ContentSection>;
  api?: ApiConfig;
};

const defaultFilters = ['Today', 'This Week', 'This Month'];

function formatCurrencyText(value: string, activeCurrency: string): string {
  if (!value) return value;
  const trimmed = value.trim();
  const signMatch = trimmed.match(/^([+-])\s*\$\s*([0-9,]+(?:\.[0-9]+)?)/);
  if (signMatch) {
    const amount = Number(signMatch[2].replace(/,/g, '')) || 0;
    const signed = signMatch[1] === '-' ? -amount : amount;
    return formatSignedAmount(signed, activeCurrency as any);
  }
  const pureMatch = trimmed.match(/^\$\s*([0-9,]+(?:\.[0-9]+)?)/);
  if (pureMatch) {
    const amount = Number(pureMatch[1].replace(/,/g, '')) || 0;
    return formatCurrencyAmount(amount, activeCurrency as any);
  }
  return value.replace(/\$\s*([0-9,]+(?:\.[0-9]+)?)/g, (_, num) => {
    const amount = Number(String(num).replace(/,/g, '')) || 0;
    return formatCurrencyAmount(amount, activeCurrency as any);
  });
}

function getDefaultSummary(variant: ScreenVariant): SummaryConfig | undefined {
  if (variant === 'form') {
    return {
      title: 'Available Balance',
      value: '$12,450.00',
      caption: 'Last updated today',
      stats: [
        { label: 'Daily limit', value: '$2,000' },
        { label: 'Fee', value: '$0.50' },
      ],
    };
  }

  if (variant === 'list') {
    return {
      title: 'Total Records',
      value: '12',
      caption: 'Last 30 days',
      stats: [
        { label: 'Credits', value: '7' },
        { label: 'Debits', value: '5' },
      ],
    };
  }

  return undefined;
}

function getFieldKey(field: FieldConfig) {
  return field.key ?? field.label;
}

export function createScreen(config: ScreenConfig) {
  return function GeneratedScreen() {
    const navigation = useNavigation<any>();
    const route = useRoute<any>();
    const routeParams = (route.params ?? {}) as Record<string, any>;
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const activeCurrency = getActiveCurrency();
    const [submitError, setSubmitError] = useState('');

    const queryKey =
      typeof config.api?.queryKey === 'function'
        ? config.api.queryKey(routeParams)
        : config.api?.queryKey ?? ['screen', config.title];
    const query = useQuery({
      queryKey,
      queryFn: config.api?.queryFn ? () => config.api!.queryFn!(routeParams) : async () => undefined,
      enabled: Boolean(config.api?.queryFn),
    });

    const apiData = query.data;
    const apiSummary = config.api?.mapSummary?.(apiData, routeParams);
    const summary = apiSummary ?? config.summary ?? getDefaultSummary(config.variant);
    const apiFilters = config.api?.mapFilters?.(apiData, routeParams);
    const filterOptions = apiFilters ?? config.filters ?? (config.showSearch === false ? [] : defaultFilters);
    const apiChips = config.api?.mapChips?.(apiData, routeParams);
    const [activeFilter, setActiveFilter] = useState(filterOptions[0] ?? '');
    const [selectedChip, setSelectedChip] = useState((apiChips ?? config.chips)?.[0] ?? '');

    const initialFieldState = useMemo(() => {
      const entries = (config.fields ?? []).map((field) => [getFieldKey(field), field.defaultValue ?? '']);
      return Object.fromEntries(entries) as Record<string, string>;
    }, [config.fields]);

    const [fieldValues, setFieldValues] = useState<Record<string, string>>(initialFieldState);

    const submitMutation = useMutation({
      mutationFn: async (payload: Record<string, string>) => {
        if (!config.api?.submit) return null;
        return config.api.submit(payload);
      },
      onSuccess: () => {
        setSubmitError('');
        if (config.api?.successRoute) {
          navigation.navigate(config.api.successRoute);
        }
      },
      onError: (err: any) => {
        setSubmitError(
          err?.response?.message?.[0] ??
            err?.message ??
            getApiMessage(err?.response?.message) ??
            'Something went wrong. Please try again.'
        );
      },
    });

    const formatText = (value?: string) => (value ? formatCurrencyText(value, activeCurrency) : '');

    const renderSummary = () => {
      if (!summary) return null;

      return (
        <Card style={styles.summaryCard}>
          <View style={styles.summaryHeader}>
            <View>
              <Text style={styles.summaryTitle}>{summary.title}</Text>
              <Text style={styles.summaryValue}>{formatText(summary.value)}</Text>
              {summary.caption ? <Text style={styles.summaryCaption}>{summary.caption}</Text> : null}
            </View>
            {summary.badge ? <Chip label={summary.badge} selected /> : null}
          </View>
          {summary.stats && summary.stats.length > 0 ? (
            <View style={styles.statsRow}>
              {summary.stats.map((stat) => (
                <StatCard key={stat.label} label={stat.label} value={formatText(stat.value)} />
              ))}
            </View>
          ) : null}
        </Card>
      );
    };

    const renderListItem = (item: ListItemConfig) => {
      const toneColor =
        item.tone === 'positive' ? colors.success :
        item.tone === 'negative' ? colors.danger :
        colors.primary;

      const left = item.icon ? (
        <View style={styles.iconBubble}>
          <AppIcon ionicon={item.icon as any} size={16} color={colors.primary} />
        </View>
      ) : undefined;

      const right = item.right ? (
        <Text style={[styles.itemRightText, { color: toneColor }]}>{formatText(item.right)}</Text>
      ) : undefined;

      return (
        <ListItem
          key={`${item.title}-${item.subtitle ?? ''}-${item.right ?? ''}`}
          title={item.title}
          subtitle={item.subtitle ? formatText(item.subtitle) : undefined}
          left={left}
          right={right}
          onPress={
            item.route
              ? () => navigation.navigate(item.route as string, item.routeParams)
              : undefined
          }
        />
      );
    };

    const renderActionRow = () => {
      if (!config.primaryActionLabel && !config.secondaryActionLabel) return null;

      return (
        <View style={styles.actionRow}>
          {config.secondaryActionLabel ? (
            <Button
              label={config.secondaryActionLabel}
              variant="secondary"
              size="sm"
              fullWidth={false}
              style={styles.actionButton}
              onPress={config.secondaryActionRoute ? () => navigation.navigate(config.secondaryActionRoute) : undefined}
            />
          ) : null}
          {config.primaryActionLabel ? (
            <Button
              label={submitMutation.isPending && config.api?.submit ? 'Submitting...' : config.primaryActionLabel}
              size="sm"
              fullWidth={false}
              style={styles.actionButton}
              onPress={() => {
                if (config.api?.submit) {
                  setSubmitError('');
                  submitMutation.mutate(fieldValues);
                  return;
                }
                if (config.primaryActionRoute) {
                  navigation.navigate(config.primaryActionRoute);
                }
              }}
            />
          ) : null}
        </View>
      );
    };

    const items = config.api?.mapItems ? config.api.mapItems(apiData, routeParams) : config.items;
    const details = config.api?.mapDetails ? config.api.mapDetails(apiData, routeParams) : config.details;
    const content = config.api?.mapContent ? config.api.mapContent(apiData, routeParams) : config.content;

    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.container}>
          <TopBar title={config.title} subtitle={config.subtitle} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {summary ? renderSummary() : null}

            {config.variant === 'form' && (
              <>
                <Card title="Details">
                  {config.fields?.map((field) => {
                    const fieldKey = getFieldKey(field);
                    return (
                      <Input
                        key={fieldKey}
                        label={field.label}
                        placeholder={field.placeholder}
                        secureTextEntry={field.secure}
                        keyboardType={field.type}
                        value={fieldValues[fieldKey]}
                        onChangeText={(value) =>
                          setFieldValues((prev) => ({
                            ...prev,
                            [fieldKey]: value,
                          }))
                        }
                      />
                    );
                  })}
                  {(apiChips ?? config.chips) && (apiChips ?? config.chips)!.length > 0 ? (
                    <View style={styles.chipRow}>
                      {(apiChips ?? config.chips)!.map((chip) => (
                        <Chip
                          key={chip}
                          label={chip}
                          selected={selectedChip === chip}
                          onPress={() => setSelectedChip(chip)}
                        />
                      ))}
                    </View>
                  ) : null}
                </Card>
                {renderActionRow()}
                {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
                {config.helperText ? <Text style={styles.helperText}>{config.helperText}</Text> : null}
              </>
            )}

            {config.variant === 'list' && (
              <>
                {(config.showSearch !== false || filterOptions.length > 0) && (
                  <Card>
                    {config.showSearch !== false ? (
                      <Input label="Search" placeholder="Search" />
                    ) : null}
                    {filterOptions.length > 0 ? (
                      <View style={styles.chipRow}>
                        {filterOptions.map((filter) => (
                          <Chip
                            key={filter}
                            label={filter}
                            selected={activeFilter === filter}
                            onPress={() => setActiveFilter(filter)}
                          />
                        ))}
                      </View>
                    ) : null}
                  </Card>
                )}

                <Card title={config.subtitle ? 'Recent Activity' : undefined}>
                  {query.isLoading && !items?.length ? (
                    <EmptyState title="Loading" subtitle="Fetching latest records." />
                  ) : items && items.length > 0 ? (
                    items.map(renderListItem)
                  ) : (
                    <EmptyState
                      title={config.emptyState?.title ?? 'No records yet'}
                      subtitle={config.emptyState?.subtitle ?? 'Your history will appear here.'}
                    />
                  )}
                </Card>

                {config.primaryActionLabel ? (
                  <Button
                    label={config.primaryActionLabel}
                    onPress={config.primaryActionRoute ? () => navigation.navigate(config.primaryActionRoute) : undefined}
                  />
                ) : null}
              </>
            )}

            {config.variant === 'details' && (
              <>
                <Card title="Details">
                  {details?.map((row) => (
                    <View style={styles.detailRow} key={row.label}>
                      <Text style={styles.detailLabel}>{row.label}</Text>
                      <Text style={styles.detailValue}>{formatText(row.value)}</Text>
                    </View>
                  ))}
                </Card>

                {items && items.length > 0 ? (
                  <Card title="Updates">
                    {items.map(renderListItem)}
                  </Card>
                ) : null}

                {renderActionRow()}
                {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
                {config.helperText ? <Text style={styles.helperText}>{config.helperText}</Text> : null}
              </>
            )}

            {config.variant === 'content' && (
              <Card>
                {content && content.length > 0 ? (
                  content.map((section, index) => (
                    <View key={section.title ?? String(index)} style={styles.contentSection}>
                      {section.title ? <Text style={styles.contentTitle}>{section.title}</Text> : null}
                      <Text style={styles.contentText}>{section.body}</Text>
                    </View>
                  ))
                ) : (
                  <>
                    <Text style={styles.contentTitle}>{config.title}</Text>
                    <Text style={styles.contentText}>
                      This page shows the latest content and policies for the app experience.
                    </Text>
                  </>
                )}
              </Card>
            )}

            {config.variant === 'qr' && (
              <Card>
                <View style={styles.qrBox}>
                  <AppIcon ionicon="qr-code-outline" size={80} color={colors.primary} />
                </View>
                <Text style={styles.contentText}>Scan or share your QR code to receive money instantly.</Text>
                <View style={styles.actionRow}>
                  <Button
                    label={config.secondaryActionLabel ?? 'Download'}
                    variant="secondary"
                    size="sm"
                    fullWidth={false}
                    style={styles.actionButton}
                    onPress={config.secondaryActionRoute ? () => navigation.navigate(config.secondaryActionRoute) : undefined}
                  />
                  <Button
                    label={config.primaryActionLabel ?? 'Share QR'}
                    size="sm"
                    fullWidth={false}
                    style={styles.actionButton}
                    onPress={config.primaryActionRoute ? () => navigation.navigate(config.primaryActionRoute) : undefined}
                  />
                </View>
              </Card>
            )}

            {config.variant === 'dashboard' && (
              <Card>
                <Text style={styles.contentTitle}>Dashboard</Text>
                <Text style={styles.contentText}>This dashboard view is managed by its dedicated screen.</Text>
              </Card>
            )}
          </ScrollView>
        </View>
      </SafeAreaView>
    );
  };
}

type ThemeColors = typeof import('../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    body: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    summaryCard: {
      backgroundColor: isDark ? colors.surface : colors.white,
    },
    summaryHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.s,
    },
    summaryTitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    summaryValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.text,
    },
    summaryCaption: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.muted,
    },
    statsRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    detailLabel: {
      color: colors.body,
      fontFamily: fonts.regular,
    },
    detailValue: {
      color: colors.text,
      fontFamily: fonts.bold,
    },
    contentSection: {
      marginBottom: spacing.m,
    },
    contentTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
      marginBottom: spacing.s,
    },
    contentText: {
      color: colors.body,
      fontFamily: fonts.regular,
      lineHeight: 20,
    },
    qrBox: {
      height: 180,
      backgroundColor: isDark ? colors.surface : colors.background,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: spacing.m,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionRow: {
      flexDirection: 'row',
      marginTop: spacing.m,
      gap: spacing.s,
    },
    actionButton: {
      flex: 1,
      minWidth: 0,
      paddingHorizontal: spacing.s + 4,
    },
    helperText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    iconBubble: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: isDark ? 'rgba(34,197,94,0.18)' : 'rgba(22, 163, 74, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemRightText: {
      fontFamily: fonts.bold,
      fontSize: 12,
    },
  });
