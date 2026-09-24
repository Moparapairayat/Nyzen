import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { PageHeader, PinPad, fonts, radius, spacing, usePinPolicy } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { pinVault } from '../../../services/pinVault';

type Stage = 'current' | 'new' | 'confirm';

const STAGES: Stage[] = ['current', 'new', 'confirm'];
const COPY: Record<Stage, { title: string; body: string }> = {
  current: { title: 'Enter your current PIN', body: 'We need to check it’s you first.' },
  new: { title: 'Create a new PIN', body: 'Avoid birthdays and repeated or sequential numbers.' },
  confirm: { title: 'Confirm your new PIN', body: 'Enter the same PIN again.' },
};

export function ChangePinScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const policy = usePinPolicy();
  const [stage, setStage] = useState<Stage>('current');
  const [pin, setPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const changePinMutation = useMutation({
    mutationFn: (payload: { current: string; next: string }) =>
      userService.changePin({
        current_pin: payload.current,
        pin: payload.next,
        pin_confirmation: payload.next,
      }),
    onSuccess: (_data, payload) => {
      // A fingerprint that approves payments keeps working with the new PIN.
      if (pinVault.preference() === 'on') void pinVault.save(payload.next);
      Alert.alert('PIN changed', 'Use your new PIN from now on.');
      if (navigation.canGoBack()) navigation.goBack();
    },
    onError: (apiError) => {
      // The server can only reject the current PIN or the new one, so start over.
      setError(extractApiErrorMessage(apiError, 'Could not update PIN right now.'));
      setCurrentPin('');
      setNewPin('');
      setPin('');
      setStage('current');
    },
  });

  const handleComplete = (value: string) => {
    setError(null);
    if (stage === 'current') {
      setCurrentPin(value);
      setPin('');
      setStage('new');
      return;
    }
    if (stage === 'new') {
      if (value === currentPin) {
        setError('Choose a PIN different from your current one.');
        setPin('');
        return;
      }
      setNewPin(value);
      setPin('');
      setStage('confirm');
      return;
    }
    if (value !== newPin) {
      setError("The PINs didn't match. Create your new PIN again.");
      setNewPin('');
      setPin('');
      setStage('new');
      return;
    }
    changePinMutation.mutate({ current: currentPin, next: newPin });
  };

  const goBack = () => {
    if (stage === 'current' || changePinMutation.isPending) {
      if (navigation.canGoBack()) navigation.goBack();
      return;
    }
    setError(null);
    setPin('');
    setStage(stage === 'confirm' ? 'new' : 'current');
  };

  const stageIndex = STAGES.indexOf(stage);

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Change PIN" onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.progress}>
          {STAGES.map((item, index) => (
            <View key={item} style={[styles.progressBar, index <= stageIndex && styles.progressBarOn]} />
          ))}
        </View>

        <View style={styles.hero}>
          <View style={styles.iconCircle}>
            <AppIcon name={stage === 'current' ? 'lock' : 'key'} size={24} color={colors.primary} />
          </View>
          <Text style={styles.title}>{COPY[stage].title}</Text>
          <Text style={styles.body}>{COPY[stage].body}</Text>
        </View>

        <View style={styles.pad}>
          <PinPad
            pin={pin}
            onChange={(value) => {
              setPin(value);
              if (error) setError(null);
            }}
            onComplete={handleComplete}
            policy={policy}
            busy={changePinMutation.isPending}
            error={error}
            hint={
              policy.minLength === policy.maxLength
                ? `${policy.maxLength} digits`
                : `${policy.minLength}–${policy.maxLength} digits`
            }
          />
        </View>

        <View style={styles.tip}>
          <AppIcon name="shieldCheck" size={16} color={colors.muted} />
          <Text style={styles.tipText}>NyZen will never ask for your PIN by phone, email or chat.</Text>
        </View>
      </ScrollView>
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
      paddingBottom: spacing.xl,
    },
    progress: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      gap: 6,
    },
    progressBar: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    progressBarOn: {
      backgroundColor: colors.primary,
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
    pad: {
      marginTop: spacing.l,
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
  });
