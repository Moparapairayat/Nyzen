import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { AppIcon, type AppIconName } from './AppIcon';
import { fonts, radius, spacing } from './theme';
import { useTheme } from '../lib/hooks/useTheme';

type FormFieldProps = TextInputProps & {
  /** Left out where a section heading above already names the field. */
  label?: string;
  icon?: AppIconName;
  /** Shown under the field; turns red with `error`. */
  hint?: string;
  error?: string | null;
  /** Read-only, with a lock instead of the cursor. */
  locked?: boolean;
  /** A control inside the field on the right, e.g. show/hide password. */
  right?: React.ReactNode;
  /** Reaches the inner input, e.g. to move focus to it from the field above. */
  inputRef?: React.Ref<TextInput>;
};

/** Label over a rounded input that lights up while focused. */
export function FormField({ label, icon, hint, error, locked, right, inputRef, style, onFocus, onBlur, ...inputProps }: FormFieldProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.box, focused && styles.boxFocused, locked && styles.boxLocked, error ? styles.boxError : null]}>
        {icon ? <AppIcon name={icon} size={18} color={focused ? colors.primary : colors.muted} weight="regular" /> : null}
        <TextInput
          {...inputProps}
          ref={inputRef}
          editable={!locked && inputProps.editable !== false}
          style={[styles.input, locked && styles.inputLocked, style]}
          placeholderTextColor={colors.muted}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        {locked ? <AppIcon name="lock" size={16} color={colors.muted} weight="fill" /> : right}
      </View>
      {error || hint ? <Text style={[styles.hint, error ? { color: colors.danger } : null]}>{error ?? hint}</Text> : null}
    </View>
  );
}

type ThemeColors = typeof import('./theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: {
      marginBottom: spacing.m,
    },
    label: {
      marginBottom: 6,
      marginLeft: 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    box: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    boxFocused: {
      borderColor: colors.primary,
    },
    boxLocked: {
      backgroundColor: colors.surfaceAlt,
      borderColor: colors.surfaceAlt,
    },
    boxError: {
      borderColor: colors.danger,
    },
    input: {
      flex: 1,
      minHeight: 48,
      paddingVertical: spacing.s,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    inputLocked: {
      color: colors.muted,
    },
    hint: {
      marginTop: 6,
      marginLeft: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
