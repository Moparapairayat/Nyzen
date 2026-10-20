import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import {
  ActionButton,
  ChoiceChip,
  FormField,
  PageHeader,
  SectionLabel,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../ui';
import { getLocalPhoneContacts, type LocalPhoneContact } from '../../../lib/device/deviceContacts';
import { mfsApi } from '../api';
import { useTheme } from '../../../lib/hooks/useTheme';
import { TransferSteps } from '../../cross-border/components/TransferSteps';
import type { MfsDraft } from '../mfsCatalog';
import { MFS_PURPOSES, isUpiId, nationalNumber, walletCorridorFor, walletForNumber } from '../mfsCorridors';

type Check = { state: 'checking' | 'found' | 'missing' | 'unavailable'; name?: string } | null;

/** Send to a mobile wallet, step 1: which wallet, whose number, and what it's for. */
export function MfsRecipientScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const draft = (route.params?.draft ?? {}) as Partial<MfsDraft> & { country: string };
  const corridor = walletCorridorFor(draft.country);
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [walletId, setWalletId] = useState(draft.walletId ?? corridor?.wallets[0]?.id ?? '');
  const [pickedByUser, setPickedByUser] = useState(Boolean(draft.walletId));
  const [address, setAddress] = useState(draft.address ?? '');
  const [name, setName] = useState(draft.recipientName ?? '');
  const [purpose, setPurpose] = useState(draft.purpose ?? '');
  const [notify, setNotify] = useState(true);
  const [check, setCheck] = useState<Check>(null);
  const [contactsOpen, setContactsOpen] = useState(false);

  const wallet = corridor?.wallets.find((item) => item.id === walletId) ?? corridor?.wallets[0];
  const upi = wallet?.address === 'upi';
  const national = corridor && !upi ? nationalNumber(address, corridor.dialCode) : address.trim();
  const valid = Boolean(corridor && (upi ? isUpiId(address) : corridor.numberPattern.test(national)));
  const typedEnough = upi
    ? address.includes('@') && address.length > 4
    : national.length >= (corridor?.numberExample.replace(/\D/g, '').length ?? 10);

  // Where wallets are tied to mobile networks, the number tells us which wallet it is.
  const detected = corridor && !upi && valid ? walletForNumber(corridor, national) : null;
  useEffect(() => {
    if (detected && !pickedByUser && detected.id !== walletId) setWalletId(detected.id);
  }, [detected, pickedByUser, walletId]);

  // Ask the wallet whose account this is, once the number or UPI ID is complete.
  useEffect(() => {
    setCheck(null);
    if (!corridor || !wallet || !valid || !wallet.nameCheck) return undefined;
    let active = true;
    setCheck({ state: 'checking' });
    const timer = setTimeout(() => {
      mfsApi
        .verifyMfsAccount({ country: corridor.country, provider_id: wallet.id, account_number: national })
        .then((data: any) => {
          if (!active) return;
          const found = String(data?.status ?? data?.result ?? '').toLowerCase();
          const registered = String(data?.name ?? data?.account_name ?? '').trim();
          if (found === 'not_found' || found === 'missing') setCheck({ state: 'missing' });
          else if (registered) {
            setCheck({ state: 'found', name: registered });
            setName((previous) => previous || titleCase(registered));
          } else setCheck({ state: 'unavailable' });
        })
        .catch(() => {
          if (active) setCheck({ state: 'unavailable' });
        });
    }, 500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [corridor, wallet, valid, national]);

  if (!corridor || !wallet) {
    return (
      <SafeAreaView style={styles.safe}>
        <PageHeader title="Recipient" onBack={() => navigation.goBack()} />
        <ServiceNote tone="warning" style={styles.gap}>
          Sending to this country isn’t available right now.
        </ServiceNote>
      </SafeAreaView>
    );
  }

  const ready =
    valid &&
    check?.state !== 'checking' &&
    check?.state !== 'missing' &&
    (!corridor.needsPurpose || Boolean(purpose)) &&
    (Boolean(name.trim()) || check?.state === 'found');

  const handleContinue = () => {
    if (!ready) return;
    navigation.navigate('MfsAmountScreen', {
      draft: {
        country: corridor.country,
        walletId: wallet.id,
        address: national,
        recipientName: name.trim() || (check?.name ? titleCase(check.name) : undefined),
        verifiedName: check?.state === 'found' ? check.name : undefined,
        purpose: purpose || undefined,
        notifySms: !upi && notify,
      } satisfies MfsDraft,
    });
  };

  const pickContact = (contact: LocalPhoneContact) => {
    setAddress(nationalNumber(contact.phone, corridor.dialCode));
    if (!name.trim()) setName(contact.name);
    setContactsOpen(false);
  };

  return (
    <ServicePage
      title="Recipient"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={<ActionButton label="Continue" onPress={handleContinue} disabled={!ready} />}
    >
      <TransferSteps step={1} />

      <SectionLabel>Send to</SectionLabel>
      <View style={styles.wallets} accessibilityRole="radiogroup">
        {corridor.wallets.map((item) => {
          const selected = item.id === wallet.id;
          return (
            <Pressable
              key={item.id}
              style={({ pressed }) => [styles.wallet, selected && styles.walletOn, pressed && styles.pressed]}
              onPress={() => {
                setWalletId(item.id);
                setPickedByUser(true);
                if ((item.address === 'upi') !== upi) setAddress('');
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={item.name}
            >
              <WalletMark name={item.name} color={item.color} />
              <Text style={[styles.walletName, selected && styles.walletNameOn]} numberOfLines={1}>
                {item.name}
              </Text>
              {selected ? (
                <View style={styles.tick}>
                  <AppIcon name="check" size={10} color={colors.white} weight="bold" />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {detected && !pickedByUser ? <Text style={styles.detected}>Picked {detected.name} from the number.</Text> : null}

      <SectionLabel>{upi ? 'Their UPI ID' : `Their ${wallet.name} number`}</SectionLabel>
      {upi ? (
        <FormField
          label="UPI ID"
          icon="profile"
          placeholder="name@bank"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          value={address}
          onChangeText={(value) => setAddress(value.trim())}
          error={typedEnough && !valid ? 'A UPI ID looks like name@bank.' : null}
          right={valid ? <AppIcon name="checkCircle" size={18} color={colors.success} weight="fill" /> : undefined}
        />
      ) : (
        <View style={[styles.phoneField, valid && styles.phoneFieldOk, typedEnough && !valid && styles.phoneFieldError]}>
          <View style={styles.dial}>
            <Text style={styles.dialFlag}>{corridor.flag}</Text>
            <Text style={styles.dialCode}>+{corridor.dialCode}</Text>
          </View>
          <View style={styles.dialDivider} />
          <TextInput
            style={styles.phoneInput}
            value={address}
            onChangeText={setAddress}
            placeholder={corridor.numberExample}
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            autoComplete="tel"
            maxLength={18}
            accessibilityLabel={`${wallet.name} number`}
          />
          {valid ? <AppIcon name="checkCircle" size={20} color={colors.success} weight="fill" /> : null}
          <Pressable
            style={({ pressed }) => [styles.contacts, pressed && styles.pressed]}
            onPress={() => setContactsOpen(true)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Pick from contacts"
          >
            <AppIcon name="users" size={18} color={colors.primary} />
          </Pressable>
        </View>
      )}
      {!upi && typedEnough && !valid ? (
        <Text style={styles.error}>
          Enter a {corridor.name} mobile number, like {corridor.numberExample}.
        </Text>
      ) : null}

      {check ? (
        <View
          style={[
            styles.check,
            check.state === 'found' && styles.checkOk,
            check.state === 'missing' && styles.checkBad,
          ]}
        >
          {check.state === 'checking' ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <AppIcon
              name={check.state === 'found' ? 'checkCircle' : check.state === 'missing' ? 'warning' : 'info'}
              size={18}
              color={
                check.state === 'found' ? colors.success : check.state === 'missing' ? colors.danger : colors.muted
              }
              weight="fill"
            />
          )}
          <Text style={styles.checkText}>
            {check.state === 'checking'
              ? `Checking with ${wallet.name}…`
              : check.state === 'found'
                ? `Registered to ${check.name}`
                : check.state === 'missing'
                  ? `There’s no ${wallet.name} account on this ${upi ? 'UPI ID' : 'number'}.`
                  : `${wallet.name} couldn’t confirm the name. Double-check the ${upi ? 'UPI ID' : 'number'}.`}
          </Text>
        </View>
      ) : null}

      <SectionLabel>{check?.state === 'found' ? 'Their name (optional)' : 'Their name'}</SectionLabel>
      <FormField
        accessibilityLabel="Their name"
        icon="profile"
        placeholder="So you’ll know who it’s for"
        autoCapitalize="words"
        value={name}
        onChangeText={setName}
        maxLength={80}
      />

      {corridor.needsPurpose ? (
        <>
          <SectionLabel>What’s it for?</SectionLabel>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.purposeRow}
            contentContainerStyle={styles.purposes}
          >
            {MFS_PURPOSES.map((item) => (
              <ChoiceChip key={item} label={item} selected={purpose === item} onPress={() => setPurpose(item)} />
            ))}
          </ScrollView>
        </>
      ) : null}

      {!upi ? (
        <View style={styles.option}>
          <View style={styles.flex}>
            <Text style={styles.optionTitle}>Text them when it arrives</Text>
            <Text style={styles.optionMeta}>A free SMS with the amount and your name.</Text>
          </View>
          <Switch
            value={notify}
            onValueChange={setNotify}
            trackColor={{ true: colors.primary, false: colors.border }}
            thumbColor={colors.white}
            accessibilityLabel="Text them when it arrives"
          />
        </View>
      ) : null}

      <ContactsPicker
        visible={contactsOpen}
        dialCode={corridor.dialCode}
        pattern={corridor.numberPattern}
        onClose={() => setContactsOpen(false)}
        onPick={pickContact}
      />
    </ServicePage>
  );
}

const titleCase = (value: string) => value.toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());

/** A wallet's mark: its brand colour, solid, with the letter people know it by (bKash's "b"). */
function WalletMark({ name, color }: { name: string; color: string }) {
  const letter = name.toLowerCase().startsWith('bkash') ? 'b' : name.charAt(0).toUpperCase();
  return (
    <View style={[markStyles.mark, { backgroundColor: color }]}>
      <Text style={markStyles.letter}>{letter}</Text>
    </View>
  );
}

const markStyles = StyleSheet.create({
  mark: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    fontSize: 19,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    marginTop: -1,
  },
});

/** Contacts whose numbers could belong to this country, to search and pick from. */
function ContactsPicker({
  visible,
  dialCode,
  pattern,
  onClose,
  onPick,
}: {
  visible: boolean;
  dialCode: string;
  pattern: RegExp;
  onClose: () => void;
  onPick: (contact: LocalPhoneContact) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [contacts, setContacts] = useState<LocalPhoneContact[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'denied'>('loading');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!visible) return;
    setState('loading');
    void getLocalPhoneContacts({ forcePrompt: true, pageSize: 500 }).then((result) => {
      if (result.permission !== 'granted') {
        setState('denied');
        return;
      }
      setContacts(result.contacts.filter((contact) => pattern.test(nationalNumber(contact.phone, dialCode))));
      setState('ready');
    });
  }, [visible, dialCode, pattern]);

  const needle = query.trim().toLowerCase();
  const shown = contacts.filter(
    (contact) => !needle || contact.name.toLowerCase().includes(needle) || contact.phone.includes(needle),
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <PageHeader title="Contacts" onBack={onClose} />
        <View style={styles.modalBody}>
          <View style={styles.search}>
            <AppIcon name="search" size={18} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Name or number"
              placeholderTextColor={colors.muted}
              autoCorrect={false}
            />
          </View>
          {state === 'loading' ? (
            <ActivityIndicator style={styles.gap} color={colors.primary} />
          ) : state === 'denied' ? (
            <ServiceNote tone="warning" style={styles.gap}>
              Allow NyZen to see your contacts in your phone’s settings, or type the number instead.
            </ServiceNote>
          ) : (
            <FlatList
              data={shown}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={styles.empty}>No contacts with a +{dialCode} number.</Text>}
              renderItem={({ item }) => (
                <Pressable style={styles.contactRow} onPress={() => onPick(item)} accessibilityRole="button">
                  <View style={styles.contactAvatar}>
                    <Text style={styles.contactInitial}>{item.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.contactName}>{item.name}</Text>
                    <Text style={styles.contactPhone}>{item.phone}</Text>
                  </View>
                </Pressable>
              )}
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    gap: {
      marginTop: spacing.m,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    wallets: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    wallet: {
      flex: 1,
      minWidth: 0,
      alignItems: 'center',
      gap: 6,
      paddingTop: spacing.s + 4,
      paddingBottom: spacing.s + 2,
      paddingHorizontal: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    walletOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    walletName: {
      fontSize: 12.5,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    walletNameOn: {
      color: colors.text,
    },
    tick: {
      position: 'absolute',
      top: 6,
      right: 6,
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    detected: {
      marginTop: spacing.s,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    phoneField: {
      height: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingLeft: spacing.m - 2,
      paddingRight: 6,
      marginBottom: spacing.s,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    phoneFieldOk: {
      borderColor: colors.success,
    },
    phoneFieldError: {
      borderColor: colors.danger,
    },
    dial: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    dialDivider: {
      width: 1,
      height: 24,
      backgroundColor: colors.border,
    },
    dialFlag: {
      fontSize: 18,
    },
    dialCode: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    phoneInput: {
      flex: 1,
      height: '100%',
      fontSize: 16,
      fontFamily: fonts.bold,
      letterSpacing: 0.5,
      color: colors.text,
    },
    contacts: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 21,
      backgroundColor: colors.primarySoft,
    },
    error: {
      marginBottom: spacing.s,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    check: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    checkOk: {
      backgroundColor: 'rgba(21,128,61,0.10)',
    },
    checkBad: {
      backgroundColor: 'rgba(220,38,38,0.10)',
    },
    checkText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    // One line that scrolls sideways, running to the screen's edges.
    purposeRow: {
      marginHorizontal: -spacing.m,
      marginBottom: spacing.m,
    },
    purposes: {
      gap: spacing.s,
      paddingHorizontal: spacing.m,
    },
    option: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    optionTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    optionMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    modalBody: {
      flex: 1,
      paddingHorizontal: spacing.m,
    },
    search: {
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      marginBottom: spacing.s,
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
    empty: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    contactRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    contactAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    contactInitial: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    contactName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    contactPhone: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
