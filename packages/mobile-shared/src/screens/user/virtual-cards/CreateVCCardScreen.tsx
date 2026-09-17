import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { ApplyFlowHeader } from './components/ApplyFlowHeader';
import { VirtualCardView } from './components/VirtualCardView';
import { CardPreviewTheme, mapThemeFromApi, mapThemeToPalette } from './components/cardTheme';

type RouteParams = {
  cardType?: 'virtual' | 'physical';
  cardName?: string;
  holderName?: string;
  theme?: CardPreviewTheme | string;
  chipStyle?: 'gold' | 'platinum';
};

type FundingOption = {
  id: 'usd_wallet';
  label: string;
  subtitle: string;
  eta: string;
  feeLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
};

export function CreateVCCardScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const params = (route.params ?? {}) as RouteParams;
  const cardType = params.cardType ?? 'virtual';
  const cardName = String(params.cardName ?? 'NyZen Card').trim() || 'NyZen Card';
  const holderName = String(params.holderName ?? 'NYZEN USER').trim() || 'NYZEN USER';
  const theme = mapThemeFromApi(params.theme);
  const chipStyle = params.chipStyle ?? 'gold';

  const [fundingSource, setFundingSource] = useState<'usd_wallet'>('usd_wallet');
  const [usdSubtitle, setUsdSubtitle] = useState('Available balance: loading...');
  const [walletError, setWalletError] = useState<string | null>(null);

  const issueFee = 10;
  const prefundAmount = 5;
  const totalDebit = issueFee + prefundAmount;
  const isPhysicalCard = cardType === 'physical';

  const fundingOptions: FundingOption[] = [
    {
      id: 'usd_wallet',
      label: 'USD Wallet',
      subtitle: usdSubtitle,
      eta: 'Settlement: instant',
      feeLabel: 'FX fee: 0%',
      icon: 'wallet-outline',
    },
  ];
  const selectedFunding = fundingOptions.find((option) => option.id === fundingSource);

  useEffect(() => {
    let mounted = true;

    const loadWallet = async () => {
      try {
        const response = await userService.getDashboard();
        const user: Record<string, any> =
          response?.user && typeof response.user === 'object' ? response.user : {};
        const balance = Number(user.balance ?? 0);
        if (!mounted) {
          return;
        }
        setUsdSubtitle(`Available balance: $${Number.isFinite(balance) ? balance.toFixed(2) : '0.00'}`);
      } catch (error) {
        if (!mounted) {
          return;
        }
        setWalletError(extractApiErrorMessage(error, 'Unable to load wallet balance.'));
        setUsdSubtitle('Unable to load balance');
      }
    };

    void loadWallet();

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <ApplyFlowHeader
          onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          step={1}
          subtitle="Configure your NyZen card profile and funding source"
          title="Create card"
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

        <View style={styles.badgeRow}>
          <View style={styles.badge}>
            <Ionicons color={colors.success} name="flash-outline" size={14} />
            <Text style={styles.badgeText}>Instant issue</Text>
          </View>
          <View style={styles.badge}>
            <Ionicons color={colors.primary} name="pricetag-outline" size={14} />
            <Text style={styles.badgeText}>Total debit ${totalDebit.toFixed(2)}</Text>
          </View>
        </View>

        <Card style={styles.block}>
          <Text style={styles.blockTitle}>Application profile</Text>
          <View style={styles.line}>
            <Text style={styles.key}>Card type</Text>
            <Text style={styles.val}>{cardType === 'virtual' ? 'Virtual' : 'Physical'}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.key}>Card name</Text>
            <Text style={styles.val}>{cardName}</Text>
          </View>
          <View style={styles.lineLast}>
            <Text style={styles.key}>Cardholder</Text>
            <Text style={styles.val}>{holderName.toUpperCase()}</Text>
          </View>
        </Card>

        <Card style={styles.block}>
          <View style={styles.blockTitleRow}>
            <Text style={styles.blockTitle}>Funding source</Text>
            <View style={styles.blockHintWrap}>
              <Text style={styles.blockHint}>Required</Text>
            </View>
          </View>

          {fundingOptions.map((option) => {
            const selected = fundingSource === option.id;

            return (
              <Pressable
                key={option.id}
                onPress={() => setFundingSource(option.id)}
                style={({ pressed }) => [
                  styles.optionRow,
                  selected && styles.optionRowSelected,
                  pressed && styles.optionRowPressed,
                ]}
              >
                <View style={styles.optionLeft}>
                  <View style={[styles.optionIconWrap, selected && styles.optionIconWrapSelected]}>
                    <Ionicons
                      color={selected ? colors.primary : colors.body}
                      name={option.icon}
                      size={16}
                    />
                  </View>

                  <View style={styles.optionMeta}>
                    <Text style={styles.optionLabel}>{option.label}</Text>
                    <Text style={styles.optionSub}>{option.subtitle}</Text>
                    <Text style={styles.optionMetaLine}>
                      {option.eta} | {option.feeLabel}
                    </Text>
                  </View>
                </View>

                <Ionicons
                  color={selected ? colors.primary : colors.muted}
                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18}
                />
              </Pressable>
            );
          })}
        </Card>

        <Card style={styles.infoCard}>
          <Ionicons color={colors.primary} name="information-circle-outline" size={16} />
          <Text style={styles.infoText}>
            {selectedFunding?.label ?? 'Wallet'} powers instant issue fee and first card funding.
          </Text>
        </Card>

        {walletError ? <Text style={styles.errorText}>{walletError}</Text> : null}

        <Button
          label={isPhysicalCard ? 'Physical card | Coming soon' : 'Continue to review'}
          disabled={isPhysicalCard}
          onPress={() =>
            navigation.navigate('VirtualCardReviewScreen', {
              cardType,
              cardName,
              holderName,
              theme,
              chipStyle,
              fundingSource,
              issueFee,
              prefundAmount,
              dailyLimit: 500,
              monthlyLimit: 5000,
              allowOnline: true,
              allowInternational: true,
            })
          }
        />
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
      marginBottom: spacing.s,
    },
    badgeRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: spacing.s,
      justifyContent: 'center',
      marginBottom: spacing.l,
      marginTop: spacing.s,
    },
    badge: {
      alignItems: 'center',
      backgroundColor: isDark ? '#1A1535' : '#F0EAFF',
      borderColor: isDark ? '#4E3D8C' : '#CEC1F8',
      borderRadius: radius.max,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      minHeight: 32,
      paddingHorizontal: spacing.m,
    },
    badgeText: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 12,
    },
    block: {
      marginBottom: spacing.l,
    },
    blockTitleRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
    },
    blockTitle: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 17,
    },
    blockHintWrap: {
      backgroundColor: isDark ? '#1A1535' : '#F2ECFF',
      borderColor: isDark ? '#4E3D8C' : '#D8CCFB',
      borderRadius: radius.max,
      borderWidth: 1,
      paddingHorizontal: 9,
      paddingVertical: 3,
    },
    blockHint: {
      color: colors.primaryDark,
      fontFamily: fonts.bold,
      fontSize: 11,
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
      maxWidth: '62%',
      textAlign: 'right',
    },
    optionRow: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.white,
      borderColor: colors.border,
      borderRadius: radius.m,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.m,
    },
    optionRowSelected: {
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      borderColor: colors.primary,
    },
    optionRowPressed: {
      opacity: 0.86,
      transform: [{ scale: 0.99 }],
    },
    optionLeft: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      paddingRight: spacing.s,
    },
    optionIconWrap: {
      alignItems: 'center',
      backgroundColor: isDark ? '#221C45' : '#F6F2FF',
      borderColor: isDark ? '#4E3D8C' : '#DDD2FC',
      borderRadius: radius.m,
      borderWidth: 1,
      height: 34,
      justifyContent: 'center',
      marginRight: spacing.s,
      width: 34,
    },
    optionIconWrapSelected: {
      backgroundColor: isDark ? colors.surfaceAlt : '#E5F3EB',
      borderColor: isDark ? colors.border : '#C7E1D1',
    },
    optionMeta: {
      flex: 1,
    },
    optionLabel: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 14,
    },
    optionSub: {
      color: colors.muted,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginTop: 2,
    },
    optionMetaLine: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 11,
      marginTop: 2,
    },
    infoCard: {
      alignItems: 'center',
      backgroundColor: isDark ? '#1A1535' : '#F3EEFF',
      borderColor: isDark ? '#4E3D8C' : '#D8CCFB',
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.l,
    },
    infoText: {
      color: isDark ? '#E3D9FF' : '#3D2B80',
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 17,
    },
    errorText: {
      color: colors.danger,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginBottom: spacing.m,
      textAlign: 'center',
    },
  });
