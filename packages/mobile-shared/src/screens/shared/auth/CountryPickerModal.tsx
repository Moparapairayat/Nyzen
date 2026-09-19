import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing, type ThemeColors } from '../../../components/ui';
import type { Country } from '../../../services/ui/types';
import { getCountryFlag } from '../../../data/countryDirectory';

type Props = {
  visible: boolean;
  countries: Country[];
  selectedCountryId?: number | null;
  colors: ThemeColors;
  onClose: () => void;
  onSelect: (country: Country) => void;
  isLoading?: boolean;
  title?: string;
};

const ROW_HEIGHT = 62;

type CountryRowProps = {
  item: Country;
  isActive: boolean;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
  onSelect: (country: Country) => void;
};

const CountryRow = memo(function CountryRow({
  item,
  isActive,
  colors,
  styles,
  onSelect,
}: CountryRowProps) {
  return (
    <Pressable
      style={[styles.countryRow, isActive && styles.countryRowActive]}
      onPress={() => onSelect(item)}
    >
      <View style={styles.countryFlag}>
        <Text style={styles.countryFlagText}>{getCountryFlag(item.code)}</Text>
      </View>
      <View style={styles.countryMeta}>
        <Text numberOfLines={1} style={styles.countryName}>
          {item.name}
        </Text>
        <Text style={styles.countryDial}>{item.dial_code}</Text>
      </View>
      {isActive ? <AppIcon ionicon="checkmark-circle" size={18} color={colors.primary} /> : null}
    </Pressable>
  );
});

export function CountryPickerModal({
  visible,
  countries,
  selectedCountryId,
  colors,
  onClose,
  onSelect,
  isLoading = false,
  title = 'Select country',
}: Props) {
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    if (!visible) setSearch('');
  }, [visible]);

  const indexedCountries = useMemo(
    () =>
      countries.map((item) => ({
        item,
        searchKey:
          `${String(item.name ?? '').toLowerCase()}|${String(item.code ?? '').toLowerCase()}|${String(item.dial_code ?? '').toLowerCase()}`,
      })),
    [countries],
  );

  const filteredCountries = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    if (!query) return countries;
    return indexedCountries
      .filter((entry) => entry.searchKey.includes(query))
      .map((entry) => entry.item);
  }, [countries, deferredSearch, indexedCountries]);

  const keyExtractor = useCallback((item: Country) => {
    const code = String(item.code ?? '').trim().toUpperCase();
    if (code) return `code:${code}`;

    const dial = String(item.dial_code ?? '').trim();
    const id = String(item.id ?? 'na').trim();
    return `dial:${dial}:id:${id}`;
  }, []);

  const getItemLayout = useCallback(
    (_: ArrayLike<Country> | null | undefined, index: number) => ({
      length: ROW_HEIGHT,
      offset: ROW_HEIGHT * index,
      index,
    }),
    [],
  );

  const handleSelect = useCallback(
    (country: Country) => {
      onSelect(country);
      onClose();
    },
    [onClose, onSelect],
  );

  const renderItem = useCallback(
    ({ item }: { item: Country }) => (
      <CountryRow
        item={item}
        isActive={item.id === selectedCountryId}
        colors={colors}
        styles={styles}
        onSelect={handleSelect}
      />
    ),
    [colors, handleSelect, selectedCountryId, styles],
  );

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={styles.modalSheet}>
          <Text style={styles.modalTitle}>{title}</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search country, code, or dial code"
            placeholderTextColor={colors.muted}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          <FlatList
            data={filteredCountries}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            style={styles.modalList}
            contentContainerStyle={styles.modalListContent}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={16}
            maxToRenderPerBatch={20}
            windowSize={8}
            removeClippedSubviews
            updateCellsBatchingPeriod={16}
            getItemLayout={getItemLayout}
            ListEmptyComponent={
              isLoading ? (
                <View style={styles.emptyWrap}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.emptyText}>Loading countries...</Text>
                </View>
              ) : (
                <Text style={styles.emptyText}>No country found.</Text>
              )
            }
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.l,
      paddingBottom: spacing.s,
      maxHeight: '70%',
    },
    modalTitle: {
      fontSize: 16,
      lineHeight: 22,
      fontFamily: fonts.bold,
      color: colors.text,
      marginBottom: spacing.s,
    },
    searchInput: {
      marginBottom: spacing.s,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 12,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
      backgroundColor: colors.surfaceAlt,
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 19,
    },
    modalList: {
      flexGrow: 0,
    },
    modalListContent: {
      paddingBottom: spacing.s,
    },
    countryRow: {
      height: ROW_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
      borderRadius: radius.m,
    },
    countryRowActive: {
      backgroundColor: colors.primarySoft,
      borderBottomColor: 'transparent',
    },
    countryFlag: {
      width: 34,
      height: 34,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.s,
    },
    countryFlagText: {
      fontSize: 19,
      lineHeight: 24,
      color: colors.text,
    },
    countryMeta: {
      flex: 1,
      minWidth: 0,
    },
    countryName: {
      fontSize: 14,
      lineHeight: 19,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    countryDial: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    emptyWrap: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.l,
      gap: spacing.s,
    },
    emptyText: {
      paddingVertical: spacing.m,
      textAlign: 'center',
      color: colors.muted,
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
    },
  });
