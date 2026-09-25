import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { FormField, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { getCountryFlag } from '../../../lib/data/countryDirectory';
import { AuthButton } from '../components/AuthButton';
import { SignupStep, SignupWhy } from '../components/SignupStep';
import { saveDraft, signup } from '../signupFlow';

/** Sign-up, step 9: the home address the card is registered to. */
export function RegisterAddressScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const fromReview = Boolean(route.params?.fromReview);
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const country = signup.get().country;
  const [address, setAddress] = useState(() => signup.get().address);
  const [city, setCity] = useState(() => signup.get().city);
  const [region, setRegion] = useState(() => signup.get().region);
  const [zip, setZip] = useState(() => signup.get().zip);
  const cityRef = useRef<TextInput>(null);
  const regionRef = useRef<TextInput>(null);
  const zipRef = useRef<TextInput>(null);

  const ready = address.trim().length >= 5 && city.trim().length >= 2;

  const handleContinue = () => {
    if (!ready) return;
    const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
    const next = { address: clean(address), city: clean(city), region: clean(region), zip: clean(zip).toUpperCase() };
    signup.patch(next);
    saveDraft({ address: next.address, city: next.city, state: next.region || undefined, zip: next.zip || undefined });
    navigation.navigate(fromReview ? 'RegisterReviewScreen' : 'RegisterHandleScreen');
  };

  const next = (ref: React.RefObject<TextInput | null>) => ({
    returnKeyType: 'next' as const,
    blurOnSubmit: false,
    onSubmitEditing: () => ref.current?.focus(),
  });

  return (
    <SignupStep
      step="address"
      title="Where do you live?"
      subtitle="Your home address, where you live now."
      footer={<AuthButton label={fromReview ? 'Save' : 'Continue'} onPress={handleContinue} disabled={!ready} />}
    >
      <View style={styles.country}>
        <Text style={styles.flag}>{getCountryFlag(country?.code)}</Text>
        <Text style={styles.countryName} numberOfLines={1}>
          {country?.name ?? 'Your country'}
        </Text>
        <AppIcon name="lock" size={14} color={colors.muted} weight="fill" />
      </View>

      <FormField
        label="Street address"
        icon="home"
        placeholder="House, road and area"
        autoCapitalize="words"
        autoComplete="street-address"
        textContentType="fullStreetAddress"
        autoFocus={!address}
        value={address}
        onChangeText={setAddress}
        maxLength={255}
        {...next(cityRef)}
      />
      <FormField
        inputRef={cityRef}
        label="City"
        icon="location"
        placeholder="City or town"
        autoCapitalize="words"
        textContentType="addressCity"
        value={city}
        onChangeText={setCity}
        maxLength={80}
        {...next(regionRef)}
      />
      <View style={styles.row}>
        <View style={styles.flex}>
          <FormField
            inputRef={regionRef}
            label="State / region"
            placeholder="Optional"
            autoCapitalize="words"
            textContentType="addressState"
            value={region}
            onChangeText={setRegion}
            maxLength={80}
            {...next(zipRef)}
          />
        </View>
        <View style={styles.flex}>
          <FormField
            inputRef={zipRef}
            label="Postcode"
            placeholder="Optional"
            autoCapitalize="characters"
            autoComplete="postal-code"
            textContentType="postalCode"
            value={zip}
            onChangeText={setZip}
            maxLength={20}
            returnKeyType="done"
            onSubmitEditing={handleContinue}
          />
        </View>
      </View>

      <SignupWhy icon="card">
        Your card is registered to this address, and we check it when you verify your identity.
      </SignupWhy>
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    country: {
      marginBottom: spacing.m,
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    flag: {
      fontSize: 18,
    },
    countryName: {
      flex: 1,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    row: {
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
  });
