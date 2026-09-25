import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  HeaderIconButton,
  ProviderMark,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { type EducationDraft, type SavedStudent, maskStudentId, useEducationCatalog } from './educationCatalog';

/** Education fees, step 1: pay a student again in one tap, or pick the institution. */
export function EducationFeeScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useEducationCatalog();
  const [query, setQuery] = useState('');

  const needle = query.trim().toLowerCase();
  const institutions = catalog.institutions.filter(
    (item) => !needle || item.name.toLowerCase().includes(needle) || item.location.toLowerCase().includes(needle),
  );

  const open = (draft: EducationDraft) => navigation.navigate('EducationFeeDetailsScreen', { draft });
  const payAgain = (saved: SavedStudent) =>
    open({
      institutionId: saved.institutionId,
      studentId: saved.studentId,
      studentName: saved.studentName || undefined,
      program: saved.program || undefined,
      academicSession: saved.academicSession || undefined,
      feeType: saved.feeType || undefined,
      amount: saved.lastAmount || undefined,
    });

  return (
    <ServicePage
      title="Education fees"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      right={
        <HeaderIconButton
          icon="history"
          label="Education fee history"
          onPress={() => navigation.navigate('EducationFeeHistoryScreen')}
        />
      }
    >
      {catalog.error ? (
        <>
          <ServiceNote tone="danger">{catalog.error}</ServiceNote>
          <View style={styles.retry}>
            <ActionButton label="Try again" onPress={() => void catalog.refetch()} />
          </View>
        </>
      ) : null}

      {catalog.savedStudents.length ? (
        <View style={styles.againCard}>
          <Text style={styles.againTitle}>Pay again</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.againRow}>
            {catalog.savedStudents.map((saved) => (
              <Pressable
                key={saved.key}
                style={({ pressed }) => [styles.againTile, pressed && styles.pressed]}
                onPress={() => payAgain(saved)}
                accessibilityRole="button"
                accessibilityLabel={`Pay ${saved.studentName || saved.studentId} at ${saved.institutionName} again`}
              >
                <ProviderMark
                  name={saved.institutionName}
                  color={catalog.byId(saved.institutionId)?.color || undefined}
                  size={44}
                />
                <Text style={styles.againName} numberOfLines={1}>
                  {saved.studentName || maskStudentId(saved.studentId)}
                </Text>
                <Text style={styles.againMeta} numberOfLines={1}>
                  {saved.lastAmount ? formatCurrencyAmount(saved.lastAmount, 'BDT') : saved.institutionName}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <Text style={styles.label}>Where are you paying?</Text>
      <View style={styles.search}>
        <AppIcon name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="School, college or university"
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search institutions"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear">
            <AppIcon name="closeCircle" size={18} color={colors.muted} weight="fill" />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.list}>
        {catalog.isLoading ? (
          Array.from({ length: 4 }, (_, index) => <View key={index} style={styles.skeleton} />)
        ) : institutions.length ? (
          institutions.map((item, index) => (
            <Pressable
              key={item.id}
              style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.rowPressed]}
              onPress={() => open({ institutionId: item.id })}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.location}`}
            >
              <ProviderMark name={item.name} color={item.color || undefined} size={42} />
              <View style={styles.rowText}>
                <Text style={styles.rowName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {[item.location, item.settlementEta].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
            </Pressable>
          ))
        ) : (
          <Text style={styles.noMatch}>
            {needle ? `No institutions match “${query.trim()}”.` : 'No institutions are available right now.'}
          </Text>
        )}
      </View>

      <ServiceNote icon="education">
        Bangladesh institutions only. Fees go to the institution’s finance office, usually within a few hours.
      </ServiceNote>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    retry: {
      marginTop: spacing.m,
    },
    againCard: {
      marginTop: spacing.xs,
      paddingTop: spacing.m - 2,
      paddingBottom: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    againTitle: {
      paddingHorizontal: spacing.m,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    againRow: {
      paddingTop: spacing.s + 4,
      paddingHorizontal: spacing.m - 4,
      gap: spacing.s,
    },
    againTile: {
      width: 92,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      paddingHorizontal: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    againName: {
      marginTop: spacing.s,
      maxWidth: 84,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    againMeta: {
      marginTop: 1,
      maxWidth: 84,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    label: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    search: {
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    searchInput: {
      flex: 1,
      height: '100%',
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    list: {
      marginTop: spacing.m,
      marginBottom: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      overflow: 'hidden',
    },
    skeleton: {
      height: 48,
      margin: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m - 2,
      paddingVertical: spacing.s + 4,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowPressed: {
      backgroundColor: colors.surfaceAlt,
    },
    rowText: {
      flex: 1,
    },
    rowName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    noMatch: {
      padding: spacing.l,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
