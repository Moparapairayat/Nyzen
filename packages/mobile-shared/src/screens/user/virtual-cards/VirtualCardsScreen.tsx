import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { CardFace } from '../../../components/ui/CardFace';
import { useAuth } from '../../../auth/AuthProvider';
import { fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { VirtualCardView } from './components/VirtualCardView';
import {
  CARD_FIRST_TOP_UP,
  CARD_ISSUE_FEE,
  CardNetwork,
  CardPreviewTheme,
  availableNetworksFromApi,
  cardDesignLabel,
  cardNetworks,
  faceForTheme,
  mapThemeFromApi,
  networkFromApi,
  themeForCard,
} from './components/cardTheme';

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

/** The network's own mark, drawn small for the picker. */
function NetworkMark({ network, isDark }: { network: CardNetwork; isDark: boolean }) {
  if (network === 'mastercard') {
    return (
      <View style={markStyles.mastercard}>
        <View style={[markStyles.circle, { backgroundColor: '#EB001B' }]} />
        <View style={[markStyles.circle, markStyles.circleRight, { backgroundColor: '#F79E1B' }]} />
      </View>
    );
  }
  return <Text style={[markStyles.visa, { color: isDark ? '#FFFFFF' : '#1A1F71' }]}>VISA</Text>;
}

const markStyles = StyleSheet.create({
  mastercard: {
    width: 44,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  circle: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  circleRight: {
    marginLeft: -9,
    opacity: 0.92,
  },
  visa: {
    width: 44,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontStyle: 'italic',
    fontSize: 17,
    letterSpacing: 0.5,
  },
});

function resolveProfileHolderName(user: Record<string, any> | null | undefined): string {
  const firstName = String(user?.firstname ?? '').trim();
  const lastName = String(user?.lastname ?? '').trim();
  const fullFromParts = [firstName, lastName].filter(Boolean).join(' ').trim();
  const fallback = String(user?.name ?? user?.full_name ?? user?.username ?? '').trim();
  const normalized = (fullFromParts || fallback || 'NYZEN USER').replace(/\s+/g, ' ').trim().toUpperCase();
  if (normalized.length <= 26) return normalized;
  return normalized.slice(0, 26).trimEnd();
}

function toExistingCard(raw: any): ExistingCard | null {
  const status = String(raw?.status ?? raw?.provider_status ?? '').toLowerCase();
  if (status.includes('cancel') || status.includes('terminat')) return null;
  return {
    cardId: String(raw?.card_id ?? raw?.id ?? ''),
    name: String(raw?.name ?? raw?.card_name ?? 'NyZen Card'),
    last4: String(raw?.last4 ?? raw?.last_4 ?? '0000').slice(-4),
    theme: themeForCard(raw),
  };
}

export function VirtualCardsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { width } = useWindowDimensions();

  const [cardName, setCardName] = useState('');
  const [theme, setTheme] = useState<CardPreviewTheme>('nebula');
  const [network, setNetwork] = useState<CardNetwork>('visa');
  const [networks, setNetworks] = useState<CardNetwork[]>(['visa']);
  const [nameFocused, setNameFocused] = useState(false);
  const [existingCards, setExistingCards] = useState<ExistingCard[]>([]);
  const [cardsError, setCardsError] = useState<string | null>(null);
  const holderName = useMemo(() => resolveProfileHolderName(session?.user), [session?.user]);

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
  const total = CARD_ISSUE_FEE + CARD_FIRST_TOP_UP;

  const loadCards = useCallback(async () => {
    try {
      setCardsError(null);
      const response = await userService.getVirtualCards();
      const rows = Array.isArray(response?.cards) ? response.cards : [];
      const offered = availableNetworksFromApi(response?.available_networks);
      setNetworks(offered);
      setNetwork((current) => (offered.includes(current) ? current : offered[0]));
      setExistingCards(
        rows.map(toExistingCard).filter((card: ExistingCard | null): card is ExistingCard => card !== null),
      );
    } catch (error) {
      setCardsError(extractCardApiErrorMessage(error, 'list'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadCards();
    }, [loadCards]),
  );

  const latestCard = existingCards[0] ?? null;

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
                {existingCards.length > 1 ? `You have ${existingCards.length} cards` : 'You already have a card'}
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
        <Text style={styles.priceLine}>
          ${CARD_ISSUE_FEE} card fee + ${CARD_FIRST_TOP_UP} first top-up, which stays on your card
        </Text>
        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          onPress={() => navigation.navigate('CardDesignScreen', { cardName: cleanCardName, holderName })}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>{`Continue · $${total.toFixed(2)}`}</Text>
        </Pressable>
      </View>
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
