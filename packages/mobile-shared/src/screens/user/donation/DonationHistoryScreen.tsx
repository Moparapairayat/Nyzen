import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';

export function DonationHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [search, setSearch] = useState('');

  const historyQuery = useQuery({
    queryKey: ['donation-history'],
    queryFn: () => userService.getDonationHistory(),
    staleTime: 20_000,
  });

  const donations = useMemo<any[]>(
    () => (Array.isArray(historyQuery.data?.donations) ? historyQuery.data?.donations : []),
    [historyQuery.data?.donations],
  );
  const summary = historyQuery.data?.summary ?? {};
  const activeCurrency = String(summary.total_donated_currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return donations;
    return donations.filter((item) => {
      const haystack = [
        item.campaign_name,
        item.campaign_focus,
        item.cause,
        item.reference,
        item.organization_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [donations, search]);

  const errorText = historyQuery.isError ? extractApiErrorMessage(historyQuery.error, 'Failed to load donation history.') : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Donation History" subtitle="Committed campaigns and receipts" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Overview</Text>
          <View style={styles.overviewRow}>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Total Donated</Text>
              <Text style={styles.overviewValue}>{formatCurrencyAmount(Number(summary.total_donated ?? 0), activeCurrency as any)}</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Campaigns</Text>
              <Text style={styles.overviewValue}>{Number(summary.campaigns_supported ?? 0)}</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Records</Text>
              <Text style={styles.overviewValue}>{Number(summary.donations_count ?? 0)}</Text>
            </View>
          </View>
        </Card>

        <Card>
          <Input label="Search" placeholder="Campaign, cause, reference" value={search} onChangeText={setSearch} />
        </Card>

        {historyQuery.isLoading ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading donation history...</Text>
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
            <Text style={styles.emptyTitle}>No donations yet</Text>
            <Text style={styles.emptyText}>Committed donations and receipt-ready history will appear here.</Text>
            <Button label="Make a Donation" onPress={() => navigation.navigate('DonationScreen')} />
          </Card>
        ) : null}

        {filtered.map((item) => {
          const sourceCurrency = String(item.source_currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;

          return (
            <Pressable
              key={String(item.reference ?? item.trx ?? item.id)}
              onPress={() =>
                navigation.navigate('DonationTransactionDetailsScreen', {
                  reference: String(item.reference ?? item.trx ?? ''),
                  donation: item,
                })
              }
            >
              <Card style={styles.historyCard}>
                <View style={styles.headerRow}>
                  <View style={styles.headerLeft}>
                    <Text style={styles.titleText}>{item.campaign_name ?? 'Campaign Donation'}</Text>
                    <Text style={styles.subtitleText}>{item.cause ?? item.campaign_focus ?? 'Donation committed'}</Text>
                  </View>
                  <Text style={styles.amountText}>{formatCurrencyAmount(Number(item.source_total_debit ?? item.amount ?? 0), sourceCurrency as any)}</Text>
                </View>
                {item.impact_summary ? <Text style={styles.impactText}>{String(item.impact_summary)}</Text> : null}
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
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    overviewRow: { flexDirection: 'row', gap: spacing.s },
    overviewItem: { flex: 1 },
    overviewLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: 2 },
    overviewValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.xs },
    emptyText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginBottom: spacing.m },
    historyCard: { gap: spacing.s },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s },
    headerLeft: { flex: 1, minWidth: 0 },
    titleText: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    subtitleText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginTop: 2 },
    amountText: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    impactText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary, lineHeight: 18 },
    referenceText: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
  });
