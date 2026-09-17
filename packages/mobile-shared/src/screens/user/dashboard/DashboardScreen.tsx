import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { HomeScreen } from './HomeScreen';
import { TransactionHistoryScreen } from '../transactions/TransactionHistoryScreen';
import { StatementScreen } from '../statements/StatementScreen';
import { ProfileAndSettingsScreen } from '../profile/ProfileAndSettingsScreen';
import { fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

export function DashboardScreen() {
  const navigation = useNavigation<any>();
  const [activeIndex, setActiveIndex] = useState(0);
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const tabs = useMemo(
    () => [
      { label: 'Home', icon: 'home-outline' },
      { label: 'History', icon: 'time-outline' },
      { label: 'Statement', icon: 'document-text-outline' },
      { label: 'Profile', icon: 'person-outline' },
    ],
    [],
  );

  const renderScreen = () => {
    switch (activeIndex) {
      case 0:
        return <HomeScreen />;
      case 1:
        return <TransactionHistoryScreen />;
      case 2:
        return <StatementScreen />;
      case 3:
        return <ProfileAndSettingsScreen />;
      default:
        return <HomeScreen />;
    }
  };

  const renderTab = (tab: { label: string; icon: string }, index: number) => {
    const active = index === activeIndex;
    return (
      <View key={tab.label} style={styles.tabItem}>
        <Pressable
          onPress={() => setActiveIndex(index)}
          style={[styles.tabPressable, active && styles.tabActive, active && isDark && styles.tabActiveDark]}
        >
          <Ionicons
            name={tab.icon as any}
            size={20}
            color={active ? colors.primary : colors.body}
          />
          <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.content}>{renderScreen()}</View>

      <View style={styles.tabBarWrap}>
        <Pressable style={styles.scanFabWrap} onPress={() => navigation.navigate('ScanQrCodeScreen')}>
          <View style={[styles.scanFabOuter, isDark && styles.scanFabOuterDark]}>
            <View style={[styles.scanFabInner, isDark && styles.scanFabInnerDark]}>
              <Ionicons name="qr-code-outline" size={24} color={colors.primary} />
            </View>
          </View>
          <Text style={[styles.scanFabLabel, isDark && styles.scanFabLabelDark]}>Scan QR</Text>
        </Pressable>

        <View style={[styles.tabBar, isDark && styles.tabBarDark]}>
          <View style={styles.tabGroup}>
            {tabs.slice(0, 2).map((tab, index) => renderTab(tab, index))}
          </View>
          <View pointerEvents="none" style={styles.centerGap} />
          <View style={styles.tabGroup}>
            {tabs.slice(2).map((tab, index) => renderTab(tab, index + 2))}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (
  colors: typeof import('../../../components/ui/theme').lightColors,
  isDark: boolean,
) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flex: 1,
    },
    tabBarWrap: {
      position: 'relative',
    },
    tabBar: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: spacing.s + 2,
      paddingBottom: spacing.s,
      paddingHorizontal: spacing.m,
      justifyContent: 'space-between',
    },
    tabGroup: {
      flex: 1,
      flexDirection: 'row',
      justifyContent: 'space-around',
      alignItems: 'center',
    },
    centerGap: {
      width: 88,
    },
    tabBarDark: {
      backgroundColor: colors.surfaceAlt,
      borderTopColor: colors.borderLight,
    },
    tabItem: {
      flex: 1,
    },
    tabPressable: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xs,
      minWidth: 64,
    },
    tabActive: {
      backgroundColor: 'rgba(22, 163, 74, 0.12)',
      borderRadius: 16,
      paddingVertical: spacing.xs,
    },
    tabActiveDark: {
      backgroundColor: 'rgba(34, 197, 94, 0.22)',
    },
    tabLabel: {
      marginTop: 2,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.body,
      textAlign: 'center',
    },
    tabLabelActive: {
      color: colors.primary,
      fontFamily: fonts.bold,
    },
    scanFabWrap: {
      position: 'absolute',
      top: -36,
      alignSelf: 'center',
      alignItems: 'center',
      width: 90,
      zIndex: 20,
    },
    scanFabOuter: {
      width: 72,
      height: 72,
      borderRadius: radius.max,
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: '#ECEAF8',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOpacity: 0.2,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    scanFabOuterDark: {
      backgroundColor: colors.surface,
      borderColor: colors.borderLight,
    },
    scanFabInner: {
      width: 54,
      height: 54,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    scanFabInnerDark: {
      backgroundColor: colors.surfaceAlt,
      borderColor: colors.border,
    },
    scanFabLabel: {
      marginTop: 6,
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
      textAlign: 'center',
    },
    scanFabLabelDark: {
      color: colors.primary,
    },
  });
