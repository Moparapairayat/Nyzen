import React, { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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

/** Send to a bank in Bangladesh, step 1: someone you've sent to before, or someone new. */
export function BankTransferScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useBankTransferCatalog();
  const corridors = useCorridors();

  const open = (draft: BankDraft) => navigation.navigate('BankTransferDetailsScreen', { draft });
  const start = (corridor: Corridor) =>
    open({
      country: corridor.country,
      currency: corridor.currencies[0],
      recipientType: 'person',
      accountName: '',
      fields: {},
    });

  // With nobody sent to before, this page would only hold the one way on: go straight there.
  const skipped = useRef(false);
  useEffect(() => {
    if (skipped.current || catalog.isLoading || catalog.error || catalog.savedAccounts.length || !corridors[0]) return;
    skipped.current = true;
    navigation.replace('BankTransferDetailsScreen', {
      draft: { country: corridors[0].country, currency: corridors[0].currencies[0], recipientType: 'person', accountName: '', fields: {} },
    });
  }, [catalog.isLoading, catalog.error, catalog.savedAccounts.length, corridors, navigation]);

  const countryRow = (item: Corridor, index: number) => (
    <Pressable
      key={item.country}
      style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.rowPressed]}
      onPress={() => start(item)}
      accessibilityRole="button"
      accessibilityLabel={`New recipient, any bank in ${item.name}`}
    >
      <View style={styles.newIcon}>
        <AppIcon name="userPlus" size={18} color={colors.primary} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowName} numberOfLines={1}>
          New recipient
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          Any bank in {item.name}, in {item.currencies[0]}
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
      {catalog.error ? (
        <>
          <ServiceNote tone="danger">{catalog.error}</ServiceNote>
          <View style={styles.retry}>
            <ActionButton label="Try again" onPress={catalog.refetch} />
          </View>
        </>
      ) : null}

      {catalog.savedAccounts.length ? (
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

      <SectionLabel style={catalog.savedAccounts.length ? styles.gap : undefined}>
        Send to someone new
      </SectionLabel>
      <View style={styles.list}>{corridors.map(countryRow)}</View>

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
    newIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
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
  });
