import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { fonts, radius, spacing, ThemeColors, ThemeShadows } from './theme';

export type SelectOption = {
  label: string;
  value: string;
};

type SelectProps = {
  label: string;
  placeholder?: string;
  value?: string;
  options: SelectOption[];
  onSelect: (value: string) => void;
};

export function Select({ label, placeholder, value, options, onSelect }: SelectProps) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const [open, setOpen] = useState(false);
  const selectedLabel = useMemo(
    () => options.find((option) => option.value === value)?.label ?? '',
    [options, value],
  );

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={({ pressed }) => [
          styles.control,
          pressed && styles.controlPressed,
        ]}
        onPress={() => setOpen(true)}
      >
        <View style={styles.controlLeft}>
          <View style={[styles.controlDot, selectedLabel && styles.controlDotActive]} />
          <Text style={[styles.controlText, !selectedLabel && styles.placeholder]}>
            {selectedLabel || placeholder || 'Select'}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={18} color={colors.body} />
      </Pressable>

      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{label}</Text>
              <Pressable onPress={() => setOpen(false)}>
                <Ionicons name="close" size={20} color={colors.body} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {options.map((option) => {
                const selected = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    style={[
                      styles.optionRow,
                      selected && styles.optionRowSelected,
                    ]}
                    onPress={() => {
                      onSelect(option.value);
                      setOpen(false);
                    }}
                  >
                    <View style={styles.optionLeft}>
                      <View style={[styles.optionDot, selected && styles.optionDotActive]} />
                      <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                        {option.label}
                      </Text>
                    </View>
                    {selected ? (
                      <Ionicons name="checkmark" size={18} color={colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const createStyles = (
  colors: ThemeColors,
  shadows: ThemeShadows,
) =>
  StyleSheet.create({
    container: {
      marginBottom: spacing.m,
    },
    label: {
      fontSize: 13,
      color: colors.body,
      fontFamily: fonts.regular,
      marginBottom: spacing.xs,
    },
    control: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      ...shadows.soft,
    },
    controlPressed: {
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    controlLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    controlText: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    controlDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.border,
    },
    controlDotActive: {
      backgroundColor: colors.primary,
    },
    placeholder: {
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    overlay: {
      flex: 1,
      backgroundColor: colors.backdrop,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.m,
    },
    sheet: {
      width: '100%',
      maxWidth: 360,
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      padding: spacing.m,
      maxHeight: '70%',
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 46,
      height: 4,
      borderRadius: 999,
      backgroundColor: colors.border,
      marginBottom: spacing.s,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    sheetTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    optionRow: {
      paddingVertical: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
      paddingHorizontal: spacing.s,
    },
    optionRowSelected: {
      backgroundColor: colors.primarySoft,
      borderRadius: radius.m,
      borderBottomColor: 'transparent',
    },
    optionLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    optionDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    optionDotActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    optionText: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.text,
    },
    optionTextSelected: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });

