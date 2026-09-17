import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Button, Card, fonts, gradients, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { ApplyFlowHeader } from './components/ApplyFlowHeader';
import { VirtualCardView } from './components/VirtualCardView';
import { mapThemeFromApi, mapThemeToPalette } from './components/cardTheme';

type RouteParams = {
  cardId?: string;
  cardName?: string;
  holderName?: string;
  theme?: string;
  chipStyle?: 'gold' | 'platinum';
  last4?: string;
};

export function VirtualCardSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as RouteParams;

  const cardId = String(params.cardId ?? '').trim();
  const cardName = String(params.cardName ?? 'NyZen Card').trim() || 'NyZen Card';
  const holderName = String(params.holderName ?? 'NYZEN USER').trim() || 'NYZEN USER';
  const last4 = String(params.last4 ?? '----');
  const theme = mapThemeFromApi(params.theme);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <ApplyFlowHeader
          onBack={() => navigation.navigate('VirtualCardsScreen')}
          step={4}
          subtitle="Your virtual card has been issued and linked to your wallet."
          title="Card Ready"
          totalSteps={4}
        />

        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.successIconWrap}>
              <Ionicons color={colors.white} name="checkmark" size={26} />
            </View>
            <View style={styles.heroPill}>
              <View style={styles.heroPillDot} />
              <Text style={styles.heroPillText}>Virtual card active</Text>
            </View>
          </View>
          <Text style={styles.title}>Your NyZen card is ready to use</Text>
          <Text style={styles.subtitle}>
            Use it for online checkout, recurring subscriptions, and protected wallet spending.
          </Text>

          <View style={styles.heroStatRow}>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatLabel}>Card ending</Text>
              <Text style={styles.heroStatValue}>**** {last4}</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatLabel}>Network</Text>
              <Text style={styles.heroStatValue}>Visa</Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.cardPreviewWrap}>
          <VirtualCardView
            holderName={holderName}
            last4={last4}
            balance="USD 0.00"
            validFrom="01/26"
            validThru="01/31"
            cardName={cardName}
            width={340}
            palette={mapThemeToPalette(theme)}
          />
        </View>

        <Card style={styles.summary}>
          <Text style={styles.sectionTitle}>Card profile</Text>
          <View style={styles.line}>
            <Text style={styles.key}>Card name</Text>
            <Text style={styles.val}>{cardName}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.key}>Card ending</Text>
            <Text style={styles.val}>**** {last4}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.key}>Network</Text>
            <Text style={styles.val}>VISA</Text>
          </View>
          <View style={styles.lineLast}>
            <Text style={styles.key}>Status</Text>
            <View style={styles.statusPill}>
              <View style={styles.statusDot} />
              <Text style={styles.statusText}>Active</Text>
            </View>
          </View>
        </Card>

        <Card style={styles.nextStepsCard}>
          <Text style={styles.sectionTitle}>What to do next</Text>

          <View style={styles.stepRow}>
            <View style={styles.stepIconWrap}>
              <Ionicons color={colors.primary} name="eye-outline" size={16} />
            </View>
            <View style={styles.stepMeta}>
              <Text style={styles.stepTitle}>Open card details</Text>
              <Text style={styles.stepText}>Reveal the full card number, expiry, and CVV only when needed.</Text>
            </View>
          </View>

          <View style={styles.stepRow}>
            <View style={styles.stepIconWrap}>
              <Ionicons color={colors.primary} name="shield-checkmark-outline" size={16} />
            </View>
            <View style={styles.stepMeta}>
              <Text style={styles.stepTitle}>Manage controls instantly</Text>
              <Text style={styles.stepText}>Freeze the card or review activity anytime from the card dashboard.</Text>
            </View>
          </View>

          <View style={styles.stepRowLast}>
            <View style={styles.stepIconWrap}>
              <Ionicons color={colors.primary} name="wallet-outline" size={16} />
            </View>
            <View style={styles.stepMeta}>
              <Text style={styles.stepTitle}>Top up when needed</Text>
              <Text style={styles.stepText}>Add more wallet funds later to keep the card ready for the next payment.</Text>
            </View>
          </View>
        </Card>

        <Card style={styles.tipCard}>
          <Ionicons color={colors.primary} name="shield-checkmark-outline" size={16} />
          <Text style={styles.tipText}>Sensitive card details stay masked by default for better account security.</Text>
        </Card>

        <View style={styles.actions}>
          <Button
            label="View card details"
            onPress={() => {
              if (cardId) {
                navigation.replace('SingleCardsScreen', { cardId });
              } else {
                navigation.replace('VirtualCardsScreen');
              }
            }}
          />

          <Pressable
            onPress={() => navigation.navigate('VirtualCardsScreen')}
            style={({ pressed }) => [styles.ghostBtn, pressed && styles.ghostBtnPressed]}
          >
            <Text style={styles.ghostBtnText}>Back to cards</Text>
          </Pressable>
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
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: radius.xl,
      marginBottom: spacing.l,
      overflow: 'hidden',
      padding: spacing.l,
    },
    heroTopRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
    },
    heroPill: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderColor: 'rgba(255,255,255,0.24)',
      borderRadius: radius.max,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 32,
      paddingHorizontal: spacing.m - 2,
    },
    heroPillDot: {
      backgroundColor: '#7DFFB8',
      borderRadius: radius.max,
      height: 8,
      marginRight: 8,
      width: 8,
    },
    heroPillText: {
      color: colors.white,
      fontFamily: fonts.bold,
      fontSize: 12,
    },
    heroStatRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.l,
      marginTop: spacing.l,
    },
    successIconWrap: {
      alignItems: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderColor: 'rgba(255,255,255,0.26)',
      borderRadius: radius.max,
      borderWidth: 1,
      height: 54,
      justifyContent: 'center',
      width: 54,
    },
    heroStatCard: {
      backgroundColor: 'rgba(255,255,255,0.12)',
      borderColor: 'rgba(255,255,255,0.2)',
      borderRadius: radius.l,
      borderWidth: 1,
      flex: 1,
      minHeight: 72,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.m - 2,
    },
    title: {
      color: colors.white,
      fontFamily: fonts.bold,
      fontSize: 24,
      lineHeight: 30,
    },
    subtitle: {
      color: 'rgba(255,255,255,0.82)',
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      marginTop: spacing.xs,
    },
    heroStatLabel: {
      color: 'rgba(255,255,255,0.68)',
      fontFamily: fonts.regular,
      fontSize: 11,
      marginBottom: 6,
      textTransform: 'uppercase',
    },
    heroStatValue: {
      color: colors.white,
      fontFamily: fonts.bold,
      fontSize: 17,
    },
    cardPreviewWrap: {
      alignItems: 'center',
      marginBottom: spacing.l,
    },
    summary: {
      marginBottom: spacing.l,
    },
    sectionTitle: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 16,
      marginBottom: spacing.m,
    },
    line: {
      borderBottomColor: isDark ? colors.border : '#E5ECE8',
      borderBottomWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
      paddingBottom: spacing.m,
    },
    lineLast: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    key: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
    },
    val: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 13,
    },
    statusPill: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : '#EAF9F1',
      borderColor: isDark ? colors.border : '#C9ECD8',
      borderRadius: radius.max,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 24,
      paddingHorizontal: 8,
    },
    statusDot: {
      backgroundColor: colors.success,
      borderRadius: radius.max,
      height: 6,
      marginRight: 6,
      width: 6,
    },
    statusText: {
      color: colors.success,
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    nextStepsCard: {
      marginBottom: spacing.l,
    },
    stepRow: {
      borderBottomColor: isDark ? colors.border : '#E5ECE8',
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: spacing.m,
      marginBottom: spacing.m,
      paddingBottom: spacing.m,
    },
    stepRowLast: {
      flexDirection: 'row',
      gap: spacing.m,
    },
    stepIconWrap: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      borderRadius: radius.max,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    stepMeta: {
      flex: 1,
    },
    stepTitle: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 13,
      marginBottom: 4,
    },
    stepText: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 17,
    },
    tipCard: {
      alignItems: 'center',
      backgroundColor: isDark ? '#1A1535' : '#F3EEFF',
      borderColor: isDark ? '#4E3D8C' : '#D8CCFB',
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.l,
    },
    tipText: {
      color: isDark ? colors.text : colors.primaryDark,
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 17,
    },
    actions: {
      gap: spacing.m,
    },
    ghostBtn: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.white,
      borderColor: colors.border,
      borderRadius: radius.m,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 48,
    },
    ghostBtnPressed: {
      opacity: 0.88,
    },
    ghostBtnText: {
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: 15,
    },
  });
