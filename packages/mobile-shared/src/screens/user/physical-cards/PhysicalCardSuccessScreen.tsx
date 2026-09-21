import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Button,
  ReceiptActions,
  SuccessDetailsCard,
  TopBar,
  buildSuccessDetails,
  fonts,
  spacing,
} from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

type RouteParams = {
  nameOnCard?: string;
};

export function PhysicalCardSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const transactionReference = String(
    (params as any).reference ?? (params as any).trx ?? (params as any).transaction_id ?? '',
  ).trim();
  const nameOnCard = params.nameOnCard ?? 'Card Holder';
  const details = buildSuccessDetails(params, 'USD', [
    { label: 'Name on Card', value: nameOnCard },
    { label: 'Delivery', value: '5-7 business days' },
  ]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Plastic Card"
        subtitle="Order Confirmed"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="checkmark-circle" size={64} color={colors.success} />
        </View>
        <Text style={styles.title}>Order Placed</Text>
        <Text style={styles.subtitle}>Your plastic card for {nameOnCard} is on the way.</Text>
        <Text style={styles.meta}>Estimated delivery: 5-7 business days</Text>
        <SuccessDetailsCard details={details} title="Order Details" />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actions}>
          <Button
            label="Go to Cards"
            onPress={() => navigation.navigate('DashboardScreen', { tab: 'Cards', at: Date.now() })}
          />
          <Button
            label="Track Order"
            variant="secondary"
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      padding: spacing.l,
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    iconWrap: {
      marginBottom: spacing.m,
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : 'rgba(22,163,74,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
    },
    meta: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
      textAlign: 'center',
    },
    actions: {
      marginTop: spacing.l,
      width: '100%',
      gap: spacing.s,
    },
  });
