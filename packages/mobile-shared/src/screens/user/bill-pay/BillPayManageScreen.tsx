import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  HeaderIconButton,
  ProviderMark,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { type SavedBiller, maskAccount, useBillPayCatalog } from './billPayCatalog';

/** Saved billers: pay one, or pick several and remove them. */
export function BillPayManageScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useBillPayCatalog();
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');

  const saved = catalog.savedBillers;
  const categoryName = (id: string) => catalog.categories.find((item) => item.id === id)?.name ?? '';
  const logoOf = (row: SavedBiller) => catalog.allBillers.find((item) => item.id === row.billerId)?.logoUrl ?? null;

  const toggle = (id: number) =>
    setPicked((previous) => (previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id]));
  const stopSelecting = () => {
    setSelecting(false);
    setPicked([]);
  };
  const pay = (row: SavedBiller) =>
    navigation.navigate('BillPayDetailsScreen', {
      draft: {
        categoryId: row.categoryId,
        billerId: row.billerId,
        accountNumber: row.accountNumber,
        customerName: row.customerName || undefined,
        amount: row.lastAmount || undefined,
      },
    });

  const remove = async () => {
    setRemoving(true);
    setError('');
    try {
      const result = await userService.deleteSavedBillers(picked);
      // The catalog carries the saved list; swap in what's left.
      queryClient.setQueryData(['wallet-bill-pay-catalog'], (previous: any) =>
        previous ? { ...previous, saved_billers: result?.saved_billers ?? [] } : previous,
      );
      setConfirming(false);
      stopSelecting();
    } catch (err) {
      setConfirming(false);
      setError(extractApiErrorMessage(err, "We couldn't remove those billers. Please try again."));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <ServicePage
      title="Manage billers"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      right={
        saved.length ? (
          <HeaderIconButton
            icon={selecting ? 'close' : 'trash'}
            label={selecting ? 'Stop selecting' : 'Select billers to remove'}
            onPress={() => (selecting ? stopSelecting() : setSelecting(true))}
          />
        ) : undefined
      }
      footer={
        selecting ? (
          <ActionButton
            label={
              picked.length
                ? `Remove ${picked.length === 1 ? '1 biller' : `${picked.length} billers`}`
                : 'Select billers'
            }
            tone="danger"
            disabled={!picked.length}
            onPress={() => setConfirming(true)}
          />
        ) : undefined
      }
    >
      <View style={styles.headline}>
        <AppIcon name="bookmark" size={18} color={colors.primary} weight="fill" />
        <Text style={styles.headlineText}>
          Saved billers <Text style={styles.count}>{saved.length}</Text>
        </Text>
      </View>

      {error ? <ServiceNote tone="danger">{error}</ServiceNote> : null}

      {saved.length ? (
        <View style={styles.list}>
          {saved.map((row, index) => {
            const on = picked.includes(row.id);
            return (
              <Pressable
                key={row.id}
                style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.rowPressed]}
                onPress={() => (selecting ? toggle(row.id) : pay(row))}
                accessibilityRole={selecting ? 'checkbox' : 'button'}
                accessibilityState={selecting ? { checked: on } : undefined}
                accessibilityLabel={`${row.nickname || row.billerName}, account ending ${row.accountLast4}`}
              >
                {selecting ? (
                  <View style={[styles.check, on && styles.checkOn]}>
                    {on ? <AppIcon name="check" size={13} color={colors.white} weight="bold" /> : null}
                  </View>
                ) : null}
                <ProviderMark name={row.billerName} imageUrl={logoOf(row)} size={42} />
                <View style={styles.rowText}>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {row.nickname || row.billerName}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[maskAccount(row.accountNumber), categoryName(row.categoryId)].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                {!selecting && row.lastAmount ? (
                  <Text style={styles.amount}>{formatCurrencyAmount(row.lastAmount, 'BDT')}</Text>
                ) : null}
                {!selecting ? <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.empty}>
          <View style={styles.emptyMark}>
            <AppIcon name="bookmark" size={26} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>No saved billers</Text>
          <Text style={styles.emptyBody}>Bills you pay are saved here, so paying again takes one tap.</Text>
        </View>
      )}

      <Modal visible={confirming} transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <View style={styles.dialogMark}>
              <AppIcon name="trash" size={24} color={colors.danger} />
            </View>
            <Text style={styles.dialogTitle}>
              Remove {picked.length === 1 ? 'this biller' : `these ${picked.length} billers`}?
            </Text>
            <Text style={styles.dialogBody}>
              They'll come off your saved list. You can still pay them any time, and paying again saves them back.
            </Text>
            <View style={styles.dialogActions}>
              <Pressable
                style={({ pressed }) => [styles.dialogButton, pressed && styles.rowPressed]}
                onPress={() => setConfirming(false)}
                disabled={removing}
                accessibilityRole="button"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.dialogButton, styles.removeButton, pressed && styles.rowPressed]}
                onPress={() => void remove()}
                disabled={removing}
                accessibilityRole="button"
              >
                {removing ? <ActivityIndicator color={colors.white} /> : <Text style={styles.removeText}>Remove</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    headline: {
      marginTop: spacing.xs,
      marginBottom: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    headlineText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    count: {
      color: colors.muted,
    },
    list: {
      paddingHorizontal: spacing.m - 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 4,
      paddingHorizontal: 4,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowPressed: {
      opacity: 0.7,
    },
    check: {
      width: 22,
      height: 22,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    checkOn: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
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
    amount: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    empty: {
      marginTop: spacing.xl,
      alignItems: 'center',
      paddingHorizontal: spacing.l,
    },
    emptyMark: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.m,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: spacing.xs,
      textAlign: 'center',
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
      backgroundColor: colors.backdrop,
    },
    dialog: {
      width: '100%',
      maxWidth: 340,
      alignItems: 'center',
      padding: spacing.l,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
    },
    dialogMark: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(248,113,113,0.12)',
    },
    dialogTitle: {
      marginTop: spacing.m,
      textAlign: 'center',
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    dialogBody: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    dialogActions: {
      marginTop: spacing.l,
      alignSelf: 'stretch',
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    dialogButton: {
      flex: 1,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    removeButton: {
      backgroundColor: colors.danger,
    },
    cancelText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    removeText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
