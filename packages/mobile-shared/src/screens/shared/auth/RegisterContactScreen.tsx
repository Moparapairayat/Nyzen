import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, radius, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { CountryPickerModal } from './CountryPickerModal';
import { userImages } from '../../../media/userImages';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { detectCountryCodeByGps } from '../../../services/locationCountry';
import type { Country } from '../../../services/ui/types';
import { useTheme } from '../../../hooks/useTheme';
import { registrationResumeStore } from '../../../services/registrationResumeStore';
import { buildCountryList, getCountryFlag, getPreferredCountry } from '../../../data/countryDirectory';

type Params = {
  firstName: string;
  lastName: string;
  username?: string;
  email: string;
  password: string;
  registrationOtpToken: string;
  initialCountryDialCode?: string;
  initialMobileNumber?: string;
};

type PinPolicy = {
  minLength: number;
  maxLength: number;
};

const DEFAULT_PIN_POLICY: PinPolicy = {
  minLength: 6,
  maxLength: 6,
};

function getErrorMessage(error: unknown, fallback = 'Failed to create account. Please try again.') {
  const maybe = error as any;
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

export function RegisterContactScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    firstName,
    lastName,
    username,
    email,
    password,
    registrationOtpToken,
    initialCountryDialCode,
    initialMobileNumber,
  } = (route.params ?? {}) as Params;

  const [country, setCountry] = useState<Country | null>(null);
  const [countries, setCountries] = useState<Country[]>([]);
  const [mobile, setMobile] = useState(() => {
    const seed = (initialMobileNumber ?? '').replace(/[^\d]/g, '').slice(0, 15);
    return seed;
  });
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const [error, setError] = useState('');
  const [needsReverify, setNeedsReverify] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingCountries, setIsLoadingCountries] = useState(false);
  const [isCheckingMobile, setIsCheckingMobile] = useState(false);
  const [isMobileAvailable, setIsMobileAvailable] = useState<boolean | null>(null);
  const [mobileHelper, setMobileHelper] = useState('');
  const [pinPolicy, setPinPolicy] = useState<PinPolicy>(DEFAULT_PIN_POLICY);
  const defaultCountries = useMemo(() => buildCountryList(), []);
  const countryManuallySelectedRef = useRef(false);
  const submitInFlightRef = useRef(false);
  const expectedMobileDigits = useMemo(() => {
    const raw = Number(country?.mobile_number_digit ?? 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }, [country?.mobile_number_digit]);
  const mobileDigitsCount = mobile.replace(/\D/g, '').length;

  const applyGpsCountryIfAvailable = async (list: Country[]) => {
    if (!list.length) return;
    if (countryManuallySelectedRef.current) return;
    if (String(initialCountryDialCode ?? '').trim()) return;

    const gpsCountryCode = await detectCountryCodeByGps();
    if (!gpsCountryCode || countryManuallySelectedRef.current) return;

    const matched = list.find((item) => String(item.code ?? '').trim().toUpperCase() === gpsCountryCode);
    if (!matched) return;

    setCountry((prev) => {
      if (countryManuallySelectedRef.current) return prev;
      if (prev && String(prev.code ?? '').trim().toUpperCase() === gpsCountryCode) return prev;
      return matched;
    });
  };

  useEffect(() => {
    let active = true;
    const loadCountries = async () => {
      setIsLoadingCountries(true);
      try {
        const response = await authService.getCountries();
        const apiCountries = Array.isArray(response?.countries) ? response.countries : [];
        const loaded = buildCountryList(apiCountries, { includeSeed: false });
        const source = loaded.length ? loaded : defaultCountries;
        if (!active) return;
        const desiredDial = (initialCountryDialCode ?? '').trim();
        setCountries(source);
        const desired = getPreferredCountry(source, {
          initialDialCode: desiredDial,
          fallbackCountryCode: 'BD',
          preferDeviceCountry: true,
        });
        setCountry(
          (prev) =>
            prev ??
            desired ??
            source[0] ??
            null,
        );
        void (async () => {
          if (!active) return;
          await applyGpsCountryIfAvailable(source);
        })();
      } catch {
        if (!active) return;
        setCountries(defaultCountries);
        const desiredDial = (initialCountryDialCode ?? '').trim();
        const desired = getPreferredCountry(defaultCountries, {
          initialDialCode: desiredDial,
          fallbackCountryCode: 'BD',
          preferDeviceCountry: true,
        });
        setCountry(
          (prev) =>
            prev ??
            desired ??
            defaultCountries[0] ??
            null,
        );
        void (async () => {
          if (!active) return;
          await applyGpsCountryIfAvailable(defaultCountries);
        })();
      } finally {
        if (active) setIsLoadingCountries(false);
      }
    };
    loadCountries();
    return () => {
      active = false;
    };
  }, [defaultCountries, initialCountryDialCode]);

  useEffect(() => {
    let active = true;

    authService
      .getPinPolicy()
      .then((response) => {
        if (!active) return;
        const minLength = Math.max(4, Math.min(10, Number(response.data?.min_length ?? 6)));
        const maxLength = Math.max(minLength, Math.min(12, Number(response.data?.max_length ?? minLength)));
        setPinPolicy({
          minLength,
          maxLength,
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (expectedMobileDigits <= 0) return;

    setMobile((previous) => {
      const digits = previous.replace(/[^\d]/g, '');
      if (digits.length <= expectedMobileDigits) return digits;
      return digits.slice(0, expectedMobileDigits);
    });
  }, [expectedMobileDigits]);

  useEffect(() => {
    setIsMobileAvailable(null);
    setMobileHelper('');
    setIsCheckingMobile(false);

    const countryCode = String(country?.code ?? '').trim().toUpperCase();
    const mobileDigits = mobile.replace(/\D/g, '');
    if (!countryCode || !mobileDigits) {
      return;
    }

    if (expectedMobileDigits > 0 && mobileDigits.length < expectedMobileDigits) {
      setMobileHelper(`Digits ${mobileDigits.length}/${expectedMobileDigits}`);
      return;
    }

    let active = true;
    setIsCheckingMobile(true);
    const timer = setTimeout(async () => {
      try {
        const response = await authService.checkMobile({
          country_code: countryCode,
          mobile_number: mobileDigits,
        });
        if (!active) return;
        const available = Boolean(response.data?.available);
        const expectedDigits = Number(response.data?.expected_digits ?? 0);

        setIsMobileAvailable(available);
        if (expectedDigits > 0 && mobileDigits.length !== expectedDigits) {
          setMobileHelper(`Use exactly ${expectedDigits} digits for ${country?.name ?? 'this country'}.`);
        } else if (available) {
          setMobileHelper('Mobile number is available.');
        } else {
          setMobileHelper('This mobile number is already in use.');
        }
      } catch (err) {
        if (!active) return;
        setIsMobileAvailable(null);
        setMobileHelper(getErrorMessage(err, 'Unable to verify mobile number right now.'));
      } finally {
        if (active) setIsCheckingMobile(false);
      }
    }, 400);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [country?.code, country?.name, expectedMobileDigits, mobile]);

  const handleCountrySelect = (value: Country) => {
    countryManuallySelectedRef.current = true;
    setCountry(value);
  };

  const pinMinDigits = pinPolicy.minLength;
  const pinMaxDigits = pinPolicy.maxLength;

  const handleMobileChange = (value: string) => {
    const maxDigits = expectedMobileDigits > 0 ? expectedMobileDigits : 15;
    setMobile(value.replace(/[^\d]/g, '').slice(0, maxDigits));
  };

  const handlePinChange = (value: string) => {
    setPin(value.replace(/\D/g, '').slice(0, pinMaxDigits));
  };

  const handlePinConfirmChange = (value: string) => {
    setPinConfirm(value.replace(/\D/g, '').slice(0, pinMaxDigits));
  };

  const handleCreateAccount = async () => {
    if (submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setError('');
    setNeedsReverify(false);
    if (!registrationOtpToken) {
      setError('Email verification is missing. Please verify email again.');
      setNeedsReverify(true);
      submitInFlightRef.current = false;
      return;
    }
    const normalizedUsername = username?.trim().replace(/^@/, '').toLowerCase() || undefined;
    const mobileDigits = mobile.replace(/\D/g, '');
    if (!country?.id || !mobileDigits) {
      setError('Country and mobile number are required.');
      submitInFlightRef.current = false;
      return;
    }
    if (expectedMobileDigits > 0 && mobileDigits.length !== expectedMobileDigits) {
      setError(`Mobile number must be exactly ${expectedMobileDigits} digits for ${country?.name ?? 'this country'}.`);
      submitInFlightRef.current = false;
      return;
    }
    if (isCheckingMobile) {
      setError('Please wait while we verify your mobile number.');
      submitInFlightRef.current = false;
      return;
    }
    try {
      const mobileCheck = await authService.checkMobile({
        country_code: String(country.code ?? '').trim().toUpperCase(),
        mobile_number: mobileDigits,
      });
      if (!mobileCheck.data?.available) {
        setError('This mobile number is already in use.');
        submitInFlightRef.current = false;
        return;
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to verify mobile number right now.'));
      submitInFlightRef.current = false;
      return;
    }
    if (!pin.trim() || !pinConfirm.trim()) {
      setError('Please create and confirm transaction PIN.');
      submitInFlightRef.current = false;
      return;
    }
    if (pin.trim() !== pinConfirm.trim()) {
      setError('Transaction PINs do not match.');
      submitInFlightRef.current = false;
      return;
    }
    if (pin.trim().length < pinMinDigits || pin.trim().length > pinMaxDigits) {
      setError(
        pinMinDigits === pinMaxDigits
          ? `Transaction PIN must be exactly ${pinMinDigits} digits.`
          : `Transaction PIN must be ${pinMinDigits}-${pinMaxDigits} digits.`,
      );
      submitInFlightRef.current = false;
      return;
    }

    setIsSubmitting(true);
    try {
      // Best-effort: persist progress so the user can resume if they leave mid-flow.
      try {
        await authService.updateRegisterDraft({
          registration_otp_token: registrationOtpToken,
          username: normalizedUsername,
          country: country.code,
          mobile_number: mobileDigits,
        });
      } catch {
        // non-blocking
      }
      const registrationResponse = await authService.register({
        first_name: firstName,
        last_name: lastName,
        username: normalizedUsername,
        email,
        password,
        country: country.code,
        country_code: country.code,
        country_dial_code: country.dial_code,
        mobile_number: mobileDigits,
        pin: pin.trim(),
        registration_otp_token: registrationOtpToken,
      });
      await registrationResumeStore.clearForEmail(email);
      navigation.reset({
        index: 0,
        routes: [
          {
            name: 'RegisterSuccessScreen',
            params: {
              registrationSuccess: registrationResponse.data?.registration_success ?? undefined,
            },
          },
        ],
      });
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      if (/registration otp verification token|otp verification is required/i.test(message)) {
        setNeedsReverify(true);
      }
    } finally {
      setIsSubmitting(false);
      submitInFlightRef.current = false;
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Mobile & PIN Setup"
        subtitle="Set your mobile number and transaction PIN."
        logoSource={userImages.logoIcon}
        flatLogo
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Transaction profile</Text>
            <Text style={styles.cardSubtitle}>
              This mobile and PIN will be used for transaction security.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="phone-portrait-outline" size={16} color={colors.primary} />
          </View>
        </View>

        <Text style={styles.sectionLabel}>Mobile number</Text>
        <View style={styles.phoneBlock}>
          <Pressable
            style={styles.countryPill}
            onPress={() => setCountryPickerVisible(true)}
            disabled={isLoadingCountries}
          >
            <Text style={styles.countryEmoji}>{getCountryFlag(country?.code)}</Text>
            <Text style={styles.countryText}>
              {isLoadingCountries ? '...' : country?.dial_code ?? '--'}
            </Text>
            <Ionicons name="chevron-down" size={14} color={colors.muted} />
          </Pressable>
          <TextInput
            style={styles.phoneInput}
            placeholder="Mobile number"
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            value={mobile}
            onChangeText={handleMobileChange}
          />
        </View>
        {expectedMobileDigits > 0 && mobileDigitsCount > 0 ? (
          <View style={styles.mobileCountRow}>
            <Text style={styles.mobileCountText}>
              Digits: {mobileDigitsCount}/{expectedMobileDigits}
            </Text>
          </View>
        ) : null}
        {mobileHelper ? (
          <View style={styles.mobileHintRow}>
            <Ionicons
              name={
                isCheckingMobile
                  ? 'time-outline'
                  : isMobileAvailable === true
                    ? 'checkmark-circle'
                    : isMobileAvailable === false
                      ? 'close-circle'
                      : 'information-circle-outline'
              }
              size={14}
              color={
                isCheckingMobile
                  ? colors.muted
                  : isMobileAvailable === true
                    ? colors.success
                    : isMobileAvailable === false
                      ? colors.danger
                      : colors.muted
              }
            />
            <Text
              style={[
                styles.mobileHintText,
                isMobileAvailable === true
                  ? styles.mobileHintOk
                  : isMobileAvailable === false
                    ? styles.mobileHintError
                    : null,
              ]}
            >
              {mobileHelper}
            </Text>
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>Transaction PIN</Text>
        <Input
          label="Set Transaction PIN"
          placeholder={
            pinMinDigits === pinMaxDigits
              ? `Create a ${pinMinDigits}-digit PIN`
              : `Create a ${pinMinDigits}-${pinMaxDigits} digit PIN`
          }
          secureTextEntry
          keyboardType="numeric"
          value={pin}
          onChangeText={handlePinChange}
          maxLength={pinMaxDigits}
        />
        <Input
          label="Confirm Transaction PIN"
          placeholder="Re-enter your PIN"
          secureTextEntry
          keyboardType="numeric"
          value={pinConfirm}
          onChangeText={handlePinConfirmChange}
          maxLength={pinMaxDigits}
        />
      </Card>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {needsReverify ? (
        <Pressable
          style={styles.reverifyRow}
          onPress={() =>
            navigation.navigate('RegisterOtpScreen', {
              firstName,
              lastName,
              email,
              password,
              resumeStep: 'CONTACT_SET',
              resumeUsername: username,
              resumeCountryDialCode: country?.dial_code,
              resumeMobileNumber: mobile,
            })
          }
        >
          <Ionicons name="refresh" size={16} color={colors.primary} />
          <Text style={styles.reverifyText}>Re-verify email</Text>
        </Pressable>
      ) : null}
      <Button
        label={isSubmitting ? 'Creating account...' : 'Create account'}
        style={styles.primaryAction}
        onPress={handleCreateAccount}
        disabled={isSubmitting}
      />
      <CountryPickerModal
        visible={countryPickerVisible}
        countries={countries}
        selectedCountryId={country?.id}
        colors={colors}
        isLoading={isLoadingCountries}
        onClose={() => setCountryPickerVisible(false)}
        onSelect={handleCountrySelect}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingTop: spacing.l,
    },
    cardHeader: {
      position: 'relative',
      paddingRight: 44,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.m,
      marginBottom: spacing.s,
    },
    cardBadge: {
      position: 'absolute',
      right: 0,
      top: 0,
      width: 34,
      height: 34,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cardTitle: {
      fontSize: 16,
      lineHeight: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cardSubtitle: {
      marginTop: spacing.xs,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    sectionLabel: {
      marginTop: spacing.s,
      marginBottom: spacing.s,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.bold,
      color: colors.muted,
      textTransform: 'uppercase',
      letterSpacing: 1,
    },
    phoneBlock: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    countryPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    countryEmoji: {
      fontSize: 17,
      lineHeight: 20,
    },
    countryText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      lineHeight: 18,
      color: colors.text,
    },
    phoneInput: {
      flex: 1,
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 20,
    },
    mobileHintRow: {
      marginTop: spacing.xs,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    mobileCountRow: {
      marginTop: spacing.xs,
    },
    mobileCountText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.muted,
    },
    mobileHintText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.muted,
    },
    mobileHintOk: {
      color: colors.success,
    },
    mobileHintError: {
      color: colors.danger,
    },
    primaryAction: {
      width: '100%',
      marginTop: spacing.s,
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
    },
    reverifyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.s,
    },
    reverifyText: {
      fontFamily: fonts.bold,
      color: colors.primary,
      fontSize: 13,
      lineHeight: 18,
    },
  });
