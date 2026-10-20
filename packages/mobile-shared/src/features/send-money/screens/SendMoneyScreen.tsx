import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { CountryPickerModal } from '../../auth/components/CountryPickerModal';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { sendMoneyApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import { useTheme } from '../../../lib/hooks/useTheme';
import { useRecipientDirectory } from '../useRecipientDirectory';
import { RecipientSearchBar, RequestShortcuts } from '../components/RecipientSearch';
import { FavoriteBubble, RecipientEmpty, RecipientRow, RecipientSkeleton } from '../components/RecipientList';
import {
  type Contact,
  type InputMode,
  type ResolveTarget,
  type TabKey,
  buildUsernameIdentifier,
  digitsOnly,
  findCountryForPhone,
  flagOf,
  getExpectedDigitsForCountry,
  looksLikePhone,
  lookupCandidates,
  matchesQuery,
  mobileOf,
  normalizeUsernameInput,
  recipientTabs,
  sanitizePhone,
  usernameOf,
} from '../recipients';

type PickerPurpose = 'send' | 'request';

/**
 * Choosing who to pay and choosing who to ask are the same job, so Request Money
 * uses this screen too; `purpose` changes the words and where a choice leads.
 */
export function SendMoneyScreen({
  purpose = 'send',
  prefill,
  banner,
}: {
  purpose?: PickerPurpose;
  /** An amount, note and currency to carry to the next step, e.g. a share of a bill to split. */
  prefill?: { amount?: string; note?: string; currency?: string };
  /** Shown under the title, e.g. what is being split. */
  banner?: React.ReactNode;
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
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);

  const directory = useRecipientDirectory(asking);
  const {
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
  } = directory;
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);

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


  const handleToggleFavorite = async (contact: Contact) => {
    const identifier = usernameOf(contact) || mobileOf(contact);
    if (!identifier) return;
    try {
      setFavoriteBusyId(contact.id);
      await sendMoneyApi.setWalletRecipientFavorite({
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
    const lookup = lookupCandidates(target, country, availableCountries);
    if ('error' in lookup) {
      setLookupError(lookup.error);
      return;
    }
    const resolveCandidates = lookup.candidates;

    try {
      setLookupError(null);
      setResolvingId(contact ? contact.id : 'manual');

      let resolved: Awaited<ReturnType<typeof walletApi.resolveWalletRecipient>> | null = null;
      let lastError: unknown = null;

      for (const candidate of resolveCandidates) {
        try {
          resolved = await walletApi.resolveWalletRecipient(candidate);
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
          currency: prefill?.currency,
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

  const renderRecipientRow = (contact: Contact, index: number, list: Contact[]) => (
    <RecipientRow
      key={contact.id}
      contact={contact}
      verb={verb}
      last={index === list.length - 1}
      disabled={Boolean(resolvingId)}
      resolving={resolvingId === contact.id}
      favoriteBusy={favoriteBusyId === contact.id}
      onPress={() => void openAmount({ kind: 'contact', contact })}
      onToggleFavorite={() => void handleToggleFavorite(contact)}
    />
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

        {banner}

        <RecipientSearchBar
          inputRef={searchRef}
          query={query}
          onChangeQuery={(value) => {
            setQuery(value);
            setLookupError(null);
          }}
          onSubmit={submitSearch}
          country={
            searching && queryMode === 'mobile'
              ? {
                  flag: flagOf(country?.code),
                  dial: country?.dial_code ?? '',
                  loading: isLoadingCountries,
                  onPick: () => setCountryPickerVisible(true),
                }
              : undefined
          }
          onScan={asking ? undefined : () => navigation.navigate('ScanQrCodeScreen')}
        />

        {asking && !searching ? (
          <RequestShortcuts
            pendingLabel={
              pendingForYou.length === 0
                ? undefined
                : pendingForYou.length === 1
                  ? `${String(pendingForYou[0]?.requester?.display_name ?? '').trim() || 'Someone'} is asking you to pay`
                  : `${pendingForYou.length} people are asking you to pay`
            }
            onReviewPending={() => navigation.navigate('RequestMoneyHistoryScreen', { tab: 'received' })}
            onQr={() => navigation.navigate('MyQrCodeScreen', { flow: 'request_money' })}
            onLink={() => navigation.navigate('PaymentLinksScreen')}
          />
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
                {<RecipientEmpty icon="search" title={'No matches'} body={'Try a full ZenTag or mobile number.'} />}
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
              {favoriteRecipients.map((contact) => (
                <FavoriteBubble
                  key={contact.id}
                  contact={contact}
                  verb={verb}
                  disabled={Boolean(resolvingId)}
                  resolving={resolvingId === contact.id}
                  onPress={() => void openAmount({ kind: 'contact', contact })}
                />
              ))}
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
                ? <RecipientSkeleton />
                : listForActiveTab.length > 0
                  ? listForActiveTab.map(renderRecipientRow)
                  : activeTab === 'recent'
                    ? <RecipientEmpty icon="history" title={asking ? 'No one here yet' : 'No transfers yet'} body={asking
                          ? 'People you pay or ask will show up here.'
                          : 'People you send money to will show up here.'} />
                    : <RecipientEmpty icon="users" title={'No contacts yet'} body={`Search for a ZenTag or mobile number to ${asking ? 'ask' : 'send'}.`} />}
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

type ThemeColors = typeof import('../../../ui/theme').lightColors;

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
    rowPressed: {
      opacity: 0.7,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    rowMeta: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footnote: {
      marginTop: spacing.s + 4,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
