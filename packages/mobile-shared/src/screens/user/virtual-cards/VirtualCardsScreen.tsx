import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../../../auth/AuthProvider';
import { Button, Card, Input, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { VirtualCardView, VirtualCardPalette } from './components/VirtualCardView';
import { CardPreviewTheme, mapThemeFromApi, mapThemeToPalette } from './components/cardTheme';

type CardNetworkBrand = 'mastercard' | 'visa';

type VirtualCardRecord = {
  id: string;
  cardId: string;
  name: string;
  holderName: string;
  last4: string;
  currency: string;
  status: string;
  theme: CardPreviewTheme;
  brand: CardNetworkBrand;
  validFrom: string;
  validThru: string;
};

function resolveProfileHolderName(user: Record<string, any> | null | undefined): string {
  const firstName = String(user?.firstname ?? '').trim();
  const lastName = String(user?.lastname ?? '').trim();
  const fullFromParts = [firstName, lastName].filter(Boolean).join(' ').trim();
  const fallback = String(user?.name ?? user?.full_name ?? user?.username ?? '').trim();
  const normalized = (fullFromParts || fallback || 'NYZEN USER').replace(/\s+/g, ' ').trim().toUpperCase();
  if (normalized.length <= 26) return normalized;
  return normalized.slice(0, 26).trimEnd();
}

function toVirtualCardRecord(raw: any): VirtualCardRecord {
  const status = String(raw?.status ?? raw?.provider_status ?? 'active').toLowerCase();
  const brandRaw = String(raw?.brand ?? raw?.type ?? 'visa').toLowerCase();
  const brand: CardNetworkBrand = brandRaw.includes('visa') ? 'visa' : 'mastercard';

  return {
    id: String(raw?.id ?? raw?.card_id ?? ''),
    cardId: String(raw?.card_id ?? raw?.id ?? ''),
    name: String(raw?.name ?? raw?.card_name ?? 'NyZen Card'),
    holderName: String(raw?.holder_name ?? raw?.holderName ?? 'NYZEN USER'),
    last4: String(raw?.last4 ?? raw?.last_4 ?? '0000'),
    currency: String(raw?.currency ?? 'USD'),
    status,
    theme: mapThemeFromApi(raw?.theme),
    brand,
    validFrom: String(raw?.valid_from ?? raw?.validFrom ?? '--/--'),
    validThru: String(raw?.valid_thru ?? raw?.validThru ?? '--/--'),
  };
}

export function VirtualCardsScreen() {
  const navigation = useNavigation<any>();
  const { session } = useAuth();
  const { colors, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const { width } = useWindowDimensions();

  const [cardType, setCardType] = useState<'virtual' | 'physical'>('virtual');
  const [cardName, setCardName] = useState('NyZen card');
  const [activeVirtualCard, setActiveVirtualCard] = useState<VirtualCardRecord | null>(null);
  const [cardsError, setCardsError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const holderName = useMemo(() => resolveProfileHolderName(session?.user), [session?.user]);

  const cleanCardName = cardName.trim().length > 0 ? cardName.trim() : 'Custom card';
  const isPhysicalCard = cardType === 'physical';
  const applyCtaTitle = isPhysicalCard ? 'Physical card | Coming soon' : 'Create virtual card | $15';
  const previewTheme: CardPreviewTheme = activeVirtualCard?.theme ?? 'nebula';
  const previewHolder = activeVirtualCard?.holderName ?? holderName;
  const baseValidFrom = activeVirtualCard?.validFrom ?? '01/26';
  const baseValidThru = activeVirtualCard?.validThru ?? '01/31';
  const baseLast4 = activeVirtualCard?.last4 ?? '0000';
  const baseStatus = activeVirtualCard?.status ?? 'active';
  const palette = mapThemeToPalette(previewTheme);
  const cardWidth = Math.min(Math.max(width - spacing.xl * 2, 260), 340);
  const previewCardName = 'NyZen';
  const previewBrandLabel = 'VISA';

  const loadCards = useCallback(
    async (options?: { sync?: boolean }) => {
      if (options?.sync) {
        setIsSyncing(true);
      }
      try {
        setCardsError(null);
        const response = await userService.getVirtualCards(options?.sync ? { sync: true } : undefined);
        const cards = Array.isArray(response?.cards) ? response.cards.map((item) => toVirtualCardRecord(item)) : [];
        const latestVirtual = cards[0] ?? null;
        setActiveVirtualCard(latestVirtual);
      } catch (error) {
        setCardsError(extractCardApiErrorMessage(error, 'list'));
      } finally {
        if (options?.sync) {
          setIsSyncing(false);
        }
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      void loadCards();
    }, [loadCards]),
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Cards"
        subtitle="Manage your virtual card program"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={(
          <Pressable
            style={[styles.topActionButton, isSyncing && styles.topActionButtonDisabled]}
            disabled={isSyncing}
            onPress={() => void loadCards({ sync: true })}
          >
            <Ionicons name="refresh-outline" size={18} color={isSyncing ? colors.body : colors.text} />
          </Pressable>
        )}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <LinearGradient
          colors={isDark ? ['#120B29', '#2A1E5C', '#4A32A3'] : ['#24124A', '#3F2B96', '#6B46E3']}
          end={{ x: 1, y: 1 }}
          start={{ x: 0, y: 0 }}
          style={styles.heroCard}
        >
          <View style={styles.heroPatternOne} />
          <View style={styles.heroPatternTwo} />
          <View style={styles.heroPatternThree} />
          <Text style={styles.heroTitle}>NyZen Cards</Text>
          <Text style={styles.heroSubtitle}>Design, issue, and control cards from your NyZen card studio.</Text>
        </LinearGradient>

        <View style={styles.segmentWrap}>
          <Pressable
              onPress={() => setCardType('virtual')}
            style={({ pressed }) => [
              styles.segmentBtn,
              cardType === 'virtual' && styles.segmentBtnActive,
              pressed && styles.segmentBtnPressed,
            ]}
          >
              <Text style={[styles.segmentText, cardType === 'virtual' && styles.segmentTextActive]}>Virtual</Text>
            </Pressable>
          <Pressable
            onPress={() => setCardType('physical')}
            style={({ pressed }) => [
              styles.segmentBtn,
              cardType === 'physical' && styles.segmentBtnActive,
              pressed && styles.segmentBtnPressed,
            ]}
          >
              <Text style={[styles.segmentText, cardType === 'physical' && styles.segmentTextActive]}>Physical</Text>
            </Pressable>
        </View>

        <View style={styles.cardPreviewContainer}>
          <VirtualCardView
            holderName={previewHolder}
            last4={baseLast4}
            balance="USD 0.00"
            validFrom={baseValidFrom}
            validThru={baseValidThru}
            status={baseStatus.includes('cancel') ? 'canceled' : 'active'}
            width={cardWidth}
            cardName={previewCardName}
            brand="VISA"
            palette={palette as VirtualCardPalette}
          />
        </View>

        <Text style={styles.cardName}>{previewCardName}</Text>
        <Text style={styles.cardDesc}>
          {activeVirtualCard
            ? `Status: ${activeVirtualCard.status.toUpperCase()} | ${previewBrandLabel} | **** ${activeVirtualCard.last4}`
            : `${previewBrandLabel} virtual card for online payments, subscriptions, and secure wallet spending.`}
        </Text>
        {cardsError ? <Text style={styles.errorText}>{cardsError}</Text> : null}

        {cardType === 'virtual' && activeVirtualCard ? (
          <Button
            label="Open active card"
            variant="ghost"
            style={styles.openCardCta}
            onPress={() =>
              navigation.navigate('SingleCardsScreen', {
                cardId: activeVirtualCard.cardId || activeVirtualCard.id,
                card: activeVirtualCard,
              })
            }
          />
        ) : null}

        <Card style={styles.offerBanner}>
          <Text style={styles.offerText}>NyZen smart controls, clean pricing, and instant card-level protection.</Text>
        </Card>

        <Card style={styles.personalWrap}>
          <Text style={styles.personalTitle}>NyZen personalization</Text>

          <Input
            label="Card name"
            autoCapitalize="words"
            maxLength={22}
            onChangeText={setCardName}
            placeholder="Example: Travel Card"
            value={cardName}
          />

          <Input
            label="Card holder name"
            value={holderName}
            editable={false}
            helperText="Auto-filled from your profile"
          />

        </Card>

        <Button
          label={applyCtaTitle}
          disabled={isPhysicalCard}
          style={isPhysicalCard ? styles.applyCtaDisabled : undefined}
          onPress={() =>
            navigation.navigate('CreateVCCardScreen', {
              cardType,
              cardName: cleanCardName,
              holderName,
              theme: previewTheme,
              chipStyle: 'gold',
            })
          }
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
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xxl,
    },
    topActionButton: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.white,
      alignItems: 'center',
      justifyContent: 'center',
    },
    topActionButtonDisabled: {
      opacity: 0.6,
    },
    heroCard: {
      borderColor: isDark ? '#4E3D8C' : '#7B64CC',
      borderRadius: radius.l,
      borderWidth: 1,
      marginTop: spacing.m,
      overflow: 'hidden',
      paddingHorizontal: spacing.l,
      paddingVertical: spacing.m,
      position: 'relative',
    },
    heroPatternOne: {
      backgroundColor: 'rgba(189, 168, 255, 0.2)',
      borderRadius: radius.max,
      height: 130,
      position: 'absolute',
      right: -30,
      top: -40,
      width: 130,
    },
    heroPatternTwo: {
      borderColor: 'rgba(221, 211, 255, 0.34)',
      borderRadius: radius.max,
      borderWidth: 2,
      height: 88,
      position: 'absolute',
      right: 10,
      top: 10,
      width: 74,
    },
    heroPatternThree: {
      borderColor: 'rgba(221, 211, 255, 0.34)',
      borderRadius: radius.max,
      borderWidth: 2,
      height: 68,
      position: 'absolute',
      right: 20,
      top: 20,
      width: 54,
    },
    heroTitle: {
      color: '#F6F2FF',
      fontFamily: fonts.bold,
      fontSize: 34,
      letterSpacing: -0.7,
      marginTop: 2,
    },
    heroSubtitle: {
      color: 'rgba(236, 227, 255, 0.9)',
      fontFamily: fonts.regular,
      fontSize: 13,
      marginTop: spacing.xs,
      maxWidth: '84%',
    },
    segmentWrap: {
      backgroundColor: isDark ? '#1A1535' : '#EFE9FF',
      borderRadius: 14,
      flexDirection: 'row',
      marginTop: spacing.l,
      padding: 3,
    },
    segmentBtn: {
      alignItems: 'center',
      borderRadius: 10,
      flex: 1,
      justifyContent: 'center',
      minHeight: 44,
    },
    segmentBtnActive: {
      backgroundColor: isDark ? '#221C45' : '#FFFFFF',
      borderColor: isDark ? '#4E3D8C' : '#B8A6EF',
      borderWidth: 1,
      ...shadows.soft,
    },
    segmentBtnPressed: {
      opacity: 0.88,
      transform: [{ scale: 0.99 }],
    },
    segmentText: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 15,
    },
    segmentTextActive: {
      color: colors.text,
      fontFamily: fonts.bold,
    },
    carouselWrap: {
      alignSelf: 'center',
      marginTop: spacing.xl,
    },
    cardPreviewContainer: {
      alignItems: 'center',
      marginTop: spacing.xl,
    },
    carouselPage: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xs,
    },
    cardTapArea: {
      backgroundColor: isDark ? 'rgba(74, 50, 163, 0.2)' : 'rgba(106, 56, 194, 0.08)',
      borderColor: isDark ? 'rgba(160, 134, 255, 0.34)' : 'rgba(124, 101, 224, 0.24)',
      borderRadius: radius.xl,
      borderWidth: 1,
      padding: 4,
      ...shadows.soft,
    },
    cardTapAreaPressed: {
      opacity: 0.98,
      transform: [{ scale: 0.985 }],
    },
    carouselDots: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: spacing.xs,
      justifyContent: 'center',
      marginTop: spacing.m,
    },
    carouselDot: {
      backgroundColor: isDark ? colors.border : '#CCD8D2',
      borderRadius: radius.max,
      height: 6,
      width: 6,
    },
    carouselDotActive: {
      backgroundColor: colors.primary,
      width: 16,
    },
    tapHintWrap: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: isDark ? '#1A1535' : '#EFE9FF',
      borderColor: isDark ? '#4E3D8C' : '#CFC2F8',
      borderRadius: radius.max,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      marginTop: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: 4,
    },
    tapHintText: {
      color: isDark ? '#C7B9EE' : '#5B44A6',
      fontFamily: fonts.regular,
      fontSize: 12,
      letterSpacing: 0.1,
    },
    cardName: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 26,
      letterSpacing: -0.5,
      marginTop: spacing.l,
      textAlign: 'center',
    },
    cardDesc: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 22,
      marginTop: spacing.s,
      textAlign: 'center',
    },
    errorText: {
      color: colors.danger,
      fontFamily: fonts.regular,
      fontSize: 12,
      marginTop: spacing.xs,
      textAlign: 'center',
    },
    openCardCta: {
      marginBottom: spacing.l,
      marginTop: spacing.m,
      minHeight: 44,
    },
    offerBanner: {
      backgroundColor: isDark ? '#1A1535' : '#F3EEFF',
      borderColor: isDark ? '#4E3D8C' : '#D8CCFB',
      marginTop: spacing.l,
      marginBottom: spacing.s,
    },
    offerText: {
      color: isDark ? '#E4DAFF' : '#3D2B80',
      fontFamily: fonts.regular,
      fontSize: 14,
      textAlign: 'center',
    },
    sectionLabel: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
      marginTop: spacing.l,
      textAlign: 'center',
    },
    personalWrap: {
      marginBottom: spacing.l,
      marginTop: spacing.l,
    },
    personalTitle: {
      color: colors.text,
      fontFamily: fonts.bold,
      fontSize: 18,
      marginBottom: spacing.m,
    },
    optionLabel: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
      marginBottom: spacing.s,
      marginTop: spacing.s,
    },
    themeGrid: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: spacing.s,
    },
    themeOption: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.white,
      borderColor: colors.border,
      borderRadius: 10,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 40,
      padding: 4,
      position: 'relative',
      width: '15.5%',
    },
    themeOptionSelected: {
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      borderColor: colors.primary,
      ...shadows.soft,
    },
    themeOptionPressed: {
      opacity: 0.84,
      transform: [{ scale: 0.98 }],
    },
    themeSwatch: {
      borderRadius: 6,
      borderColor: 'rgba(255,255,255,0.28)',
      borderWidth: 1,
      height: 20,
      width: '100%',
    },
    themeSwatchSheen: {
      backgroundColor: 'rgba(255,255,255,0.18)',
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
      height: 6,
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    themeCheckWrap: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surface : '#E5F2EA',
      borderColor: isDark ? colors.border : '#C3DECF',
      borderRadius: radius.max,
      borderWidth: 1,
      height: 14,
      justifyContent: 'center',
      position: 'absolute',
      right: -4,
      top: -4,
      width: 14,
    },
    chipRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    chipBtn: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.white,
      borderColor: colors.border,
      borderRadius: radius.m,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 38,
    },
    chipBtnSelected: {
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      borderColor: colors.primary,
    },
    chipBtnPressed: {
      opacity: 0.84,
      transform: [{ scale: 0.99 }],
    },
    chipBtnText: {
      color: colors.body,
      fontFamily: fonts.regular,
      fontSize: 13,
    },
    chipBtnTextSelected: {
      color: colors.text,
      fontFamily: fonts.bold,
    },
    applyCtaDisabled: {
      opacity: 0.58,
    },
  });
