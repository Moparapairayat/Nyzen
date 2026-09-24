import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../../components/ui';
import { useTheme } from '../../../../hooks/useTheme';

type ApplyFlowHeaderProps = {
  title: string;
  /** Kept for callers; the step label replaces it on screen. */
  subtitle?: string;
  step: number;
  totalSteps: number;
  onBack?: () => void;
};

/** Header for the card application: back, title, and a segmented step bar. */
export function ApplyFlowHeader({ title, step, totalSteps, onBack }: ApplyFlowHeaderProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const safeStep = Math.max(1, Math.min(step, totalSteps));

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {onBack ? (
          <Pressable
            style={styles.backButton}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={6}
          >
            <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
          </Pressable>
        ) : (
          <View style={styles.spacer} />
        )}
        <View style={styles.titleWrap}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.step}>
            Step {safeStep} of {totalSteps}
          </Text>
        </View>
        <View style={styles.spacer} />
      </View>
      <View style={styles.segments}>
        {Array.from({ length: totalSteps }, (_, index) => (
          <View key={index} style={[styles.segment, index < safeStep && styles.segmentDone]} />
        ))}
      </View>
    </View>
  );
}

/** Just the step label and bar, for flow screens that already have a header. */
export function FlowSteps({ step, totalSteps }: { step: number; totalSteps: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const safeStep = Math.max(1, Math.min(step, totalSteps));
  return (
    <View style={styles.flowSteps}>
      <Text style={styles.step}>
        Step {safeStep} of {totalSteps}
      </Text>
      <View style={styles.flowSegments}>
        {Array.from({ length: totalSteps }, (_, index) => (
          <View key={index} style={[styles.segment, index < safeStep && styles.segmentDone]} />
        ))}
      </View>
    </View>
  );
}

type ThemeColors = typeof import('../../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: {
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    backButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    spacer: {
      width: 44,
    },
    titleWrap: {
      flex: 1,
      alignItems: 'center',
    },
    title: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    step: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    segments: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: 6,
    },
    flowSteps: {
      marginBottom: spacing.m,
    },
    flowSegments: {
      marginTop: spacing.s,
      flexDirection: 'row',
      gap: 6,
    },
    segment: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    segmentDone: {
      backgroundColor: colors.primary,
    },
  });
