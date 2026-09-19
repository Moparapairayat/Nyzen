import React, { useMemo } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { PageHeader, SettingsGroup, fonts, radius, spacing } from '../../../components/ui';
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

function iconFromPlatform(platform: string | undefined): AppIconName {
  const value = String(platform ?? '').toLowerCase();
  if (value === 'web' || value === 'windows' || value === 'macos') return 'laptop';
  return 'phone';
}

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
  const currentDevices = devices.filter((device) => device.current);
  const otherDevices = devices.filter((device) => !device.current);
  const isBusy = revokeMutation.isPending || revokeAllMutation.isPending;

  const handleSignOut = (device: ActiveDevice) => {
    Alert.alert('Sign out this device?', `${device.name ?? 'This device'} will need to log in again.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => revokeMutation.mutate(device.id) },
    ]);
  };

  const handleSignOutAll = () => {
    Alert.alert('Sign out other devices?', 'Every device except this phone will need to log in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => revokeAllMutation.mutate() },
    ]);
  };

  const renderDevice = (device: ActiveDevice, current: boolean) => (
    <View key={String(device.id)} style={styles.device}>
      <View style={[styles.deviceIcon, current && styles.deviceIconCurrent]}>
        <AppIcon name={iconFromPlatform(device.platform)} size={20} color={current ? colors.white : colors.primary} />
      </View>
      <View style={styles.deviceText}>
        <Text style={styles.deviceName} numberOfLines={1}>
          {device.name ?? (current ? 'This device' : 'Unknown device')}
        </Text>
        <Text style={styles.deviceMeta} numberOfLines={1}>
          {[device.location ?? 'Unknown location', current ? 'Active now' : device.last_active].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {current ? (
        <View style={styles.currentTag}>
          <Text style={styles.currentText}>This phone</Text>
        </View>
      ) : (
        <Pressable
          style={({ pressed }) => [styles.signOutButton, pressed && styles.pressed, isBusy && styles.disabled]}
          onPress={() => handleSignOut(device)}
          disabled={isBusy}
          accessibilityRole="button"
          accessibilityLabel={`Sign out ${device.name ?? 'device'}`}
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Active devices" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          {devices.length ? `${devices.length} ${devices.length === 1 ? 'device is' : 'devices are'} signed in to your account.` : 'Devices signed in to your account.'}
        </Text>

        {devicesQuery.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <>
            <SettingsGroup title="This device">
              {currentDevices.length ? (
                currentDevices.map((device) => renderDevice(device, true))
              ) : (
                <Text style={styles.empty}>We couldn't identify this device.</Text>
              )}
            </SettingsGroup>

            <SettingsGroup title="Other devices" footer="Don't recognise a device? Sign it out, then change your PIN in Security.">
              {otherDevices.length ? (
                otherDevices.map((device) => renderDevice(device, false))
              ) : (
                <Text style={styles.empty}>No other devices are signed in.</Text>
              )}
            </SettingsGroup>
          </>
        )}
      </ScrollView>

      {otherDevices.length > 0 ? (
        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [styles.allButton, pressed && styles.pressed, isBusy && styles.disabled]}
            onPress={handleSignOutAll}
            disabled={isBusy}
            accessibilityRole="button"
          >
            {revokeAllMutation.isPending ? (
              <ActivityIndicator color={colors.danger} />
            ) : (
              <>
                <AppIcon name="logOut" size={18} color={colors.danger} weight="bold" />
                <Text style={styles.allText}>Sign out all other devices</Text>
              </>
            )}
          </Pressable>
        </View>
      ) : null}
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
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.8,
    },
    disabled: {
      opacity: 0.5,
    },
    intro: {
      marginTop: spacing.xs,
      marginHorizontal: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    loading: {
      marginTop: spacing.xl,
      alignItems: 'center',
    },
    device: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    deviceIcon: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    deviceIconCurrent: {
      backgroundColor: colors.primary,
    },
    deviceText: {
      flex: 1,
      minWidth: 0,
    },
    deviceName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    deviceMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    currentTag: {
      paddingHorizontal: 8,
      height: 24,
      borderRadius: 12,
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    currentText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    signOutButton: {
      paddingHorizontal: spacing.s + 4,
      height: 32,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC',
    },
    signOutText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.danger,
    },
    empty: {
      paddingVertical: spacing.m,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    allButton: {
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
    allText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.danger,
    },
  });
