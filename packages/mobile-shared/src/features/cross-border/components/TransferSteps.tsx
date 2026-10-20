import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';

// Bangladesh is the only country, so there is no country to pick.
const STEPS = ['Recipient', 'Amount', 'Review'];

/** Where the user is in sending money home: three short bars, the done ones filled. */
export function TransferSteps({ step }: { step: 1 | 2 | 3 }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.wrap} accessibilityLabel={`Step ${step} of ${STEPS.length}, ${STEPS[step - 1]}`}>
      <View style={styles.bars}>
        {STEPS.map((label, index) => (
          <View key={label} style={[styles.bar, index < step && styles.barOn]} />
        ))}
      </View>
      <Text style={styles.label}>
        Step {step} of {STEPS.length} · {STEPS[step - 1]}
      </Text>
    </View>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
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
