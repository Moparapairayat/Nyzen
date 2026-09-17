import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, ListItem, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

export function PrivacyScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, gradients } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [dataSharingEnabled, setDataSharingEnabled] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);
  const [personalizedAdsEnabled, setPersonalizedAdsEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['privacy-settings'],
    queryFn: () => userService.getPrivacySettings(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      userService.updatePrivacySettings({
        data_sharing_enabled: dataSharingEnabled,
        analytics_enabled: analyticsEnabled,
        personalized_ads_enabled: personalizedAdsEnabled,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['privacy-settings'] });
      Alert.alert('Saved', 'Privacy preferences updated.');
    },
    onError: (error) => {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not update privacy settings.'));
    },
  });

  const exportMutation = useMutation({
    mutationFn: () => userService.requestPrivacyDataExport(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['privacy-settings'] });
      Alert.alert('Request submitted', 'Your data export request has been queued.');
    },
    onError: (error) => {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not request data export.'));
    },
  });

  useEffect(() => {
    if (loaded) return;
    const payload = settingsQuery.data?.settings;
    if (!payload || typeof payload !== 'object') return;
    setDataSharingEnabled(Boolean(payload.data_sharing_enabled));
    setAnalyticsEnabled(Boolean(payload.analytics_enabled ?? true));
    setPersonalizedAdsEnabled(Boolean(payload.personalized_ads_enabled));
    setLoaded(true);
  }, [settingsQuery.data, loaded]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Privacy" subtitle="Control your data and visibility" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brandSoft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroTitle}>Privacy Overview</Text>
              <Text style={styles.heroSubtitle}>Your data is protected with bank-grade controls.</Text>
            </View>
            <View style={styles.heroIcon}>
              <Ionicons name="lock-closed" size={18} color={colors.white} />
            </View>
          </View>
          <View style={styles.heroPills}>
            <View style={styles.heroPill}>
              <Ionicons name="shield-checkmark-outline" size={14} color={colors.white} />
              <Text style={styles.heroPillText}>Protected</Text>
            </View>
            <View style={styles.heroPill}>
              <Ionicons name="server-outline" size={14} color={colors.white} />
              <Text style={styles.heroPillText}>Encrypted</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Data Controls</Text>
          <ToggleRow
            title="Data sharing"
            subtitle="Allow sharing anonymized data to improve services."
            enabled={dataSharingEnabled}
            onToggle={() => setDataSharingEnabled((prev) => !prev)}
            styles={styles}
          />
          <ToggleRow
            title="Analytics"
            subtitle="Help improve app performance and reliability."
            enabled={analyticsEnabled}
            onToggle={() => setAnalyticsEnabled((prev) => !prev)}
            styles={styles}
          />
          <ToggleRow
            title="Personalized recommendations"
            subtitle="Use behavior data for tailored offers."
            enabled={personalizedAdsEnabled}
            onToggle={() => setPersonalizedAdsEnabled((prev) => !prev)}
            styles={styles}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Policy</Text>
          <ListItem
            title="Privacy Policy"
            subtitle="How we use and store your data"
            left={<Ionicons name="document-text-outline" size={18} color={colors.primary} />}
            right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
            onPress={() => Alert.alert('Info', 'Privacy policy will be available here soon.')}
          />
          <ListItem
            title="Terms of Service"
            subtitle="User agreement and terms"
            left={<Ionicons name="document-outline" size={18} color={colors.primary} />}
            right={<Ionicons name="chevron-forward" size={16} color={colors.body} />}
            onPress={() => Alert.alert('Info', 'Terms of service will be available here soon.')}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Data Export</Text>
          <Text style={styles.exportText}>
            Download a copy of your account data for your records.
          </Text>
          <Button
            label={exportMutation.isPending ? 'Requesting...' : 'Request Data Export'}
            variant="secondary"
            onPress={() => exportMutation.mutate()}
            disabled={exportMutation.isPending}
          />
        </Card>

        <Button
          label={saveMutation.isPending ? 'Saving...' : 'Save Privacy Settings'}
          onPress={() => saveMutation.mutate()}
          disabled={saveMutation.isPending || settingsQuery.isLoading}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function ToggleRow({
  title,
  subtitle,
  enabled,
  onToggle,
  styles,
}: {
  title: string;
  subtitle: string;
  enabled: boolean;
  onToggle: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleTextWrap}>
        <Text style={styles.toggleTitle}>{title}</Text>
        <Text style={styles.toggleSubtitle}>{subtitle}</Text>
      </View>
      <Pressable onPress={onToggle} style={[styles.toggle, enabled && styles.toggleOn]}>
        <View style={[styles.toggleKnob, enabled && styles.toggleKnobOn]} />
      </Pressable>
    </View>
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
    heroPills: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.m,
      gap: spacing.s,
    },
    toggleTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    toggleTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
      fontSize: 13,
    },
    toggleSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      color: colors.body,
      fontSize: 12,
      lineHeight: 16,
    },
    toggle: {
      width: 46,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.borderLight,
      padding: 3,
    },
    toggleOn: {
      backgroundColor: colors.primarySoft,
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
    exportText: {
      fontFamily: fonts.regular,
      color: colors.body,
      fontSize: 12,
      marginBottom: spacing.s,
    },
  });
