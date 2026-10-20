import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { HeaderIconButton, PageHeader, UserAvatar, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import {
  type CurrencyCode,
  formatCurrencyAmount,
  getCurrencySnapshot,
  getCurrencySymbol,
  subscribeCurrency,
} from '../../../lib/money/currencyStore';
import {
  CURRENCY_NAMES,
  DEFAULT_EXPIRY_MINUTES,
  EXPIRY_OPTIONS,
  REQUEST_CURRENCIES,
  type RequestContact,
  expiryLabel,
  firstName,
  flagForCurrency,
  quickAmounts,
} from '../requestKit';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;

type Sheet = 'currency' | 'expiry' | null;

/** How much to ask for, in which currency, with a note and how long it stays open. */
export function RequestMoneyAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = useSyncExternalStore(subscribeCurrency, getCurrencySnapshot, getCurrencySnapshot);

  const contact: RequestContact = route.params?.contact ?? { name: 'Contact', phone: '' };
  const identifier = String(contact.identifier ?? contact.phone ?? '').trim();

  // A split asks in the currency the spend was in.
  const askedCurrency = String(route.params?.currency ?? '').toUpperCase() as CurrencyCode;
  const [currency, setCurrency] = useState<CurrencyCode>(
    REQUEST_CURRENCIES.includes(askedCurrency)
      ? askedCurrency
      : REQUEST_CURRENCIES.includes(activeCurrency)
        ? activeCurrency
        : 'USD',
  );
  const [amountInput, setAmountInput] = useState(String(route.params?.amount ?? '').trim());
  const [note, setNote] = useState(String(route.params?.note ?? '').trim());
  const [noteOpen, setNoteOpen] = useState(Boolean(route.params?.note));
  const [expiryMinutes, setExpiryMinutes] = useState(DEFAULT_EXPIRY_MINUTES);
  const [sheet, setSheet] = useState<Sheet>(null);

  const amountValue = Number(amountInput) || 0;
  const canContinue = amountValue > 0 && Boolean(identifier);
  const symbol = getCurrencySymbol(currency);

  const pressKey = (key: (typeof KEYS)[number]) => {
    haptics.select();
    setAmountInput((value) => {
      if (key === 'back') return value.slice(0, -1);
      if (key === '.') return value.includes('.') ? value : `${value || '0'}.`;
      const [whole, fraction] = value.split('.');
      if (fraction !== undefined && fraction.length >= 2) return value;
      if (fraction === undefined && whole.length >= 9) return value;
      if (value === '0') return key;
      return value + key;
    });
  };

  const onContinue = () => {
    if (!canContinue) return;
    navigation.navigate('RequestMoneyReviewScreen', {
      contact,
      amount: amountValue.toFixed(2),
      note: note.trim(),
      expiry: expiryLabel(expiryMinutes),
      expiry_minutes: expiryMinutes,
      currency,
    });
  };

  const shareAsQr = () =>
    navigation.navigate('MyQrCodeScreen', {
      flow: 'request_money',
      amount: amountValue > 0 ? amountValue : undefined,
      note: note.trim(),
      contactName: contact.name,
    });

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Request Money"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <HeaderIconButton
            icon="history"
            label="Your requests"
            onPress={() => navigation.navigate('RequestMoneyHistoryScreen')}
          />
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.personCard}>
          <UserAvatar
            user={{ avatar: contact.avatar_url }}
            name={contact.name}
            size={48}
            imageSize={48}
            preferInitials
          />
          <View style={styles.personText}>
            <Text style={styles.personLabel}>Asking</Text>
            <View style={styles.personNameRow}>
              <Text style={styles.personName} numberOfLines={1}>
                {contact.name}
              </Text>
              {contact.is_verified ? (
                <AppIcon name="shieldCheck" size={16} color={colors.success} weight="fill" />
              ) : null}
            </View>
            {identifier ? (
              <Text style={styles.personId} numberOfLines={1}>
                {identifier}
              </Text>
            ) : null}
          </View>
          <Pressable
            style={styles.changeButton}
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('RequestMoneyScreen'))}
            accessibilityRole="button"
            accessibilityLabel="Ask someone else"
          >
            <AppIcon name="edit" size={14} color={colors.text} weight="regular" />
            <Text style={styles.changeText}>Change</Text>
          </Pressable>
        </View>

        <Text style={styles.enterLabel}>How much are you asking for?</Text>
        <Text
          style={[styles.amountText, !amountInput && styles.amountPlaceholder]}
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityLabel={`Amount ${amountInput || '0'} ${currency}`}
        >
          {symbol}
          {amountInput || '0'}
        </Text>

        <Pressable
          style={({ pressed }) => [styles.currencyChip, pressed && styles.pressed]}
          onPress={() => setSheet('currency')}
          accessibilityRole="button"
          accessibilityLabel={`Asking in ${CURRENCY_NAMES[currency] ?? currency}. Change`}
        >
          <Text style={styles.currencyFlag}>{flagForCurrency(currency)}</Text>
          <Text style={styles.currencyCode}>{currency}</Text>
          <AppIcon name="chevronDown" size={12} color={colors.muted} weight="bold" />
        </Pressable>

        <View style={styles.quickRow}>
          {quickAmounts(currency).map((value) => {
            const selected = amountValue === value;
            return (
              <Pressable
                key={value}
                style={[styles.quickChip, selected && styles.quickChipOn]}
                onPress={() => {
                  haptics.select();
                  setAmountInput(String(value));
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.quickText, selected && styles.quickTextOn]}>
                  {formatCurrencyAmount(value, currency).replace(/\.00$/, '')}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {noteOpen ? (
          <View style={styles.noteBox}>
            <AppIcon name="edit" size={16} color={colors.muted} weight="regular" />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={`What's it for? ${firstName(contact.name)} will see this`}
              placeholderTextColor={colors.muted}
              style={styles.noteInput}
              maxLength={200}
              autoFocus={!note}
            />
          </View>
        ) : null}

        <View style={styles.optionRow}>
          {noteOpen ? null : (
            <Pressable
              style={({ pressed }) => [styles.optionPill, pressed && styles.pressed]}
              onPress={() => setNoteOpen(true)}
              accessibilityRole="button"
            >
              <AppIcon name="edit" size={14} color={colors.primary} weight="bold" />
              <Text style={styles.optionText}>Add a note</Text>
            </Pressable>
          )}
          <Pressable
            style={({ pressed }) => [styles.optionPill, pressed && styles.pressed]}
            onPress={() => setSheet('expiry')}
            accessibilityRole="button"
            accessibilityLabel={`Expires in ${expiryLabel(expiryMinutes)}. Change`}
          >
            <AppIcon name="timer" size={14} color={colors.primary} weight="bold" />
            <Text style={styles.optionText}>Expires in {expiryLabel(expiryMinutes)}</Text>
          </Pressable>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            !canContinue && styles.primaryOff,
            pressed && canContinue && styles.pressed,
          ]}
          onPress={() => {
            haptics.tap();
            onContinue();
          }}
          disabled={!canContinue}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canContinue }}
        >
          <Text style={styles.primaryText}>
            {amountValue > 0 ? `Request ${formatCurrencyAmount(amountValue, currency)}` : 'Request'}
          </Text>
        </Pressable>

        <Pressable style={styles.qrLink} onPress={shareAsQr} accessibilityRole="button" hitSlop={8}>
          <AppIcon name="qr" size={15} color={colors.primary} />
          <Text style={styles.qrLinkText}>Or show it as a QR code</Text>
        </Pressable>

        <View style={styles.keypad}>
          {KEYS.map((key) => (
            <Pressable
              key={key}
              style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
              onPress={() => pressKey(key)}
              accessibilityRole="button"
              accessibilityLabel={key === 'back' ? 'Delete' : key}
            >
              {key === 'back' ? (
                <AppIcon name="backspace" size={24} color={colors.text} weight="regular" />
              ) : (
                <Text style={styles.keyText}>{key === '.' ? '·' : key}</Text>
              )}
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <Modal
        visible={sheet !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSheet(null)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setSheet(null)} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            {sheet === 'currency' ? (
              <>
                <Text style={styles.sheetTitle}>Ask in</Text>
                {REQUEST_CURRENCIES.map((code) => {
                  const selected = code === currency;
                  return (
                    <Pressable
                      key={code}
                      style={[styles.sheetRow, selected && styles.sheetRowSelected]}
                      onPress={() => {
                        haptics.select();
                        setCurrency(code);
                        setSheet(null);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text style={styles.sheetFlag}>{flagForCurrency(code)}</Text>
                      <View style={styles.sheetText}>
                        <Text style={styles.sheetName}>{CURRENCY_NAMES[code]}</Text>
                        <Text style={styles.sheetSub}>{code}</Text>
                      </View>
                      {selected ? <AppIcon name="checkCircle" size={22} color={colors.primary} weight="fill" /> : null}
                    </Pressable>
                  );
                })}
              </>
            ) : (
              <>
                <Text style={styles.sheetTitle}>Request expires in</Text>
                <Text style={styles.sheetBody}>
                  If {firstName(contact.name)} doesn't answer by then, the request closes on its own.
                </Text>
                {EXPIRY_OPTIONS.map((option) => {
                  const selected = option.minutes === expiryMinutes;
                  return (
                    <Pressable
                      key={option.minutes}
                      style={[styles.sheetRow, selected && styles.sheetRowSelected]}
                      onPress={() => {
                        haptics.select();
                        setExpiryMinutes(option.minutes);
                        setSheet(null);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <View style={styles.sheetIcon}>
                        <AppIcon name="timer" size={18} color={colors.primary} />
                      </View>
                      <Text style={[styles.sheetName, styles.sheetText]}>{option.short}</Text>
                      {selected ? <AppIcon name="checkCircle" size={22} color={colors.primary} weight="fill" /> : null}
                    </Pressable>
                  );
                })}
              </>
            )}
          </View>
        </View>
      </Modal>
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
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    personCard: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    personText: {
      flex: 1,
    },
    personLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    personNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    personName: {
      flexShrink: 1,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    personId: {
      marginTop: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    changeButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s + 2,
      height: 32,
      borderRadius: radius.m,
      backgroundColor: colors.surfaceAlt,
    },
    changeText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    enterLabel: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    amountText: {
      marginTop: 2,
      textAlign: 'center',
      fontSize: 48,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    amountPlaceholder: {
      color: colors.muted,
    },
    currencyChip: {
      alignSelf: 'center',
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 32,
      paddingHorizontal: spacing.s + 4,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    currencyFlag: {
      fontSize: 15,
    },
    currencyCode: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    quickRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.s,
    },
    quickChip: {
      flex: 1,
      maxWidth: 88,
      height: 38,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    quickChipOn: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    quickText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    quickTextOn: {
      color: colors.primary,
    },
    noteBox: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      height: 46,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    noteInput: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
      paddingVertical: 0,
    },
    optionRow: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      justifyContent: 'center',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    optionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 34,
      paddingHorizontal: spacing.s + 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    optionText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    primaryButton: {
      marginTop: spacing.m,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryOff: {
      opacity: 0.45,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    qrLink: {
      alignSelf: 'center',
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    qrLinkText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    // Three keys a row on any width: fixed thirds with the slack spread between them.
    keypad: {
      marginTop: spacing.m,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: spacing.s,
    },
    key: {
      width: '31.5%',
      height: 54,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    keyPressed: {
      backgroundColor: colors.primarySoft,
    },
    keyText: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
      paddingBottom: spacing.xl,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    sheetTitle: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
      marginBottom: spacing.s + 4,
    },
    sheetBody: {
      marginTop: -spacing.s,
      marginBottom: spacing.s + 4,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m - 4,
      borderRadius: radius.l,
      marginBottom: spacing.xs,
    },
    sheetRowSelected: {
      backgroundColor: colors.primarySoft,
    },
    sheetFlag: {
      fontSize: 26,
    },
    sheetIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    sheetText: {
      flex: 1,
    },
    sheetName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetSub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
