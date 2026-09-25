import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from '../../../ui/AppIcon';
import { CardFace } from '../../../ui/CardFace';
import { UserAvatar, fonts, radius, spacing } from '../../../ui';
import { formatCurrencyAmount, type CurrencyCode } from '../../../lib/money/currencyStore';
import { countryFlag } from '../../../lib/data/countryDirectory';
import { useTheme } from '../../../lib/hooks/useTheme';
import { TransactionRow } from '../../transactions/components/TransactionRow';
import type { HistoryTransaction } from '../../transactions/history';
import { parseTxDate, txDayLabel } from '../../transactions/txFormat';
import type { HomeCard, QuickContact } from '../homeData';

/* The sections under the balance on the home screen: cards, quick transfer and recent activity. */

const CARD_TILE = { width: 164, height: 104 };
const PROMO_GRADIENT = ['#062B27', '#00695D', '#14A58E'] as const;

function useStyles() {
  const { colors, isDark } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors, isDark), [colors, isDark]) };
}

/** A section title with "See all". */
export function SectionHeader({
  title,
  onSeeAll,
  seeAllLabel,
  spaced,
}: {
  title: string;
  onSeeAll: () => void;
  seeAllLabel: string;
  /** Extra room above, for every section but the first. */
  spaced?: boolean;
}) {
  const { colors, styles } = useStyles();
  return (
    <View style={[styles.sectionHeader, spaced && styles.sectionSpacing]}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Pressable
        style={styles.seeAll}
        onPress={onSeeAll}
        accessibilityRole="button"
        accessibilityLabel={seeAllLabel}
        hitSlop={10}
      >
        <Text style={styles.seeAllText}>See all</Text>
        <AppIcon name="chevronRight" size={14} color={colors.body} weight="bold" />
      </Pressable>
    </View>
  );
}

/** Mastercard's two overlapping circles, drawn rather than shipped as an image. */
function MastercardMark() {
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#EB001B' }} />
      <View
        style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#F79E1B', marginLeft: -7, opacity: 0.92 }}
      />
    </View>
  );
}

/** The cards as small tiles in a row, with one more to get a card; a promotion when there are none yet. */
export function CardsStrip({
  cards,
  loading,
  showBalance,
  onOpen,
  onGetCard,
}: {
  cards: HomeCard[];
  loading: boolean;
  showBalance: boolean;
  onOpen: (card: HomeCard) => void;
  onGetCard: () => void;
}) {
  const { colors, styles } = useStyles();
  if (loading) {
    return (
      <View style={styles.cardsRow}>
        <View style={[styles.cardTile, styles.skeleton]} />
        <View style={[styles.cardTile, styles.skeleton]} />
      </View>
    );
  }
  if (!cards.length) {
    return (
      <Pressable
        style={({ pressed }) => [pressed && styles.pressed]}
        onPress={onGetCard}
        accessibilityRole="button"
        accessibilityLabel="Get your NyZen card"
      >
        <LinearGradient colors={PROMO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cardPromo}>
          <View style={styles.cardPromoText}>
            <Text style={styles.cardPromoTitle}>Get your NyZen card</Text>
            <Text style={styles.cardPromoSubtitle}>
              A virtual card in minutes. Pay online worldwide in any currency.
            </Text>
            <View style={styles.cardPromoButton}>
              <Text style={styles.cardPromoButtonText}>Get a card</Text>
              <AppIcon name="arrowRight" size={14} color="#0E1B1F" weight="bold" />
            </View>
          </View>
          <View style={styles.cardPromoArt}>
            <AppIcon name="card" size={44} color={colors.white} duotoneOpacity={0.3} />
          </View>
        </LinearGradient>
      </Pressable>
    );
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.cardsRow}
      style={styles.bleedRow}
    >
      {cards.map((card, index) => {
        const balance = formatCurrencyAmount(card.balance, card.currency as CurrencyCode);
        return (
          <Pressable
            key={card.id || `card-${index}`}
            onPress={() => onOpen(card)}
            accessibilityRole="button"
            accessibilityLabel={`${card.brand === 'visa' ? 'Visa' : 'Mastercard'} ${card.kind.toLowerCase()} card ending ${card.last4}, balance ${balance}${card.frozen ? ', frozen' : ''}`}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <View style={styles.cardTile}>
              <CardFace
                width={CARD_TILE.width}
                height={CARD_TILE.height}
                face={card.face}
                dimmed={card.frozen}
                compact
                style={StyleSheet.absoluteFill}
              />
              {/* The sunburst fills the right half, so text stays on the left. */}
              <View style={styles.cardTop}>
                {card.brand === 'visa' ? <Text style={styles.visaMark}>VISA</Text> : <MastercardMark />}
              </View>
              <View>
                <Text style={styles.cardBalance} numberOfLines={1}>
                  {showBalance ? balance : '••••'}
                </Text>
                <View style={styles.cardMetaRow}>
                  <Text style={styles.cardKind}>
                    •• {card.last4} · {card.kind}
                  </Text>
                  {card.frozen ? (
                    <View style={styles.frozenBadge}>
                      <AppIcon name="snow" size={10} color={colors.white} weight="bold" />
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          </Pressable>
        );
      })}
      <Pressable
        style={({ pressed }) => [styles.cardTile, styles.addCardTile, pressed && styles.pressed]}
        onPress={onGetCard}
        accessibilityRole="button"
        accessibilityLabel="Get a new card"
      >
        <View style={styles.addCardIcon}>
          <AppIcon name="addMoney" size={20} color={colors.primary} weight="bold" />
        </View>
        <Text style={styles.addCardText}>Get a card</Text>
      </Pressable>
    </ScrollView>
  );
}

/** People paid recently, one tap from paying again; "New" starts with someone else. */
export function QuickTransferRow({
  contacts,
  loading,
  onNew,
  onPick,
}: {
  contacts: QuickContact[];
  loading: boolean;
  onNew: () => void;
  onPick: (contact: QuickContact) => void;
}) {
  const { colors, styles } = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.contactsRow}
      style={styles.bleedRow}
    >
      <Pressable
        style={styles.contactItem}
        onPress={onNew}
        accessibilityRole="button"
        accessibilityLabel="Send to someone new"
      >
        <View style={styles.newContact}>
          <AppIcon name="arrowRight" size={22} color={colors.white} weight="bold" />
        </View>
        <Text style={styles.contactName}>New</Text>
      </Pressable>
      {loading
        ? [0, 1, 2, 3].map((key) => (
            <View key={key} style={styles.contactItem}>
              <View style={[styles.contactSkeleton, styles.skeleton]} />
            </View>
          ))
        : contacts.map((contact) => {
            const flag = countryFlag(contact.countryCode);
            return (
              <Pressable
                key={contact.key}
                style={styles.contactItem}
                onPress={() => onPick(contact)}
                accessibilityRole="button"
                accessibilityLabel={`Send money to ${contact.name}`}
              >
                <View>
                  <UserAvatar
                    user={{ avatar: contact.avatarUrl }}
                    name={contact.name}
                    size={52}
                    imageSize={52}
                    preferInitials
                  />
                  {flag ? (
                    <View style={styles.flagBadge}>
                      <Text style={styles.flagBadgeText}>{flag}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.contactName} numberOfLines={1}>
                  {contact.name.split(' ')[0]}
                </Text>
              </Pressable>
            );
          })}
    </ScrollView>
  );
}

/** The last few transactions under their day. */
export function RecentActivity({
  transactions,
  loading,
  onOpen,
}: {
  transactions: HistoryTransaction[];
  loading: boolean;
  onOpen: (tx: HistoryTransaction) => void;
}) {
  const { styles } = useStyles();
  if (loading) {
    return (
      <>
        {[0, 1, 2].map((key) => (
          <View key={key} style={styles.txRow}>
            <View style={[styles.txIcon, styles.skeleton]} />
            <View style={styles.txText}>
              <View style={[styles.skeletonLine, styles.skeleton, { width: '55%' }]} />
              <View style={[styles.skeletonLine, styles.skeleton, { width: '35%' }]} />
            </View>
          </View>
        ))}
      </>
    );
  }
  if (!transactions.length) {
    return <Text style={styles.emptyText}>No transactions yet. Your activity will show up here.</Text>;
  }
  return (
    <>
      {transactions.map((tx, index) => {
        const day = txDayLabel(parseTxDate(tx.createdAt));
        const previous = index > 0 ? txDayLabel(parseTxDate(transactions[index - 1].createdAt)) : null;
        return (
          <View key={tx.id}>
            {day !== previous ? <Text style={styles.dayLabel}>{day}</Text> : null}
            <TransactionRow tx={tx} timeStyle="clock" onPress={() => onOpen(tx)} />
          </View>
        );
      })}
    </>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    bleedRow: {
      marginHorizontal: -spacing.m,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s + 4,
    },
    sectionSpacing: {
      marginTop: spacing.l,
    },
    sectionTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    seeAll: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    seeAllText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    cardsRow: {
      flexDirection: 'row',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m,
    },
    cardTile: {
      width: CARD_TILE.width,
      height: CARD_TILE.height,
      borderRadius: radius.l + 2,
      padding: spacing.m - 4,
      justifyContent: 'space-between',
      overflow: 'hidden',
    },
    cardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    visaMark: {
      fontSize: 15,
      fontFamily: fonts.bold,
      fontStyle: 'italic',
      color: colors.white,
      letterSpacing: 0.5,
    },
    cardBalance: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.white,
      textShadowColor: 'rgba(0,0,0,0.35)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 3,
    },
    cardMetaRow: {
      marginTop: 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    cardKind: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    frozenBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.max,
      backgroundColor: 'rgba(96,165,250,0.35)',
    },
    addCardTile: {
      width: 112,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.border,
      backgroundColor: colors.surfaceAlt,
    },
    addCardIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    addCardText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cardPromo: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.xl,
      padding: spacing.m,
      overflow: 'hidden',
    },
    cardPromoText: {
      flex: 1,
    },
    cardPromoTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    cardPromoSubtitle: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.78)',
    },
    cardPromoButton: {
      marginTop: spacing.s + 4,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.m - 2,
      height: 34,
      borderRadius: radius.max,
      backgroundColor: colors.accent,
    },
    cardPromoButtonText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#0E1B1F',
    },
    cardPromoArt: {
      width: 72,
      height: 72,
      borderRadius: 36,
      marginLeft: spacing.s,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.10)',
    },
    contactsRow: {
      flexDirection: 'row',
      gap: spacing.m - 2,
      paddingHorizontal: spacing.m,
    },
    contactItem: {
      width: 58,
      alignItems: 'center',
    },
    newContact: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    contactName: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.body,
      maxWidth: 60,
    },
    contactSkeleton: {
      width: 52,
      height: 52,
      borderRadius: 26,
    },
    flagBadge: {
      position: 'absolute',
      right: -2,
      bottom: -2,
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    flagBadgeText: {
      fontSize: 12,
    },
    dayLabel: {
      marginTop: spacing.s,
      marginBottom: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    txRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      gap: spacing.s + 4,
    },
    txIcon: {
      width: 44,
      height: 44,
      borderRadius: radius.m + 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    txText: {
      flex: 1,
      gap: 3,
    },
    emptyText: {
      marginTop: spacing.m,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    skeleton: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : colors.border,
    },
    skeletonLine: {
      height: 10,
      borderRadius: 5,
    },
  });
