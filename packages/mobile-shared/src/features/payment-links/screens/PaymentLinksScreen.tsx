import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, HeaderIconButton, PageHeader, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { paymentLinksApi } from '../api';
import { type PaymentLink, STATUS_LABELS, expiryText, mapPaymentLink } from '../linkKit';

type ThemeColors = typeof import('../../../ui/theme').lightColors;
type Tab = 'active' | 'closed' | 'all';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'active', label: 'Active' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' },
];

const STEPS = [
  { icon: 'edit' as const, text: 'Set an amount, or let them choose' },
  { icon: 'share' as const, text: 'Share the link on WhatsApp, email or anywhere' },
  { icon: 'incoming' as const, text: 'They pay with NyZen or any card' },
];

/** Every payment link you have made, with what each has collected. */
export function PaymentLinksScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [tab, setTab] = useState<Tab>('active');

  const linksQuery = useQuery({
    queryKey: ['payment-links', 'list'],
    queryFn: () => paymentLinksApi.getPaymentLinks(),
    retry: false,
  });
  const raw = linksQuery.data?.payment_links ?? linksQuery.data?.links ?? linksQuery.data?.data ?? [];
  const links: PaymentLink[] = (Array.isArray(raw) ? raw : []).map(mapPaymentLink);
  const shown = links.filter((link) =>
    tab === 'all' ? true : tab === 'active' ? link.status === 'active' : link.status !== 'active',
  );
  const activeCount = links.filter((link) => link.status === 'active').length;
  const paymentsCount = links.reduce((sum, link) => sum + link.paymentsCount, 0);

  const create = () => {
    haptics.select();
    navigation.navigate('CreatePaymentLinkScreen');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Payment links"
        onBack={() => navigation.goBack()}
        right={<HeaderIconButton icon="request" label="New link" onPress={create} />}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl colors={[colors.primary]} progressBackgroundColor={colors.surface}
            refreshing={linksQuery.isRefetching}
            onRefresh={() => void linksQuery.refetch()}
            tintColor={colors.primary}
          />
        }
      >
        {links.length ? (
          <>
            <View style={styles.summary}>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryValue}>{activeCount}</Text>
                <Text style={styles.summaryLabel}>Active links</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <Text style={styles.summaryValue}>{paymentsCount}</Text>
                <Text style={styles.summaryLabel}>Payments received</Text>
              </View>
            </View>

            <View style={styles.tabs}>
              {TABS.map((item) => {
                const on = tab === item.key;
                return (
                  <Pressable
                    key={item.key}
                    style={[styles.tab, on && styles.tabOn]}
                    onPress={() => {
                      haptics.select();
                      setTab(item.key);
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.tabText, on && styles.tabTextOn]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.list}>
              {shown.length ? (
                shown.map((link, index) => {
                  const money = (value: number) => formatCurrencyAmount(value, link.currency as any);
                  const on = link.status === 'active';
                  return (
                    <Pressable
                      key={link.id || index}
                      style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}
                      onPress={() => navigation.navigate('PaymentLinkDetailsScreen', { id: link.id, link: undefined })}
                      accessibilityRole="button"
                    >
                      <View style={[styles.rowIcon, !on && styles.rowIconOff]}>
                        <AppIcon name="external" size={18} color={on ? colors.primary : colors.muted} />
                      </View>
                      <View style={styles.flex}>
                        <Text style={styles.rowTitle} numberOfLines={1}>
                          {link.note || 'Payment link'}
                        </Text>
                        <Text style={styles.rowMeta} numberOfLines={1}>
                          {[
                            link.amount ? money(link.amount) : 'Any amount',
                            `${link.paymentsCount} paid`,
                            on ? expiryText(link) : STATUS_LABELS[link.status],
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                      <View style={styles.rowRight}>
                        <Text style={[styles.rowCollected, link.collected > 0 && styles.rowCollectedOn]}>
                          {money(link.collected)}
                        </Text>
                        <AppIcon name="chevronRight" size={14} color={colors.muted} weight="bold" />
                      </View>
                    </Pressable>
                  );
                })
              ) : (
                <Text style={styles.emptyTab}>
                  {tab === 'active' ? 'No active links right now.' : 'Nothing here yet.'}
                </Text>
              )}
            </View>
          </>
        ) : (
          <View style={styles.intro}>
            <View style={styles.introIcon}>
              <AppIcon name="external" size={30} color={colors.primary} />
            </View>
            <Text style={styles.introTitle}>
              {linksQuery.isLoading ? 'Loading your links…' : 'Get paid with a link'}
            </Text>
            <Text style={styles.introBody}>Anyone can pay you through it, even if they don't have NyZen yet.</Text>
            <View style={styles.steps}>
              {STEPS.map((step, index) => (
                <View key={step.text} style={styles.step}>
                  <View style={styles.stepNumber}>
                    <Text style={styles.stepNumberText}>{index + 1}</Text>
                  </View>
                  <Text style={styles.stepText}>{step.text}</Text>
                  <AppIcon name={step.icon} size={16} color={colors.muted} />
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <ActionButton label="Create a payment link" onPress={create} />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    summary: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
    },
    summaryItem: {
      flex: 1,
      alignItems: 'center',
    },
    summaryDivider: {
      width: 1,
      height: 32,
      backgroundColor: isDark ? colors.border : 'rgba(0,122,108,0.2)',
    },
    summaryValue: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    summaryLabel: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    tabs: {
      marginTop: spacing.m,
      marginBottom: spacing.s + 2,
      flexDirection: 'row',
      gap: spacing.s,
    },
    tab: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: radius.max,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    tabOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    tabText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    tabTextOn: {
      color: '#FFFFFF',
    },
    list: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 6,
    },
    divider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    pressed: {
      opacity: 0.75,
    },
    rowIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    rowIconOff: {
      backgroundColor: colors.surfaceAlt,
    },
    rowTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    rowCollected: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    rowCollectedOn: {
      color: colors.success,
    },
    emptyTab: {
      paddingVertical: spacing.l,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    intro: {
      alignItems: 'center',
      paddingTop: spacing.xl,
    },
    introIcon: {
      width: 72,
      height: 72,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    introTitle: {
      marginTop: spacing.m,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    introBody: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
      paddingHorizontal: spacing.m,
    },
    steps: {
      marginTop: spacing.l,
      alignSelf: 'stretch',
      padding: spacing.m,
      gap: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    stepNumber: {
      width: 24,
      height: 24,
      borderRadius: 12,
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
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
  });
