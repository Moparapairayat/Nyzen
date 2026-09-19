import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { fonts, radius } from '../../../../components/ui';
import { AppIcon } from '../../../../components/ui/AppIcon';
import { CARD_INK, CardFace, CardFaceName } from '../../../../components/ui/CardFace';
import { useTheme } from '../../../../hooks/useTheme';

export type VirtualCardPalette =
  | 'deepGreen'
  | 'tealGlass'
  | 'nebula'
  | 'midnight'
  | 'ocean'
  | 'sunset'
  | 'islamic'
  | 'emerald';

// Card designs a user can pick map onto the NyZen card faces; the default
// ("nebula") is the brand's jade card.
const FACE_FOR_PALETTE: Record<VirtualCardPalette, CardFaceName> = {
  nebula: 'jade',
  deepGreen: 'forest',
  emerald: 'teal',
  islamic: 'emerald',
  tealGlass: 'teal',
  midnight: 'midnight',
  ocean: 'navy',
  sunset: 'burgundy',
};

// A classic serif gives the wordmark the engraved look of a metal card.
const WORDMARK_FONT = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

type VirtualCardViewProps = {
  holderName: string;
  cardNumber?: string;
  last4: string;
  balance: string;
  validFrom: string;
  validThru: string;
  status?: 'active' | 'canceled';
  showFullNumber?: boolean;
  cvv?: string;
  width?: number;
  height?: number;
  cardName?: string;
  brand?: string;
  palette?: VirtualCardPalette;
  /** "Virtual" or "Physical"; printed like the DEBIT mark on a bank card. */
  kind?: string;
};

export function VirtualCardView({
  holderName,
  cardNumber,
  last4,
  validThru,
  status = 'active',
  showFullNumber = false,
  cvv = '***',
  width,
  height = 232,
  cardName,
  brand,
  palette = 'nebula',
  kind = 'Virtual',
}: VirtualCardViewProps) {
  const { shadows } = useTheme();
  const cardWidth = width ?? 320;
  const styles = useMemo(() => createStyles(cardWidth, height), [cardWidth, height]);

  const rawNumber = cardNumber ? cardNumber.replace(/\s+/g, '') : '';
  // The right half carries the sunburst, so the masked number stays short.
  const displayNumber = showFullNumber && rawNumber ? rawNumber.replace(/(.{4})/g, '$1 ').trim() : `••••  ${last4}`;
  const isMastercard = String(brand ?? '').toLowerCase().includes('master');
  const canceled = status === 'canceled';

  return (
    <View style={[styles.wrapper, shadows.lift, { width: cardWidth, height }]}>
      <View style={styles.card}>
        <CardFace
          width={cardWidth}
          height={height}
          face={FACE_FOR_PALETTE[palette] ?? 'jade'}
          dimmed={canceled}
          style={StyleSheet.absoluteFill}
        />

        <View style={styles.content}>
          <View style={styles.brandBlock}>
            <Text style={styles.wordmark}>NYZEN</Text>
            <Text style={styles.cardName} numberOfLines={1}>
              {canceled ? 'CANCELED' : (cardName ?? `${kind} card`).toUpperCase()}
            </Text>
          </View>

          <View style={styles.chipRow}>
            <LinearGradient
              colors={['#E9EBEE', '#B9BEC4', '#DADDE1']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.chip}
            >
              <View style={styles.chipLineH} />
              <View style={[styles.chipLineH, styles.chipLineLower]} />
              <View style={styles.chipLineV} />
            </LinearGradient>
            <View style={styles.contactless}>
              <AppIcon name="wifi" size={Math.round(height * 0.1)} color={CARD_INK} weight="bold" />
            </View>
          </View>

          <Text
            style={[styles.number, !showFullNumber && styles.numberShort]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {displayNumber}
          </Text>

          <View style={styles.bottomRow}>
            <View style={styles.holderBlock}>
              <Text style={styles.label}>CARD HOLDER</Text>
              <Text style={styles.value} numberOfLines={1}>
                {holderName}
              </Text>
            </View>
            <View>
              <Text style={styles.label}>VALID THRU</Text>
              <Text style={styles.value}>{validThru}</Text>
            </View>
            {showFullNumber ? (
              <View>
                <Text style={styles.label}>CVV</Text>
                <Text style={styles.value}>{cvv}</Text>
              </View>
            ) : null}
            <View style={styles.networkBlock}>
              {isMastercard ? (
                <View style={styles.mastercard}>
                  <View style={[styles.mcCircle, { backgroundColor: '#EB001B' }]} />
                  <View style={[styles.mcCircle, styles.mcCircleRight, { backgroundColor: '#F79E1B' }]} />
                </View>
              ) : (
                <Text style={styles.visa}>VISA</Text>
              )}
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

// Keeps white text readable where it crosses the gold rays.
const legible = {
  textShadowColor: 'rgba(0,0,0,0.35)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 3,
};

const createStyles = (width: number, height: number) => {
  // Everything scales with the card, so a small preview looks like a big one.
  const pad = Math.round(width * 0.065);
  return StyleSheet.create({
    wrapper: {
      borderRadius: radius.xl,
    },
    card: {
      flex: 1,
      borderRadius: radius.xl,
      overflow: 'hidden',
    },
    content: {
      flex: 1,
      paddingHorizontal: pad,
      paddingTop: pad * 0.85,
      paddingBottom: pad * 0.8,
      justifyContent: 'space-between',
    },
    brandBlock: {
      alignSelf: 'flex-start',
      maxWidth: '58%',
    },
    wordmark: {
      fontFamily: WORDMARK_FONT,
      fontSize: Math.round(height * 0.115),
      letterSpacing: Math.round(height * 0.02),
      color: CARD_INK,
    },
    cardName: {
      marginTop: 2,
      fontFamily: WORDMARK_FONT,
      fontSize: Math.max(9, Math.round(height * 0.048)),
      letterSpacing: Math.max(1, Math.round(height * 0.008)),
      color: 'rgba(246,231,191,0.75)',
    },
    visa: {
      fontFamily: fonts.bold,
      fontStyle: 'italic',
      fontSize: Math.round(height * 0.1),
      letterSpacing: 0.5,
      color: '#FFFFFF',
      ...legible,
    },
    networkBlock: {
      marginLeft: 'auto',
    },
    mastercard: {
      flexDirection: 'row',
    },
    mcCircle: {
      width: Math.round(height * 0.13),
      height: Math.round(height * 0.13),
      borderRadius: Math.round(height * 0.065),
    },
    mcCircleRight: {
      marginLeft: -Math.round(height * 0.05),
      opacity: 0.92,
    },
    chipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Math.round(width * 0.03),
    },
    chip: {
      width: Math.round(height * 0.2),
      height: Math.round(height * 0.155),
      borderRadius: Math.round(height * 0.03),
      overflow: 'hidden',
      justifyContent: 'center',
    },
    chipLineH: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: '33%',
      height: 1,
      backgroundColor: 'rgba(90,96,104,0.45)',
    },
    chipLineLower: {
      top: '66%',
    },
    chipLineV: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: '45%',
      width: 1,
      backgroundColor: 'rgba(90,96,104,0.45)',
    },
    contactless: {
      transform: [{ rotate: '90deg' }],
      opacity: 0.85,
    },
    number: {
      fontFamily: fonts.bold,
      fontSize: Math.round(height * 0.085),
      letterSpacing: 1.5,
      color: '#FFFFFF',
      ...legible,
    },
    numberShort: {
      alignSelf: 'flex-start',
      letterSpacing: 2.5,
    },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: pad * 0.6,
    },
    holderBlock: {
      flexShrink: 1,
      maxWidth: '45%',
    },
    label: {
      fontFamily: fonts.regular,
      fontSize: Math.max(8, Math.round(height * 0.04)),
      letterSpacing: 1,
      color: 'rgba(246,231,191,0.7)',
    },
    value: {
      marginTop: 2,
      fontFamily: fonts.bold,
      fontSize: Math.max(10, Math.round(height * 0.058)),
      letterSpacing: 0.8,
      color: '#FFFFFF',
      ...legible,
    },
  });
};
