import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  HeaderIconButton,
  ProviderMark,
  SectionLabel,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import {
  type AirtimeCountry,
  type AirtimeOperator,
  flagEmoji,
  formatPhone,
  normalizePhone,
  operatorFamily,
  useAirtimeCountries,
  useAirtimeOperators,
  useOperatorMatch,
  useRecentRecharges,
} from './airtimeCatalog';

type Preset = {
  countryCode?: string;
  phoneNumber?: string;
  amount?: number;
  operatorId?: number;
  operatorName?: string;
};

/** Recharge, step 1: whose number, in which country, and on which operator. */
export function AirtimeRechargeScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const preset = (route.params?.preset ?? null) as Preset | null;

  const { countries, isLoading: loadingCountries, error: countriesError } = useAirtimeCountries();
  const [countryCode, setCountryCode] = useState(() =>
    String(preset?.countryCode ?? session?.user?.country_code ?? 'BD')
      .trim()
      .toUpperCase(),
  );
  const [phone, setPhone] = useState(() => String(preset?.phoneNumber ?? '').replace(/\D/g, ''));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [operatorSearch, setOperatorSearch] = useState('');
  const [chosenId, setChosenId] = useState<number | null>(preset?.operatorId ?? null);
  const [picking, setPicking] = useState(false);

  const country = useMemo<AirtimeCountry | null>(
    () => countries.find((item) => item.code === countryCode) ?? null,
    [countries, countryCode],
  );
  // Until the list arrives, keep whatever was already chosen.
  useEffect(() => {
    if (!countries.length || country) return;
    setCountryCode(countries.find((item) => item.code === 'BD')?.code ?? countries[0].code);
  }, [countries, country]);

  const { operators, isLoading: loadingOperators, error: operatorsError } = useAirtimeOperators(countryCode);
  const normalized = useMemo(() => normalizePhone(phone, country?.callingCode), [country?.callingCode, phone]);
  const match = useOperatorMatch({
    countryCode,
    phone: normalized,
    callingCode: country?.callingCode ?? '',
    operators,
  });
  const { recents } = useRecentRecharges();

  const operator = useMemo<AirtimeOperator | null>(() => {
    if (chosenId) return operators.find((item) => item.id === chosenId) ?? match.operator ?? null;
    return match.operator;
  }, [chosenId, match.operator, operators]);

  // A new number starts a new search for its operator.
  useEffect(() => {
    setChosenId(null);
    setPicking(false);
  }, [normalized, countryCode]);

  /** With a detected operator, its own plans come first; otherwise every operator. */
  const options = useMemo(() => {
    const query = operatorSearch.trim().toLowerCase();
    const searched = query ? operators.filter((item) => item.name.toLowerCase().includes(query)) : operators;
    if (!match.operator || query) return searched;
    const family = operatorFamily(match.operator.name);
    const own = searched.filter((item) => operatorFamily(item.name) === family);
    return own.length ? own : searched;
  }, [match.operator, operatorSearch, operators]);

  const myNumber = String(session?.user?.mobile ?? session?.user?.phone ?? '').replace(/\D/g, '');
  const ready = Boolean(country && normalized.length >= 6 && operator);

  const applyRecent = (item: { phone: string; countryCode: string; operatorId: number | null }) => {
    if (item.countryCode && item.countryCode !== countryCode) setCountryCode(item.countryCode);
    setPhone(item.phone);
    if (item.operatorId) setChosenId(item.operatorId);
  };

  const handleContinue = () => {
    if (!ready || !operator || !country) return;
    navigation.navigate('AirtimeAmountScreen', {
      countryCode: country.code,
      countryName: country.name,
      callingCode: country.callingCode,
      phone: normalized,
      operatorId: operator.id,
      operatorName: operator.name,
      operatorLogo: operator.logoUrl,
      operator,
      amount: preset?.amount,
    });
  };

  return (
    <ServicePage
      title="Recharge"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      right={
        <HeaderIconButton
          icon="history"
          label="Recharge history"
          onPress={() => navigation.navigate('AirtimeRechargeHistoryScreen')}
        />
      }
      footer={<ActionButton label="Continue" onPress={handleContinue} disabled={!ready} />}
    >
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Mobile number</Text>
        <View style={styles.phoneBox}>
          <Pressable
            style={({ pressed }) => [styles.country, pressed && styles.pressed]}
            onPress={() => setPickerOpen(true)}
            disabled={loadingCountries && !countries.length}
            accessibilityRole="button"
            accessibilityLabel={`Country: ${country?.name ?? 'choose a country'}`}
          >
            <Text style={styles.flag}>{flagEmoji(countryCode)}</Text>
            <Text style={styles.dial}>{country?.callingCode ? `+${country.callingCode}` : '—'}</Text>
            <AppIcon name="chevronDown" size={14} color={colors.body} />
          </Pressable>
          <TextInput
            style={styles.phoneInput}
            value={phone}
            onChangeText={(value) => setPhone(value.replace(/\D/g, ''))}
            placeholder="Enter the number"
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            inputMode="tel"
            maxLength={18}
            accessibilityLabel="Mobile number"
          />
          {phone ? (
            <Pressable onPress={() => setPhone('')} accessibilityRole="button" accessibilityLabel="Clear the number">
              <AppIcon name="close" size={16} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.fieldHint}>
          {country
            ? `Topping up in ${country.name}${country.currency ? ` · delivered in ${country.currency}` : ''}`
            : ' '}
        </Text>
      </View>

      {myNumber && myNumber !== normalized ? (
        <Pressable
          style={({ pressed }) => [styles.mine, pressed && styles.pressed]}
          onPress={() => setPhone(myNumber)}
          accessibilityRole="button"
        >
          <AppIcon name="profile" size={16} color={colors.primary} />
          <Text style={styles.mineText}>Top up my own number</Text>
        </Pressable>
      ) : null}

      {countriesError ? <ServiceNote tone="danger">{countriesError}</ServiceNote> : null}

      {/* Which operator the number belongs to. */}
      {normalized.length >= 3 ? (
        <>
          <SectionLabel>Operator</SectionLabel>
          {operator && !picking ? (
            <View style={styles.chosen}>
              <ProviderMark name={operator.name} imageUrl={operator.logoUrl} size={46} />
              <View style={styles.chosenText}>
                <Text style={styles.chosenName} numberOfLines={1}>
                  {operator.name}
                </Text>
                <Text style={styles.chosenMeta} numberOfLines={1}>
                  {match.isDetecting && match.provisional
                    ? 'Checking with the operator…'
                    : chosenId
                      ? 'Chosen by you'
                      : 'Matched from the number'}
                  {operator.isData ? ' · Data plan' : operator.isBundle ? ' · Bundle' : ''}
                </Text>
              </View>
              <Pressable
                onPress={() => setPicking(true)}
                accessibilityRole="button"
                hitSlop={8}
                style={({ pressed }) => [pressed && styles.pressed]}
              >
                <Text style={styles.change}>Change</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {match.isDetecting && !operators.length ? null : (
                <View style={styles.search}>
                  <AppIcon name="search" size={16} color={colors.muted} />
                  <TextInput
                    style={styles.searchInput}
                    value={operatorSearch}
                    onChangeText={setOperatorSearch}
                    placeholder="Search operators"
                    placeholderTextColor={colors.muted}
                    accessibilityLabel="Search operators"
                  />
                </View>
              )}
              {loadingOperators ? (
                <View style={styles.loading}>
                  <ActivityIndicator color={colors.primary} />
                  <Text style={styles.loadingText}>Loading operators…</Text>
                </View>
              ) : operatorsError ? (
                <ServiceNote tone="danger">{operatorsError}</ServiceNote>
              ) : (
                <View style={styles.list}>
                  {options.slice(0, 40).map((item) => (
                    <Pressable
                      key={item.id}
                      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                      onPress={() => {
                        setChosenId(item.id);
                        setPicking(false);
                        setOperatorSearch('');
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: item.id === operator?.id }}
                    >
                      <ProviderMark name={item.name} imageUrl={item.logoUrl} size={40} />
                      <View style={styles.rowText}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        {item.isData || item.isBundle ? (
                          <Text style={styles.rowMeta} numberOfLines={1}>
                            {item.isData ? 'Data plans' : 'Bundles'}
                          </Text>
                        ) : null}
                      </View>
                      <AppIcon name="chevronRight" size={16} color={colors.muted} />
                    </Pressable>
                  ))}
                  {!options.length ? <ServiceNote>No operators match that search.</ServiceNote> : null}
                </View>
              )}
            </>
          )}
          {!operator && match.message ? <ServiceNote>{match.message}</ServiceNote> : null}
        </>
      ) : null}

      {/* Numbers topped up before. */}
      {recents.length > 0 && normalized.length < 3 ? (
        <>
          <SectionLabel>Recent</SectionLabel>
          <View style={styles.list}>
            {recents.slice(0, 5).map((item) => (
              <Pressable
                key={`${item.phone}-${item.reference}`}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                onPress={() => applyRecent(item)}
                accessibilityRole="button"
                accessibilityLabel={`Top up ${item.phone} again`}
              >
                <ProviderMark name={item.operatorName || 'Airtime'} size={40} />
                <View style={styles.rowText}>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {formatPhone(item.phone, countries.find((row) => row.code === item.countryCode)?.callingCode)}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[item.operatorName, item.when].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                {item.amount > 0 ? (
                  <Text style={styles.rowAmount}>
                    {formatCurrencyAmount(item.amount, (item.currency || 'USD') as any)}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <CountrySheet
        visible={pickerOpen}
        countries={countries}
        selected={countryCode}
        loading={loadingCountries}
        onClose={() => setPickerOpen(false)}
        onPick={(code) => {
          setCountryCode(code);
          setPickerOpen(false);
        }}
      />
    </ServicePage>
  );
}

/** Every country the provider reaches, searchable by name or dial code. */
function CountrySheet({
  visible,
  countries,
  selected,
  loading,
  onClose,
  onPick,
}: {
  visible: boolean;
  countries: AirtimeCountry[];
  selected: string;
  loading: boolean;
  onClose: () => void;
  onPick: (code: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return countries;
    const digits = term.replace(/\D/g, '');
    return countries.filter(
      (item) =>
        item.name.toLowerCase().includes(term) ||
        item.code.toLowerCase().includes(term) ||
        (digits && item.callingCode.startsWith(digits)),
    );
  }, [countries, query]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.sheetGrip} />
        <Text style={styles.sheetTitle}>Recharge in</Text>
        <View style={styles.search}>
          <AppIcon name="search" size={16} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Country or code"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Search countries"
          />
        </View>
        {loading && !countries.length ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>Loading countries…</Text>
          </View>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {shown.map((item) => {
              const on = item.code === selected;
              return (
                <Pressable
                  key={item.code}
                  style={({ pressed }) => [styles.countryRow, pressed && styles.pressed]}
                  onPress={() => onPick(item.code)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={styles.flag}>{flagEmoji(item.code)}</Text>
                  <View style={styles.rowText}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {[item.callingCode ? `+${item.callingCode}` : null, item.currency].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  {on ? <AppIcon name="check" size={16} color={colors.primary} weight="bold" /> : null}
                </Pressable>
              );
            })}
            {!shown.length ? <Text style={styles.empty}>No country matches that.</Text> : null}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.85,
    },
    field: {
      marginTop: -spacing.xs,
    },
    fieldLabel: {
      marginBottom: 6,
      marginLeft: 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    phoneBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingLeft: 6,
      paddingRight: spacing.m - 2,
      height: 56,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    country: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      height: 44,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    flag: {
      fontSize: 20,
    },
    dial: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    phoneInput: {
      flex: 1,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: 0.4,
      padding: 0,
    },
    fieldHint: {
      marginTop: 6,
      marginLeft: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    mine: {
      alignSelf: 'flex-start',
      marginTop: spacing.xs,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 6,
    },
    mineText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    chosen: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chosenText: {
      flex: 1,
    },
    chosenName: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    chosenMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    change: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    search: {
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      height: 46,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    searchInput: {
      flex: 1,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
      padding: 0,
    },
    list: {
      gap: spacing.s,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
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
    rowAmount: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    loading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      paddingVertical: spacing.l,
    },
    loadingText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(8, 20, 18, 0.45)',
    },
    sheet: {
      height: '76%',
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.m,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      backgroundColor: colors.background,
    },
    sheetGrip: {
      alignSelf: 'center',
      marginTop: spacing.s,
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    sheetTitle: {
      marginTop: spacing.m,
      marginBottom: spacing.s + 4,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    countryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
      paddingHorizontal: spacing.xs,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    empty: {
      paddingVertical: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
