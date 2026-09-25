import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { FormField, spacing } from '../../../ui';
import { VirtualCardView } from '../../cards/components/VirtualCardView';
import { AuthButton } from '../components/AuthButton';
import { SignupStep, SignupWhy } from '../components/SignupStep';
import { saveDraft, signup } from '../signupFlow';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

// Cards and ID checks read Latin letters, so names are written the way a passport prints them.
const NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]*$/;

function nameProblem(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!NAME_PATTERN.test(trimmed)) return 'Use English letters, as printed on your passport or ID.';
  return null;
}

/** Sign-up, step 7: the legal name, printed live on a NyZen card as it's typed. */
export function RegisterNameScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const fromReview = Boolean(route.params?.fromReview);
  const { width } = useWindowDimensions();
  const [firstName, setFirstName] = useState(() => signup.get().firstName);
  const [lastName, setLastName] = useState(() => signup.get().lastName);
  const lastRef = useRef<TextInput>(null);
  const appear = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(appear, { toValue: 1, useNativeDriver: true, friction: 7, tension: 50 }).start();
  }, [appear]);

  const firstError = nameProblem(firstName);
  const lastError = nameProblem(lastName);
  const ready = firstName.trim().length >= 2 && lastName.trim().length >= 1 && !firstError && !lastError;
  const holder = `${firstName.trim()} ${lastName.trim()}`.trim().toUpperCase() || 'YOUR NAME';

  const cardWidth = Math.min(width - 2 * (spacing.l - 4), 340);
  const cardHeight = Math.round(cardWidth / 1.586);

  const handleContinue = () => {
    if (!ready) return;
    const first = firstName.trim().replace(/\s+/g, ' ');
    const last = lastName.trim().replace(/\s+/g, ' ');
    signup.patch({ firstName: first, lastName: last });
    saveDraft({ first_name: first, last_name: last });
    navigation.navigate(fromReview ? 'RegisterReviewScreen' : 'RegisterBirthdayScreen');
  };

  return (
    <SignupStep
      step="name"
      title="What's your legal name?"
      subtitle="Exactly as it appears on your passport or ID."
      footer={<AuthButton label={fromReview ? 'Save' : 'Continue'} onPress={handleContinue} disabled={!ready} />}
    >
      <AnimatedView
        style={[
          styles.cardWrap,
          {
            opacity: appear,
            transform: [
              { translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
              { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
            ],
          },
        ]}
      >
        <VirtualCardView
          holderName={holder}
          last4="••••"
          balance=""
          validFrom=""
          validThru="••/••"
          width={cardWidth}
          height={cardHeight}
          palette="nebula"
          brand="visa"
        />
      </AnimatedView>

      <View style={styles.fields}>
        <FormField
          label="First name"
          placeholder="e.g. Ayesha"
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => lastRef.current?.focus()}
          value={firstName}
          onChangeText={setFirstName}
          error={firstError}
          hint={firstError ? undefined : 'Include any middle names here'}
          maxLength={60}
        />
        <FormField
          inputRef={lastRef}
          label="Last name"
          placeholder="e.g. Rahman"
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="family-name"
          textContentType="familyName"
          returnKeyType="done"
          onSubmitEditing={handleContinue}
          value={lastName}
          onChangeText={setLastName}
          error={lastError}
          maxLength={60}
        />
      </View>

      <SignupWhy icon="card">Your card and identity check use this name, so they need to match your ID.</SignupWhy>
    </SignupStep>
  );
}

const styles = StyleSheet.create({
  cardWrap: {
    alignItems: 'center',
    marginBottom: spacing.l,
  },
  fields: {
    gap: 0,
  },
});
