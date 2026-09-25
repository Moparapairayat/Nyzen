import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, type TextInputProps, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, radius, spacing, ThemeColors } from './theme';

type OtpCodeInputProps = {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  length?: number;
  autoFocus?: boolean;
  editable?: boolean;
  testID?: string;
} & Partial<Pick<TextInputProps, 'textContentType' | 'autoComplete' | 'inputMode'>>;

export function OtpCodeInput({
  label,
  value,
  onChange,
  length = 6,
  autoFocus,
  editable = true,
  testID,
  textContentType = 'oneTimeCode',
  autoComplete,
  inputMode = 'numeric',
}: OtpCodeInputProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const inputRef = useRef<TextInput>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [rowWidth, setRowWidth] = useState(0);

  const safeValue = useMemo(() => value.replace(/\D/g, '').slice(0, length), [value, length]);
  const digits = useMemo(() => safeValue.split(''), [safeValue]);

  useEffect(() => {
    if (!autoFocus || editable === false) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [autoFocus, editable]);

  const handleChangeText = (text: string) => {
    const cleaned = text.replace(/\D/g, '').slice(0, length);
    onChange(cleaned);
  };

  const activeIndex = Math.min(safeValue.length, length);
  const gap = spacing.s;
  const maxCellWidth = 54;
  const minCellWidth = 34;

  // Sized from the row's measured width; until then, assume a card inside the screen.
  const estimatedAvailableWidth = rowWidth || Math.max(0, width - spacing.m * 2 - (spacing.l - 2) * 2);
  const computedCellWidth = Math.floor((estimatedAvailableWidth - gap * (length - 1)) / length);
  const cellWidth = Math.max(minCellWidth, Math.min(maxCellWidth, computedCellWidth || maxCellWidth));
  const cellHeight = Math.round(cellWidth * 1.23);
  const cellRadius = Math.min(radius.l, Math.floor(cellWidth / 2));
  const fontSize = Math.max(16, Math.min(24, Math.round(cellWidth * 0.45)));

  return (
    <View style={styles.container}>
      {label ? <Text style={styles.label}>{label}</Text> : null}

      <View style={styles.codeRow} onLayout={(event) => setRowWidth(Math.floor(event.nativeEvent.layout.width))}>
        {Array.from({ length }).map((_, idx) => {
          const char = digits[idx] ?? '';
          const isActive = isFocused && activeIndex === idx && activeIndex < length;
          const isFilled = Boolean(char);
          return (
            <View
              key={idx}
              style={[
                styles.cell,
                { width: cellWidth, height: cellHeight, borderRadius: cellRadius },
                isFilled && styles.cellFilled,
                isActive && styles.cellActive,
                idx !== length - 1 && { marginRight: gap },
              ]}
            >
              {char ? (
                <Text style={[styles.cellText, { fontSize }]}>{char}</Text>
              ) : isActive ? (
                <View style={[styles.caret, { width: Math.round(fontSize * 0.7) }]} />
              ) : null}
            </View>
          );
        })}

        {/* Invisible input over the row to enable keyboard, paste, and autofill */}
        <TextInput
          ref={inputRef}
          value={safeValue}
          onChangeText={handleChangeText}
          editable={editable}
          selectTextOnFocus={editable}
          keyboardType="numeric"
          inputMode={inputMode}
          maxLength={length}
          textContentType={textContentType}
          autoComplete={autoComplete}
          caretHidden
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          selectionColor={colors.primary}
          style={styles.hiddenInput}
          testID={testID}
        />
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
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
    codeRow: {
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    hiddenInput: {
      ...StyleSheet.absoluteFillObject,
      opacity: 0,
    },
    cell: {
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cellActive: {
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    cellFilled: {
      borderColor: colors.border,
    },
    cellText: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    caret: {
      width: 14,
      height: 2,
      borderRadius: 2,
      backgroundColor: colors.primary,
    },
  });

