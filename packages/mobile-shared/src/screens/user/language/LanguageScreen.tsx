import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useLanguage } from '../../../hooks/useLanguage';
import { useTheme } from '../../../hooks/useTheme';
import { applyLanguage } from '../../../services/languageStore';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

type LanguageItem = {
  code: LanguageCode;
  name: string;
  nativeName: string;
  helper: string;
};

type LanguageCode = 'en' | 'bn';

const languageItems: LanguageItem[] = [
  {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    helper: 'Default app language',
  },
  {
    code: 'bn',
    name: 'Bangla',
    nativeName: 'Bangla',
    helper: 'Localized labels and messages',
  },
];

export function LanguageScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [selectedLanguage, setSelectedLanguage] = useState<LanguageCode>('en');
  const [loadedFromBackend, setLoadedFromBackend] = useState(false);

  const preferencesQuery = useQuery({
    queryKey: ['app-preferences'],
    queryFn: () => userService.getAppPreferences(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      userService.updateAppPreferences({
        language: selectedLanguage,
      }),
    onSuccess: async () => {
      await applyLanguage(selectedLanguage);
      await queryClient.invalidateQueries({ queryKey: ['app-preferences'] });
      Alert.alert(t('Language Saved'), `${t(selectedItem.name)} ${t('is selected for this device.')}`);
    },
    onError: (error) => {
      Alert.alert(
        t('Failed'),
        extractApiErrorMessage(error, t('Could not update language.')),
      );
    },
  });

  useEffect(() => {
    if (loadedFromBackend) return;
    if (preferencesQuery.isLoading) return;
    const rawLanguage = String(preferencesQuery.data?.preferences?.language ?? '')
      .trim()
      .toLowerCase();
    if (rawLanguage === 'en' || rawLanguage === 'bn') {
      setSelectedLanguage(rawLanguage);
      void applyLanguage(rawLanguage);
    }
    setLoadedFromBackend(true);
  }, [loadedFromBackend, preferencesQuery.data, preferencesQuery.isLoading]);

  const selectedItem =
    languageItems.find((item) => item.code === selectedLanguage) ?? languageItems[0];

  const handleApply = () => {
    saveMutation.mutate();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Language"
        subtitle="Set your preferred app language"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={gradients.brandSoft}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroHeader}>
            <View style={styles.heroIconWrap}>
              <AppIcon ionicon="language-outline" size={20} color={colors.white} />
            </View>
            <View style={styles.heroMeta}>
              <Text style={styles.heroTitle}>{t('Language Experience')}</Text>
              <Text style={styles.heroSubtitle}>
                {t('Select the language that feels natural for your daily use.')}
              </Text>
            </View>
          </View>
          <View style={styles.heroPill}>
            <Text style={styles.heroPillLabel}>{t('Selected')}</Text>
            <Text style={styles.heroPillValue}>{t(selectedItem.name)}</Text>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>{t('Available Languages')}</Text>
          {languageItems.map((item, index) => {
            const active = item.code === selectedLanguage;
            return (
              <Pressable
                key={item.code}
                style={[
                  styles.languageRow,
                  active && styles.languageRowActive,
                  index === languageItems.length - 1 && styles.languageRowLast,
                ]}
                onPress={() => setSelectedLanguage(item.code)}
              >
                <View style={[styles.languageIcon, active && styles.languageIconActive]}>
                  <AppIcon
                    ionicon={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={18}
                    color={active ? colors.primary : colors.muted}
                  />
                </View>
                <View style={styles.languageInfo}>
                  <Text style={styles.languageTitle}>{t(item.name)}</Text>
                  <Text style={styles.languageNative}>{item.nativeName}</Text>
                  <Text style={styles.languageHelper}>{t(item.helper)}</Text>
                </View>
                <View style={[styles.languageBadge, active && styles.languageBadgeActive]}>
                  <Text style={[styles.languageBadgeText, active && styles.languageBadgeTextActive]}>
                    {active ? t('Active') : t('Select')}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </Card>

        {preferencesQuery.isLoading ? (
          <Text style={styles.statusText}>{t('Loading language preference...')}</Text>
        ) : null}
        <Button
          label={saveMutation.isPending ? t('Applying...') : t('Apply Language')}
          onPress={handleApply}
          disabled={saveMutation.isPending || preferencesQuery.isLoading}
        />
      </ScrollView>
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
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    heroIconWrap: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: 'rgba(255,255,255,0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroMeta: {
      flex: 1,
      minWidth: 0,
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
      lineHeight: 17,
      color: 'rgba(255,255,255,0.88)',
    },
    heroPill: {
      marginTop: spacing.m,
      alignSelf: 'flex-start',
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.32)',
      backgroundColor: 'rgba(255,255,255,0.18)',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    heroPillLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.86)',
    },
    heroPillValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    languageRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s + 2,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    languageRowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    languageRowActive: {
      backgroundColor: isDark ? 'rgba(18, 160, 138, 0.1)' : 'rgba(0, 122, 108, 0.06)',
      borderRadius: radius.l,
      paddingHorizontal: spacing.s,
    },
    languageIcon: {
      width: 34,
      height: 34,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    languageIconActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? 'rgba(18, 160, 138, 0.22)' : colors.primarySoft,
    },
    languageInfo: {
      flex: 1,
      minWidth: 0,
    },
    languageTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    languageNative: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    languageHelper: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    languageBadge: {
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
    },
    languageBadgeActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? 'rgba(18, 160, 138, 0.24)' : colors.primarySoft,
    },
    languageBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.muted,
    },
    languageBadgeTextActive: {
      color: colors.primary,
    },
    statusText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
  });
