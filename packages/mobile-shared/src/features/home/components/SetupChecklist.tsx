import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';

export type KycState = 'required' | 'started' | 'pending' | 'rejected' | 'approved';

type SetupChecklistProps = {
  kyc: KycState;
  kycReason?: string;
  hasMoney: boolean;
  hasCard: boolean;
  hasPhoto: boolean;
  onVerify: () => void;
  onAddMoney: () => void;
  onGetCard: () => void;
  onAddPhoto: () => void;
};

type StepState = 'done' | 'todo' | 'review' | 'locked';

type Step = {
  key: 'verify' | 'money' | 'card' | 'photo';
  icon: AppIconName;
  title: string;
  body: string;
  action: string;
  state: StepState;
  onPress: () => void;
};

type ThemeColors = typeof import('../../../ui/theme').lightColors;

/**
 * A new account's first steps on Home: verify, add money, get a card, add a photo. The one to do
 * next is open, with a line of why and a button; the others sit underneath as a single line each,
 * saying where they stand. Identity in review doesn't hold up the rest. Gone once all are done.
 */
export function SetupChecklist({
  kyc,
  kycReason,
  hasMoney,
  hasCard,
  hasPhoto,
  onVerify,
  onAddMoney,
  onGetCard,
  onAddPhoto,
}: SetupChecklistProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const verified = kyc === 'approved';

  const steps: Step[] = [
    {
      key: 'verify',
      icon: 'shieldCheck',
      title:
        kyc === 'pending'
          ? 'We’re checking your ID'
          : kyc === 'rejected'
            ? 'Your ID needs another go'
            : kyc === 'started'
              ? 'Finish verifying your identity'
              : 'Verify your identity',
      body:
        kyc === 'pending'
          ? 'It usually takes a few minutes. We’ll let you know.'
          : kyc === 'rejected'
            ? kycReason || 'The photo didn’t come through clearly. Good light usually fixes it.'
            : kyc === 'started'
              ? 'You started but didn’t send it yet. It takes about 2 minutes.'
              : 'Your ID and a quick selfie, about 2 minutes.',
      action: kyc === 'pending' ? 'See status' : kyc === 'rejected' ? 'Try again' : kyc === 'started' ? 'Continue' : 'Verify now',
      state: verified ? 'done' : kyc === 'pending' ? 'review' : 'todo',
      onPress: onVerify,
    },
    {
      key: 'money',
      icon: 'addMoney',
      title: 'Add money',
      body: 'From a card, a bank or a crypto wallet.',
      action: 'Add money',
      state: hasMoney ? 'done' : 'todo',
      onPress: onAddMoney,
    },
    {
      key: 'card',
      icon: 'card',
      title: 'Get your card',
      body: 'A virtual card for paying online.',
      action: 'Get my card',
      state: hasCard ? 'done' : verified ? 'todo' : 'locked',
      onPress: onGetCard,
    },
    {
      key: 'photo',
      icon: 'camera',
      title: 'Add a profile photo',
      body: 'People you pay and get paid by see it on your links and QR, so they know it’s you.',
      action: 'Add photo',
      state: hasPhoto ? 'done' : 'todo',
      onPress: onAddPhoto,
    },
  ];

  const doneCount = steps.filter((step) => step.state === 'done').length;
  if (doneCount === steps.length) return null;

  // Open the next thing that can be done now; identity in review only when nothing else is left.
  const open = steps.find((step) => step.state === 'todo') ?? steps.find((step) => step.state === 'review') ?? steps[0];
  const rest = steps.filter((step) => step !== open);
  const warning = open.key === 'verify' && kyc === 'rejected';
  const waiting = open.state === 'review';

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.heading}>Finish setting up</Text>
        <Text style={styles.count}>
          {doneCount} of {steps.length}
        </Text>
      </View>
      <View style={styles.bars} accessibilityElementsHidden>
        {steps.map((step) => (
          <View key={step.key} style={[styles.bar, step.state === 'done' && styles.barDone]} />
        ))}
      </View>

      <View style={styles.open}>
        <View style={[styles.tile, warning && styles.tileWarning, waiting && styles.tileWaiting]}>
          <AppIcon
            name={waiting ? 'clock' : open.icon}
            size={20}
            color={warning ? colors.danger : waiting ? colors.warning : colors.primary}
          />
        </View>
        <View style={styles.openText}>
          <Text style={styles.openTitle}>{open.title}</Text>
          <Text style={[styles.openBody, warning && { color: colors.danger }]}>{open.body}</Text>
          <Pressable
            onPress={open.onPress}
            style={({ pressed }) => [styles.button, waiting && styles.buttonQuiet, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${open.action}. ${open.title}`}
          >
            <Text style={[styles.buttonText, waiting && styles.buttonTextQuiet]}>{open.action}</Text>
          </Pressable>
        </View>
      </View>

      {rest.map((step) => {
        const tappable = step.state === 'todo' || step.state === 'review';
        const status =
          step.state === 'done'
            ? 'Done'
            : step.state === 'review'
              ? 'In review'
              : step.state === 'locked'
                ? 'After you’re verified'
                : '';
        return (
          <Pressable
            key={step.key}
            onPress={step.onPress}
            disabled={!tappable}
            style={({ pressed }) => [styles.row, pressed && styles.pressedSoft]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !tappable }}
            accessibilityLabel={`${step.title}${status ? `, ${status}` : ''}`}
          >
            <View style={[styles.dot, step.state === 'done' && styles.dotDone]}>
              {step.state === 'done' ? (
                <AppIcon name="check" size={11} color={colors.white} weight="bold" />
              ) : step.state === 'locked' ? (
                <AppIcon name="lock" size={11} color={colors.muted} />
              ) : null}
            </View>
            <Text style={[styles.rowTitle, step.state === 'done' && styles.rowTitleDone]} numberOfLines={1}>
              {step.title}
            </Text>
            {status ? (
              <Text style={[styles.rowStatus, step.state === 'review' && { color: colors.warning }]}>{status}</Text>
            ) : (
              <AppIcon name="chevronRight" size={15} color={colors.muted} />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      marginBottom: spacing.m + 4,
      padding: spacing.m,
      paddingBottom: spacing.s,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    heading: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    count: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.muted,
    },
    bars: {
      marginTop: 10,
      flexDirection: 'row',
      gap: 4,
    },
    bar: {
      flex: 1,
      height: 3,
      borderRadius: 2,
      backgroundColor: colors.surfaceAlt,
    },
    barDone: {
      backgroundColor: colors.primary,
    },
    open: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: 12,
    },
    tile: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    tileWarning: {
      backgroundColor: 'rgba(229,72,77,0.1)',
    },
    tileWaiting: {
      backgroundColor: 'rgba(245,166,35,0.12)',
    },
    openText: {
      flex: 1,
    },
    openTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      lineHeight: 20,
      color: colors.text,
    },
    openBody: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 13.5,
      lineHeight: 19,
      color: colors.body,
    },
    button: {
      alignSelf: 'flex-start',
      marginTop: 12,
      height: 36,
      paddingHorizontal: 16,
      borderRadius: 18,
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    buttonQuiet: {
      backgroundColor: colors.surfaceAlt,
    },
    buttonText: {
      fontFamily: fonts.bold,
      fontSize: 13.5,
      color: colors.white,
    },
    buttonTextQuiet: {
      color: colors.text,
    },
    row: {
      marginTop: spacing.s,
      paddingVertical: 10,
      paddingLeft: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    dot: {
      position: 'absolute',
      left: 11,
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    dotDone: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    rowTitle: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    rowTitleDone: {
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowStatus: {
      fontFamily: fonts.regular,
      fontSize: 12.5,
      color: colors.muted,
    },
    pressed: {
      opacity: 0.85,
    },
    pressedSoft: {
      opacity: 0.6,
    },
  });
