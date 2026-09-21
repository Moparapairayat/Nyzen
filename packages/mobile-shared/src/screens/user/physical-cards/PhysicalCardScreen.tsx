import React, { useMemo, useState } from 'react';
import { Dimensions, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { Button, Card, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { VirtualCardView } from '../virtual-cards/components/VirtualCardView';
import { useTheme } from '../../../hooks/useTheme';

type ShippingOption = 'standard' | 'express';

export function PhysicalCardScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const [shipping, setShipping] = useState<ShippingOption>('standard');
  const [nameOnCard, setNameOnCard] = useState('');
  const [fullName, setFullName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateRegion, setStateRegion] = useState('');
  const [postal, setPostal] = useState('');
  const [country, setCountry] = useState('');
  const screenWidth = Dimensions.get('window').width;
  const cardWidth = Math.min(screenWidth - spacing.m * 2, 320);
  const activeCurrency = getActiveCurrency();
  const previewPalette = 'deepGreen';

  const canContinue = useMemo(
    () =>
      Boolean(nameOnCard.trim()) &&
      Boolean(fullName.trim()) &&
      Boolean(address.trim()) &&
      Boolean(city.trim()) &&
      Boolean(country.trim()),
    [nameOnCard, fullName, address, city, country],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Plastic Card"
        subtitle="Order your plastic card"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Card Preview</Text>
          <View style={styles.previewWrap}>
            <VirtualCardView
              holderName={nameOnCard || 'Card Holder'}
              last4="4821"
              balance={formatCurrencyAmount(1250, activeCurrency)}
              validFrom="04/24"
              validThru="04/27"
              width={cardWidth}
              brand="VISA"
              palette={previewPalette}
            />
          </View>
          <View style={styles.noticeRow}>
            <AppIcon ionicon="shield-checkmark-outline" size={18} color={colors.success} />
            <Text style={styles.noticeText}>Linked to your virtual card balance for instant top-ups.</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Personalize</Text>
          <Text style={styles.sectionSubtitle}>Your physical card uses the default NyZen template.</Text>
          <Input label="Name on Card" placeholder="Name to print" value={nameOnCard} onChangeText={setNameOnCard} />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Delivery Address</Text>
          <Input label="Full Name" placeholder="Enter full name" value={fullName} onChangeText={setFullName} />
          <Input label="Address" placeholder="Street address" value={address} onChangeText={setAddress} />
          <View style={styles.inlineRow}>
            <View style={styles.inlineItem}>
              <Input label="City" placeholder="City" value={city} onChangeText={setCity} />
            </View>
            <View style={styles.inlineItem}>
              <Input label="State" placeholder="State" value={stateRegion} onChangeText={setStateRegion} />
            </View>
          </View>
          <View style={styles.inlineRow}>
            <View style={styles.inlineItem}>
              <Input
                label="Postal Code"
                placeholder="Zip code"
                keyboardType="numeric"
                value={postal}
                onChangeText={setPostal}
              />
            </View>
            <View style={styles.inlineItem}>
              <Input label="Country" placeholder="Country" value={country} onChangeText={setCountry} />
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Shipping</Text>
          <Pressable
            style={[styles.shippingOption, shipping === 'standard' && styles.shippingOptionActive]}
            onPress={() => setShipping('standard')}
          >
            <View>
              <Text style={styles.shippingTitle}>Standard Delivery</Text>
              <Text style={styles.shippingSubtitle}>5-7 business days</Text>
            </View>
            <Text style={styles.shippingPrice}>{formatCurrencyAmount(0, activeCurrency)}</Text>
          </Pressable>
          <Pressable
            style={[styles.shippingOption, shipping === 'express' && styles.shippingOptionActive]}
            onPress={() => setShipping('express')}
          >
            <View>
              <Text style={styles.shippingTitle}>Express Delivery</Text>
              <Text style={styles.shippingSubtitle}>2-3 business days</Text>
            </View>
            <Text style={styles.shippingPrice}>{formatCurrencyAmount(10, activeCurrency)}</Text>
          </Pressable>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Fees & Limits</Text>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Card issuance</Text>
            <Text style={styles.feeValue}>{formatCurrencyAmount(5, activeCurrency)}</Text>
          </View>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Monthly fee</Text>
            <Text style={styles.feeValue}>{formatCurrencyAmount(0, activeCurrency)}</Text>
          </View>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Replacement</Text>
            <Text style={styles.feeValue}>{formatCurrencyAmount(7, activeCurrency)}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>What you get</Text>
          <View style={styles.featureRow}>
            <AppIcon ionicon="checkmark-circle-outline" size={16} color={colors.success} />
            <Text style={styles.featureText}>Worldwide acceptance with Visa</Text>
          </View>
          <View style={styles.featureRow}>
            <AppIcon ionicon="checkmark-circle-outline" size={16} color={colors.success} />
            <Text style={styles.featureText}>Freeze or unfreeze anytime in the app</Text>
          </View>
          <View style={styles.featureRow}>
            <AppIcon ionicon="checkmark-circle-outline" size={16} color={colors.success} />
            <Text style={styles.featureText}>Instant top-ups from your wallet balance</Text>
          </View>
        </Card>

        <Button
          label="Review Order"
          onPress={() =>
            navigation.navigate('PhysicalCardReviewScreen', {
              shipping,
              nameOnCard,
              fullName,
              address,
              city,
              stateRegion,
              postal,
              country,
            })
          }
          disabled={!canContinue}
        />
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
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    sectionSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.m,
    },
    previewWrap: {
      alignItems: 'center',
      paddingVertical: spacing.s,
    },
    noticeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    noticeText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
    styleRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    styleCard: {
      flex: 1,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      padding: spacing.m,
      alignItems: 'center',
      backgroundColor: isDark ? colors.surface : colors.white,
      ...shadows.soft,
    },
    styleCardActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    styleSwatch: {
      width: 28,
      height: 28,
      borderRadius: 14,
      marginBottom: spacing.s,
    },
    styleName: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    inlineRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    inlineItem: {
      flex: 1,
    },
    shippingOption: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.white,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.s,
    },
    shippingOptionActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    shippingTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    shippingSubtitle: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    shippingPrice: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    feeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    feeLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    feeValue: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    featureText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
  });
