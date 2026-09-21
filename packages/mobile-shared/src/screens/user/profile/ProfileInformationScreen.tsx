import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  HeaderIconButton,
  PageHeader,
  SettingsGroup,
  SettingsRow,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type ChecklistStep = {
  key: string;
  label: string;
  done: boolean;
  score: number;
  maxScore: number;
};

export function ProfileInformationScreen() {
  const { session } = useAuth();
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [copied, setCopied] = useState(false);
  const { data: profileData } = useQuery({
    queryKey: ['user-info'],
    queryFn: () => userService.getUserInfo(),
  });
  const profile: Record<string, any> = {
    ...(session?.user ?? {}),
    ...(profileData?.user ?? {}),
  };

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const name = [profile.firstname, profile.lastname].filter(Boolean).join(' ') || profile.name || '';
  const usernameRaw = String(profile.username ?? profile.user_name ?? profile.handle ?? '').trim();
  const username = usernameRaw ? `@${usernameRaw.replace(/^@+/, '')}` : '';
  const email = String(profile.email ?? '').trim();
  const mobileValue = String(profile.mobile ?? profile.phone ?? '').trim();
  const phone = mobileValue
    ? mobileValue.startsWith('+')
      ? mobileValue
      : `${profile.dial_code ?? ''}${mobileValue}`
    : '';
  const country = String(profile.country_name ?? profile.country_code ?? '').trim();
  const address = String(profile.address ?? '').trim();
  const city = String(profile.city ?? '').trim();
  const state = String(profile.state ?? '').trim();
  const zip = String(profile.zip ?? '').trim();
  const emailVerified = Number(profile.ev ?? 0) === 1;
  const phoneVerified = Number(profile.sv ?? 0) === 1;
  const kycApproved = Number(profile.kv ?? 0) === 1;

  const completenessState = profile.profile_completeness as
    { percent?: number; next_step?: string | null; missing?: string[]; steps?: ChecklistStep[] } | undefined;
  const profilePercent = Number(profile.profile_complete_percent ?? completenessState?.percent ?? Number.NaN);
  const nextStep = completenessState?.next_step ?? null;
  const missingLabels = (completenessState?.missing ?? []).map((item) => mapMissingFieldLabel(item)).filter(Boolean);

  // 100% only after KYC approval (business rule).
  const fallbackCompleteness = useMemo(() => {
    const fields = [
      profile.firstname,
      profile.lastname,
      profile.email,
      profile.mobile ?? profile.phone,
      profile.address,
      profile.city,
      profile.state,
      profile.zip,
      profile.country_name,
    ];
    const filled = fields.filter(Boolean).length;
    const base = Math.min(100, Math.round((filled / fields.length) * 100));
    if (kycApproved) return 100;
    return Math.min(90, base);
  }, [profile, kycApproved]);
  const completeness = Number.isFinite(profilePercent)
    ? Math.max(0, Math.min(100, Math.round(profilePercent)))
    : fallbackCompleteness;

  const checklist: ChecklistStep[] =
    Array.isArray(completenessState?.steps) && completenessState.steps.length
      ? completenessState.steps
      : [
          {
            key: 'basic_profile',
            label: 'Basic profile',
            done: Boolean(profile.firstname && profile.lastname && profile.email),
            score: 0,
            maxScore: 0,
          },
          {
            key: 'address',
            label: 'Address',
            done: Boolean(profile.address && profile.city && profile.state && profile.zip),
            score: 0,
            maxScore: 0,
          },
          { key: 'transaction_pin', label: 'Transaction PIN', done: false, score: 0, maxScore: 0 },
          { key: 'kyc', label: 'Identity verification', done: kycApproved, score: 0, maxScore: 0 },
        ];

  const nextAction =
    nextStep === 'complete_basic_profile' || nextStep === 'complete_address'
      ? { label: 'Complete your details', screen: 'ProfileEditScreen' }
      : nextStep === 'set_transaction_pin'
        ? { label: 'Set your transaction PIN', screen: 'SecurityScreen' }
        : nextStep === 'complete_kyc'
          ? { label: 'Verify your identity', screen: 'KycScreen' }
          : { label: 'Update your details', screen: 'ProfileEditScreen' };

  const notAdded = 'Not added';
  const verifiedTag = (verified: boolean) =>
    verified ? (
      <View style={[styles.tag, styles.tagOk]}>
        <AppIcon name="checkCircle" size={12} color={colors.success} weight="fill" />
        <Text style={[styles.tagText, { color: colors.success }]}>Verified</Text>
      </View>
    ) : (
      <View style={[styles.tag, styles.tagTodo]}>
        <Text style={[styles.tagText, { color: colors.muted }]}>Unverified</Text>
      </View>
    );

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Personal details"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <HeaderIconButton icon="edit" label="Edit details" onPress={() => navigation.navigate('ProfileEditScreen')} />
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {completeness < 100 ? (
          <View style={styles.progressCard}>
            <View style={styles.progressHead}>
              <View style={styles.rowText}>
                <Text style={styles.progressTitle}>Your profile is {completeness}% complete</Text>
                <Text style={styles.progressBody}>
                  {missingLabels.length
                    ? `Still missing: ${missingLabels.slice(0, 3).join(', ')}${missingLabels.length > 3 ? '…' : ''}`
                    : 'Finish the steps below to unlock every feature.'}
                </Text>
              </View>
              <Text style={styles.progressPercent}>{completeness}%</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${completeness}%` }]} />
            </View>
            <View style={styles.steps}>
              {checklist.map((step) => (
                <View key={step.key} style={styles.step}>
                  <AppIcon
                    name={step.done ? 'checkCircle' : 'circle'}
                    size={18}
                    color={step.done ? colors.success : colors.border}
                    weight={step.done ? 'fill' : 'regular'}
                  />
                  <Text style={[styles.stepText, step.done && styles.stepDone]}>{step.label}</Text>
                </View>
              ))}
            </View>
            <Pressable
              style={({ pressed }) => [styles.progressButton, pressed && styles.pressed]}
              onPress={() => navigation.navigate(nextAction.screen)}
              accessibilityRole="button"
            >
              <Text style={styles.progressButtonText}>{nextAction.label}</Text>
              <AppIcon name="arrowRight" size={16} color={colors.white} weight="bold" />
            </Pressable>
          </View>
        ) : null}

        <SettingsGroup title="Contact">
          <SettingsRow icon="profile" title="Full name" subtitle={name || notAdded} />
          <SettingsRow
            icon="at"
            title="ZenTag"
            subtitle={username || notAdded}
            right={
              username ? (
                <AppIcon name={copied ? 'check' : 'copy'} size={16} color={copied ? colors.success : colors.primary} />
              ) : undefined
            }
            onPress={
              username
                ? () => {
                    void Clipboard.setStringAsync(username).then(() => setCopied(true));
                  }
                : undefined
            }
          />
          <SettingsRow
            icon="mail"
            title="Email"
            subtitle={email || notAdded}
            right={email ? verifiedTag(emailVerified) : undefined}
          />
          <SettingsRow
            icon="phone"
            title="Phone"
            subtitle={phone || notAdded}
            right={phone ? verifiedTag(phoneVerified) : undefined}
          />
        </SettingsGroup>

        <SettingsGroup title="Address">
          <SettingsRow icon="location" title="Country" subtitle={country || notAdded} />
          <SettingsRow icon="map" title="Street address" subtitle={address || notAdded} />
          <SettingsRow
            icon="pin"
            title="City"
            subtitle={[city, state].filter(Boolean).join(', ') || notAdded}
            value={zip || undefined}
          />
        </SettingsGroup>

        <SettingsGroup title="Verification">
          <SettingsRow
            icon="shieldCheck"
            title="Identity"
            subtitle={kycApproved ? 'Your identity is verified' : 'Needed for cards and higher limits'}
            right={verifiedTag(kycApproved)}
            onPress={kycApproved ? undefined : () => navigation.navigate('KycScreen')}
          />
        </SettingsGroup>

        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          onPress={() => navigation.navigate('ProfileEditScreen')}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>Edit details</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    progressCard: {
      marginTop: spacing.xs,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    progressHead: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.m,
    },
    progressTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    progressBody: {
      marginTop: 2,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    progressPercent: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    track: {
      marginTop: spacing.m,
      height: 8,
      borderRadius: 4,
      overflow: 'hidden',
      backgroundColor: colors.surfaceAlt,
    },
    fill: {
      height: '100%',
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    steps: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    stepText: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    stepDone: {
      color: colors.muted,
      textDecorationLine: 'line-through',
    },
    progressButton: {
      marginTop: spacing.m,
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    progressButtonText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      height: 24,
      borderRadius: 12,
    },
    tagOk: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    tagTodo: {
      backgroundColor: colors.surfaceAlt,
    },
    tagText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    primaryButton: {
      marginTop: spacing.l,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });

function mapMissingFieldLabel(field: string): string {
  if (field === 'firstname') return 'First name';
  if (field === 'lastname') return 'Last name';
  if (field === 'email') return 'Email';
  if (field === 'username') return 'ZenTag';
  if (field === 'mobile') return 'Mobile number';
  if (field === 'address') return 'Address';
  if (field === 'city') return 'City';
  if (field === 'state') return 'State';
  if (field === 'zip') return 'ZIP code';
  if (field === 'transaction_pin') return 'Transaction PIN';
  if (field === 'kyc') return 'Identity verification';
  return field;
}
