import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { authService } from '../../lib/api/auth';
import { walletApi } from '../../lib/api/wallet';
import type { Country } from '../../lib/api/types';
import { buildCountryList, getPreferredCountry } from '../../lib/data/countryDirectory';
import { getLocalPhoneContacts, type LocalPhoneContact } from '../../lib/device/deviceContacts';
import { sendMoneyApi } from './api';
import { type Contact, contactFromPhone, recipientKey, toContact } from './recipients';

/**
 * Everyone the picker can offer: favourites, people paid before, phone contacts, and the
 * countries a typed number can belong to. `asking` also loads the requests waiting on you.
 */
export function useRecipientDirectory(asking: boolean) {
  const [country, setCountry] = useState<Country | null>(null);
  // null until the server answers, then the team's own list — which may be empty on purpose.
  const [countries, setCountries] = useState<Country[] | null>(null);
  const [isLoadingCountries, setIsLoadingCountries] = useState(false);
  const defaultCountries = useMemo(() => buildCountryList(), []);
  const availableCountries = countries ?? defaultCountries;

  const [localContacts, setLocalContacts] = useState<LocalPhoneContact[]>([]);
  const [isLoadingLocalContacts, setIsLoadingLocalContacts] = useState(false);
  const [contactsPermission, setContactsPermission] = useState<
    'unknown' | 'granted' | 'denied' | 'undetermined' | 'unavailable'
  >('unknown');

  const recentQuery = useQuery({
    queryKey: ['wallet-recipients', 'send-money-recent'],
    queryFn: () => walletApi.getWalletRecentRecipients({ limit: 60 }),
    staleTime: 30_000,
  });

  const favoritesQuery = useQuery({
    queryKey: ['wallet-recipients', 'send-money-favorites'],
    queryFn: () => sendMoneyApi.getWalletFavoriteRecipients({ limit: 120 }),
    staleTime: 30_000,
  });

  // Requests waiting on you, shown when you open Request Money.
  const receivedQuery = useQuery({
    queryKey: ['request-money-received-history'],
    queryFn: () => walletApi.getReceivedRequestHistory(),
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
        // The team's list stands even when it is empty, so a country they stopped offering
        // does not quietly come back from the built-in copy.
        const source = buildCountryList(apiCountries, { includeSeed: false });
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

  const favoriteRecipients = useMemo(() => {
    const rows = Array.isArray(favoritesQuery.data?.recipients) ? favoritesQuery.data.recipients : [];
    return rows.map((row) => toContact(row, 'favorite')).filter((row): row is Contact => Boolean(row));
  }, [favoritesQuery.data]);

  const favoriteKeys = useMemo(() => new Set(favoriteRecipients.map(recipientKey)), [favoriteRecipients]);

  const recentRecipients = useMemo(() => {
    const rows = Array.isArray(recentQuery.data?.recipients) ? recentQuery.data.recipients : [];
    return rows
      .map((row) => toContact(row, 'recent'))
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
      const contact = contactFromPhone(local, availableCountries);
      if (!contact) continue;
      const key = recipientKey(contact);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(contact);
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

  return {
    country,
    setCountry,
    availableCountries,
    isLoadingCountries,
    localContacts,
    isLoadingLocalContacts,
    contactsPermission,
    loadLocalContacts,
    recentQuery,
    favoritesQuery,
    pendingForYou,
    favoriteRecipients,
    recentRecipients,
    contactRecipients,
    allRecipients,
  };
}
