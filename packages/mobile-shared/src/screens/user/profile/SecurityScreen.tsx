import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Svg, { Circle } from 'react-native-svg';
import { PageHeader, SettingsGroup, SettingsRow, fonts, radius, spacing } from '../../../components/ui';
import { canUseBiometrics, promptBiometric } from '../../../services/biometrics';
import { biometricStore } from '../../../services/biometricStore';
import { pinVault, useVaultPreference } from '../../../services/pinVault';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { authService } from '../../../services/ui/auth';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

const RING = 76;
const RING_STROKE = 7;
const RING_RADIUS = (RING - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export function SecurityScreen() {
  const navigation = useNavigation<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [loginAlerts, setLoginAlerts] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const vaultPreference = useVaultPreference();
  const [payFingerprintSupported, setPayFingerprintSupported] = useState(false);
  useEffect(() => {
    pinVault
      .isSupported()
      .then(setPayFingerprintSupported)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadSecurity = async () => {
      const local = await biometricStore.get();
      if (mounted) setBiometricEnabled(Boolean(local.enabled));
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
      Alert.alert('Fingerprint unavailable', 'Set up fingerprint or face unlock on your phone first.');
      return;
    }
    const result = await promptBiometric('Turn on fingerprint login');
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
      await userService.updateNotificationSettings({ login_alerts: next });
      setLoginAlerts(next);
    } catch (error) {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not update login alerts.'));
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSignOutAllDevices = () => {
    if (signingOut) return;
    Alert.alert(
      'Sign out other devices?',
      'Every other phone or browser signed in to your account will need to log in again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: async () => {
            try {
              setSigningOut(true);
              const response = await userService.revokeAllActiveDevices();
              const revokedCount = Number((response as any)?.revoked_count ?? 0);
              Alert.alert(
                'Done',
                revokedCount > 0 ? `${revokedCount} devices signed out.` : 'No other active devices found.',
              );
            } catch (error) {
              Alert.alert('Failed', extractApiErrorMessage(error, 'Could not sign out devices.'));
            } finally {
              setSigningOut(false);
            }
          },
        },
      ],
    );
  };

  const score = Math.min(100, (biometricEnabled ? 30 : 0) + (twoFactorEnabled ? 40 : 0) + (loginAlerts ? 30 : 0));
  const level = score >= 100 ? 'Strong' : score >= 60 ? 'Good' : 'Needs work';
  const levelColor = score >= 100 ? colors.success : score >= 60 ? colors.primary : colors.warning;
  const missing = [
    !twoFactorEnabled ? 'Turn on two-step login' : null,
    !biometricEnabled ? 'Use your fingerprint to log in' : null,
    !loginAlerts ? 'Get alerts for new logins' : null,
  ].filter(Boolean) as string[];

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Security" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.scoreCard}>
          <View style={styles.ring}>
            <Svg width={RING} height={RING} style={{ transform: [{ rotate: '-90deg' }] }}>
              <Circle
                cx={RING / 2}
                cy={RING / 2}
                r={RING_RADIUS}
                stroke={colors.surfaceAlt}
                strokeWidth={RING_STROKE}
                fill="none"
              />
              <Circle
                cx={RING / 2}
                cy={RING / 2}
                r={RING_RADIUS}
                stroke={levelColor}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={`${(RING_LENGTH * score) / 100} ${RING_LENGTH}`}
                fill="none"
              />
            </Svg>
            <Text style={styles.ringValue}>{score}</Text>
          </View>
          <View style={styles.scoreText}>
            <Text style={styles.scoreLabel}>Security level</Text>
            <Text style={[styles.scoreLevel, { color: levelColor }]}>{level}</Text>
            <Text style={styles.scoreHint}>
              {missing.length ? `${missing[0]} to raise it.` : 'Every protection is on. Nice work.'}
            </Text>
          </View>
        </View>

        <SettingsGroup title="Sign-in">
          <SettingsRow
            icon="key"
            title="Change PIN"
            subtitle="The PIN you use to approve payments"
            onPress={() => navigation.navigate('ChangePinScreen')}
          />
          <SettingsRow
            icon="fingerprint"
            title="Fingerprint login"
            subtitle="Unlock NyZen with fingerprint or face"
            toggle={{ value: biometricEnabled, onChange: () => void handleBiometricToggle(), disabled: isUpdating }}
          />
          <SettingsRow
            icon="fingerprint"
            title="Approve payments with fingerprint"
            subtitle={
              !payFingerprintSupported
                ? 'Set up a fingerprint on this phone first'
                : vaultPreference === 'on'
                  ? 'Touch the sensor instead of typing your PIN'
                  : vaultPreference === 'ask'
                    ? 'Turns on after your next PIN approval'
                    : 'Type your PIN for every payment'
            }
            toggle={{
              value: vaultPreference !== 'off',
              onChange: (next) => {
                if (next) {
                  pinVault.allow();
                  Alert.alert(
                    'Almost there',
                    "Approve your next payment with your PIN once, and we'll offer to use your fingerprint from then on.",
                  );
                } else {
                  void pinVault.forget(false);
                }
              },
              disabled: !payFingerprintSupported,
            }}
          />
          <SettingsRow
            icon="shieldCheck"
            title="Two-step login"
            subtitle="Ask for a code when you sign in"
            toggle={{ value: twoFactorEnabled, onChange: () => void handleTwoFactorToggle(), disabled: isUpdating }}
          />
        </SettingsGroup>

        <SettingsGroup title="Alerts">
          <SettingsRow
            icon="bell"
            title="New login alerts"
            subtitle="Tell me when a new device signs in"
            toggle={{ value: loginAlerts, onChange: () => void handleLoginAlertsToggle(), disabled: isUpdating }}
          />
        </SettingsGroup>

        <SettingsGroup title="Devices" footer="If you don't recognise a device, sign it out and change your PIN.">
          <SettingsRow
            icon="laptop"
            title="Active devices"
            subtitle="Phones and browsers signed in to your account"
            onPress={() => navigation.navigate('ActiveDevicesScreen')}
          />
          <SettingsRow
            icon="logOut"
            title="Sign out other devices"
            danger
            busy={signingOut}
            onPress={handleSignOutAllDevices}
          />
        </SettingsGroup>
      </ScrollView>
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
    scoreCard: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    ring: {
      width: RING,
      height: RING,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ringValue: {
      position: 'absolute',
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    scoreText: {
      flex: 1,
    },
    scoreLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    scoreLevel: {
      marginTop: 2,
      fontSize: 20,
      fontFamily: fonts.bold,
    },
    scoreHint: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
  });
