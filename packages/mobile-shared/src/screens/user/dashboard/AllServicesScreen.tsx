import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../auth/AuthProvider';
import { AppIcon } from '../../../components/ui/AppIcon';
import { PageHeader, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { userService } from '../../../services/ui/user';
import {
  COMING_SOON,
  NEW_SERVICES,
  SERVICE_GROUPS,
  type ServiceGroupKey,
  type ServiceItem,
  buildServices,
  groupOfService,
  serviceMatches,
  serviceRoute,
} from './serviceCatalog';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const RECENT_KEY = 'recent_services_v1';
const RECENT_MAX = 4;

/** Every service in one place: search by everyday words, recent ones first, then grouped by what they do. */
export function AllServicesScreen() {
  const navigation = useNavigation<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Partial<Record<ServiceGroupKey, number>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', String(session?.user?.id ?? 'guest')],
    queryFn: () => userService.getDashboard(),
  });
  const services = useMemo(() => buildServices(dashboardQuery.data), [dashboardQuery.data]);

  useEffect(() => {
    SecureStore.getItemAsync(RECENT_KEY)
      .then((value) => setRecent(value ? value.split(',').filter(Boolean) : []))
      .catch(() => undefined);
  }, []);

  const open = (item: ServiceItem) => {
    haptics.select();
    // Not open yet: say so briefly, and leave it out of recents.
    if (COMING_SOON.has(item.screen)) {
      setNotice(`${item.label} is coming soon.`);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), 2200);
      return;
    }
    const next = [item.screen, ...recent.filter((screen) => screen !== item.screen)].slice(0, RECENT_MAX);
    setRecent(next);
    SecureStore.setItemAsync(RECENT_KEY, next.join(',')).catch(() => undefined);
    const route = serviceRoute(item.screen);
    navigation.navigate(route.screen, route.params);
  };

  const needle = query.trim().toLowerCase();
  const results = needle ? services.filter((item) => serviceMatches(item, needle)) : [];
  const recentItems = recent
    .map((screen) => services.find((item) => item.screen === screen))
    .filter((item): item is ServiceItem => Boolean(item) && !COMING_SOON.has(String(item?.screen)));
  const groups = SERVICE_GROUPS.map((group) => ({
    ...group,
    items: services.filter((item) => groupOfService(item.screen) === group.key),
  })).filter((group) => group.items.length);

  const tintFor = (screen: string) => SERVICE_GROUPS.find((group) => group.key === groupOfService(screen))!.tint;

  const renderTile = (item: ServiceItem, keyPrefix = '') => {
    const tint = tintFor(item.screen);
    const soon = COMING_SOON.has(item.screen);
    return (
      <Pressable
        key={`${keyPrefix}${item.screen}`}
        style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
        onPress={() => open(item)}
        accessibilityRole="button"
        accessibilityLabel={soon ? `${item.label}, coming soon` : item.label}
      >
        <View
          style={[styles.tileIcon, { backgroundColor: isDark ? `${tint}33` : `${tint}14` }, soon && styles.tileSoon]}
        >
          <AppIcon screen={item.screen} ionicon={item.icon as any} size={24} color={isDark ? colors.text : tint} />
          {soon ? (
            <View style={styles.soonBadge}>
              <Text style={styles.soonText}>Soon</Text>
            </View>
          ) : NEW_SERVICES.has(item.screen) ? (
            <View style={styles.newBadge}>
              <Text style={styles.newText}>New</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.tileLabel, soon && styles.tileLabelSoon]} numberOfLines={2}>
          {item.label}
        </Text>
      </Pressable>
    );
  };

  const jumpTo = (key: ServiceGroupKey) => {
    haptics.select();
    const y = sectionY.current[key];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.s), animated: true });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="All services" onBack={() => navigation.goBack()} />

      <View style={styles.top}>
        <View style={styles.search}>
          <AppIcon name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search, e.g. recharge, rent, school"
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search services"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
              <AppIcon name="closeCircle" size={18} color={colors.muted} weight="fill" />
            </Pressable>
          ) : null}
        </View>

        {!needle ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {groups.map((group) => (
              <Pressable
                key={group.key}
                style={styles.chip}
                onPress={() => jumpTo(group.key)}
                accessibilityRole="button"
                accessibilityLabel={`Go to ${group.title}`}
              >
                <View style={[styles.chipDot, { backgroundColor: group.tint }]} />
                <Text style={styles.chipText}>{group.chip}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {needle ? (
          results.length ? (
            <>
              <Text style={styles.sectionTitle}>
                {results.length} {results.length === 1 ? 'result' : 'results'}
              </Text>
              <View style={styles.grid}>{results.map((item) => renderTile(item, 'search-'))}</View>
            </>
          ) : (
            <View style={styles.empty}>
              <AppIcon name="search" size={26} color={colors.muted} />
              <Text style={styles.emptyTitle}>Nothing matches “{query.trim()}”</Text>
              <Text style={styles.emptyBody}>Try another word, like “bill”, “card” or “send”.</Text>
            </View>
          )
        ) : (
          <>
            {recentItems.length ? (
              <View style={styles.recentCard}>
                <Text style={styles.recentTitle}>Recent</Text>
                <View style={styles.grid}>{recentItems.map((item) => renderTile(item, 'recent-'))}</View>
              </View>
            ) : null}

            {groups.map((group) => (
              <View
                key={group.key}
                onLayout={(event) => {
                  sectionY.current[group.key] = event.nativeEvent.layout.y;
                }}
              >
                <View style={styles.sectionHead}>
                  <View style={[styles.sectionBar, { backgroundColor: group.tint }]} />
                  <Text style={styles.sectionTitle}>{group.title}</Text>
                </View>
                <View style={styles.grid}>{group.items.map((item) => renderTile(item))}</View>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      {notice ? (
        <View style={styles.notice} pointerEvents="none" accessibilityLiveRegion="polite">
          <AppIcon name="clock" size={16} color="#FFFFFF" />
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    pressed: {
      opacity: 0.7,
    },
    top: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.s,
    },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    searchInput: {
      flex: 1,
      paddingVertical: spacing.s + 6,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    chips: {
      marginTop: spacing.s + 2,
      gap: spacing.s,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chipDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    chipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    recentCard: {
      marginTop: spacing.s,
      paddingHorizontal: spacing.s,
      paddingTop: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    recentTitle: {
      marginLeft: spacing.s,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    sectionHead: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    sectionBar: {
      width: 4,
      height: 16,
      borderRadius: 2,
    },
    sectionTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    tile: {
      width: '25%',
      alignItems: 'center',
      paddingVertical: spacing.s,
    },
    tileIcon: {
      width: 56,
      height: 56,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    newBadge: {
      position: 'absolute',
      top: -6,
      right: -10,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.max,
      backgroundColor: colors.danger,
      borderWidth: 2,
      borderColor: colors.background,
    },
    tileSoon: {
      opacity: 0.5,
    },
    tileLabelSoon: {
      color: colors.muted,
    },
    soonBadge: {
      position: 'absolute',
      top: -6,
      right: -10,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.max,
      backgroundColor: colors.muted,
      borderWidth: 2,
      borderColor: colors.background,
    },
    soonText: {
      fontSize: 9,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    notice: {
      position: 'absolute',
      left: spacing.m,
      right: spacing.m,
      bottom: spacing.xl,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? '#1E3538' : '#0B1714',
    },
    noticeText: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    newText: {
      fontSize: 9,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    tileLabel: {
      marginTop: 6,
      paddingHorizontal: 2,
      fontSize: 12,
      lineHeight: 15,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    empty: {
      marginTop: spacing.xl,
      alignItems: 'center',
      gap: spacing.s,
    },
    emptyTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
