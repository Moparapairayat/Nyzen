import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency, getCurrencySymbol } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Contact = {
  name: string;
  phone: string;
  username?: string;
  identifier?: string;
};

const amountOptions = ['5', '10', '25', '50', '100', '200'];
const purposeOptions = ['Lunch', 'Bills', 'Rent', 'Split'];
const expiryOptions = [
  { label: '30 min', minutes: 30, hint: 'Urgent approval' },
  { label: '2 hours', minutes: 120, hint: 'Short window' },
  { label: '12 hours', minutes: 720, hint: 'Same day' },
  { label: '24 hours', minutes: 1440, hint: 'Best default' },
];

export function RequestMoneyAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const contact: Contact = route.params?.contact ?? { name: 'Contact', phone: '' };
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [expiryMinutes, setExpiryMinutes] = useState(1440);
  const [purpose, setPurpose] = useState('');
  const activeCurrency = getActiveCurrency();
  const currencySymbol = getCurrencySymbol(activeCurrency);
  const expiryLabel = useMemo(
    () => expiryOptions.find((option) => option.minutes === expiryMinutes)?.label ?? '24 hours',
    [expiryMinutes],
  );
  const identifier = String(contact.identifier ?? contact.phone ?? '').trim();
  const numericAmount = Number(amount);
  const isValidAmount = Number.isFinite(numericAmount) && numericAmount > 0;

  const handlePurposePress = (value: string) => {
    setPurpose(value);
    if (!note.trim() || purpose === value) {
      setNote(value);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Request Money" subtitle="Step 2 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroAvatar}>
              <Text style={styles.heroAvatarText}>{contact.name.split(' ').map((part) => part[0]).join('').slice(0, 2)}</Text>
            </View>
            <View style={styles.heroIdentity}>
              <Text style={styles.heroEyebrow}>REQUESTING FROM</Text>
              <Text style={styles.heroName}>{contact.name}</Text>
              <Text style={styles.heroIdentifier}>{identifier || contact.phone}</Text>
            </View>
          </View>
          <Text style={styles.heroSubtitle}>No money leaves any wallet until the payer approves this request.</Text>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Requested amount</Text>
          <View style={styles.amountInputWrap}>
            <Text style={styles.currencySymbol}>{currencySymbol}</Text>
            <TextInput
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={colors.muted}
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />
          </View>
          <Text style={styles.helperText}>Use a clean amount so the payer can approve it faster.</Text>
          <View style={styles.chipRow}>
            {amountOptions.map((value) => (
              <Chip
                key={value}
                label={formatCurrencyAmount(value, activeCurrency)}
                selected={amount === value}
                onPress={() => setAmount(value)}
              />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Purpose and note</Text>
          <Text style={styles.helperText}>Short reasons improve approval rate.</Text>
          <View style={styles.chipRow}>
            {purposeOptions.map((item) => (
              <Chip
                key={item}
                label={item}
                selected={purpose === item}
                onPress={() => handlePurposePress(item)}
              />
            ))}
          </View>
          <Input
            label="Request note"
            placeholder="Add context for the payer"
            value={note}
            onChangeText={setNote}
            multiline
            numberOfLines={3}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Expiry window</Text>
          <Text style={styles.helperText}>Shorter expiry works better for urgent collections.</Text>
          <View style={styles.expiryGrid}>
            {expiryOptions.map((option) => {
              const selected = expiryMinutes === option.minutes;
              return (
                <Pressable
                  key={option.minutes}
                  onPress={() => setExpiryMinutes(option.minutes)}
                  style={[styles.expiryCard, selected && styles.expiryCardActive]}
                >
                  <Text style={[styles.expiryCardLabel, selected && styles.expiryCardLabelActive]}>{option.label}</Text>
                  <Text style={[styles.expiryCardHint, selected && styles.expiryCardHintActive]}>{option.hint}</Text>
                  {selected ? <AppIcon ionicon="checkmark-circle" size={16} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Request preview</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Amount</Text>
            <Text style={styles.summaryValue}>{isValidAmount ? formatCurrencyAmount(numericAmount, activeCurrency as any) : '--'}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Charge</Text>
            <Text style={styles.summaryValue}>No charge</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Expiry</Text>
            <Text style={styles.summaryValue}>{expiryLabel}</Text>
          </View>
          <View style={styles.summaryRowNoBorder}>
            <Text style={styles.summaryLabel}>Payer</Text>
            <Text style={styles.summaryValue}>{contact.name}</Text>
          </View>
        </Card>

        <View style={styles.actionRow}>
          <Button
            label="Share QR"
            variant="secondary"
            disabled={!isValidAmount}
            style={styles.actionBtn}
            onPress={() =>
              navigation.navigate('MyQrCodeScreen', {
                flow: 'request_money',
                amount: numericAmount,
                note: note || purpose || '',
                contactName: contact.name,
              })
            }
          />
          <Button
            label="Review Request"
            disabled={!isValidAmount}
            style={styles.actionBtn}
            onPress={() =>
              navigation.navigate('RequestMoneyReviewScreen', {
                contact,
                amount,
                note,
                purpose,
                expiry: expiryLabel,
                expiry_minutes: expiryMinutes,
                currency: activeCurrency,
              })
            }
          />
        </View>
      </ScrollView>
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
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    heroAvatar: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    heroAvatarText: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.white,
    },
    heroIdentity: {
      flex: 1,
    },
    heroEyebrow: {
      fontFamily: fonts.bold,
      fontSize: 10,
      letterSpacing: 1.2,
      color: 'rgba(255,255,255,0.72)',
    },
    heroName: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroIdentifier: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.86)',
    },
    heroSubtitle: {
      marginTop: spacing.m,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.9)',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    amountInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 20,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
      ...shadows.soft,
    },
    currencySymbol: {
      fontFamily: fonts.bold,
      fontSize: 26,
      color: colors.text,
      marginRight: spacing.s,
    },
    amountInput: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 30,
      color: colors.text,
      paddingVertical: spacing.s,
    },
    helperText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    actionBtn: {
      flex: 1,
    },
    expiryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    expiryCard: {
      width: '47.5%',
      minHeight: 92,
      borderRadius: 18,
      padding: spacing.m,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      justifyContent: 'space-between',
    },
    expiryCardActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surface : colors.card,
    },
    expiryCardLabel: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    expiryCardLabelActive: {
      color: colors.primary,
    },
    expiryCardHint: {
      fontFamily: fonts.regular,
      fontSize: 11,
      lineHeight: 16,
      color: colors.body,
    },
    expiryCardHintActive: {
      color: colors.text,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryRowNoBorder: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingTop: spacing.s,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
  });
