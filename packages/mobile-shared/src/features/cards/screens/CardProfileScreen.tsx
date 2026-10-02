import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, ChoiceChip, FormField, PageHeader, SectionLabel, ServiceNote, fonts, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { cardsApi, type CardProfileAnswers } from '../api';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const EMPLOYMENT: Array<[string, string]> = [
  ['employed', 'Employed'],
  ['self_employed', 'Freelancer / self-employed'],
  ['business_owner', 'Business owner'],
  ['student', 'Student'],
  ['unemployed', 'Not working'],
  ['retired', 'Retired'],
];

const PURPOSE: Array<[string, string]> = [
  ['online_payments', 'Shopping online'],
  ['subscriptions', 'Subscriptions'],
  ['travel', 'Travel'],
  ['business_expenses', 'Business costs'],
  ['personal_spending', 'Everyday spending'],
];

// Ranges a person can answer at a glance; the middle of each is what's sent.
const INCOME: Array<[number, string]> = [
  [5000, 'Under $10k'],
  [20000, '$10k – $30k'],
  [45000, '$30k – $60k'],
  [80000, '$60k – $100k'],
  [150000, 'Over $100k'],
];

const MONTHLY: Array<[number, string]> = [
  [250, 'Under $500'],
  [1000, '$500 – $1.5k'],
  [3000, '$1.5k – $5k'],
  [7500, 'Over $5k'],
];

/**
 * The few questions the card partner asks once before issuing a card, then where its check
 * stands. Everything else (name, ID, address) comes from the identity check already done.
 */
export function CardProfileScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const query = useQuery({ queryKey: ['card-profile'], queryFn: () => cardsApi.getCardProfile() });
  const state = query.data?.state;

  const [occupation, setOccupation] = useState('');
  const [employment, setEmployment] = useState('');
  const [purpose, setPurpose] = useState('');
  const [income, setIncome] = useState<number | null>(null);
  const [monthly, setMonthly] = useState<number | null>(null);
  const [birthplace, setBirthplace] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Earlier answers come back filled in, to fix after a refusal.
  useEffect(() => {
    const answers = query.data?.answers;
    if (!answers) return;
    setOccupation(answers.occupation ?? '');
    setEmployment(answers.employment_status ?? '');
    setPurpose(answers.account_purpose ?? '');
    setIncome(answers.annual_income ?? null);
    setMonthly(answers.monthly_volume ?? null);
    setBirthplace(answers.place_of_birth ?? '');
  }, [query.data?.answers]);

  const ready =
    occupation.trim().length >= 2 && employment && purpose && income !== null && monthly !== null && birthplace.trim().length >= 2;

  const submit = async () => {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    try {
      const answers: CardProfileAnswers = {
        occupation: occupation.trim(),
        employment_status: employment,
        account_purpose: purpose,
        annual_income: income as number,
        monthly_volume: monthly as number,
        place_of_birth: birthplace.trim(),
      };
      const result = await cardsApi.saveCardProfile(answers);
      queryClient.setQueryData(['card-profile'], result);
      // Saved but not sent (or refused): say why, instead of leaving the form as it was.
      if (result?.state !== 'in_review' && result?.state !== 'approved') {
        setError(result?.message ?? 'Couldn’t send your details to the card partner. Try again.');
      }
    } catch (e: any) {
      setError(String(e?.message ?? '').trim() || 'Couldn’t save your answers. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const continueOrder = () => {
    if (route.params?.returnTo) navigation.navigate(route.params.returnTo, route.params.returnParams);
    else navigation.goBack();
  };

  const showForm = state === 'needs_answers' || state === 'rejected' || state === 'failed' || state === 'answered';

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Card profile" onBack={() => navigation.goBack()} />
      {query.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : state === 'in_review' ? (
        <Status
          styles={styles}
          colors={colors}
          icon="clock"
          tone={colors.warning}
          title="We’re checking your details"
          body="Our card partner reviews every new card profile. It usually doesn’t take long, and we’ll let you know the moment you can order your card."
          action="Got it"
          onAction={() => navigation.goBack()}
        />
      ) : state === 'approved' ? (
        <Status
          styles={styles}
          colors={colors}
          icon="checkCircle"
          tone={colors.success}
          title="You’re all set"
          body="Your card profile is approved. Your card is one step away."
          action="Order my card"
          onAction={continueOrder}
        />
      ) : showForm ? (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <Text style={styles.lead}>A few questions our card partner asks once, before your first card. Your name, ID and address come from your verified identity.</Text>
            {state === 'rejected' ? (
              <ServiceNote tone="danger">The card partner couldn’t verify your details last time. Check your answers and send them again.</ServiceNote>
            ) : null}

            <FormField label="What do you do?" placeholder="e.g. Software developer" value={occupation} onChangeText={setOccupation} autoCapitalize="sentences" />

            <SectionLabel>Work</SectionLabel>
            <View style={styles.chips}>
              {EMPLOYMENT.map(([value, label]) => (
                <ChoiceChip key={value} label={label} selected={employment === value} onPress={() => setEmployment(value)} />
              ))}
            </View>

            <SectionLabel>Mainly for</SectionLabel>
            <View style={styles.chips}>
              {PURPOSE.map(([value, label]) => (
                <ChoiceChip key={value} label={label} selected={purpose === value} onPress={() => setPurpose(value)} />
              ))}
            </View>

            <SectionLabel>Yearly income</SectionLabel>
            <View style={styles.chips}>
              {INCOME.map(([value, label]) => (
                <ChoiceChip key={label} label={label} selected={income === value} onPress={() => setIncome(value)} />
              ))}
            </View>

            <SectionLabel>Expected card spending a month</SectionLabel>
            <View style={styles.chips}>
              {MONTHLY.map(([value, label]) => (
                <ChoiceChip key={label} label={label} selected={monthly === value} onPress={() => setMonthly(value)} />
              ))}
            </View>

            <FormField label="Place of birth" placeholder="City" value={birthplace} onChangeText={setBirthplace} autoCapitalize="words" />

            {error ? <ServiceNote tone="danger">{error}</ServiceNote> : null}
          </ScrollView>
          <View style={styles.footer}>
            <ActionButton label="Send to card partner" onPress={() => void submit()} loading={saving} loadingLabel="Sending…" disabled={!ready} />
          </View>
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.center}>
          <Text style={styles.lead}>Your card profile isn’t available right now.</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

function Status({
  styles,
  colors,
  icon,
  tone,
  title,
  body,
  action,
  onAction,
}: {
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
  icon: 'clock' | 'checkCircle';
  tone: string;
  title: string;
  body: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <View style={styles.status}>
      <View style={styles.statusBody}>
        <View style={[styles.statusIcon, { backgroundColor: colors.primarySoft }]}>
          <AppIcon name={icon} size={30} color={tone} />
        </View>
        <Text style={styles.statusTitle}>{title}</Text>
        <Text style={styles.statusText}>{body}</Text>
      </View>
      <View style={styles.footer}>
        <ActionButton label={action} onPress={onAction} />
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.l },
    body: { padding: spacing.m, gap: spacing.m, paddingBottom: spacing.xl },
    lead: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.body },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
    footer: { paddingHorizontal: spacing.m, paddingBottom: spacing.m, paddingTop: spacing.s },
    status: { flex: 1 },
    statusBody: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.l },
    statusIcon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    statusTitle: { marginTop: spacing.l, fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.text },
    statusText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.body },
  });
