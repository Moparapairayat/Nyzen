import React, { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

type ActiveDevice = {
  id: number | string;
  name?: string;
  platform?: string;
  location?: string;
  last_active?: string;
  current?: boolean;
};

export function ActiveDevicesScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const devicesQuery = useQuery({
    queryKey: ['active-devices'],
    queryFn: () => userService.getActiveDevices(),
  });

  const revokeMutation = useMutation({
    mutationFn: (deviceId: string | number) => userService.revokeActiveDevice(deviceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['active-devices'] });
    },
    onError: (error) => {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not sign out this device.'));
    },
  });

  const revokeAllMutation = useMutation({
    mutationFn: () => userService.revokeAllActiveDevices(),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['active-devices'] });
      const revokedCount = Number((result as any)?.revoked_count ?? 0);
      Alert.alert('Done', revokedCount > 0 ? `${revokedCount} devices signed out.` : 'No other devices found.');
    },
    onError: (error) => {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not sign out devices.'));
    },
  });

  const devices = useMemo(() => {
    const rows = (devicesQuery.data?.devices ?? []) as ActiveDevice[];
    return Array.isArray(rows) ? rows : [];
  }, [devicesQuery.data]);
  const currentDevices = useMemo(() => devices.filter((device) => device.current), [devices]);
  const otherDevices = useMemo(() => devices.filter((device) => !device.current), [devices]);
  const activeCount = devices.length;
  const isBusy = revokeMutation.isPending || revokeAllMutation.isPending;

  const handleSignOut = (deviceId: string | number) => {
    Alert.alert('Sign out device', 'This device will be signed out from your account.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => revokeMutation.mutate(deviceId) },
    ]);
  };

  const handleSignOutAll = () => {
    Alert.alert('Sign out all devices', 'This will sign you out from all devices except this one.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => revokeAllMutation.mutate() },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Active Devices" subtitle={`${activeCount} devices signed in`} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {devicesQuery.isLoading ? (
          <Card>
            <Text style={styles.loadingText}>Loading active devices...</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Current Session</Text>
          {currentDevices.length > 0 ? (
            currentDevices.map((device) => (
              <View key={String(device.id)} style={styles.deviceCard}>
                <View style={styles.deviceHeader}>
                  <View style={styles.deviceIcon}>
                    <Ionicons name={iconFromPlatform(device.platform, true)} size={18} color={colors.primary} />
                  </View>
                  <View style={styles.deviceInfo}>
                    <Text style={styles.deviceName}>{device.name ?? 'Current Device'}</Text>
                    <Text style={styles.deviceMeta}>{device.location ?? 'Unknown location'}</Text>
                  </View>
                  <View style={styles.currentBadge}>
                    <Ionicons name="checkmark-circle" size={12} color={colors.success} />
                    <Text style={styles.currentText}>Current</Text>
                  </View>
                </View>
                <Text style={styles.deviceStatus}>{device.last_active ?? 'Active now'}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>No current session found.</Text>
          )}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Other Devices</Text>
          {otherDevices.length > 0 ? (
            otherDevices.map((device) => (
              <ListItem
                key={String(device.id)}
                title={device.name ?? 'Unknown Device'}
                subtitle={`${device.location ?? 'Unknown location'} - ${device.last_active ?? 'Unknown'}`}
                left={<Ionicons name={iconFromPlatform(device.platform, false)} size={18} color={colors.primary} />}
                right={
                  <Pressable
                    style={[styles.signOutButton, isBusy && styles.signOutButtonDisabled]}
                    onPress={() => handleSignOut(device.id)}
                    disabled={isBusy}
                  >
                    <Text style={styles.signOutText}>Sign out</Text>
                  </Pressable>
                }
              />
            ))
          ) : (
            <Text style={styles.emptyText}>No other active devices.</Text>
          )}
        </Card>

        <Button
          label={revokeAllMutation.isPending ? 'Signing out...' : 'Sign out all devices'}
          variant="secondary"
          onPress={handleSignOutAll}
          disabled={isBusy || otherDevices.length === 0}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function iconFromPlatform(platform: string | undefined, preferPhone: boolean) {
  const value = String(platform ?? '').toLowerCase();
  if (value === 'ios' || value === 'android') return 'phone-portrait-outline';
  if (value === 'web' || value === 'windows' || value === 'macos') return 'laptop-outline';
  return preferPhone ? 'phone-portrait-outline' : 'hardware-chip-outline';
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
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.s,
    },
    deviceCard: {
      padding: spacing.m,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    deviceHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    deviceIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(34,197,94,0.18)' : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    deviceInfo: {
      flex: 1,
    },
    deviceName: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    deviceMeta: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    deviceStatus: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.success,
    },
    currentBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : 'rgba(22,163,74,0.12)',
    },
    currentText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.success,
    },
    signOutButton: {
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    signOutButtonDisabled: {
      opacity: 0.6,
    },
    signOutText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.danger,
    },
  });
