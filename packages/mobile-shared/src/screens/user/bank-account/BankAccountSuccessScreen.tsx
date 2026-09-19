import React, { useMemo } from 'react';
import { Alert } from 'react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { formatCurrencyAmount } from '../../../services/currencyStore';

export function BankAccountSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const currency = String(route.params?.currency ?? 'USD').toUpperCase();
  const account = route.params?.account ?? null;
  const accountName = String(account?.accountName ?? account?.account_name ?? 'Nyzen User');
  const accountNumber = String(account?.accountNumber ?? account?.account_number ?? '-');
  const bankName = String(account?.bank ?? account?.bank_name ?? 'Partner Bank');
  const bankAddress = String(account?.bankAddress ?? account?.bank_address ?? '-');
  const accountType = String(account?.accountType ?? account?.account_type ?? 'Checking');
  const routing = String(account?.routing ?? account?.routing_number ?? '-');
  const statusLabel = String(account?.status_label ?? account?.status ?? 'Active');
  const feeSummary = route.params?.feeSummary ?? null;
  const wallet = route.params?.wallet ?? null;

  const copyDetails = async () => {
    const payload = [
      `Account Name: ${accountName}`,
      `Account Number: ${accountNumber}`,
      `Bank Name: ${bankName}`,
      `Bank Address: ${bankAddress}`,
      `Account Type: ${accountType}`,
      `Routing / Sort: ${routing}`,
      `Currency: ${currency}`,
    ].join('\n');
    try {
      await Clipboard.setStringAsync(payload);
      Alert.alert('Copied', 'Account details copied to clipboard.');
    } catch {
      Alert.alert('Copy failed', 'Please try again.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Account Created" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.successCard}>
          <View style={styles.successIcon}>
            <AppIcon ionicon="checkmark-circle" size={48} color={colors.success} />
          </View>
          <Text style={styles.successTitle}>Your {currency} account is ready</Text>
          <Text style={styles.successSubtitle}>Use these details to receive transfers directly into NyZen.</Text>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Account Details</Text>
          <ListItem title="Status" subtitle={statusLabel} />
          <ListItem title="Account Name" subtitle={accountName} />
          <ListItem title="Account Number" subtitle={accountNumber} />
          <ListItem title="Bank Name" subtitle={bankName} />
          <ListItem title="Bank Address" subtitle={bankAddress} />
          <ListItem title="Account Type" subtitle={accountType} />
          <ListItem title="Routing / Sort" subtitle={routing} />
          <ListItem title="Currency" subtitle={currency} />
          <Button label="Copy Account Details" variant="secondary" onPress={copyDetails} />
        </Card>

        {feeSummary ? (
          <Card>
            <Text style={styles.sectionTitle}>Fees & Billing</Text>
            <ListItem
              title="Setup Fee Charged"
              subtitle={formatCurrencyAmount(Number(feeSummary?.setup_fee ?? 0), currency as any)}
            />
            <ListItem
              title="Monthly Fee"
              subtitle={formatCurrencyAmount(Number(feeSummary?.monthly_fee ?? 0), currency as any)}
            />
            <ListItem
              title="Next Monthly Charge"
              subtitle={String(feeSummary?.next_monthly_charge_date ?? '-')}
            />
            {feeSummary?.transaction_reference ? (
              <ListItem title="Fee Transaction Ref" subtitle={String(feeSummary.transaction_reference)} />
            ) : null}
            {wallet ? (
              <ListItem
                title="New Wallet Balance"
                subtitle={formatCurrencyAmount(Number(wallet?.new_balance ?? 0), String(wallet?.currency ?? currency) as any)}
              />
            ) : null}
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Next steps</Text>
          <View style={styles.stepRow}>
            <AppIcon ionicon="checkmark-circle-outline" size={16} color={colors.success} />
            <Text style={styles.stepText}>Share account details with your payer.</Text>
          </View>
          <View style={styles.stepRow}>
            <AppIcon ionicon="checkmark-circle-outline" size={16} color={colors.success} />
            <Text style={styles.stepText}>Track incoming transfers from the bank account screens.</Text>
          </View>
        </Card>

        <Button label="Go to Accounts" onPress={() => navigation.navigate('BankAccountListScreen')} />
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
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    successCard: {
      alignItems: 'center',
    },
    successIcon: {
      marginBottom: spacing.s,
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : 'rgba(22,163,74,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    successTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    successSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    stepRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    stepText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
  });
