import React from 'react';
import {
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

import { colors, spacing } from '../theme';
import { useTheme } from '../../../../../hooks/useTheme';

type ScreenProps = {
  children: React.ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  withPadding?: boolean;
};

export function Screen({
  children,
  scroll = false,
  contentStyle,
  withPadding = true,
}: ScreenProps) {
  const { colors: themeColors, isDark } = useTheme();
  const gradientColors = isDark
    ? ['#0B0D1A', '#1A1D3D']
    : [colors.background, colors.backgroundAlt];

  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        withPadding && styles.padded,
        contentStyle,
      ]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, withPadding && styles.padded, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: themeColors.background }]}>
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.glowTop,
          {
            backgroundColor: isDark
              ? 'rgba(142, 68, 255, 0.2)'
              : 'rgba(106, 56, 194, 0.14)',
          },
        ]}
      />
      <View
        style={[
          styles.glowBottom,
          {
            backgroundColor: isDark
              ? 'rgba(106, 124, 255, 0.18)'
              : 'rgba(74, 99, 214, 0.1)',
          },
        ]}
      />
      <View style={styles.layer}>{body}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  layer: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 128,
  },
  padded: {
    paddingHorizontal: spacing.xl,
  },
  glowTop: {
    position: 'absolute',
    top: -90,
    right: -30,
    width: 210,
    height: 210,
    borderRadius: 220,
  },
  glowBottom: {
    position: 'absolute',
    bottom: 120,
    left: -65,
    width: 180,
    height: 180,
    borderRadius: 180,
  },
});
