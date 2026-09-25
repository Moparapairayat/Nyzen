import React, { useMemo, useState } from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { useLanguage } from '../lib/hooks/useLanguage';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, radius, spacing, ThemeColors } from './theme';

type InputProps = {
  key?: React.Key;
  label: string;
  placeholder?: string;
  secureTextEntry?: boolean;
  value?: string;
  onChangeText?: (value: string) => void;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad';
  dense?: boolean;
  editable?: boolean;
  helperText?: string;
  errorText?: string;
  leftAdornment?: React.ReactNode;
  rightAdornment?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
} & Partial<
  Pick<
  TextInputProps,
  | 'maxLength'
  | 'autoCapitalize'
  | 'autoCorrect'
  | 'textContentType'
  | 'autoComplete'
  | 'returnKeyType'
  | 'onSubmitEditing'
  | 'inputMode'
  | 'multiline'
  | 'numberOfLines'
  | 'onBlur'
  | 'onFocus'
  >
>;

export function Input({
  label,
  placeholder,
  secureTextEntry,
  value,
  onChangeText,
  keyboardType,
  dense,
  editable = true,
  helperText,
  errorText,
  leftAdornment,
  rightAdornment,
  containerStyle,
  maxLength,
  autoCapitalize,
  autoCorrect,
  textContentType,
  autoComplete,
  returnKeyType,
  onSubmitEditing,
  inputMode,
  multiline,
  numberOfLines,
  onBlur,
  onFocus,
}: InputProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(errorText);

  return (
    <View style={[styles.container, dense && styles.containerDense, containerStyle]}>
      <Text style={[styles.label, hasError && styles.labelError]}>{t(label)}</Text>
      <View
        style={[
          styles.field,
          dense && styles.fieldDense,
          focused && styles.fieldFocused,
          editable === false && styles.fieldDisabled,
          hasError && styles.fieldError,
        ]}
      >
        {leftAdornment ? <View style={styles.leftAdornment}>{leftAdornment}</View> : null}
        <TextInput
          style={[
            styles.input,
            dense && styles.inputDense,
            multiline && styles.inputMultiline,
            editable === false && styles.inputDisabled,
          ]}
          placeholder={placeholder ? t(placeholder) : placeholder}
          placeholderTextColor={colors.muted}
          secureTextEntry={secureTextEntry}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          editable={editable}
          selectTextOnFocus={editable}
          maxLength={maxLength}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          textContentType={textContentType}
          autoComplete={autoComplete}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          inputMode={inputMode}
          multiline={multiline}
          numberOfLines={numberOfLines}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        {rightAdornment ? <View style={styles.rightAdornment}>{rightAdornment}</View> : null}
      </View>
      {hasError ? <Text style={styles.errorText}>{errorText ? t(errorText) : errorText}</Text> : null}
      {!hasError && helperText ? <Text style={styles.helperText}>{t(helperText)}</Text> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      marginBottom: spacing.m,
    },
    containerDense: {
      marginBottom: spacing.s,
    },
    label: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.body,
      fontFamily: fonts.regular,
      marginBottom: spacing.xs,
    },
    labelError: {
      color: colors.danger,
    },
    field: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: colors.borderLight,
      minHeight: 48,
      paddingHorizontal: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
    },
    fieldDense: {
      minHeight: 42,
      borderRadius: radius.m,
      paddingHorizontal: spacing.s + 4,
    },
    fieldFocused: {
      backgroundColor: colors.surface,
      borderColor: colors.primary,
    },
    fieldError: {
      borderColor: colors.danger,
    },
    fieldDisabled: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
    },
    input: {
      flex: 1,
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 22,
      paddingVertical: spacing.s + 4,
    },
    inputDense: {
      fontSize: 14,
      lineHeight: 20,
      paddingVertical: spacing.s,
    },
    inputMultiline: {
      textAlignVertical: 'top',
      minHeight: 84,
      paddingTop: spacing.s + 2,
    },
    inputDisabled: {
      color: colors.muted,
    },
    leftAdornment: {
      marginRight: spacing.s,
    },
    rightAdornment: {
      marginLeft: spacing.s,
    },
    helperText: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
    },
    errorText: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 12,
      lineHeight: 16,
      color: colors.danger,
    },
  });
