import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { SettingsGroup, SettingsRow, UserAvatar, fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { profileApi } from '../api';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { useTabBarSpace } from '../../home/tabBarSpace';

type KycState = 'verified' | 'pending' | 'rejected' | 'required';
type ThemeColors = typeof import('../../../ui/theme').lightColors;

/**
 * The customer's own page: who they are and how verified they are at a glance, the few things
 * they do often (edit, their QR, sharing their @tag), then every setting in plain groups.
 */
export function ProfileAndSettingsScreen() {
  const tabBarSpace = useTabBarSpace();
  const { session, signOut } = useAuth();
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [copied, setCopied] = useState(false);
  const { data: profileData } = useQuery({
    queryKey: ['user-info'],
    queryFn: () => profileApi.getUserInfo(),
  });
  const profile: Record<string, any> = {
    ...(session?.user ?? {}),
    ...(profileData?.user ?? {}),
  };
  const name = [profile.firstname, profile.lastname].filter(Boolean).join(' ') || profile.name || 'User';
  const usernameRaw = String(profile.username ?? profile.user_name ?? profile.handle ?? '').trim().replace(/^@+/, '');
  const username = usernameRaw ? `@${usernameRaw}` : '';
  const email = String(profile.email ?? '').trim();
  const mobileValue = String(profile.mobile ?? profile.phone ?? '').trim();
  const phone = mobileValue ? (mobileValue.startsWith('+') ? mobileValue : `${profile.dial_code ?? ''}${mobileValue}`) : '';
  const kycValue = Number(profile.kv ?? 0);
  const kyc: KycState = kycValue === 1 ? 'verified' : kycValue === 2 ? 'pending' : kycValue === 3 ? 'rejected' : 'required';
  const activeCurrency = String(profile.active_currency ?? 'USD').toUpperCase();
  const version = Constants.expoConfig?.version;
  const countryName = String(profile.country_name ?? '').trim();
  const memberSince = memberSinceLabel(profile.member_since);

  const confirmSignOut = () => {
    Alert.alert('Log out?', 'You will need your password to sign back in.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const copyTag = async () => {
    if (!username) return;
    await Clipboard.setStringAsync(username);
    haptics.success();
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const shareTag = () => {
    void Share.share({
      message: username ? `Send me money on NyZen: ${username}` : `Send me money on NyZen`,
    });
  };

  const kycCopy = {
    required: {
      title: 'Verify your identity',
      body: 'Unlock virtual cards and higher limits. It takes a few minutes.',
      action: 'Verify now',
    },
    pending: {
      title: 'Verification in review',
      body: "We're checking your documents and will let you know when it's done.",
      action: 'View status',
    },
    rejected: {
      title: 'Verification needs attention',
      body: 'We could not verify your documents. Try again with clear photos.',
      action: 'Try again',
    },
  } as const;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <Text style={styles.title}>Profile</Text>
          <View style={styles.topActions}>
            <IconButton icon="qr" label="My QR code" onPress={() => navigation.navigate('MyQrCodeScreen')} colors={colors} styles={styles} />
            <IconButton icon="share" label="Share your tag" onPress={shareTag} colors={colors} styles={styles} />
          </View>
        </View>

        {/* Who they are: photo, name and @tag, nothing more. Everything else lives in the rows below. */}
        <View style={styles.identity}>
          <Pressable
            onPress={() => navigation.navigate('ProfileEditScreen')}
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            style={({ pressed }) => pressed && styles.pressed}
          >
            <UserAvatar user={profile} name={name} size={84} imageSize={84} self />
            <View style={styles.editBadge}>
              <AppIcon name="edit" size={12} color={colors.white} weight="bold" />
            </View>
          </Pressable>

          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            {kyc === 'verified' ? <AppIcon name="checkCircle" size={18} color={colors.primary} weight="fill" /> : null}
          </View>

          {username ? (
            <Pressable
              onPress={() => void copyTag()}
              style={({ pressed }) => [styles.tagRow, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Copy ${username}`}
              hitSlop={8}
            >
              <Text style={styles.tag2}>{copied ? 'Copied' : username}</Text>
              <AppIcon name={copied ? 'check' : 'copy'} size={13} color={copied ? colors.primary : colors.muted} />
            </Pressable>
          ) : null}

          {countryName || memberSince ? (
            <Text style={styles.meta} numberOfLines={1}>
              {[countryName, memberSince ? `Member since ${memberSince}` : ''].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
        </View>

        {kyc !== 'verified' ? (
          <View style={[styles.kycCard, kyc === 'rejected' && styles.kycCardAlert]}>
            <View style={[styles.kycIcon]}>
              <AppIcon
                name={kyc === 'pending' ? 'clock' : kyc === 'rejected' ? 'warning' : 'shieldCheck'}
                size={18}
                color={kyc === 'rejected' ? colors.danger : colors.primary}
                weight="fill"
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.kycTitle}>{kycCopy[kyc].title}</Text>
              <Text style={styles.kycBody}>{kycCopy[kyc].body}</Text>
            </View>
            <Pressable
              style={({ pressed }) => [styles.kycButton, kyc === 'rejected' && styles.kycButtonAlert, pressed && styles.pressed]}
              onPress={() => navigation.navigate('KycScreen')}
              accessibilityRole="button"
            >
              <Text style={styles.kycButtonText}>{kycCopy[kyc].action}</Text>
            </Pressable>
          </View>
        ) : null}

        <SettingsGroup title="Account">
          <SettingsRow
            icon="profile"
            title="Personal details"
            subtitle={[email, phone].filter(Boolean).join(' · ') || 'Name, email and phone'}
            onPress={() => navigation.navigate('ProfileInformationScreen')}
          />
          <SettingsRow
            icon="shieldCheck"
            title="Identity verification"
            subtitle={kyc === 'verified' ? 'Cards and limits unlocked' : 'Needed for cards and higher limits'}
            right={<StatusTag verified={kyc === 'verified'} pending={kyc === 'pending'} colors={colors} styles={styles} />}
            onPress={() => navigation.navigate('KycScreen')}
          />
        </SettingsGroup>

        <SettingsGroup title="Security">
          <SettingsRow icon="key" title="Transaction PIN" subtitle="Approves every payment" onPress={() => navigation.navigate('ChangePinScreen')} />
          <SettingsRow icon="lock" title="Password" subtitle="Change your login password" onPress={() => navigation.navigate('ChangePasswordScreen')} />
          <SettingsRow icon="laptop" title="Logged-in devices" subtitle="See and sign out other phones" onPress={() => navigation.navigate('ActiveDevicesScreen')} />
          <SettingsRow
            icon="fingerprint"
            title="Fingerprint and more"
            subtitle="Biometrics, app lock and two-step login"
            onPress={() => navigation.navigate('SecurityScreen')}
          />
        </SettingsGroup>

        <SettingsGroup title="Preferences">
          <SettingsRow
            icon="bell"
            title="Notifications"
            subtitle="Payments, security and offers"
            onPress={() => navigation.navigate('NotificationSettingsScreen')}
          />
          <SettingsRow
            icon="options"
            title="App preferences"
            subtitle="Main currency and appearance"
            value={activeCurrency}
            onPress={() => navigation.navigate('AppPreferencesScreen')}
          />
          <SettingsRow icon="language" title="Language" value="English" onPress={() => navigation.navigate('LanguageScreen')} />
          <SettingsRow icon="eyeOff" title="Privacy" subtitle="Your data, policies and terms" onPress={() => navigation.navigate('PrivacyScreen')} />
        </SettingsGroup>

        <SettingsGroup title="Help">
          <SettingsRow icon="help" title="Help centre" subtitle="Answers to common questions" onPress={() => navigation.navigate('FaqScreen')} />
          <SettingsRow
            icon="headset"
            title="Contact support"
            subtitle="Open a ticket and track replies"
            onPress={() => navigation.navigate('SupportTicketListScreen')}
          />
        </SettingsGroup>

        <Pressable style={({ pressed }) => [styles.logout, pressed && styles.pressed]} onPress={confirmSignOut} accessibilityRole="button">
          <AppIcon name="logOut" size={17} color={colors.danger} weight="bold" />
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>

        <Pressable
          onPress={() => navigation.navigate('DeleteAccountScreen')}
          style={({ pressed }) => [styles.closeAccount, pressed && styles.pressed]}
          accessibilityRole="button"
          hitSlop={6}
        >
          <Text style={styles.closeAccountText}>Close my account</Text>
        </Pressable>

        <Text style={styles.version}>NyZen{version ? ` · Version ${version}` : ''}</Text>
      </ScrollView>
    </View>
  );
}

/** A small round button in the top bar. */
function IconButton({
  icon,
  label,
  onPress,
  colors,
  styles,
}: {
  icon: 'qr' | 'share';
  label: string;
  onPress: () => void;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
    >
      <AppIcon name={icon} size={19} color={colors.text} />
    </Pressable>
  );
}

/** "Oct 2026" from the account's opening date, or nothing when it isn't known. */
function memberSinceLabel(value: unknown): string {
  const date = new Date(String(value ?? ''));
  if (!value || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function StatusTag({
  verified,
  pending,
  colors,
  styles,
}: {
  verified: boolean;
  pending?: boolean;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}) {
  if (verified) {
    return (
      <View style={[styles.tag, styles.tagOk]}>
        <AppIcon name="checkCircle" size={11} color={colors.success} weight="fill" />
        <Text style={[styles.tagText, { color: colors.success }]}>Verified</Text>
      </View>
    );
  }
  return (
    <View style={[styles.tag, pending ? styles.tagPending : styles.tagTodo]}>
      <Text style={[styles.tagText, { color: pending ? colors.warning : colors.muted }]}>{pending ? 'In review' : 'Verify'}</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: spacing.m, paddingTop: spacing.m },
    flex: { flex: 1, minWidth: 0 },
    pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { fontSize: 24, fontFamily: fonts.bold, color: colors.text },
    topActions: { flexDirection: 'row', gap: 8 },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    identity: { alignItems: 'center', paddingTop: 20, paddingBottom: 8 },
    editBadge: {
      position: 'absolute',
      right: 0,
      bottom: 0,
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.background,
    },
    nameRow: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '90%' },
    name: { flexShrink: 1, fontSize: 20, fontFamily: fonts.bold, color: colors.text },
    tagRow: { marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 2 },
    tag2: { fontSize: 14, fontFamily: fonts.regular, color: colors.body },
    meta: { marginTop: 4, fontSize: 12, fontFamily: fonts.regular, color: colors.muted },
    kycCard: {
      marginTop: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
    },
    kycCardAlert: { backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC' },
    kycIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    kycTitle: { fontSize: 13.5, fontFamily: fonts.bold, color: colors.text },
    kycBody: { marginTop: 1, fontSize: 11.5, lineHeight: 16, fontFamily: fonts.regular, color: colors.body },
    kycButton: {
      paddingHorizontal: 12,
      height: 32,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    kycButtonAlert: { backgroundColor: colors.danger },
    kycButtonText: { fontSize: 12, fontFamily: fonts.bold, color: colors.white },
    tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 11 },
    tagOk: { backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8' },
    tagPending: { backgroundColor: isDark ? 'rgba(251,191,36,0.14)' : '#FEF3C7' },
    tagTodo: { backgroundColor: colors.surfaceAlt },
    tagText: { fontSize: 10.5, fontFamily: fonts.bold },
    logout: {
      marginTop: spacing.l,
      height: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(248,113,113,0.10)' : '#FDECEC',
    },
    logoutText: { fontSize: 14.5, fontFamily: fonts.bold, color: colors.danger },
    closeAccount: { marginTop: 14, alignSelf: 'center', paddingVertical: 4 },
    closeAccountText: { fontSize: 12.5, fontFamily: fonts.regular, color: colors.muted, textDecorationLine: 'underline' },
    version: { marginTop: 10, textAlign: 'center', fontSize: 11.5, fontFamily: fonts.regular, color: colors.muted },
  });
