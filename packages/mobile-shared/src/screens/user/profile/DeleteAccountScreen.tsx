import React, { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { FormField, PageHeader, PinSheet, SettingsGroup, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

const REASONS = ['Fees too high', 'Missing features', 'Using another app', 'Security concerns', 'Other'];

const CONSEQUENCES: Array<{ icon: AppIconName; text: string }> = [
  { icon: 'wallet', text: 'Withdraw every balance first. Accounts with money in them cannot be closed.' },
  { icon: 'lock', text: 'Closing is permanent and cannot be undone.' },
  { icon: 'history', text: 'You lose access to the app and your transaction history.' },
];

export function DeleteAccountScreen() {
  const navigation = useNavigation<any>();
  const { signOut } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [reason, setReason] = useState(REASONS[0]);
  const [feedback, setFeedback] = useState('');
  const [pinOpen, setPinOpen] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const askToConfirm = () => {
    Alert.alert('Close your account for good?', "This can't be undone. You'll need your PIN on the next step.", [
      { text: 'Keep my account', style: 'cancel' },
      {
        text: 'Continue',
        style: 'destructive',
        onPress: () => {
          setPinError(null);
          setPinOpen(true);
        },
      },
    ]);
  };

  const deleteWithPin = async (pin: string) => {
    setIsDeleting(true);
    setPinError(null);
    try {
      await userService.deleteAccount({
        pin,
        reason,
        feedback: feedback.trim() || undefined,
      });
      setPinOpen(false);
      await signOut(false);
      Alert.alert('Account closed', 'Your account has been closed. We are sorry to see you go.');
    } catch (error) {
      setPinError(extractApiErrorMessage(error, 'Unable to close your account right now.'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Close account" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.warning}>
            <View style={styles.warningIcon}>
              <AppIcon name="warning" size={22} color={colors.danger} weight="fill" />
            </View>
            <Text style={styles.warningTitle}>Before you go</Text>
            {CONSEQUENCES.map((item) => (
              <View key={item.text} style={styles.consequence}>
                <AppIcon name={item.icon} size={18} color={colors.danger} />
                <Text style={styles.consequenceText}>{item.text}</Text>
              </View>
            ))}
          </View>

          <SettingsGroup title="Why are you leaving?">
            {REASONS.map((item) => {
              const selected = reason === item;
              return (
                <Pressable
                  key={item}
                  style={({ pressed }) => [styles.reason, pressed && styles.pressed]}
                  onPress={() => setReason(item)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.reasonText, selected && styles.reasonTextSelected]}>{item}</Text>
                  <View style={[styles.radio, selected && styles.radioOn]}>
                    {selected ? <View style={styles.radioDot} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </SettingsGroup>

          <View style={styles.feedback}>
            <FormField
              label="Anything we could do better? (optional)"
              value={feedback}
              onChangeText={setFeedback}
              placeholder="Your feedback helps us improve"
              multiline
              style={styles.feedbackInput}
            />
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
            onPress={askToConfirm}
            disabled={isDeleting}
            accessibilityRole="button"
          >
            <Text style={styles.deleteText}>Close my account</Text>
          </Pressable>
          <Pressable
            style={styles.keepButton}
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
            accessibilityRole="button"
            hitSlop={6}
          >
            <Text style={styles.keepText}>Keep my account</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <PinSheet
        visible={pinOpen}
        title="Confirm with your PIN"
        subtitle="Closing your account is permanent."
        allowFingerprint={false}
        icon="trash"
        busy={isDeleting}
        error={pinError}
        onClose={() => {
          if (!isDeleting) setPinOpen(false);
        }}
        onSubmit={(pin) => void deleteWithPin(pin)}
      />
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
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    pressed: {
      opacity: 0.8,
    },
    warning: {
      marginTop: spacing.xs,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(248,113,113,0.1)' : '#FDECEC',
    },
    warningIcon: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    warningTitle: {
      marginTop: spacing.s + 4,
      marginBottom: spacing.xs,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    consequence: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    consequenceText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    reason: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    reasonText: {
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    reasonTextSelected: {
      fontFamily: fonts.bold,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
    },
    radioOn: {
      borderColor: colors.primary,
    },
    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.primary,
    },
    feedback: {
      marginTop: spacing.l,
    },
    feedbackInput: {
      minHeight: 96,
      textAlignVertical: 'top',
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.xs,
    },
    deleteButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.danger,
    },
    deleteText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    keepButton: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    keepText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
