import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

const STEPS = ['Country', 'Recipient', 'Amount', 'Review'];

/** Where the user is in sending to a bank: four short bars, the done ones filled. */
export function TransferSteps({ step }: { step: 1 | 2 | 3 | 4 }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.wrap} accessibilityLabel={`Step ${step} of 4, ${STEPS[step - 1]}`}>
      <View style={styles.bars}>
        {STEPS.map((label, index) => (
          <View key={label} style={[styles.bar, index < step && styles.barOn]} />
        ))}
      </View>
      <Text style={styles.label}>
        Step {step} of 4 · {STEPS[step - 1]}
      </Text>
    </View>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    wrap: {
      marginBottom: spacing.s + 4,
    },
    bars: {
      flexDirection: 'row',
      gap: 6,
    },
    bar: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderLight,
    },
    barOn: {
      backgroundColor: colors.primary,
    },
    label: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
  });
