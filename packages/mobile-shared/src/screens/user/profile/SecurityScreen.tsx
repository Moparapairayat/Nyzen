import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Button, Card, ListItem, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { canUseBiometrics, promptBiometric } from '../../../services/biometrics';
import { biometricStore } from '../../../services/biometricStore';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { authService } from '../../../services/ui/auth';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

export function SecurityScreen() {
  const navigation = useNavigation<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [loginAlerts, setLoginAlerts] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    let mounted = true;
    const loadSecurity = async () => {
      const local = await biometricStore.get();
      if (mounted) {
        setBiometricEnabled(Boolean(local.enabled));
      }
      try {
        const response = await authService.getSecurityStatus();
        if (!mounted) return;
        const remoteEnabled = Boolean(response.data?.biometric_enabled);
        setBiometricEnabled(remoteEnabled);
        setTwoFactorEnabled(Boolean((response.data as any)?.two_factor_enabled));
        if (remoteEnabled !== Boolean(local.enabled)) {
          if (remoteEnabled) {
            await biometricStore.enable(session ?? undefined);
          } else {
            await biometricStore.disable();
          }
        }
      } catch {
        // Keep local fallback for offline/unreachable API.
      }
      try {
        const settings = await userService.getNotificationSettings();
        const payload = settings ?? {};
        if (!mounted) return;
        setLoginAlerts(Boolean((payload as any).login_alerts ?? (payload as any).loginAlerts ?? true));
      } catch {
        // Keep default local value when settings API is unavailable.
      }
    };
    void loadSecurity();
    return () => {
      mounted = false;
    };
  }, [session]);

  const handleBiometricToggle = async () => {
    if (isUpdating) return;
    if (biometricEnabled) {
      setIsUpdating(true);
      try {
        await authService.setBiometric({ enabled: false });
        await biometricStore.disable();
        setBiometricEnabled(false);
      } catch {
        Alert.alert('Failed', 'Could not update biometric preference right now.');
      } finally {
        setIsUpdating(false);
      }
      return;
    }
    const available = await canUseBiometrics();
    if (!available) {
      Alert.alert('Biometric unavailable', 'Enable fingerprint/face on your device first.');
      return;
    }
    const result = await promptBiometric('Enable biometric login');
    if (!result.success) return;
    setIsUpdating(true);
    try {
      await authService.setBiometric({ enabled: true });
      await biometricStore.enable(session ?? undefined);
      setBiometricEnabled(true);
    } catch {
      Alert.alert('Failed', 'Could not update biometric preference right now.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleTwoFactorToggle = async () => {
    if (isUpdating) return;
    const next = !twoFactorEnabled;
    try {
      setIsUpdating(true);
      const response = await userService.setTwoFactorSecurity({ enabled: next });
      setTwoFactorEnabled(Boolean(response?.two_factor_enabled ?? next));
    } catch (error) {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not update two-factor setting.'));
    } finally {
      setIsUpdating(false);
    }
  };

  const handleLoginAlertsToggle = async () => {
    if (isUpdating) return;
    const next = !loginAlerts;
    try {
      setIsUpdating(true);
      await userService.updateNotificationSettings({
        login_alerts: next,
      });
      setLoginAlerts(next);
    } catch (error) {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not update login alerts.'));
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSignOutAllDevices = async () => {
    if (isUpdating) return;
    try {
      setIsUpdating(true);
      const response = await userService.revokeAllActiveDevices();
      const revokedCount = Number((response as any)?.revoked_count ?? 0);
      Alert.alert('Done', revokedCount > 0 ? `${revokedCount} devices signed out.` : 'No other active devices found.');
    } catch (error) {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not sign out devices.'));
    } finally {
      setIsUpdating(false);
    }
  };

  const score = useMemo(() => {
    const points = (biometricEnabled ? 30 : 0) + (twoFactorEnabled ? 40 : 0) + (loginAlerts ? 30 : 0);
    return Math.min(100, points);
  }, [biometricEnabled, twoFactorEnabled, loginAlerts]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Security" subtitle="Protect your account" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.scoreCard}>
          <View style={styles.scoreHeader}>
            <View>
              <Text style={styles.scoreTitle}>Security Score</Text>
              <Text style={styles.scoreSubtitle}>Your account protection level</Text>
            </View>
            <View style={styles.scoreBadge}>
              <Text style={styles.scoreValue}>{score}%</Text>
            </View>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${score}%` }]} />
          </View>
          <View style={styles.scoreRow}>
            <Text style={styles.scoreHint}>Enable all options to reach 100%.</Text>
            <Pressable style={styles.scoreAction} onPress={() => navigation.navigate('TwoFactorSetupScreen')}>
              <Text style={styles.scoreActionText}>Improve</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.primary} />
            </Pressable>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Access</Text>
          <ListItem
            title="Change PIN"
            subtitle="Update your transaction PIN"
            left={<Ionicons name="key-outline" size={18} color={colors.primary} />}
            right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
            onPress={() => navigation.navigate('ChangePinScreen')}
          />
          <ListItem
            title="Biometric Login"
            subtitle="Fingerprint or face unlock"
            left={<Ionicons name="finger-print-outline" size={18} color={colors.primary} />}
            right={<Toggle enabled={biometricEnabled} onToggle={handleBiometricToggle} styles={styles} disabled={isUpdating} />}
          />
          <ListItem
            title="Two-Factor Auth"
            subtitle="Extra protection for sign-in"
            left={<Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />}
            right={<Toggle enabled={twoFactorEnabled} onToggle={handleTwoFactorToggle} styles={styles} disabled={isUpdating} />}
            onPress={() => navigation.navigate('TwoFactorSetupScreen')}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Alerts</Text>
          <ListItem
            title="Login Alerts"
            subtitle="Get notified on new device login"
            left={<Ionicons name="notifications-outline" size={18} color={colors.primary} />}
            right={<Toggle enabled={loginAlerts} onToggle={handleLoginAlertsToggle} styles={styles} disabled={isUpdating} />}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Session Management</Text>
          <ListItem
            title="Active Devices"
            subtitle="Manage devices signed in"
            left={<Ionicons name="phone-portrait-outline" size={18} color={colors.primary} />}
            right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
            onPress={() => navigation.navigate('ActiveDevicesScreen')}
          />
          <ListItem
            title="Sign out all devices"
            subtitle="Require login on all devices"
            left={<Ionicons name="log-out-outline" size={18} color={colors.danger} />}
            onPress={handleSignOutAllDevices}
          />
        </Card>

        <Button label="Review Security Tips" variant="secondary" />
      </ScrollView>
    </SafeAreaView>
  );
}

function Toggle({
  enabled,
  onToggle,
  styles,
  disabled = false,
}: {
  enabled: boolean;
  onToggle: () => void;
  styles: ReturnType<typeof createStyles>;
  disabled?: boolean;
}) {
  return (
    <Pressable onPress={onToggle} style={[styles.toggle, enabled && styles.toggleOn, disabled && styles.toggleDisabled]} disabled={disabled}>
      <View style={[styles.toggleKnob, enabled && styles.toggleKnobOn]} />
    </Pressable>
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
    scoreCard: {
      marginBottom: spacing.m,
    },
    scoreHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    scoreTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    scoreSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    scoreBadge: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scoreValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.primary,
    },
    progressTrack: {
      marginTop: spacing.s,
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
    scoreRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    scoreHint: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.muted,
    },
    scoreAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    scoreActionText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    toggle: {
      width: 46,
      height: 26,
      borderRadius: 13,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      padding: 3,
    },
    toggleOn: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.24)' : colors.primarySoft,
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
    toggleDisabled: {
      opacity: 0.6,
    },
  });
