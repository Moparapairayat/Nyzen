import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

type RouteParams = {
  style?: { name: string; color: string };
  shipping?: 'standard' | 'express';
  nameOnCard?: string;
  fullName?: string;
  address?: string;
  city?: string;
  stateRegion?: string;
  postal?: string;
  country?: string;
};

export function PhysicalCardReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as RouteParams;
  const address = [params.address, params.city, params.stateRegion, params.postal, params.country].filter(Boolean).join(', ');

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Plastic Card" subtitle="Review Order" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Card Details</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Style</Text>
            <Text style={styles.value}>{params.style?.name ?? 'Classic'}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Name on Card</Text>
            <Text style={styles.value}>{params.nameOnCard ?? 'Card Holder'}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Shipping</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Method</Text>
            <Text style={styles.value}>{params.shipping === 'express' ? 'Express Delivery' : 'Standard Delivery'}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>ETA</Text>
            <Text style={styles.value}>{params.shipping === 'express' ? '2-3 business days' : '5-7 business days'}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Shipping Address</Text>
            <Text style={styles.value} numberOfLines={2}>{address || '�'}</Text>
          </View>
        </Card>

        <Card>
          <View style={styles.noticeRow}>
            <AppIcon ionicon="shield-checkmark-outline" size={18} color={colors.success} />
            <Text style={styles.noticeText}>Your card will be dispatched after verification.</Text>
          </View>
        </Card>

        <Button label="Place Order" onPress={() => navigation.navigate('PhysicalCardSuccessScreen', { nameOnCard: params.nameOnCard })} />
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
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    rowBetween: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    label: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    value: {
      fontFamily: fonts.bold,
      color: colors.text,
      maxWidth: '60%',
      textAlign: 'right',
    },
    noticeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    noticeText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
  });
