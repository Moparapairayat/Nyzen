import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Card, ListItem, Section, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

export function ProfileAndSettingsScreen() {
  const { session, signOut } = useAuth();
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
    'User';
  const usernameRaw = String(profile.username ?? profile.user_name ?? profile.handle ?? '').trim();
  const username = usernameRaw ? `@${usernameRaw.replace(/^@+/, '')}` : 'Not set';
  const email = profile.email ?? 'user@example.com';
  const mobileValue = String(profile.mobile ?? profile.phone ?? '').trim();
  const phone = mobileValue
    ? mobileValue.startsWith('+')
      ? mobileValue
      : `${profile.dial_code ?? ''}${mobileValue}`
    : 'Not set';
  const kycValue = Number(profile.kv ?? 0);
  const kycStatus = kycValue === 1 ? 'Verified' : kycValue === 2 ? 'Pending' : kycValue === 3 ? 'Rejected' : 'Required';
  const activeCurrency = String(profile.active_currency ?? 'USD').toUpperCase();
  const cardCount = Number(profile.card_count ?? 0);
  const statusBadges = [
    { label: 'Email', ok: Number(profile.ev ?? 0) === 1 },
    { label: 'SMS', ok: Number(profile.sv ?? 0) === 1 },
    { label: 'KYC', ok: Number(profile.kv ?? 0) === 1 },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroRow}>
            <UserAvatar user={profile} name={name} size={56} imageSize={40} style={styles.heroAvatar} />
            <View style={styles.heroText}>
              <Text style={styles.heroName}>{name}</Text>
              <Text style={styles.heroUsername}>{username}</Text>
              <Text style={styles.heroEmail}>{email}</Text>
              <Text style={styles.heroPhone}>{phone}</Text>
              <View style={styles.heroBadge}>
                <Ionicons name="shield-checkmark-outline" size={12} color={colors.white} />
                <Text style={styles.heroBadgeText}>KYC {kycStatus}</Text>
              </View>
            </View>
            <Pressable style={styles.editIcon} onPress={() => navigation.navigate('ProfileEditScreen')}>
              <Ionicons name="create-outline" size={18} color={colors.white} />
            </Pressable>
          </View>

          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Cards</Text>
              <Text style={styles.heroStatValue}>{String(Number.isFinite(cardCount) ? cardCount : 0).padStart(2, '0')}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Currency</Text>
              <Text style={styles.heroStatValue}>{activeCurrency}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Status</Text>
              <Text style={styles.heroStatValue}>{kycStatus}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.quickRow}>
            <Pressable style={styles.quickAction} onPress={() => navigation.navigate('ProfileEditScreen')}>
              <Ionicons name="person-outline" size={18} color={colors.primary} />
              <Text style={styles.quickLabel}>Edit Profile</Text>
            </Pressable>
            <Pressable style={styles.quickAction} onPress={() => navigation.navigate('KycDiditSessionScreen')}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
              <Text style={styles.quickLabel}>Verify KYC</Text>
            </Pressable>
            <Pressable style={styles.quickAction} onPress={() => navigation.navigate('AppPreferencesScreen')}>
              <Ionicons name="options-outline" size={18} color={colors.primary} />
              <Text style={styles.quickLabel}>Preferences</Text>
            </Pressable>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Account Status</Text>
          <View style={styles.statusRow}>
            {statusBadges.map((item) => (
              <StatusPill key={item.label} label={item.label} ok={item.ok} styles={styles} colors={colors} />
            ))}
          </View>
        </Card>

        <Section title="Account">
          <Card>
            <ListItem
              title="Profile Information"
              subtitle="Personal details and verification"
              left={<Ionicons name="person-outline" size={18} color={colors.primary} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('ProfileInformationScreen')}
            />
            <ListItem
              title="Security"
              subtitle="PIN, biometrics, 2FA"
              left={<Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('SecurityScreen')}
            />
            <ListItem
              title="Notification Settings"
              subtitle="Alerts and preferences"
              left={<Ionicons name="notifications-outline" size={18} color={colors.primary} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('NotificationSettingsScreen')}
            />
            <ListItem
              title="Delete Account"
              subtitle="Permanent account removal"
              left={<Ionicons name="trash-outline" size={18} color={colors.danger} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('DeleteAccountScreen')}
            />
          </Card>
        </Section>

        <Section title="Preferences">
          <Card>
            <ListItem
              title="App Preferences"
              subtitle="Currency, theme"
              left={<Ionicons name="options-outline" size={18} color={colors.primary} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('AppPreferencesScreen')}
            />
            <ListItem
              title="Language"
              subtitle="English"
              left={<Ionicons name="language-outline" size={18} color={colors.primary} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('LanguageScreen')}
            />
            <ListItem
              title="Privacy"
              subtitle="Policies and terms"
              left={<Ionicons name="lock-closed-outline" size={18} color={colors.primary} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('PrivacyScreen')}
            />
          </Card>
        </Section>

        <Section title="Support">
          <Card>
            <ListItem
              title="Support Ticket"
              subtitle="Reach out to support"
              left={<Ionicons name="help-circle-outline" size={18} color={colors.primary} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('SupportTicketListScreen')}
            />
            <ListItem
              title="FAQ"
              subtitle="Help and guides"
              left={<Ionicons name="information-circle-outline" size={18} color={colors.primary} />}
              right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
              onPress={() => navigation.navigate('FaqScreen')}
            />
          </Card>
        </Section>

        <Card style={styles.logoutCard}>
          <ListItem
            title="Logout"
            subtitle="Sign out of your account"
            left={<Ionicons name="log-out-outline" size={18} color={colors.danger} />}
            onPress={signOut}
          />
        </Card>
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

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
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
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    heroText: {
      flex: 1,
    },
    heroName: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.white,
    },
    heroEmail: {
      marginTop: spacing.xxs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroUsername: {
      marginTop: spacing.xxs,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: 'rgba(255,255,255,0.95)',
    },
    heroPhone: {
      marginTop: spacing.xxs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.8)',
    },
    heroBadge: {
      marginTop: spacing.xs,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    heroBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.white,
    },
    editIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: 'rgba(255,255,255,0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroStats: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    heroStat: {
      flex: 1,
      alignItems: 'center',
    },
    heroStatLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.8)',
    },
    heroStatValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.white,
    },
    heroDivider: {
      width: 1,
      height: 28,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    quickRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    quickAction: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? '#121B16' : colors.surfaceAlt,
    },
    quickLabel: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    statusRow: {
      flexDirection: 'row',
      gap: spacing.s,
      flexWrap: 'wrap',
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
      backgroundColor: isDark ? 'rgba(248,113,113,0.2)' : 'rgba(239, 68, 68, 0.12)',
    },
    pillLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.text,
    },
    logoutCard: {
      marginTop: spacing.m,
    },
  });
