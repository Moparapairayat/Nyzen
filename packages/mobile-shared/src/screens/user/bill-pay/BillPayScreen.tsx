import React, { useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { useTheme } from '../../../hooks/useTheme';
import { BillCategoryGlyph, hasBillCategoryGlyph } from './BillCategoryGlyph';
import { type BillerEntry, type SavedBiller, maskAccount, useBillPayCatalog } from './billPayCatalog';

type MenuSpot = { top: number; right: number };

// Education fees are a bill like any other, paid through their own flow (institution, student ID).
const EDUCATION = '__education';
const EDUCATION_WORDS = 'education school tuition university college fees exam admission';

/** Pay bills: saved billers up top, then every biller (and education fees) to search and filter. */
export function BillPayScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useBillPayCatalog();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [menu, setMenu] = useState<MenuSpot | null>(null);
  const filterRef = useRef<View>(null);

  const selectedCategory =
    categoryId === EDUCATION
      ? { id: EDUCATION, name: 'Education' }
      : (catalog.categories.find((item) => item.id === categoryId) ?? null);
  const needle = query.trim().toLowerCase();
  const showEducation =
    (categoryId === 'all' || categoryId === EDUCATION) && (!needle || EDUCATION_WORDS.includes(needle));
  const billers = catalog.allBillers.filter(
    (biller) =>
      categoryId !== EDUCATION &&
      (categoryId === 'all' || biller.categoryId === categoryId) &&
      (!needle ||
        biller.name.toLowerCase().includes(needle) ||
        biller.code.toLowerCase().includes(needle) ||
        biller.categoryName.toLowerCase().includes(needle)),
  );
  const logoOf = (saved: SavedBiller) => catalog.allBillers.find((item) => item.id === saved.billerId)?.logoUrl ?? null;

  const payBiller = (biller: BillerEntry) =>
    navigation.navigate('BillPayDetailsScreen', { draft: { categoryId: biller.categoryId, billerId: biller.id } });
  const paySaved = (saved: SavedBiller) =>
    navigation.navigate('BillPayDetailsScreen', {
      draft: {
        categoryId: saved.categoryId,
        billerId: saved.billerId,
        accountNumber: saved.accountNumber,
        customerName: saved.customerName || undefined,
        amount: saved.lastAmount || undefined,
      },
    });

  const openMenu = () =>
    filterRef.current?.measureInWindow((x, y, width, height) =>
      setMenu({ top: y + height + 6, right: Math.max(spacing.m, spacing.m) }),
    );
  const choose = (id: string) => {
    setCategoryId(id);
    setMenu(null);
  };

  return (
    <ServicePage
      title="Pay bills"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      right={
        <HeaderIconButton
          icon="history"
          label="Bill history"
          onPress={() => navigation.navigate('BillPayHistoryScreen')}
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

      {/* Scanning opens the app's QR scanner; it doesn't read a bill's own QR yet. */}
      <Pressable
        style={({ pressed }) => [styles.scan, pressed && styles.rowPressed]}
        onPress={() => navigation.navigate('ScanQrCodeScreen')}
        accessibilityRole="button"
        accessibilityLabel="Scan a QR code"
      >
        <AppIcon name="qr" size={20} color={colors.primary} />
        <Text style={styles.scanText}>Tap to scan QR code</Text>
      </Pressable>

      <View style={styles.savedCard}>
        <View style={styles.savedHead}>
          <Text style={styles.savedTitle}>Saved billers</Text>
          {catalog.savedBillers.length ? (
            <Pressable
              onPress={() => navigation.navigate('BillPayManageScreen')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Manage ${catalog.savedBillers.length} saved billers`}
            >
              <Text style={styles.manage}>Manage ({catalog.savedBillers.length})</Text>
            </Pressable>
          ) : null}
        </View>
        {catalog.savedBillers.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.savedRow}>
            {catalog.savedBillers.map((saved) => (
              <Pressable
                key={saved.id}
                style={({ pressed }) => [styles.savedTile, pressed && styles.pressed]}
                onPress={() => paySaved(saved)}
                accessibilityRole="button"
                accessibilityLabel={`Pay ${saved.nickname || saved.billerName}, account ending ${saved.accountLast4}`}
              >
                <ProviderMark name={saved.billerName} imageUrl={logoOf(saved)} size={48} />
                <Text style={styles.savedName} numberOfLines={1}>
                  {saved.nickname || saved.billerName}
                </Text>
                <Text style={styles.savedMeta} numberOfLines={1}>
                  {maskAccount(saved.accountNumber)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <Text style={styles.savedEmpty}>
            {catalog.isLoading ? 'Loading…' : 'Bills you pay are saved here, so paying again takes one tap.'}
          </Text>
        )}
      </View>

      <Text style={styles.label}>Search for a biller</Text>
      <View style={styles.search}>
        <AppIcon name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name or type"
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search billers"
        />
        {query ? (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <AppIcon name="closeCircle" size={18} color={colors.muted} weight="fill" />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.listHead}>
        <Text style={styles.listTitle}>{selectedCategory ? `${selectedCategory.name} billers` : 'All billers'}</Text>
        <Pressable
          ref={filterRef}
          style={({ pressed }) => [styles.filter, categoryId !== 'all' && styles.filterOn, pressed && styles.pressed]}
          onPress={openMenu}
          accessibilityRole="button"
          accessibilityLabel="Filter billers"
          hitSlop={6}
        >
          <AppIcon name="options" size={18} color={categoryId !== 'all' ? colors.primary : colors.text} />
        </Pressable>
      </View>

      <View style={styles.list}>
        {showEducation ? (
          <Pressable
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => navigation.navigate('EducationFeeScreen')}
            accessibilityRole="button"
            accessibilityLabel="Education fees, school, college and university"
          >
            <View style={styles.eduMark}>
              <AppIcon name="education" size={20} color={colors.primary} weight="fill" />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowName} numberOfLines={1}>
                Education fees
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                School, college & university
              </Text>
            </View>
            <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
          </Pressable>
        ) : null}
        {catalog.isLoading && categoryId !== EDUCATION ? (
          Array.from({ length: 4 }, (_, index) => <View key={index} style={styles.skeleton} />)
        ) : billers.length ? (
          billers.map((biller, index) => (
            <Pressable
              key={`${biller.categoryId}-${biller.id}`}
              style={({ pressed }) => [
                styles.row,
                (index > 0 || showEducation) && styles.rowBorder,
                pressed && styles.rowPressed,
              ]}
              onPress={() => payBiller(biller)}
              accessibilityRole="button"
              accessibilityLabel={`${biller.name}, ${biller.categoryName}`}
            >
              <ProviderMark name={biller.name} imageUrl={biller.logoUrl} size={42} />
              <View style={styles.rowText}>
                <Text style={styles.rowName} numberOfLines={1}>
                  {biller.name}
                </Text>
                <View style={styles.rowType}>
                  {hasBillCategoryGlyph(biller.categoryId) ? (
                    <BillCategoryGlyph id={biller.categoryId} color={colors.muted} size={13} />
                  ) : null}
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {biller.categoryName}
                  </Text>
                </View>
              </View>
              <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
            </Pressable>
          ))
        ) : showEducation ? null : (
          <Text style={styles.noMatch}>
            {needle ? `No billers match “${query.trim()}”.` : 'No billers in this category yet.'}
          </Text>
        )}
      </View>

      <ServiceNote icon="info">Bangladesh billers only. Most bills are paid within 30 minutes.</ServiceNote>

      <Modal visible={Boolean(menu)} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(null)} accessibilityLabel="Close filter" />
        {menu ? (
          <View style={[styles.menu, { top: menu.top, right: menu.right }]}>
            <Text style={styles.menuTitle}>Filter billers</Text>
            {[
              { id: 'all', name: 'All billers' },
              ...catalog.categories,
              { id: EDUCATION, name: 'Education' },
            ].map((option) => {
              const on = option.id === categoryId;
              return (
                <Pressable
                  key={option.id}
                  style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
                  onPress={() => choose(option.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  {option.id === EDUCATION ? (
                    <AppIcon name="education" size={16} color={on ? colors.primary : colors.body} />
                  ) : option.id !== 'all' && hasBillCategoryGlyph(option.id) ? (
                    <BillCategoryGlyph id={option.id} color={on ? colors.primary : colors.body} size={16} />
                  ) : (
                    <AppIcon name="apps" size={16} color={on ? colors.primary : colors.body} />
                  )}
                  <Text style={[styles.menuText, on && styles.menuTextOn]}>{option.name}</Text>
                  {on ? <AppIcon name="check" size={15} color={colors.primary} weight="bold" /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </Modal>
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
    scan: {
      marginTop: spacing.xs,
      height: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    scanText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    eduMark: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    savedCard: {
      marginTop: spacing.m,
      paddingTop: spacing.m - 2,
      paddingBottom: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    savedHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
    },
    savedTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    manage: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    savedRow: {
      paddingTop: spacing.s + 4,
      paddingHorizontal: spacing.m - 4,
      gap: spacing.s,
    },
    savedTile: {
      width: 80,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    savedName: {
      marginTop: spacing.s,
      maxWidth: 72,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    savedMeta: {
      marginTop: 1,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    savedEmpty: {
      marginTop: spacing.s,
      paddingHorizontal: spacing.m,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    label: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    search: {
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: 25,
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
    listHead: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    listTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    filter: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    filterOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    list: {
      paddingHorizontal: spacing.m - 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 4,
      paddingHorizontal: 4,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowPressed: {
      opacity: 0.7,
    },
    rowText: {
      flex: 1,
    },
    rowName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowType: {
      marginTop: 3,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    rowMeta: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    skeleton: {
      height: 52,
      marginVertical: spacing.s,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    noMatch: {
      paddingVertical: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    menu: {
      position: 'absolute',
      width: 214,
      paddingVertical: spacing.s,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: '#000',
      shadowOpacity: 0.18,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 10,
    },
    menuTitle: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 3,
    },
    menuText: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    menuTextOn: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
