import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../app/providers/AuthProvider';
import { cardsQueryOptions } from '../cardData';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { walletApi } from '../../../lib/api/wallet';
import { ApplyFlowHeader } from '../components/ApplyFlowHeader';
import { VirtualCardView } from '../components/VirtualCardView';
import {
  CARD_FIRST_TOP_UP,
  CARD_ISSUE_FEE,
  CardPreviewTheme,
  mapThemeFromApi,
  networkFromApi,
} from '../components/cardTheme';

type RouteParams = {
  cardType?: 'virtual' | 'physical';
  cardName?: string;
  holderName?: string;
  theme?: CardPreviewTheme | string;
  network?: string;
  chipStyle?: 'gold' | 'platinum';
  /** Steps in the whole flow: 3, or 4 when a network was picked. */
  steps?: number;
};

export function CreateVCCardScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { width } = useWindowDimensions();

  const params = (route.params ?? {}) as RouteParams;
  const totalSteps = params.steps === 4 ? 4 : 3;
  const cardType = params.cardType ?? 'virtual';
  const cardName = String(params.cardName ?? 'NyZen Card').trim() || 'NyZen Card';
  const holderName = String(params.holderName ?? 'NYZEN USER').trim() || 'NYZEN USER';
  const theme = mapThemeFromApi(params.theme);
  const network = networkFromApi(params.network);
  const chipStyle = params.chipStyle ?? 'gold';

  const [usdBalance, setUsdBalance] = useState<number | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);

  // The server's prices, set in the admin panel; the built-in ones only until it answers.
  const { session } = useAuth();
  const cards = useQuery(cardsQueryOptions(String(session?.user?.id ?? 'guest')));
  const issueFee = cards.data?.issue_fee ?? CARD_ISSUE_FEE;
  const prefundAmount = cards.data?.first_top_up ?? CARD_FIRST_TOP_UP;
  const totalDebit = issueFee + prefundAmount;
  const shortfall = usdBalance === null ? 0 : Math.max(totalDebit - usdBalance, 0);
  // If the balance cannot be read, the server still checks it when the card is issued.
  const canContinue =
    cardType === 'virtual' && (usdBalance === null ? Boolean(walletError) : shortfall === 0);
  const cardWidth = Math.min(width - spacing.xl * 2, 320);

  // The card is paid from the USD balance, so that is the balance shown.
  const loadBalance = useCallback(async () => {
    try {
      setWalletError(null);
      const summary = await walletApi.getWalletSummary();
      const rows: any[] = Array.isArray(summary?.wallets) ? summary.wallets : [];
      const usd = rows.find((row) => String(row?.currency ?? '').toUpperCase() === 'USD');
      const fallback =
        String(summary?.wallet?.currency ?? '').toUpperCase() === 'USD' ? summary?.wallet?.available_balance : 0;
      const balance = Number(usd?.available_balance ?? usd?.balance ?? fallback ?? 0);
      setUsdBalance(Number.isFinite(balance) ? balance : 0);
    } catch (error) {
      setWalletError(extractApiErrorMessage(error, 'Unable to load your USD balance.'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadBalance();
    }, [loadBalance]),
  );

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.headerWrap}>
        <ApplyFlowHeader
          onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          step={totalSteps - 1}
          title="Card setup"
          totalSteps={totalSteps}
        />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.stage}>
          <VirtualCardView
            holderName={holderName}
            last4="••••"
            balance="USD 0.00"
            validFrom="--/--"
            validThru="MM/YY"
            brand={network === 'mastercard' ? 'MASTERCARD' : 'VISA'}
            width={cardWidth}
            height={Math.round(cardWidth * 0.63)}
            palette={theme}
          />
        </View>

        <Text style={styles.sectionTitle}>Pay from</Text>
        <View style={[styles.sourceCard, shortfall > 0 && styles.sourceCardShort]}>
          <View style={styles.flagCircle}>
            <Text style={styles.flag}>🇺🇸</Text>
          </View>
          <View style={styles.rowText}>
            <Text style={styles.sourceTitle}>USD balance</Text>
            <Text style={styles.sourceMeta}>
              {usdBalance === null
                ? walletError
                  ? 'Balance unavailable'
                  : 'Checking balance…'
                : `${formatCurrencyAmount(usdBalance, 'USD')} available`}
            </Text>
          </View>
          {usdBalance === null && !walletError ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <View style={[styles.radio, shortfall === 0 && usdBalance !== null && styles.radioOn]}>
              {shortfall === 0 && usdBalance !== null ? <View style={styles.radioDot} /> : null}
            </View>
          )}
        </View>

        {shortfall > 0 ? (
          <View style={styles.shortBanner}>
            <AppIcon name="warning" size={18} color={colors.warning} weight="fill" />
            <View style={styles.rowText}>
              <Text style={styles.shortTitle}>Add {formatCurrencyAmount(shortfall, 'USD')} to continue</Text>
              <Text style={styles.shortBody}>
                Your USD balance needs {formatCurrencyAmount(totalDebit, 'USD')} for this card.
              </Text>
            </View>
            <Pressable
              style={styles.shortAction}
              onPress={() => navigation.navigate('AddMoneyScreen', { currency: 'USD' })}
              accessibilityRole="button"
            >
              <Text style={styles.shortActionText}>Add money</Text>
            </Pressable>
          </View>
        ) : null}

        {walletError ? (
          <Pressable style={styles.errorBanner} onPress={() => void loadBalance()} accessibilityRole="button">
            <Text style={styles.errorText}>{walletError}</Text>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        ) : null}

        <Text style={styles.sectionTitle}>What you'll pay</Text>
        <View style={styles.card}>
          <View style={[styles.row, styles.rowFirst]}>
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>Card fee</Text>
              <Text style={styles.rowHint}>
                Charged once, when the card is made
              </Text>
            </View>
            <Text style={styles.rowValue}>{formatCurrencyAmount(issueFee, 'USD')}</Text>
          </View>
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>First top-up</Text>
              <Text style={styles.rowHint}>Goes onto your card to spend</Text>
            </View>
            <Text style={styles.rowValue}>{formatCurrencyAmount(prefundAmount, 'USD')}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatCurrencyAmount(totalDebit, 'USD')}</Text>
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            !canContinue && styles.primaryButtonDisabled,
            pressed && canContinue && styles.pressed,
          ]}
          disabled={!canContinue}
          onPress={() =>
            navigation.navigate('VirtualCardReviewScreen', {
              steps: totalSteps,
              cardType,
              cardName,
              holderName,
              theme,
              network,
              chipStyle,
              fundingSource: 'usd_wallet',
              issueFee,
              prefundAmount,
              dailyLimit: 500,
              monthlyLimit: 5000,
              allowOnline: true,
              allowInternational: true,
            })
          }
          accessibilityRole="button"
          accessibilityState={{ disabled: !canContinue }}
        >
          <Text style={styles.primaryText}>Review</Text>
        </Pressable>
      </View>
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
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    headerWrap: {
      paddingHorizontal: spacing.m,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    stage: {
      marginTop: spacing.s,
      alignItems: 'center',
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sourceCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 6,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.primary,
    },
    sourceCardShort: {
      borderColor: colors.borderLight,
    },
    flagCircle: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    flag: {
      fontSize: 22,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    sourceTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sourceMeta: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
    },
    radioOn: {
      borderColor: colors.primary,
    },
    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.primary,
    },
    shortBanner: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251,191,36,0.1)' : '#FEF6E4',
    },
    shortTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    shortBody: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    shortAction: {
      paddingHorizontal: spacing.s + 4,
      height: 34,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    shortActionText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    errorBanner: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    retryText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    card: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 54,
      paddingVertical: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowFirst: {
      borderTopWidth: 0,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    rowHint: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowValue: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    totalLabel: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    totalValue: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    primaryButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryButtonDisabled: {
      opacity: 0.45,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
