import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

export function AddMoneySuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const transactionReference = String((params as any).reference ?? (params as any).trx ?? (params as any).transaction_id ?? '').trim();
  const amount: string = params.amount ?? '0';
  const status = String(params.status ?? '').toUpperCase();
  const isPending =
    status === 'INITIATED' || status === 'PROCESSING' || status === 'PENDING';
  const activeCurrency = getActiveCurrency();
  const formattedAmount = formatCurrencyAmount(amount, activeCurrency);
  const details = buildSuccessDetails(
    params,
    activeCurrency,
    params.method?.speed ? [{ label: 'Speed', value: params.method.speed }] : [],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Add Money" subtitle="Success" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <Ionicons name="checkmark-circle" size={64} color={colors.success} />
        </View>
        <Text style={styles.title}>
          {isPending ? 'Add Money Request Submitted' : 'Money Added Successfully'}
        </Text>
        <Text style={styles.subtitle}>
          {isPending
            ? `${formattedAmount} is awaiting payment confirmation.`
            : `${formattedAmount} has been credited to your wallet.`}
        </Text>
        <SuccessDetailsCard details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
          <Button label="Go to Dashboard" onPress={() => navigation.navigate('DashboardScreen')} />
          <Button label="Add More" variant="secondary" onPress={() => navigation.navigate('AddMoneyScreen')} />
        </View>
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
      flexGrow: 1,
      padding: spacing.l,
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : 'rgba(22,163,74,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
      marginBottom: spacing.s,
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.l,
    },
    actionRow: {
      width: '100%',
      gap: spacing.s,
      marginTop: spacing.m,
    },
  });
