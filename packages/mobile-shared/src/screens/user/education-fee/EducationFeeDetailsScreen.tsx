import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  ActionButton,
  ChoiceChip,
  FormField,
  ProviderMark,
  SectionLabel,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { type EducationDraft, useEducationCatalog } from './educationCatalog';

const QUICK_AMOUNTS = [1000, 2500, 5000, 10000];

/** Education fees, step 2: the student, what the fee is for, and how much. */
export function EducationFeeDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const draft = (route.params?.draft ?? { institutionId: '' }) as EducationDraft;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useEducationCatalog();
  const institution = catalog.byId(draft.institutionId);

  const [studentId, setStudentId] = useState(draft.studentId ?? '');
  const [studentName, setStudentName] = useState(draft.studentName ?? '');
  const [program, setProgram] = useState(draft.program ?? '');
  const [session, setSession] = useState(draft.academicSession ?? '');
  const [feeType, setFeeType] = useState(draft.feeType ?? '');
  const [amountText, setAmountText] = useState(draft.amount ? String(draft.amount) : '');

  // A fee type the institution doesn't offer falls back to its first one.
  useEffect(() => {
    if (institution && !institution.feeTypes.includes(feeType)) setFeeType(institution.feeTypes[0]);
  }, [institution, feeType]);

  const amount = Number(amountText) || 0;
  const min = institution?.minAmount ?? 0;
  const max = institution?.maxAmount ?? 0;
  const problem =
    amount <= 0
      ? null
      : min > 0 && amount < min
        ? `The smallest payment here is ${formatCurrencyAmount(min, 'BDT')}.`
        : max > 0 && amount > max
          ? `The largest payment here is ${formatCurrencyAmount(max, 'BDT')}.`
          : null;
  const hint = [
    min && max ? `${formatCurrencyAmount(min, 'BDT')} to ${formatCurrencyAmount(max, 'BDT')}` : null,
    institution?.feeBdt ? `Fee ${formatCurrencyAmount(institution.feeBdt, 'BDT')}` : 'No fee',
  ]
    .filter(Boolean)
    .join(' · ');
  const quickAmounts = QUICK_AMOUNTS.filter((value) => (!min || value >= min) && (!max || value <= max));
  const ready = Boolean(institution && studentId.trim().length >= 2 && feeType && amount > 0 && !problem);

  const handleContinue = () => {
    if (!ready || !institution) return;
    navigation.navigate('EducationFeeReviewScreen', {
      institution: {
        id: institution.id,
        name: institution.name,
        location: institution.location,
        color: institution.color,
        account_label: institution.accountLabel,
      },
      feeType,
      amount,
      studentId: studentId.trim(),
      studentName: institution.asksStudentName ? studentName.trim() || undefined : undefined,
      program: institution.asksProgram ? program.trim() || undefined : undefined,
      academicSession: institution.asksSession ? session.trim() || undefined : undefined,
    });
  };

  return (
    <ServicePage
      title={feeType ? `${feeType} fee` : 'Education fee'}
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={<ActionButton label="Continue" onPress={handleContinue} disabled={!ready} />}
    >
      {institution ? (
        <View style={styles.chosen}>
          <ProviderMark name={institution.name} color={institution.color || undefined} size={48} />
          <View style={styles.flex}>
            <Text style={styles.chosenName} numberOfLines={2}>
              {institution.name}
            </Text>
            <Text style={styles.chosenMeta} numberOfLines={1}>
              {[institution.location, institution.settlementEta].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
      ) : catalog.isLoading ? (
        <View style={styles.skeleton} />
      ) : (
        <ServiceNote tone="warning">This institution isn’t available right now. Go back and pick another.</ServiceNote>
      )}

      {institution ? (
        <>
          <SectionLabel>Student</SectionLabel>
          <FormField
            label={institution.accountLabel}
            icon="profile"
            placeholder={institution.accountPlaceholder}
            autoCapitalize="characters"
            autoCorrect={false}
            value={studentId}
            onChangeText={setStudentId}
            hint={institution.fieldHint || 'Check it matches the institution’s records exactly.'}
            maxLength={40}
          />
          {institution.asksStudentName ? (
            <FormField
              label="Student’s name"
              icon="profile"
              placeholder="As it appears on the student ID"
              autoCapitalize="words"
              value={studentName}
              onChangeText={setStudentName}
              maxLength={80}
            />
          ) : null}
          {institution.asksProgram ? (
            <FormField
              label="Program or department"
              icon="education"
              placeholder="e.g. BSc in CSE"
              value={program}
              onChangeText={setProgram}
              maxLength={80}
            />
          ) : null}
          {institution.asksSession ? (
            <FormField
              label="Session"
              icon="calendar"
              placeholder="e.g. Spring 2026"
              value={session}
              onChangeText={setSession}
              maxLength={40}
            />
          ) : null}

          <SectionLabel>What’s it for?</SectionLabel>
          <View style={styles.chips}>
            {institution.feeTypes.map((type) => (
              <ChoiceChip key={type} label={type} selected={feeType === type} onPress={() => setFeeType(type)} />
            ))}
          </View>

          <SectionLabel style={styles.amountLabel}>Amount</SectionLabel>
          <View style={[styles.amountBox, problem ? styles.amountBoxError : null]}>
            <Text style={[styles.currency, !amountText && styles.placeholder]}>৳</Text>
            <TextInput
              style={styles.amountInput}
              value={amountText}
              onChangeText={(value) => {
                const clean = value.replace(/[^0-9.]/g, '');
                const [whole, fraction] = clean.split('.');
                setAmountText(
                  fraction !== undefined ? `${whole.slice(0, 7)}.${fraction.slice(0, 2)}` : whole.slice(0, 7),
                );
              }}
              placeholder="0"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              accessibilityLabel="Amount in taka"
            />
          </View>
          <Text style={[styles.hint, problem ? { color: colors.danger } : null]}>{problem ?? hint}</Text>
          {quickAmounts.length ? (
            <View style={[styles.chips, styles.quick]}>
              {quickAmounts.map((value) => (
                <ChoiceChip
                  key={String(value)}
                  label={formatCurrencyAmount(value, 'BDT')}
                  selected={amount === value}
                  onPress={() => setAmountText(String(value))}
                />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    chosen: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m - 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chosenName: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    chosenMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    skeleton: {
      height: 76,
      marginTop: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surfaceAlt,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    amountLabel: {
      marginTop: spacing.s,
    },
    amountBox: {
      height: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    amountBoxError: {
      borderColor: colors.danger,
    },
    currency: {
      fontSize: 26,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    placeholder: {
      color: colors.muted,
    },
    amountInput: {
      flex: 1,
      height: '100%',
      fontSize: 30,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    hint: {
      marginTop: spacing.s,
      marginLeft: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    quick: {
      marginTop: spacing.s + 4,
      marginBottom: spacing.m,
    },
  });
