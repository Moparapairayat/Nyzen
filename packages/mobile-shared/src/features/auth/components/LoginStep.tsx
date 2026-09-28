import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../../ui/AppIcon';
import { BrandWordmark } from '../../../ui/BrandWordmark';
import { fonts } from '../../../ui';

/**
 * The steps after "Log in" (the email code, then the PIN) wear the same night as the log-in screen
 * itself, so the three read as one short walk rather than three different places.
 */

export const LOGIN_NIGHT = '#021A17';
export const LOGIN_INK = '#EEF5F3';
export const LOGIN_SOFT = 'rgba(238,245,243,0.64)';
export const LOGIN_MUTED = 'rgba(238,245,243,0.42)';
export const LOGIN_MINT = '#6EE7C8';

const STEPS = ['Password', 'Email code', 'PIN'] as const;

type LoginStepProps = {
  /** Which of the three this is (0 password, 1 email code, 2 PIN); left out, no progress is shown. */
  step?: 0 | 1 | 2;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  /** Pinned to the bottom, above the keyboard. */
  footer?: React.ReactNode;
};

export function LoginStep({ step, title, subtitle, children, footer }: LoginStepProps) {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={LOGIN_NIGHT} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Pressable
              style={({ pressed }) => [styles.back, pressed && styles.pressedSoft]}
              onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('LoginScreen'))}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <AppIcon name="arrowLeft" size={20} color={LOGIN_INK} />
            </Pressable>
            <BrandWordmark size={14} />
            <View style={styles.back} />
          </View>

          {step !== undefined ? (
            <View style={styles.progress} accessibilityLabel={`Step ${step + 1} of 3: ${STEPS[step]}`}>
              {STEPS.map((label, index) => (
                <View key={label} style={[styles.bar, index <= step && styles.barOn]} />
              ))}
              <Text style={styles.progressText}>
                {step + 1} of 3 · {STEPS[step]}
              </Text>
            </View>
          ) : null}

          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

          <View style={styles.body}>{children}</View>
        </ScrollView>
        {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </View>
  );
}

/** The white pill of the log-in screen; quiet until it can be pressed. */
export function LoginButton({
  label,
  onPress,
  loading,
  disabled,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  const idle = Boolean(disabled) && !loading;
  return (
    <Pressable
      style={({ pressed }) => [styles.primary, idle && styles.primaryIdle, pressed && !idle && styles.pressed]}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ busy: Boolean(loading), disabled: Boolean(disabled) }}
    >
      {loading ? (
        <ActivityIndicator color={LOGIN_NIGHT} />
      ) : (
        <Text style={[styles.primaryText, idle && styles.primaryTextIdle]}>{label}</Text>
      )}
    </Pressable>
  );
}

/** A quiet text link in mint, for "Forgot your PIN?" and the like. */
export function LoginLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.link} onPress={onPress} hitSlop={8} accessibilityRole="button">
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: LOGIN_NIGHT,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: {
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bar: {
    width: 22,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  barOn: {
    backgroundColor: LOGIN_MINT,
  },
  progressText: {
    marginLeft: 8,
    fontFamily: fonts.bold,
    fontSize: 12.5,
    letterSpacing: 0.2,
    color: LOGIN_MUTED,
  },
  title: {
    marginTop: 18,
    fontFamily: fonts.bold,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.9,
    color: LOGIN_INK,
  },
  subtitle: {
    marginTop: 8,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 23,
    color: LOGIN_SOFT,
  },
  body: {
    marginTop: 28,
    gap: 14,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  primary: {
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  primaryIdle: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  primaryText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: LOGIN_NIGHT,
  },
  primaryTextIdle: {
    color: LOGIN_MUTED,
  },
  link: {
    alignSelf: 'center',
    marginTop: 8,
    paddingVertical: 6,
  },
  linkText: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: LOGIN_MINT,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  pressedSoft: {
    opacity: 0.7,
  },
});
