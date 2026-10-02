import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { CardFace } from '../../../ui/CardFace';
import { useAuth } from '../../../app/providers/AuthProvider';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { extractCardApiErrorMessage } from '../../../lib/api/helpers';
import { VirtualCardView } from '../components/VirtualCardView';
import {
  CARD_FIRST_TOP_UP,
  CARD_ISSUE_FEE,
  CardNetwork,
  CardPreviewTheme,
  availableNetworksFromApi,
  faceForTheme,
  mapThemeFromApi,
  networkFromApi,
} from '../components/cardTheme';
import { useQueryClient } from '@tanstack/react-query';
import { cardHolderName, cardsFrom, cardsQueryOptions } from '../cardData';

type ExistingCard = {
  cardId: string;
  name: string;
  last4: string;
  theme: CardPreviewTheme;
};

const NAME_LIMIT = 22;

const BENEFITS: Array<{ icon: AppIconName; title: string; body: string }> = [
  { icon: 'lightning', title: 'Ready in seconds', body: 'Use it online as soon as it is issued.' },
  { icon: 'shieldCheck', title: 'Freeze in one tap', body: 'Lock the card anytime from the app.' },
  { icon: 'eyeOff', title: 'Details stay hidden', body: 'Card number and CVV show only when you ask.' },
];

export function VirtualCardsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { width } = useWindowDimensions();

  const [cardName, setCardName] = useState('');
  const [theme, setTheme] = useState<CardPreviewTheme>('nebula');
  const [network, setNetwork] = useState<CardNetwork>('visa');
  const [nameFocused, setNameFocused] = useState(false);
  const [existingCards, setExistingCards] = useState<ExistingCard[]>([]);
  const [cardsError, setCardsError] = useState<string | null>(null);
  const [limit, setLimit] = useState<{ max: number; active: number } | null>(null);
  const [oneTime, setOneTime] = useState<{ available: boolean; fee_fixed: number; fee_percent: number; max: number; active: number } | null>(null);
  // Reloadable (topped up any time) or one-time (loaded once, for a single payment).
  const [kind, setKind] = useState<'reloadable' | 'one_time'>('reloadable');
  const holderName = useMemo(() => cardHolderName(session?.user), [session?.user]);

  // The design and network screens come back with their answer on the route.
  const pickedTheme = route.params?.theme as string | undefined;
  const pickedNetwork = route.params?.network as string | undefined;
  useEffect(() => {
    if (pickedTheme) setTheme(mapThemeFromApi(pickedTheme));
  }, [pickedTheme]);
  useEffect(() => {
    if (pickedNetwork) setNetwork(networkFromApi(pickedNetwork));
  }, [pickedNetwork]);

  const cleanCardName = cardName.trim() || 'NyZen Card';
  const cardWidth = Math.min(width - spacing.m * 2, 380);
  const cardHeight = Math.round(cardWidth * 0.63);
  // The server's prices, set in the admin panel; the built-in ones only until it answers.
  const [prices, setPrices] = useState({ issueFee: CARD_ISSUE_FEE, firstTopUp: CARD_FIRST_TOP_UP });
  const total = prices.issueFee + prices.firstTopUp;

  const loadCards = useCallback(async () => {
    try {
      setCardsError(null);
      const response = await queryClient.fetchQuery(cardsQueryOptions(String(session?.user?.id ?? 'guest')));
      const offered = availableNetworksFromApi(response?.available_networks);
      setNetwork((current) => (offered.includes(current) ? current : offered[0]));
      setLimit(response?.card_limit ?? null);
      setOneTime(response?.one_time ?? null);
      setPrices({
        issueFee: response?.issue_fee ?? CARD_ISSUE_FEE,
        firstTopUp: response?.first_top_up ?? CARD_FIRST_TOP_UP,
      });
      setExistingCards(
        cardsFrom(response).map((card) => ({
          cardId: card.cardId,
          name: card.name,
          last4: card.last4,
          theme: card.theme as CardPreviewTheme,
        })),
      );
    } catch (error) {
      setCardsError(extractCardApiErrorMessage(error, 'list'));
    }
  }, [queryClient, session?.user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadCards();
    }, [loadCards]),
  );

  const latestCard = existingCards[0] ?? null;
  // The card partner allows only so many cards at once: say so here, not after paying.
  const isOneTime = kind === 'one_time';
  const atLimit = isOneTime ? !!oneTime && oneTime.active >= oneTime.max : !!limit && limit.active >= limit.max;
  const oneTimePaused = !oneTime || !oneTime.available;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle}>Name your card</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.stage}>
          <VirtualCardView
            holderName={holderName}
            last4="••••"
            balance="USD 0.00"
            validFrom="--/--"
            validThru="MM/YY"
            brand={network === 'mastercard' ? 'MASTERCARD' : 'VISA'}
            width={cardWidth}
            height={cardHeight}
            palette={theme}
          />
        </View>

        <Text style={styles.sectionTitle}>Card type</Text>
        <View style={styles.kinds}>
          {(
            [
              {
                id: 'reloadable',
                icon: 'card',
                title: 'Reloadable',
                body: `Top up any time · $${prices.issueFee} to make`,
                paused: false,
              },
              {
                id: 'one_time',
                icon: 'lightning',
                title: 'One-time',
                body: oneTime
                  ? `One payment or trial · Visa or Mastercard · $${oneTime.fee_fixed} + ${oneTime.fee_percent}%`
                  : 'One payment or trial · Visa or Mastercard',
                paused: oneTimePaused,
              },
            ] as const
          ).map((option) => {
            const selected = kind === option.id;
            return (
              <Pressable
                key={option.id}
                style={({ pressed }) => [
                  styles.kind,
                  selected && styles.kindOn,
                  option.paused && styles.kindPaused,
                  pressed && !option.paused && styles.pressed,
                ]}
                onPress={() => !option.paused && setKind(option.id)}
                disabled={option.paused}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled: option.paused }}
                accessibilityLabel={`${option.title} card`}
              >
                <View style={styles.kindHead}>
                  <AppIcon name={option.icon} size={18} color={selected ? colors.primary : colors.muted} weight="fill" />
                  {option.paused ? (
                    <View style={styles.pausedPill}>
                      <Text style={styles.pausedText}>Paused</Text>
                    </View>
                  ) : selected ? (
                    <AppIcon name="checkCircle" size={18} color={colors.primary} weight="fill" />
                  ) : null}
                </View>
                <Text style={[styles.kindTitle, selected && styles.kindTitleOn]}>{option.title}</Text>
                <Text style={styles.kindBody}>{option.body}</Text>
              </Pressable>
            );
          })}
        </View>
        {oneTime && oneTimePaused ? (
          <Text style={styles.kindNote}>One-time cards are paused by our card partner for now. They’ll be back soon.</Text>
        ) : null}

        <Text style={styles.sectionTitle}>Name your card</Text>
        <View style={[styles.inputBox, nameFocused && styles.inputBoxFocused]}>
          <AppIcon name="edit" size={18} color={nameFocused ? colors.primary : colors.muted} weight="regular" />
          <TextInput
            style={styles.input}
            value={cardName}
            onChangeText={setCardName}
            onFocus={() => setNameFocused(true)}
            onBlur={() => setNameFocused(false)}
            placeholder="e.g. Travel, Shopping"
            placeholderTextColor={colors.muted}
            autoCapitalize="words"
            maxLength={NAME_LIMIT}
            returnKeyType="done"
          />
          <Text style={styles.counter}>
            {cardName.length}/{NAME_LIMIT}
          </Text>
        </View>

        <View style={styles.holderRow}>
          <View style={styles.rowText}>
            <Text style={styles.holderLabel}>Name on card</Text>
            <Text style={styles.holderValue} numberOfLines={1}>
              {holderName}
            </Text>
          </View>
          <View style={styles.profileTag}>
            <AppIcon name="lock" size={12} color={colors.muted} weight="fill" />
            <Text style={styles.profileTagText}>From your profile</Text>
          </View>
        </View>

        <View style={styles.benefits}>
          {BENEFITS.map((benefit) => (
            <View key={benefit.title} style={styles.benefitRow}>
              <View style={styles.benefitIcon}>
                <AppIcon name={benefit.icon} size={18} color={colors.primary} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.benefitTitle}>{benefit.title}</Text>
                <Text style={styles.benefitBody}>{benefit.body}</Text>
              </View>
            </View>
          ))}
        </View>

        {latestCard ? (
          <Pressable
            style={({ pressed }) => [styles.existingRow, pressed && styles.pressed]}
            onPress={() => navigation.navigate('SingleCardsScreen', { cardId: latestCard.cardId })}
            accessibilityRole="button"
          >
            <View style={styles.existingThumb}>
              <CardFace
                width={48}
                height={30}
                face={faceForTheme(latestCard.theme)}
                compact
                style={StyleSheet.absoluteFill}
              />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.existingTitle} numberOfLines={1}>
                {limit ? `${limit.active} of ${limit.max} cards in use` : existingCards.length > 1 ? `You have ${existingCards.length} cards` : 'You already have a card'}
              </Text>
              <Text style={styles.existingBody} numberOfLines={1}>
                {latestCard.name} •••• {latestCard.last4}
              </Text>
            </View>
            <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
          </Pressable>
        ) : null}

        {cardsError ? <Text style={styles.errorText}>{cardsError}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        {atLimit ? (
          <>
            <View style={styles.limitNote}>
              <AppIcon name="info" size={16} color={colors.warning} weight="fill" />
              <Text style={styles.limitText}>
                {isOneTime
                  ? `You can have up to ${oneTime?.max} one-time cards at a time. Close one you’ve used up to make a new one.`
                  : `You can have up to ${limit?.max} cards at a time. Close one you don’t use to make room for a new one.`}
              </Text>
            </View>
            <Pressable
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              onPress={() => latestCard && navigation.navigate('SingleCardsScreen', { cardId: latestCard.cardId })}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>See my cards</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.priceLine}>
              {isOneTime
                ? `You choose the amount next · $${oneTime?.fee_fixed ?? 3} + ${oneTime?.fee_percent ?? 2}% to make`
                : `$${prices.issueFee} card fee + $${prices.firstTopUp} first top-up, which stays on your card`}
            </Text>
            <Pressable
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              onPress={() => navigation.navigate('CardDesignScreen', { cardName: cleanCardName, holderName, kind })}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>{isOneTime ? 'Continue' : `Continue · $${total.toFixed(2)}`}</Text>
            </Pressable>
          </>
        )}
      </View>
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
    kinds: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.s },
    kind: {
      flex: 1,
      padding: spacing.s + 4,
      borderRadius: 18,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      gap: 4,
    },
    kindOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    kindPaused: { opacity: 0.6 },
    kindHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
    kindTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    kindTitleOn: { color: colors.primary },
    kindBody: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.muted },
    kindNote: { marginBottom: spacing.m, fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
    pausedPill: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(251,191,36,0.18)' : 'rgba(251,191,36,0.16)',
    },
    pausedText: { fontFamily: fonts.bold, fontSize: 11, color: colors.warning },
    limitNote: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      marginBottom: spacing.s,
      padding: spacing.s,
      borderRadius: 14,
      backgroundColor: isDark ? 'rgba(251,191,36,0.14)' : 'rgba(251,191,36,0.12)',
    },
    limitText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 19,
      color: colors.body,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerSpacer: {
      width: 44,
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    stage: {
      marginTop: spacing.l,
      alignItems: 'center',
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    // Same corner tick as the design picker, so the label keeps the full width.
    inputBox: {
      height: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    inputBoxFocused: {
      borderColor: colors.primary,
    },
    input: {
      flex: 1,
      height: '100%',
      paddingVertical: 0,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    counter: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    holderRow: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    holderLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    holderValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      letterSpacing: 0.5,
      color: colors.text,
    },
    profileTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.surfaceAlt,
    },
    profileTagText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    benefits: {
      marginTop: spacing.l,
      gap: spacing.m,
    },
    benefitRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    benefitIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    benefitTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    benefitBody: {
      marginTop: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    existingRow: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    existingThumb: {
      width: 48,
      height: 30,
      borderRadius: 5,
      overflow: 'hidden',
    },
    existingTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    existingBody: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    errorText: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    priceLine: {
      marginBottom: spacing.s,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    primaryButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
