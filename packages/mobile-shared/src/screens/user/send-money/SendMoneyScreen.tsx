import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { CountryPickerModal } from '../../shared/auth/CountryPickerModal';
import { buildCountryList, getCountryFlag, getPreferredCountry } from '../../../data/countryDirectory';
import { authService } from '../../../services/ui/auth';
import { getLocalPhoneContacts, type LocalPhoneContact } from '../../../services/deviceContacts';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import type { Country } from '../../../services/ui/types';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type TabKey = 'recent' | 'favorites' | 'contacts' | 'new';
type InputMode = 'mobile' | 'username';

type Contact = {
  id: string;
  name: string;
  phone: string;
  username: string;
  usernameIdentifier: string | null;
  mobileIdentifier: string | null;
  countryCode: string | null;
  dialCode: string | null;
  isFavorite: boolean;
  isVerified: boolean;
  source: 'recent' | 'favorite' | 'contact' | 'manual';
};

const digitsOnly = (value: string) => String(value ?? '').replace(/[^\d]/g, '');

const sanitizePhone = (value: string): string => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '';
  const digits = digitsOnly(trimmed);
  if (!digits) return '';
  return trimmed.startsWith('+') ? `+${digits}` : digits;
};

const buildUsernameIdentifier = (value: string): string | null => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return null;
  const withoutAt = trimmed.replace(/^@+/, '').trim();
  return withoutAt ? `@${withoutAt}` : null;
};

const normalizeUsernameInput = (value: string): string => buildUsernameIdentifier(value) ?? '';

const normalizeMobileInput = (value: string, maxDigits = 0): string => {
  const digits = digitsOnly(value);
  if (!digits) return '';
  if (maxDigits > 0) return digits.slice(0, maxDigits);
  return digits;
};

const getExpectedDigitsForCountry = (country: Country | null): number => {
  const fallback = String(country?.code ?? '').trim().toUpperCase() === 'BD' ? 11 : 0;
  const raw = Number(country?.mobile_number_digit ?? fallback);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
};

const findCountryByCode = (countries: Country[], code?: string | null): Country | null => {
  const normalized = String(code ?? '').trim().toUpperCase();
  if (!normalized) return null;
  return countries.find((item) => String(item.code ?? '').trim().toUpperCase() === normalized) ?? null;
};

const findCountryByDialCode = (countries: Country[], dialCode?: string | null): Country | null => {
  const normalized = String(dialCode ?? '').trim();
  if (!normalized) return null;
  return countries.find((item) => String(item.dial_code ?? '').trim() === normalized) ?? null;
};

const findCountryForPhone = (
  countries: Country[],
  phone: string,
  countryCode?: string | null,
  dialCode?: string | null,
): Country | null => {
  const explicitCountry = findCountryByCode(countries, countryCode);
  if (explicitCountry) return explicitCountry;

  const explicitDial = findCountryByDialCode(countries, dialCode);
  if (explicitDial) return explicitDial;

  const normalizedPhone = sanitizePhone(phone);
  const phoneDigits = digitsOnly(normalizedPhone);
  if (!phoneDigits) return null;

  const sortedCountries = [...countries].sort(
    (left, right) => digitsOnly(String(right.dial_code ?? '')).length - digitsOnly(String(left.dial_code ?? '')).length,
  );

  for (const item of sortedCountries) {
    const dialDigits = digitsOnly(String(item.dial_code ?? ''));
    if (!dialDigits) continue;
    if (phoneDigits.startsWith(dialDigits) && normalizedPhone.startsWith('+')) return item;

    const expectedDigits = getExpectedDigitsForCountry(item);
    if (expectedDigits > 0 && phoneDigits.startsWith(dialDigits) && phoneDigits.length > expectedDigits) {
      return item;
    }
  }

  return null;
};

const buildMobileInputValue = (phone: string, country: Country | null): string => {
  const normalizedPhone = sanitizePhone(phone);
  const phoneDigits = digitsOnly(normalizedPhone);
  if (!phoneDigits) return '';

  const dialDigits = digitsOnly(String(country?.dial_code ?? ''));
  const expectedDigits = getExpectedDigitsForCountry(country);
  const canStripDialFromIntl = normalizedPhone.startsWith('+') && dialDigits && phoneDigits.startsWith(dialDigits);
  const canStripDialFromRaw =
    !normalizedPhone.startsWith('+') &&
    dialDigits &&
    expectedDigits > 0 &&
    phoneDigits.startsWith(dialDigits) &&
    phoneDigits.length > expectedDigits;

  let localDigits = phoneDigits;
  if (canStripDialFromIntl || canStripDialFromRaw) {
    localDigits = phoneDigits.slice(dialDigits.length);
  }

  if (String(country?.code ?? '').trim().toUpperCase() === 'BD' && localDigits && !localDigits.startsWith('0')) {
    localDigits = `0${localDigits}`;
  }

  if (!localDigits) return phoneDigits;
  if (expectedDigits > 0) return localDigits.slice(0, expectedDigits);
  return localDigits;
};

const recipientTabs: Array<{ key: TabKey; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { key: 'recent', label: 'Recent', icon: 'time-outline' },
  { key: 'favorites', label: 'Favorites', icon: 'star-outline' },
  { key: 'contacts', label: 'Contacts', icon: 'people-outline' },
  { key: 'new', label: 'New', icon: 'add-circle-outline' },
];

export function SendMoneyScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);

  const [activeTab, setActiveTab] = useState<TabKey>('recent');
  const [mode, setMode] = useState<InputMode>('mobile');
  const [query, setQuery] = useState('');
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);

  const [country, setCountry] = useState<Country | null>(null);
  const [countries, setCountries] = useState<Country[]>([]);
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const [isLoadingCountries, setIsLoadingCountries] = useState(false);
  const defaultCountries = useMemo(() => buildCountryList(), []);
  const availableCountries = countries.length ? countries : defaultCountries;

  const [localContacts, setLocalContacts] = useState<LocalPhoneContact[]>([]);
  const [isLoadingLocalContacts, setIsLoadingLocalContacts] = useState(false);
  const [contactsPermission, setContactsPermission] = useState<
    'unknown' | 'granted' | 'denied' | 'undetermined' | 'unavailable'
  >('unknown');

  const recentQuery = useQuery({
    queryKey: ['wallet-recipients', 'send-money-recent'],
    queryFn: () => userService.getWalletRecentRecipients({ limit: 60 }),
    staleTime: 30_000,
  });

  const favoritesQuery = useQuery({
    queryKey: ['wallet-recipients', 'send-money-favorites'],
    queryFn: () => userService.getWalletFavoriteRecipients({ limit: 120 }),
    staleTime: 30_000,
  });

  useEffect(() => {
    let active = true;

    const loadCountries = async () => {
      setIsLoadingCountries(true);
      try {
        const response = await authService.getCountries();
        const apiCountries = Array.isArray(response?.countries) ? response.countries : [];
        const loaded = buildCountryList(apiCountries, { includeSeed: false });
        const source = loaded.length ? loaded : defaultCountries;
        if (!active) return;
        setCountries(source);
        const preferredCountry = getPreferredCountry(source, {
          selectedCountryCode: response?.selected_country_code,
          fallbackCountryCode: 'BD',
          preferDeviceCountry: true,
        });
        setCountry((prev) => prev ?? preferredCountry ?? source[0] ?? null);
      } catch {
        if (!active) return;
        setCountries(defaultCountries);
        const preferredCountry = getPreferredCountry(defaultCountries, {
          fallbackCountryCode: 'BD',
          preferDeviceCountry: true,
        });
        setCountry((prev) => prev ?? preferredCountry ?? defaultCountries[0] ?? null);
      } finally {
        if (active) setIsLoadingCountries(false);
      }
    };

    loadCountries();
    return () => {
      active = false;
    };
  }, [defaultCountries]);

  const loadLocalContacts = async (forcePrompt = false) => {
    setIsLoadingLocalContacts(true);
    try {
      const response = await getLocalPhoneContacts({ forcePrompt, pageSize: 350 });
      setContactsPermission(response.permission);
      setLocalContacts(response.contacts);
    } finally {
      setIsLoadingLocalContacts(false);
    }
  };

  useEffect(() => {
    void loadLocalContacts(false);
  }, []);

  const mapApiRecipient = (row: any, source: Contact['source']): Contact | null => {
    const username = String(row?.username ?? '').trim().replace(/^@+/, '');
    const usernameIdentifier =
      buildUsernameIdentifier(String(row?.identifiers?.username ?? '').trim()) ??
      buildUsernameIdentifier(username);
    const phone = sanitizePhone(String(row?.identifiers?.mobile ?? row?.mobile ?? '').trim());
    const name =
      String(row?.favorite_alias ?? '').trim() ||
      String(row?.display_name ?? '').trim() ||
      usernameIdentifier ||
      phone;

    if (!usernameIdentifier && !phone) return null;

    const idFromApi = String(row?.id ?? '').trim();
    const fallbackId = usernameIdentifier ? `username:${usernameIdentifier.toLowerCase()}` : `mobile:${phone}`;

    return {
      id: idFromApi || fallbackId,
      name: name || 'Recipient',
      phone,
      username,
      usernameIdentifier,
      mobileIdentifier: phone || null,
      countryCode: String(row?.country_code ?? '').trim().toUpperCase() || null,
      dialCode: String(row?.dial_code ?? '').trim() || null,
      isFavorite: Boolean(row?.is_favorite) || source === 'favorite',
      isVerified: Boolean(row?.is_verified),
      source,
    };
  };

  const recentRecipients = useMemo(() => {
    const rows = Array.isArray(recentQuery.data?.recipients) ? recentQuery.data.recipients : [];
    return rows
      .map((row) => mapApiRecipient(row, 'recent'))
      .filter((row): row is Contact => Boolean(row));
  }, [recentQuery.data]);

  const favoriteRecipients = useMemo(() => {
    const rows = Array.isArray(favoritesQuery.data?.recipients) ? favoritesQuery.data.recipients : [];
    return rows
      .map((row) => mapApiRecipient(row, 'favorite'))
      .filter((row): row is Contact => Boolean(row));
  }, [favoritesQuery.data]);

  const contactRecipients = useMemo(() => {
    const merged: Contact[] = [];
    const seen = new Set<string>();

    for (const item of [...favoriteRecipients, ...recentRecipients]) {
      if (!item.mobileIdentifier) continue;
      const key = item.usernameIdentifier ? `u:${item.usernameIdentifier.toLowerCase()}` : `p:${digitsOnly(item.phone)}`;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }

    for (const local of localContacts) {
      const phone = sanitizePhone(local.phone);
      const key = `p:${digitsOnly(phone)}`;
      if (!phone || !key || seen.has(key)) continue;
      seen.add(key);
      const matchedCountry = findCountryForPhone(availableCountries, phone);
      merged.push({
        id: `local:${key}`,
        name: String(local.name ?? '').trim() || phone,
        phone,
        username: '',
        usernameIdentifier: null,
        mobileIdentifier: phone || null,
        countryCode: String(matchedCountry?.code ?? '').trim().toUpperCase() || null,
        dialCode: String(matchedCountry?.dial_code ?? '').trim() || null,
        isFavorite: false,
        isVerified: false,
        source: 'contact',
      });
    }

    return merged.slice(0, 300);
  }, [availableCountries, favoriteRecipients, recentRecipients, localContacts]);

  const applyCountryDialCode = (value: string): string => {
    const normalizedRaw = sanitizePhone(value);
    if (!normalizedRaw) return '';
    if (normalizedRaw.startsWith('+')) return normalizedRaw;

    const selectedDialCode = String(country?.dial_code ?? '').trim();
    if (!selectedDialCode) return normalizedRaw;

    const dialDigits = selectedDialCode.replace(/[^\d]/g, '');
    if (!dialDigits) return normalizedRaw;
    if (digitsOnly(normalizedRaw).startsWith(dialDigits)) return `+${digitsOnly(normalizedRaw)}`;

    return `${selectedDialCode}${digitsOnly(normalizedRaw)}`;
  };

  const applyCountryDialCodeWithoutTrunkZero = (value: string): string => {
    const normalizedRaw = sanitizePhone(value);
    if (!normalizedRaw || normalizedRaw.startsWith('+')) return '';

    const selectedDialCode = String(country?.dial_code ?? '').trim();
    if (!selectedDialCode) return '';

    const normalizedDigits = digitsOnly(normalizedRaw);
    const normalizedWithoutZero = normalizedDigits.replace(/^0+/, '');
    if (!normalizedWithoutZero || normalizedWithoutZero === normalizedDigits) return '';

    const dialDigits = selectedDialCode.replace(/[^\d]/g, '');
    if (!dialDigits) return '';
    if (normalizedWithoutZero.startsWith(dialDigits)) return `+${normalizedWithoutZero}`;

    return `${selectedDialCode}${normalizedWithoutZero}`;
  };

  const expectedMobileDigits = useMemo(() => getExpectedDigitsForCountry(country), [country]);

  const normalizedQuery = useMemo(
    () => (mode === 'username' ? normalizeUsernameInput(query) : normalizeMobileInput(query, expectedMobileDigits)),
    [expectedMobileDigits, mode, query],
  );

  const mobileDigitsCount = useMemo(() => digitsOnly(query).length, [query]);

  useEffect(() => {
    if (mode !== 'mobile') return;
    setQuery((previous) => normalizeMobileInput(previous, expectedMobileDigits));
  }, [expectedMobileDigits, mode]);

  const listForActiveTab = useMemo(() => {
    if (activeTab === 'recent') return recentRecipients;
    if (activeTab === 'favorites') return favoriteRecipients;
    if (activeTab === 'contacts') return contactRecipients;
    return [];
  }, [activeTab, recentRecipients, favoriteRecipients, contactRecipients]);

  const canContinue = useMemo(() => {
    if (selectedContact) return true;
    return activeTab === 'new' && Boolean(normalizedQuery);
  }, [activeTab, normalizedQuery, selectedContact]);

  const getUsernameIdentifier = (contact: Contact): string =>
    contact.usernameIdentifier ?? buildUsernameIdentifier(contact.username) ?? '';

  const getMobileIdentifier = (contact: Contact): string => contact.mobileIdentifier ?? sanitizePhone(contact.phone);

  const getPreferredModeForContact = (contact: Contact): InputMode =>
    getMobileIdentifier(contact) ? 'mobile' : 'username';

  const getModeDisplayIdentifier = (contact: Contact, inputMode: InputMode): string =>
    inputMode === 'username' ? getUsernameIdentifier(contact) : getMobileIdentifier(contact);

  const getModeInputValue = (
    contact: Contact,
    inputMode: InputMode,
    countriesList: Country[],
    fallbackCountry: Country | null,
  ): string => {
    if (inputMode === 'username') return getUsernameIdentifier(contact);

    const matchedCountry =
      findCountryForPhone(countriesList, getMobileIdentifier(contact), contact.countryCode, contact.dialCode) ??
      fallbackCountry ??
      null;

    return buildMobileInputValue(getMobileIdentifier(contact), matchedCountry);
  };

  const selectedInputValue = useMemo(() => {
    if (!selectedContact) return '';
    return getModeInputValue(selectedContact, mode, availableCountries, country);
  }, [availableCountries, country, mode, selectedContact]);

  const selectedIdentifier = useMemo(() => {
    if (!selectedContact) return '';
    return getModeDisplayIdentifier(selectedContact, mode);
  }, [mode, selectedContact]);

  const handleToggleFavorite = async (contact: Contact) => {
    const identifier = getUsernameIdentifier(contact) || getMobileIdentifier(contact);
    if (!identifier) return;
    try {
      setFavoriteBusyId(contact.id);
      await userService.setWalletRecipientFavorite({
        recipient: identifier,
        favorite: !contact.isFavorite,
      });
      await Promise.all([recentQuery.refetch(), favoritesQuery.refetch()]);
      setSelectedContact((prev) =>
        prev && prev.id === contact.id ? { ...prev, isFavorite: !contact.isFavorite } : prev,
      );
    } catch (error) {
      setLookupError(extractApiErrorMessage(error, 'Could not update favorite right now.'));
    } finally {
      setFavoriteBusyId(null);
    }
  };

  const renderRecipientRow = (contact: Contact) => {
    const selected = selectedContact?.id === contact.id;
    const displayMode = getPreferredModeForContact(contact);
    const identifier = getModeDisplayIdentifier(contact, displayMode);
    const isFavoriteBusy = favoriteBusyId === contact.id;

    return (
      <Pressable
        key={contact.id}
        style={({ pressed }) => [styles.contactRow, pressed && styles.contactRowPressed, selected && styles.contactRowSelected]}
        onPress={() => {
          setLookupError(null);
          setSelectedContact(contact);
          const nextMode = getPreferredModeForContact(contact);
          setMode(nextMode);
          if (nextMode === 'mobile') {
            const matchedCountry =
              findCountryForPhone(availableCountries, getMobileIdentifier(contact), contact.countryCode, contact.dialCode) ??
              country ??
              null;
            if (matchedCountry) setCountry(matchedCountry);
            setQuery(getModeInputValue(contact, 'mobile', availableCountries, matchedCountry));
            return;
          }

          setQuery(getUsernameIdentifier(contact));
        }}
      >
        <View style={styles.contactAvatar}>
          <Text style={styles.contactAvatarText}>{contact.name.split(' ').map((n) => n[0]).join('')}</Text>
        </View>
        <View style={styles.contactInfo}>
          <Text style={styles.contactName} numberOfLines={1}>{contact.name}</Text>
          <Text style={styles.contactMeta} numberOfLines={1}>{identifier}</Text>
          <View style={styles.contactBadges}>
            {contact.isVerified ? (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark-circle" size={12} color={colors.success} />
                <Text style={styles.verifiedBadgeText}>Verified</Text>
              </View>
            ) : (
              <View style={styles.basicBadge}>
                <Text style={styles.basicBadgeText}>Basic</Text>
              </View>
            )}
            <Text style={styles.sourceText}>
              {contact.source === 'favorite' ? 'Favorite' : contact.source === 'recent' ? 'Recent' : contact.source === 'contact' ? 'Contact' : 'Manual'}
            </Text>
          </View>
        </View>
        <View style={styles.contactActions}>
          <Pressable
            style={styles.favoriteButton}
            onPress={(event) => {
              event.stopPropagation?.();
              void handleToggleFavorite(contact);
            }}
          >
            {isFavoriteBusy ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name={contact.isFavorite ? 'star' : 'star-outline'} size={18} color={contact.isFavorite ? colors.warning : colors.muted} />
            )}
          </Pressable>
          <Ionicons
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={18}
            color={selected ? colors.primary : colors.border}
          />
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Send Money"
        subtitle="Step 1 of 3"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('SendMoneyHistoryScreen')}>
            <Ionicons name="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroTitle}>Choose recipient</Text>
          <Text style={styles.heroSubtitle}>Recent, favorites, contacts or add a new recipient.</Text>
        </LinearGradient>

        <Card>
          <View style={styles.tabRow}>
            {recipientTabs.map((tab) => (
              <Pressable
                key={tab.key}
                style={[styles.tabButton, activeTab === tab.key && styles.tabButtonActive]}
                onPress={() => {
                  setActiveTab(tab.key);
                  setLookupError(null);
                  if (tab.key === 'new') {
                    setSelectedContact(null);
                    setQuery('');
                    return;
                  }

                  if (selectedContact) {
                    setMode(getPreferredModeForContact(selectedContact));
                  }
                }}
              >
                <Ionicons name={tab.icon} size={14} color={activeTab === tab.key ? colors.primary : colors.muted} />
                <Text style={[styles.tabLabel, activeTab === tab.key && styles.tabLabelActive]}>{tab.label}</Text>
              </Pressable>
            ))}
          </View>

          {activeTab === 'new' ? (
            <>
              <View style={styles.modeSwitch}>
                <Pressable
                  onPress={() => {
                    setMode('mobile');
                    setSelectedContact(null);
                    setQuery('');
                  }}
                  style={[styles.modeItem, mode === 'mobile' && styles.modeItemActive]}
                >
                  <Ionicons name="call-outline" size={14} color={mode === 'mobile' ? colors.primary : colors.muted} />
                  <Text style={[styles.modeText, mode === 'mobile' && styles.modeTextActive]}>Mobile</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setMode('username');
                    setSelectedContact(null);
                    setQuery('');
                  }}
                  style={[styles.modeItem, mode === 'username' && styles.modeItemActive]}
                >
                  <Ionicons name="at-outline" size={14} color={mode === 'username' ? colors.primary : colors.muted} />
                  <Text style={[styles.modeText, mode === 'username' && styles.modeTextActive]}>Username</Text>
                </Pressable>
              </View>

              <Input
                label={mode === 'mobile' ? 'Mobile number' : 'Username'}
                placeholder={mode === 'mobile' ? 'Enter recipient mobile number' : 'Enter @username'}
                value={query}
                onChangeText={(value) => {
                  const nextValue = mode === 'mobile' ? normalizeMobileInput(value, expectedMobileDigits) : value;
                  setQuery(nextValue);
                  setLookupError(null);
                  if (!nextValue.trim()) {
                    setSelectedContact(null);
                    return;
                  }
                  if (selectedContact && nextValue.trim() !== selectedInputValue.trim()) {
                    setSelectedContact(null);
                  }
                }}
                keyboardType={mode === 'mobile' ? 'phone-pad' : 'default'}
                leftAdornment={
                  mode === 'mobile' ? (
                    <Pressable
                      style={styles.countryPill}
                      onPress={() => setCountryPickerVisible(true)}
                      disabled={isLoadingCountries}
                    >
                      <Text style={styles.countryEmoji}>{getCountryFlag(country?.code)}</Text>
                      <Text style={styles.countryText}>
                        {isLoadingCountries ? '...' : country?.dial_code ?? '--'}
                      </Text>
                      <Ionicons name="chevron-down" size={12} color={colors.muted} />
                    </Pressable>
                  ) : undefined
                }
              />
              {mode === 'mobile' ? (
                <Text style={styles.mobileHint}>
                  Country code will be applied automatically.
                  {expectedMobileDigits > 0 ? ` Digits ${mobileDigitsCount}/${expectedMobileDigits}.` : ''}
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={styles.listHint}>
              {activeTab === 'favorites'
                ? 'Quick pay your trusted recipients.'
                : activeTab === 'recent'
                  ? 'Your latest transfer recipients.'
                  : 'Phone contacts from your device and app history.'}
            </Text>
          )}

          {mode === 'mobile' && contactsPermission !== 'unavailable' ? (
            <Pressable
              style={styles.contactsAccessRow}
              onPress={() => void loadLocalContacts(true)}
              disabled={isLoadingLocalContacts || contactsPermission === 'granted'}
            >
              <Ionicons name="people-outline" size={14} color={colors.primary} />
              <Text style={styles.contactsAccessText}>
                {contactsPermission === 'granted'
                  ? `Local contacts synced (${localContacts.length})`
                  : isLoadingLocalContacts
                    ? 'Syncing local contacts...'
                    : 'Allow local contacts access'}
              </Text>
            </Pressable>
          ) : null}

          <Pressable style={styles.scanRow} onPress={() => navigation.navigate('ScanQrCodeScreen')}>
            <Ionicons name="qr-code-outline" size={18} color={colors.primary} />
            <Text style={styles.scanText}>Scan QR to pay</Text>
          </Pressable>
        </Card>

        {activeTab !== 'new' ? (
          <Card title={activeTab === 'favorites' ? 'Favorite Recipients' : activeTab === 'recent' ? 'Recent Recipients' : 'Contacts'}>
            {recentQuery.isLoading || favoritesQuery.isLoading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : listForActiveTab.length > 0 ? (
              listForActiveTab.map(renderRecipientRow)
            ) : (
              <Text style={styles.emptyText}>
                {activeTab === 'favorites'
                  ? 'No favorites yet. Mark a recipient with the star icon.'
                  : activeTab === 'recent'
                    ? 'No recent recipients yet.'
                    : 'No contacts available.'}
              </Text>
            )}
          </Card>
        ) : null}

        {selectedContact ? (
          <Card>
            <Text style={styles.sectionTitle}>Selected recipient</Text>
            {renderRecipientRow(selectedContact)}
          </Card>
        ) : null}

        {lookupError ? <Text style={styles.errorText}>{lookupError}</Text> : null}

        <Button
          label={isResolving ? 'Checking...' : 'Continue'}
          disabled={isResolving || !canContinue}
          onPress={async () => {
            if (!canContinue) return;

            const enteredDigits = digitsOnly(query);
            const usingSelectedContact = Boolean(selectedContact && query.trim() === selectedInputValue.trim());
            if (activeTab === 'new' && mode === 'mobile' && expectedMobileDigits > 0 && !usingSelectedContact) {
              if (enteredDigits.length !== expectedMobileDigits) {
                setLookupError(`Use exactly ${expectedMobileDigits} digits for ${country?.name ?? 'this country'}.`);
                return;
              }
            }

            const manualIdentifier =
              activeTab === 'new'
                ? mode === 'username'
                  ? normalizeUsernameInput(query)
                  : applyCountryDialCode(query)
                : selectedIdentifier;
            const draftIdentifier = selectedIdentifier || manualIdentifier;

            if (!draftIdentifier) {
              setLookupError('Recipient is required.');
              return;
            }

            try {
              setLookupError(null);
              setIsResolving(true);
              const resolveCandidates = (() => {
                if (mode === 'username') {
                  const usernameCandidates = [
                    selectedContact ? getUsernameIdentifier(selectedContact) : '',
                    selectedContact ? String(selectedContact.username ?? '').trim() : '',
                    normalizeUsernameInput(query),
                    normalizeUsernameInput(query).replace(/^@/, ''),
                  ];
                  return [...new Set(usernameCandidates.map((item) => String(item ?? '').trim()).filter(Boolean))];
                }

                const mobileCandidates = [
                  selectedContact ? getMobileIdentifier(selectedContact) : '',
                  applyCountryDialCode(query),
                  applyCountryDialCodeWithoutTrunkZero(query),
                  sanitizePhone(query),
                ];
                return [...new Set(mobileCandidates.map((item) => String(item ?? '').trim()).filter(Boolean))];
              })();

              let resolved: Awaited<ReturnType<typeof userService.resolveWalletRecipient>> | null = null;
              let lastError: unknown = null;

              for (const candidate of resolveCandidates) {
                try {
                  resolved = await userService.resolveWalletRecipient(candidate);
                  break;
                } catch (error) {
                  lastError = error;
                }
              }

              if (!resolved) {
                throw lastError ?? new Error('Recipient not found.');
              }
              const recipient = resolved?.recipient ?? {};
              const recipientType = String(recipient?.type ?? '').trim().toUpperCase();
              if (recipientType && recipientType !== 'USER') {
                throw new Error('Recipient type is not supported for send money.');
              }

              const resolvedUsername = String(recipient?.username ?? '').trim().replace(/^@+/, '');
              const resolvedUsernameIdentifier = buildUsernameIdentifier(
                String(recipient?.identifiers?.username ?? '').trim() || resolvedUsername,
              );
              const resolvedMobile = sanitizePhone(String(recipient?.mobile ?? recipient?.identifiers?.mobile ?? '').trim());
              const resolvedName = String(recipient?.display_name ?? '').trim();
              const resolvedCountry =
                findCountryForPhone(
                  availableCountries,
                  resolvedMobile,
                  String(recipient?.country_code ?? '').trim().toUpperCase() || null,
                  String(recipient?.dial_code ?? '').trim() || null,
                ) ?? null;
              if (mode === 'mobile' && resolvedCountry) {
                setCountry(resolvedCountry);
              }
              const identifier =
                mode === 'username'
                  ? resolvedUsernameIdentifier || normalizeUsernameInput(query)
                  : resolvedMobile || (selectedContact ? getMobileIdentifier(selectedContact) : applyCountryDialCode(query));

              navigation.navigate('SendMoneyAmountScreen', {
                recipient: {
                  name: resolvedName || selectedContact?.name || 'Recipient',
                  phone: resolvedMobile || identifier,
                  identifier,
                  username: resolvedUsername || undefined,
                  is_favorite: Boolean(recipient?.is_favorite),
                  is_verified: Boolean(recipient?.is_verified),
                },
                recipientIdentifier: identifier,
              });
            } catch (error: any) {
              setLookupError(extractApiErrorMessage(error, 'Recipient not found. Check username/mobile.'));
            } finally {
              setIsResolving(false);
            }
          }}
        />
      </ScrollView>

      <CountryPickerModal
        visible={countryPickerVisible}
        countries={availableCountries}
        selectedCountryId={country?.id}
        colors={colors}
        isLoading={isLoadingCountries}
        onClose={() => setCountryPickerVisible(false)}
        onSelect={(value) => {
          setCountry(value);
          setLookupError(null);
          if (mode === 'mobile') {
            setSelectedContact(null);
            setQuery((previous) => normalizeMobileInput(previous, getExpectedDigitsForCountry(value)));
          }
        }}
      />
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: 22,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.86)',
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
      marginBottom: spacing.s,
    },
    tabButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s + 2,
      paddingVertical: spacing.xs + 3,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
    },
    tabButtonActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surface : colors.white,
      ...shadows.soft,
    },
    tabLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.muted,
    },
    tabLabelActive: {
      color: colors.primary,
    },
    listHint: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    modeSwitch: {
      flexDirection: 'row',
      borderRadius: 999,
      padding: 4,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      marginBottom: spacing.s,
    },
    modeItem: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 8,
      borderRadius: 999,
    },
    modeItemActive: {
      backgroundColor: isDark ? colors.surface : colors.card,
      ...shadows.soft,
    },
    modeText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.muted,
    },
    modeTextActive: {
      color: colors.primary,
    },
    countryPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
      borderRadius: 999,
      backgroundColor: isDark ? colors.surface : colors.background,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    countryEmoji: {
      fontSize: 14,
      lineHeight: 16,
    },
    countryText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    mobileHint: {
      marginTop: -spacing.xs,
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    contactsAccessRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginBottom: spacing.s,
    },
    contactsAccessText: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.primary,
    },
    scanRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    scanText: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    contactRow: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      backgroundColor: isDark ? colors.surface : colors.white,
    },
    contactRowPressed: {
      opacity: 0.95,
    },
    contactRowSelected: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    contactAvatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: isDark ? colors.surfaceAlt : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    contactAvatarText: {
      fontFamily: fonts.bold,
      color: colors.text,
      fontSize: 12,
    },
    contactInfo: {
      flex: 1,
      minWidth: 0,
    },
    contactName: {
      fontFamily: fonts.bold,
      color: colors.text,
      fontSize: 14,
    },
    contactMeta: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      color: colors.body,
      fontSize: 12,
    },
    contactBadges: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    verifiedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: 'rgba(43,182,115,0.35)',
      backgroundColor: 'rgba(43,182,115,0.12)',
      paddingHorizontal: spacing.xs + 2,
      paddingVertical: 2,
    },
    verifiedBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.success,
    },
    basicBadge: {
      borderRadius: 999,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      paddingHorizontal: spacing.xs + 2,
      paddingVertical: 2,
    },
    basicBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.muted,
    },
    sourceText: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
    },
    contactActions: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    favoriteButton: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    loadingBox: {
      paddingVertical: spacing.l,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
  });

