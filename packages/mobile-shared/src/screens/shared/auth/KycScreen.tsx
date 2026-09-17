import React, { useEffect, useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userImages } from '../../../media/userImages';

export function KycScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  useEffect(() => {
    const timer = setTimeout(() => {
      navigation.replace('KycDiditSessionScreen');
    }, 0);
    return () => clearTimeout(timer);
  }, [navigation]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.loadingWrap}>
        <Image source={userImages.logoIcon} style={styles.logo} resizeMode="contain" />
      </View>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    loadingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
    },
    logo: {
      width: 28,
      height: 28,
      opacity: 0.45,
      tintColor: isDark ? colors.primaryLight : colors.primary,
    },
  });
