import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { CountryPickerModal } from '../../shared/auth/CountryPickerModal';
import { buildCountryList, getCountryFlag, getPreferredCountry } from '../../../data/countryDirectory';
import { authService } from '../../../services/ui/auth';
import { getLocalPhoneContacts, type LocalPhoneContact } from '../../../services/deviceContacts';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import type { Country } from '../../../services/ui/types';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type TabKey = 'recent' | 'contacts';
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
  avatarUrl: string | null;
  isFavorite: boolean;
  isVerified: boolean;
  source: 'recent' | 'favorite' | 'contact' | 'manual';
};

type ResolveTarget = { kind: 'contact'; contact: Contact } | { kind: 'manual'; mode: InputMode; value: string };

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

/** A search that is only digits (and phone punctuation) is a mobile number. */
const looksLikePhone = (value: string) => /^\+?[\d\s\-()]+$/.test(value.trim()) && digitsOnly(value).length > 0;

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

/** "01711112222" with "+880" -> "+88001711112222"; numbers that already carry a code are kept. */
const withDialCode = (value: string, dialCode?: string | null): string => {
  const normalizedRaw = sanitizePhone(value);
  if (!normalizedRaw) return '';
  if (normalizedRaw.startsWith('+')) return normalizedRaw;

  const selectedDialCode = String(dialCode ?? '').trim();
  const dialDigits = digitsOnly(selectedDialCode);
  if (!dialDigits) return normalizedRaw;
  if (digitsOnly(normalizedRaw).startsWith(dialDigits)) return `+${digitsOnly(normalizedRaw)}`;

  return `${selectedDialCode}${digitsOnly(normalizedRaw)}`;
};

/** Same as withDialCode, but drops the local trunk zero: "01711…" -> "+8801711…". */
const withDialCodeWithoutTrunkZero = (value: string, dialCode?: string | null): string => {
  const normalizedRaw = sanitizePhone(value);
  if (!normalizedRaw || normalizedRaw.startsWith('+')) return '';

  const selectedDialCode = String(dialCode ?? '').trim();
  if (!selectedDialCode) return '';

  const normalizedDigits = digitsOnly(normalizedRaw);
  const normalizedWithoutZero = normalizedDigits.replace(/^0+/, '');
  if (!normalizedWithoutZero || normalizedWithoutZero === normalizedDigits) return '';

  const dialDigits = digitsOnly(selectedDialCode);
  if (!dialDigits) return '';
  if (normalizedWithoutZero.startsWith(dialDigits)) return `+${normalizedWithoutZero}`;

  return `${selectedDialCode}${normalizedWithoutZero}`;
};

const recipientKey = (contact: Contact) =>
  contact.usernameIdentifier ? `u:${contact.usernameIdentifier.toLowerCase()}` : `p:${digitsOnly(contact.phone)}`;

const matchesQuery = (contact: Contact, rawQuery: string) => {
  const query = rawQuery.trim().toLowerCase().replace(/^@+/, '');
  if (!query) return true;
  if (contact.name.toLowerCase().includes(query)) return true;
  if (contact.username.toLowerCase().includes(query)) return true;
  const queryDigits = digitsOnly(query).replace(/^0+/, '');
  return queryDigits.length >= 3 && digitsOnly(contact.phone).includes(queryDigits);
};

const flagOf = (code?: string | null) => {
  const flag = getCountryFlag(code ?? undefined);
  return flag === '--' ? '' : flag;
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

const recipientTabs: Array<{ key: TabKey; label: string }> = [
  { key: 'recent', label: 'Recent' },
  { key: 'contacts', label: 'Contacts' },
];

type PickerPurpose = 'send' | 'request';

/**
 * Choosing who to pay and choosing who to ask are the same job, so Request Money
 * uses this screen too; `purpose` changes the words and where a choice leads.
 */
export function SendMoneyScreen({
  purpose = 'send',
  prefill,
}: {
  purpose?: PickerPurpose;
  /** An amount and note to carry to the next step, e.g. half of a bill to split. */
  prefill?: { amount?: string; note?: string };
} = {}) {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const searchRef = useRef<TextInput>(null);
  const asking = purpose === 'request';
  const verb = asking ? 'Request money from' : 'Send money to';
  const historyScreen = asking ? 'RequestMoneyHistoryScreen' : 'SendMoneyHistoryScreen';

  const [activeTab, setActiveTab] = useState<TabKey>('recent');
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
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

  // Requests waiting on you, shown when you open Request Money.
  const receivedQuery = useQuery({
    queryKey: ['request-money-received-history'],
    queryFn: () => userService.getReceivedRequestHistory(),
    enabled: asking,
    staleTime: 30_000,
  });
  const pendingForYou = useMemo(() => {
    const rows: any[] = Array.isArray(receivedQuery.data?.requested_moneys) ? receivedQuery.data.requested_moneys : [];
    return rows.filter((row) => Boolean(row?.is_actionable ?? String(row?.status ?? '').toUpperCase() === 'PENDING'));
  }, [receivedQuery.data]);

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
    const username = String(row?.username ?? '')
      .trim()
      .replace(/^@+/, '');
    const usernameIdentifier =
      buildUsernameIdentifier(String(row?.identifiers?.username ?? '').trim()) ?? buildUsernameIdentifier(username);
    const phone = sanitizePhone(String(row?.identifiers?.mobile ?? row?.mobile ?? '').trim());
    const name =
      String(row?.favorite_alias ?? '').trim() || String(row?.display_name ?? '').trim() || usernameIdentifier || phone;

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
      countryCode:
        String(row?.country_code ?? '')
          .trim()
          .toUpperCase() || null,
      dialCode: String(row?.dial_code ?? '').trim() || null,
      avatarUrl: String(row?.avatar_url ?? row?.avatar ?? row?.image_url ?? '').trim() || null,
      isFavorite: Boolean(row?.is_favorite) || source === 'favorite',
      isVerified: Boolean(row?.is_verified),
      source,
    };
  };

  const favoriteRecipients = useMemo(() => {
    const rows = Array.isArray(favoritesQuery.data?.recipients) ? favoritesQuery.data.recipients : [];
    return rows.map((row) => mapApiRecipient(row, 'favorite')).filter((row): row is Contact => Boolean(row));
  }, [favoritesQuery.data]);

  const favoriteKeys = useMemo(() => new Set(favoriteRecipients.map(recipientKey)), [favoriteRecipients]);

  const recentRecipients = useMemo(() => {
    const rows = Array.isArray(recentQuery.data?.recipients) ? recentQuery.data.recipients : [];
    return rows
      .map((row) => mapApiRecipient(row, 'recent'))
      .filter((row): row is Contact => Boolean(row))
      .map((row) => (favoriteKeys.has(recipientKey(row)) ? { ...row, isFavorite: true } : row));
  }, [favoriteKeys, recentQuery.data]);

  const contactRecipients = useMemo(() => {
    const merged: Contact[] = [];
    const seen = new Set<string>();

    for (const item of [...favoriteRecipients, ...recentRecipients]) {
      if (!item.mobileIdentifier) continue;
      const key = recipientKey(item);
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
        countryCode:
          String(matchedCountry?.code ?? '')
            .trim()
            .toUpperCase() || null,
        dialCode: String(matchedCountry?.dial_code ?? '').trim() || null,
        avatarUrl: null,
        isFavorite: false,
        isVerified: false,
        source: 'contact',
      });
    }

    return merged.slice(0, 300);
  }, [availableCountries, favoriteRecipients, recentRecipients, localContacts]);

  // Everyone we know about, once each, for search.
  const allRecipients = useMemo(() => {
    const seen = new Set<string>();
    const merged: Contact[] = [];
    for (const item of [...favoriteRecipients, ...recentRecipients, ...contactRecipients]) {
      const key = recipientKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged;
  }, [contactRecipients, favoriteRecipients, recentRecipients]);

  const trimmedQuery = query.trim();
  const searching = trimmedQuery.length > 0;
  const queryMode: InputMode = looksLikePhone(trimmedQuery) ? 'mobile' : 'username';
  const expectedMobileDigits = useMemo(() => getExpectedDigitsForCountry(country), [country]);
  const queryDigits = digitsOnly(trimmedQuery);

  const searchResults = useMemo(
    () => (searching ? allRecipients.filter((item) => matchesQuery(item, trimmedQuery)).slice(0, 50) : []),
    [allRecipients, searching, trimmedQuery],
  );

  const hasExactMatch = useMemo(() => {
    if (!searching) return false;
    if (queryMode === 'username') {
      const wanted = normalizeUsernameInput(trimmedQuery).toLowerCase();
      return searchResults.some((item) => item.usernameIdentifier?.toLowerCase() === wanted);
    }
    const wanted = queryDigits.replace(/^0+/, '');
    return searchResults.some(
      (item) => digitsOnly(item.phone).replace(/^0+/, '').endsWith(wanted) && wanted.length >= 8,
    );
  }, [queryDigits, queryMode, searchResults, searching, trimmedQuery]);

  const showManualEntry =
    searching &&
    !hasExactMatch &&
    (queryMode === 'username' ? normalizeUsernameInput(trimmedQuery).length > 2 : queryDigits.length >= 4);

  const manualLabel =
    queryMode === 'username'
      ? normalizeUsernameInput(trimmedQuery)
      : trimmedQuery.startsWith('+')
        ? sanitizePhone(trimmedQuery)
        : `${country?.dial_code ?? ''} ${queryDigits}`.trim();

  const listForActiveTab = activeTab === 'recent' ? recentRecipients : contactRecipients;
  const isListLoading =
    activeTab === 'recent'
      ? recentQuery.isLoading
      : (recentQuery.isLoading || favoritesQuery.isLoading || isLoadingLocalContacts) && contactRecipients.length === 0;

  const getUsernameIdentifier = (contact: Contact): string =>
    contact.usernameIdentifier ?? buildUsernameIdentifier(contact.username) ?? '';

  const getMobileIdentifier = (contact: Contact): string => contact.mobileIdentifier ?? sanitizePhone(contact.phone);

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
    } catch (error) {
      setLookupError(extractApiErrorMessage(error, 'Could not update favorite right now.'));
    } finally {
      setFavoriteBusyId(null);
    }
  };

  /** Checks the recipient with the wallet, then moves straight on to the amount. */
  const openAmount = async (target: ResolveTarget) => {
    if (resolvingId) return;

    const contact = target.kind === 'contact' ? target.contact : null;
    let candidates: string[];

    if (target.kind === 'manual') {
      const enteredDigits = digitsOnly(target.value);
      if (
        target.mode === 'mobile' &&
        !target.value.startsWith('+') &&
        expectedMobileDigits > 0 &&
        enteredDigits.length !== expectedMobileDigits
      ) {
        setLookupError(
          `Use exactly ${expectedMobileDigits} digits for ${country?.name ?? 'this country'}, or start with the country code (+).`,
        );
        return;
      }
      const username = normalizeUsernameInput(target.value);
      candidates =
        target.mode === 'username'
          ? [username, username.replace(/^@/, '')]
          : [
              withDialCode(target.value, country?.dial_code),
              withDialCodeWithoutTrunkZero(target.value, country?.dial_code),
              sanitizePhone(target.value),
            ];
    } else {
      const item = target.contact;
      const contactCountry =
        findCountryForPhone(availableCountries, getMobileIdentifier(item), item.countryCode, item.dialCode) ?? country;
      candidates = [
        getUsernameIdentifier(item),
        item.username,
        getMobileIdentifier(item),
        withDialCode(item.phone, contactCountry?.dial_code),
        withDialCodeWithoutTrunkZero(item.phone, contactCountry?.dial_code),
      ];
    }

    const resolveCandidates = [...new Set(candidates.map((item) => String(item ?? '').trim()).filter(Boolean))];
    if (!resolveCandidates.length) {
      setLookupError('Recipient is required.');
      return;
    }

    try {
      setLookupError(null);
      setResolvingId(contact ? contact.id : 'manual');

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
      const recipientType = String(recipient?.type ?? '')
        .trim()
        .toUpperCase();
      if (recipientType && recipientType !== 'USER') {
        throw new Error(`Recipient type is not supported for ${asking ? 'requests' : 'send money'}.`);
      }

      const resolvedUsername = String(recipient?.username ?? '')
        .trim()
        .replace(/^@+/, '');
      const resolvedUsernameIdentifier = buildUsernameIdentifier(
        String(recipient?.identifiers?.username ?? '').trim() || resolvedUsername,
      );
      const resolvedMobile = sanitizePhone(String(recipient?.mobile ?? recipient?.identifiers?.mobile ?? '').trim());
      const resolvedName = String(recipient?.display_name ?? '').trim();

      if (target.kind === 'manual' && target.mode === 'mobile') {
        const resolvedCountry = findCountryForPhone(
          availableCountries,
          resolvedMobile,
          String(recipient?.country_code ?? '')
            .trim()
            .toUpperCase() || null,
          String(recipient?.dial_code ?? '').trim() || null,
        );
        if (resolvedCountry) setCountry(resolvedCountry);
      }

      // Typed numbers stay numbers; everything else goes by username when there is one.
      const identifier =
        target.kind === 'manual' && target.mode === 'mobile'
          ? resolvedMobile || resolveCandidates[0]
          : resolvedUsernameIdentifier || resolvedMobile || resolveCandidates[0];

      if (asking) {
        navigation.navigate('RequestMoneyAmountScreen', {
          amount: prefill?.amount,
          note: prefill?.note,
          contact: {
            name: resolvedName || contact?.name || 'Recipient',
            phone: resolvedMobile || identifier,
            identifier,
            username: resolvedUsername || undefined,
            avatar_url: String(recipient?.avatar_url ?? '').trim() || contact?.avatarUrl || undefined,
            is_verified: Boolean(recipient?.is_verified ?? contact?.isVerified),
          },
        });
        return;
      }

      navigation.navigate('SendMoneyAmountScreen', {
        recipient: {
          name: resolvedName || contact?.name || 'Recipient',
          phone: resolvedMobile || identifier,
          identifier,
          username: resolvedUsername || undefined,
          avatar_url: String(recipient?.avatar_url ?? '').trim() || contact?.avatarUrl || undefined,
          is_favorite: Boolean(recipient?.is_favorite ?? contact?.isFavorite),
          is_verified: Boolean(recipient?.is_verified ?? contact?.isVerified),
        },
        recipientIdentifier: identifier,
      });
    } catch (error: any) {
      const message = extractApiErrorMessage(error, 'Recipient not found. Check the ZenTag or mobile number.');
      setLookupError(
        contact?.source === 'contact' && /not found/i.test(message) ? `${contact.name} isn't on NyZen yet.` : message,
      );
    } finally {
      setResolvingId(null);
    }
  };

  const submitSearch = () => {
    if (showManualEntry) {
      void openAmount({ kind: 'manual', mode: queryMode, value: trimmedQuery });
    } else if (searchResults.length === 1) {
      void openAmount({ kind: 'contact', contact: searchResults[0] });
    }
  };

  const renderRecipientRow = (contact: Contact, index: number, list: Contact[]) => {
    const flag = flagOf(contact.countryCode);
    const subtitle = [contact.usernameIdentifier, contact.phone].filter(Boolean).join('  ·  ');
    const isFavoriteBusy = favoriteBusyId === contact.id;
    const canFavorite = contact.source !== 'contact';

    return (
      <React.Fragment key={contact.id}>
        <Pressable
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          onPress={() => void openAmount({ kind: 'contact', contact })}
          disabled={Boolean(resolvingId)}
          accessibilityRole="button"
          accessibilityLabel={`${verb} ${contact.name}`}
        >
          <View>
            <UserAvatar
              user={{ avatar: contact.avatarUrl ?? undefined }}
              name={contact.name}
              size={46}
              imageSize={46}
              preferInitials
            />
            {flag ? (
              <View style={styles.flagBadge}>
                <Text style={styles.flagBadgeText}>{flag}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.rowText}>
            <View style={styles.nameRow}>
              <Text style={styles.rowName} numberOfLines={1}>
                {contact.name}
              </Text>
              {contact.isVerified ? (
                <AppIcon name="shieldCheck" size={15} color={colors.success} weight="fill" />
              ) : null}
            </View>
            <Text style={styles.rowMeta} numberOfLines={1}>
              {subtitle || 'No identifier'}
            </Text>
          </View>
          {canFavorite ? (
            <Pressable
              style={styles.starButton}
              hitSlop={8}
              disabled={isFavoriteBusy}
              onPress={(event) => {
                event.stopPropagation?.();
                void handleToggleFavorite(contact);
              }}
              accessibilityRole="button"
              accessibilityLabel={
                contact.isFavorite ? `Remove ${contact.name} from favorites` : `Add ${contact.name} to favorites`
              }
            >
              {isFavoriteBusy ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <AppIcon
                  name="star"
                  size={20}
                  color={contact.isFavorite ? colors.accent : colors.muted}
                  weight={contact.isFavorite ? 'fill' : 'regular'}
                />
              )}
            </Pressable>
          ) : null}
          <View style={styles.rowEnd}>
            {resolvingId === contact.id ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
            )}
          </View>
        </Pressable>
        {index < list.length - 1 ? <View style={styles.divider} /> : null}
      </React.Fragment>
    );
  };

  const renderSkeleton = () =>
    [0, 1, 2].map((item) => (
      <React.Fragment key={item}>
        <View style={styles.row}>
          <View style={styles.skeletonAvatar} />
          <View style={styles.rowText}>
            <View style={[styles.skeletonBar, { width: '55%' }]} />
            <View style={[styles.skeletonBar, styles.skeletonBarThin, { width: '35%' }]} />
          </View>
        </View>
        {item < 2 ? <View style={styles.divider} /> : null}
      </React.Fragment>
    ));

  const renderEmpty = (icon: AppIconName, title: string, body: string) => (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <AppIcon name={icon} size={24} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle}>{asking ? 'Request Money' : 'Send Money'}</Text>
        <Pressable
          style={styles.headerButton}
          onPress={() => navigation.navigate(historyScreen)}
          accessibilityRole="button"
          accessibilityLabel={asking ? 'Your requests' : 'Send history'}
          hitSlop={6}
        >
          <AppIcon name="history" size={20} color={colors.text} weight="regular" />
          {asking && pendingForYou.length > 0 ? (
            <View style={styles.headerBadge}>
              <Text style={styles.headerBadgeText}>{pendingForYou.length}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>{asking ? 'Who are you asking?' : 'Who are you sending to?'}</Text>

        <View style={styles.searchRow}>
          <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
            {searching && queryMode === 'mobile' ? (
              <Pressable
                style={styles.countryPill}
                onPress={() => setCountryPickerVisible(true)}
                disabled={isLoadingCountries}
                accessibilityRole="button"
                accessibilityLabel="Change country code"
              >
                <Text style={styles.countryFlag}>{flagOf(country?.code) || '🌐'}</Text>
                <Text style={styles.countryDial}>{isLoadingCountries ? '…' : (country?.dial_code ?? '--')}</Text>
                <AppIcon name="chevronDown" size={12} color={colors.muted} weight="bold" />
              </Pressable>
            ) : (
              <AppIcon name="search" size={20} color={searchFocused ? colors.primary : colors.muted} weight="regular" />
            )}
            <TextInput
              ref={searchRef}
              style={styles.searchInput}
              value={query}
              onChangeText={(value) => {
                setQuery(value);
                setLookupError(null);
              }}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onSubmitEditing={submitSearch}
              placeholder="Name, ZenTag or phone"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
            />
            {query ? (
              <Pressable
                onPress={() => {
                  setQuery('');
                  setLookupError(null);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <AppIcon name="closeCircle" size={20} color={colors.muted} weight="fill" />
              </Pressable>
            ) : null}
          </View>
          {asking ? null : (
            <Pressable
              style={({ pressed }) => [styles.scanButton, pressed && styles.rowPressed]}
              onPress={() => navigation.navigate('ScanQrCodeScreen')}
              accessibilityRole="button"
              accessibilityLabel="Scan a QR code"
            >
              <AppIcon name="qr" size={22} color={colors.primary} />
            </Pressable>
          )}
        </View>

        {asking && !searching ? (
          <>
            {pendingForYou.length > 0 ? (
              <Pressable
                style={({ pressed }) => [styles.pendingCard, pressed && styles.rowPressed]}
                onPress={() => navigation.navigate('RequestMoneyHistoryScreen', { tab: 'received' })}
                accessibilityRole="button"
              >
                <View style={styles.pendingDot} />
                <Text style={styles.pendingText} numberOfLines={1}>
                  {pendingForYou.length === 1
                    ? `${String(pendingForYou[0]?.requester?.display_name ?? '').trim() || 'Someone'} is asking you to pay`
                    : `${pendingForYou.length} people are asking you to pay`}
                </Text>
                <Text style={styles.pendingAction}>Review</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={({ pressed }) => [styles.qrCard, pressed && styles.rowPressed]}
              onPress={() => navigation.navigate('MyQrCodeScreen', { flow: 'request_money' })}
              accessibilityRole="button"
            >
              <View style={styles.qrIcon}>
                <AppIcon name="qr" size={22} color={colors.white} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.manualTitle}>Request with QR</Text>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  Anyone nearby can scan it and pay you
                </Text>
              </View>
              <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.qrCard, pressed && styles.rowPressed]}
              onPress={() => navigation.navigate('PaymentLinksScreen')}
              accessibilityRole="button"
            >
              <View style={styles.qrIcon}>
                <AppIcon name="external" size={22} color={colors.white} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.manualTitle}>Request with a link</Text>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  Share it anywhere · they can pay by card
                </Text>
              </View>
              <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
            </Pressable>
          </>
        ) : null}

        {lookupError ? (
          <View style={styles.errorBanner}>
            <AppIcon name="warning" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{lookupError}</Text>
          </View>
        ) : null}

        {searching ? (
          <>
            {showManualEntry ? (
              <Pressable
                style={({ pressed }) => [styles.manualCard, pressed && styles.rowPressed]}
                onPress={() => void openAmount({ kind: 'manual', mode: queryMode, value: trimmedQuery })}
                disabled={Boolean(resolvingId)}
                accessibilityRole="button"
                accessibilityLabel={`${asking ? 'Ask' : 'Send to'} ${manualLabel}`}
              >
                <View style={styles.manualIcon}>
                  <AppIcon name={queryMode === 'mobile' ? 'phone' : 'at'} size={20} color={colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.manualTitle} numberOfLines={1}>
                    {asking ? 'Ask' : 'Send to'} {manualLabel}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {queryMode === 'username'
                      ? 'ZenTag'
                      : trimmedQuery.startsWith('+')
                        ? 'Mobile number'
                        : `${country?.name ?? 'Mobile number'}${expectedMobileDigits > 0 ? `  ·  ${queryDigits.length}/${expectedMobileDigits} digits` : ''}`}
                  </Text>
                </View>
                <View style={styles.manualGo}>
                  {resolvingId === 'manual' ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <AppIcon name="arrowRight" size={18} color={colors.white} weight="bold" />
                  )}
                </View>
              </Pressable>
            ) : null}

            {searchResults.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>On NyZen and in your contacts</Text>
                <View style={styles.listCard}>{searchResults.map(renderRecipientRow)}</View>
              </>
            ) : !showManualEntry ? (
              <View style={styles.listCard}>
                {renderEmpty('search', 'No matches', 'Try a full ZenTag or mobile number.')}
              </View>
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Favorites</Text>
              {favoriteRecipients.length > 0 ? (
                <Text style={styles.sectionCount}>{favoriteRecipients.length}</Text>
              ) : null}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickRow}
              keyboardShouldPersistTaps="handled"
            >
              <Pressable
                style={styles.quickItem}
                onPress={() => searchRef.current?.focus()}
                accessibilityRole="button"
                accessibilityLabel="New recipient"
              >
                <View style={styles.newCircle}>
                  <AppIcon name="userPlus" size={22} color={colors.primary} />
                </View>
                <Text style={styles.quickName}>New</Text>
              </Pressable>
              {favoriteRecipients.map((contact) => {
                const flag = flagOf(contact.countryCode);
                return (
                  <Pressable
                    key={contact.id}
                    style={styles.quickItem}
                    onPress={() => void openAmount({ kind: 'contact', contact })}
                    disabled={Boolean(resolvingId)}
                    accessibilityRole="button"
                    accessibilityLabel={`${verb} ${contact.name}`}
                  >
                    <View>
                      <UserAvatar
                        user={{ avatar: contact.avatarUrl ?? undefined }}
                        name={contact.name}
                        size={56}
                        imageSize={56}
                        preferInitials
                      />
                      {resolvingId === contact.id ? (
                        <View style={styles.quickBusy}>
                          <ActivityIndicator size="small" color={colors.white} />
                        </View>
                      ) : null}
                      {flag ? (
                        <View style={styles.flagBadge}>
                          <Text style={styles.flagBadgeText}>{flag}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.quickName} numberOfLines={1}>
                      {firstName(contact.name)}
                    </Text>
                  </Pressable>
                );
              })}
              {favoriteRecipients.length === 0 && !favoritesQuery.isLoading ? (
                <View style={styles.favoriteHint}>
                  <AppIcon name="star" size={16} color={colors.accent} weight="fill" />
                  <Text style={styles.favoriteHintText}>Tap the star on anyone to pin them here.</Text>
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.segment}>
              {recipientTabs.map((tab) => {
                const active = activeTab === tab.key;
                const count = tab.key === 'recent' ? recentRecipients.length : contactRecipients.length;
                return (
                  <Pressable
                    key={tab.key}
                    style={[styles.segmentItem, active && styles.segmentItemActive]}
                    onPress={() => {
                      setActiveTab(tab.key);
                      setLookupError(null);
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{tab.label}</Text>
                    {count > 0 ? (
                      <View style={[styles.segmentCount, active && styles.segmentCountActive]}>
                        <Text style={[styles.segmentCountText, active && styles.segmentCountTextActive]}>{count}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {activeTab === 'contacts' && contactsPermission !== 'granted' && contactsPermission !== 'unavailable' ? (
              <Pressable
                style={({ pressed }) => [styles.syncCard, pressed && styles.rowPressed]}
                onPress={() => void loadLocalContacts(true)}
                disabled={isLoadingLocalContacts}
                accessibilityRole="button"
              >
                <View style={styles.manualIcon}>
                  <AppIcon name="users" size={20} color={colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.manualTitle}>Find friends on NyZen</Text>
                  <Text style={styles.rowMeta}>
                    {isLoadingLocalContacts ? 'Syncing your contacts…' : 'Allow access to your phone contacts.'}
                  </Text>
                </View>
                {isLoadingLocalContacts ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={styles.syncAction}>Allow</Text>
                )}
              </Pressable>
            ) : null}

            <View style={styles.listCard}>
              {isListLoading
                ? renderSkeleton()
                : listForActiveTab.length > 0
                  ? listForActiveTab.map(renderRecipientRow)
                  : activeTab === 'recent'
                    ? renderEmpty(
                        'history',
                        asking ? 'No one here yet' : 'No transfers yet',
                        asking
                          ? 'People you pay or ask will show up here.'
                          : 'People you send money to will show up here.',
                      )
                    : renderEmpty(
                        'users',
                        'No contacts yet',
                        `Search for a ZenTag or mobile number to ${asking ? 'ask' : 'send'}.`,
                      )}
            </View>

            {activeTab === 'contacts' && contactsPermission === 'granted' ? (
              <Text style={styles.footnote}>{localContacts.length} phone contacts synced</Text>
            ) : null}
          </>
        )}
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
        }}
      />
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xxl,
    },
    title: {
      marginTop: spacing.xs,
      fontSize: 24,
      lineHeight: 30,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    searchRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    searchBox: {
      flex: 1,
      height: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    searchBoxFocused: {
      borderColor: colors.primary,
    },
    searchInput: {
      flex: 1,
      height: '100%',
      paddingVertical: 0,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    countryPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      height: 32,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    countryFlag: {
      fontSize: 15,
      lineHeight: 18,
    },
    countryDial: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    headerBadge: {
      position: 'absolute',
      top: -3,
      right: -3,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.danger,
      borderWidth: 2,
      borderColor: colors.background,
    },
    headerBadgeText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    pendingCard: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      paddingHorizontal: spacing.m - 2,
      height: 48,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FEF3C7',
    },
    pendingDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.warning,
    },
    pendingText: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    pendingAction: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    qrCard: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    qrIcon: {
      width: 46,
      height: 46,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    scanButton: {
      width: 52,
      height: 52,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    errorBanner: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    sectionHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sectionCount: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    quickRow: {
      gap: spacing.m,
      paddingRight: spacing.m,
      alignItems: 'flex-start',
    },
    quickItem: {
      width: 60,
      alignItems: 'center',
    },
    newCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.primary,
    },
    quickName: {
      marginTop: 6,
      maxWidth: 60,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    quickBusy: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.35)',
    },
    favoriteHint: {
      height: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      borderRadius: 28,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    favoriteHintText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    segment: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      flexDirection: 'row',
      padding: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    segmentItem: {
      flex: 1,
      height: 40,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderRadius: radius.m,
    },
    segmentItemActive: {
      backgroundColor: colors.surface,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0 : 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: isDark ? 0 : 2,
    },
    segmentText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    segmentTextActive: {
      color: colors.text,
    },
    segmentCount: {
      minWidth: 20,
      height: 20,
      paddingHorizontal: 5,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.border,
    },
    segmentCountActive: {
      backgroundColor: colors.primarySoft,
    },
    segmentCountText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    segmentCountTextActive: {
      color: colors.primary,
    },
    syncCard: {
      marginBottom: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    syncAction: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    manualCard: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.primary,
    },
    manualIcon: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    manualTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    manualGo: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    listCard: {
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.s + 6,
      paddingVertical: spacing.s + 4,
    },
    rowPressed: {
      opacity: 0.7,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    rowName: {
      flexShrink: 1,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMeta: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    starButton: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowEnd: {
      width: 20,
      alignItems: 'center',
    },
    divider: {
      height: 1,
      marginLeft: spacing.s + 6 + 46 + spacing.s + 4,
      backgroundColor: colors.borderLight,
    },
    flagBadge: {
      position: 'absolute',
      right: -3,
      bottom: -2,
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.surface,
    },
    flagBadgeText: {
      fontSize: 12,
      lineHeight: 15,
    },
    skeletonAvatar: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonBar: {
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonBarThin: {
      marginTop: 8,
      height: 10,
    },
    empty: {
      alignItems: 'center',
      paddingVertical: spacing.l,
      paddingHorizontal: spacing.l,
    },
    emptyIcon: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    footnote: {
      marginTop: spacing.s + 4,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
