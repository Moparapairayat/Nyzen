import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { PageHeader, SettingsGroup, SettingsRow, fonts, radius, spacing } from '../../../components/ui';
import { applyThemeMode, getThemeMode, ThemeMode } from '../../../services/themeStore';
import { applyCurrency, getCurrency, CurrencyCode } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useAuth } from '../../../auth/AuthProvider';

const CURRENCIES: Array<{ code: CurrencyCode; name: string; flag: string }> = [
  { code: 'USD', name: 'US Dollar', flag: '🇺🇸' },
  { code: 'EUR', name: 'Euro', flag: '🇪🇺' },
  { code: 'GBP', name: 'British Pound', flag: '🇬🇧' },
  { code: 'BDT', name: 'Bangladeshi Taka', flag: '🇧🇩' },
];

const THEMES: Array<{ label: string; value: ThemeMode; icon: AppIconName }> = [
  { label: 'Light', value: 'light', icon: 'sun' },
  { label: 'Dark', value: 'dark', icon: 'moon' },
  { label: 'System', value: 'system', icon: 'phone' },
];

type Prefs = { currency: CurrencyCode; theme: ThemeMode; balanceHidden: boolean; haptics: boolean };

export function AppPreferencesScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [theme, setTheme] = useState<ThemeMode>('system');
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [haptics, setHaptics] = useState(true);
  const [saved, setSaved] = useState<Prefs | null>(null);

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
      const nextWallet = response?.wallet && typeof response.wallet === 'object' ? response.wallet : undefined;
      const nextBalance = Number(nextWallet?.available_balance ?? nextWallet?.balance ?? 0);

      if (nextWallet) {
        queryClient.setQueryData(['wallet-summary'], {
          wallet: nextWallet,
          wallets: Array.isArray(response?.wallets) ? response.wallets : [],
          supported_currencies: Array.isArray(response?.supported_currencies) ? response.supported_currencies : [],
          active_currency: typeof response?.active_currency === 'string' ? response.active_currency : currency,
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
      setSaved({ currency, theme, balanceHidden, haptics });
    },
    onError: (error) => {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not update preferences.'));
    },
  });

  useEffect(() => {
    if (saved) return;
    const payload = preferencesQuery.data?.preferences;
    if (!payload || typeof payload !== 'object') return;

    const nextCurrency = String(payload.currency ?? '').toUpperCase() as CurrencyCode;
    const nextTheme = String(payload.theme ?? '').toLowerCase() as ThemeMode;
    const loaded: Prefs = {
      currency: CURRENCIES.some((item) => item.code === nextCurrency) ? nextCurrency : currency,
      theme: nextTheme === 'light' || nextTheme === 'dark' || nextTheme === 'system' ? nextTheme : theme,
      balanceHidden: Boolean(payload.balance_hidden),
      haptics: Boolean(payload.haptics_enabled ?? true),
    };
    setCurrency(loaded.currency);
    void applyCurrency(loaded.currency);
    setTheme(loaded.theme);
    void applyThemeMode(loaded.theme);
    setBalanceHidden(loaded.balanceHidden);
    setHaptics(loaded.haptics);
    setSaved(loaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferencesQuery.data, saved]);

  // Currency and theme preview straight away; Save stores them on the account.
  const handleThemeChange = async (mode: ThemeMode) => {
    setTheme(mode);
    await applyThemeMode(mode);
  };

  const handleCurrencyChange = async (code: CurrencyCode) => {
    setCurrency(code);
    await applyCurrency(code);
  };

  const dirty =
    !saved || saved.currency !== currency || saved.theme !== theme || saved.balanceHidden !== balanceHidden || saved.haptics !== haptics;

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="App preferences" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SettingsGroup title="Main currency" footer="Balances and totals are shown in this currency. Your money is not converted.">
          {CURRENCIES.map((item) => {
            const selected = currency === item.code;
            return (
              <Pressable
                key={item.code}
                style={({ pressed }) => [styles.currencyRow, pressed && styles.rowPressed]}
                onPress={() => void handleCurrencyChange(item.code)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
              >
                <View style={styles.flagCircle}>
                  <Text style={styles.flag}>{item.flag}</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.currencyCode}>{item.code}</Text>
                  <Text style={styles.currencyName}>{item.name}</Text>
                </View>
                <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
              </Pressable>
            );
          })}
        </SettingsGroup>

        <Text style={styles.groupTitle}>Appearance</Text>
        <View style={styles.themeRow}>
          {THEMES.map((item) => {
            const selected = theme === item.value;
            return (
              <Pressable
                key={item.value}
                style={[styles.themeTile, selected && styles.themeTileSelected]}
                onPress={() => void handleThemeChange(item.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
              >
                <View style={[styles.themeIcon, selected && styles.themeIconSelected]}>
                  <AppIcon name={item.icon} size={20} color={selected ? colors.white : colors.primary} weight={selected ? 'fill' : 'regular'} />
                </View>
                <Text style={[styles.themeLabel, selected && styles.themeLabelSelected]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <SettingsGroup title="Display">
          <SettingsRow
            icon="eyeOff"
            title="Hide balances"
            subtitle="Show •••• until you tap to reveal"
            toggle={{ value: balanceHidden, onChange: setBalanceHidden }}
          />
          <SettingsRow icon="pulse" title="Vibration" subtitle="A light tap on key actions" toggle={{ value: haptics, onChange: setHaptics }} />
        </SettingsGroup>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={({ pressed }) => [styles.saveButton, (!dirty || saveMutation.isPending) && styles.saveDisabled, pressed && dirty && styles.pressed]}
          onPress={() => saveMutation.mutate()}
          disabled={!dirty || saveMutation.isPending}
          accessibilityRole="button"
        >
          {saveMutation.isPending ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.saveText}>{dirty ? 'Save changes' : 'Saved'}</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    rowPressed: {
      opacity: 0.7,
    },
    currencyRow: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    flagCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    flag: {
      fontSize: 20,
    },
    rowText: {
      flex: 1,
    },
    currencyCode: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    currencyName: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
    },
    radioOn: {
      borderColor: colors.primary,
    },
    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.primary,
    },
    groupTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      marginLeft: spacing.xs,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    themeRow: {
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    themeTile: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    themeTileSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    themeIcon: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    themeIconSelected: {
      backgroundColor: colors.primary,
    },
    themeLabel: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    themeLabelSelected: {
      color: colors.primary,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    saveButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    saveDisabled: {
      opacity: 0.45,
    },
    saveText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
