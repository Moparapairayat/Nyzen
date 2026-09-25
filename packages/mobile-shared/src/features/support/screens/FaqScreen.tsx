import React, { useMemo, useState } from 'react';
import { ActivityIndicator, LayoutAnimation, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ServiceNote, ServicePage, SettingsGroup, SettingsRow, fonts, radius, spacing } from '../../../ui';
import { AppIcon } from '../../../ui/AppIcon';
import { useTheme } from '../../../lib/hooks/useTheme';
import { userService } from '../../../lib/api/user';
import { normalizeFaq, type FaqEntry } from '../supportData';

export function FaqScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const faqQuery = useQuery({ queryKey: ['faq'], queryFn: () => userService.getFaq() });
  const entries = useMemo(() => normalizeFaq(faqQuery.data), [faqQuery.data]);

  const term = search.trim().toLowerCase();
  const visible = term
    ? entries.filter((entry) => `${entry.question} ${entry.answer}`.toLowerCase().includes(term))
    : entries;

  const toggle = (entry: FaqEntry) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenId((current) => (current === entry.id ? null : entry.id));
  };

  return (
    <ServicePage title="Help centre" onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}>
      <View style={styles.search}>
        <AppIcon name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search questions"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Clear search">
            <AppIcon name="closeCircle" size={18} color={colors.muted} weight="fill" />
          </Pressable>
        ) : null}
      </View>

      {faqQuery.isLoading ? (
        <ActivityIndicator style={styles.loader} color={colors.primary} />
      ) : faqQuery.isError ? (
        <ServiceNote tone="danger">We couldn't load the answers. Pull back and try again.</ServiceNote>
      ) : visible.length === 0 ? (
        <EmptyState
          icon="help"
          title={term ? 'No matching answers' : 'No answers yet'}
          subtitle={term ? 'Try other words, or ask our team directly.' : 'Our team can answer anything you need.'}
        />
      ) : (
        <View style={styles.list}>
          {visible.map((entry, index) => {
            const open = entry.id === openId;
            return (
              <Pressable
                key={entry.id}
                onPress={() => toggle(entry)}
                style={[styles.item, index > 0 && styles.itemBorder]}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
              >
                <View style={styles.questionRow}>
                  <Text style={styles.question}>{entry.question}</Text>
                  <View style={open ? styles.chevronOpen : undefined}>
                    <AppIcon name="chevronDown" size={16} color={colors.muted} weight="bold" />
                  </View>
                </View>
                {open && entry.answer ? <Text style={styles.answer}>{entry.answer}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      )}

      <SettingsGroup title="Still need help?">
        <SettingsRow
          icon="chat"
          title="Message our team"
          subtitle="We usually reply within a few hours"
          onPress={() => navigation.navigate('NewTicketScreen')}
        />
        <SettingsRow
          icon="support"
          title="My tickets"
          subtitle="Follow up on a question you've asked"
          onPress={() => navigation.navigate('SupportTicketListScreen')}
        />
      </SettingsGroup>
    </ServicePage>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    search: {
      marginTop: spacing.s,
      height: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    searchInput: {
      flex: 1,
      paddingVertical: 0,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    loader: {
      marginTop: spacing.xl,
    },
    list: {
      marginTop: spacing.l,
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    item: {
      paddingVertical: spacing.m,
    },
    itemBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    questionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    question: {
      flex: 1,
      fontSize: 15,
      lineHeight: 21,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    chevronOpen: {
      transform: [{ rotate: '180deg' }],
    },
    answer: {
      marginTop: spacing.s,
      fontSize: 14,
      lineHeight: 21,
      fontFamily: fonts.regular,
      color: colors.body,
    },
  });
