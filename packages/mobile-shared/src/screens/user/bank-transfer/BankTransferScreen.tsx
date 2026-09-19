import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Bank = {
  id: string;
  name: string;
  code?: string;
  country?: string;
  countryCode?: string;
  currency?: string;
  swiftCode?: string;
};

type SavedBeneficiary = {
  id: string | number;
  title: string;
  subtitle: string;
  bankName: string;
  bankCode?: string;
  swiftCode?: string;
  countryCode?: string;
  currency?: string;
  accountName: string;
  accountNumber: string;
  maskedAccountNumber: string;
  routingNumber?: string;
};

const fallbackBanks: Bank[] = [
  { id: 'usd-community-bank', name: 'Community Bank', code: 'CMNB', country: 'United States', countryCode: 'US', currency: 'USD', swiftCode: 'CMNBUS33' },
  { id: 'gbp-royal-bank', name: 'Royal Bank', code: 'RBKU', country: 'United Kingdom', countryCode: 'GB', currency: 'GBP', swiftCode: 'RBKUGB2L' },
  { id: 'bdt-dhaka-bank', name: 'Dhaka Bank', code: 'DHAK', country: 'Bangladesh', countryCode: 'BD', currency: 'BDT', swiftCode: 'DHAKBDDH' },
  { id: 'bdt-brac-bank', name: 'BRAC Bank', code: 'BRAC', country: 'Bangladesh', countryCode: 'BD', currency: 'BDT', swiftCode: 'BRAKBDDH' },
  { id: 'bdt-dutch-bangla-bank', name: 'Dutch-Bangla Bank', code: 'DBBL', country: 'Bangladesh', countryCode: 'BD', currency: 'BDT', swiftCode: 'DBBLBDDH' },
  { id: 'bdt-eastern-bank', name: 'Eastern Bank', code: 'EBL', country: 'Bangladesh', countryCode: 'BD', currency: 'BDT', swiftCode: 'EBLDBDDH' },
  { id: 'bdt-islami-bank', name: 'Islami Bank Bangladesh', code: 'IBBL', country: 'Bangladesh', countryCode: 'BD', currency: 'BDT', swiftCode: 'IBBLBDDH' },
  { id: 'bdt-city-bank', name: 'The City Bank', code: 'CITY', country: 'Bangladesh', countryCode: 'BD', currency: 'BDT' },
  { id: 'bdt-sonali-bank', name: 'Sonali Bank', code: 'SONA', country: 'Bangladesh', countryCode: 'BD', currency: 'BDT' },
];

export function BankTransferScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const activeCurrency = getActiveCurrency();
  const [selectedBank, setSelectedBank] = useState<Bank | null>(null);
  const [query, setQuery] = useState('');

  const transferCreateQuery = useQuery({
    queryKey: ['bank-transfer-create'],
    queryFn: () => userService.getBankTransferCreate(),
    staleTime: 30_000,
  });

  const savedBeneficiariesQuery = useQuery({
    queryKey: ['bank-transfer-beneficiaries'],
    queryFn: () => userService.getBankTransferBeneficiaries({ limit: 50 }),
    staleTime: 30_000,
  });

  const bankDirectory = useMemo<Bank[]>(() => {
    const rows = Array.isArray(transferCreateQuery.data?.banks) ? transferCreateQuery.data.banks : [];
    const mapped = rows
      .map((row: any) => ({
        id: String(row?.id ?? ''),
        name: String(row?.name ?? '').trim(),
        code: String(row?.code ?? '').trim() || undefined,
        country: String(row?.country ?? '').trim() || undefined,
        countryCode: String(row?.country_code ?? '').trim() || undefined,
        currency: String(row?.currency ?? '').trim() || undefined,
        swiftCode: String(row?.swift_code ?? '').trim() || undefined,
      }))
      .filter((row) => row.id && row.name);
    return mapped.length ? mapped : fallbackBanks.filter((item) => item.currency === activeCurrency);
  }, [activeCurrency, transferCreateQuery.data?.banks]);

  useEffect(() => {
    if (!selectedBank && bankDirectory[0]) {
      setSelectedBank(bankDirectory[0]);
      return;
    }
    if (selectedBank && !bankDirectory.some((item) => item.id === selectedBank.id)) {
      setSelectedBank(bankDirectory[0] ?? null);
    }
  }, [bankDirectory, selectedBank]);

  const filteredBanks = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return bankDirectory;
    return bankDirectory.filter((bank) => {
      const haystack = [bank.name, bank.code, bank.country].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(text);
    });
  }, [bankDirectory, query]);

  const savedAccounts = useMemo<SavedBeneficiary[]>(() => {
    const rows = Array.isArray(savedBeneficiariesQuery.data?.beneficiaries)
      ? savedBeneficiariesQuery.data.beneficiaries
      : (Array.isArray(transferCreateQuery.data?.beneficiaries) ? transferCreateQuery.data.beneficiaries : []);

    return rows
      .map((row: any) => ({
        id: row?.id ?? '',
        title: String(row?.title ?? row?.beneficiary_name ?? row?.account_name ?? row?.bank_name ?? 'Beneficiary').trim(),
        subtitle: String(row?.subtitle ?? '').trim(),
        bankName: String(row?.bank_name ?? '').trim(),
        bankCode: String(row?.bank_code ?? '').trim() || undefined,
        swiftCode: String(row?.swift_code ?? '').trim() || undefined,
        countryCode: String(row?.country_code ?? '').trim() || undefined,
        currency: String(row?.currency ?? '').trim() || undefined,
        accountName: String(row?.account_name ?? row?.beneficiary_name ?? '').trim(),
        accountNumber: String(row?.account_number ?? '').trim(),
        maskedAccountNumber: String(row?.masked_account_number ?? '').trim() || String(row?.account_number ?? '').trim(),
        routingNumber: String(row?.routing_number ?? '').trim() || undefined,
      }))
      .filter((item) => item.id && item.accountNumber && item.bankName);
  }, [savedBeneficiariesQuery.data?.beneficiaries, transferCreateQuery.data?.beneficiaries]);

  const sourceWallet = transferCreateQuery.data?.source?.wallet;
  const transferTypes = Array.isArray(transferCreateQuery.data?.transfer_types)
    ? transferCreateQuery.data.transfer_types
    : [];

  const resolveBankFromBeneficiary = (beneficiary: SavedBeneficiary): Bank => {
    const normalizedBank = beneficiary.bankName.toLowerCase();
    const matched = bankDirectory.find((bank) => bank.name.toLowerCase() === normalizedBank)
      ?? bankDirectory.find((bank) => normalizedBank.includes(bank.name.toLowerCase()));

    return matched ?? {
      id: `beneficiary-${beneficiary.id}`,
      name: beneficiary.bankName,
      code: beneficiary.bankCode,
      countryCode: beneficiary.countryCode,
      currency: beneficiary.currency ?? activeCurrency,
      swiftCode: beneficiary.swiftCode,
    };
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Bank Transfer"
        subtitle="Step 1 of 3"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('BankTransferHistoryScreen')}>
            <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroTitle}>Transfer from your wallet to any bank</Text>
          <Text style={styles.heroSubtitle}>Select a saved beneficiary or choose a bank to continue.</Text>
          <View style={styles.heroMetaRow}>
            <View style={styles.heroPill}>
              <AppIcon ionicon="wallet-outline" size={14} color={colors.white} />
              <Text style={styles.heroPillText}>
                {sourceWallet?.available_balance !== undefined
                  ? formatCurrencyAmount(sourceWallet.available_balance, activeCurrency)
                  : formatCurrencyAmount(0, activeCurrency)}
              </Text>
            </View>
            <View style={styles.heroPill}>
              <AppIcon ionicon="swap-horizontal-outline" size={14} color={colors.white} />
              <Text style={styles.heroPillText}>{transferTypes.length || 3} transfer rails</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Debit Source</Text>
          <View style={styles.sourceRow}>
            <View>
              <Text style={styles.sourceTitle}>{activeCurrency} Wallet</Text>
              <Text style={styles.sourceSubtitle}>Available balance ready for payout</Text>
            </View>
            <Text style={styles.sourceAmount}>
              {sourceWallet?.available_balance !== undefined
                ? formatCurrencyAmount(sourceWallet.available_balance, activeCurrency)
                : formatCurrencyAmount(0, activeCurrency)}
            </Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Saved Beneficiaries</Text>
          {savedBeneficiariesQuery.isLoading && !savedAccounts.length ? (
            <Text style={styles.helperText}>Loading beneficiaries...</Text>
          ) : savedAccounts.length > 0 ? (
            savedAccounts.map((account) => (
              <ListItem
                key={String(account.id)}
                title={account.title}
                subtitle={account.subtitle || `${account.bankName} · ${account.maskedAccountNumber}`}
                right={<Text style={styles.useText}>Use</Text>}
                onPress={() => {
                  const bank = resolveBankFromBeneficiary(account);
                  setSelectedBank(bank);
                  navigation.navigate('BankTransferDetailsScreen', {
                    bank,
                    sourceWallet,
                    beneficiary: {
                      id: account.id,
                      accountName: account.accountName,
                      accountNumber: account.accountNumber,
                      routingNumber: account.routingNumber,
                      swiftCode: account.swiftCode,
                      bankCode: account.bankCode,
                      countryCode: account.countryCode,
                    },
                  });
                }}
              />
            ))
          ) : (
            <Text style={styles.helperText}>No saved beneficiaries yet.</Text>
          )}
          <Button
            label="Add New Bank"
            variant="secondary"
            onPress={() => navigation.navigate('BankTransferAddNewBankScreen', { bank: selectedBank })}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Select Bank</Text>
          <Input label="Search bank" placeholder="Search by name, code or country" value={query} onChangeText={setQuery} />
          <View style={styles.bankList}>
            {filteredBanks.map((bank) => {
              const selected = selectedBank?.id === bank.id;
              return (
                <Pressable
                  key={bank.id}
                  style={[styles.bankRow, selected && styles.bankRowActive]}
                  onPress={() => setSelectedBank(bank)}
                >
                  <View>
                    <Text style={styles.bankTitle}>{bank.name}</Text>
                    <Text style={styles.bankCode}>
                      {[bank.code, bank.country, bank.currency].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <AppIcon
                    ionicon={selected ? 'checkmark-circle' : 'ellipse-outline'}
                    size={18}
                    color={selected ? colors.primary : isDark ? colors.border : colors.borderLight}
                  />
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Button
          label="Continue"
          disabled={!selectedBank}
          onPress={() => navigation.navigate('BankTransferDetailsScreen', { bank: selectedBank, sourceWallet })}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: 22,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroMetaRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
      flexWrap: 'wrap',
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    sourceRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.m,
    },
    sourceTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sourceSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    sourceAmount: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.primary,
    },
    bankList: {
      gap: spacing.s,
    },
    bankRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.white,
      ...shadows.soft,
    },
    bankRowActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    bankTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    bankCode: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    helperText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.s,
    },
    useText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
  });

