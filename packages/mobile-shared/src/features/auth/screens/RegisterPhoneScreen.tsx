import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { authService } from '../../../lib/api/auth';
import type { Country } from '../../../lib/api/types';
import { getCountryFlag } from '../../../lib/data/countryDirectory';
import { AuthButton } from '../components/AuthButton';
import { AuthError } from '../components/AuthBits';
import { CountryPickerModal } from '../components/CountryPickerModal';
import { SignupStep, SignupWhy } from '../components/SignupStep';
import { saveDraft, signup, signupError, useSignupCountries } from '../signupFlow';

type Availability = 'idle' | 'checking' | 'free' | 'taken' | 'error';

/** Sign-up, step 5: the mobile number, checked as it's typed. */
export function RegisterPhoneScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const fromReview = Boolean(route.params?.fromReview);
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { countries, preferred, loading } = useSignupCountries();
  const [country, setCountry] = useState<Country | null>(() => signup.get().country);
  const [mobile, setMobile] = useState(() => signup.get().mobile);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [availability, setAvailability] = useState<Availability>('idle');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!country && preferred) setCountry(preferred);
  }, [country, preferred]);

  const expected = Number(country?.mobile_number_digit ?? 0) > 0 ? Number(country?.mobile_number_digit) : 0;
  const maxDigits = expected || 15;
  const complete = expected ? mobile.length === expected : mobile.length >= 6;

  useEffect(() => {
    setAvailability('idle');
    setMessage('');
    const code = String(country?.code ?? '')
      .trim()
      .toUpperCase();
    if (!code || !complete) return undefined;
    let active = true;
    setAvailability('checking');
    const timer = setTimeout(async () => {
      try {
        const response = await authService.checkMobile({ country_code: code, mobile_number: mobile });
        if (!active) return;
        const serverDigits = Number(response.data?.expected_digits ?? 0);
        if (serverDigits > 0 && mobile.length !== serverDigits) {
          setAvailability('error');
          setMessage(`Numbers in ${country?.name ?? 'this country'} have ${serverDigits} digits.`);
        } else if (response.data?.available) {
          setAvailability('free');
        } else {
          setAvailability('taken');
          setMessage('This number is already linked to a NyZen account.');
        }
      } catch (err) {
        if (!active) return;
        setAvailability('error');
        setMessage(signupError(err, "We couldn't check this number right now."));
      }
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [complete, country?.code, country?.name, mobile]);

  const handleContinue = () => {
    if (availability !== 'free' || !country) return;
    setError('');
    const current = signup.get();
    const number = `${country.code ?? ''}:${mobile}`;
    // Confirmed on WhatsApp already, and not changed since: no need for another code.
    const confirmed = Boolean(current.mobileToken) && current.mobileVerifiedFor === number;
    signup.patch({ country, mobile, ...(confirmed ? {} : { mobileToken: '', mobileVerifiedFor: '' }) });
    saveDraft({ country: String(country.code ?? ''), mobile_number: mobile });
    if (confirmed) {
      navigation.navigate(fromReview ? 'RegisterReviewScreen' : 'RegisterPinScreen');
    } else {
      navigation.navigate('RegisterPhoneOtpScreen', { fromReview });
    }
  };

  const counter = expected ? `${mobile.length}/${expected} digits` : '';
  const borderColor =
    availability === 'taken' || availability === 'error' ? colors.danger : focused ? colors.primary : colors.border;

  return (
    <SignupStep
      step="phone"
      title="Your mobile number"
      subtitle="We'll send a code to it on WhatsApp. Friends can also find you by it."
      footer={
        <AuthButton
          label={fromReview ? 'Save' : 'Continue'}
          onPress={handleContinue}
          loading={availability === 'checking'}
          disabled={availability !== 'free' && availability !== 'checking'}
        />
      }
    >
      <Text style={styles.label}>Mobile number</Text>
      <View style={[styles.phone, { borderColor }]}>
        <Pressable
          style={({ pressed }) => [styles.dial, pressed && styles.pressed]}
          onPress={() => setPickerOpen(true)}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel={`Country code ${country?.dial_code ?? ''}. Change`}
        >
          <Text style={styles.flag}>{getCountryFlag(country?.code)}</Text>
          <Text style={styles.dialText}>{country?.dial_code ?? '+'}</Text>
          <AppIcon name="chevronDown" size={12} color={colors.muted} weight="bold" />
        </Pressable>
        <TextInput
          style={styles.input}
          placeholder="Mobile number"
          placeholderTextColor={colors.muted}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          autoFocus
          value={mobile}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChangeText={(value) => setMobile(value.replace(/\D/g, '').slice(0, maxDigits))}
          onSubmitEditing={handleContinue}
        />
        {availability === 'checking' ? (
          <ActivityIndicator size="small" color={colors.primaryLight} />
        ) : availability === 'free' ? (
          <AppIcon name="checkCircle" size={20} color={colors.success} weight="fill" />
        ) : availability === 'taken' ? (
          <AppIcon name="closeCircle" size={20} color={colors.danger} weight="fill" />
        ) : null}
      </View>
      <View style={styles.meta}>
        <Text style={[styles.metaText, message ? { color: colors.danger } : null]} numberOfLines={2}>
          {message || (availability === 'free' ? 'Looks good.' : 'Enter your number without the country code.')}
        </Text>
        {counter ? <Text style={styles.counter}>{counter}</Text> : null}
      </View>

      <SignupWhy icon="lock">
        Only used for your security and to help people you know send you money. We never share or sell it.
      </SignupWhy>
      <AuthError message={error} />

      <CountryPickerModal
        visible={pickerOpen}
        countries={countries}
        selectedCountryId={country?.id}
        colors={colors}
        isLoading={loading}
        title="Country code"
        onClose={() => setPickerOpen(false)}
        onSelect={(value) => {
          setCountry(value);
          setMobile('');
          signup.patch({ country: value, countryPicked: true });
        }}
      />
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.8,
    },
    label: {
      marginBottom: 6,
      marginLeft: 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    phone: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingLeft: 6,
      paddingRight: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
    },
    dial: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: spacing.s + 2,
      height: 44,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    flag: {
      fontSize: 18,
    },
    dialText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    input: {
      flex: 1,
      minHeight: 52,
      fontSize: 18,
      letterSpacing: 0.5,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    meta: {
      marginTop: 6,
      marginHorizontal: 2,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    metaText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    counter: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
  });
