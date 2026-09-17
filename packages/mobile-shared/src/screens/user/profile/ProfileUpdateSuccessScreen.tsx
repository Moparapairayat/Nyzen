import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, SuccessDetailsCard, TopBar, fonts, spacing } from '../../../components/ui';
import type { SuccessDetail } from '../../../components/ui/SuccessDetailsCard';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';

type Params = {
  profile?: Record<string, any>;
};

export function ProfileUpdateSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const params = (route.params ?? {}) as Params;
  const profile = params.profile ?? session?.user ?? {};

  const name =
    [profile.firstname, profile.lastname].filter(Boolean).join(' ') ||
    profile.name ||
    'User';
  const email = profile.email ?? '';
  const phone = profile.mobile
    ? `${profile.dial_code ?? ''}${profile.mobile}`
    : profile.phone ?? '';
  const address = profile.address ?? '';
  const city = profile.city ?? '';
  const state = profile.state ?? '';
  const zip = profile.zip ?? '';

  const details: SuccessDetail[] = [
    { label: 'Name', value: String(name) },
    ...(email ? [{ label: 'Email', value: String(email) }] : []),
    ...(phone ? [{ label: 'Phone', value: String(phone) }] : []),
    ...(address ? [{ label: 'Address', value: String(address) }] : []),
    ...(city ? [{ label: 'City', value: String(city) }] : []),
    ...(state ? [{ label: 'State', value: String(state) }] : []),
    ...(zip ? [{ label: 'ZIP', value: String(zip) }] : []),
    { label: 'Updated', value: new Date().toLocaleString() },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Profile" subtitle="Updated" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <Ionicons name="checkmark-circle" size={64} color={colors.success} />
        </View>
        <Text style={styles.title}>Profile Updated Successfully</Text>
        <Text style={styles.subtitle}>
          Your changes have been saved. Make sure your information is accurate before continuing.
        </Text>

        <SuccessDetailsCard title="Updated Details" details={details} />

        <View style={styles.actionRow}>
          <Button label="Done" onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
          <Button
            label="Go to Dashboard"
            variant="secondary"
            onPress={() => navigation.navigate('DashboardScreen')}
          />
        </View>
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
      flexGrow: 1,
      padding: spacing.l,
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : 'rgba(22,163,74,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
      marginBottom: spacing.s,
      textAlign: 'center',
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.l,
      lineHeight: 18,
    },
    actionRow: {
      width: '100%',
      gap: spacing.s,
      marginTop: spacing.m,
    },
  });

