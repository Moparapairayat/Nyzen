import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { ApplyFlowHeader } from './components/ApplyFlowHeader';
import { VirtualCardView } from './components/VirtualCardView';
import { mapThemeFromApi, mapThemeToPalette } from './components/cardTheme';

type RouteParams = {
  cardType?: 'virtual' | 'physical';
  cardName?: string;
  holderName?: string;
  theme?: string;
  chipStyle?: 'gold' | 'platinum';
  fundingSource?: 'usd_wallet';
  issueFee?: number;
  prefundAmount?: number;
  dailyLimit?: number;
  monthlyLimit?: number;
};

export function VirtualCardReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as RouteParams;

  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const cardName = String(params.cardName ?? 'NyZen Card').trim() || 'NyZen Card';
  const holderName = String(params.holderName ?? 'NYZEN USER').trim() || 'NYZEN USER';
  const issueFee = Number(params.issueFee ?? 10);
  const prefundAmount = Number(params.prefundAmount ?? 5);
  const totalDebit = issueFee + prefundAmount;
  const fundingSourceLabel = 'USD Wallet';
  const theme = mapThemeFromApi(params.theme);

  const onSubmit = async () => {
    if (!accepted || loading) {
      return;
    }

    setErrorMessage(null);
    setLoading(true);

    try {
      const response = await userService.createVirtualCard({
        card_name: cardName,
        holder_name: holderName,
        issue_fee: issueFee,
        prefund_amount: prefundAmount,
      });

      const createdCard = response?.card ?? {};
      navigation.replace('VirtualCardSuccessScreen', {
        cardId: String(createdCard?.card_id ?? createdCard?.id ?? ''),
        cardName: String(createdCard?.name ?? cardName),
        holderName: String(createdCard?.holder_name ?? holderName),
        theme,
        chipStyle: params.chipStyle ?? 'gold',
        last4: String(createdCard?.last4 ?? createdCard?.last_4 ?? '----'),
      });
    } catch (error) {
      setErrorMessage(extractCardApiErrorMessage(error, 'create'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <ApplyFlowHeader
          onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          step={2}
          subtitle="Confirm your NyZen setup and launch card creation"
          title="Final review"
          totalSteps={3}
        />

        <View style={styles.cardPreviewWrap}>
          <VirtualCardView
            holderName={holderName}
            last4="0000"
            balance="USD 0.00"
            validFrom="01/26"
            validThru="01/31"
            cardName={cardName}
            width={340}
            palette={mapThemeToPalette(theme)}
          />
        </View>

        <Card style={styles.block}>
          <Text style={styles.blockTitle}>Application summary</Text>
          <View style={styles.line}>
            <Text style={styles.key}>Card name</Text>
            <Text style={styles.val}>{cardName}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.key}>Funding source</Text>
            <Text style={styles.val}>{fundingSourceLabel}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.key}>Daily limit</Text>
            <Text style={styles.val}>${Number(params.dailyLimit ?? 500)}</Text>
          </View>
          <View style={styles.lineLast}>
            <Text style={styles.key}>Monthly limit</Text>
            <Text style={styles.val}>${Number(params.monthlyLimit ?? 5000)}</Text>
          </View>
        </Card>

        <Card style={styles.providerCard}>
          <Text style={styles.providerTitle}>After issue (NyZen controls)</Text>
          <Text style={styles.providerText}>Freeze/unfreeze, control spending behavior, and monitor activity in one place.</Text>
        </Card>

        <Card style={styles.feeCard}>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Issue fee</Text>
            <Text style={styles.feeValue}>${issueFee.toFixed(2)}</Text>
          </View>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Initial prefund</Text>
            <Text style={styles.feeValue}>${prefundAmount.toFixed(2)}</Text>
          </View>
          <View style={styles.feeDivider} />
          <View style={styles.feeRowLast}>
            <Text style={styles.totalLabel}>Total deduction now</Text>
            <Text style={styles.totalValue}>${totalDebit.toFixed(2)}</Text>
          </View>
        </Card>

        <Pressable
          onPress={() => setAccepted((prev) => !prev)}
          style={({ pressed }) => [
            styles.termsRow,
            accepted && styles.termsRowActive,
            pressed && styles.termsRowPressed,
          ]}
        >
          <Ionicons
            color={accepted ? colors.primary : colors.muted}
            name={accepted ? 'checkbox' : 'square-outline'}
            size={18}
          />
          <View style={styles.termsMeta}>
            <Text style={styles.termsText}>I agree to card issuance terms and fee deduction.</Text>
            <Text style={styles.termsSub}>I confirm instant deduction from {fundingSourceLabel} for card issuance.</Text>
          </View>
        </Pressable>

        <Button
          label={loading ? 'Issuing card...' : `Pay $${totalDebit.toFixed(2)} and issue card`}
          disabled={!accepted || loading}
          style={!accepted || loading ? styles.disabledCta : undefined}
          onPress={() => void onSubmit()}
        />

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xxl,
    },
    cardPreviewWrap: {
      alignItems: 'center',
      marginBottom: spacing.l,
    },
    block: {
      marginBottom: spacing.l,
    },
    blockTitle: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 17,
      marginBottom: spacing.m,
    },
    line: {
      borderBottomColor: isDark ? colors.border : '#E5ECE8',
      borderBottomWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
      paddingBottom: spacing.m,
    },
    lineLast: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    key: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
    },
    val: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 13,
      maxWidth: '58%',
      textAlign: 'right',
    },
    providerCard: {
      backgroundColor: isDark ? '#1A1535' : '#F3EEFF',
      borderColor: isDark ? '#4E3D8C' : '#D8CCFB',
      marginBottom: spacing.l,
    },
    providerTitle: {
      color: colors.primaryDark,
      fontFamily: fonts.bold,
      fontSize: 13,
      marginBottom: 4,
    },
    providerText: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 17,
    },
    feeCard: {
      borderColor: isDark ? '#4E3D8C' : '#CEC1F8',
      marginBottom: spacing.l,
    },
    feeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    feeRowLast: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    feeLabel: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
    },
    feeValue: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 13,
    },
    feeDivider: {
      backgroundColor: isDark ? '#33295E' : '#DDD2FC',
      height: 1,
      marginVertical: spacing.m,
    },
    totalLabel: {
      color: colors.primaryDark,
      fontFamily: fonts.bold,
      fontSize: 13,
    },
    totalValue: {
      color: colors.primary,
      fontFamily: fonts.bold,
      fontSize: 22,
      letterSpacing: -0.2,
    },
    termsRow: {
      alignItems: 'center',
      backgroundColor: isDark ? '#1A1535' : '#F6F2FF',
      borderColor: colors.border,
      borderRadius: radius.m,
      borderWidth: 1,
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.l,
      padding: spacing.m,
    },
    termsRowActive: {
      backgroundColor: isDark ? '#221C45' : '#F0EAFF',
      borderColor: isDark ? '#6D57BE' : colors.primary,
    },
    termsRowPressed: {
      opacity: 0.86,
    },
    termsMeta: {
      flex: 1,
    },
    termsText: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
    },
    termsSub: {
      color: colors.muted,
      fontFamily: fonts.regular,
      fontSize: 11,
      marginTop: 2,
    },
    disabledCta: {
      opacity: 0.5,
    },
    errorText: {
      color: colors.danger,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginTop: spacing.s,
      textAlign: 'center',
    },
  });
