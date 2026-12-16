import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { PromoCodeField, fonts, radius, spacing } from '../../../ui';
import { checkPromoCode, type AppliedPromo } from '../../../lib/money/promoCodes';
import { useTheme } from '../../../lib/hooks/useTheme';
import { extractCardApiErrorMessage } from '../../../lib/api/helpers';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { cardsApi } from '../api';
import { ApplyFlowHeader } from '../components/ApplyFlowHeader';
import { VirtualCardView } from '../components/VirtualCardView';
import {
  CARD_FIRST_TOP_UP,
  CARD_ISSUE_FEE,
  cardDesignLabel,
  mapThemeFromApi,
  networkFromApi,
} from '../components/cardTheme';
import { useQueryClient } from '@tanstack/react-query';
import { refreshCardData } from '../cardData';
import { serverAnswered, useIdempotencyKey } from '../idempotency';
import { refreshMoneyData } from '../../../lib/api/queryClient';

type RouteParams = {
  cardType?: 'virtual' | 'physical';
  cardName?: string;
  holderName?: string;
  theme?: string;
  network?: string;
  chipStyle?: 'gold' | 'platinum';
  fundingSource?: 'usd_wallet';
  issueFee?: number;
  prefundAmount?: number;
  dailyLimit?: number;
  monthlyLimit?: number;
  steps?: number;
};

export function VirtualCardReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { width } = useWindowDimensions();
  const params = (route.params ?? {}) as RouteParams;
  const totalSteps = params.steps === 4 ? 4 : 3;
  const queryClient = useQueryClient();

  const [accepted, setAccepted] = useState(false);
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const cardName = String(params.cardName ?? 'NyZen Card').trim() || 'NyZen Card';
  const holderName = String(params.holderName ?? 'NYZEN USER').trim() || 'NYZEN USER';
  const issueFee = Number(params.issueFee ?? CARD_ISSUE_FEE);
  const prefundAmount = Number(params.prefundAmount ?? CARD_FIRST_TOP_UP);
  const totalDebit = issueFee + prefundAmount;
  const dailyLimit = Number(params.dailyLimit ?? 500);
  const monthlyLimit = Number(params.monthlyLimit ?? 5000);
  const theme = mapThemeFromApi(params.theme);
  const network = networkFromApi(params.network);
  const cardWidth = Math.min(width - spacing.xl * 2, 300);
  // A retry after a dropped connection can't order a second card.
  const orderKey = useIdempotencyKey('card-order');

  const onSubmit = async () => {
    if (!accepted || loading) {
      return;
    }

    setErrorMessage(null);
    setLoading(true);

    try {
      const response = await cardsApi.createVirtualCard({
        card_name: cardName,
        holder_name: holderName,
        issue_fee: issueFee,
        prefund_amount: prefundAmount,
        theme,
        network,
      }, orderKey.key());
      orderKey.renew();

      refreshCardData(queryClient);
      refreshMoneyData(queryClient);
      const createdCard = response?.card ?? {};
      navigation.replace('VirtualCardSuccessScreen', {
        cardId: String(createdCard?.card_id ?? createdCard?.id ?? ''),
        cardName: String(createdCard?.name ?? cardName),
        holderName: String(createdCard?.holder_name ?? holderName),
        theme: String(createdCard?.theme ?? theme),
        chipStyle: params.chipStyle ?? 'gold',
        last4: String(createdCard?.last4 ?? createdCard?.last_4 ?? '----'),
        validThru: String(createdCard?.valid_thru ?? ''),
        brand: String(createdCard?.brand ?? network),
        prefundAmount,
      });
    } catch (error: any) {
      if (serverAnswered(error)) orderKey.renew();
      // The card partner's one-off questions, or its check of them, come first.
      const reason = String(error?.response?.data?.reason_code ?? '');
      if (reason.startsWith('CARD_PROFILE') || reason.startsWith('CARD_KYC')) {
        navigation.navigate('CardProfileScreen', { returnTo: 'VirtualCardReviewScreen', returnParams: params });
        return;
      }
      setErrorMessage(extractCardApiErrorMessage(error, 'create'));
    } finally {
      setLoading(false);
    }
  };

  const details: Array<[string, string]> = [
    ['Card name', cardName],
    ['Name on card', holderName],
    ['Design', cardDesignLabel(theme)],
    ['Network', network === 'mastercard' ? 'Mastercard' : 'Visa'],
    ['Pay from', 'USD balance'],
    ['Daily spend limit', formatCurrencyAmount(dailyLimit, 'USD')],
    ['Monthly spend limit', formatCurrencyAmount(monthlyLimit, 'USD')],
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.headerWrap}>
        <ApplyFlowHeader
          onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          step={totalSteps}
          title="Review"
          totalSteps={3}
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

        <View style={styles.card}>
          {details.map(([label, value], index) => (
            <View key={label} style={[styles.row, index === 0 && styles.rowFirst]}>
              <Text style={styles.rowLabel}>{label}</Text>
              <Text style={styles.rowValue} numberOfLines={1}>
                {value}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <View style={[styles.row, styles.rowFirst]}>
            <Text style={styles.rowLabel}>Card fee</Text>
            <Text style={styles.rowValue}>{formatCurrencyAmount(issueFee, 'USD')}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>First top-up</Text>
            <Text style={styles.rowValue}>{formatCurrencyAmount(prefundAmount, 'USD')}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.totalLabel}>Total today</Text>
            <Text style={styles.totalValue}>{formatCurrencyAmount(totalDebit, 'USD')}</Text>
          </View>
        </View>

        <View style={styles.promo}>
          <PromoCodeField
            value={promo}
            currency={'USD'}
            disabled={loading}
            onChange={setPromo}
            onApply={(code) => checkPromoCode('virtual_card', code, { amount: issueFee })}
          />
        </View>

        <Pressable
          style={styles.termsRow}
          onPress={() => setAccepted((previous) => !previous)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
        >
          <View style={[styles.checkbox, accepted && styles.checkboxOn]}>
            {accepted ? <AppIcon name="check" size={14} color={colors.white} weight="bold" /> : null}
          </View>
          <Text style={styles.termsText}>
            I agree to the card terms and to {formatCurrencyAmount(totalDebit, 'USD')} being taken from my USD balance
            now.
          </Text>
        </Pressable>

        {errorMessage ? (
          <View style={styles.errorBanner}>
            <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            (!accepted || loading) && styles.primaryButtonDisabled,
            pressed && accepted && !loading && styles.pressed,
          ]}
          disabled={!accepted || loading}
          onPress={() => void onSubmit()}
          accessibilityRole="button"
          accessibilityState={{ disabled: !accepted || loading }}
        >
          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.white} />
              <Text style={styles.primaryText}>Issuing your card…</Text>
            </View>
          ) : (
            <Text style={styles.primaryText}>Pay {formatCurrencyAmount(totalDebit, 'USD')} & get card</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    promo: {
      marginTop: spacing.m,
    },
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
      marginBottom: spacing.s,
      alignItems: 'center',
    },
    card: {
      marginTop: spacing.m,
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 48,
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
      color: colors.body,
    },
    rowValue: {
      flexShrink: 1,
      textAlign: 'right',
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
    termsRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    checkboxOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    termsText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    errorBanner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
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
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
