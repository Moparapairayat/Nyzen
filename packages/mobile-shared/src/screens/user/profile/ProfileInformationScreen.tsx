import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, TopBar, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

export function ProfileInformationScreen() {
  const { session } = useAuth();
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { data: profileData } = useQuery({
    queryKey: ['user-info'],
    queryFn: () => userService.getUserInfo(),
  });
  const profile = {
    ...(session?.user ?? {}),
    ...(profileData?.user ?? {}),
  };
  const name =
    [profile.firstname, profile.lastname].filter(Boolean).join(' ') ||
    profile.name ||
    'User Name';
  const usernameRaw = String(profile.username ?? profile.user_name ?? profile.handle ?? '').trim();
  const username = usernameRaw ? `@${usernameRaw.replace(/^@+/, '')}` : 'Not set';
  const email = profile.email ?? 'user@example.com';
  const mobileValue = String(profile.mobile ?? profile.phone ?? '').trim();
  const phone = mobileValue
    ? mobileValue.startsWith('+')
      ? mobileValue
      : `${profile.dial_code ?? ''}${mobileValue}`
    : 'Not set';
  const country = profile.country_name ?? profile.country_code ?? 'Not set';
  const address = profile.address ?? 'Not set';
  const city = profile.city ?? 'Not set';
  const state = profile.state ?? 'Not set';
  const zip = profile.zip ?? 'Not set';

  const status = [
    { label: 'Email', ok: Number(profile.ev ?? 0) === 1 },
    { label: 'SMS', ok: Number(profile.sv ?? 0) === 1 },
    { label: 'KYC', ok: Number(profile.kv ?? 0) === 1 },
  ];

  const kycApproved = Number(profile.kv ?? 0) === 1;
  const completenessState = profile.profile_completeness as
    | {
        percent?: number;
        next_step?: string | null;
        missing?: string[];
        steps?: Array<{
          key: string;
          label: string;
          done: boolean;
          score: number;
          maxScore: number;
        }>;
      }
    | undefined;
  const profilePercent = Number(
    profile.profile_complete_percent ?? completenessState?.percent ?? Number.NaN,
  );
  const checklistSteps = Array.isArray(completenessState?.steps)
    ? (completenessState.steps as Array<{
        key: string;
        label: string;
        done: boolean;
        score: number;
        maxScore: number;
      }>)
    : [];
  const nextStep = completenessState?.next_step ?? null;
  const missingLabels = (completenessState?.missing ?? [])
    .map((item) => mapMissingFieldLabel(item))
    .filter(Boolean);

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
    // Prevent showing 100% before KYC is approved.
    return Math.min(90, base);
  }, [profile, kycApproved]);
  const completeness = Number.isFinite(profilePercent)
    ? Math.max(0, Math.min(100, Math.round(profilePercent)))
    : fallbackCompleteness;
  const nextAction =
    nextStep === 'complete_basic_profile' || nextStep === 'complete_address'
      ? { label: 'Complete profile details', screen: 'ProfileEditScreen' }
      : nextStep === 'set_transaction_pin'
        ? { label: 'Set transaction PIN', screen: 'SecurityScreen' }
        : nextStep === 'complete_kyc'
          ? { label: 'Complete KYC', screen: 'KycDiditSessionScreen' }
          : { label: 'Update profile', screen: 'ProfileEditScreen' };
  const actionSubtitle =
    nextStep === 'complete_basic_profile'
      ? 'Add your personal information.'
      : nextStep === 'complete_address'
        ? 'Add your full address details.'
        : nextStep === 'set_transaction_pin'
          ? 'Set or update your transaction PIN.'
          : nextStep === 'complete_kyc'
            ? 'Submit and approve KYC to unlock full features.'
            : 'Your profile is ready.';

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Personal Information" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} right={null} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brandSoft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroRow}>
            <UserAvatar user={profile} name={name} size={64} imageSize={44} style={styles.heroAvatar} />
            <View style={styles.heroText}>
              <Text style={styles.heroName}>{name}</Text>
              <Text style={styles.heroSub}>{username}</Text>
              <Text style={styles.heroSub}>{email}</Text>
              <Text style={styles.heroSub}>{phone}</Text>
            </View>
            <Pressable style={styles.editButton} onPress={() => navigation.navigate('ProfileEditScreen')}>
              <Ionicons name="create-outline" size={16} color={colors.white} />
              <Text style={styles.editButtonText}>Edit</Text>
            </Pressable>
          </View>
        </LinearGradient>

        <Card style={styles.completenessCard}>
          <View style={styles.completenessHeader}>
            <View style={styles.completenessIcon}>
              <Ionicons
                name={kycApproved ? 'checkmark-circle-outline' : 'sparkles-outline'}
                size={20}
                color={colors.primary}
              />
            </View>
            <View style={styles.completenessHeaderText}>
              <Text style={styles.completenessTitle}>Profile Completeness</Text>
              <Text style={styles.completenessSubtitle}>
                {kycApproved
                  ? 'Your profile is complete.'
                  : 'Complete KYC verification to reach 100% and unlock full features.'}
              </Text>
            </View>
            <View style={styles.completenessValuePill}>
              <Text style={styles.completenessValueText}>{completeness}%</Text>
            </View>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${completeness}%` }]} />
          </View>
          <View style={styles.nextStepBox}>
            <Text style={styles.nextStepTitle}>Next required step</Text>
            <Text style={styles.nextStepSubtitle}>{actionSubtitle}</Text>
            {missingLabels.length > 0 ? (
              <Text style={styles.nextStepMissing} numberOfLines={2}>
                Missing: {missingLabels.slice(0, 3).join(', ')}
                {missingLabels.length > 3 ? ', ...' : ''}
              </Text>
            ) : null}
          </View>
          <Pressable
            style={styles.completenessAction}
            onPress={() => navigation.navigate(nextAction.screen)}
            hitSlop={8}
          >
            <Text style={styles.completenessActionText}>{nextAction.label}</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.primary} />
          </Pressable>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Completion Checklist</Text>
          {(checklistSteps.length > 0
            ? checklistSteps
            : [
                { key: 'basic_profile', label: 'Basic Profile', done: Boolean(profile.firstname && profile.lastname && profile.email), score: 0, maxScore: 0 },
                { key: 'address', label: 'Address Information', done: Boolean(profile.address && profile.city && profile.state && profile.zip), score: 0, maxScore: 0 },
                { key: 'transaction_pin', label: 'Transaction PIN', done: false, score: 0, maxScore: 0 },
                { key: 'kyc', label: 'KYC Verification', done: kycApproved, score: 0, maxScore: 0 },
              ]
          ).map((item) => (
            <View key={item.key} style={styles.checkRow}>
              <View style={styles.checkMeta}>
                <Ionicons
                  name={item.done ? 'checkmark-circle' : 'ellipse-outline'}
                  size={16}
                  color={item.done ? colors.success : colors.muted}
                />
                <Text style={styles.checkLabel}>{item.label}</Text>
              </View>
              <Text style={styles.checkStatus}>{item.done ? 'Done' : 'Pending'}</Text>
            </View>
          ))}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Verification Status</Text>
          <View style={styles.statusRow}>
            {status.map((item) => (
              <StatusPill key={item.label} label={item.label} ok={item.ok} styles={styles} colors={colors} />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Contact Details</Text>
          <InfoRow icon="person-outline" label="Full Name" value={name} styles={styles} colors={colors} />
          <InfoRow icon="at-outline" label="Username" value={username} styles={styles} colors={colors} />
          <InfoRow icon="call-outline" label="Phone" value={phone} styles={styles} colors={colors} />
          <InfoRow icon="mail-outline" label="Email" value={email} styles={styles} colors={colors} />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Address</Text>
          <InfoRow icon="location-outline" label="Country" value={country} styles={styles} colors={colors} />
          <InfoRow icon="map-outline" label="Street" value={address} styles={styles} colors={colors} />
          <View style={styles.inlineRow}>
            <View style={styles.inlineItem}>
              <Text style={styles.inlineLabel}>City</Text>
              <Text style={styles.inlineValue}>{city}</Text>
            </View>
            <View style={styles.inlineItem}>
              <Text style={styles.inlineLabel}>State</Text>
              <Text style={styles.inlineValue}>{state}</Text>
            </View>
            <View style={styles.inlineItem}>
              <Text style={styles.inlineLabel}>ZIP</Text>
              <Text style={styles.inlineValue}>{zip}</Text>
            </View>
          </View>
        </Card>

        <Button label="Update Information" onPress={() => navigation.navigate('ProfileEditScreen')} />
      </ScrollView>
    </SafeAreaView>
  );
}

function StatusPill({
  label,
  ok,
  styles,
  colors,
}: {
  key?: React.Key;
  label: string;
  ok: boolean;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  return (
    <View style={[styles.pill, ok ? styles.pillActive : styles.pillInactive]}>
      <Ionicons name={ok ? 'checkmark-circle' : 'close-circle'} size={12} color={ok ? colors.success : colors.danger} />
      <Text style={styles.pillLabel}>{label}</Text>
    </View>
  );
}

function InfoRow({
  icon,
  label,
  value,
  styles,
  colors,
}: {
  icon: string;
  label: string;
  value: string;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon as any} size={16} color={colors.primary} />
      </View>
      <View style={styles.infoText}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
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
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    hero: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    heroAvatar: {
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    heroText: {
      flex: 1,
    },
    heroName: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.white,
    },
    heroSub: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.9)',
    },
    editButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(22, 163, 74, 0.85)',
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
      borderRadius: 12,
    },
    editButtonText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    sectionSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    completenessCard: {
      backgroundColor: isDark ? colors.surface : colors.card,
    },
    completenessHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    completenessIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: isDark ? 'rgba(34,197,94,0.16)' : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    completenessHeaderText: {
      flex: 1,
      minWidth: 0,
    },
    completenessTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    completenessSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 16,
    },
    completenessValuePill: {
      alignSelf: 'flex-start',
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    completenessValueText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.primary,
    },
    progressTrack: {
      marginTop: spacing.m,
      height: 8,
      borderRadius: 999,
      backgroundColor: isDark ? '#1A231D' : colors.surfaceAlt,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: colors.primary,
    },
    completenessAction: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 10,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    completenessActionText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    nextStepBox: {
      marginTop: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    nextStepTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    nextStepSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    nextStepMissing: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    statusRow: {
      flexDirection: 'row',
      gap: spacing.s,
      flexWrap: 'wrap',
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    checkMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flex: 1,
      minWidth: 0,
    },
    checkLabel: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.text,
    },
    checkStatus: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.muted,
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
      borderRadius: radius.max,
      borderWidth: 1,
    },
    pillActive: {
      borderColor: colors.success,
      backgroundColor: isDark ? 'rgba(34,197,94,0.18)' : 'rgba(16, 185, 129, 0.12)',
    },
    pillInactive: {
      borderColor: colors.danger,
      backgroundColor: isDark ? 'rgba(248,113,113,0.18)' : 'rgba(239, 68, 68, 0.12)',
    },
    pillLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.text,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    infoIcon: {
      width: 34,
      height: 34,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(34,197,94,0.18)' : 'rgba(22, 163, 74, 0.1)',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.s,
    },
    infoText: {
      flex: 1,
    },
    infoLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    infoValue: {
      marginTop: 2,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    inlineRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    inlineItem: {
      flex: 1,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    inlineLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    inlineValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
  });

function mapMissingFieldLabel(field: string): string {
  if (field === 'firstname') return 'First name';
  if (field === 'lastname') return 'Last name';
  if (field === 'email') return 'Email';
  if (field === 'username') return 'Username';
  if (field === 'mobile') return 'Mobile number';
  if (field === 'address') return 'Address';
  if (field === 'city') return 'City';
  if (field === 'state') return 'State';
  if (field === 'zip') return 'ZIP code';
  if (field === 'transaction_pin') return 'Transaction PIN';
  if (field === 'kyc') return 'KYC verification';
  return field;
}
