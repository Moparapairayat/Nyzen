import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHero } from './AuthHero';
import { CountryPickerModal } from './CountryPickerModal';
import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { detectCountryCodeByGps } from '../../../services/locationCountry';
import { registrationResumeStore } from '../../../services/registrationResumeStore';
import type { Country } from '../../../services/ui/types';
import { buildCountryList, getCountryFlag, getPreferredCountry } from '../../../data/countryDirectory';

function getErrorMessage(error: unknown, fallback = 'Registration failed. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'Request timed out. Please try again.';
  }
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function getPasswordChecks(value: string) {
  return {
    hasMinLength: value.length >= 8,
    hasUppercase: /[A-Z]/.test(value),
    hasLowercase: /[a-z]/.test(value),
    hasNumber: /\d/.test(value),
  };
}

function getStepLabel(step: string) {
  if (step === 'EMAIL_OTP_PENDING') return 'Step: Email OTP';
  if (step === 'EMAIL_VERIFIED') return 'Step: Username setup';
  if (step === 'USERNAME_SET') return 'Step: Mobile + PIN setup';
  if (step === 'CONTACT_SET') return 'Step: Final account setup';
  return 'Step: Continue setup';
}

export function RegisterScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [emailCheckError, setEmailCheckError] = useState('');
  const [isCheckingEmail, setIsCheckingEmail] = useState(false);
  const [emailAvailable, setEmailAvailable] = useState<boolean | null>(null);
  const [draftExists, setDraftExists] = useState(false);
  const [draftSummary, setDraftSummary] = useState('');
  const [draftStep, setDraftStep] = useState('');
  const [draftUsername, setDraftUsername] = useState('');
  const [draftCountryDialCode, setDraftCountryDialCode] = useState('');
  const [draftMobileNumber, setDraftMobileNumber] = useState('');
  const [country, setCountry] = useState<Country | null>(null);
  const [countries, setCountries] = useState<Country[]>([]);
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const [isLoadingCountries, setIsLoadingCountries] = useState(false);
  const [recoverableExistingAccount, setRecoverableExistingAccount] = useState(false);
  const [isResettingDraft, setIsResettingDraft] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const countryManuallySelectedRef = useRef(false);

  const passwordChecks = useMemo(() => getPasswordChecks(password), [password]);
  const passwordScore = useMemo(
    () => Object.values(passwordChecks).filter(Boolean).length,
    [passwordChecks],
  );
  const defaultCountries = useMemo(() => buildCountryList(), []);

  const applyGpsCountryIfAvailable = async (list: Country[]) => {
    if (!list.length) return;
    if (countryManuallySelectedRef.current) return;
    if (draftCountryDialCode.trim()) return;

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
        setCountries(source);
        const preferredCode = String(response.selected_country_code ?? '')
          .trim()
          .toUpperCase();
        const preferredCountry = getPreferredCountry(source, {
          selectedCountryCode: preferredCode,
          fallbackCountryCode: 'BD',
          preferDeviceCountry: true,
        });
        setCountry(
          (prev) =>
            prev ??
            preferredCountry ??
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
        const preferredCountry = getPreferredCountry(defaultCountries, {
          fallbackCountryCode: 'BD',
          preferDeviceCountry: true,
        });
        setCountry(
          (prev) =>
            prev ??
            preferredCountry ??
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
  }, [defaultCountries]);

  useEffect(() => {
    const desiredDial = draftCountryDialCode.trim();
    if (!desiredDial) return;
    const source = countries.length > 0 ? countries : defaultCountries;
    const matched = source.find((item) => String(item.dial_code ?? '').trim() === desiredDial);
    if (matched) {
      setCountry(matched);
    }
  }, [defaultCountries, draftCountryDialCode, countries]);

  useEffect(() => {
    const trimmedEmail = email.trim().toLowerCase();
    setEmailCheckError('');
    setEmailAvailable(null);
    setDraftExists(false);
    setDraftSummary('');
    setDraftStep('');
    setDraftUsername('');
    setDraftCountryDialCode('');
    setDraftMobileNumber('');
    setRecoverableExistingAccount(false);

    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setIsCheckingEmail(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsCheckingEmail(true);
      try {
        const response = await authService.getRegisterDraftStatus({ email: trimmedEmail });
        const available = response.data?.available ?? true;
        const draft = response.data?.draft ?? null;
        const hasDraft = available && Boolean(response.data?.draft_exists || draft);
        const recoverable = Boolean(response.data?.recoverable_existing_account);
        const resumeSummary = String(response.data?.resume?.summary ?? '').trim();
        const resumeStep = String(response.data?.resume?.step ?? draft?.step ?? '').trim();
        if (cancelled) return;
        setEmailAvailable(available);
        setDraftExists(hasDraft);
        setDraftSummary(hasDraft ? resumeSummary : '');
        setDraftStep(hasDraft ? resumeStep : '');
        setDraftUsername(hasDraft ? String(draft?.username ?? '').trim() : '');
        setDraftCountryDialCode(hasDraft ? String(draft?.country ?? '').trim() : '');
        setDraftMobileNumber(hasDraft ? String(draft?.mobile_number ?? '').trim() : '');
        setRecoverableExistingAccount(recoverable);
        if (hasDraft && draft) {
          const draftFirst = typeof draft.first_name === 'string' ? draft.first_name.trim() : '';
          const draftLast = typeof draft.last_name === 'string' ? draft.last_name.trim() : '';
          if (draftFirst) {
            setFirstName((prev) => (prev.trim() ? prev : draftFirst));
          }
          if (draftLast) {
            setLastName((prev) => (prev.trim() ? prev : draftLast));
          }
        }
        if (!available) {
          setEmailCheckError('An account already exists with this email. Please login.');
        }
      } catch {
        // Don't block the user if the "check email" call fails.
        if (cancelled) return;
        setEmailAvailable(null);
        setDraftExists(false);
        setDraftSummary('');
        setDraftStep('');
        setDraftUsername('');
        setDraftCountryDialCode('');
        setDraftMobileNumber('');
        setRecoverableExistingAccount(false);
      } finally {
        if (!cancelled) setIsCheckingEmail(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email]);

  const handleCountrySelect = (value: Country) => {
    countryManuallySelectedRef.current = true;
    setCountry(value);
  };

  const handleStartOver = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setError('Enter a valid email first.');
      return;
    }
    setError('');
    setIsResettingDraft(true);
    try {
      await authService.resetRegisterDraft({ email: trimmedEmail });
      await registrationResumeStore.clearForEmail(trimmedEmail);
      setDraftExists(false);
      setDraftSummary('');
      setDraftStep('');
      setDraftUsername('');
      setDraftCountryDialCode('');
      setDraftMobileNumber('');
      setRecoverableExistingAccount(false);
      setFirstName('');
      setLastName('');
      setPassword('');
      setEmailAvailable(true);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to reset incomplete signup. Please try again.'));
    } finally {
      setIsResettingDraft(false);
    }
  };

  const handleRegister = async () => {
    setError('');
    const trimmedFirstName = firstName.trim();
    const trimmedLastName = lastName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedFirstName || !trimmedLastName || !trimmedEmail || !password.trim()) {
      setError('Please complete all required fields.');
      return;
    }
    if (!country?.dial_code) {
      setError('Please select your country.');
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (emailAvailable === false) {
      setError('An account already exists with this email. Please login.');
      return;
    }
    if (passwordScore < 4) {
      setError('Use a stronger password (8+ chars, uppercase, lowercase, number).');
      return;
    }

    const openRegisterOtp = async () => {
      const response = await authService.startRegisterOtp({
        email: trimmedEmail,
        first_name: trimmedFirstName,
        last_name: trimmedLastName,
        country: country.dial_code,
      });
      const data = response.data;
      if (!data?.request_id) {
        throw new Error('OTP session was not created');
      }
      navigation.navigate('RegisterOtpScreen', {
        firstName: trimmedFirstName,
        lastName: trimmedLastName,
        email: trimmedEmail,
        password,
        initialRequestId: data.request_id,
        initialResendInSeconds: data.resend_in_seconds ?? 30,
        initialExpiresInSeconds: data.expires_in_seconds ?? 0,
        initialDevEmailOtp: data.dev_codes?.email_otp ?? '',
        initialCountryDialCode: country.dial_code,
        resumeStep: draftStep || undefined,
        resumeUsername: draftUsername || undefined,
        resumeCountryDialCode: draftCountryDialCode || undefined,
        resumeMobileNumber: draftMobileNumber || undefined,
      });
    };

    setIsSubmitting(true);
    try {
      if (!draftExists) {
        await openRegisterOtp();
      } else {
        const resumeSession = await registrationResumeStore.getForEmail(trimmedEmail);
        const hasValidToken = Boolean(
          resumeSession?.verificationToken &&
            typeof resumeSession.expiresAt === 'number' &&
            resumeSession.expiresAt > Date.now(),
        );

        // Safe direct jump: only when we already have a valid email-verified token
        // for the same email on this device. Otherwise require OTP step again.
        if (hasValidToken && (draftStep === 'EMAIL_VERIFIED' || draftStep === 'USERNAME_SET' || draftStep === 'CONTACT_SET')) {
          const resumeToken = resumeSession!.verificationToken;
          const nextUsername = (draftUsername || resumeSession?.username || '').trim().replace(/^@+/, '').toLowerCase();
          const nextCountry = (draftCountryDialCode || resumeSession?.country || country?.dial_code || '').trim();
          const nextMobile = (draftMobileNumber || resumeSession?.mobileNumber || '').trim();

          if ((draftStep === 'USERNAME_SET' || draftStep === 'CONTACT_SET') && nextUsername) {
            navigation.navigate('RegisterContactScreen', {
              firstName: trimmedFirstName,
              lastName: trimmedLastName,
              username: nextUsername,
              email: trimmedEmail,
              password,
              registrationOtpToken: resumeToken,
              initialCountryDialCode: nextCountry || undefined,
              initialMobileNumber: nextMobile || undefined,
            });
          } else {
            navigation.navigate('RegisterHandleScreen', {
              firstName: trimmedFirstName,
              lastName: trimmedLastName,
              email: trimmedEmail,
              password,
              registrationOtpToken: resumeToken,
              initialUsername: nextUsername || undefined,
              initialCountryDialCode: nextCountry || undefined,
              initialMobileNumber: nextMobile || undefined,
              draftStep: draftStep || undefined,
            });
          }
        } else {
          await openRegisterOtp();
        }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.screen}>
      <AuthHero
        title="Create your NyZen account"
        subtitle="Set up your wallet in a few quick steps."
        logoSource={userImages.logoIcon}
      />

      <View style={styles.body}>
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.cardTitle}>Set up your profile</Text>
              <Text style={styles.cardSubtitle}>Add your details to get your NyZen wallet ready.</Text>
            </View>
            <View style={styles.cardBadge}>
              <Ionicons name="person-add-outline" size={16} color={colors.primary} />
            </View>
          </View>
          <View style={styles.progressTrack}>
            <View style={styles.progressFill} />
          </View>
          {draftExists ? (
            <View style={styles.resumeBanner}>
              <Ionicons name="play-forward-circle-outline" size={16} color={colors.primary} />
              <View style={styles.resumeMeta}>
                <Text style={styles.resumeTitle}>Resume your signup</Text>
                <Text style={styles.resumeStep}>{getStepLabel(draftStep)}</Text>
              </View>
            </View>
          ) : null}
          <Text style={styles.sectionLabel}>Personal details</Text>
          <Input label="First Name" placeholder="Enter your first name" value={firstName} onChangeText={setFirstName} />
          <Input label="Last Name" placeholder="Enter your last name" value={lastName} onChangeText={setLastName} />
          <Text style={styles.sectionLabel}>Country</Text>
          <Pressable
            style={styles.countrySelector}
            onPress={() => setCountryPickerVisible(true)}
            disabled={isLoadingCountries}
          >
            <View style={styles.countryFlag}>
              <Text style={styles.countryFlagText}>{getCountryFlag(country?.code)}</Text>
            </View>
            <View style={styles.countryMeta}>
              <Text style={styles.countryName}>{country?.name ?? 'Select country'}</Text>
              <Text style={styles.countryDial}>
                {isLoadingCountries ? 'Loading...' : country?.dial_code ?? '--'}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={16} color={colors.muted} />
          </Pressable>
          <Input label="Email" placeholder="user@example.com" keyboardType="email-address" value={email} onChangeText={setEmail} />
          {emailCheckError ? (
            <View style={styles.inlineErrorRow}>
              <Ionicons name="alert-circle-outline" size={14} color={colors.danger} />
              <Text style={styles.inlineErrorText}>{emailCheckError}</Text>
            </View>
          ) : recoverableExistingAccount && !draftExists ? (
            <View style={styles.inlineDraftRow}>
              <Ionicons name="information-circle-outline" size={14} color={colors.muted} />
              <Text style={styles.inlineDraftText}>
                Existing account data found. Continue with the same password to finish setup.
              </Text>
            </View>
          ) : draftExists ? (
            <View style={styles.inlineDraftRow}>
              <Ionicons name="time-outline" size={14} color={colors.muted} />
              <View style={styles.inlineDraftContent}>
                <Text style={styles.inlineDraftText}>
                  {draftSummary || 'Incomplete signup detected. Continue to finish setup.'}
                </Text>
                <Pressable
                  style={styles.inlineDraftAction}
                  disabled={isResettingDraft}
                  onPress={handleStartOver}
                >
                  <Text style={[styles.inlineDraftLink, isResettingDraft && styles.inlineDraftLinkDisabled]}>
                    {isResettingDraft ? 'Resetting...' : 'Start over'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          <Input label="Password" placeholder="Create a password" secureTextEntry value={password} onChangeText={setPassword} />

          <View style={styles.passwordMeterRow}>
            {[1, 2, 3, 4].map((index) => (
              <View
                key={index}
                style={[
                  styles.passwordMeterBar,
                  index <= passwordScore && styles.passwordMeterBarActive,
                ]}
              />
            ))}
          </View>

          <View style={styles.passwordRules}>
            <Text style={[styles.passwordRule, passwordChecks.hasMinLength && styles.passwordRuleValid]}>
              - 8+ characters
            </Text>
            <Text style={[styles.passwordRule, passwordChecks.hasUppercase && styles.passwordRuleValid]}>
              - Uppercase letter
            </Text>
            <Text style={[styles.passwordRule, passwordChecks.hasLowercase && styles.passwordRuleValid]}>
              - Lowercase letter
            </Text>
            <Text style={[styles.passwordRule, passwordChecks.hasNumber && styles.passwordRuleValid]}>
              - Number
            </Text>
          </View>
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button
          label={isSubmitting ? 'Sending OTP...' : draftExists ? 'Continue setup' : 'Next'}
          style={styles.primaryAction}
          onPress={handleRegister}
          disabled={isSubmitting || isResettingDraft || emailAvailable === false}
        />

        <Text style={styles.legal}>
          By creating an account, you agree to the Terms and Privacy Policy.
        </Text>

        <View style={styles.footerRow}>
          <Text style={styles.footerText}>Already have an account?</Text>
          <Pressable onPress={() => navigation.navigate('LoginScreen')}>
            <Text style={styles.footerLink}>Login</Text>
          </Pressable>
        </View>
      </View>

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
  screen: {
    paddingHorizontal: 0,
    paddingBottom: spacing.xl,
  },
  body: {
    padding: spacing.m,
    marginTop: -spacing.xl,
  },
  card: {
    marginBottom: spacing.m,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.m,
    marginBottom: spacing.s,
    position: 'relative',
    paddingRight: 44,
  },
  cardBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    position: 'absolute',
    right: 0,
    top: 0,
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
  progressTrack: {
    marginTop: spacing.s,
    marginBottom: spacing.m,
    height: 6,
    borderRadius: 999,
    backgroundColor: colors.borderLight,
    overflow: 'hidden',
  },
  progressFill: {
    width: '45%',
    height: '100%',
    backgroundColor: colors.primary,
  },
  sectionLabel: {
    marginBottom: spacing.s,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  resumeBanner: {
    marginBottom: spacing.s,
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.s,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  resumeMeta: {
    flex: 1,
  },
  resumeTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.text,
  },
  resumeStep: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  passwordMeterRow: {
    marginTop: -spacing.xs,
    marginBottom: spacing.s,
    flexDirection: 'row',
    gap: spacing.xs,
  },
  passwordMeterBar: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    backgroundColor: colors.borderLight,
  },
  passwordMeterBarActive: {
    backgroundColor: colors.primary,
  },
  passwordRules: {
    marginBottom: spacing.xs,
  },
  countrySelector: {
    marginBottom: spacing.m,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.s,
  },
  countryFlag: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.s,
  },
  countryFlagText: {
    fontSize: 19,
    lineHeight: 24,
    color: colors.text,
  },
  countryMeta: {
    flex: 1,
    minWidth: 0,
  },
  countryName: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.bold,
    color: colors.text,
  },
  countryDial: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  passwordRule: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    marginBottom: 2,
  },
  passwordRuleValid: {
    color: colors.primary,
    fontFamily: fonts.bold,
  },
  primaryAction: {
    width: '100%',
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.regular,
    marginBottom: spacing.s,
  },
  inlineErrorRow: {
    marginTop: -spacing.s,
    marginBottom: spacing.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.danger,
  },
  inlineDraftRow: {
    marginTop: -spacing.s,
    marginBottom: spacing.m,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  inlineDraftContent: {
    flex: 1,
    minWidth: 0,
  },
  inlineDraftText: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  inlineDraftAction: {
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  inlineDraftLink: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  inlineDraftLinkDisabled: {
    color: colors.muted,
  },
  legal: {
    marginTop: spacing.s,
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    textAlign: 'center',
    fontFamily: fonts.regular,
  },
  footerRow: {
    marginTop: spacing.m,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  footerText: {
    fontFamily: fonts.regular,
    color: colors.body,
  },
  footerLink: {
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  });
