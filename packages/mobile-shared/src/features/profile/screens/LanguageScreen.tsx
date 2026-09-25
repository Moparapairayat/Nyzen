import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ActionButton, ServiceNote, ServicePage, fonts, radius, spacing } from '../../../ui';
import { AppIcon } from '../../../ui/AppIcon';
import { useLanguage } from '../../../lib/hooks/useLanguage';
import { useTheme } from '../../../lib/hooks/useTheme';
import { applyLanguage } from '../../../lib/storage/languageStore';
import { userService } from '../../../lib/api/user';
import { extractApiErrorMessage } from '../../../lib/api/helpers';

type LanguageCode = 'en' | 'bn';

const LANGUAGES: Array<{ code: LanguageCode; name: string; nativeName: string; mark: string }> = [
  { code: 'en', name: 'English', nativeName: 'English', mark: 'Aa' },
  { code: 'bn', name: 'Bangla', nativeName: 'বাংলা', mark: 'অ' },
];

export function LanguageScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [selected, setSelected] = useState<LanguageCode>('en');
  const [saved, setSaved] = useState<LanguageCode | null>(null);

  const preferencesQuery = useQuery({
    queryKey: ['app-preferences'],
    queryFn: () => userService.getAppPreferences(),
  });

  // The saved choice arrives once; after that the screen owns the selection.
  useEffect(() => {
    if (saved !== null || preferencesQuery.isLoading) return;
    const stored = String(preferencesQuery.data?.preferences?.language ?? '')
      .trim()
      .toLowerCase();
    const code: LanguageCode = stored === 'bn' ? 'bn' : 'en';
    setSelected(code);
    setSaved(code);
    void applyLanguage(code);
  }, [saved, preferencesQuery.data, preferencesQuery.isLoading]);

  const selectedItem = LANGUAGES.find((item) => item.code === selected) ?? LANGUAGES[0];

  const saveMutation = useMutation({
    mutationFn: () => userService.updateAppPreferences({ language: selected }),
    onSuccess: async () => {
      await applyLanguage(selected);
      setSaved(selected);
      await queryClient.invalidateQueries({ queryKey: ['app-preferences'] });
      Alert.alert(t('Language Saved'), `${t(selectedItem.name)} ${t('is selected for this device.')}`);
    },
    onError: (error) => {
      Alert.alert(t('Failed'), extractApiErrorMessage(error, t('Could not update language.')));
    },
  });

  return (
    <ServicePage
      title={t('Language')}
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      footer={
        <ActionButton
          label={t('Apply Language')}
          loading={saveMutation.isPending}
          loadingLabel={t('Applying...')}
          disabled={preferencesQuery.isLoading || selected === saved}
          onPress={() => saveMutation.mutate()}
        />
      }
    >
      <Text style={styles.lead}>{t('Select the language that feels natural for your daily use.')}</Text>

      <View style={styles.list}>
        {LANGUAGES.map((item, index) => {
          const active = item.code === selected;
          return (
            <Pressable
              key={item.code}
              style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.pressed]}
              onPress={() => setSelected(item.code)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <View style={[styles.mark, active && styles.markOn]}>
                <Text style={[styles.markText, active && styles.markTextOn]}>{item.mark}</Text>
              </View>
              <View style={styles.rowText}>
                <Text style={styles.name}>{item.nativeName}</Text>
                <Text style={styles.sub}>
                  {item.code === saved ? t('Active') : t(item.name)}
                </Text>
              </View>
              <View style={[styles.radio, active && styles.radioOn]}>
                {active ? <AppIcon name="check" size={13} color={colors.white} weight="bold" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <ServiceNote>
        {t('Localized labels and messages')}. Amounts, names and bank details stay as they are.
      </ServiceNote>
    </ServicePage>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    lead: {
      marginTop: spacing.s,
      marginBottom: spacing.l,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    list: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    pressed: {
      opacity: 0.7,
    },
    mark: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    markOn: {
      backgroundColor: colors.primarySoft,
    },
    markText: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    markTextOn: {
      color: colors.primary,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    name: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 2,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
  });
