import React, { useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { FormField, PageHeader, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { deviceKey } from '../../../lib/storage/deviceKey';
import { AuthButton } from '../../auth/components/AuthButton';
import { PASSWORD_MAX_BYTES, PasswordStrength, passwordStrength } from '../../auth/components/PasswordStrength';

type FieldErrors = { current?: string | null; next?: string | null };

/** Which field the server's answer is about, so the message shows under the right box. */
function fieldErrors(error: unknown): FieldErrors {
  const errors = (error as any)?.response?.data?.errors ?? (error as any)?.errors ?? {};
  const first = (value: unknown) => (Array.isArray(value) ? String(value[0] ?? '') : value ? String(value) : '');
  const current = first(errors.current_password);
  const next = first(errors.new_password);
  if (current || next) return { current: current || null, next: next || null };
  return { next: extractApiErrorMessage(error, 'We couldn’t change your password just now. Please try again.') };
}

export function ChangePasswordScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const nextRef = useRef<TextInput>(null);
  const { strong, tooLong } = passwordStrength(next);
  const same = next.length > 0 && next === current;
  const ready = current.length > 0 && strong && !same && !saving;

  const handleSave = async () => {
    if (!ready) return;
    setSaving(true);
    setErrors({});
    try {
      await authService.changePassword({ current_password: current, new_password: next });
      // The server signs out every other phone and retires fingerprint keys, this one's included.
      await deviceKey.forgetLocally().catch(() => undefined);
      Alert.alert(
        'Password changed',
        'Every other phone was signed out. If you used fingerprint login, turn it on again in Security.',
      );
      if (navigation.canGoBack()) navigation.goBack();
    } catch (error) {
      setErrors(fieldErrors(error));
    } finally {
      setSaving(false);
    }
  };

  const eye = (visible: boolean, toggle: () => void) => (
    <Pressable
      onPress={toggle}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={visible ? 'Hide password' : 'Show password'}
    >
      <AppIcon name={visible ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Change password" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.hero}>
            <View style={styles.iconCircle}>
              <AppIcon name="lock" size={24} color={colors.primary} />
            </View>
            <Text style={styles.title}>Choose a new password</Text>
            <Text style={styles.body}>Enter your current password first, then one you don’t use anywhere else.</Text>
          </View>

          <View style={styles.form}>
            <FormField
              label="Current password"
              icon="lock"
              placeholder="Your current password"
              secureTextEntry={!showCurrent}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              autoFocus
              returnKeyType="next"
              onSubmitEditing={() => nextRef.current?.focus()}
              value={current}
              onChangeText={(value) => {
                setCurrent(value);
                if (errors.current) setErrors((prev) => ({ ...prev, current: null }));
              }}
              error={errors.current}
              right={eye(showCurrent, () => setShowCurrent((value) => !value))}
            />
            <FormField
              inputRef={nextRef}
              label="New password"
              icon="key"
              placeholder="Create a new password"
              secureTextEntry={!showNext}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={handleSave}
              value={next}
              onChangeText={(value) => {
                setNext(value);
                if (errors.next) setErrors((prev) => ({ ...prev, next: null }));
              }}
              error={
                errors.next ??
                (same
                  ? 'Choose a password different from your current one.'
                  : tooLong
                    ? `Use at most ${PASSWORD_MAX_BYTES} characters.`
                    : null)
              }
              right={eye(showNext, () => setShowNext((value) => !value))}
            />
            <PasswordStrength password={next} />
          </View>

          <View style={styles.tip}>
            <AppIcon name="shieldCheck" size={16} color={colors.muted} />
            <Text style={styles.tipText}>
              Changing your password signs out every other phone, and we’ll email you to confirm. NyZen will never ask
              for your password.
            </Text>
          </View>
        </ScrollView>
        <View style={styles.footer}>
          <AuthButton label="Change password" onPress={handleSave} disabled={!ready} loading={saving} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    hero: {
      marginTop: spacing.l,
      alignItems: 'center',
    },
    iconCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    title: {
      marginTop: spacing.m,
      textAlign: 'center',
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    body: {
      marginTop: 4,
      paddingHorizontal: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    form: {
      marginTop: spacing.l,
      gap: spacing.m,
    },
    tip: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    tipText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
  });
