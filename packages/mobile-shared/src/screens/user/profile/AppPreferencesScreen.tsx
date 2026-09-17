import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Chip, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { applyThemeMode, getThemeMode, ThemeMode } from '../../../services/themeStore';
import { applyCurrency, getCurrency, CurrencyCode } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useAuth } from '../../../auth/AuthProvider';

const currencies: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'BDT'];
const themes: { label: string; value: ThemeMode }[] = [
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
  { label: 'System', value: 'system' },
];

export function AppPreferencesScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { session, updateSession } = useAuth();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [theme, setTheme] = useState<ThemeMode>('system');
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [haptics, setHaptics] = useState(true);
  const [loadedFromBackend, setLoadedFromBackend] = useState(false);

  useEffect(() => {
    let mounted = true;
    getThemeMode().then((mode) => {
      if (mounted && mode) setTheme(mode);
    });
    getCurrency().then((storedCurrency) => {
      if (mounted && storedCurrency) setCurrency(storedCurrency);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const preferencesQuery = useQuery({
    queryKey: ['app-preferences'],
    queryFn: () => userService.getAppPreferences(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      userService.updateAppPreferences({
        currency,
        theme,
        balance_hidden: balanceHidden,
        haptics_enabled: haptics,
      }),
    onSuccess: async (response) => {
      const nextWallet =
        response?.wallet && typeof response.wallet === 'object' ? response.wallet : undefined;
      const nextBalance = Number(nextWallet?.available_balance ?? nextWallet?.balance ?? 0);

      if (nextWallet) {
        queryClient.setQueryData(['wallet-summary'], {
          wallet: nextWallet,
          wallets: Array.isArray(response?.wallets) ? response.wallets : [],
          supported_currencies: Array.isArray(response?.supported_currencies)
            ? response.supported_currencies
            : [],
          active_currency:
            typeof response?.active_currency === 'string' ? response.active_currency : currency,
          total_balance: Number(response?.total_balance ?? nextBalance),
        });
      }

      queryClient.invalidateQueries({ queryKey: ['app-preferences'] });
      queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['add-money-methods'] });
      await applyThemeMode(theme);
      await applyCurrency(currency);
      if (nextWallet && session?.user) {
        await updateSession({
          user: {
            ...session.user,
            balance: Number.isFinite(nextBalance) ? nextBalance : 0,
            wallet: nextWallet,
          },
        } as any);
      }
      Alert.alert('Saved', 'Preferences updated successfully.');
    },
    onError: (error) => {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not update preferences.'));
    },
  });

  useEffect(() => {
    if (loadedFromBackend) return;
    const payload = preferencesQuery.data?.preferences;
    if (!payload || typeof payload !== 'object') return;

    const nextCurrency = String(payload.currency ?? '').toUpperCase() as CurrencyCode;
    const nextTheme = String(payload.theme ?? '').toLowerCase() as ThemeMode;
    if (currencies.includes(nextCurrency)) {
      setCurrency(nextCurrency);
      void applyCurrency(nextCurrency);
    }
    if (nextTheme === 'light' || nextTheme === 'dark' || nextTheme === 'system') {
      setTheme(nextTheme);
      void applyThemeMode(nextTheme);
    }
    setBalanceHidden(Boolean(payload.balance_hidden));
    setHaptics(Boolean(payload.haptics_enabled ?? true));
    setLoadedFromBackend(true);
  }, [preferencesQuery.data, loadedFromBackend]);

  const handleThemeChange = async (mode: ThemeMode) => {
    setTheme(mode);
    await applyThemeMode(mode);
  };

  const handleCurrencyChange = async (code: CurrencyCode) => {
    setCurrency(code);
    await applyCurrency(code);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="App Preferences" subtitle="Customize your experience" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brandSoft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroTitle}>Personalize NyZen</Text>
              <Text style={styles.heroSubtitle}>Your display and currency settings</Text>
            </View>
            <View style={styles.heroIcon}>
              <Ionicons name="options" size={18} color={colors.white} />
            </View>
          </View>
          <View style={styles.heroRow}>
            <View style={styles.heroPill}>
              <Ionicons name="wallet-outline" size={14} color={colors.white} />
              <Text style={styles.heroPillText}>{currency}</Text>
            </View>
            <View style={styles.heroPill}>
              <Ionicons name="moon-outline" size={14} color={colors.white} />
              <Text style={styles.heroPillText}>{theme}</Text>
            </View>
            <View style={styles.heroPill}>
              <Ionicons name={balanceHidden ? 'eye-off-outline' : 'eye-outline'} size={14} color={colors.white} />
              <Text style={styles.heroPillText}>{balanceHidden ? 'Hidden' : 'Visible'}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Currency</Text>
          <View style={styles.chipRow}>
            {currencies.map((item) => (
              <Chip key={item} label={item} selected={currency === item} onPress={() => handleCurrencyChange(item)} />
            ))}
          </View>
          <View style={styles.currencyNote}>
            <Ionicons name="swap-horizontal-outline" size={16} color={colors.primary} />
            <Text style={styles.currencyNoteText}>
              Changing currency converts your wallet balance view and updates supported payment flows.
            </Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Theme</Text>
          <View style={styles.chipRow}>
            {themes.map((item) => (
              <Chip
                key={item.value}
                label={item.label}
                selected={theme === item.value}
                onPress={() => handleThemeChange(item.value)}
              />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Display</Text>
          <PreferenceRow
            title="Hide balance"
            subtitle="Mask wallet balance on dashboard"
            enabled={balanceHidden}
            onToggle={() => setBalanceHidden((prev) => !prev)}
            icon="eye-off-outline"
            styles={styles}
            colors={colors}
          />
          <PreferenceRow
            title="Haptic feedback"
            subtitle="Vibrate on key actions"
            enabled={haptics}
            onToggle={() => setHaptics((prev) => !prev)}
            icon="pulse-outline"
            styles={styles}
            colors={colors}
          />
        </Card>

        <Button
          label={saveMutation.isPending ? 'Saving...' : 'Save Preferences'}
          onPress={() => saveMutation.mutate()}
          disabled={saveMutation.isPending || preferencesQuery.isLoading}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function PreferenceRow({
  title,
  subtitle,
  enabled,
  onToggle,
  icon,
  styles,
  colors,
}: {
  title: string;
  subtitle: string;
  enabled: boolean;
  onToggle: () => void;
  icon: string;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.preferenceRow}>
      <View style={styles.preferenceIcon}>
        <Ionicons name={icon as any} size={18} color={colors.primary} />
      </View>
      <View style={styles.preferenceText}>
        <Text style={styles.preferenceTitle}>{title}</Text>
        <Text style={styles.preferenceSubtitle}>{subtitle}</Text>
      </View>
      <Pressable onPress={onToggle} style={[styles.toggle, enabled && styles.toggleOn]}>
        <View style={[styles.toggleKnob, enabled && styles.toggleKnobOn]} />
      </Pressable>
    </View>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    hero: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(255,255,255,0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
      textTransform: 'capitalize',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    currencyNote: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
      borderRadius: radius.l,
      padding: spacing.s,
      backgroundColor: isDark ? 'rgba(34,197,94,0.10)' : colors.primarySoft,
    },
    currencyNoteText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    preferenceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.m,
    },
    preferenceIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(34,197,94,0.18)' : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.s,
    },
    preferenceText: {
      flex: 1,
    },
    preferenceTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    preferenceSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    toggle: {
      width: 46,
      height: 26,
      borderRadius: 13,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      padding: 3,
    },
    toggleOn: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.22)' : colors.primarySoft,
    },
    toggleKnob: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.white,
    },
    toggleKnobOn: {
      marginLeft: 20,
      backgroundColor: colors.primary,
    },
  });
