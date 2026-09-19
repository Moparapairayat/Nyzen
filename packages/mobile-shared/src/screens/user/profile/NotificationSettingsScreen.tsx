import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { requestPushPermission, setPushSubscriptionEnabled } from '../../../services/notifications/oneSignal';
import { PageHeader, SettingsGroup, SettingsRow, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

type Prefs = {
  loginAlerts: boolean;
  transactionAlerts: boolean;
  promoAlerts: boolean;
  emailAlerts: boolean;
  pushAlerts: boolean;
};

const DEFAULTS: Prefs = { loginAlerts: true, transactionAlerts: true, promoAlerts: false, emailAlerts: true, pushAlerts: true };

export function NotificationSettingsScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [saved, setSaved] = useState<Prefs | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['notification-settings'],
    queryFn: () => userService.getNotificationSettings(),
  });

  useEffect(() => {
    if (saved) return;
    const payload = settingsQuery.data?.settings ?? settingsQuery.data;
    if (!payload || typeof payload !== 'object') return;
    const loaded: Prefs = {
      loginAlerts: Boolean(payload.login_alerts ?? payload.loginAlerts ?? true),
      transactionAlerts: Boolean(payload.transaction_alerts ?? payload.transactionAlerts ?? true),
      promoAlerts: Boolean(payload.promo_alerts ?? payload.promoAlerts ?? false),
      emailAlerts: Boolean(payload.email_alerts ?? payload.emailAlerts ?? true),
      pushAlerts: Boolean(payload.push_enabled ?? payload.pushAlerts ?? true),
    };
    setPrefs(loaded);
    setSaved(loaded);
  }, [settingsQuery.data, saved]);

  const saveMutation = useMutation({
    mutationFn: () =>
      userService.updateNotificationSettings({
        login_alerts: prefs.loginAlerts,
        transaction_alerts: prefs.transactionAlerts,
        promo_alerts: prefs.promoAlerts,
        email_alerts: prefs.emailAlerts,
        push_enabled: prefs.pushAlerts,
      }),
    onSuccess: () => {
      setSaved(prefs);
      queryClient.invalidateQueries({ queryKey: ['notification-settings'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (error) => {
      Alert.alert('Update failed', extractApiErrorMessage(error, 'Could not update notification settings.'));
    },
  });

  const set = (key: keyof Prefs) => (value: boolean) => setPrefs((previous) => ({ ...previous, [key]: value }));

  const handlePushToggle = async (next: boolean) => {
    if (next) {
      const status = await requestPushPermission();
      if (status === 'denied') {
        Alert.alert('Allow notifications', 'Turn on notifications for NyZen in your phone settings to get instant alerts.');
        return;
      }
      if (status === 'unavailable') {
        Alert.alert('Push setup pending', 'Add EXPO_PUBLIC_ONESIGNAL_APP_ID and rebuild the app to activate native push delivery.');
      }
    }
    await setPushSubscriptionEnabled(next);
    set('pushAlerts')(next);
  };

  const dirty = saved ? (Object.keys(prefs) as Array<keyof Prefs>).some((key) => prefs[key] !== saved[key]) : false;

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Notifications" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {settingsQuery.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : null}

        <SettingsGroup title="How we reach you">
          <SettingsRow
            icon="bell"
            title="Push notifications"
            subtitle="Instant alerts on this phone"
            toggle={{ value: prefs.pushAlerts, onChange: (value) => void handlePushToggle(value) }}
          />
          <SettingsRow icon="mail" title="Email" subtitle="Receipts and account updates" toggle={{ value: prefs.emailAlerts, onChange: set('emailAlerts') }} />
        </SettingsGroup>

        <SettingsGroup title="Account activity" footer="We always tell you about security issues, even with these off.">
          <SettingsRow
            icon="send"
            title="Payments and transfers"
            subtitle="Money in and out, card payments"
            toggle={{ value: prefs.transactionAlerts, onChange: set('transactionAlerts') }}
          />
          <SettingsRow
            icon="shieldCheck"
            title="New logins"
            subtitle="Sign-ins from a new device"
            toggle={{ value: prefs.loginAlerts, onChange: set('loginAlerts') }}
          />
        </SettingsGroup>

        <SettingsGroup title="From NyZen">
          <SettingsRow icon="giftCard" title="Offers and news" subtitle="Rewards, deals and new features" toggle={{ value: prefs.promoAlerts, onChange: set('promoAlerts') }} />
        </SettingsGroup>
      </ScrollView>

      {dirty || saveMutation.isPending ? (
        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
            onPress={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            accessibilityRole="button"
          >
            {saveMutation.isPending ? <ActivityIndicator color={colors.white} /> : <Text style={styles.saveText}>Save changes</Text>}
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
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
    loading: {
      marginTop: spacing.m,
      alignItems: 'center',
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    saveButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    saveText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
