import React, { useEffect, useMemo, useState, useRef } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type AirtimeOperator = {
  id: number;
  name: string;
  color: string;
  suggestedAmounts: number[];
  fixedAmounts: number[];
  fixedAmountDetails: Array<{
    amount: number;
    description: string | null;
  }>;
  logoUrls: string[];
  isDataProduct: boolean;
  isBundleProduct: boolean;
  isPinProduct: boolean;
};

type AirtimeCountry = {
  iso_name: string;
  name: string;
  calling_code: string | null;
  currency_code: string | null;
};

const operatorColors = ['#2563EB', '#F97316', '#EF4444', '#10B981', '#15C0A9', '#0EA5E9'];

const fallbackQuickAmounts = ['20', '50', '100', '200', '500'];
const recentNumbers = ['+880 1711 220 334', '+880 1812 330 221', '+880 1910 440 114'];

type RechargePreset = {
  seed?: string | number;
  countryCode?: string;
  phoneNumber?: string;
  amount?: number;
  operatorId?: number;
  operatorName?: string;
};

type OperatorDetectionCacheEntry = {
  countryCode: string;
  phoneNumber: string;
  operator: AirtimeOperator | null;
  message: string | null;
};

const minOperatorDetectionDigits: Record<string, number> = {
  BD: 3,
};

const provisionalOperatorPrefixMap: Record<string, Array<{ prefixes: string[]; keywords: string[] }>> = {
  BD: [
    { prefixes: ['013', '017'], keywords: ['grameenphone', 'gp'] },
    { prefixes: ['014', '019'], keywords: ['banglalink'] },
    { prefixes: ['015'], keywords: ['teletalk'] },
    { prefixes: ['016', '018'], keywords: ['robi', 'airtel'] },
  ],
};

function getCountryFlagEmoji(countryCode?: string | null): string {
  const code = String(countryCode ?? '')
    .trim()
    .toUpperCase();

  if (!/^[A-Z]{2}$/.test(code)) {
    return '🌍';
  }

  return String.fromCodePoint(...code.split('').map((char) => 127397 + char.charCodeAt(0)));
}

function normalizePhoneNumberInput(value: string, callingCode?: string | null): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  const dialCode = String(callingCode ?? '').replace(/\D/g, '');

  if (!digits || !dialCode) {
    return digits;
  }

  if (digits.startsWith(`00${dialCode}`)) {
    return digits.slice(dialCode.length + 2);
  }

  if (digits.startsWith(dialCode)) {
    return digits.slice(dialCode.length);
  }

  return digits;
}

function mapOperatorPayloadToUiOperator(
  operatorPayload: any,
  operators: AirtimeOperator[],
): AirtimeOperator | null {
  if (!operatorPayload || !Number.isFinite(Number(operatorPayload?.id))) {
    return null;
  }

  return {
    id: Number(operatorPayload.id),
    name: String(operatorPayload.name ?? '').trim(),
    color:
      operators.find((operator) => operator.id === Number(operatorPayload.id))?.color
      ?? operatorColors[0],
    suggestedAmounts: Array.isArray(operatorPayload.suggested_amounts)
      ? operatorPayload.suggested_amounts
          .map((value: any) => Number(value))
          .filter((value: number) => Number.isFinite(value) && value > 0)
      : [],
    fixedAmounts: Array.isArray(operatorPayload.fixed_amounts)
      ? operatorPayload.fixed_amounts
          .map((value: any) => Number(value))
          .filter((value: number) => Number.isFinite(value) && value > 0)
      : [],
    fixedAmountDetails: Array.isArray(operatorPayload.fixed_amount_details)
      ? operatorPayload.fixed_amount_details
          .map((row: any) => ({
            amount: Number(row?.amount),
            description: String(row?.description ?? '').trim() || null,
          }))
          .filter((row: { amount: number; description: string | null }) => Number.isFinite(row.amount) && row.amount > 0)
      : [],
    logoUrls: Array.isArray(operatorPayload.logo_urls)
      ? operatorPayload.logo_urls
          .map((value: any) => String(value ?? '').trim())
          .filter((value: string) => value.length > 0)
      : [],
    isDataProduct: Boolean(operatorPayload.is_data_product),
    isBundleProduct: Boolean(operatorPayload.is_bundle_product),
    isPinProduct: Boolean(operatorPayload.is_pin_product),
  };
}

function getOperatorDetectionMinDigits(countryCode: string): number {
  return minOperatorDetectionDigits[String(countryCode ?? '').trim().toUpperCase()] ?? 6;
}

function getOperatorFamilyKey(name: string): string {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\b(data|bundle|bundles|top[\s-]?up|airtime)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferOperatorFromPrefix(
  countryCode: string,
  normalizedNumber: string,
  operators: AirtimeOperator[],
): AirtimeOperator | null {
  const config = provisionalOperatorPrefixMap[String(countryCode ?? '').trim().toUpperCase()];
  if (!config?.length) {
    return null;
  }

  const normalizedDigits = String(normalizedNumber ?? '').replace(/\D/g, '');
  if (normalizedDigits.length < 3) {
    return null;
  }

  const matchedRule = config.find((rule) =>
    rule.prefixes.some((prefix) => normalizedDigits.startsWith(prefix)),
  );

  if (!matchedRule) {
    return null;
  }

  return (
    operators.find((operator) => {
      const name = operator.name.trim().toLowerCase();
      return matchedRule.keywords.some((keyword) => name.includes(keyword));
    }) ?? null
  );
}

export function AirtimeRechargeScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const preset = (route?.params?.preset ?? null) as RechargePreset | null;
  const [countries, setCountries] = useState<AirtimeCountry[]>([]);
  const [selectedCountryCode, setSelectedCountryCode] = useState('BD');
  const [isLoadingCountries, setIsLoadingCountries] = useState(true);
  const [countriesError, setCountriesError] = useState<string | null>(null);
  const [isCountryPickerOpen, setIsCountryPickerOpen] = useState(false);
  const [countryPickerQuery, setCountryPickerQuery] = useState('');
  const [operators, setOperators] = useState<AirtimeOperator[]>([]);
  const [selectedOperator, setSelectedOperator] = useState<AirtimeOperator | null>(null);
  const [autoDetectedOperator, setAutoDetectedOperator] = useState<AirtimeOperator | null>(null);
  const [isLoadingOperators, setIsLoadingOperators] = useState(true);
  const [isDetectingOperator, setIsDetectingOperator] = useState(false);
  const [operatorsError, setOperatorsError] = useState<string | null>(null);
  const [operatorDetectionHint, setOperatorDetectionHint] = useState<string | null>(null);
  const [operatorSearch, setOperatorSearch] = useState('');
  const [selectedAmount, setSelectedAmount] = useState('100');
  const [customAmount, setCustomAmount] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [pin, setPin] = useState('');
  const [isPresetApplied, setIsPresetApplied] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const activeCurrency = getActiveCurrency();
  const airtimeIdempotencyKeyRef = useRef(`airtime-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const operatorDetectionCacheRef = useRef<Record<string, OperatorDetectionCacheEntry>>({});
  const walletBalance = formatCurrencyAmount(session?.user?.balance ?? 0, activeCurrency);
  const amountOptions = useMemo(() => {
    const toValid = (list: number[]) =>
      list.filter((value) => Number.isFinite(value) && value > 0).slice(0, 8);
    const operatorSuggested = toValid(selectedOperator?.suggestedAmounts ?? []);
    if (operatorSuggested.length) return operatorSuggested.map((value) => String(value));
    const operatorFixed = toValid(selectedOperator?.fixedAmounts ?? []);
    if (operatorFixed.length) return operatorFixed.map((value) => String(value));
    return fallbackQuickAmounts;
  }, [selectedOperator]);
  const fixedAmountDetails = useMemo(
    () =>
      (selectedOperator?.fixedAmountDetails ?? [])
        .filter((item) => Number.isFinite(item.amount) && item.amount > 0)
        .slice(0, 12),
    [selectedOperator],
  );
  const usesFixedPlanCards = Boolean(
    selectedOperator && (selectedOperator.isDataProduct || selectedOperator.isBundleProduct) && fixedAmountDetails.length,
  );
  const selectedFixedPlan = useMemo(() => {
    const activeAmount = Number((customAmount || selectedAmount || '0').replace(',', '')) || 0;
    return fixedAmountDetails.find((item) => Math.abs(item.amount - activeAmount) < 0.01) ?? null;
  }, [customAmount, fixedAmountDetails, selectedAmount]);
  const amountValue = Number((customAmount || selectedAmount || '0').replace(',', '')) || 0;
  const fee = 0.2;
  const canSubmit =
    Boolean(mobileNumber.trim()) &&
    amountValue > 0 &&
    Boolean(pin.trim()) &&
    Boolean(selectedCountryCode) &&
    Boolean(selectedOperator?.id);
  const selectedCountry = useMemo(
    () => countries.find((country) => country.iso_name === selectedCountryCode) ?? null,
    [countries, selectedCountryCode],
  );
  const filteredCountries = useMemo(() => {
    const query = countryPickerQuery.trim().toLowerCase();

    if (!query) {
      return countries;
    }

    return countries.filter((country) => {
      const dialCode = String(country.calling_code ?? '').trim();

      return (
        country.name.toLowerCase().includes(query) ||
        country.iso_name.toLowerCase().includes(query) ||
        dialCode.includes(query.replace('+', ''))
      );
    });
  }, [countries, countryPickerQuery]);
  const filteredOperators = useMemo(() => {
    const query = operatorSearch.trim().toLowerCase();
    if (!query) return operators;

    return operators.filter((operator) => operator.name.toLowerCase().includes(query));
  }, [operators, operatorSearch]);
  const normalizedMobileNumber = useMemo(
    () => normalizePhoneNumberInput(mobileNumber, selectedCountry?.calling_code),
    [mobileNumber, selectedCountry?.calling_code],
  );
  const detectionMinDigits = useMemo(
    () => getOperatorDetectionMinDigits(selectedCountryCode),
    [selectedCountryCode],
  );
  const canAttemptOperatorDetection =
    Boolean(selectedCountryCode) && normalizedMobileNumber.length >= detectionMinDigits;
  const visibleOperators = useMemo(() => {
    if (autoDetectedOperator) {
      const familyKey = getOperatorFamilyKey(autoDetectedOperator.name);
      const familyOperators = filteredOperators
        .filter((operator) => getOperatorFamilyKey(operator.name) === familyKey)
        .sort((a, b) => {
          if (a.isDataProduct === b.isDataProduct) return a.name.localeCompare(b.name);
          return a.isDataProduct ? 1 : -1;
        });

      return familyOperators.length ? familyOperators : [autoDetectedOperator];
    }

    if (!canAttemptOperatorDetection) {
      return [];
    }

    return filteredOperators;
  }, [autoDetectedOperator, canAttemptOperatorDetection, filteredOperators]);
  const provisionalOperator = useMemo(
    () => inferOperatorFromPrefix(selectedCountryCode, normalizedMobileNumber, operators),
    [normalizedMobileNumber, operators, selectedCountryCode],
  );

  useEffect(() => {
    setIsPresetApplied(false);
  }, [preset?.seed]);

  useEffect(() => {
    if (!preset || isPresetApplied) return;
    if (preset.countryCode?.trim()) {
      setSelectedCountryCode(preset.countryCode.trim().toUpperCase());
    }
    if (preset.phoneNumber?.trim()) {
      setMobileNumber(preset.phoneNumber.trim());
    }
    if (Number(preset.amount) > 0) {
      setCustomAmount('');
      setSelectedAmount(String(Number(preset.amount)));
    }
    setPin('');
    setIsPresetApplied(true);
  }, [isPresetApplied, preset]);

  useEffect(() => {
    if (!preset) return;
    if (!operators.length) return;
    const preferredById =
      Number(preset.operatorId) > 0
        ? operators.find((operator) => operator.id === Number(preset.operatorId))
        : null;
    const preferredByName = preset.operatorName?.trim()
      ? operators.find(
          (operator) =>
            operator.name.trim().toLowerCase() === preset.operatorName?.trim().toLowerCase(),
        )
      : null;
    const preferred = preferredById ?? preferredByName;
    if (preferred) {
      setSelectedOperator(preferred);
    }
  }, [operators, preset]);

  useEffect(() => {
    let active = true;

    const loadCountries = async () => {
      try {
        setIsLoadingCountries(true);
        setCountriesError(null);
        const response = await userService.getAirtimeCountries();
        const rows = Array.isArray(response?.countries) ? response.countries : [];
        const mapped: AirtimeCountry[] = rows
          .filter((row: any) => String(row?.iso_name || '').trim() && String(row?.name || '').trim())
          .map((row: any) => ({
            iso_name: String(row.iso_name).trim().toUpperCase(),
            name: String(row.name).trim(),
            calling_code: String(row.calling_codes?.[0] ?? '').trim() || null,
            currency_code: String(row.currency_code ?? '').trim().toUpperCase() || null,
          }))
          .sort((a, b) => a.name.localeCompare(b.name));

        if (!active) return;
        setCountries(mapped);
        const preferredFromSession = String(session?.user?.country_code ?? '')
          .trim()
          .toUpperCase();
        const preferred =
          mapped.find((country) => country.iso_name === preferredFromSession) ??
          mapped.find((country) => country.iso_name === 'BD') ??
          mapped[0] ??
          null;
        if (preferred) {
          setSelectedCountryCode(preferred.iso_name);
        }
      } catch (error: any) {
        if (!active) return;
        setCountries([]);
        setCountriesError(extractApiErrorMessage(error, 'Failed to load countries.'));
      } finally {
        if (active) {
          setIsLoadingCountries(false);
        }
      }
    };

    void loadCountries();
    return () => {
      active = false;
    };
  }, [session?.user?.country_code]);

  useEffect(() => {
    if (customAmount.trim()) return;
    if (!amountOptions.length) return;
    if (!amountOptions.includes(selectedAmount)) {
      setSelectedAmount(amountOptions[0]);
    }
  }, [amountOptions, customAmount, selectedAmount]);

  useEffect(() => {
    if (!selectedCountryCode) return;
    let active = true;

    const loadOperators = async () => {
      try {
        setIsLoadingOperators(true);
        setOperatorsError(null);
        setOperators([]);
        setAutoDetectedOperator(null);
        setOperatorDetectionHint(null);
        setOperatorSearch('');
        setSelectedOperator(null);
        const response = await userService.getAirtimeOperatorsByCountry(selectedCountryCode);
        const rows = Array.isArray(response?.operators) ? response.operators : [];
        const mapped: AirtimeOperator[] = rows
          .filter((row: any) => Number.isFinite(Number(row?.id)) && String(row?.name || '').trim())
          .map((row: any, idx: number) => ({
            id: Number(row.id),
            name: String(row.name).trim(),
            color: operatorColors[idx % operatorColors.length],
            suggestedAmounts: Array.isArray(row?.suggested_amounts)
              ? row.suggested_amounts
                  .map((value: any) => Number(value))
                  .filter((value: number) => Number.isFinite(value) && value > 0)
              : [],
            fixedAmounts: Array.isArray(row?.fixed_amounts)
              ? row.fixed_amounts
                  .map((value: any) => Number(value))
                  .filter((value: number) => Number.isFinite(value) && value > 0)
              : [],
            fixedAmountDetails: Array.isArray(row?.fixed_amount_details)
              ? row.fixed_amount_details
                  .map((item: any) => ({
                    amount: Number(item?.amount),
                    description: String(item?.description ?? '').trim() || null,
                  }))
                  .filter((item: { amount: number; description: string | null }) => Number.isFinite(item.amount) && item.amount > 0)
              : [],
            logoUrls: Array.isArray(row?.logo_urls)
              ? row.logo_urls
                  .map((value: any) => String(value ?? '').trim())
                  .filter((value: string) => value.length > 0)
              : [],
            isDataProduct: Boolean(row?.is_data_product),
            isBundleProduct: Boolean(row?.is_bundle_product),
            isPinProduct: Boolean(row?.is_pin_product),
          }));

        if (!active) return;
        setOperators(mapped);
      } catch (error: any) {
        if (!active) return;
        setOperators([]);
        setSelectedOperator(null);
        setAutoDetectedOperator(null);
        setOperatorsError(extractApiErrorMessage(error, 'Failed to load operators.'));
      } finally {
        if (active) {
          setIsLoadingOperators(false);
        }
      }
    };

    void loadOperators();
    return () => {
      active = false;
    };
  }, [selectedCountryCode]);

  useEffect(() => {
    if (!selectedCountry?.calling_code) {
      return;
    }

    const normalized = normalizePhoneNumberInput(mobileNumber, selectedCountry.calling_code);

    if (normalized !== mobileNumber) {
      setMobileNumber(normalized);
    }
  }, [mobileNumber, selectedCountry?.calling_code]);

  useEffect(() => {
    if (!selectedCountryCode) {
      return;
    }

    if (!canAttemptOperatorDetection) {
      setIsDetectingOperator(false);
      setAutoDetectedOperator(null);
      setOperatorDetectionHint(
        normalizedMobileNumber.length > 0
          ? `Enter ${detectionMinDigits} digits to detect the correct operator automatically.`
          : 'Enter a mobile number to load the matching operator.',
      );
      setSelectedOperator((current) =>
        current && operators.some((operator) => operator.id === current.id) ? current : null,
      );
      return;
    }

    const cacheKey = `${selectedCountryCode}:${normalizedMobileNumber}`;
    const cachedDetection = operatorDetectionCacheRef.current[cacheKey];
    if (cachedDetection) {
      setAutoDetectedOperator(cachedDetection.operator);
      setSelectedOperator(cachedDetection.operator);
      setOperatorDetectionHint(
        cachedDetection.operator
          ? 'Matched operator from this mobile number.'
          : cachedDetection.message || 'Operator could not be detected. Select it manually.',
      );
      setIsDetectingOperator(false);
      return;
    }

    if (provisionalOperator) {
      setAutoDetectedOperator(provisionalOperator);
      setSelectedOperator(provisionalOperator);
      setOperatorDetectionHint('Provisional operator matched instantly. Verifying...');
    }

    const previousDetection = (Object.values(
      operatorDetectionCacheRef.current,
    ) as OperatorDetectionCacheEntry[]).find(
      (entry) =>
        entry.countryCode === selectedCountryCode &&
        entry.operator &&
        normalizedMobileNumber.startsWith(entry.phoneNumber),
    );

    if (previousDetection?.operator) {
      setAutoDetectedOperator(previousDetection.operator);
      setSelectedOperator(previousDetection.operator);
      setOperatorDetectionHint('Matched operator from this mobile number.');
    }

    let active = true;
    const timeout = setTimeout(async () => {
      try {
        setIsDetectingOperator(true);
        if (!previousDetection?.operator && !provisionalOperator) {
          setOperatorDetectionHint('Detecting operator from the entered number...');
        }
        const response = await userService.detectAirtimeOperator({
          country_code: selectedCountryCode,
          phone_number: normalizedMobileNumber,
          calling_code: selectedCountry?.calling_code ?? undefined,
        });

        if (!active) return;

        const matchedOperator =
          response?.matched && response?.operator
            ? mapOperatorPayloadToUiOperator(response.operator, operators)
            : null;

        if (matchedOperator?.id) {
          operatorDetectionCacheRef.current[cacheKey] = {
            countryCode: selectedCountryCode,
            phoneNumber: normalizedMobileNumber,
            operator: matchedOperator,
            message: 'Matched operator from this mobile number.',
          };
          setAutoDetectedOperator(matchedOperator);
          setSelectedOperator(matchedOperator);
          setOperatorDetectionHint('Matched operator from this mobile number.');
          return;
        }

        operatorDetectionCacheRef.current[cacheKey] = {
          countryCode: selectedCountryCode,
          phoneNumber: normalizedMobileNumber,
          operator: null,
          message:
            String(response?.message ?? '').trim() || 'Operator could not be detected. Select it manually.',
        };
        setAutoDetectedOperator(null);
        setOperatorDetectionHint(
          String(response?.message ?? '').trim() || 'Operator could not be detected. Select it manually.',
        );
        setSelectedOperator((current) =>
          current && operators.some((operator) => operator.id === current.id) ? current : null,
        );
      } catch (error: any) {
        if (!active) return;
        setAutoDetectedOperator(null);
        const message = extractApiErrorMessage(
          error,
          'Operator could not be detected. Select it manually.',
        );
        operatorDetectionCacheRef.current[cacheKey] = {
          countryCode: selectedCountryCode,
          phoneNumber: normalizedMobileNumber,
          operator: null,
          message,
        };
        setOperatorDetectionHint(message);
      } finally {
        if (active) {
          setIsDetectingOperator(false);
        }
      }
    }, 120);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [
    canAttemptOperatorDetection,
    detectionMinDigits,
    normalizedMobileNumber,
    operators,
    provisionalOperator,
    selectedCountry?.calling_code,
    selectedCountryCode,
  ]);

  const selectedDialCode = selectedCountry?.calling_code ? `+${selectedCountry.calling_code}` : '--';
  const selectedCountryMeta = selectedCountry
    ? `${selectedCountry.name}${selectedCountry.currency_code ? ` | ${selectedCountry.currency_code}` : ''}`
    : 'Choose the destination country';

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Recharge"
        subtitle="Top up any mobile number"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable
            style={styles.iconButton}
            onPress={() => navigation.navigate('AirtimeRechargeHistoryScreen')}
          >
            <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>Wallet Balance</Text>
              <Text style={styles.heroValue}>{walletBalance}</Text>
              <Text style={styles.heroCaption}>Instant recharge in seconds</Text>
            </View>
            <View style={styles.heroIcon}>
              <AppIcon ionicon="phone-portrait-outline" size={20} color={colors.white} />
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Phone Number</Text>
          <Input
            label="Mobile Number"
            placeholder="Enter mobile number"
            keyboardType="phone-pad"
            inputMode="tel"
            value={mobileNumber}
            onChangeText={(value) => setMobileNumber(value.replace(/\D/g, ''))}
            leftAdornment={
              <Pressable
                style={[
                  styles.countryPickerTrigger,
                  (isLoadingCountries || !countries.length) && styles.countryPickerTriggerDisabled,
                ]}
                disabled={isLoadingCountries || !countries.length}
                onPress={() => setIsCountryPickerOpen(true)}
              >
                <Text style={styles.countryPickerFlag}>{getCountryFlagEmoji(selectedCountryCode)}</Text>
                <Text style={styles.countryPickerText}>{selectedDialCode}</Text>
                <AppIcon ionicon="chevron-down" size={16} color={colors.body} />
              </Pressable>
            }
            helperText={selectedCountryMeta}
          />
          {isLoadingCountries ? <Text style={styles.countryInlineHint}>Loading countries...</Text> : null}
          {countriesError ? <Text style={styles.errorText}>{countriesError}</Text> : null}
          <Text style={styles.sectionLabel}>Recent</Text>
          <View style={styles.chipRow}>
            {recentNumbers.map((number) => (
              <Chip
                key={number}
                label={number}
                onPress={() =>
                  setMobileNumber(normalizePhoneNumberInput(number, selectedCountry?.calling_code))
                }
              />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Operator</Text>
          {isLoadingOperators ? <Text style={styles.sectionLabel}>Loading operators...</Text> : null}
          {operatorsError ? <Text style={styles.errorText}>{operatorsError}</Text> : null}
          {!isLoadingOperators && !operatorsError && !autoDetectedOperator && canAttemptOperatorDetection ? (
            <Input
              label="Search Operator"
              placeholder="Operator name"
              value={operatorSearch}
              onChangeText={setOperatorSearch}
            />
          ) : null}
          {!isLoadingOperators && !operatorsError && operatorDetectionHint ? (
            <Text
              style={[
                styles.operatorSearchMeta,
                autoDetectedOperator && styles.operatorDetectionSuccess,
                !autoDetectedOperator && canAttemptOperatorDetection && styles.operatorDetectionManual,
              ]}
            >
              {isDetectingOperator ? 'Detecting operator...' : operatorDetectionHint}
            </Text>
          ) : null}
          {!isLoadingOperators && !operatorsError && canAttemptOperatorDetection ? (
            <Text style={styles.operatorSearchMeta}>
              Showing {visibleOperators.length} of {operators.length} operators
            </Text>
          ) : null}
          <View style={styles.operatorGrid}>
            {isDetectingOperator && !visibleOperators.length ? (
              <View style={styles.operatorSkeletonCard}>
                <View style={styles.operatorSkeletonIcon} />
                <View style={styles.operatorSkeletonLinePrimary} />
                <View style={styles.operatorSkeletonLineSecondary} />
              </View>
            ) : null}
            {visibleOperators.map((operator) => {
              const isSelected = operator.id === selectedOperator?.id;
              return (
                <Pressable
                  key={operator.id}
                  style={[styles.operatorCard, isSelected && styles.operatorCardActive]}
                  onPress={() => setSelectedOperator(operator)}
                >
                  {operator.isDataProduct || operator.isBundleProduct ? (
                    <View
                      style={[
                        styles.operatorProductBadge,
                        operator.isDataProduct && styles.operatorProductBadgeData,
                      ]}
                    >
                      <Text style={styles.operatorProductBadgeText}>
                        {operator.isDataProduct ? 'DATA' : 'BUNDLE'}
                      </Text>
                    </View>
                  ) : null}
                  {isSelected ? (
                    <View style={styles.operatorSelectedBadge}>
                      <AppIcon ionicon="checkmark" size={12} color={colors.white} />
                    </View>
                  ) : null}
                  <View
                    style={[
                      styles.operatorIcon,
                      { backgroundColor: `${operator.color}1A`, borderColor: operator.color },
                    ]}
                  >
                    {operator.logoUrls[0] ? (
                      <Image
                        source={{ uri: operator.logoUrls[0] }}
                        style={styles.operatorLogo}
                        resizeMode="contain"
                      />
                    ) : (
                      <AppIcon ionicon="cellular" size={18} color={operator.color} />
                    )}
                  </View>
                  <Text style={styles.operatorName} numberOfLines={2}>
                    {operator.name}
                  </Text>
                  <Text style={styles.operatorMeta} numberOfLines={1}>
                    {operator.isDataProduct
                      ? 'Data bundle'
                      : operator.isBundleProduct
                        ? 'Bundle recharge'
                        : operator.fixedAmounts.length
                      ? `${operator.fixedAmounts.length} fixed bundles`
                      : operator.suggestedAmounts.length
                        ? 'Flexible top-up'
                        : 'Instant recharge'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {!isLoadingOperators && !operatorsError && !canAttemptOperatorDetection ? (
            <Text style={styles.emptyHint}>Enter the mobile number first to load the matching operator.</Text>
          ) : null}
          {!isLoadingOperators && !operatorsError && canAttemptOperatorDetection && !visibleOperators.length ? (
            <Text style={styles.emptyHint}>No operator matches your search.</Text>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Select Amount</Text>
          {usesFixedPlanCards ? (
            <>
              <View style={styles.bundlePlanGrid}>
                {fixedAmountDetails.map((item) => {
                  const amountKey = String(item.amount);
                  const selected = selectedAmount === amountKey;

                  return (
                    <Pressable
                      key={`${selectedOperator?.id}-${amountKey}`}
                      style={[styles.bundlePlanCard, selected && styles.bundlePlanCardActive]}
                      onPress={() => {
                        setSelectedAmount(amountKey);
                        setCustomAmount('');
                      }}
                    >
                      <Text style={[styles.bundlePlanAmount, selected && styles.bundlePlanAmountActive]}>
                        {formatCurrencyAmount(item.amount, activeCurrency)}
                      </Text>
                      <Text
                        style={[styles.bundlePlanDescription, selected && styles.bundlePlanDescriptionActive]}
                        numberOfLines={2}
                      >
                        {item.description ?? 'Fixed bundle'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {selectedFixedPlan?.description ? (
                <Text style={styles.bundlePlanHint}>
                  Selected plan: {selectedFixedPlan.description}
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <View style={styles.chipRow}>
                {amountOptions.map((amount) => (
                  <Chip
                    key={amount}
                    label={formatCurrencyAmount(amount, activeCurrency)}
                    selected={selectedAmount === amount}
                    onPress={() => {
                      setSelectedAmount(amount);
                      setCustomAmount('');
                    }}
                  />
                ))}
              </View>
              <Input
                label="Custom Amount"
                placeholder="Enter amount"
                keyboardType="numeric"
                value={customAmount}
                onChangeText={(value) => {
                  setCustomAmount(value);
                  if (value) setSelectedAmount('');
                }}
              />
            </>
          )}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Summary</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Operator</Text>
            <Text style={styles.summaryValue}>{selectedOperator?.name ?? '-'}</Text>
          </View>
          {selectedFixedPlan?.description ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Plan</Text>
              <Text style={styles.summaryValue}>{selectedFixedPlan.description}</Text>
            </View>
          ) : null}
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Country</Text>
            <Text style={styles.summaryValue}>{selectedCountry?.name ?? '-'}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Amount</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(amountValue, activeCurrency)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(fee, activeCurrency)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Total</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(amountValue + fee, activeCurrency)}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Enter PIN</Text>
          <Input
            label="Transaction PIN"
            placeholder="Enter your PIN"
            secureTextEntry
            keyboardType="numeric"
            value={pin}
            onChangeText={setPin}
          />
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <Button
          label={isSubmitting ? 'Processing...' : 'Recharge Now'}
          disabled={!canSubmit || isSubmitting}
          onPress={async () => {
            const normalizedMobileNumber = normalizePhoneNumberInput(
              mobileNumber,
              selectedCountry?.calling_code,
            );

            if (!normalizedMobileNumber.trim()) {
              setSubmitError('Enter a valid mobile number.');
              return;
            }
            if (amountValue <= 0) {
              setSubmitError('Enter a valid amount.');
              return;
            }
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            setIsSubmitting(true);
            setIsSubmitting(false);
            launchTransactionProcessing(navigation, {
              title: 'Submitting Recharge',
              subtitle: 'NyZen is verifying the operator and securing your recharge request.',
              accent: colors.primary,
              steps: ['Verifying operator', 'Authorizing debit', 'Submitting recharge'],
              minDurationMs: 1800,
              execute: async () => {
                const idempotencyKey = airtimeIdempotencyKeyRef.current;
                const response = await userService.createAirtimeTopup(
                  {
                    country_code: selectedCountryCode,
                    phone_number: normalizedMobileNumber.trim(),
                    operator_id: Number(selectedOperator?.id),
                    operator_name: selectedOperator?.name ?? undefined,
                    amount: amountValue,
                    pin: pin.trim(),
                  },
                  idempotencyKey,
                );
                const wallet = response?.wallet ?? {};
                const billPayment = wallet?.bill_payment ?? {};
                const transaction = wallet?.transaction ?? {};
                const newBalance = wallet?.new_balance;

                if (typeof newBalance === 'number' && session?.user) {
                  await updateSession({
                    user: {
                      ...session.user,
                      balance: newBalance,
                    },
                  });
                }

                return {
                  nextScreen: 'AirtimeRechargeSuccessScreen',
                  nextParams: {
                    amount: billPayment.amount ?? amountValue,
                    charge: billPayment.fee ?? fee,
                    total_amount: billPayment.amount ?? amountValue,
                    final_amount: billPayment.net_amount ?? amountValue,
                    trx: transaction.reference ?? billPayment.bill_payment_id,
                    status: billPayment.status ?? 'COMPLETED',
                    created_at:
                      billPayment.created_at ?? transaction.created_at ?? new Date().toISOString(),
                    reference: billPayment.account_number ?? normalizedMobileNumber.trim(),
                    recipient: `${selectedDialCode} ${normalizedMobileNumber.trim()}`.trim(),
                    new_balance: newBalance,
                    new_balance_currency:
                      wallet?.new_balance_currency ?? response?.airtime?.wallet_currency ?? activeCurrency,
                    method: selectedOperator?.name ?? 'Airtime',
                    transactionType: 'Airtime',
                    verificationHash: response?.receipt?.verification_hash,
                    countryCode: selectedCountryCode,
                    providerStatus: response?.airtime?.provider_status ?? billPayment.status ?? null,
                    providerTransactionId:
                      response?.airtime?.provider_transaction_id ?? billPayment.provider_transaction_id ?? null,
                    operatorTransactionId:
                      response?.airtime?.operator_transaction_id ?? billPayment.operator_transaction_id ?? null,
                    walletAmount: response?.airtime?.wallet_amount ?? billPayment.amount ?? amountValue,
                    walletCurrency: response?.airtime?.wallet_currency ?? activeCurrency,
                    requestedAmount:
                      response?.airtime?.requested_amount ?? billPayment.amount ?? amountValue,
                    requestedCurrency:
                      response?.airtime?.requested_currency ?? activeCurrency,
                    deliveredAmount: response?.airtime?.delivered_amount ?? null,
                    deliveredCurrency: response?.airtime?.delivered_currency ?? null,
                    providerRequestMode: response?.airtime?.provider_request_mode ?? null,
                  },
                };
              },
            });
          }}
        />
      </ScrollView>

      <Modal
        transparent
        visible={isCountryPickerOpen}
        animationType="fade"
        onRequestClose={() => setIsCountryPickerOpen(false)}
      >
        <Pressable style={styles.countryPickerOverlay} onPress={() => setIsCountryPickerOpen(false)}>
          <Pressable style={styles.countryPickerSheet}>
            <View style={styles.countryPickerHandle} />
            <View style={styles.countryPickerHeader}>
              <Text style={styles.countryPickerTitle}>Select Country</Text>
              <Pressable onPress={() => setIsCountryPickerOpen(false)}>
                <AppIcon ionicon="close" size={20} color={colors.body} />
              </Pressable>
            </View>
            <Input
              label="Search Country"
              placeholder="Country, code, or dial code"
              value={countryPickerQuery}
              onChangeText={setCountryPickerQuery}
              dense
            />
            <ScrollView showsVerticalScrollIndicator={false}>
              {filteredCountries.map((country) => {
                const isSelected = country.iso_name === selectedCountryCode;
                return (
                  <Pressable
                    key={country.iso_name}
                    style={[styles.countryOptionRow, isSelected && styles.countryOptionRowActive]}
                    onPress={() => {
                      setSelectedCountryCode(country.iso_name);
                      setCountryPickerQuery('');
                      setIsCountryPickerOpen(false);
                    }}
                  >
                    <View style={styles.countryOptionLeft}>
                      <Text style={styles.countryOptionFlag}>
                        {getCountryFlagEmoji(country.iso_name)}
                      </Text>
                      <View style={styles.countryOptionCopy}>
                        <Text style={styles.countryOptionName}>{country.name}</Text>
                        <Text style={styles.countryOptionMeta}>
                          {country.iso_name}
                          {country.calling_code ? ` | +${country.calling_code}` : ''}
                          {country.currency_code ? ` | ${country.currency_code}` : ''}
                        </Text>
                      </View>
                    </View>
                    {isSelected ? (
                      <AppIcon ionicon="checkmark-circle" size={18} color={colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
              {!isLoadingCountries && !countriesError && !filteredCountries.length ? (
                <Text style={styles.emptyHint}>No country matches your search.</Text>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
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
      borderRadius: 20,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.white,
    },
    heroCaption: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: 'rgba(255,255,255,0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    sectionLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.body,
      marginTop: spacing.s,
      marginBottom: spacing.s,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    bundlePlanGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    bundlePlanCard: {
      width: '48%',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 18,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.white,
      minHeight: 88,
      justifyContent: 'space-between',
    },
    bundlePlanCardActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    bundlePlanAmount: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    bundlePlanAmountActive: {
      color: colors.primary,
    },
    bundlePlanDescription: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 17,
      color: colors.body,
    },
    bundlePlanDescriptionActive: {
      color: colors.primaryDark,
      fontFamily: fonts.bold,
    },
    bundlePlanHint: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    operatorGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    operatorCard: {
      position: 'relative',
      width: '48%',
      minHeight: 136,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 18,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.white,
      alignItems: 'center',
      justifyContent: 'center',
      ...shadows.soft,
    },
    operatorCardActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    operatorProductBadge: {
      position: 'absolute',
      top: 10,
      left: 10,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: isDark ? colors.primarySoft : '#F4F9F9',
      borderWidth: 1,
      borderColor: isDark ? colors.border : '#D9ECE9',
    },
    operatorProductBadgeData: {
      backgroundColor: isDark ? '#183B3A' : '#E8FFF7',
      borderColor: isDark ? colors.success : '#9BE3C5',
    },
    operatorProductBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.text,
    },
    operatorSkeletonCard: {
      width: '48%',
      minHeight: 136,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 18,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.white,
      alignItems: 'center',
      justifyContent: 'center',
    },
    operatorSkeletonIcon: {
      width: 52,
      height: 52,
      borderRadius: 16,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      marginBottom: spacing.s,
    },
    operatorSkeletonLinePrimary: {
      width: '72%',
      height: 12,
      borderRadius: 999,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      marginBottom: spacing.xs,
    },
    operatorSkeletonLineSecondary: {
      width: '54%',
      height: 10,
      borderRadius: 999,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    operatorSelectedBadge: {
      position: 'absolute',
      top: 10,
      right: 10,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    operatorIcon: {
      width: 52,
      height: 52,
      borderRadius: 16,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.s,
      overflow: 'hidden',
      backgroundColor: colors.white,
    },
    operatorLogo: {
      width: 30,
      height: 30,
    },
    operatorName: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
      textAlign: 'center',
      minHeight: 34,
    },
    operatorMeta: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      textAlign: 'center',
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    countryInlineHint: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginTop: spacing.xs,
    },
    countryPickerTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingRight: spacing.s,
      marginRight: spacing.xs,
      borderRightWidth: 1,
      borderRightColor: isDark ? colors.border : colors.borderLight,
    },
    countryPickerTriggerDisabled: {
      opacity: 0.55,
    },
    countryPickerFlag: {
      fontSize: 16,
    },
    countryPickerText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    countryPickerOverlay: {
      flex: 1,
      backgroundColor: colors.backdrop,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.m,
    },
    countryPickerSheet: {
      width: '100%',
      maxWidth: 380,
      maxHeight: '78%',
      backgroundColor: colors.surface,
      borderRadius: 24,
      padding: spacing.m,
    },
    countryPickerHandle: {
      width: 44,
      height: 4,
      borderRadius: 999,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: spacing.s,
    },
    countryPickerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    countryPickerTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    countryOptionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.s + 2,
      paddingHorizontal: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    countryOptionRowActive: {
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      borderRadius: 16,
      borderBottomColor: 'transparent',
    },
    countryOptionLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      flex: 1,
      paddingRight: spacing.s,
    },
    countryOptionCopy: {
      flex: 1,
    },
    countryOptionFlag: {
      fontSize: 20,
    },
    countryOptionName: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    countryOptionMeta: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    operatorSearchMeta: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      marginBottom: spacing.s,
    },
    operatorDetectionSuccess: {
      color: colors.success,
      fontFamily: fonts.bold,
    },
    operatorDetectionManual: {
      color: colors.warning,
    },
    emptyHint: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.muted,
      marginTop: spacing.s,
    },
  });

