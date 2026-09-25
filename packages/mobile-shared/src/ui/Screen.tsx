import React, { useContext, useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { NavigationContext } from '@react-navigation/native';
import { useTheme } from '../lib/hooks/useTheme';
import { AppIcon } from './AppIcon';
import { fonts, radius, spacing, ThemeColors } from './theme';

type ScreenProps = {
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children?: React.ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Signed-out screens only: sits beside the back button, e.g. a progress bar. */
  authTop?: React.ReactNode;
};

export function Screen({ title, subtitle, right, children, scroll = true, contentStyle, authTop }: ScreenProps) {
  const { colors, isDark, auth } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  // Read softly, so a Screen outside a navigator still renders.
  const navigation = useContext(NavigationContext);

  if (auth) {
    const canGoBack = Boolean(navigation?.canGoBack());
    const body = scroll ? (
      <ScrollView
        contentContainerStyle={[styles.body, styles.authBody, contentStyle]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    ) : (
      <View style={[styles.body, styles.authBody, styles.bodyNoScroll, contentStyle]}>{children}</View>
    );

    return (
      <View style={styles.authRoot}>
        <StatusBar barStyle="light-content" />
        <LinearGradient colors={['#01443D', '#021A17', '#010B0A']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="authGlow" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#2FD3B5" stopOpacity={0.2} />
              <Stop offset="1" stopColor="#2FD3B5" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx="80%" cy="8%" rx="70%" ry="28%" fill="url(#authGlow)" />
        </Svg>
        <SafeAreaView style={styles.authSafe}>
          {canGoBack || authTop ? (
            <View style={styles.authTop}>
              {canGoBack ? (
              <Pressable
                style={({ pressed }) => [styles.authBack, pressed && styles.authBackPressed]}
                onPress={() => navigation?.goBack()}
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={6}
              >
                <AppIcon name="arrowLeft" size={20} color="#FFFFFF" weight="bold" />
              </Pressable>
              ) : null}
              {authTop ? <View style={styles.authTopExtra}>{authTop}</View> : null}
            </View>
          ) : null}
          <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {body}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
    );
  }

  if (scroll) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.container}>
          {(title || subtitle || right) && (
            <View style={styles.header}>
              <View style={styles.headerText}>
                {title ? <Text style={styles.title}>{title}</Text> : null}
                {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
              </View>
              {right ? <View style={styles.headerRight}>{right}</View> : null}
            </View>
          )}
          <ScrollView
            contentContainerStyle={[styles.body, contentStyle]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {(title || subtitle || right) && (
          <View style={styles.header}>
            <View style={styles.headerText}>
              {title ? <Text style={styles.title}>{title}</Text> : null}
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            {right ? <View style={styles.headerRight}>{right}</View> : null}
          </View>
        )}
        <View style={[styles.body, styles.bodyNoScroll, contentStyle]}>{children}</View>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
    },
    header: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.m,
      paddingBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.background,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    headerText: {
      flex: 1,
      minWidth: 0,
    },
    headerRight: {
      marginLeft: spacing.s,
    },
    title: {
      fontSize: 21,
      lineHeight: 28,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.xs,
      fontSize: 13,
      color: colors.body,
      fontFamily: fonts.regular,
    },
    body: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.xl,
    },
    bodyNoScroll: {
      flex: 1,
    },
    authRoot: {
      flex: 1,
      backgroundColor: '#021A17',
    },
    authSafe: {
      flex: 1,
    },
    authTop: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
    },
    authTopExtra: {
      flex: 1,
    },
    authBack: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.08)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.14)',
    },
    authBackPressed: {
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    authBody: {
      paddingHorizontal: spacing.l - 4,
    },
  });
