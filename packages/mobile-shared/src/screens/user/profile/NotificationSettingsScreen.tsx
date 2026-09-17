import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import {
  requestPushPermission,
  setPushSubscriptionEnabled,
} from '../../../services/notifications/oneSignal';
import { Button, Card, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

export function NotificationSettingsScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [loginAlerts, setLoginAlerts] = useState(true);
  const [transactionAlerts, setTransactionAlerts] = useState(true);
  const [promoAlerts, setPromoAlerts] = useState(false);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [pushAlerts, setPushAlerts] = useState(true);
  const [isSettingsLoaded, setIsSettingsLoaded] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['notification-settings'],
    queryFn: () => userService.getNotificationSettings(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      userService.updateNotificationSettings({
        login_alerts: loginAlerts,
        transaction_alerts: transactionAlerts,
        promo_alerts: promoAlerts,
        email_alerts: emailAlerts,
        push_enabled: pushAlerts,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-settings'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      Alert.alert('Saved', 'Notification settings updated successfully.');
    },
    onError: (error) => {
      Alert.alert('Update failed', extractApiErrorMessage(error, 'Could not update notification settings.'));
    },
  });

  useEffect(() => {
    if (isSettingsLoaded) return;
    const payload = settingsQuery.data?.settings ?? settingsQuery.data;
    if (!payload || typeof payload !== 'object') return;
    setLoginAlerts(Boolean(payload.login_alerts ?? payload.loginAlerts ?? true));
    setTransactionAlerts(Boolean(payload.transaction_alerts ?? payload.transactionAlerts ?? true));
    setPromoAlerts(Boolean(payload.promo_alerts ?? payload.promoAlerts ?? false));
    setEmailAlerts(Boolean(payload.email_alerts ?? payload.emailAlerts ?? true));
    setPushAlerts(Boolean(payload.push_enabled ?? payload.pushAlerts ?? true));
    setIsSettingsLoaded(true);
  }, [settingsQuery.data, isSettingsLoaded]);

  const enabledCount = useMemo(() => {
    const values = [loginAlerts, transactionAlerts, promoAlerts, emailAlerts, pushAlerts];
    return values.filter(Boolean).length;
  }, [loginAlerts, transactionAlerts, promoAlerts, emailAlerts, pushAlerts]);

  const securityCount = useMemo(() => {
    const values = [loginAlerts, transactionAlerts];
    return values.filter(Boolean).length;
  }, [loginAlerts, transactionAlerts]);

  const channelCount = useMemo(() => {
    const values = [emailAlerts, pushAlerts];
    return values.filter(Boolean).length;
  }, [emailAlerts, pushAlerts]);

  const handlePushToggle = async () => {
    const next = !pushAlerts;
    if (next) {
      const status = await requestPushPermission();
      if (status === 'denied') {
        Alert.alert('Permission required', 'Allow push permission to receive instant NyZen alerts.');
        return;
      }

      if (status === 'unavailable') {
        Alert.alert(
          'Push setup pending',
          'Add EXPO_PUBLIC_ONESIGNAL_APP_ID and rebuild the app to activate native push delivery.',
        );
      }
    }

    await setPushSubscriptionEnabled(next);
    setPushAlerts(next);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Notification Settings" subtitle="Manage alerts and messages" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brandSoft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroTitle}>Alert Center</Text>
              <Text style={styles.heroSubtitle}>Stay informed with security and payment updates.</Text>
            </View>
            <View style={styles.heroIcon}>
              <Ionicons name="notifications" size={18} color={colors.white} />
            </View>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Active</Text>
              <Text style={styles.heroStatValue}>{enabledCount}/5</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Security</Text>
              <Text style={styles.heroStatValue}>{securityCount}/2</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Channels</Text>
              <Text style={styles.heroStatValue}>{channelCount}/2</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Security</Text>
          <ToggleRow
            title="Login Alerts"
            subtitle="New sign-ins and device changes"
            icon="shield-checkmark-outline"
            enabled={loginAlerts}
            onToggle={() => setLoginAlerts((prev) => !prev)}
            styles={styles}
            colors={colors}
          />
          <ToggleRow
            title="Transaction Alerts"
            subtitle="Payments and transfers"
            icon="swap-horizontal-outline"
            enabled={transactionAlerts}
            onToggle={() => setTransactionAlerts((prev) => !prev)}
            styles={styles}
            colors={colors}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Marketing</Text>
          <ToggleRow
            title="Promotions"
            subtitle="Deals and offers"
            icon="gift-outline"
            enabled={promoAlerts}
            onToggle={() => setPromoAlerts((prev) => !prev)}
            styles={styles}
            colors={colors}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Channels</Text>
          <ToggleRow
            title="Email Notifications"
            subtitle="Send alerts via email"
            icon="mail-outline"
            enabled={emailAlerts}
            onToggle={() => setEmailAlerts((prev) => !prev)}
            styles={styles}
            colors={colors}
          />
          <ToggleRow
            title="Push Notifications"
            subtitle="Secure alerts on this device"
            icon="notifications-outline"
            enabled={pushAlerts}
            onToggle={() => {
              void handlePushToggle();
            }}
            styles={styles}
            colors={colors}
          />
        </Card>

        <Button
          label={saveMutation.isPending ? 'Saving...' : 'Save Settings'}
          disabled={saveMutation.isPending || settingsQuery.isLoading}
          onPress={() => saveMutation.mutate()}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function ToggleRow({
  title,
  subtitle,
  icon,
  enabled,
  onToggle,
  styles,
  colors,
}: {
  title: string;
  subtitle: string;
  icon: string;
  enabled: boolean;
  onToggle: () => void;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon as any} size={18} color={colors.primary} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSubtitle}>{subtitle}</Text>
      </View>
      <Pressable onPress={onToggle} style={[styles.toggle, enabled && styles.toggleOn]}>
        <View style={[styles.toggleKnob, enabled && styles.toggleKnobOn]} />
      </Pressable>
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
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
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
      height: 24,
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.m,
    },
    rowIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(34,197,94,0.18)' : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.s,
    },
    rowText: {
      flex: 1,
    },
    rowTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    toggle: {
      width: 46,
      height: 26,
      borderRadius: 13,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      padding: 3,
    },
    toggleOn: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.22)' : colors.primarySoft,
    },
    toggleKnob: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.white,
    },
    toggleKnobOn: {
      marginLeft: 20,
      backgroundColor: colors.primary,
    },
  });
