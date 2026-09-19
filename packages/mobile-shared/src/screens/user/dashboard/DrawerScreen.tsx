import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon, IoniconName } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, ListItem, TopBar, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';

type QuickLink = {
  title: string;
  subtitle: string;
  icon: IoniconName;
  onPress: () => void;
};

export function DrawerScreen() {
  const navigation = useNavigation<any>();
  const { session, signOut } = useAuth();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const profileQuery = useQuery({
    queryKey: ['user-info'],
    queryFn: () => userService.getUserInfo(),
  });

  const generalQuery = useQuery({
    queryKey: ['general-setting'],
    queryFn: () => userService.getGeneralSettings(),
  });

  const moduleQuery = useQuery({
    queryKey: ['module-setting'],
    queryFn: () => userService.getModuleSettings(),
  });

  const profile = {
    ...(session?.user ?? {}),
    ...((profileQuery.data?.user && typeof profileQuery.data.user === 'object' ? profileQuery.data.user : {}) as Record<string, any>),
  };

  const name =
    [profile.firstname, profile.lastname].filter(Boolean).join(' ') ||
    String(profile.name ?? '').trim() ||
    'NyZen User';
  const usernameRaw = String(profile.username ?? profile.user_name ?? '').trim();
  const username = usernameRaw ? `@${usernameRaw.replace(/^@+/, '')}` : 'Profile not completed';
  const email = String(profile.email ?? generalQuery.data?.support_email ?? 'Not available').trim();
  const appName = String(generalQuery.data?.app_name ?? 'NyZen').trim();
  const maintenanceMode = moduleQuery.data?.module_setting?.maintenance_mode === true || moduleQuery.data?.module_setting?.maintenance_mode === 1;

  const quickLinks = useMemo<QuickLink[]>(
    () => [
      {
        title: 'Home',
        subtitle: 'Wallet overview and services',
        icon: 'home-outline',
        onPress: () => navigation.navigate('HomeScreen'),
      },
      {
        title: 'Profile & Settings',
        subtitle: 'Manage account and preferences',
        icon: 'person-outline',
        onPress: () => navigation.navigate('ProfileAndSettingsScreen'),
      },
      {
        title: 'Transaction History',
        subtitle: 'Recent wallet and service activity',
        icon: 'time-outline',
        onPress: () => navigation.navigate('TransactionHistoryScreen'),
      },
      {
        title: 'Statements',
        subtitle: 'Monthly and custom statements',
        icon: 'document-text-outline',
        onPress: () => navigation.navigate('StatementScreen'),
      },
    ],
    [navigation],
  );

  const supportLinks = useMemo<QuickLink[]>(
    () => [
      {
        title: 'Support Tickets',
        subtitle: 'Track and respond to open issues',
        icon: 'help-circle-outline',
        onPress: () => navigation.navigate('SupportTicketListScreen'),
      },
      {
        title: 'FAQ',
        subtitle: 'Common answers and help guides',
        icon: 'information-circle-outline',
        onPress: () => navigation.navigate('FaqScreen'),
      },
      {
        title: 'Policies',
        subtitle: 'Review privacy and service pages',
        icon: 'document-outline',
        onPress: () => navigation.navigate('PageContentScreen'),
      },
      {
        title: 'System Status',
        subtitle: 'Current module and maintenance state',
        icon: 'shield-checkmark-outline',
        onPress: () => navigation.navigate('MaintenanceContentScreen'),
      },
    ],
    [navigation],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Menu" subtitle="Live account shortcuts" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <UserAvatar user={profile} name={name} size={58} imageSize={42} style={styles.avatarWrap} />
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroLabel}>{appName}</Text>
              <Text style={styles.heroTitle}>{name}</Text>
              <Text style={styles.heroSubtitle}>{username}</Text>
              <Text style={styles.heroCaption}>{email}</Text>
            </View>
            <Pressable style={styles.heroBadge} onPress={() => navigation.navigate('ProfileAndSettingsScreen')}>
              <AppIcon ionicon="create-outline" size={16} color={colors.white} />
            </Pressable>
          </View>

          <View style={styles.heroMetaRow}>
            <View style={styles.heroMetaPill}>
              <AppIcon ionicon={maintenanceMode ? 'build-outline' : 'shield-checkmark-outline'} size={12} color={colors.white} />
              <Text style={styles.heroMetaText}>{maintenanceMode ? 'Maintenance' : 'Operational'}</Text>
            </View>
            <View style={styles.heroMetaPill}>
              <AppIcon ionicon="mail-outline" size={12} color={colors.white} />
              <Text numberOfLines={1} style={styles.heroMetaText}>{email}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Quick Access</Text>
          {quickLinks.map((item, index) => (
            <ListItem
              key={item.title}
              title={item.title}
              subtitle={item.subtitle}
              left={<AppIcon ionicon={item.icon} size={18} color={colors.primary} />}
              right={<AppIcon ionicon="chevron-forward" size={16} color={colors.body} />}
              onPress={item.onPress}
              noDivider={index === quickLinks.length - 1}
            />
          ))}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Support & Info</Text>
          {supportLinks.map((item, index) => (
            <ListItem
              key={item.title}
              title={item.title}
              subtitle={item.subtitle}
              left={<AppIcon ionicon={item.icon} size={18} color={colors.primary} />}
              right={<AppIcon ionicon="chevron-forward" size={16} color={colors.body} />}
              onPress={item.onPress}
              noDivider={index === supportLinks.length - 1}
            />
          ))}
        </Card>

        <Button
          label="Logout"
          variant="danger"
          leftIcon={<AppIcon ionicon="log-out-outline" size={16} color={colors.white} />}
          onPress={() => void signOut()}
        />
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
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    avatarWrap: {
      borderColor: 'rgba(255,255,255,0.22)',
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.84)',
    },
    heroTitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 18,
      lineHeight: 24,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: 2,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
    },
    heroCaption: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.88)',
    },
    heroBadge: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.18)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
    },
    heroMetaRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroMetaPill: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      borderRadius: radius.max,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
    },
    heroMetaText: {
      flexShrink: 1,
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
  });
