import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Button, Card, Chip, Input, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';

const steps = ['Reason', 'Confirm'];
const reasons = ['Fees too high', 'Missing features', 'Using another app', 'Security concerns', 'Other'];

export function DeleteAccountScreen() {
  const navigation = useNavigation<any>();
  const { signOut } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [stepIndex, setStepIndex] = useState(0);
  const [reason, setReason] = useState(reasons[0]);
  const [feedback, setFeedback] = useState('');
  const [pin, setPin] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const progressPercent = useMemo(() => Math.round(((stepIndex + 1) / steps.length) * 100), [stepIndex]);
  const isLastStep = stepIndex === steps.length - 1;

  const handleDelete = () => {
    const pinValue = pin.trim();
    if (!pinValue) {
      Alert.alert('PIN required', 'Enter your transaction PIN to continue.');
      return;
    }

    Alert.alert(
      'Delete account permanently?',
      'This action cannot be undone. Make sure your wallet balance is zero.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setIsDeleting(true);
            try {
              await userService.deleteAccount({
                pin: pinValue,
                reason,
                feedback: feedback.trim() || undefined,
              });
              await signOut(false);
              Alert.alert('Account deleted', 'Your account has been deleted successfully.');
            } catch (error) {
              Alert.alert(
                'Delete failed',
                error instanceof Error ? error.message : 'Unable to delete account right now.',
              );
            } finally {
              setIsDeleting(false);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Delete Account" subtitle={`Step ${stepIndex + 1} of ${steps.length}`} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={[colors.danger, '#F59E0B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <View>
              <Text style={styles.progressTitle}>Confirm account removal</Text>
              <Text style={styles.progressSubtitle}>{steps[stepIndex]}</Text>
            </View>
            <View style={styles.progressIcon}>
              <Ionicons name="alert" size={18} color={colors.white} />
            </View>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
          </View>
        </LinearGradient>

        {stepIndex === 0 && (
          <Card>
            <Text style={styles.sectionTitle}>Tell us why</Text>
            <View style={styles.chipRow}>
              {reasons.map((item) => (
                <Chip key={item} label={item} selected={reason === item} onPress={() => setReason(item)} />
              ))}
            </View>
            <Input
              label="Feedback (optional)"
              placeholder="Share more details"
              value={feedback}
              onChangeText={setFeedback}
            />
          </Card>
        )}

        {stepIndex === 1 && (
          <>
            <Card>
              <Text style={styles.sectionTitle}>Important</Text>
              <View style={styles.warningRow}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                <Text style={styles.warningText}>Deleting your account is permanent and cannot be undone.</Text>
              </View>
              <View style={styles.warningRow}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                <Text style={styles.warningText}>Your balance must be withdrawn before deletion.</Text>
              </View>
            </Card>
            <Card>
              <Text style={styles.sectionTitle}>Confirm PIN</Text>
              <Input
                label="PIN"
                placeholder="Enter PIN to confirm"
                secureTextEntry
                keyboardType="numeric"
                value={pin}
                onChangeText={setPin}
              />
            </Card>
          </>
        )}

        <View style={styles.actionRow}>
          <Button
            label={stepIndex === 0 ? 'Cancel' : 'Back'}
            variant="secondary"
            onPress={() => {
              if (stepIndex === 0) {
                if (navigation.canGoBack()) navigation.goBack();
              } else {
                setStepIndex((prev) => prev - 1);
              }
            }}
          />
          <Button
            label={isLastStep ? (isDeleting ? 'Deleting...' : 'Delete Account') : 'Continue'}
            disabled={isDeleting}
            onPress={() => {
              if (isLastStep) {
                handleDelete();
              } else {
                setStepIndex((prev) => prev + 1);
              }
            }}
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
      color: 'rgba(255,255,255,0.9)',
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
      backgroundColor: 'rgba(255,255,255,0.35)',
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
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.s,
    },
    warningRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    warningText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    actionRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
  });
