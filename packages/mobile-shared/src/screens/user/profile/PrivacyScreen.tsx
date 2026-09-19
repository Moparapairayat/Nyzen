import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader, SettingsGroup, SettingsRow, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

type Prefs = { dataSharing: boolean; analytics: boolean; personalized: boolean };

export function PrivacyScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [prefs, setPrefs] = useState<Prefs>({ dataSharing: false, analytics: true, personalized: false });
  const [saved, setSaved] = useState<Prefs | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['privacy-settings'],
    queryFn: () => userService.getPrivacySettings(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      userService.updatePrivacySettings({
        data_sharing_enabled: prefs.dataSharing,
        analytics_enabled: prefs.analytics,
        personalized_ads_enabled: prefs.personalized,
      }),
    onSuccess: () => {
      setSaved(prefs);
      queryClient.invalidateQueries({ queryKey: ['privacy-settings'] });
    },
    onError: (error) => {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not update privacy settings.'));
    },
  });

  const exportMutation = useMutation({
    mutationFn: () => userService.requestPrivacyDataExport(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['privacy-settings'] });
      Alert.alert('Request received', "We're preparing a copy of your data and will let you know when it's ready.");
    },
    onError: (error) => {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not request data export.'));
    },
  });

  useEffect(() => {
    if (saved) return;
    const payload = settingsQuery.data?.settings;
    if (!payload || typeof payload !== 'object') return;
    const loaded: Prefs = {
      dataSharing: Boolean(payload.data_sharing_enabled),
      analytics: Boolean(payload.analytics_enabled ?? true),
      personalized: Boolean(payload.personalized_ads_enabled),
    };
    setPrefs(loaded);
    setSaved(loaded);
  }, [settingsQuery.data, saved]);

  const set = (key: keyof Prefs) => (value: boolean) => setPrefs((previous) => ({ ...previous, [key]: value }));
  const dirty = saved ? (Object.keys(prefs) as Array<keyof Prefs>).some((key) => prefs[key] !== saved[key]) : false;

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Privacy" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>Choose how NyZen may use information about how you use the app.</Text>

        <SettingsGroup title="Your data">
          <SettingsRow
            icon="chart"
            title="Usage analytics"
            subtitle="Helps us find bugs and make the app faster"
            toggle={{ value: prefs.analytics, onChange: set('analytics') }}
          />
          <SettingsRow
            icon="sparkle"
            title="Personalised offers"
            subtitle="Suggestions based on how you use NyZen"
            toggle={{ value: prefs.personalized, onChange: set('personalized') }}
          />
          <SettingsRow
            icon="share"
            title="Anonymous data sharing"
            subtitle="Share data that can't identify you to improve services"
            toggle={{ value: prefs.dataSharing, onChange: set('dataSharing') }}
          />
        </SettingsGroup>

        <SettingsGroup title="Policies">
          <SettingsRow
            icon="file"
            title="Privacy policy"
            subtitle="How we collect, use and protect data"
            onPress={() => Alert.alert('Coming soon', 'The privacy policy will be available here soon.')}
          />
          <SettingsRow
            icon="book"
            title="Terms of service"
            subtitle="The agreement for using NyZen"
            onPress={() => Alert.alert('Coming soon', 'The terms of service will be available here soon.')}
          />
        </SettingsGroup>

        <SettingsGroup title="Your information" footer="We'll prepare a copy of your account data and let you know when it's ready.">
          <SettingsRow
            icon="download"
            title="Request a copy of my data"
            busy={exportMutation.isPending}
            onPress={() => exportMutation.mutate()}
          />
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

const createStyles = (colors: ThemeColors) =>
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
    intro: {
      marginTop: spacing.xs,
      marginHorizontal: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.body,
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
