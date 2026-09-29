import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { DetailCard, PageHeader, ReceiptActions, fonts, radius, spacing, type DetailRow } from '../../../ui';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { STAGE_LOOK, type TrackStep, type TransferStage } from '../tracking';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

type TransferTrackViewProps = {
  /** Nothing to show at all: no reference and nothing passed in. */
  missing: boolean;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  reference: string;
  stage: TransferStage;
  /** What arrives, already formatted. */
  amount: string;
  /** "🇩🇪 Anna Schmidt · DE89 …" */
  to: string;
  eta?: string;
  /** Why it failed, in the provider's words when there are some. */
  failure: string;
  steps: TrackStep[];
  rows: DetailRow[];
  /** Rows for the shareable proof of payment. */
  proof: Array<{ label: string; value: string }>;
  /** Anything specific to the rail, e.g. a SWIFT tracking number. */
  extra?: React.ReactNode;
  onSendAgain: () => void;
  help: { subject: string; message: string };
  canCancel: boolean;
  /** Cancels on the server; the view asks first and reports the outcome. */
  cancel: () => Promise<unknown>;
  afterCancel: () => Promise<unknown>;
};

/** Follow a transfer abroad: where it is, when it lands, proof it was sent, and a way to stop it early. */
export function TransferTrackView(props: TransferTrackViewProps) {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [cancelling, setCancelling] = useState(false);
  const { stage, steps } = props;
  const look = STAGE_LOOK[stage];
  const toneColor =
    look.tone === 'success'
      ? colors.success
      : look.tone === 'danger'
        ? colors.danger
        : look.tone === 'muted'
          ? colors.muted
          : colors.primary;

  const cancel = () =>
    Alert.alert('Cancel this transfer?', 'It hasn’t left NyZen yet, so the full amount goes back to your balance.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel transfer',
        style: 'destructive',
        onPress: async () => {
          setCancelling(true);
          try {
            await props.cancel();
            haptics.success();
            await props.afterCancel();
          } catch (error) {
            haptics.error();
            Alert.alert(
              'Couldn’t cancel',
              extractApiErrorMessage(error, 'It may already be on its way. Please try again.'),
            );
          } finally {
            setCancelling(false);
          }
        },
      },
    ]);

  if (props.missing) {
    return (
      <SafeAreaView style={styles.safe}>
        <PageHeader title="Transfer" onBack={() => navigation.goBack()} />
        <Text style={styles.empty}>We couldn’t find this transfer.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Track transfer" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl colors={[colors.primary]} progressBackgroundColor={colors.surface} refreshing={props.refreshing} onRefresh={props.onRefresh} />}
      >
        {props.loading ? (
          <ActivityIndicator style={styles.loading} color={colors.primary} />
        ) : (
          <>
            <View style={styles.hero}>
              <View style={[styles.status, { backgroundColor: `${toneColor}1F` }]}>
                <AppIcon name={look.icon} size={14} color={toneColor} weight="fill" />
                <Text style={[styles.statusText, { color: toneColor }]}>{look.label}</Text>
              </View>
              <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
                {props.amount}
              </Text>
              <Text style={styles.to} numberOfLines={1}>
                {props.to}
              </Text>
              {stage === 'review' || stage === 'sending' ? (
                <Text style={styles.eta}>
                  {props.eta ? `Expected ${props.eta}` : 'We’ll let you know the moment it lands.'}
                </Text>
              ) : null}
            </View>

            {stage === 'failed' || stage === 'cancelled' ? (
              <View style={styles.problem}>
                <AppIcon name="info" size={18} color={toneColor} />
                <Text style={styles.problemText}>
                  {stage === 'cancelled'
                    ? 'This transfer was cancelled. The money is back in your balance.'
                    : props.failure}
                </Text>
              </View>
            ) : (
              <View style={styles.card}>
                {steps.map((step, index) => (
                  <View key={`${step.label}-${index}`} style={styles.step}>
                    <View style={styles.rail}>
                      <View
                        style={[
                          styles.dot,
                          step.state === 'done' && styles.dotDone,
                          step.state === 'active' && styles.dotActive,
                        ]}
                      >
                        {step.state === 'done' ? (
                          <AppIcon name="check" size={11} color="#FFFFFF" weight="bold" />
                        ) : step.state === 'active' ? (
                          <View style={styles.pulse} />
                        ) : null}
                      </View>
                      {index < steps.length - 1 ? (
                        <View style={[styles.line, step.state === 'done' && styles.lineDone]} />
                      ) : null}
                    </View>
                    <View style={styles.stepText}>
                      <Text style={[styles.stepLabel, step.state === 'todo' && styles.stepTodo]}>{step.label}</Text>
                      {step.state !== 'todo' && step.description ? (
                        <Text style={styles.stepBody}>{step.description}</Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            )}

            <DetailCard style={styles.gap} rows={props.rows} />

            {props.extra}

            <View style={styles.actions}>
              <View style={styles.flex}>
                <ReceiptActions
                  details={props.proof}
                  receiptTitle="Proof of payment"
                  filePrefix="nyzen-proof-of-payment"
                  transactionReference={props.reference}
                  renderTrigger={({ share, busy }) => (
                    <Pressable style={styles.action} onPress={share} disabled={busy} accessibilityRole="button">
                      <AppIcon name="share" size={20} color={colors.primary} />
                      <Text style={styles.actionText}>{busy ? 'Preparing…' : 'Proof of payment'}</Text>
                    </Pressable>
                  )}
                />
              </View>
              <Pressable style={styles.action} onPress={props.onSendAgain} accessibilityRole="button">
                <AppIcon name="send" size={20} color={colors.primary} />
                <Text style={styles.actionText}>Send again</Text>
              </Pressable>
              <Pressable
                style={styles.action}
                onPress={() => navigation.navigate('NewTicketScreen', props.help)}
                accessibilityRole="button"
              >
                <AppIcon name="chat" size={20} color={colors.primary} />
                <Text style={styles.actionText}>Get help</Text>
              </Pressable>
            </View>

            {props.canCancel ? (
              <Pressable
                style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
                onPress={cancel}
                disabled={cancelling}
                accessibilityRole="button"
              >
                {cancelling ? (
                  <ActivityIndicator color={colors.danger} />
                ) : (
                  <Text style={styles.cancelText}>Cancel transfer</Text>
                )}
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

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
    loading: {
      marginTop: spacing.xl,
    },
    empty: {
      margin: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    pressed: {
      opacity: 0.85,
    },
    gap: {
      marginTop: spacing.m,
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.m,
      paddingBottom: spacing.l,
    },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 4,
      height: 30,
      borderRadius: 15,
    },
    statusText: {
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    amount: {
      marginTop: spacing.s + 4,
      fontSize: 38,
      lineHeight: 46,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    to: {
      marginTop: 4,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    eta: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    problem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 2,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    problemText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    card: {
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      gap: spacing.s + 4,
    },
    rail: {
      width: 22,
      alignItems: 'center',
    },
    dot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    dotDone: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    dotActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    pulse: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    line: {
      flex: 1,
      width: 2,
      minHeight: 18,
      marginVertical: 2,
      backgroundColor: colors.borderLight,
    },
    lineDone: {
      backgroundColor: colors.success,
    },
    stepText: {
      flex: 1,
      paddingBottom: spacing.s + 6,
    },
    stepLabel: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepTodo: {
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    stepBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    actions: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    action: {
      flex: 1,
      alignItems: 'center',
      gap: 6,
      paddingVertical: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    actionText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    cancel: {
      marginTop: spacing.l,
      height: 50,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 25,
      borderWidth: 1.5,
      borderColor: colors.danger,
    },
    cancelText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.danger,
    },
  });
