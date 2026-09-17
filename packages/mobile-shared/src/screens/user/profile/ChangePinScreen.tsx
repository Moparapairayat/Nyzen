import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMutation } from '@tanstack/react-query';
import { Button, Card, Input, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

const steps = ['Verify', 'Update'];

export function ChangePinScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [stepIndex, setStepIndex] = useState(0);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const progressPercent = useMemo(() => Math.round(((stepIndex + 1) / steps.length) * 100), [stepIndex]);
  const isLastStep = stepIndex === steps.length - 1;

  const changePinMutation = useMutation({
    mutationFn: () =>
      userService.changePin({
        current_pin: currentPin.trim(),
        pin: newPin.trim(),
        pin_confirmation: confirmPin.trim(),
      }),
    onSuccess: () => {
      Alert.alert('Updated', 'Transaction PIN updated successfully.');
      if (navigation.canGoBack()) navigation.goBack();
    },
    onError: (apiError) => {
      setError(extractApiErrorMessage(apiError, 'Could not update PIN right now.'));
    },
  });

  const goNextOrSubmit = () => {
    setError('');
    if (!isLastStep) {
      if (currentPin.trim().length < 4) {
        setError('Current PIN is required.');
        return;
      }
      setStepIndex((prev) => prev + 1);
      return;
    }

    if (newPin.trim().length < 4) {
      setError('New PIN must be at least 4 digits.');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setError('PIN confirmation does not match.');
      return;
    }
    changePinMutation.mutate();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Change PIN" subtitle={`Step ${stepIndex + 1} of ${steps.length}`} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brandSoft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <View>
              <Text style={styles.progressTitle}>Secure your account</Text>
              <Text style={styles.progressSubtitle}>{steps[stepIndex]}</Text>
            </View>
            <View style={styles.progressIcon}>
              <Ionicons name="key-outline" size={18} color={colors.white} />
            </View>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
          </View>
        </LinearGradient>

        {stepIndex === 0 && (
          <Card>
            <Text style={styles.sectionTitle}>Verify Current PIN</Text>
            <Input
              label="Current PIN"
              placeholder="Enter current PIN"
              secureTextEntry
              keyboardType="numeric"
              value={currentPin}
              onChangeText={setCurrentPin}
            />
          </Card>
        )}

        {stepIndex === 1 && (
          <Card>
            <Text style={styles.sectionTitle}>Set New PIN</Text>
            <Input
              label="New PIN"
              placeholder="Enter new PIN"
              secureTextEntry
              keyboardType="numeric"
              value={newPin}
              onChangeText={setNewPin}
            />
            <Input
              label="Confirm PIN"
              placeholder="Re-enter new PIN"
              secureTextEntry
              keyboardType="numeric"
              value={confirmPin}
              onChangeText={setConfirmPin}
            />
          </Card>
        )}

        <Card>
          <Text style={styles.sectionTitle}>Security Tips</Text>
          <View style={styles.tipRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
            <Text style={styles.tipText}>Avoid using repeated or sequential numbers.</Text>
          </View>
          <View style={styles.tipRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
            <Text style={styles.tipText}>Never share your PIN with anyone.</Text>
          </View>
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.actionRow}>
          <Button
            label={stepIndex === 0 ? 'Cancel' : 'Back'}
            variant="secondary"
            fullWidth={false}
            style={styles.actionButton}
            onPress={() => {
              if (stepIndex === 0) {
                if (navigation.canGoBack()) navigation.goBack();
              } else {
                setStepIndex((prev) => prev - 1);
              }
            }}
            disabled={changePinMutation.isPending}
          />
          <Button
            label={isLastStep ? (changePinMutation.isPending ? 'Updating...' : 'Update PIN') : 'Next'}
            fullWidth={false}
            style={styles.actionButton}
            onPress={goNextOrSubmit}
            disabled={changePinMutation.isPending}
          />
        </View>
      </ScrollView>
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
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    progressCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    progressHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    progressTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.white,
    },
    progressSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    progressIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(255,255,255,0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    progressTrack: {
      marginTop: spacing.s,
      height: 6,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.25)',
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    tipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    tipText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
      fontSize: 12,
    },
    actionRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    actionButton: {
      flex: 1,
    },
  });
