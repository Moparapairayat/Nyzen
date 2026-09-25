import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import {
  ActionButton,
  HeaderIconButton,
  SectionLabel,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { type BankDraft, useBankTransferCatalog, useCorridors } from '../bankTransferCatalog';
import { type Corridor, OTHER_CORRIDOR, corridorFor } from '../corridors';
import { TransferSteps } from '../../cross-border/components/TransferSteps';

/** Send to a bank, step 1: someone you've sent to before, or the country to send to. */
export function BankTransferScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useBankTransferCatalog();
  const corridors = useCorridors();
  const [query, setQuery] = useState('');

  const needle = query.trim().toLowerCase();
  const matches = (item: Corridor) =>
    !needle ||
    item.name.toLowerCase().includes(needle) ||
    item.country.toLowerCase() === needle ||
    item.currencies.some((code) => code.toLowerCase().includes(needle));
  const popular = needle ? [] : corridors.filter((item) => item.popular);
  const rest = corridors
    .filter((item) => (needle ? matches(item) : !item.popular))
    .sort((a, b) => a.name.localeCompare(b.name));

  const open = (draft: BankDraft) => navigation.navigate('BankTransferDetailsScreen', { draft });
  const start = (corridor: Corridor) =>
    open({
      country: corridor.country,
      currency: corridor.currencies[0],
      recipientType: 'person',
      accountName: '',
      fields: {},
    });

  const countryRow = (item: Corridor, index: number) => (
    <Pressable
      key={item.country}
      style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.rowPressed]}
      onPress={() => start(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${item.currencies.join(' or ')}`}
    >
      <Text style={styles.flag}>{item.flag}</Text>
      <View style={styles.rowText}>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {item.currencies.join(' · ')}
          {item.rails[0] && item.rails[0].days === 0 ? ' · instant available' : ''}
        </Text>
      </View>
      <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
    </Pressable>
  );

  return (
    <ServicePage
      title="Send to a bank"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      right={
        <HeaderIconButton
          icon="history"
          label="Bank transfer history"
          onPress={() => navigation.navigate('BankTransferHistoryScreen')}
        />
      }
    >
      <TransferSteps step={1} />

      {catalog.error ? (
        <>
          <ServiceNote tone="danger">{catalog.error}</ServiceNote>
          <View style={styles.retry}>
            <ActionButton label="Try again" onPress={catalog.refetch} />
          </View>
        </>
      ) : null}

      {catalog.savedAccounts.length && !needle ? (
        <>
          <SectionLabel>Your recipients</SectionLabel>
          <View style={styles.list}>
            {catalog.savedAccounts.map((account, index) => (
              <Pressable
                key={account.id}
                style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.rowPressed]}
                onPress={() => open(catalog.draftFor(account))}
                accessibilityRole="button"
                accessibilityLabel={`Send to ${account.nickname}, ${account.bankName} ${account.maskedAccountNumber}`}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{account.nickname.charAt(0).toUpperCase()}</Text>
                  <Text style={styles.avatarFlag}>{(corridorFor(account.country) ?? OTHER_CORRIDOR).flag}</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {account.nickname}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[account.bankName, account.maskedAccountNumber].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <SectionLabel style={catalog.savedAccounts.length && !needle ? styles.gap : undefined}>
        Send to someone new
      </SectionLabel>
      <View style={styles.search}>
        <AppIcon name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Country or currency"
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search countries"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear">
            <AppIcon name="closeCircle" size={18} color={colors.muted} weight="fill" />
          </Pressable>
        ) : null}
      </View>

      {popular.length ? (
        <>
          <Text style={styles.groupTitle}>Popular</Text>
          <View style={styles.list}>{popular.map(countryRow)}</View>
        </>
      ) : null}

      <Text style={styles.groupTitle}>{needle ? 'Results' : 'All countries'}</Text>
      <View style={styles.list}>
        {rest.map(countryRow)}
        {!needle || 'another country other swift'.includes(needle) ? (
          <Pressable
            style={({ pressed }) => [styles.row, rest.length > 0 && styles.rowBorder, pressed && styles.rowPressed]}
            onPress={() => start(OTHER_CORRIDOR)}
            accessibilityRole="button"
          >
            <Text style={styles.flag}>{OTHER_CORRIDOR.flag}</Text>
            <View style={styles.rowText}>
              <Text style={styles.rowName}>Another country</Text>
              <Text style={styles.rowMeta}>By SWIFT, in USD, EUR or GBP</Text>
            </View>
            <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
          </Pressable>
        ) : null}
        {needle && !rest.length && !'another country other swift'.includes(needle) ? (
          <Text style={styles.noMatch}>No countries match “{query.trim()}”.</Text>
        ) : null}
      </View>

      <ServiceNote icon="info" style={styles.gap}>
        You’ll see the fee, the exchange rate and when it arrives before you send.
      </ServiceNote>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    retry: {
      marginTop: spacing.m,
    },
    gap: {
      marginTop: spacing.m,
    },
    list: {
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      overflow: 'hidden',
    },
    groupTitle: {
      marginTop: spacing.m,
      marginBottom: spacing.s,
      marginLeft: 2,
      fontSize: 12,
      fontFamily: fonts.bold,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: colors.muted,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m - 2,
      paddingVertical: spacing.s + 4,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowPressed: {
      backgroundColor: colors.surfaceAlt,
    },
    flag: {
      width: 36,
      fontSize: 28,
      textAlign: 'center',
    },
    avatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    avatarText: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    avatarFlag: {
      position: 'absolute',
      right: -4,
      bottom: -4,
      fontSize: 16,
    },
    rowText: {
      flex: 1,
    },
    rowName: {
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
    search: {
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    searchInput: {
      flex: 1,
      height: '100%',
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    noMatch: {
      padding: spacing.l,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
