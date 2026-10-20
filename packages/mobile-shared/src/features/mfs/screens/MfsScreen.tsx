import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import {
  ActionButton,
  HeaderIconButton,
  ProviderMark,
  SectionLabel,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { TransferSteps } from '../../cross-border/components/TransferSteps';
import { type MfsDraft, type MfsRecipient, useMfsCatalog, useWalletCorridors } from '../mfsCatalog';
import { type WalletCorridor, maskNumber, walletCorridorFor } from '../mfsCorridors';

/** Send to a mobile wallet, step 1: someone you've sent to before, or the country to send to. */
export function MfsScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useMfsCatalog();
  const corridors = useWalletCorridors();

  const open = (draft: Partial<MfsDraft> & { country: string }) => navigation.navigate('MfsRecipientScreen', { draft });
  const sendAgain = (recipient: MfsRecipient) =>
    navigation.navigate('MfsAmountScreen', {
      draft: {
        country: recipient.country,
        walletId: recipient.walletId,
        address: recipient.address,
        recipientName: recipient.recipientName || undefined,
        purpose: recipient.purpose || undefined,
      } satisfies MfsDraft,
    });

  const countryRow = (item: WalletCorridor, index: number) => (
    <Pressable
      key={item.country}
      style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.rowPressed]}
      onPress={() => open({ country: item.country })}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${item.wallets.map((wallet) => wallet.name).join(', ')}`}
    >
      <Text style={styles.flag}>{item.flag}</Text>
      <View style={styles.rowText}>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {item.wallets.map((wallet) => wallet.name).join(' · ')}
        </Text>
      </View>
      <Text style={styles.currency}>{item.currency}</Text>
      <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
    </Pressable>
  );

  return (
    <ServicePage
      title="Send to a mobile wallet"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      right={
        <HeaderIconButton
          icon="history"
          label="Mobile wallet history"
          onPress={() => navigation.navigate('MfsHistoryScreen')}
        />
      }
    >
      <TransferSteps step={1} />

      {catalog.error ? (
        <>
          <ServiceNote tone="danger">{catalog.error}</ServiceNote>
          <View style={styles.retry}>
            <ActionButton label="Try again" onPress={() => void catalog.refetch()} />
          </View>
        </>
      ) : null}

      {catalog.recipients.length ? (
        <View style={styles.againCard}>
          <Text style={styles.againTitle}>Send again</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.againRow}>
            {catalog.recipients.map((recipient) => {
              const corridor = walletCorridorFor(recipient.country);
              const wallet = corridor?.wallets.find((item) => item.id === recipient.walletId);
              return (
                <Pressable
                  key={recipient.key}
                  style={({ pressed }) => [styles.againTile, pressed && styles.pressed]}
                  onPress={() => sendAgain(recipient)}
                  accessibilityRole="button"
                  accessibilityLabel={`Send to ${recipient.recipientName || recipient.address} on ${recipient.walletName} again`}
                >
                  <View>
                    <ProviderMark name={recipient.walletName} color={wallet?.color} size={44} />
                    <Text style={styles.againFlag}>{corridor?.flag}</Text>
                  </View>
                  <Text style={styles.againName} numberOfLines={1}>
                    {recipient.recipientName || recipient.walletName}
                  </Text>
                  <Text style={styles.againMeta} numberOfLines={1}>
                    {wallet?.address === 'upi' || !corridor
                      ? recipient.address
                      : maskNumber(recipient.address, corridor.dialCode)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <SectionLabel style={catalog.recipients.length ? styles.gap : undefined}>
        Send to someone new
      </SectionLabel>
      <View style={styles.list}>{corridors.map(countryRow)}</View>

      <ServiceNote icon="info" style={styles.gap}>
        Most wallet transfers arrive in seconds. You’ll see the fee and the exchange rate before you send.
      </ServiceNote>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    retry: {
      marginTop: spacing.m,
    },
    gap: {
      marginTop: spacing.m,
    },
    againCard: {
      paddingTop: spacing.m - 2,
      paddingBottom: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    againTitle: {
      paddingHorizontal: spacing.m,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    againRow: {
      paddingTop: spacing.s + 4,
      paddingHorizontal: spacing.m - 4,
      gap: spacing.s,
    },
    againTile: {
      width: 96,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      paddingHorizontal: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    againFlag: {
      position: 'absolute',
      right: -6,
      bottom: -6,
      fontSize: 16,
    },
    againName: {
      marginTop: spacing.s,
      maxWidth: 88,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    againMeta: {
      marginTop: 1,
      maxWidth: 88,
      fontSize: 10,
      fontFamily: fonts.regular,
      color: colors.muted,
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
    flag: {
      width: 36,
      fontSize: 28,
      textAlign: 'center',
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
    currency: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
  });
