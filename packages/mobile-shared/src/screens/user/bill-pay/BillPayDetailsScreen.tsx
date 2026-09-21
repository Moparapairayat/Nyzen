import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  ChoiceChip,
  FormField,
  ProviderMark,
  SectionLabel,
  ServiceNote,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { type BillDraft, maskAccount, recentBillingMonths, useBillPayCatalog } from './billPayCatalog';

/** Pay bills, step 2: which company, and the account the bill is for. */
export function BillPayDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const draft = (route.params?.draft ?? { categoryId: '' }) as BillDraft;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useBillPayCatalog();
  const category = catalog.categories.find((item) => item.id === draft.categoryId) ?? null;
  const billers = catalog.billersByCategory[draft.categoryId] ?? [];
  const months = useMemo(() => recentBillingMonths(), []);

  const [billerId, setBillerId] = useState(draft.billerId ?? '');
  const [account, setAccount] = useState(draft.accountNumber ?? '');
  const [customerName, setCustomerName] = useState(draft.customerName ?? '');
  const [billingMonth, setBillingMonth] = useState(draft.billingMonth ?? months[0].value);

  // One biller in the category: there's nothing to choose.
  useEffect(() => {
    if (!billerId && billers.length === 1) setBillerId(billers[0].id);
  }, [billerId, billers]);

  const biller = billers.find((item) => item.id === billerId) ?? null;
  // Saved accounts with this biller, to fill in with one tap.
  const knownAccounts = useMemo(
    () =>
      catalog.savedBillers
        .filter((saved) => saved.billerId === billerId)
        .map((saved) => saved.accountNumber)
        .slice(0, 4),
    [billerId, catalog.savedBillers],
  );
  const ready = Boolean(biller && category && account.trim().length >= 3);

  const handleContinue = () => {
    if (!ready || !biller || !category) return;
    navigation.navigate('BillPayAmountScreen', {
      categoryId: category.id,
      categoryName: category.name,
      billerId: biller.id,
      billerName: biller.name,
      billerLogo: biller.logoUrl,
      accountLabel: biller.accountLabel,
      accountNumber: account.trim(),
      customerName: biller.supportsCustomerName ? customerName.trim() || undefined : undefined,
      billingMonth: biller.supportsBillingMonth ? billingMonth : undefined,
      minAmount: biller.minAmount,
      maxAmount: biller.maxAmount,
      feeBdt: biller.feeBdt,
      amount: draft.amount,
    });
  };

  return (
    <ServicePage
      title={category ? `${category.name} bill` : 'Pay a bill'}
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={<ActionButton label="Continue" onPress={handleContinue} disabled={!ready} />}
    >
      {draft.billerId && biller ? (
        // Chosen already, from the list or a saved biller: just show it.
        <View style={styles.chosen}>
          <ProviderMark name={biller.name} imageUrl={biller.logoUrl} size={48} />
          <View style={styles.billerText}>
            <Text style={styles.chosenName} numberOfLines={1}>
              {biller.name}
            </Text>
            <Text style={styles.billerMeta} numberOfLines={1}>
              {[category?.name, biller.settlementEta].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
      ) : (
        <>
          <SectionLabel style={styles.firstLabel}>Who's the bill from?</SectionLabel>
          <View style={styles.billers}>
            {billers.map((item) => {
              const selected = item.id === billerId;
              return (
                <Pressable
                  key={item.id}
                  style={({ pressed }) => [styles.biller, selected && styles.billerOn, pressed && styles.pressed]}
                  onPress={() => setBillerId(item.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={item.name}
                >
                  <ProviderMark name={item.name} imageUrl={item.logoUrl} size={42} />
                  <View style={styles.billerText}>
                    <Text style={styles.billerName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.settlementEta ? (
                      <Text style={styles.billerMeta} numberOfLines={1}>
                        {item.settlementEta}
                      </Text>
                    ) : null}
                  </View>
                  <View style={[styles.radio, selected && styles.radioOn]}>
                    {selected ? <AppIcon name="check" size={13} color={colors.white} weight="bold" /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {!catalog.isLoading && !billers.length ? (
            <ServiceNote tone="warning">No billers are available in this category right now.</ServiceNote>
          ) : null}
        </>
      )}

      {biller ? (
        <>
          <SectionLabel>Your account</SectionLabel>
          {knownAccounts.length ? (
            <View style={[styles.chips, styles.knownAccounts]}>
              {knownAccounts.map((value) => (
                <ChoiceChip
                  key={value}
                  label={maskAccount(value)}
                  selected={account.trim() === value}
                  onPress={() => setAccount(value)}
                />
              ))}
            </View>
          ) : null}
          <FormField
            label={biller.accountLabel}
            icon="file"
            placeholder={biller.accountPlaceholder || `Enter your ${biller.accountLabel.toLowerCase()}`}
            autoCapitalize="characters"
            autoCorrect={false}
            value={account}
            onChangeText={setAccount}
            hint={biller.fieldHint || undefined}
            maxLength={40}
          />
          {biller.supportsCustomerName ? (
            <FormField
              label="Name on the bill"
              icon="profile"
              placeholder="Optional"
              autoCapitalize="words"
              value={customerName}
              onChangeText={setCustomerName}
              maxLength={80}
            />
          ) : null}
          {biller.supportsBillingMonth ? (
            <>
              <Text style={styles.fieldLabel}>Billing month</Text>
              <View style={styles.chips}>
                {months.map((month) => (
                  <ChoiceChip
                    key={month.value}
                    label={month.label}
                    selected={billingMonth === month.value}
                    onPress={() => setBillingMonth(month.value)}
                  />
                ))}
              </View>
            </>
          ) : null}
        </>
      ) : null}
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    firstLabel: {
      marginTop: -spacing.xs,
    },
    billers: {
      gap: spacing.s,
    },
    biller: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    chosen: {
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
    chosenName: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    billerOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    billerText: {
      flex: 1,
    },
    billerName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    billerMeta: {
      marginTop: 2,
      fontSize: 12,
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
    fieldLabel: {
      marginBottom: 6,
      marginLeft: 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    knownAccounts: {
      marginBottom: spacing.s + 4,
    },
  });
