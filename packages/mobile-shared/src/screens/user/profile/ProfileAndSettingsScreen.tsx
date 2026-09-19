import React, { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { SettingsGroup, SettingsRow, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { useTabBarSpace } from '../dashboard/tabBarSpace';

type KycState = 'verified' | 'pending' | 'rejected' | 'required';

export function ProfileAndSettingsScreen() {
  const tabBarSpace = useTabBarSpace();
  const { session, signOut } = useAuth();
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { data: profileData } = useQuery({
    queryKey: ['user-info'],
    queryFn: () => userService.getUserInfo(),
  });
  const profile: Record<string, any> = {
    ...(session?.user ?? {}),
    ...(profileData?.user ?? {}),
  };
  const name = [profile.firstname, profile.lastname].filter(Boolean).join(' ') || profile.name || 'User';
  const usernameRaw = String(profile.username ?? profile.user_name ?? profile.handle ?? '').trim();
  const username = usernameRaw ? `@${usernameRaw.replace(/^@+/, '')}` : '';
  const email = String(profile.email ?? '').trim();
  const mobileValue = String(profile.mobile ?? profile.phone ?? '').trim();
  const phone = mobileValue ? (mobileValue.startsWith('+') ? mobileValue : `${profile.dial_code ?? ''}${mobileValue}`) : '';
  const kycValue = Number(profile.kv ?? 0);
  const kyc: KycState = kycValue === 1 ? 'verified' : kycValue === 2 ? 'pending' : kycValue === 3 ? 'rejected' : 'required';
  const emailVerified = Number(profile.ev ?? 0) === 1;
  const phoneVerified = Number(profile.sv ?? 0) === 1;
  const activeCurrency = String(profile.active_currency ?? 'USD').toUpperCase();
  const version = Constants.expoConfig?.version;

  const confirmSignOut = () => {
    Alert.alert('Log out?', 'You will need your password to sign back in.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const kycCopy = {
    required: {
      title: 'Verify your identity',
      body: 'Unlock virtual cards and higher limits. It only takes a few minutes.',
      action: 'Verify now',
    },
    pending: {
      title: 'Verification in review',
      body: "We're checking your documents. We'll let you know as soon as it's done.",
      action: 'View status',
    },
    rejected: {
      title: 'Verification needs attention',
      body: 'We could not verify your documents. Please try again with clear photos.',
      action: 'Try again',
    },
  } as const;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Profile</Text>
          <Pressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
            onPress={() => navigation.navigate('MyQrCodeScreen')}
            accessibilityRole="button"
            accessibilityLabel="My QR code"
            hitSlop={6}
          >
            <AppIcon name="qr" size={20} color={colors.primary} />
          </Pressable>
        </View>

        <View style={styles.identity}>
          <Pressable
            onPress={() => navigation.navigate('ProfileEditScreen')}
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
          >
            <UserAvatar user={profile} name={name} size={84} imageSize={84} preferInitials />
            <View style={styles.editBadge}>
              <AppIcon name="edit" size={13} color={colors.white} weight="bold" />
            </View>
          </Pressable>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            {kyc === 'verified' ? <AppIcon name="shieldCheck" size={18} color={colors.success} weight="fill" /> : null}
          </View>
          {username ? <Text style={styles.username}>{username}</Text> : null}
          <Pressable
            style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}
            onPress={() => navigation.navigate('ProfileEditScreen')}
            accessibilityRole="button"
          >
            <Text style={styles.editButtonText}>Edit profile</Text>
          </Pressable>
        </View>

        {kyc !== 'verified' ? (
          <View style={[styles.kycCard, kyc === 'rejected' && styles.kycCardAlert]}>
            <View style={styles.kycHead}>
              <View style={[styles.kycIcon, kyc === 'rejected' && styles.kycIconAlert]}>
                <AppIcon
                  name={kyc === 'pending' ? 'clock' : kyc === 'rejected' ? 'warning' : 'shieldCheck'}
                  size={20}
                  color={kyc === 'rejected' ? colors.danger : colors.primary}
                  weight="fill"
                />
              </View>
              <View style={styles.kycText}>
                <Text style={styles.kycTitle}>{kycCopy[kyc].title}</Text>
                <Text style={styles.kycBody}>{kycCopy[kyc].body}</Text>
              </View>
            </View>
            <Pressable
              style={({ pressed }) => [styles.kycButton, pressed && styles.pressed]}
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
            icon="mail"
            title="Email"
            subtitle={email || 'Not added'}
            right={<VerifiedTag verified={emailVerified} colors={colors} styles={styles} />}
            onPress={() => navigation.navigate('ProfileInformationScreen')}
          />
          <SettingsRow
            icon="phone"
            title="Phone"
            subtitle={phone || 'Not added'}
            right={<VerifiedTag verified={phoneVerified} colors={colors} styles={styles} />}
            onPress={() => navigation.navigate('ProfileInformationScreen')}
          />
          <SettingsRow
            icon="shieldCheck"
            title="Identity"
            subtitle="Required for cards and higher limits"
            right={<VerifiedTag verified={kyc === 'verified'} pending={kyc === 'pending'} colors={colors} styles={styles} />}
            onPress={() => navigation.navigate('KycScreen')}
          />
        </SettingsGroup>

        <SettingsGroup title="Security">
          <SettingsRow
            icon="lock"
            title="Security"
            subtitle="PIN, fingerprint and two-step login"
            onPress={() => navigation.navigate('SecurityScreen')}
          />
          <SettingsRow
            icon="eyeOff"
            title="Privacy"
            subtitle="Your data, policies and terms"
            onPress={() => navigation.navigate('PrivacyScreen')}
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

        <SettingsGroup>
          <SettingsRow icon="trash" title="Close account" danger onPress={() => navigation.navigate('DeleteAccountScreen')} />
        </SettingsGroup>

        <Pressable style={({ pressed }) => [styles.logout, pressed && styles.pressed]} onPress={confirmSignOut} accessibilityRole="button">
          <AppIcon name="logOut" size={18} color={colors.danger} weight="bold" />
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>

        <Text style={styles.version}>NyZen{version ? ` · Version ${version}` : ''}</Text>
      </ScrollView>
    </View>
  );
}

function VerifiedTag({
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
        <AppIcon name="checkCircle" size={12} color={colors.success} weight="fill" />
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

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.m,
      // Clears the Scan QR button that rises above the tab bar.
      paddingBottom: spacing.xxl * 2,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: {
      fontSize: 26,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    identity: {
      marginTop: spacing.m,
      alignItems: 'center',
    },
    editBadge: {
      position: 'absolute',
      right: -2,
      bottom: 0,
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderWidth: 3,
      borderColor: colors.background,
    },
    nameRow: {
      marginTop: spacing.s + 4,
      maxWidth: '90%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    name: {
      flexShrink: 1,
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    username: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    editButton: {
      marginTop: spacing.s + 4,
      paddingHorizontal: spacing.m + 4,
      height: 36,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    editButtonText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    kycCard: {
      marginTop: spacing.l,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
    },
    kycCardAlert: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    kycHead: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 4,
    },
    kycIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    kycIconAlert: {
      backgroundColor: colors.surface,
    },
    kycText: {
      flex: 1,
    },
    kycTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    kycBody: {
      marginTop: 2,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    kycButton: {
      marginTop: spacing.m,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    kycButtonText: {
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
    tagPending: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.14)' : '#FEF3C7',
    },
    tagTodo: {
      backgroundColor: colors.surfaceAlt,
    },
    tagText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    logout: {
      marginTop: spacing.l,
      height: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    logoutText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.danger,
    },
    version: {
      marginTop: spacing.m,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
