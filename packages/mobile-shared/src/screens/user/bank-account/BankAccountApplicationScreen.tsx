import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { AppIcon } from '../../../components/ui/AppIcon';
import { Button, Card, Chip, Input, Select, TopBar, fonts, spacing } from '../../../components/ui';
import { CountryPickerModal } from '../../shared/auth/CountryPickerModal';
import { buildCountryList, getCountryFlag } from '../../../data/countryDirectory';
import { userService } from '../../../services/ui/user';
import { authService } from '../../../services/ui/auth';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';
import { useAuth } from '../../../auth/AuthProvider';
import type { Country } from '../../../services/ui/types';

const steps = ['Personal', 'Address', 'Purpose', 'Review'];
const purposeOptions = [
  { label: 'Salary & payroll', value: 'Salary & payroll' },
  { label: 'Savings', value: 'Savings' },
  { label: 'Business income', value: 'Business income' },
  { label: 'Freelance payments', value: 'Freelance payments' },
  { label: 'Family support', value: 'Family support' },
  { label: 'International transfers', value: 'International transfers' },
];

const sourceOfFundsOptions = [
  { label: 'Employment salary', value: 'Employment salary' },
  { label: 'Business revenue', value: 'Business revenue' },
  { label: 'Freelance income', value: 'Freelance income' },
  { label: 'Savings', value: 'Savings' },
  { label: 'Family support', value: 'Family support' },
  { label: 'Investments', value: 'Investments' },
];

const toIsoDate = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const parseDobValue = (value: string): Date | null => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDobLabel = (value: string): string => {
  const parsed = parseDobValue(value);
  if (!parsed) return 'Select date of birth';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const findCountryOption = (countries: Country[], value?: string | null): Country | null => {
  const normalized = String(value ?? '').trim();
  if (!normalized) return null;

  const upper = normalized.toUpperCase();
  return (
    countries.find((item) => String(item.code ?? '').trim().toUpperCase() === upper) ??
    countries.find((item) => String(item.name ?? '').trim().toLowerCase() === normalized.toLowerCase()) ??
    null
  );
};

export function BankAccountApplicationScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { session } = useAuth();
  const currency = route.params?.currency ?? 'USD';
  const [stepIndex, setStepIndex] = useState(0);
  const progressPercent = Math.round(((stepIndex + 1) / steps.length) * 100);
  const activeCurrency = getActiveCurrency();

  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [nationality, setNationality] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [postal, setPostal] = useState('');
  const [country, setCountry] = useState('');
  const [idType, setIdType] = useState('Passport');
  const [idNumber, setIdNumber] = useState('');
  const [purpose, setPurpose] = useState('');
  const [source, setSource] = useState('');
  const [volume, setVolume] = useState('');
  const [showDobPicker, setShowDobPicker] = useState(false);
  const [countryPickerTarget, setCountryPickerTarget] = useState<'nationality' | 'country' | null>(null);
  const dobDate = useMemo(() => {
    const parsed = parseDobValue(dob);
    if (parsed) return parsed;
    const fallback = new Date();
    fallback.setFullYear(fallback.getFullYear() - 18);
    return fallback;
  }, [dob]);

  const bankAccountsQuery = useQuery({
    queryKey: ['bank-accounts'],
    queryFn: () => userService.getBankAccounts(),
    staleTime: 30_000,
  });

  const eligibility = bankAccountsQuery.data?.eligibility ?? null;
  const kycApproved = Boolean(eligibility?.kyc_status && ['approved', 'verified', 'success'].includes(String(eligibility.kyc_status).toLowerCase()));
  const kycActionRequired = eligibility?.next_action === 'complete_kyc' && !kycApproved;
  const defaultCountries = useMemo(() => buildCountryList(), []);
  const countriesQuery = useQuery({
    queryKey: ['app-countries'],
    queryFn: () => authService.getCountries(),
    staleTime: 300_000,
  });
  const availableCountries = useMemo(() => {
    const apiCountries = Array.isArray(countriesQuery.data?.countries) ? countriesQuery.data.countries : [];
    const loaded = buildCountryList(apiCountries, { includeSeed: false });
    return loaded.length ? loaded : defaultCountries;
  }, [countriesQuery.data?.countries, defaultCountries]);
  const selectedNationality = useMemo(() => findCountryOption(availableCountries, nationality), [availableCountries, nationality]);
  const selectedCountry = useMemo(() => findCountryOption(availableCountries, country), [availableCountries, country]);
  const monthlyVolumeOptions = useMemo(
    () => [
      { label: `Below ${formatCurrencyAmount(1000, activeCurrency)}`, value: `Below ${formatCurrencyAmount(1000, activeCurrency)}` },
      { label: `${formatCurrencyAmount(1000, activeCurrency)} - ${formatCurrencyAmount(5000, activeCurrency)}`, value: `${formatCurrencyAmount(1000, activeCurrency)} - ${formatCurrencyAmount(5000, activeCurrency)}` },
      { label: `${formatCurrencyAmount(5000, activeCurrency)} - ${formatCurrencyAmount(10000, activeCurrency)}`, value: `${formatCurrencyAmount(5000, activeCurrency)} - ${formatCurrencyAmount(10000, activeCurrency)}` },
      { label: `Above ${formatCurrencyAmount(10000, activeCurrency)}`, value: `Above ${formatCurrencyAmount(10000, activeCurrency)}` },
    ],
    [activeCurrency],
  );
  const selectedSupportedAccount = useMemo(() => {
    const rows = Array.isArray(bankAccountsQuery.data?.supported_accounts)
      ? bankAccountsQuery.data.supported_accounts
      : [];

    return rows.find((item: any) => String(item?.currency ?? '').toUpperCase() === String(currency).toUpperCase()) ?? null;
  }, [bankAccountsQuery.data?.supported_accounts, currency]);
  const setupFee = Number(selectedSupportedAccount?.setup_fee ?? 0);
  const monthlyFee = Number(selectedSupportedAccount?.monthly_fee ?? 0);
  const transferFeeLabel = String(selectedSupportedAccount?.transfer_fee_label ?? 'From 1%');

  useEffect(() => {
    const user = (session?.user as Record<string, any>) ?? null;
    if (!user) return;
    setFullName((prev) => prev || String(user.name ?? '').trim());
    setNationality((prev) => prev || String(user.country_name ?? user.country_code ?? '').trim());
    setAddress((prev) => prev || String(user.address ?? '').trim());
    setCity((prev) => prev || String(user.city ?? '').trim());
    setPostal((prev) => prev || String(user.zip ?? '').trim());
    setCountry((prev) => prev || String(user.country_name ?? user.country_code ?? '').trim());
  }, [session?.user]);

  const handleDobChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setShowDobPicker(false);
    }
    if (!selectedDate) return;
    setDob(toIsoDate(selectedDate));
  };

  const openDobPicker = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: dobDate,
        mode: 'date',
        maximumDate: new Date(),
        onChange: handleDobChange,
      });
      return;
    }
    setShowDobPicker(true);
  };

  const handleCountrySelect = (selected: Country) => {
    if (countryPickerTarget === 'nationality') {
      setNationality(String(selected.name ?? '').trim());
    } else if (countryPickerTarget === 'country') {
      setCountry(String(selected.name ?? '').trim());
    }
    setCountryPickerTarget(null);
  };

  const openBankAccountMutation = useMutation({
    mutationFn: (payload: Record<string, any>) => userService.openBankAccount(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['bank-accounts'] });
    },
  });

  const canContinue = useMemo(() => {
    switch (stepIndex) {
      case 0:
        return Boolean(fullName.trim()) && Boolean(dob.trim()) && Boolean(nationality.trim());
      case 1:
        return Boolean(address.trim()) && Boolean(city.trim()) && Boolean(postal.trim()) && Boolean(country.trim());
      case 2:
        return Boolean(purpose.trim()) && Boolean(source.trim()) && Boolean(volume.trim());
      default:
        return true;
    }
  }, [stepIndex, fullName, dob, nationality, address, city, postal, country, purpose, source, volume, activeCurrency]);

  const stepContent = useMemo(() => {
    switch (stepIndex) {
      case 0:
        return (
          <Card>
            <Text style={styles.stepTitle}>Personal Details</Text>
            <Input label="Full Name" placeholder="Enter your full name" value={fullName} onChangeText={setFullName} />
            <Text style={styles.fieldLabel}>Date of Birth</Text>
            <Pressable style={styles.dateField} onPress={openDobPicker}>
              <Text style={[styles.dateFieldText, !dob && styles.dateFieldPlaceholder]}>
                {formatDobLabel(dob)}
              </Text>
              <AppIcon ionicon="calendar-outline" size={18} color={colors.primary} />
            </Pressable>
            {showDobPicker ? (
              <View style={styles.datePickerWrap}>
                <DateTimePicker
                  value={dobDate}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  maximumDate={new Date()}
                  onChange={handleDobChange}
                />
                {Platform.OS === 'ios' ? (
                  <Button label="Done" size="sm" fullWidth={false} onPress={() => setShowDobPicker(false)} />
                ) : null}
              </View>
            ) : null}
            <Text style={styles.fieldLabel}>Nationality</Text>
            <Pressable style={styles.dateField} onPress={() => setCountryPickerTarget('nationality')}>
              <View style={styles.countryFieldLeft}>
                <Text style={styles.countryFlag}>{getCountryFlag(selectedNationality?.code)}</Text>
                <Text style={[styles.dateFieldText, !nationality && styles.dateFieldPlaceholder]}>
                  {selectedNationality?.name || 'Select nationality'}
                </Text>
              </View>
              <AppIcon ionicon="chevron-down" size={18} color={colors.primary} />
            </Pressable>
          </Card>
        );
      case 1:
        return (
          <Card>
            <Text style={styles.stepTitle}>Address Details</Text>
            <Input label="Address" placeholder="Street address" value={address} onChangeText={setAddress} />
            <View style={styles.inlineRow}>
              <View style={styles.inlineItem}>
                <Input label="City" placeholder="City" value={city} onChangeText={setCity} />
              </View>
              <View style={styles.inlineItem}>
                <Input label="Postal Code" placeholder="Zip" value={postal} onChangeText={setPostal} />
              </View>
            </View>
            <Text style={styles.fieldLabel}>Country</Text>
            <Pressable style={styles.dateField} onPress={() => setCountryPickerTarget('country')}>
              <View style={styles.countryFieldLeft}>
                <Text style={styles.countryFlag}>{getCountryFlag(selectedCountry?.code)}</Text>
                <Text style={[styles.dateFieldText, !country && styles.dateFieldPlaceholder]}>
                  {selectedCountry?.name || 'Select country'}
                </Text>
              </View>
              <AppIcon ionicon="chevron-down" size={18} color={colors.primary} />
            </Pressable>
          </Card>
        );
      case 2:
        return (
          <Card>
            <Text style={styles.stepTitle}>Purpose & Compliance</Text>
            <View style={styles.chipRow}>
              {['Passport', 'National ID', 'Driving License'].map((item) => (
                <Chip key={item} label={item} selected={idType === item} onPress={() => setIdType(item)} />
              ))}
            </View>
            <Input label="ID Number (optional)" placeholder="Enter reference ID if needed" value={idNumber} onChangeText={setIdNumber} />
            <Select
              label="Purpose"
              placeholder="Select account purpose"
              value={purpose}
              options={purposeOptions}
              onSelect={setPurpose}
            />
            <Select
              label="Source of Funds"
              placeholder="Select source of funds"
              value={source}
              options={sourceOfFundsOptions}
              onSelect={setSource}
            />
            <Select
              label="Estimated Monthly Volume"
              placeholder="Select monthly volume"
              value={volume}
              options={monthlyVolumeOptions}
              onSelect={setVolume}
            />
            <View style={styles.complianceRow}>
              <Text style={styles.complianceLabel}>Main KYC Status</Text>
              <Chip label={kycApproved ? 'Verified' : 'Pending'} selected={kycApproved} />
            </View>
            <Text style={styles.complianceText}>
              {kycApproved
                ? 'Your main app KYC is already verified. No separate bank KYC is required here.'
                : 'This screen uses your main NyZen KYC status. Complete the main KYC flow first if it is still pending.'}
            </Text>
          </Card>
        );
      default:
        return (
          <Card>
            <Text style={styles.stepTitle}>Review Application</Text>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Account Currency</Text>
              <Text style={styles.reviewValue}>{currency}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Applicant</Text>
              <Text style={styles.reviewValue}>{fullName}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Country</Text>
              <Text style={styles.reviewValue}>{country}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Purpose</Text>
              <Text style={styles.reviewValue}>{purpose}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Monthly Volume</Text>
              <Text style={styles.reviewValue}>{volume}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Main KYC Status</Text>
              <Text style={styles.reviewValue}>{kycApproved ? 'Verified' : 'Pending'}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Setup Fee</Text>
              <Text style={styles.reviewValue}>{formatCurrencyAmount(setupFee, currency as any)}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Monthly Fee</Text>
              <Text style={styles.reviewValue}>{formatCurrencyAmount(monthlyFee, currency as any)}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Transfer Fee</Text>
              <Text style={styles.reviewValue}>{transferFeeLabel}</Text>
            </View>
            <Text style={styles.reviewHelper}>
              The setup fee will be charged from your wallet now. Monthly billing starts from the next billing cycle after account opening.
            </Text>
          </Card>
        );
    }
  }, [stepIndex, fullName, dob, nationality, address, city, postal, country, idType, idNumber, purpose, source, volume, activeCurrency, currency, kycApproved, setupFee, monthlyFee, transferFeeLabel]);

  const isLastStep = stepIndex === steps.length - 1;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title={`${currency} Account Application`} subtitle={`Step ${stepIndex + 1} of ${steps.length}`} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.progressCard}>
          <Text style={styles.progressTitle}>Step {stepIndex + 1} of {steps.length}</Text>
          <Text style={styles.progressSubtitle}>{steps[stepIndex]}</Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
          </View>
        </Card>

        {stepContent}

        <View style={styles.actionRow}>
          <Button
            label={stepIndex === 0 ? 'Back' : 'Previous'}
            variant="secondary"
            size="sm"
            fullWidth={false}
            style={styles.actionButton}
            onPress={() => {
              if (stepIndex === 0) {
                if (navigation.canGoBack()) navigation.goBack();
              } else {
                setStepIndex((prev) => prev - 1);
              }
            }}
          />
          <Button
            label={
              isLastStep
                ? openBankAccountMutation.isPending
                  ? 'Submitting...'
                  : kycActionRequired ? 'Complete Main KYC' : 'Submit'
                : 'Next'
            }
            size="sm"
            fullWidth={false}
            style={styles.actionButton}
            onPress={async () => {
              if (!canContinue) return;
              if (isLastStep) {
                if (kycActionRequired) {
                  Alert.alert('Main KYC required', 'Your main NyZen KYC must be approved before opening a bank account.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Go to Main KYC',
                      onPress: () => navigation.navigate('KycScreen'),
                    },
                  ]);
                  return;
                }
                try {
                  const response = await openBankAccountMutation.mutateAsync({
                    currency,
                    full_name: fullName,
                    dob,
                    nationality,
                    address,
                    city,
                    postal_code: postal,
                    country,
                    id_type: idType,
                    id_number: idNumber,
                    purpose,
                    source_of_funds: source,
                    monthly_volume: volume,
                  });
                  navigation.replace('BankAccountSuccessScreen', {
                    currency,
                    account: response?.account ?? null,
                    feeSummary: response?.fee_summary ?? null,
                    wallet: response?.wallet ?? null,
                  });
                } catch (error: any) {
                  const message = extractApiErrorMessage(
                    error,
                    'Unable to submit bank account application.',
                  );
                  Alert.alert('Application failed', message);
                }
              } else {
                setStepIndex((prev) => prev + 1);
              }
            }}
            disabled={!canContinue || openBankAccountMutation.isPending || bankAccountsQuery.isLoading}
          />
        </View>
      </ScrollView>
      <CountryPickerModal
        visible={countryPickerTarget !== null}
        countries={availableCountries}
        selectedCountryId={
          countryPickerTarget === 'nationality'
            ? (selectedNationality?.id ?? null)
            : countryPickerTarget === 'country'
              ? (selectedCountry?.id ?? null)
              : null
        }
        colors={colors}
        isLoading={countriesQuery.isLoading}
        title={countryPickerTarget === 'nationality' ? 'Select nationality' : 'Select country'}
        onClose={() => setCountryPickerTarget(null)}
        onSelect={handleCountrySelect}
      />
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
    progressCard: {
      marginBottom: spacing.m,
      backgroundColor: isDark ? 'rgba(19, 37, 40, 0.9)' : '#F6FAFA',
      borderColor: isDark ? 'rgba(74, 236, 214, 0.3)' : '#D6EAE8',
    },
    progressTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    progressSubtitle: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    progressTrack: {
      marginTop: spacing.s,
      height: 6,
      borderRadius: 999,
      backgroundColor: isDark ? colors.border : colors.surfaceAlt,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: colors.primary,
    },
    stepTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    fieldLabel: {
      marginBottom: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    dateField: {
      marginBottom: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.m - 2,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.white,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    dateFieldText: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.text,
      flex: 1,
    },
    countryFieldLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      minWidth: 0,
    },
    countryFlag: {
      width: 22,
      fontSize: 18,
      lineHeight: 22,
      textAlign: 'center',
    },
    dateFieldPlaceholder: {
      color: colors.muted,
    },
    datePickerWrap: {
      marginBottom: spacing.s,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.white,
      padding: spacing.s,
      alignItems: Platform.OS === 'ios' ? 'stretch' : 'center',
    },
    inlineRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    inlineItem: {
      flex: 1,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.s,
    },
    complianceRow: {
      marginTop: spacing.s,
      marginBottom: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    complianceLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    complianceText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    reviewRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: spacing.xs,
    },
    reviewLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
    reviewValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      flex: 1,
      textAlign: 'right',
    },
    reviewHelper: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    actionRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    actionButton: {
      flex: 1,
      minWidth: 0,
      paddingHorizontal: spacing.s + 4,
    },
  });
