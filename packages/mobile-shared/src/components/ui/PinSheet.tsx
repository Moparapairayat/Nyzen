import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from './AppIcon';
import { PinPad, usePinPolicy } from './PinPad';
import { fonts, spacing } from './theme';
import { useTheme } from '../../hooks/useTheme';
import { haptics } from '../../services/haptics';

type PinSheetProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  icon?: AppIconName;
  /** A request is running; keys are locked and a spinner shows. */
  busy?: boolean;
  /** Shown under the dots; a new error clears the entered PIN. */
  error?: string | null;
  onClose: () => void;
  onSubmit: (pin: string) => void;
  /** Offer the fingerprint key; it is called instead of onSubmit. */
  onBiometric?: () => void;
};

/** Bottom sheet that asks for the transaction PIN on a keypad. */
export function PinSheet({
  visible,
  title,
  subtitle,
  icon = 'lock',
  busy,
  error,
  onClose,
  onSubmit,
  onBiometric,
}: PinSheetProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const policy = usePinPolicy();
  const [pin, setPin] = useState('');

  useEffect(() => {
    if (visible) setPin('');
  }, [visible]);

  useEffect(() => {
    if (error) {
      setPin('');
      haptics.error();
    }
  }, [error]);

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={busy ? undefined : onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.top}>
            <View style={styles.iconCircle}>
              <AppIcon name={icon} size={22} color={colors.primary} />
            </View>
            <Pressable
              style={styles.close}
              onPress={onClose}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              hitSlop={8}
            >
              <AppIcon name="close" size={18} color={colors.text} weight="bold" />
            </Pressable>
          </View>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          <View style={styles.pad}>
            <PinPad
              pin={pin}
              onChange={setPin}
              onComplete={onSubmit}
              policy={policy}
              busy={busy}
              error={error}
              hint={`Enter your ${policy.minLength === policy.maxLength ? `${policy.maxLength}-digit ` : ''}transaction PIN`}
              onBiometric={onBiometric}
            />
          </View>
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
      paddingBottom: spacing.xl,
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
    subtitle: {
      marginTop: 4,
      paddingHorizontal: spacing.m,
      textAlign: 'center',
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    pad: {
      marginTop: spacing.l,
    },
  });
