import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../auth/AuthProvider';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { ActionButton, PageHeader, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { type CurrencyCode, formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { haptics } from '../../../services/haptics';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { SUPPORTED_CURRENCIES, flagForCurrency } from '../accounts/accountKit';
import { EXPIRY_OPTIONS } from './linkKit';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const USES: Array<{ reusable: boolean; icon: AppIconName; title: string; body: string }> = [
  { reusable: false, icon: 'checkCircle', title: 'One payment', body: 'Closes after it is paid. Good for an invoice.' },
  { reusable: true, icon: 'users', title: 'Many payments', body: 'Stays open. Good for a shop, class or collection.' },
];

/** Make a link anyone can pay through: a set amount or their choice, a reason, and when it stops working. */
export function CreatePaymentLinkScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { session } = useAuth();
  const user = session?.user as any;
  const name =
    String(user?.name ?? '').trim() || [user?.firstname, user?.lastname].filter(Boolean).join(' ').trim() || 'You';

  const initialCurrency = String(route.params?.currency ?? getActiveCurrency()).toUpperCase() as CurrencyCode;
  const [fixed, setFixed] = useState(true);
  const [amountText, setAmountText] = useState(route.params?.amount ? String(route.params.amount) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(
    SUPPORTED_CURRENCIES.includes(initialCurrency) ? initialCurrency : 'USD',
  );
  const [note, setNote] = useState(String(route.params?.note ?? ''));
  const [reusable, setReusable] = useState(false);
  const [expiry, setExpiry] = useState<number | null>(7);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const amount = Number(amountText.replace(/,/g, ''));
  const amountOk = !fixed || (Number.isFinite(amount) && amount > 0);
  const canCreate = amountOk && note.trim().length > 0 && !saving;

  const create = async () => {
    if (!canCreate) return;
    setSaving(true);
    setError('');
    try {
      const response = await userService.createPaymentLink({
        amount: fixed ? amount : undefined,
        currency,
        note: note.trim(),
        reusable,
        expires_in_days: expiry ?? undefined,
      });
      haptics.success();
      void queryClient.invalidateQueries({ queryKey: ['payment-links'] });
      navigation.replace('PaymentLinkDetailsScreen', {
        link: response?.payment_link ?? response?.link ?? response?.data ?? response,
        justCreated: true,
      });
    } catch (err) {
      haptics.error();
      setError(extractApiErrorMessage(err, 'Could not create the link right now. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const pick = (fn: () => void) => () => {
    haptics.select();
    fn();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="New payment link" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <LinearGradient
            colors={['#01443D', '#007A6C', '#14A58E']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.preview}
          >
            <Text style={styles.previewEyebrow}>What they'll see</Text>
            <View style={styles.previewWho}>
              <UserAvatar user={user} name={name} size={36} />
              <Text style={styles.previewName} numberOfLines={1}>
                Pay {name}
              </Text>
            </View>
            <Text style={styles.previewAmount} numberOfLines={1} adjustsFontSizeToFit>
              {fixed
                ? amountOk
                  ? formatCurrencyAmount(amount, currency)
                  : formatCurrencyAmount(0, currency)
                : 'Any amount'}
            </Text>
            <Text style={styles.previewNote} numberOfLines={2}>
              {note.trim() || 'What it is for'}
            </Text>
            <View style={styles.previewUrl}>
              <AppIcon name="lock" size={12} color="rgba(255,255,255,0.8)" />
              <Text style={styles.previewUrlText}>nyzen.app/pay/…</Text>
            </View>
          </LinearGradient>

          <View style={styles.segment}>
            {[
              { on: true, label: 'Set amount' },
              { on: false, label: 'Payer chooses' },
            ].map((item) => {
              const active = fixed === item.on;
              return (
                <Pressable
                  key={item.label}
                  style={[styles.segmentItem, active && styles.segmentItemOn]}
                  onPress={pick(() => setFixed(item.on))}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {fixed ? (
            <View style={styles.amountBox}>
              <Text style={styles.amountCurrency}>{currency}</Text>
              <TextInput
                style={styles.amountInput}
                value={amountText}
                onChangeText={(text) => setAmountText(text.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))}
                placeholder="0.00"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                accessibilityLabel="Amount"
              />
            </View>
          ) : null}

          <View style={styles.chips}>
            {SUPPORTED_CURRENCIES.map((code) => {
              const on = currency === code;
              return (
                <Pressable
                  key={code}
                  style={[styles.chip, on && styles.chipOn]}
                  onPress={pick(() => setCurrency(code))}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={styles.chipFlag}>{flagForCurrency(code)}</Text>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{code}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>What's it for?</Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Logo design, June rent, Book club"
            placeholderTextColor={colors.muted}
            maxLength={60}
            accessibilityLabel="What it is for"
          />
          <Text style={styles.counter}>{note.length}/60</Text>

          <Text style={styles.label}>How many payments?</Text>
          <View style={styles.uses}>
            {USES.map((item) => {
              const on = reusable === item.reusable;
              return (
                <Pressable
                  key={item.title}
                  style={[styles.use, on && styles.useOn]}
                  onPress={pick(() => setReusable(item.reusable))}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <AppIcon name={item.icon} size={20} color={on ? colors.primary : colors.muted} />
                  <Text style={[styles.useTitle, on && styles.chipTextOn]}>{item.title}</Text>
                  <Text style={styles.useBody}>{item.body}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>Link works for</Text>
          <View style={styles.chips}>
            {EXPIRY_OPTIONS.map((item) => {
              const on = expiry === item.days;
              return (
                <Pressable
                  key={item.label}
                  style={[styles.chip, on && styles.chipOn]}
                  onPress={pick(() => setExpiry(item.days))}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {error ? (
            <View style={styles.error}>
              <AppIcon name="alertCircle" size={16} color={colors.danger} weight="fill" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <ActionButton label="Create link" loading={saving} disabled={!canCreate} onPress={() => void create()} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    preview: {
      marginTop: spacing.s,
      padding: spacing.m + 2,
      borderRadius: radius.xl,
      overflow: 'hidden',
    },
    previewEyebrow: {
      fontSize: 11,
      fontFamily: fonts.bold,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: 'rgba(255,255,255,0.7)',
    },
    previewWho: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    previewName: {
      flex: 1,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    previewAmount: {
      marginTop: spacing.s + 4,
      fontSize: 34,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    previewNote: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.85)',
    },
    previewUrl: {
      marginTop: spacing.m,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    previewUrlText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.9)',
    },
    segment: {
      marginTop: spacing.l,
      flexDirection: 'row',
      padding: 4,
      borderRadius: radius.max,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    segmentItem: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      borderRadius: radius.max,
    },
    segmentItemOn: {
      backgroundColor: colors.primary,
    },
    segmentText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    segmentTextOn: {
      color: '#FFFFFF',
    },
    amountBox: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    amountCurrency: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    amountInput: {
      flex: 1,
      paddingVertical: spacing.m,
      fontSize: 28,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    chips: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.max,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    chipOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    chipFlag: {
      fontSize: 14,
    },
    chipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    chipTextOn: {
      color: colors.primary,
    },
    label: {
      marginTop: spacing.l,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    input: {
      marginTop: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    counter: {
      marginTop: 4,
      alignSelf: 'flex-end',
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    uses: {
      marginTop: spacing.s,
      flexDirection: 'row',
      gap: spacing.s,
    },
    use: {
      flex: 1,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    useOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    useTitle: {
      marginTop: spacing.s,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    useBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    error: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
  });
