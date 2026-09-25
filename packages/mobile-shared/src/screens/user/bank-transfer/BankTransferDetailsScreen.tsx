import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  ChoiceChip,
  FormField,
  SectionLabel,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { type BankDraft, type RecipientType, useBankTransferCatalog } from './bankTransferCatalog';
import {
  ADDRESS_FIELDS,
  type CorridorField,
  OTHER_CORRIDOR,
  PURPOSES,
  SWIFT_FIELDS,
  arrivalLabel,
  cleanField,
  corridorFor,
} from './corridors';
import { TransferSteps } from './TransferSteps';

type Lookup = { bank: string; branch?: string } | null;
type NameCheck = { state: 'checking' | 'match' | 'close' | 'nomatch' | 'unavailable'; name?: string } | null;

/** Send to a bank, step 2: who gets it, their account as their country's banks know it, and the route. */
export function BankTransferDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const draft = route.params?.draft as BankDraft;
  const corridor = corridorFor(draft?.country) ?? OTHER_CORRIDOR;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useBankTransferCatalog();
  const saved = Boolean(draft?.savedId);

  const [currency, setCurrency] = useState(draft?.currency ?? corridor.currencies[0]);
  const [type, setType] = useState<RecipientType>(draft?.recipientType ?? 'person');
  const [name, setName] = useState(draft?.accountName ?? '');
  const [values, setValues] = useState<Record<string, string>>(draft?.fields ?? {});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [railCode, setRailCode] = useState(corridor.rails[0].code);
  const [purpose, setPurpose] = useState(draft?.purpose ?? '');
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [save, setSave] = useState(false);
  const [nickname, setNickname] = useState('');
  const [lookup, setLookup] = useState<Lookup>(draft?.bankName ? { bank: draft.bankName } : null);
  const [nameCheck, setNameCheck] = useState<NameCheck>(null);

  const rail = corridor.rails.find((item) => item.code === railCode) ?? corridor.rails[0];
  const swiftExtras: CorridorField[] = rail.swift
    ? [...(corridor.fields.some((field) => field.key === 'swift_code') ? [] : SWIFT_FIELDS), ...ADDRESS_FIELDS]
    : [];
  const fields = [...corridor.fields, ...swiftExtras];
  const errorOf = (field: CorridorField) => {
    const value = values[field.key] ?? '';
    if (!value) return field.optional ? null : 'Required';
    return field.validate?.(value) ?? null;
  };
  const fieldsOk = fields.every((field) => !errorOf(field));
  const nameOk = name.trim().length >= 2;
  const ready = nameOk && fieldsOk && (!corridor.needsPurpose || Boolean(purpose)) && nameCheck?.state !== 'checking';

  const setValue = (field: CorridorField, raw: string) => {
    setValues((previous) => ({ ...previous, [field.key]: cleanField(field, raw) }));
    if (field.identifiesBank) setLookup(null);
    setNameCheck(null);
  };

  // Once the bank-identifying field is right, find out which bank and branch it is.
  const idField = corridor.fields.find((field) => field.identifiesBank);
  const idValue = idField ? (values[idField.key] ?? '') : '';
  const idValid = Boolean(idField && idValue && !idField.validate?.(idValue));
  useEffect(() => {
    if (!idField || !idValid) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      userService
        .lookupBankDetails({ country: corridor.country, field: idField.key, value: idValue })
        .then((data: any) => {
          const bank = String(data?.bank?.name ?? data?.bank_name ?? '').trim();
          if (active && bank) {
            setLookup({ bank, branch: String(data?.bank?.branch ?? data?.branch ?? '').trim() || undefined });
          }
        })
        .catch(() => undefined);
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [corridor.country, idField, idValid, idValue]);

  // Where the country's banks confirm names, check the name against the account once both are in.
  const accountKey = corridor.fields.map((field) => values[field.key] ?? '').join('|');
  const accountOk = corridor.fields.every((field) => !errorOf(field));
  useEffect(() => {
    if (!corridor.nameCheck || !nameOk || !accountOk) return undefined;
    let active = true;
    setNameCheck({ state: 'checking' });
    const timer = setTimeout(() => {
      userService
        .verifyBankAccountName({
          country: corridor.country,
          account_name: name.trim(),
          recipient_type: type,
          details: Object.fromEntries(corridor.fields.map((field) => [field.key, values[field.key] ?? ''])),
        })
        .then((data: any) => {
          if (!active) return;
          const result = String(data?.result ?? data?.match ?? '').toLowerCase();
          const suggested = String(data?.name ?? data?.account_name ?? '').trim() || undefined;
          setNameCheck({
            state:
              result === 'match'
                ? 'match'
                : result === 'close'
                  ? 'close'
                  : result === 'no_match'
                    ? 'nomatch'
                    : 'unavailable',
            name: suggested,
          });
        })
        .catch(() => {
          if (active) setNameCheck({ state: 'unavailable' });
        });
    }, 600);
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // accountKey stands in for the field values the check reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [corridor.country, corridor.nameCheck, accountKey, accountOk, name, nameOk, type]);

  const bankSuggestions = catalog.banks.filter((bank) => bank.countryCode === corridor.country).slice(0, 6);

  const handleContinue = () => {
    if (!ready) return;
    navigation.navigate('BankTransferAmountScreen', {
      draft: {
        ...draft,
        country: corridor.country,
        currency,
        recipientType: type,
        accountName: name.trim(),
        fields: Object.fromEntries(
          fields.map((field) => [field.key, values[field.key] ?? '']).filter(([, value]) => value),
        ),
        bankName: lookup?.bank ?? values.bank_name ?? draft?.bankName,
        purpose: purpose || undefined,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
        save: !saved && save,
        nickname: !saved && save ? nickname.trim() || undefined : undefined,
      } satisfies BankDraft,
      rail,
    });
  };

  const renderField = (field: CorridorField) => {
    const value = values[field.key] ?? '';
    const error = touched[field.key] && value ? errorOf(field) : null;
    return (
      <View key={field.key}>
        <FormField
          label={field.optional ? `${field.label} (optional)` : field.label}
          placeholder={field.placeholder}
          value={field.format ? field.format(value) : value}
          onChangeText={(raw) => setValue(field, raw)}
          onBlur={() => setTouched((previous) => ({ ...previous, [field.key]: true }))}
          keyboardType={field.kind === 'digits' ? 'number-pad' : 'default'}
          autoCapitalize={field.kind === 'upper' ? 'characters' : 'words'}
          autoCorrect={false}
          maxLength={field.format ? field.maxLength + Math.ceil(field.maxLength / 2) : field.maxLength}
          hint={error ? undefined : field.hint}
          error={error}
          right={
            value && !errorOf(field) ? (
              <AppIcon name="checkCircle" size={18} color={colors.success} weight="fill" />
            ) : undefined
          }
        />
        {field.key === 'bank_name' && bankSuggestions.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestions}>
            {bankSuggestions.map((bank) => (
              <ChoiceChip
                key={bank.id}
                label={bank.name}
                selected={value === bank.name}
                onPress={() => setValue(field, bank.name)}
              />
            ))}
          </ScrollView>
        ) : null}
        {field.identifiesBank && lookup ? (
          <View style={styles.found}>
            <AppIcon name="bankAccount" size={16} color={colors.primary} />
            <Text style={styles.foundText} numberOfLines={1}>
              {lookup.bank}
              {lookup.branch ? ` · ${lookup.branch}` : ''}
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  const checkTitle =
    nameCheck?.state === 'checking'
      ? 'Checking the name with their bank…'
      : nameCheck?.state === 'match'
        ? 'Name matches the account'
        : nameCheck?.state === 'close'
          ? `Close match: the bank has “${nameCheck.name}”`
          : nameCheck?.state === 'nomatch'
            ? 'This name doesn’t match the account'
            : 'Their bank couldn’t confirm the name';

  return (
    <ServicePage
      title="Recipient"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={<ActionButton label="Continue" onPress={handleContinue} disabled={!ready} />}
    >
      <TransferSteps step={2} />

      <View style={styles.country}>
        <Text style={styles.countryFlag}>{corridor.flag}</Text>
        <View style={styles.flex}>
          <Text style={styles.countryName} numberOfLines={1}>
            {corridor.name}
          </Text>
          <Text style={styles.countryMeta}>They’ll get {currency}</Text>
        </View>
        {corridor.currencies.length > 1 ? (
          <View style={styles.currencySwitch}>
            {corridor.currencies.map((code) => (
              <Pressable
                key={code}
                style={[styles.currencyOption, currency === code && styles.currencyOptionOn]}
                onPress={() => setCurrency(code)}
                accessibilityRole="radio"
                accessibilityState={{ selected: currency === code }}
                accessibilityLabel={`Pay out in ${code}`}
              >
                <Text style={[styles.currencyText, currency === code && styles.currencyTextOn]}>{code}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.segment}>
        {(['person', 'business'] as RecipientType[]).map((option) => (
          <Pressable
            key={option}
            style={[styles.segmentItem, type === option && styles.segmentOn]}
            onPress={() => setType(option)}
            accessibilityRole="radio"
            accessibilityState={{ selected: type === option }}
          >
            <Text style={[styles.segmentText, type === option && styles.segmentTextOn]}>
              {option === 'person' ? 'A person' : 'A business'}
            </Text>
          </Pressable>
        ))}
      </View>

      <FormField
        label={type === 'person' ? 'Their full name' : 'Business name'}
        icon="profile"
        placeholder={type === 'person' ? 'As it appears on their account' : 'As registered with the bank'}
        autoCapitalize="words"
        value={name}
        onChangeText={(value) => {
          setName(value);
          setNameCheck(null);
        }}
        maxLength={80}
      />

      {saved ? (
        <View style={styles.savedCard}>
          <AppIcon name="bookmark" size={16} color={colors.primary} weight="fill" />
          <Text style={styles.savedText}>Saved recipient. Check the details are still right.</Text>
        </View>
      ) : null}

      {corridor.fields.map(renderField)}

      {nameCheck ? (
        <View
          style={[
            styles.check,
            nameCheck.state === 'match' && styles.checkOk,
            (nameCheck.state === 'close' || nameCheck.state === 'nomatch') && styles.checkWarn,
          ]}
        >
          {nameCheck.state === 'checking' ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <AppIcon
              name={
                nameCheck.state === 'match' ? 'checkCircle' : nameCheck.state === 'unavailable' ? 'info' : 'warning'
              }
              size={18}
              color={
                nameCheck.state === 'match'
                  ? colors.success
                  : nameCheck.state === 'unavailable'
                    ? colors.muted
                    : colors.warning
              }
              weight="fill"
            />
          )}
          <View style={styles.flex}>
            <Text style={styles.checkTitle}>{checkTitle}</Text>
            {nameCheck.state === 'nomatch' ? (
              <Text style={styles.checkBody}>
                Check with them before sending. Money sent to the wrong account may not come back.
              </Text>
            ) : null}
            {nameCheck.state === 'close' && nameCheck.name ? (
              <Pressable onPress={() => setName(nameCheck.name ?? name)} accessibilityRole="button">
                <Text style={styles.checkAction}>Use “{nameCheck.name}”</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <SectionLabel>How should it arrive?</SectionLabel>
      <View style={styles.rails}>
        {corridor.rails.map((item) => {
          const selected = item.code === rail.code;
          return (
            <Pressable
              key={item.code}
              style={({ pressed }) => [styles.rail, selected && styles.railOn, pressed && styles.pressed]}
              onPress={() => setRailCode(item.code)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${item.label}, ${item.speed}`}
            >
              <View style={styles.flex}>
                <View style={styles.railHead}>
                  <Text style={styles.railName}>{item.label}</Text>
                  <Text style={styles.railWhen}>Arrives {arrivalLabel(item.days)}</Text>
                </View>
                <Text style={styles.railMeta}>
                  {item.speed} · {item.note}
                </Text>
              </View>
              <View style={[styles.radio, selected && styles.radioOn]}>
                {selected ? <AppIcon name="check" size={13} color={colors.white} weight="bold" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {swiftExtras.length ? (
        <>
          <SectionLabel>For SWIFT</SectionLabel>
          {swiftExtras.map(renderField)}
        </>
      ) : null}

      {corridor.needsPurpose ? (
        <>
          <SectionLabel>What’s it for?</SectionLabel>
          <Text style={styles.purposeHint}>
            {corridor.name === 'Another country' ? 'SWIFT' : `${corridor.name}’s`} rules ask for this.
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.purposes}>
            {PURPOSES.map((item) => (
              <ChoiceChip key={item} label={item} selected={purpose === item} onPress={() => setPurpose(item)} />
            ))}
          </ScrollView>
        </>
      ) : null}

      {extrasOpen ? (
        <>
          <FormField
            label="Reference"
            icon="file"
            placeholder="Shows on their statement"
            value={reference}
            onChangeText={setReference}
            maxLength={35}
          />
          <FormField
            label="Note"
            icon="chat"
            placeholder="Only you see this"
            value={note}
            onChangeText={setNote}
            maxLength={140}
          />
        </>
      ) : (
        <Pressable style={styles.addExtras} onPress={() => setExtrasOpen(true)} accessibilityRole="button">
          <AppIcon name="addMoney" size={15} color={colors.primary} />
          <Text style={styles.addExtrasText}>Add a reference or note</Text>
        </Pressable>
      )}

      {saved ? null : (
        <View style={styles.saveCard}>
          <View style={styles.saveRow}>
            <View style={styles.flex}>
              <Text style={styles.saveTitle}>Save this recipient</Text>
              <Text style={styles.saveMeta}>Send to them again in one tap.</Text>
            </View>
            <Switch
              value={save}
              onValueChange={setSave}
              trackColor={{ true: colors.primary, false: colors.border }}
              thumbColor={colors.white}
              accessibilityLabel="Save this recipient"
            />
          </View>
          {save ? (
            <FormField
              label="Nickname"
              icon="bookmark"
              placeholder="e.g. Mum’s savings"
              value={nickname}
              onChangeText={setNickname}
              maxLength={40}
            />
          ) : null}
        </View>
      )}
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    country: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m - 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    countryFlag: {
      fontSize: 34,
    },
    countryName: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    countryMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    chips: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    segment: {
      marginTop: spacing.m,
      marginBottom: spacing.m,
      flexDirection: 'row',
      padding: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    segmentItem: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
    },
    segmentOn: {
      backgroundColor: colors.surface,
    },
    segmentText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    segmentTextOn: {
      color: colors.text,
    },
    savedCard: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    savedText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    suggestions: {
      gap: spacing.s,
      marginTop: -spacing.s,
      marginBottom: spacing.m,
    },
    found: {
      marginTop: -spacing.s,
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s,
      borderRadius: radius.m,
      backgroundColor: colors.primarySoft,
    },
    foundText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    check: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    checkOk: {
      backgroundColor: 'rgba(21,128,61,0.10)',
    },
    checkWarn: {
      backgroundColor: 'rgba(251,191,36,0.16)',
    },
    checkTitle: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    checkBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    checkAction: {
      marginTop: 6,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    rails: {
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    rail: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    railOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    railHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    railName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    railWhen: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    railMeta: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    radioOn: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    purposeHint: {
      marginTop: -spacing.xs,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    purposes: {
      gap: spacing.s,
      paddingTop: spacing.s + 2,
      paddingBottom: spacing.m,
    },
    currencySwitch: {
      flexDirection: 'row',
      padding: 3,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    currencyOption: {
      paddingHorizontal: spacing.s + 2,
      paddingVertical: 6,
      borderRadius: radius.m - 3,
    },
    currencyOptionOn: {
      backgroundColor: colors.primary,
    },
    currencyText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    currencyTextOn: {
      color: colors.white,
    },
    addExtras: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: spacing.xs,
      marginBottom: spacing.m,
    },
    addExtrasText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    saveCard: {
      marginBottom: spacing.m,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      gap: spacing.s + 4,
    },
    saveRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    saveTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    saveMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
