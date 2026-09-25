import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon, AppIconName } from '../../../ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { HomeScreen } from './HomeScreen';
import { AccountsTabScreen } from '../../accounts/screens/AccountsTabScreen';
import { CardsTabScreen } from '../../cards/screens/CardsTabScreen';
import { ProfileAndSettingsScreen } from '../../profile/screens/ProfileAndSettingsScreen';
import { radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { TAB_BAR } from '../tabBarSpace';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

// Real frosted glass where the app build carries the blur view (and in the browser);
// older builds keep the tinted capsule.
let BlurView: React.ComponentType<any> | null = null;
try {
  const hasNative =
    Platform.OS === 'web' || Boolean(require('expo-modules-core').requireOptionalNativeModule('ExpoBlurView'));
  if (hasNative) BlurView = require('expo-blur').BlurView;
} catch {
  BlurView = null;
}

// The floating tab capsule: deep jade in both themes, lit a little from above; the open tab
// fills with mint.
const CAPSULE = '#0B211E';
const CAPSULE_DARK = '#12302B';
const CAPSULE_SHADE = ['rgba(18,51,46,0.92)', 'rgba(11,33,30,0.86)', 'rgba(8,24,21,0.9)'] as const;
const CAPSULE_SHADE_DARK = ['rgba(26,65,58,0.9)', 'rgba(18,48,43,0.84)', 'rgba(13,37,33,0.88)'] as const;
const MINT = '#7FF0D8';
const INK = '#023730';
const IDLE_ICON = 'rgba(255,255,255,0.62)';

type Tab = { label: string; icon: AppIconName };

/** One round tab. Choosing it grows a mint disc in and swaps the outline icon for a filled one. */
function TabButton({ tab, active, onPress }: { key?: string; tab: Tab; active: boolean; onPress: () => void }) {
  const lit = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(lit, { toValue: active ? 1 : 0, friction: 7, tension: 120, useNativeDriver: true }).start();
  }, [active, lit]);

  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: active }}
      hitSlop={4}
      style={tabStyles.slot}
    >
      <View style={tabStyles.ring} />
      <AnimatedView
        pointerEvents="none"
        style={[
          tabStyles.discGlow,
          { opacity: lit.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }) },
          { transform: [{ scale: lit.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] },
        ]}
      />
      <AnimatedView
        style={[
          tabStyles.disc,
          { opacity: lit, transform: [{ scale: lit.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }] },
        ]}
      />
      <AnimatedView style={[tabStyles.icon, { opacity: lit.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <AppIcon name={tab.icon} size={22} color={IDLE_ICON} weight="regular" />
      </AnimatedView>
      <AnimatedView style={[tabStyles.icon, { opacity: lit }]}>
        <AppIcon name={tab.icon} size={22} color={INK} weight="fill" />
      </AnimatedView>
    </Pressable>
  );
}

export function DashboardScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [activeIndex, setActiveIndex] = useState(0);
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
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
    <TabButton key={tab.label} tab={tab} active={index === activeIndex} onPress={() => setActiveIndex(index)} />
  );

  return (
    <SafeAreaView style={styles.safe} edges={activeIndex === 0 ? ['left', 'right'] : ['top', 'left', 'right']}>
      <View style={styles.content}>{renderScreen()}</View>

      {/* Floats over the page: only the capsule and the scan button take touches. */}
      <View style={[styles.tabBarWrap, { paddingBottom: insets.bottom + TAB_BAR.bottomGap }]} pointerEvents="box-none">
        <View style={[styles.capsule, BlurView && styles.capsuleFrosted]} accessibilityRole="tablist">
          {BlurView ? (
            <View pointerEvents="none" style={styles.capsuleShade}>
              <BlurView
                intensity={isDark ? 50 : 40}
                tint="dark"
                experimentalBlurMethod="dimezisBlurView"
                style={StyleSheet.absoluteFill}
              />
            </View>
          ) : null}
          <LinearGradient
            pointerEvents="none"
            colors={isDark ? CAPSULE_SHADE_DARK : CAPSULE_SHADE}
            locations={[0, 0.55, 1]}
            style={[styles.capsuleShade, BlurView && styles.capsuleShadeOverBlur]}
          />
          {/* Hairlines of light along both edges, the way glass catches it. */}
          <View pointerEvents="none" style={styles.capsuleSheen} />
          <View pointerEvents="none" style={styles.capsuleFoot} />
          <View style={styles.tabGroup}>{tabs.slice(0, 2).map((tab, index) => renderTab(tab, index))}</View>
          <View pointerEvents="none" style={styles.centerGap} />
          <View style={styles.tabGroup}>{tabs.slice(2).map((tab, index) => renderTab(tab, index + 2))}</View>
        </View>

        {/* Scan stays the jade button it always was, rising out of the capsule. */}
        <Pressable
          style={styles.scanFabWrap}
          onPress={() => {
            haptics.tap();
            navigation.navigate('ScanQrCodeScreen');
          }}
          accessibilityRole="button"
          accessibilityLabel="Scan QR code"
        >
          <View style={styles.scanFabOuter}>
            <View style={styles.scanFabInner}>
              <AppIcon name="scan" size={26} color={colors.white} weight="bold" />
            </View>
          </View>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const FAB_RISE = TAB_BAR.scanRise;
const CAPSULE_HEIGHT = TAB_BAR.capsuleHeight;
const FAB_SIZE = 68;

const tabStyles = StyleSheet.create({
  slot: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  discGlow: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(127,240,216,0.22)',
  },
  disc: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: MINT,
    shadowColor: MINT,
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  icon: {
    position: 'absolute',
  },
});

const createStyles = (colors: typeof import('../../../ui/theme').lightColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flex: 1,
    },
    tabBarWrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingTop: FAB_RISE,
      paddingHorizontal: spacing.m,
    },
    capsule: {
      height: CAPSULE_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.s + 2,
      borderRadius: CAPSULE_HEIGHT / 2,
      // Translucent, so the page tints through the glass.
      backgroundColor: isDark ? 'rgba(18,48,43,0.72)' : 'rgba(11,33,30,0.78)',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.14)',
      // A light lift only, so no dark halo shows around it.
      shadowColor: '#021A17',
      shadowOpacity: 0.16,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
    capsuleShade: {
      ...StyleSheet.absoluteFillObject,
      // Sits inside the 1px border, so its corners are 1 tighter.
      borderRadius: CAPSULE_HEIGHT / 2 - 1,
      overflow: 'hidden',
    },
    // Over a real blur, the colour thins so the page shows through frosted.
    capsuleFrosted: {
      backgroundColor: isDark ? 'rgba(18,48,43,0.35)' : 'rgba(11,33,30,0.42)',
    },
    capsuleShadeOverBlur: {
      opacity: 0.55,
    },
    capsuleSheen: {
      position: 'absolute',
      top: 1,
      left: 28,
      right: 28,
      height: 1,
      backgroundColor: 'rgba(255,255,255,0.22)',
    },
    capsuleFoot: {
      position: 'absolute',
      bottom: 1,
      left: 40,
      right: 40,
      height: 1,
      backgroundColor: 'rgba(255,255,255,0.07)',
    },
    tabGroup: {
      flex: 1,
      flexDirection: 'row',
      justifyContent: 'space-around',
      alignItems: 'center',
    },
    centerGap: {
      width: 84,
    },
    scanFabWrap: {
      position: 'absolute',
      top: 0,
      alignSelf: 'center',
      zIndex: 20,
      elevation: 8,
    },
    scanFabOuter: {
      width: FAB_SIZE,
      height: FAB_SIZE,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(18,48,43,0.92)' : 'rgba(11,33,30,0.94)',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.12)',
      shadowColor: '#021A17',
      shadowOpacity: 0.16,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    scanFabInner: {
      width: 54,
      height: 54,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
      borderWidth: 1.5,
      borderColor: 'rgba(127,240,216,0.55)',
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
