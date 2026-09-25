import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon, type AppIconName } from './AppIcon';
import { PinPad, usePinPolicy } from './PinPad';
import { fonts, radius, spacing } from './theme';
import { useTheme } from '../lib/hooks/useTheme';
import { haptics } from '../lib/device/haptics';
import { pinVault, useVaultPreference } from '../lib/storage/pinVault';

type PinSheetProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  icon?: AppIconName;
  /** What is being approved, shown as a chip, e.g. "$45.00 → Coffee House". */
  summary?: string;
  /** A request is running; keys are locked and a spinner shows. */
  busy?: boolean;
  /** Shown under the dots; a new error clears the entered PIN. */
  error?: string | null;
  onClose: () => void;
  onSubmit: (pin: string) => void;
  /** Fingerprint unlocks the saved PIN; off for flows where only a typed PIN will do. */
  allowFingerprint?: boolean;
  /** Offer "Forgot PIN?"; off where the PIN is being set up. */
  showForgot?: boolean;
};

// The message a wrong PIN comes back with, as opposed to a network or balance problem.
const WRONG_PIN = /pin/i;

/**
 * Bottom sheet that approves an action with the transaction PIN: typed on the keypad, or unlocked
 * with a fingerprint once the user has chosen to. A success shows a tick before the sheet closes.
 */
export function PinSheet({
  visible,
  title,
  subtitle,
  icon = 'lock',
  summary,
  busy,
  error,
  onClose,
  onSubmit,
  allowFingerprint = true,
  showForgot = true,
}: PinSheetProps) {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const policy = usePinPolicy();
  const preference = useVaultPreference();
  const [pin, setPin] = useState('');
  const [shown, setShown] = useState(visible);
  const [success, setSuccess] = useState(false);
  const [supported, setSupported] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const wasBusy = useRef(false);
  const fromVault = useRef(false);
  const lastPin = useRef('');

  const fingerprintReady = allowFingerprint && supported && preference === 'on';

  useEffect(() => {
    let active = true;
    pinVault.isSupported().then((value) => active && setSupported(value));
    return () => {
      active = false;
    };
  }, []);

  const submit = (value: string, viaVault: boolean) => {
    fromVault.current = viaVault;
    lastPin.current = value;
    onSubmit(value);
  };

  const unlockWithFingerprint = async () => {
    const saved = await pinVault.unlock(title);
    if (!saved) return;
    haptics.select();
    setPin(saved);
    submit(saved, true);
  };

  // Opening resets the sheet and, when the user has chosen it, asks for the fingerprint straight away.
  useEffect(() => {
    if (!visible) return undefined;
    setShown(true);
    setPin('');
    setSuccess(false);
    setNote(null);
    wasBusy.current = false;
    fromVault.current = false;
    if (!fingerprintReady) return undefined;
    const timer = setTimeout(() => void unlockWithFingerprint(), 350);
    return () => clearTimeout(timer);
    // Only a fresh opening prompts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (busy) wasBusy.current = true;
  }, [busy]);

  // A wrong PIN from the fingerprint means the PIN changed since it was saved.
  useEffect(() => {
    if (!error) return;
    setPin('');
    haptics.error();
    if (fromVault.current && WRONG_PIN.test(error)) {
      void pinVault.forget();
      setNote('Your PIN has changed. Type it once and fingerprint works again.');
    }
    fromVault.current = false;
  }, [error]);

  // Closing after an accepted PIN shows the tick first, then offers the fingerprint once.
  useEffect(() => {
    if (visible) return undefined;
    const accepted = wasBusy.current && !error;
    if (!accepted) {
      setShown(false);
      return undefined;
    }
    setSuccess(true);
    haptics.success();
    const typed = !fromVault.current ? lastPin.current : '';
    if (typed && allowFingerprint && supported && pinVault.preference() === 'ask') pinVault.offer(typed);
    const timer = setTimeout(() => setShown(false), 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const forgot = () => {
    onClose();
    navigation.navigate('ForgotPinScreen');
  };

  return (
    <Modal visible={shown} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={busy || success ? undefined : onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.top}>
            <View style={[styles.iconCircle, success && styles.iconCircleSuccess]}>
              <AppIcon
                name={success ? 'check' : icon}
                size={22}
                color={success ? colors.white : colors.primary}
                weight={success ? 'bold' : 'regular'}
              />
            </View>
            <Pressable
              style={styles.close}
              onPress={onClose}
              disabled={busy || success}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              hitSlop={8}
            >
              <AppIcon name="close" size={18} color={colors.text} weight="bold" />
            </Pressable>
          </View>
          <Text style={styles.title}>{title}</Text>
          {summary ? (
            <View style={styles.summary}>
              <Text style={styles.summaryText} numberOfLines={1}>
                {summary}
              </Text>
            </View>
          ) : null}
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          {note ? (
            <View style={styles.note}>
              <AppIcon name="info" size={14} color={colors.primary} />
              <Text style={styles.noteText}>{note}</Text>
            </View>
          ) : null}
          <View style={styles.pad}>
            <PinPad
              pin={pin}
              onChange={setPin}
              onComplete={(value) => submit(value, false)}
              policy={policy}
              busy={busy}
              error={error}
              success={success}
              hint={
                fingerprintReady
                  ? 'Touch the sensor, or enter your PIN'
                  : `Enter your ${policy.minLength === policy.maxLength ? `${policy.maxLength}-digit ` : ''}transaction PIN`
              }
              onBiometric={fingerprintReady ? () => void unlockWithFingerprint() : undefined}
            />
          </View>
          {showForgot ? (
            <Pressable style={styles.forgot} onPress={forgot} disabled={busy || success} accessibilityRole="button">
              <Text style={styles.forgotText}>Forgot PIN?</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

type ThemeColors = typeof import('./theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
      paddingBottom: spacing.l,
    },
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    top: {
      marginTop: spacing.s,
      alignItems: 'center',
    },
    iconCircle: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    iconCircleSuccess: {
      backgroundColor: colors.success,
    },
    close: {
      position: 'absolute',
      right: 0,
      top: 0,
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    title: {
      marginTop: spacing.s + 4,
      textAlign: 'center',
      fontSize: 19,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    summary: {
      marginTop: spacing.s,
      alignSelf: 'center',
      maxWidth: '90%',
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
    },
    summaryText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.s,
      paddingHorizontal: spacing.m,
      textAlign: 'center',
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    note: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      padding: spacing.s + 2,
      borderRadius: radius.m,
      backgroundColor: colors.primarySoft,
    },
    noteText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    pad: {
      marginTop: spacing.l,
    },
    forgot: {
      alignSelf: 'center',
      marginTop: spacing.s + 2,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.m,
    },
    forgotText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
