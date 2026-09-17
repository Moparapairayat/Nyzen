import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Button, Card, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { useAuth } from '../../../auth/AuthProvider';
import { canUseBiometrics, promptBiometric } from '../../../services/biometrics';
import { biometricStore } from '../../../services/biometricStore';
import { useTheme } from '../../../hooks/useTheme';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

import { userImages } from '../../../media/userImages';
export function SetupBiometricScreen() {
  const navigation = useNavigation<any>();
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAvailable, setIsAvailable] = useState<boolean | null>(null);
  const [isEnabled, setIsEnabled] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const available = await canUseBiometrics();
      const localState = await biometricStore.get();
      if (!mounted) return;
      setIsAvailable(available);

      let resolvedEnabled = Boolean(localState.enabled);
      try {
        const response = await authService.getSecurityStatus();
        const remoteEnabled = Boolean(response.data?.biometric_enabled);
        resolvedEnabled = remoteEnabled;

        if (remoteEnabled && !localState.enabled) {
          await biometricStore.enable(session ?? localState.session ?? undefined);
        }
        if (!remoteEnabled && localState.enabled) {
          await biometricStore.disable();
        }
      } catch {
        // Keep setup usable even if network is temporarily unavailable.
      }

      if (!mounted) return;
      setIsEnabled(resolvedEnabled);
    })();
    return () => {
      mounted = false;
    };
  }, [session]);

  const handleEnable = async () => {
    setIsLoading(true);
    const available = await canUseBiometrics();
    if (!available) {
      Alert.alert('Biometric unavailable', 'Enable fingerprint/face on your device first.');
      setIsLoading(false);
      return;
    }
    const result = await promptBiometric('Enable biometric sign-in');
    if (!result.success) {
      setIsLoading(false);
      return;
    }
    try {
      await authService.setBiometric({ enabled: true });
      await biometricStore.enable(session ?? undefined);
      setIsEnabled(true);
      Alert.alert('Enabled', 'Biometric sign-in has been enabled.');
    } catch (error) {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not enable biometric right now.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleDisable = async () => {
    setIsLoading(true);
    try {
      await authService.setBiometric({ enabled: false });
      await biometricStore.disable();
      setIsEnabled(false);
      Alert.alert('Disabled', 'Biometric sign-in has been disabled.');
    } catch (error) {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not disable biometric right now.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleTest = async () => {
    const available = await canUseBiometrics();
    if (!available) {
      Alert.alert('Biometric unavailable', 'Enable fingerprint/face on your device first.');
      return;
    }
    const result = await promptBiometric('Confirm your biometric');
    if (result.success) {
      Alert.alert('Success', 'Biometric verification completed.');
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Touch/Face ID"
        subtitle="Use your biometric to sign in faster and keep your account secure."
        logoSource={userImages.logoIcon}
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Enable biometric sign-in</Text>
            <Text style={styles.cardSubtitle}>
              Approve logins and payments with a single touch or glance.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="finger-print-outline" size={16} color={colors.primary} />
          </View>
        </View>
        <View style={styles.statusRow}>
          <View style={[styles.statusPill, isEnabled && styles.statusPillOn]}>
            <Ionicons
              name={isEnabled ? 'checkmark-circle' : 'lock-closed-outline'}
              size={12}
              color={isEnabled ? colors.success : colors.muted}
            />
            <Text style={[styles.statusText, isEnabled && styles.statusTextOn]}>
              {isEnabled ? 'Enabled' : 'Not enabled'}
            </Text>
          </View>
          <View style={styles.statusPill}>
            <Ionicons
              name={isAvailable ? 'checkmark-circle-outline' : 'alert-circle-outline'}
              size={12}
              color={isAvailable ? colors.success : colors.warning}
            />
            <Text style={styles.statusText}>
              {isAvailable ? 'Device supported' : 'Not available'}
            </Text>
          </View>
        </View>
        <View style={styles.featureRow}>
          <View style={styles.featureDot} />
          <Text style={styles.featureText}>Faster access to your account.</Text>
        </View>
        <View style={styles.featureRow}>
          <View style={styles.featureDot} />
          <Text style={styles.featureText}>Extra protection on transactions.</Text>
        </View>
        <View style={styles.featureRow}>
          <View style={styles.featureDot} />
          <Text style={styles.featureText}>Works with supported devices.</Text>
        </View>
      </Card>
      {isEnabled ? (
        <View style={styles.actionRow}>
          <Button
            label={isLoading ? 'Updating...' : 'Test biometric'}
            style={styles.primaryAction}
            onPress={handleTest}
            disabled={isLoading}
          />
          <Button
            label={isLoading ? 'Updating...' : 'Disable'}
            variant="secondary"
            style={styles.secondary}
            onPress={handleDisable}
            disabled={isLoading}
          />
        </View>
      ) : (
        <Button
          label={isLoading ? 'Enabling...' : 'Enable Touch/Face ID'}
          style={styles.primaryAction}
          onPress={handleEnable}
          disabled={isLoading}
        />
      )}
      <Button
        label="Skip for now"
        variant="secondary"
        style={styles.secondary}
        onPress={() => {
          if (navigation.canGoBack()) navigation.goBack();
        }}
        disabled={isLoading}
      />
      <Pressable style={styles.helpRow}>
        <Ionicons name="help-circle-outline" size={14} color={colors.muted} />
        <Text style={styles.helpText}>Biometric data stays on device, only your preference is synced.</Text>
      </Pressable>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
  content: {
    paddingTop: spacing.l,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.bold,
    color: colors.text,
  },
  cardHeader: {
    position: 'relative',
    paddingRight: 44,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.m,
    marginBottom: spacing.s,
  },
  cardBadge: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  cardSubtitle: {
    marginTop: spacing.xs,
    marginBottom: spacing.m,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.s,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.s,
    marginBottom: spacing.m,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.s,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
  },
  statusPillOn: {
    backgroundColor: 'rgba(22,163,74,0.12)',
  },
  statusText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    color: colors.muted,
  },
  statusTextOn: {
    color: colors.success,
  },
  featureDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    marginRight: spacing.s,
  },
  featureText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.body,
    fontFamily: fonts.regular,
  },
  primaryAction: {
    width: '100%',
  },
  actionRow: {
    width: '100%',
    gap: spacing.s,
  },
  secondary: {
    marginTop: spacing.s,
    width: '100%',
  },
  helpRow: {
    marginTop: spacing.s,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    justifyContent: 'center',
  },
  helpText: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    fontFamily: fonts.regular,
    textAlign: 'center',
  },
  });
