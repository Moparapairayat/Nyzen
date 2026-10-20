import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, AppIconName } from '../../../ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { HomeScreen } from './HomeScreen';
import { AccountsTabScreen } from '../../accounts/screens/AccountsTabScreen';
import { CardsTabScreen } from '../../cards/screens/CardsTabScreen';
import { ProfileAndSettingsScreen } from '../../profile/screens/ProfileAndSettingsScreen';
import { fonts } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { TAB_BAR } from '../tabBarSpace';

type ThemeColors = typeof import('../../../ui/theme').lightColors;
type Tab = { label: string; icon: AppIconName };

/** One tab: icon over its name, in brand green when open and grey otherwise. */
function TabButton({
  tab,
  active,
  onPress,
  colors,
  styles,
}: {
  key?: string;
  tab: Tab;
  active: boolean;
  onPress: () => void;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: active }}
      style={styles.tab}
    >
      <AppIcon name={tab.icon} size={23} color={active ? colors.primary : colors.muted} weight={active ? 'fill' : 'regular'} />
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>
        {tab.label}
      </Text>
    </Pressable>
  );
}

export function DashboardScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [activeIndex, setActiveIndex] = useState(0);
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();

  const tabs = useMemo<Tab[]>(
    () => [
      { label: 'Home', icon: 'home' },
      { label: 'Accounts', icon: 'wallet' },
      { label: 'Cards', icon: 'card' },
      { label: 'Profile', icon: 'profile' },
    ],
    [],
  );

  // Other screens can land on a tab: navigate('DashboardScreen', { tab: 'Cards', at: Date.now() }).
  const requestedTab = route.params?.tab as string | undefined;
  const requestedAt = route.params?.at as number | undefined;
  useEffect(() => {
    if (!requestedTab) return;
    const index = tabs.findIndex((tab) => tab.label === requestedTab);
    if (index >= 0) setActiveIndex(index);
  }, [requestedAt, requestedTab, tabs]);

  const renderScreen = () => {
    switch (activeIndex) {
      case 0:
        return <HomeScreen />;
      case 1:
        return <AccountsTabScreen />;
      case 2:
        return <CardsTabScreen />;
      case 3:
        return <ProfileAndSettingsScreen />;
      default:
        return <HomeScreen />;
    }
  };

  const renderTab = (tab: Tab, index: number) => (
    <TabButton
      key={tab.label}
      tab={tab}
      active={index === activeIndex}
      onPress={() => setActiveIndex(index)}
      colors={colors}
      styles={styles}
    />
  );

  return (
    <SafeAreaView style={styles.safe} edges={activeIndex === 0 ? ['left', 'right'] : ['top', 'left', 'right']}>
      <View style={styles.content}>{renderScreen()}</View>

      {/* A plain bar under the page, never over it: four tabs with Scan in the middle. */}
      <View style={[styles.bar, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
        {tabs.slice(0, 2).map((tab, index) => renderTab(tab, index))}

        <Pressable
          style={styles.tab}
          onPress={() => {
            haptics.tap();
            navigation.navigate('ScanQrCodeScreen');
          }}
          accessibilityRole="button"
          accessibilityLabel="Scan QR code"
        >
          {({ pressed }) => (
            <>
              <View style={[styles.scan, pressed && styles.scanPressed]}>
                <AppIcon name="scan" size={17} color={colors.white} weight="bold" />
              </View>
              <Text style={[styles.tabLabel, styles.scanLabel]}>Scan</Text>
            </>
          )}
        </Pressable>

        {tabs.slice(2).map((tab, index) => renderTab(tab, index + 2))}
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { flex: 1 },
    bar: {
      flexDirection: 'row',
      alignItems: 'stretch',
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    tab: {
      flex: 1,
      height: TAB_BAR.height,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    tabLabel: { fontSize: 11, fontFamily: fonts.regular, color: colors.muted },
    tabLabelActive: { fontFamily: fonts.bold, color: colors.primary },
    // A short pill rather than a circle, so Scan keeps the same icon-over-name rhythm as the tabs.
    scan: {
      width: 48,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    scanPressed: { opacity: 0.85, transform: [{ scale: 0.95 }] },
    scanLabel: { fontFamily: fonts.bold, color: colors.text },
  });
