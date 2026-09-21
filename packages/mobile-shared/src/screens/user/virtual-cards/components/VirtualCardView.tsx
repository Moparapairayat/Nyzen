import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BrandWordmark, fonts, radius } from '../../../../components/ui';
import { AppIcon } from '../../../../components/ui/AppIcon';
import { CardFace, CardFaceName, CardInk, cardFaceInk, cardFaceMarkOnTop } from '../../../../components/ui/CardFace';
import { useTheme } from '../../../../hooks/useTheme';

export type VirtualCardPalette = 'deepGreen' | 'nebula' | 'sunset' | 'signature' | 'pulse' | 'marble' | 'aurora';

// Card designs a user can pick map onto the NyZen card faces; the default
// ("nebula") is the brand's jade card.
const FACE_FOR_PALETTE: Record<VirtualCardPalette, CardFaceName> = {
  nebula: 'jade',
  deepGreen: 'forest',
  sunset: 'burgundy',
  signature: 'signature',
  pulse: 'pulse',
  marble: 'marble',
  aurora: 'aurora',
};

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
  brand?: string;
  palette?: VirtualCardPalette;
  /** The product printed on the card: ours are funded first, so 'Debit'. */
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
  brand,
  palette = 'nebula',
  kind = 'Debit',
}: VirtualCardViewProps) {
  const { shadows } = useTheme();
  const cardWidth = width ?? 320;
  const faceName = FACE_FOR_PALETTE[palette] ?? 'jade';
  const ink = cardFaceInk(faceName);
  const styles = useMemo(() => createStyles(cardWidth, height, ink), [cardWidth, height, ink]);

  const rawNumber = cardNumber ? cardNumber.replace(/\s+/g, '') : '';
  // The right half carries the sunburst, so the masked number stays short.
  const displayNumber = showFullNumber && rawNumber ? rawNumber.replace(/(.{4})/g, '$1 ').trim() : `••••  ${last4}`;
  const isMastercard = String(brand ?? '')
    .toLowerCase()
    .includes('master');
  const canceled = status === 'canceled';
  const markOnTop = cardFaceMarkOnTop(faceName);

  const networkMark = (
    <View style={styles.networkBlock}>
      {/* What a real card prints above its network mark: the product it is. */}
      <Text style={styles.kind}>{kind.toUpperCase()}</Text>
      {isMastercard ? (
        <View style={styles.mastercard}>
          <View style={[styles.mcCircle, { backgroundColor: '#EB001B' }]} />
          <View style={[styles.mcCircle, styles.mcCircleRight, { backgroundColor: '#F79E1B' }]} />
        </View>
      ) : (
        <Text style={styles.visa}>VISA</Text>
      )}
    </View>
  );

  return (
    <View style={[styles.wrapper, shadows.lift, { width: cardWidth, height }]}>
      <View style={styles.card}>
        <CardFace width={cardWidth} height={height} face={faceName} dimmed={canceled} style={StyleSheet.absoluteFill} />

        <View style={styles.content}>
          <View style={styles.topRow}>
            <View style={styles.brandBlock}>
              <BrandWordmark size={Math.round(height * 0.085)} color={ink.onDark ? undefined : ink.text} />
            </View>
            {markOnTop ? networkMark : null}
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
              <AppIcon name="wifi" size={Math.round(height * 0.1)} color={ink.label} weight="bold" />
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
            {markOnTop ? null : networkMark}
          </View>
        </View>
      </View>
    </View>
  );
}

// Keeps light text readable over the artwork behind it; light cards need none.
const shadowFor = (ink: CardInk) => {
  const depth = ink.shadow ?? 0.35;
  return ink.onDark
    ? {
        textShadowColor: `rgba(0,0,0,${depth})`,
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: depth > 0.5 ? 5 : 3,
      }
    : {};
};

const createStyles = (width: number, height: number, ink: CardInk) => {
  const legible = shadowFor(ink);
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
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    brandBlock: {
      alignSelf: 'flex-start',
      maxWidth: '58%',
    },
    visa: {
      fontFamily: fonts.bold,
      fontStyle: 'italic',
      fontSize: Math.round(height * 0.1),
      letterSpacing: 0.5,
      color: ink.text,
      ...legible,
    },
    networkBlock: {
      marginLeft: 'auto',
      alignItems: 'flex-end',
    },
    kind: {
      marginBottom: 3,
      fontFamily: fonts.regular,
      fontSize: Math.max(8, Math.round(height * 0.04)),
      letterSpacing: 1,
      color: ink.label,
      opacity: 0.85,
      ...legible,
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
      color: ink.text,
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
      color: ink.label,
      opacity: 0.85,
      ...legible,
    },
    value: {
      marginTop: 2,
      fontFamily: fonts.bold,
      fontSize: Math.max(10, Math.round(height * 0.058)),
      letterSpacing: 0.8,
      color: ink.text,
      ...legible,
    },
  });
};
