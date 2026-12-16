import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../lib/hooks/useTheme';
import { AppIcon } from './AppIcon';
import { fonts, radius, spacing, type ThemeColors } from './theme';

type ErrorBoundaryProps = {
  children?: React.ReactNode;
  /** What to show instead of the children once they have thrown; `reset` renders them again. */
  fallback: (reset: () => void) => React.ReactNode;
};

type ErrorBoundaryState = { failed: boolean };

// This package's tsconfig resolves `react` to its JavaScript, which loses the class
// component typings, so the base class is typed here explicitly.
const BoundaryBase = React.Component as unknown as new (props: ErrorBoundaryProps) => {
  props: ErrorBoundaryProps;
  state: ErrorBoundaryState;
  setState(next: ErrorBoundaryState): void;
};

/**
 * Catches an error thrown while rendering its children, so one broken screen
 * shows a way out instead of taking the whole app down to a blank screen.
 */
export class ErrorBoundary extends BoundaryBase {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  reset = () => {
    this.setState({ failed: false });
  };

  render() {
    return this.state.failed ? this.props.fallback(this.reset) : this.props.children;
  }
}

function ScreenErrorFallback({ onRetry, homeRoute }: { onRetry: () => void; homeRoute: string }) {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const leave = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate(homeRoute);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <View style={styles.mark}>
          <AppIcon name="warning" size={30} color={colors.danger} weight="fill" />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          Something went wrong
        </Text>
        <Text style={styles.subtitle}>This screen could not be shown. Try again, or go back and open it once more.</Text>
      </View>
      <View style={styles.actions}>
        <Pressable style={styles.primary} onPress={onRetry} accessibilityRole="button">
          <Text style={styles.primaryText}>Try again</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={leave} accessibilityRole="button">
          <Text style={styles.secondaryText}>Go back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

/** For a navigator's `screenLayout`: every screen gets its own boundary, so an error stays inside the screen that threw it. */
export function screenErrorLayout(homeRoute: string) {
  return function ScreenErrorLayout({ children }: { children: React.ReactNode }) {
    return (
      <ErrorBoundary fallback={(reset) => <ScreenErrorFallback onRetry={reset} homeRoute={homeRoute} />}>
        {children}
      </ErrorBoundary>
    );
  };
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.xl },
    body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    mark: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      marginBottom: spacing.l,
    },
    title: { fontSize: 20, fontFamily: fonts.bold, color: colors.text, textAlign: 'center' },
    subtitle: {
      marginTop: spacing.s,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.body,
      textAlign: 'center',
    },
    actions: { gap: spacing.m, paddingBottom: spacing.l },
    primary: {
      height: 52,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryText: { color: colors.white, fontSize: 16, fontFamily: fonts.bold },
    secondary: {
      height: 52,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    secondaryText: { color: colors.primary, fontSize: 16, fontFamily: fonts.bold },
  });
