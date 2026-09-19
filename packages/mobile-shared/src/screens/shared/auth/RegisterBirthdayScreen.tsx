import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { AuthButton } from './AuthButton';
import { SignupStep, SignupWhy } from './SignupStep';
import { saveDraft, signup } from './signupFlow';

const MINIMUM_AGE = 18;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

type Checked = { iso?: string; label?: string; problem?: string };

/** Reads a day, month and year as typed; says what is wrong, or what it means. */
function checkBirthday(day: string, month: string, year: string): Checked {
  if (!day || !month || year.length < 4) return {};
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  const date = new Date(y, m - 1, d);
  if (m < 1 || m > 12 || date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return { problem: "That date doesn't exist. Check the day and month." };
  }
  if (y < 1900) return { problem: 'Please check the year.' };
  const today = new Date();
  if (date > today) return { problem: "That date hasn't happened yet." };
  let age = today.getFullYear() - y;
  if (today.getMonth() < m - 1 || (today.getMonth() === m - 1 && today.getDate() < d)) age -= 1;
  if (age < MINIMUM_AGE) return { problem: `You need to be ${MINIMUM_AGE} or older to open a NyZen account.` };
  const pad = (value: number) => String(value).padStart(2, '0');
  return { iso: `${y}-${pad(m)}-${pad(d)}`, label: `${d} ${MONTHS[m - 1]} ${y} · ${age} years old` };
}

/** Sign-up, step 8: date of birth, as three boxes that move on by themselves. */
export function RegisterBirthdayScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const fromReview = Boolean(route.params?.fromReview);
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [saved] = useState(() => signup.get().dateOfBirth.split('-'));
  const [year, setYear] = useState(saved.length === 3 ? saved[0] : '');
  const [month, setMonth] = useState(saved.length === 3 ? saved[1] : '');
  const [day, setDay] = useState(saved.length === 3 ? saved[2] : '');
  const [focused, setFocused] = useState<'day' | 'month' | 'year' | null>(null);
  const monthRef = useRef<TextInput>(null);
  const yearRef = useRef<TextInput>(null);
  const dayRef = useRef<TextInput>(null);

  const result = checkBirthday(day, month, year);

  const handleContinue = () => {
    if (!result.iso) return;
    signup.patch({ dateOfBirth: result.iso });
    saveDraft({ date_of_birth: result.iso });
    navigation.navigate(fromReview ? 'RegisterReviewScreen' : 'RegisterAddressScreen');
  };

  const box = (name: 'day' | 'month' | 'year') => [
    styles.box,
    name === 'year' && styles.boxWide,
    focused === name && styles.boxFocused,
    result.problem ? styles.boxError : null,
  ];

  return (
    <SignupStep
      step="birthday"
      title="When were you born?"
      subtitle="As it's written on your ID."
      footer={<AuthButton label={fromReview ? 'Save' : 'Continue'} onPress={handleContinue} disabled={!result.iso} />}
    >
      <View style={styles.row}>
        <View style={box('day')}>
          <Text style={styles.boxLabel}>Day</Text>
          <TextInput
            ref={dayRef}
            style={styles.input}
            value={day}
            placeholder="DD"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            maxLength={2}
            autoFocus={!day}
            accessibilityLabel="Day of birth"
            onFocus={() => setFocused('day')}
            onBlur={() => setFocused(null)}
            onChangeText={(value) => {
              const digits = value.replace(/\D/g, '');
              setDay(digits);
              // "4" can only be the 4th; "31" is complete.
              if (digits.length === 2 || (digits.length === 1 && Number(digits) > 3)) monthRef.current?.focus();
            }}
          />
        </View>
        <View style={box('month')}>
          <Text style={styles.boxLabel}>Month</Text>
          <TextInput
            ref={monthRef}
            style={styles.input}
            value={month}
            placeholder="MM"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            maxLength={2}
            accessibilityLabel="Month of birth"
            onFocus={() => setFocused('month')}
            onBlur={() => setFocused(null)}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === 'Backspace' && !month) dayRef.current?.focus();
            }}
            onChangeText={(value) => {
              const digits = value.replace(/\D/g, '');
              setMonth(digits);
              if (digits.length === 2 || (digits.length === 1 && Number(digits) > 1)) yearRef.current?.focus();
            }}
          />
        </View>
        <View style={box('year')}>
          <Text style={styles.boxLabel}>Year</Text>
          <TextInput
            ref={yearRef}
            style={styles.input}
            value={year}
            placeholder="YYYY"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            maxLength={4}
            accessibilityLabel="Year of birth"
            onFocus={() => setFocused('year')}
            onBlur={() => setFocused(null)}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === 'Backspace' && !year) monthRef.current?.focus();
            }}
            onChangeText={(value) => setYear(value.replace(/\D/g, ''))}
            onSubmitEditing={handleContinue}
          />
        </View>
      </View>

      {result.problem ? (
        <View style={styles.status}>
          <AppIcon name="alertCircle" size={16} color={colors.danger} weight="fill" />
          <Text style={[styles.statusText, { color: colors.danger }]}>{result.problem}</Text>
        </View>
      ) : result.label ? (
        <View style={styles.status}>
          <AppIcon name="checkCircle" size={16} color={colors.success} weight="fill" />
          <Text style={[styles.statusText, { color: colors.success }]}>{result.label}</Text>
        </View>
      ) : null}

      <SignupWhy icon="shieldCheck">
        By law we must confirm you're {MINIMUM_AGE} or over. We check it against your ID later, so it has to match.
      </SignupWhy>
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    box: {
      flex: 1,
      height: 76,
      justifyContent: 'center',
      paddingHorizontal: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    boxWide: {
      flex: 1.5,
    },
    boxFocused: {
      borderColor: colors.primary,
    },
    boxError: {
      borderColor: colors.danger,
    },
    boxLabel: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    input: {
      marginTop: 2,
      padding: 0,
      fontSize: 24,
      letterSpacing: 1,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    status: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    statusText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.bold,
    },
  });
