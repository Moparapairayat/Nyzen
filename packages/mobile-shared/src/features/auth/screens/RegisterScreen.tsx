import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import type { Country } from '../../../lib/api/types';
import { getCountryFlag } from '../../../lib/data/countryDirectory';
import { AuthButton } from '../components/AuthButton';
import { AuthLink } from '../components/AuthBits';
import { CountryPickerModal } from '../components/CountryPickerModal';
import { SignupStep } from '../components/SignupStep';
import { signup, useSignupCountries } from '../signupFlow';

const NEEDS: Array<{ icon: AppIconName; title: string; body: string }> = [
  { icon: 'mail', title: 'Your email and mobile', body: "We'll send a code to your email" },
  { icon: 'shieldCheck', title: 'A photo ID', body: 'Passport, national ID or driving licence' },
  { icon: 'clock', title: 'About 3 minutes', body: 'Stop any time. We save your progress' },
];

/** Sign-up, step 1: where the person lives, and what the next few minutes need. */
export function RegisterScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { countries, preferred, loading } = useSignupCountries();
  const [country, setCountry] = useState<Country | null>(() => signup.get().country);
  const [picked, setPicked] = useState(() => signup.get().countryPicked);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!country && preferred) setCountry(preferred);
  }, [country, preferred]);

  const handleContinue = () => {
    if (!country) return;
    signup.patch({ country, countryPicked: picked });
    const { social, token } = signup.get();
    navigation.navigate(social && token ? 'RegisterPhoneScreen' : 'RegisterEmailScreen');
  };

  return (
    <SignupStep
      step="country"
      title="Open your NyZen account"
      subtitle="A card that works worldwide and money in many currencies, all in one app."
      footer={
        <>
          <AuthButton label="Get started" onPress={handleContinue} disabled={!country} />
          <AuthLink
            prefix="Already have an account?"
            label="Log in"
            onPress={() => navigation.navigate('LoginScreen')}
          />
        </>
      }
    >
      <Text style={styles.label}>Where do you live?</Text>
      <Pressable
        style={({ pressed }) => [styles.country, pressed && styles.pressed]}
        onPress={() => setPickerOpen(true)}
        disabled={loading}
        accessibilityRole="button"
        accessibilityLabel={`Country of residence: ${country?.name ?? 'not chosen'}. Change`}
      >
        <View style={styles.flagTile}>
          <Text style={styles.flag}>{getCountryFlag(country?.code)}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.countryName} numberOfLines={1}>
            {loading && !country ? 'Finding your country…' : (country?.name ?? 'Choose your country')}
          </Text>
          <Text style={styles.countryHint}>Country of residence</Text>
        </View>
        <AppIcon name="chevronDown" size={18} color={colors.muted} weight="bold" />
      </Pressable>

      <Text style={[styles.label, styles.needsLabel]}>What you'll need</Text>
      <View style={styles.needs}>
        {NEEDS.map((item, index) => (
          <View key={item.title} style={[styles.need, index > 0 && styles.needBorder]}>
            <View style={styles.needIcon}>
              <AppIcon name={item.icon} size={18} color={colors.primaryLight} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.needTitle}>{item.title}</Text>
              <Text style={styles.needBody}>{item.body}</Text>
            </View>
          </View>
        ))}
      </View>

      <CountryPickerModal
        visible={pickerOpen}
        countries={countries}
        selectedCountryId={country?.id}
        colors={colors}
        isLoading={loading}
        title="Where do you live?"
        onClose={() => setPickerOpen(false)}
        onSelect={(value) => {
          setCountry(value);
          setPicked(true);
        }}
      />
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    pressed: {
      opacity: 0.8,
    },
    label: {
      marginBottom: spacing.s,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    country: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    flagTile: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.06)',
    },
    flag: {
      fontSize: 24,
    },
    countryName: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    countryHint: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    needsLabel: {
      marginTop: spacing.l,
    },
    needs: {
      borderRadius: radius.xl,
      backgroundColor: 'rgba(255,255,255,0.04)',
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    need: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m - 2,
      paddingVertical: spacing.s + 6,
    },
    needBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    needIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    needTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    needBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
