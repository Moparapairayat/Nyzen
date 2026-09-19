import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { SettingsGroup, SettingsRow, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';

type Params = {
  profile?: Record<string, any>;
};

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

export function ProfileUpdateSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const appear = useRef(new Animated.Value(0)).current;

  const params = (route.params ?? {}) as Params;
  const profile = params.profile ?? session?.user ?? {};
  const name = [profile.firstname, profile.lastname].filter(Boolean).join(' ') || profile.name || 'User';
  const address = [profile.address, profile.city, profile.state, profile.zip].filter(Boolean).join(', ');

  useEffect(() => {
    Animated.spring(appear, { toValue: 1, useNativeDriver: true, friction: 5, tension: 70 }).start();
  }, [appear]);

  const goToProfile = () => navigation.navigate('DashboardScreen', { tab: 'Profile', at: Date.now() });
  const goToProfileRef = useRef(goToProfile);
  goToProfileRef.current = goToProfile;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goToProfileRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View>
            <UserAvatar user={profile} name={name} size={88} imageSize={88} preferInitials />
            <AnimatedView style={[styles.check, { opacity: appear, transform: [{ scale: appear }] }]}>
              <AppIcon name="check" size={16} color={colors.white} weight="bold" />
            </AnimatedView>
          </View>
          <Text style={styles.title}>Profile updated</Text>
          <Text style={styles.subtitle}>Your changes are saved.</Text>
        </View>

        <SettingsGroup>
          <SettingsRow icon="profile" title="Name" subtitle={String(name)} />
          {address ? <SettingsRow icon="location" title="Address" subtitle={address} /> : null}
        </SettingsGroup>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]} onPress={goToProfile} accessibilityRole="button">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
        <Pressable
          style={styles.secondaryButton}
          onPress={() => navigation.replace('ProfileInformationScreen')}
          accessibilityRole="button"
          hitSlop={6}
        >
          <Text style={styles.secondaryText}>View my details</Text>
        </Pressable>
      </View>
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
      paddingBottom: spacing.l,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    hero: {
      marginTop: spacing.xl,
      alignItems: 'center',
    },
    check: {
      position: 'absolute',
      right: -2,
      bottom: 0,
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.success,
      borderWidth: 3,
      borderColor: colors.background,
    },
    title: {
      marginTop: spacing.m,
      fontSize: 24,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: 4,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.xs,
    },
    doneButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    doneText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    secondaryButton: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
