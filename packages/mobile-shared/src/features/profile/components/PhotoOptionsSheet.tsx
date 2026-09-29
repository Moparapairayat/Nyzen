import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';

type PhotoOptionsSheetProps = {
  visible: boolean;
  onClose: () => void;
  onChoose: () => void;
  onRemove: () => void;
};

type ThemeColors = typeof import('../../../ui/theme').lightColors;

/** What to do with a profile photo that's already there: a new one, or back to none. */
export function PhotoOptionsSheet({ visible, onClose, onChoose, onRemove }: PhotoOptionsSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const option = (icon: AppIconName, label: string, onPress: () => void, danger = false) => (
    <Pressable
      onPress={() => {
        onClose();
        onPress();
      }}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
      accessibilityRole="button"
    >
      <View style={[styles.optionIcon, danger && styles.optionIconDanger]}>
        <AppIcon name={icon} size={19} color={danger ? colors.danger : colors.primary} />
      </View>
      <Text style={[styles.optionText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
        <View style={styles.handle} />
        <Text style={styles.title}>Profile photo</Text>
        {option('image', 'Choose a new photo', onChoose)}
        {option('trash', 'Remove photo', onRemove, true)}
        <Pressable onPress={onClose} style={({ pressed }) => [styles.cancel, pressed && styles.pressed]} accessibilityRole="button">
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.4)',
    },
    sheet: {
      paddingHorizontal: spacing.m,
      paddingTop: 10,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      backgroundColor: colors.surface,
    },
    handle: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      marginBottom: spacing.m,
      backgroundColor: colors.border,
    },
    title: {
      marginBottom: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingVertical: 12,
    },
    optionIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    optionIconDanger: {
      backgroundColor: 'rgba(229,72,77,0.1)',
    },
    optionText: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    cancel: {
      marginTop: spacing.s,
      height: 50,
      borderRadius: 25,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    cancelText: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    pressed: {
      opacity: 0.7,
    },
  });
