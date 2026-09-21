import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { CountryPickerModal } from '../../shared/auth/CountryPickerModal';
import { buildCountryList, getCountryFlag, getPreferredCountry } from '../../../data/countryDirectory';
import { authService } from '../../../services/ui/auth';
import { getLocalPhoneContacts, type LocalPhoneContact } from '../../../services/deviceContacts';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import type { Country } from '../../../services/ui/types';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type RecipientMode = 'mobile' | 'username';

type Contact = {
  name: string;
  phone: string;
  username: string;
  usernameIdentifier: string | null;
  mobileIdentifier: string | null;
  countryCode: string | null;
  dialCode: string | null;
  source: 'recent' | 'local';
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
  const fallback =
    String(country?.code ?? '')
      .trim()
      .toUpperCase() === 'BD'
      ? 11
      : 0;
  const raw = Number(country?.mobile_number_digit ?? fallback);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
};

const findCountryByCode = (countries: Country[], code?: string | null): Country | null => {
  const normalized = String(code ?? '')
    .trim()
    .toUpperCase();
  if (!normalized) return null;
  return (
    countries.find(
      (item) =>
        String(item.code ?? '')
          .trim()
          .toUpperCase() === normalized,
    ) ?? null
  );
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

  if (
    String(country?.code ?? '')
      .trim()
      .toUpperCase() === 'BD' &&
    localDigits &&
    !localDigits.startsWith('0')
  ) {
    localDigits = `0${localDigits}`;
  }

  if (!localDigits) return phoneDigits;
  if (expectedDigits > 0) return localDigits.slice(0, expectedDigits);
  return localDigits;
};

const applyCountryDialCode = (value: string, country: Country | null): string => {
  const normalizedRaw = sanitizePhone(value);
  if (!normalizedRaw) return '';
  if (normalizedRaw.startsWith('+')) return normalizedRaw;

  const selectedDialCode = String(country?.dial_code ?? '').trim();
  const dialDigits = digitsOnly(selectedDialCode);
  if (!dialDigits) return normalizedRaw;
  if (digitsOnly(normalizedRaw).startsWith(dialDigits)) return `+${digitsOnly(normalizedRaw)}`;

  return `${selectedDialCode}${digitsOnly(normalizedRaw)}`;
};

const applyCountryDialCodeWithoutTrunkZero = (value: string, country: Country | null): string => {
  const normalizedRaw = sanitizePhone(value);
  if (!normalizedRaw || normalizedRaw.startsWith('+')) return '';

  const selectedDialCode = String(country?.dial_code ?? '').trim();
  const dialDigits = digitsOnly(selectedDialCode);
  if (!dialDigits) return '';

  const normalizedWithoutZero = digitsOnly(normalizedRaw).replace(/^0+/, '');
  if (!normalizedWithoutZero || normalizedWithoutZero === digitsOnly(normalizedRaw)) return '';
  if (normalizedWithoutZero.startsWith(dialDigits)) return `+${normalizedWithoutZero}`;

  return `${selectedDialCode}${normalizedWithoutZero}`;
};

const getUsernameIdentifier = (contact: Contact): string =>
  contact.usernameIdentifier ?? buildUsernameIdentifier(contact.username) ?? '';

const getMobileIdentifier = (contact: Contact): string => contact.mobileIdentifier ?? sanitizePhone(contact.phone);

const contactSupportsMode = (contact: Contact, mode: RecipientMode): boolean =>
  mode === 'username' ? Boolean(getUsernameIdentifier(contact)) : Boolean(getMobileIdentifier(contact));

const getModeDisplayIdentifier = (contact: Contact, mode: RecipientMode): string =>
  mode === 'username' ? getUsernameIdentifier(contact) : getMobileIdentifier(contact);

const getModeInputValue = (
  contact: Contact,
  mode: RecipientMode,
  countries: Country[],
  fallbackCountry: Country | null,
): string => {
  if (mode === 'username') return getUsernameIdentifier(contact);

  const matchedCountry =
    findCountryForPhone(countries, getMobileIdentifier(contact), contact.countryCode, contact.dialCode) ??
    fallbackCountry ??
    null;

  return buildMobileInputValue(getMobileIdentifier(contact), matchedCountry);
};

const getContactStableKey = (contact: Contact): string =>
  [contact.usernameIdentifier, contact.mobileIdentifier, contact.source, contact.name].filter(Boolean).join('|');

const matchesContactSearch = (contact: Contact, mode: RecipientMode, term: string): boolean => {
  if (!term) return true;

  const name = contact.name.toLowerCase();
  if (mode === 'username') {
    const username = getUsernameIdentifier(contact).toLowerCase();
    const rawUsername = String(contact.username ?? '')
      .trim()
      .toLowerCase();
    return name.includes(term) || username.includes(term) || rawUsername.includes(term.replace(/^@/, ''));
  }

  const mobile = digitsOnly(getMobileIdentifier(contact));
  return mobile.includes(term) || name.includes(term.toLowerCase());
};

export function RequestMoneyScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const [mode, setMode] = useState<RecipientMode>('mobile');
  const [query, setQuery] = useState('');
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);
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

  const receivedQuery = useQuery({
    queryKey: ['request-money-received-history'],
    queryFn: () => userService.getReceivedRequestHistory(),
  });

  const contactsQuery = useQuery({
    queryKey: ['wallet-recipients', 'request-money-contacts'],
    queryFn: () => userService.getWalletRecentRecipients({ limit: 40 }),
    staleTime: 30_000,
  });

  const dynamicContacts = useMemo(() => {
    const rows = Array.isArray(contactsQuery.data?.recipients) ? contactsQuery.data.recipients : [];
    const dedupe = new Set<string>();
    const items: Contact[] = [];

    for (const row of rows) {
      const username = String(row?.username ?? '')
        .trim()
        .replace(/^@+/, '');
      const usernameIdentifier =
        buildUsernameIdentifier(String(row?.identifiers?.username ?? '').trim()) ?? buildUsernameIdentifier(username);
      const mobile = sanitizePhone(String(row?.identifiers?.mobile ?? row?.mobile ?? '').trim());
      if (!usernameIdentifier && !mobile) continue;

      const key = String(row?.id ?? '').trim() || usernameIdentifier?.toLowerCase() || `m:${digitsOnly(mobile)}`;
      if (!key || dedupe.has(key)) continue;
      dedupe.add(key);

      items.push({
        name: String(row?.display_name ?? '').trim() || usernameIdentifier || mobile || 'Recipient',
        phone: mobile,
        username,
        usernameIdentifier,
        mobileIdentifier: mobile || null,
        countryCode:
          String(row?.country_code ?? '')
            .trim()
            .toUpperCase() || null,
        dialCode: String(row?.dial_code ?? '').trim() || null,
        source: 'recent',
      });
    }

    return items;
  }, [contactsQuery.data]);

  const mobileContacts = useMemo(() => {
    const base = dynamicContacts.filter((contact) => Boolean(getMobileIdentifier(contact)));
    const merged = [...base];
    const dedupe = new Set(base.map((contact) => digitsOnly(getMobileIdentifier(contact))).filter(Boolean));

    for (const local of localContacts) {
      const phone = sanitizePhone(local.phone);
      const key = digitsOnly(phone);
      if (!key || dedupe.has(key)) continue;
      dedupe.add(key);

      const matchedCountry = findCountryForPhone(availableCountries, phone);
      merged.push({
        name: local.name,
        phone,
        username: '',
        usernameIdentifier: null,
        mobileIdentifier: phone || null,
        countryCode:
          String(matchedCountry?.code ?? '')
            .trim()
            .toUpperCase() || null,
        dialCode: String(matchedCountry?.dial_code ?? '').trim() || null,
        source: 'local',
      });
    }

    return merged;
  }, [availableCountries, dynamicContacts, localContacts]);

  const filteredContacts = useMemo(() => {
    const source = mode === 'username' ? dynamicContacts : mobileContacts;
    return source.filter((contact) => contactSupportsMode(contact, mode));
  }, [dynamicContacts, mobileContacts, mode]);

  const pendingCount = useMemo(() => {
    const rows = Array.isArray(receivedQuery.data?.requested_moneys) ? receivedQuery.data.requested_moneys : [];
    return rows.filter((row: any) => String(row?.status_text ?? row?.status ?? '').toUpperCase() === 'PENDING').length;
  }, [receivedQuery.data]);

  const expectedMobileDigits = useMemo(() => getExpectedDigitsForCountry(country), [country]);

  const mobileDigitsCount = useMemo(() => digitsOnly(query).length, [query]);

  const normalizedQuery = useMemo(
    () => (mode === 'username' ? normalizeUsernameInput(query) : normalizeMobileInput(query, expectedMobileDigits)),
    [expectedMobileDigits, mode, query],
  );
  const canContinue = useMemo(() => Boolean(normalizedQuery || selectedContact), [normalizedQuery, selectedContact]);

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
      const response = await getLocalPhoneContacts({ forcePrompt, pageSize: 300 });
      setContactsPermission(response.permission);
      setLocalContacts(response.contacts);
    } finally {
      setIsLoadingLocalContacts(false);
    }
  };

  useEffect(() => {
    void loadLocalContacts(false);
  }, []);

  useEffect(() => {
    if (mode !== 'mobile') return;
    setQuery((previous) => normalizeMobileInput(previous, expectedMobileDigits));
  }, [expectedMobileDigits, mode]);

  const selectedInputValue = useMemo(() => {
    if (!selectedContact) return '';
    return getModeInputValue(selectedContact, mode, availableCountries, country);
  }, [availableCountries, country, mode, selectedContact]);

  const selectedIdentifier = useMemo(() => {
    if (!selectedContact) return '';
    return getModeDisplayIdentifier(selectedContact, mode);
  }, [mode, selectedContact]);

  const searchTerm = useMemo(
    () => (mode === 'username' ? normalizedQuery.toLowerCase().replace(/^@/, '') : digitsOnly(normalizedQuery)),
    [mode, normalizedQuery],
  );

  const visibleContacts = useMemo(() => {
    if (!searchTerm || selectedContact) return filteredContacts;
    return filteredContacts.filter((contact) => matchesContactSearch(contact, mode, searchTerm));
  }, [filteredContacts, mode, searchTerm, selectedContact]);

  const suggestedContacts = useMemo(() => visibleContacts.slice(0, searchTerm ? 4 : 3), [searchTerm, visibleContacts]);
  const directoryContacts = useMemo(
    () => visibleContacts.slice(searchTerm ? 4 : 3, searchTerm ? 60 : 120),
    [searchTerm, visibleContacts],
  );

  const avatar = (name: string) => (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>
        {name
          .split(' ')
          .map((n) => n[0])
          .join('')
          .slice(0, 2)}
      </Text>
    </View>
  );

  const handleCountrySelect = (value: Country) => {
    setCountry(value);
    setLookupError(null);
    if (mode === 'mobile') {
      setSelectedContact(null);
      setQuery((previous) => normalizeMobileInput(previous, getExpectedDigitsForCountry(value)));
    }
  };

  const handleContactPress = (contact: Contact) => {
    setLookupError(null);
    setSelectedContact(contact);

    if (mode === 'mobile') {
      const matchedCountry =
        findCountryForPhone(availableCountries, getMobileIdentifier(contact), contact.countryCode, contact.dialCode) ??
        country ??
        null;
      if (matchedCountry) setCountry(matchedCountry);
      setQuery(getModeInputValue(contact, 'mobile', availableCountries, matchedCountry));
      return;
    }

    setQuery(getUsernameIdentifier(contact));
  };

  const renderContactRow = (contact: Contact) => {
    const selected = selectedContact ? getContactStableKey(selectedContact) === getContactStableKey(contact) : false;
    const subtitle = getModeDisplayIdentifier(contact, mode);

    return (
      <Pressable key={getContactStableKey(contact)} onPress={() => handleContactPress(contact)}>
        <ListItem
          title={contact.name}
          subtitle={subtitle}
          left={avatar(contact.name)}
          right={
            <AppIcon
              ionicon={selected ? 'checkmark-circle' : 'ellipse-outline'}
              size={18}
              color={selected ? colors.primary : colors.borderLight}
            />
          }
        />
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Request Money"
        subtitle="Step 1 of 3"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('RequestMoneyHistoryScreen')}>
            <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
            {pendingCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{pendingCount}</Text>
              </View>
            ) : null}
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroTitle}>Request Money</Text>
          <Text style={styles.heroSubtitle}>Pick a payer and send a secure in-app request.</Text>
          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>{pendingCount}</Text>
              <Text style={styles.heroStatLabel}>Pending</Text>
            </View>
            <View style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>0</Text>
              <Text style={styles.heroStatLabel}>Fee</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Who should pay you?</Text>
          <Text style={styles.sectionBody}>
            Use a mobile number or username. Selecting a recent mobile contact will sync the country code automatically.
          </Text>

          <View style={styles.modeSwitch}>
            <Pressable
              onPress={() => {
                setMode('mobile');
                setSelectedContact(null);
                setQuery('');
                setLookupError(null);
              }}
              style={[styles.modeItem, mode === 'mobile' && styles.modeItemActive]}
            >
              <AppIcon ionicon="call-outline" size={14} color={mode === 'mobile' ? colors.primary : colors.muted} />
              <Text style={[styles.modeText, mode === 'mobile' && styles.modeTextActive]}>Mobile</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMode('username');
                setSelectedContact(null);
                setQuery('');
                setLookupError(null);
              }}
              style={[styles.modeItem, mode === 'username' && styles.modeItemActive]}
            >
              <AppIcon ionicon="at-outline" size={14} color={mode === 'username' ? colors.primary : colors.muted} />
              <Text style={[styles.modeText, mode === 'username' && styles.modeTextActive]}>ZenTag</Text>
            </Pressable>
          </View>

          <Input
            label={mode === 'mobile' ? 'Paying mobile number' : 'Paying username'}
            placeholder={mode === 'mobile' ? 'Enter mobile number' : 'Enter ZenTag'}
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
            helperText={
              mode === 'mobile'
                ? `Country code applies automatically.${expectedMobileDigits > 0 ? ` Digits ${mobileDigitsCount}/${expectedMobileDigits}.` : ''}`
                : 'Use the exact ZenTag for the fastest match.'
            }
            leftAdornment={
              mode === 'mobile' ? (
                <Pressable
                  style={styles.countryPill}
                  onPress={() => setCountryPickerVisible(true)}
                  disabled={isLoadingCountries}
                >
                  <Text style={styles.countryEmoji}>{getCountryFlag(country?.code)}</Text>
                  <Text style={styles.countryText}>{isLoadingCountries ? '...' : (country?.dial_code ?? '--')}</Text>
                  <AppIcon ionicon="chevron-down" size={12} color={colors.muted} />
                </Pressable>
              ) : undefined
            }
          />

          <View style={styles.quickActionRow}>
            <Pressable style={styles.quickActionCard} onPress={() => navigation.navigate('RequestMoneyHistoryScreen')}>
              <AppIcon ionicon="mail-unread-outline" size={18} color={colors.primary} />
              <Text style={styles.quickActionTitle}>Pending Inbox</Text>
              <Text style={styles.quickActionValue}>{pendingCount} to review</Text>
            </Pressable>
            <Pressable
              style={styles.quickActionCard}
              onPress={() => navigation.navigate('MyQrCodeScreen', { flow: 'request_money' })}
            >
              <AppIcon ionicon="qr-code-outline" size={18} color={colors.primary} />
              <Text style={styles.quickActionTitle}>My QR</Text>
              <Text style={styles.quickActionValue}>Share to collect</Text>
            </Pressable>
          </View>

          {mode === 'mobile' && contactsPermission !== 'unavailable' ? (
            <Pressable
              style={styles.contactsAccessRow}
              onPress={() => void loadLocalContacts(true)}
              disabled={isLoadingLocalContacts || contactsPermission === 'granted'}
            >
              <AppIcon ionicon="people-outline" size={14} color={colors.primary} />
              <Text style={styles.contactsAccessText}>
                {contactsPermission === 'granted'
                  ? `Local contacts synced (${localContacts.length})`
                  : isLoadingLocalContacts
                    ? 'Syncing local contacts...'
                    : 'Allow local contacts access'}
              </Text>
            </Pressable>
          ) : null}
        </Card>

        {selectedContact ? (
          <Card>
            <Text style={styles.sectionTitle}>Selected User</Text>
            <View style={styles.selectedUserRow}>
              {avatar(selectedContact.name)}
              <View style={styles.selectedUserContent}>
                <Text style={styles.selectedUserName}>{selectedContact.name}</Text>
                <Text style={styles.selectedUserIdentifier}>{selectedIdentifier}</Text>
              </View>
              <View style={styles.selectedBadge}>
                <AppIcon ionicon="checkmark-circle" size={16} color={colors.success} />
                <Text style={styles.selectedBadgeText}>Ready</Text>
              </View>
            </View>
          </Card>
        ) : null}

        {suggestedContacts.length > 0 ? (
          <Card>
            <Text style={styles.sectionTitle}>{searchTerm ? 'Best Matches' : 'Suggested Users'}</Text>
            {suggestedContacts.map(renderContactRow)}
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>{searchTerm ? 'Directory Results' : 'All Contacts'}</Text>
          {directoryContacts.length > 0 ? (
            directoryContacts.map(renderContactRow)
          ) : (
            <Text style={styles.emptyText}>
              {searchTerm
                ? 'No user matched this search. Try the exact mobile number or ZenTag.'
                : 'No recent recipients yet.'}
            </Text>
          )}
        </Card>

        {lookupError ? <Text style={styles.errorText}>{lookupError}</Text> : null}
        <Button
          label={isResolving ? 'Checking user...' : 'Continue'}
          disabled={isResolving || !canContinue}
          onPress={async () => {
            if (!canContinue) return;

            const enteredDigits = digitsOnly(query);
            const usingSelectedContact = Boolean(selectedContact && query.trim() === selectedInputValue.trim());
            if (mode === 'mobile' && expectedMobileDigits > 0 && !usingSelectedContact) {
              if (enteredDigits.length !== expectedMobileDigits) {
                setLookupError(`Use exactly ${expectedMobileDigits} digits for ${country?.name ?? 'this country'}.`);
                return;
              }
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
                  applyCountryDialCode(query, country),
                  applyCountryDialCodeWithoutTrunkZero(query, country),
                  sanitizePhone(query),
                ];
                return [...new Set(mobileCandidates.map((item) => String(item ?? '').trim()).filter(Boolean))];
              })();

              if (!resolveCandidates.length) {
                throw new Error('Recipient not found.');
              }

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
              const resolvedUsername = String(recipient?.username ?? '')
                .trim()
                .replace(/^@+/, '');
              const resolvedUsernameIdentifier = buildUsernameIdentifier(resolvedUsername);
              const resolvedMobile = sanitizePhone(String(recipient?.mobile ?? '').trim());
              const resolvedName = String(recipient?.display_name ?? '').trim();
              const resolvedCountry =
                findCountryForPhone(
                  availableCountries,
                  resolvedMobile,
                  String(recipient?.country_code ?? '')
                    .trim()
                    .toUpperCase() || null,
                  String(recipient?.dial_code ?? '').trim() || null,
                ) ?? null;

              if (mode === 'mobile' && resolvedCountry) {
                setCountry(resolvedCountry);
              }

              navigation.navigate('RequestMoneyAmountScreen', {
                contact: {
                  name: resolvedName || selectedContact?.name || 'Contact',
                  phone:
                    resolvedMobile ||
                    (selectedContact ? getMobileIdentifier(selectedContact) : applyCountryDialCode(query, country)),
                  username: resolvedUsername,
                  identifier:
                    mode === 'username'
                      ? resolvedUsernameIdentifier || normalizeUsernameInput(query)
                      : resolvedMobile ||
                        (selectedContact ? getMobileIdentifier(selectedContact) : applyCountryDialCode(query, country)),
                  countryCode:
                    String(recipient?.country_code ?? '')
                      .trim()
                      .toUpperCase() ||
                    resolvedCountry?.code ||
                    null,
                  dialCode: String(recipient?.dial_code ?? '').trim() || resolvedCountry?.dial_code || null,
                },
              });
            } catch (error: any) {
              setLookupError(extractApiErrorMessage(error, 'Recipient not found. Check the ZenTag or mobile number.'));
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
        onSelect={handleCountrySelect}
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
      borderRadius: 24,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroEyebrow: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: 'rgba(255,255,255,0.72)',
      letterSpacing: 1.3,
    },
    heroTitle: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.white,
      lineHeight: 28,
    },
    heroSubtitle: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 13,
      color: 'rgba(255,255,255,0.88)',
      lineHeight: 20,
    },
    heroStatsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroStatPill: {
      flex: 1,
      borderRadius: 18,
      paddingVertical: spacing.s,
      paddingHorizontal: spacing.s,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    heroStatValue: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.white,
    },
    heroStatLabel: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.82)',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    sectionBody: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    modeSwitch: {
      flexDirection: 'row',
      borderRadius: 999,
      padding: 4,
      backgroundColor: colors.surfaceAlt,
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
    quickActionRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    quickActionCard: {
      flex: 1,
      borderRadius: 18,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      gap: 6,
    },
    quickActionTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    quickActionValue: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    contactsAccessRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingTop: spacing.xs,
    },
    contactsAccessText: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.primary,
    },
    avatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: isDark ? colors.surfaceAlt : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontFamily: fonts.bold,
      color: colors.text,
      fontSize: 12,
    },
    selectedUserRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    selectedUserContent: {
      flex: 1,
    },
    selectedUserName: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    selectedUserIdentifier: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    selectedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(34,197,94,0.16)' : 'rgba(34,197,94,0.12)',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(34,197,94,0.28)' : 'rgba(34,197,94,0.18)',
    },
    selectedBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.success,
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
    badge: {
      position: 'absolute',
      top: -4,
      right: -4,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    badgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.white,
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
  });
