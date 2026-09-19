import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, Select, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage, extractList } from '../../../services/ui/helpers';
import {
  brandGradient,
  deriveGiftAmountOptions,
  giftModes,
  giftOccasions,
  GiftCatalogCountry,
  GiftFlowPayload,
  GiftMode,
  GiftProduct,
  normalizeAmount,
} from './types';

function mapCountries(data: any): GiftCatalogCountry[] {
  return extractList<any>(data, 'countries').map((country) => ({
    id: String(country.id ?? country.code ?? ''),
    code: String(country.code ?? country.id ?? '').toUpperCase(),
    name: String(country.name ?? 'Country'),
    currency_code: String(country.currency_code ?? '').toUpperCase(),
    currency_name: String(country.currency_name ?? ''),
    flag_url: country.flag_url ?? null,
  }));
}

function mapProducts(data: any): GiftProduct[] {
  return extractList<any>(data, 'gift_cards').map((product) => ({
    product_id: Number(product.product_id ?? 0),
    name: String(product.name ?? 'Gift Card'),
    brand_id: Number(product.brand_id ?? 0),
    brand_name: String(product.brand_name ?? product.name ?? 'Gift Card'),
    category_name: String(product.category_name ?? 'Gift Card'),
    country_code: String(product.country_code ?? '').toUpperCase(),
    country_name: String(product.country_name ?? ''),
    logo_url: product.logo_url ?? null,
    sender_currency_code: String(product.sender_currency_code ?? '').toUpperCase(),
    recipient_currency_code: String(product.recipient_currency_code ?? '').toUpperCase(),
    denomination_type: String(product.denomination_type ?? 'RANGE').toUpperCase() === 'FIXED' ? 'FIXED' : 'RANGE',
    min_recipient_denomination: product.min_recipient_denomination != null ? Number(product.min_recipient_denomination) : null,
    max_recipient_denomination: product.max_recipient_denomination != null ? Number(product.max_recipient_denomination) : null,
    fixed_recipient_denominations: Array.isArray(product.fixed_recipient_denominations)
      ? product.fixed_recipient_denominations.map((value: any) => Number(value)).filter((value: number) => value > 0)
      : [],
    suggested_amounts: Array.isArray(product.suggested_amounts)
      ? product.suggested_amounts.map((value: any) => Number(value)).filter((value: number) => value > 0)
      : [],
    sender_fee: Number(product.sender_fee ?? 0),
    sender_fee_percentage: Number(product.sender_fee_percentage ?? 0),
    discount_percentage: Number(product.discount_percentage ?? 0),
    redeem_instruction: {
      concise: String(product.redeem_instruction?.concise ?? ''),
      verbose: String(product.redeem_instruction?.verbose ?? ''),
    },
  }));
}

export function GiftScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const routeCountryCode = String(route.params?.countryCode ?? '').trim().toUpperCase();
  const routeProductId = Number(route.params?.productId ?? 0);

  const [countryCode, setCountryCode] = useState(routeCountryCode);
  const [search, setSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState(routeProductId);
  const [mode, setMode] = useState<GiftMode>('Send Gift');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [occasion, setOccasion] = useState(giftOccasions[0]);
  const [message, setMessage] = useState('');
  const [selectedAmount, setSelectedAmount] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [quantity, setQuantity] = useState('1');

  const catalogQuery = useQuery({
    queryKey: ['gift-card-create', countryCode, search, activeCurrency],
    queryFn: () =>
      userService.getGiftCardCatalog({
        country_code: countryCode || undefined,
        search: search.trim() || undefined,
        limit: 48,
        currency: activeCurrency,
      }),
    staleTime: 60_000,
  });

  const countries = useMemo(() => mapCountries(catalogQuery.data), [catalogQuery.data]);
  const products = useMemo(() => mapProducts(catalogQuery.data), [catalogQuery.data]);
  const selectedCountry = useMemo(
    () => countries.find((country) => country.code === countryCode) ?? countries[0] ?? null,
    [countries, countryCode],
  );
  const selectedProduct = useMemo(
    () => products.find((product) => product.product_id === selectedProductId) ?? products[0] ?? null,
    [products, selectedProductId],
  );
  const recentPurchases = useMemo(
    () => extractList<any>(catalogQuery.data, 'recent_purchases'),
    [catalogQuery.data],
  );
  const senderDefaults = useMemo(() => {
    const sender = catalogQuery.data?.default_sender;
    return {
      name: String(sender?.name ?? ''),
      email: String(sender?.email ?? ''),
    };
  }, [catalogQuery.data]);
  const amountOptions = useMemo(() => deriveGiftAmountOptions(selectedProduct), [selectedProduct]);
  const amountValue = useMemo(() => normalizeAmount(customAmount || selectedAmount || '0'), [customAmount, selectedAmount]);
  const quantityValue = Math.max(1, normalizeAmount(quantity || '1'));
  const canContinue =
    !!selectedCountry &&
    !!selectedProduct &&
    amountValue > 0 &&
    senderName.trim() !== '' &&
    senderEmail.trim() !== '' &&
    quantityValue > 0 &&
    (mode === 'Buy for Myself' || (recipientName.trim() !== '' && recipientEmail.trim() !== ''));
  const catalogError = catalogQuery.isError
    ? extractApiErrorMessage(catalogQuery.error, 'Failed to load gift card catalog.')
    : null;
  const productGradient = useMemo(
    () => brandGradient(`${selectedProduct?.brand_name ?? ''} ${selectedProduct?.category_name ?? ''}`),
    [selectedProduct],
  );

  useEffect(() => {
    if (!countryCode && countries[0]?.code) {
      setCountryCode(countries[0].code);
    }
  }, [countries, countryCode]);

  useEffect(() => {
    if (!selectedProduct && products[0]?.product_id) {
      setSelectedProductId(products[0].product_id);
    }
  }, [products, selectedProduct]);

  useEffect(() => {
    if (!senderName && senderDefaults.name) {
      setSenderName(senderDefaults.name);
    }
    if (!senderEmail && senderDefaults.email) {
      setSenderEmail(senderDefaults.email);
    }
  }, [senderDefaults, senderName, senderEmail]);

  useEffect(() => {
    if (!selectedProduct) {
      setSelectedAmount('');
      setCustomAmount('');
      return;
    }

    if (selectedProduct.denomination_type === 'FIXED') {
      const firstAmount = amountOptions[0];
      if (firstAmount && Number(selectedAmount || 0) !== firstAmount) {
        setSelectedAmount(String(firstAmount));
        setCustomAmount('');
      }
      return;
    }

    if (!customAmount && !selectedAmount && amountOptions[0]) {
      setSelectedAmount(String(amountOptions[0]));
    }
  }, [selectedProduct, amountOptions, selectedAmount, customAmount]);

  const handleContinue = () => {
    if (!selectedCountry || !selectedProduct) return;

    const payload: GiftFlowPayload = {
      product: selectedProduct,
      country: selectedCountry,
      mode,
      senderName: senderName.trim(),
      senderEmail: senderEmail.trim(),
      recipientName: mode === 'Buy for Myself' ? senderName.trim() : recipientName.trim(),
      recipientEmail: mode === 'Buy for Myself' ? senderEmail.trim() : recipientEmail.trim(),
      occasion,
      message: message.trim(),
      amount: amountValue,
      quantity: quantityValue,
      currency: activeCurrency,
    };

    navigation.navigate('GiftReviewScreen', payload);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Gift Cards"
        subtitle="Digital gift delivery"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('GiftHistoryScreen')}>
            <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={productGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.heroBadge}>
              <AppIcon ionicon="gift-outline" size={14} color={colors.white} />
              <Text style={styles.heroBadgeText}>Digital Delivery</Text>
            </View>
            <Text style={styles.heroMeta}>{selectedCountry?.code || 'Gift'} - {selectedProduct?.recipient_currency_code || 'USD'}</Text>
          </View>
          <Text style={styles.heroTitle}>{selectedProduct?.brand_name ?? 'Choose a Gift Card'}</Text>
          <Text style={styles.heroSubtitle}>
            {selectedProduct ? `${selectedProduct.name} - ${selectedProduct.country_name}` : 'Select a country and product to continue.'}
          </Text>
          <Text style={styles.heroAmount}>
            {formatCurrencyAmount(amountValue || Number(amountOptions[0] ?? 0), (selectedProduct?.recipient_currency_code || activeCurrency) as any)}
          </Text>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Catalog</Text>
          <Select
            label="Country"
            placeholder="Select country"
            value={selectedCountry?.code}
            options={countries.map((country) => ({
              label: `${country.name} - ${country.currency_code}`,
              value: country.code,
            }))}
            onSelect={(value) => {
              setCountryCode(value);
              setSelectedProductId(0);
              setSearch('');
            }}
          />
          <Input label="Search Products" placeholder="Amazon, Apple, Steam..." value={search} onChangeText={setSearch} />
          <Select
            label="Gift Card"
            placeholder={catalogQuery.isLoading ? 'Loading products...' : 'Select product'}
            value={selectedProduct ? String(selectedProduct.product_id) : undefined}
            options={products.map((product) => ({
              label: `${product.brand_name} - ${product.name}`,
              value: String(product.product_id),
            }))}
            onSelect={(value) => setSelectedProductId(Number(value))}
          />
          {catalogQuery.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading live gift card catalog...</Text>
            </View>
          ) : null}
          {catalogError ? <Text style={styles.errorText}>{catalogError}</Text> : null}
          {selectedProduct ? (
            <View style={styles.productMetaCard}>
              <View style={styles.productMetaRow}>
                <Text style={styles.productMetaLabel}>Brand</Text>
                <Text style={styles.productMetaValue}>{selectedProduct.brand_name}</Text>
              </View>
              <View style={styles.productMetaRow}>
                <Text style={styles.productMetaLabel}>Category</Text>
                <Text style={styles.productMetaValue}>{selectedProduct.category_name}</Text>
              </View>
              <View style={styles.productMetaRow}>
                <Text style={styles.productMetaLabel}>Recipient Currency</Text>
                <Text style={styles.productMetaValue}>{selectedProduct.recipient_currency_code}</Text>
              </View>
              <View style={styles.productMetaRow}>
                <Text style={styles.productMetaLabel}>Denomination</Text>
                <Text style={styles.productMetaValue}>
                  {selectedProduct.denomination_type === 'FIXED'
                    ? 'Fixed values'
                    : `${formatCurrencyAmount(Number(selectedProduct.min_recipient_denomination ?? 0), selectedProduct.recipient_currency_code as any)} - ${formatCurrencyAmount(Number(selectedProduct.max_recipient_denomination ?? 0), selectedProduct.recipient_currency_code as any)}`}
                </Text>
              </View>
            </View>
          ) : null}
        </Card>

        {recentPurchases.length ? (
          <Card>
            <View style={styles.inlineHeader}>
              <Text style={styles.sectionTitle}>Recent Brands</Text>
            </View>
            <View style={styles.chipWrap}>
              {recentPurchases.slice(0, 6).map((item: any) => (
                <Chip
                  key={String(item.reference ?? item.transaction_id)}
                  label={String(item.brand_name ?? item.product_name ?? 'Gift')}
                  onPress={() => {
                    if (item.country_code) setCountryCode(String(item.country_code).toUpperCase());
                    if (item.product_id) setSelectedProductId(Number(item.product_id));
                  }}
                />
              ))}
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Delivery Setup</Text>
          <View style={styles.chipWrap}>
            {giftModes.map((option) => (
              <Chip key={option} label={option} selected={mode === option} onPress={() => setMode(option)} />
            ))}
          </View>
          <Input label="Sender Name" placeholder="Enter sender name" value={senderName} onChangeText={setSenderName} />
          <Input label="Sender Email" placeholder="Enter sender email" keyboardType="email-address" value={senderEmail} onChangeText={setSenderEmail} />
          {mode === 'Send Gift' ? (
            <>
              <Input label="Recipient Name" placeholder="Enter recipient name" value={recipientName} onChangeText={setRecipientName} />
              <Input label="Recipient Email" placeholder="Enter recipient email" keyboardType="email-address" value={recipientEmail} onChangeText={setRecipientEmail} />
            </>
          ) : (
            <Text style={styles.helperText}>Buying for yourself will send the digital card to your own email address.</Text>
          )}
          <View style={styles.chipWrap}>
            {giftOccasions.map((item) => (
              <Chip key={item} label={item} selected={occasion === item} onPress={() => setOccasion(item)} />
            ))}
          </View>
          <Input
            label="Message (Optional)"
            placeholder="Add a short message for the recipient"
            value={message}
            onChangeText={setMessage}
            multiline
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Amount</Text>
          {amountOptions.length ? (
            <View style={styles.chipWrap}>
              {amountOptions.map((amount) => (
                <Chip
                  key={String(amount)}
                  label={formatCurrencyAmount(amount, (selectedProduct?.recipient_currency_code || activeCurrency) as any)}
                  selected={!customAmount && Number(selectedAmount || 0) === amount}
                  onPress={() => {
                    setSelectedAmount(String(amount));
                    setCustomAmount('');
                  }}
                />
              ))}
            </View>
          ) : null}
          {selectedProduct?.denomination_type === 'RANGE' ? (
            <Input
              label="Custom Amount"
              placeholder="Enter gift value"
              keyboardType="numeric"
              value={customAmount}
              onChangeText={(value) => {
                setCustomAmount(value);
                if (value.trim()) setSelectedAmount('');
              }}
            />
          ) : null}
          <Input label="Quantity" placeholder="1" keyboardType="numeric" value={quantity} onChangeText={setQuantity} />
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Recipient Gets</Text>
            <Text style={styles.summaryValue}>
              {formatCurrencyAmount(amountValue * quantityValue, (selectedProduct?.recipient_currency_code || activeCurrency) as any)}
            </Text>
          </View>
          {selectedProduct?.redeem_instruction?.concise ? (
            <View style={styles.noticeCard}>
              <AppIcon ionicon="information-circle-outline" size={16} color={colors.primary} />
              <Text style={styles.noticeText}>{selectedProduct.redeem_instruction.concise}</Text>
            </View>
          ) : null}
        </Card>

        <Button label="Continue to Review" disabled={!canContinue} onPress={handleContinue} />
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroCard: { borderRadius: 22, padding: spacing.l, marginBottom: spacing.m },
    heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    heroBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroBadgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroMeta: { fontFamily: fonts.bold, fontSize: 11, color: 'rgba(255,255,255,0.84)' },
    heroTitle: { marginTop: spacing.m, fontFamily: fonts.bold, fontSize: 22, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.88)' },
    heroAmount: { marginTop: spacing.m, fontFamily: fonts.bold, fontSize: 28, color: colors.white },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    inlineHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.s },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger, marginTop: spacing.s },
    productMetaCard: {
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      marginTop: spacing.s,
    },
    productMetaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.xs,
      gap: spacing.s,
    },
    productMetaLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, flex: 1 },
    productMetaValue: { fontFamily: fonts.bold, fontSize: 12, color: colors.text, flex: 1, textAlign: 'right' },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderTopWidth: 1,
      borderTopColor: isDark ? colors.border : colors.borderLight,
      marginTop: spacing.s,
    },
    summaryLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.body },
    summaryValue: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, maxWidth: '58%', textAlign: 'right' },
    noticeCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      marginTop: spacing.s,
      padding: spacing.m,
      borderRadius: 14,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    noticeText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.text, lineHeight: 18 },
  });

