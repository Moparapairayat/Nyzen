import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { ActionButton, EmptyState, PageHeader, ServiceNote, fonts, radius, spacing } from '../../../ui';
import { AppIcon } from '../../../ui/AppIcon';
import { useTheme } from '../../../lib/hooks/useTheme';
import { supportApi } from '../api';
import { TICKET_STATUS_LABEL, normalizeTickets, type TicketStatus, type TicketSummary } from '../supportData';

export function SupportTicketListScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const ticketsQuery = useQuery({
    queryKey: ['support-tickets'],
    queryFn: () => supportApi.getSupportTickets(),
  });
  const tickets = useMemo(() => normalizeTickets(ticketsQuery.data), [ticketsQuery.data]);
  const active = tickets.filter((ticket) => ticket.status !== 'closed');
  const closed = tickets.filter((ticket) => ticket.status === 'closed');

  const tone: Record<TicketStatus, { color: string; background: string }> = {
    open: { color: colors.primary, background: colors.primarySoft },
    answered: { color: colors.success, background: 'rgba(52,211,153,0.14)' },
    waiting: { color: colors.warning, background: 'rgba(251,191,36,0.16)' },
    closed: { color: colors.muted, background: colors.surfaceAlt },
  };

  const renderGroup = (title: string, rows: TicketSummary[]) =>
    rows.length ? (
      <View>
        <Text style={styles.groupTitle}>{title}</Text>
        <View style={styles.card}>
          {rows.map((ticket, index) => (
            <Pressable
              key={ticket.id}
              style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.pressed]}
              onPress={() => navigation.navigate('TicketDetailsScreen', { ticketId: ticket.id })}
              accessibilityRole="button"
            >
              <View style={styles.rowIcon}>
                <AppIcon name="chat" size={18} color={colors.primary} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.subject} numberOfLines={1}>
                  {ticket.subject}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  #{ticket.number}
                  {ticket.updated ? ` · ${ticket.updated}` : ''}
                </Text>
              </View>
              <View style={[styles.status, { backgroundColor: tone[ticket.status].background }]}>
                <Text style={[styles.statusText, { color: tone[ticket.status].color }]}>
                  {TICKET_STATUS_LABEL[ticket.status]}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    ) : null;

  const newTicket = () => navigation.navigate('NewTicketScreen');

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="My tickets" onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl colors={[colors.primary]} progressBackgroundColor={colors.surface}
            refreshing={ticketsQuery.isRefetching}
            onRefresh={() => void ticketsQuery.refetch()}
            tintColor={colors.primary}
          />
        }
      >
        {ticketsQuery.isLoading ? (
          <ActivityIndicator style={styles.loader} color={colors.primary} />
        ) : ticketsQuery.isError ? (
          <ServiceNote tone="danger">We couldn't load your tickets. Pull down to try again.</ServiceNote>
        ) : tickets.length === 0 ? (
          <EmptyState
            icon="headset"
            title="No tickets yet"
            subtitle="Ask about a payment, your account or anything else. Our team replies here."
          />
        ) : (
          <>
            {renderGroup('Active', active)}
            {renderGroup('Closed', closed)}
          </>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <ActionButton label="New ticket" onPress={newTicket} />
      </View>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    loader: {
      marginTop: spacing.xl,
    },
    groupTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      marginLeft: spacing.xs,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    card: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    pressed: {
      opacity: 0.7,
    },
    rowIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    subject: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    meta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    status: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
    },
    statusText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
      backgroundColor: colors.background,
    },
  });
