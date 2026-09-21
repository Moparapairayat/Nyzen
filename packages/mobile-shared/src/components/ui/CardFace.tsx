import React, { useId, useMemo } from 'react';
import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { userImages } from '../../media/userImages';
import { fonts } from './theme';

/**
 * NyZen card artwork in two families. The classic cards carry a champagne-gold
 * sunburst on a deep matte base; the signature cards are flat colour with the
 * house name set huge across them, running off the edge of the card.
 */

export type CardFaceName = 'jade' | 'forest' | 'midnight' | 'burgundy' | 'signature' | 'pulse' | 'marble' | 'aurora';

type FaceSpec = {
  base: [string, string, string];
  star: string;
  /** 'rays' is the sunburst, 'wordmark' the house name, 'bars' equaliser lines, 'surface' a printed finish. */
  motif?: 'rays' | 'wordmark' | 'bars' | 'surface';
  /** The artwork a 'surface' card is printed with. */
  surface?: number;
  /** The colour the house name, or the run of bars, is set in. */
  mark?: string;
  /** The colour of the few bars that light up. */
  accent?: string;
  /** Cards whose motif fills the lower half carry the network mark up top instead. */
  markTop?: boolean;
  /** What the card's own text is written in; the default suits the dark cards. */
  ink?: CardInk;
};

/**
 * How text sits on a face: the strong colour, the quieter labels, whether it needs
 * a shadow, and how deep that shadow has to be. Busy artwork needs a deeper one.
 */
export type CardInk = { text: string; label: string; onDark: boolean; shadow?: number };

const DARK_INK: CardInk = { text: '#FFFFFF', label: '#F6E7BF', onDark: true };

const FACES: Record<CardFaceName, FaceSpec> = {
  jade: { base: ['#0E4A40', '#0B3D35', '#062A24'], star: '#0B3D35' },
  forest: { base: ['#4A5A32', '#36452A', '#212B18'], star: '#36452A' },
  midnight: { base: ['#262B31', '#181C21', '#0C0F12'], star: '#181C21' },
  burgundy: { base: ['#5C2130', '#471926', '#2C0E17'], star: '#471926' },
  signature: {
    base: ['#14401F', '#11361A', '#0C2713'],
    star: '#11361A',
    motif: 'wordmark',
    mark: '#215F2C',
    markTop: true,
    ink: { text: '#FFFFFF', label: 'rgba(255,255,255,0.74)', onDark: true },
  },
  marble: {
    base: ['#0E5A4C', '#0B3B33', '#072A24'],
    star: '#0B3B33',
    motif: 'surface',
    surface: userImages.cardMarble,
    // The pour runs from near-black to cream, so its writing carries a deeper shadow.
    ink: { text: '#FFFFFF', label: '#FFFFFF', onDark: true, shadow: 0.62 },
  },
  aurora: {
    base: ['#0E9E60', '#2AA9B4', '#EC3E94'],
    star: '#2AA9B4',
    motif: 'surface',
    surface: userImages.cardAurora,
    ink: { text: '#FFFFFF', label: '#FFFFFF', onDark: true, shadow: 0.55 },
  },
  pulse: {
    base: ['#15191B', '#0E1214', '#080B0C'],
    star: '#0E1214',
    motif: 'bars',
    mark: 'rgba(255,255,255,0.3)',
    accent: '#C8F04B',
    markTop: true,
    ink: { text: '#FFFFFF', label: 'rgba(255,255,255,0.72)', onDark: true },
  },
};

/** Some cards carry the network mark up beside the name, like the printed card. */
export function cardFaceMarkOnTop(face: CardFaceName | undefined) {
  return Boolean(FACES[face ?? 'jade']?.markTop);
}

/** The ink a face's own text should use. */
export function cardFaceInk(face: CardFaceName | undefined): CardInk {
  return FACES[face ?? 'jade']?.ink ?? DARK_INK;
}

// Champagne gold, lighter where the light catches the card.
const RAY_LIGHT = '#F6E7BF';
const RAY_DEEP = '#D2AE63';

/** Text colour that sits on the gold motif and the dark base alike. */
export const CARD_INK = '#F6E7BF';

type CardFaceProps = {
  width: number;
  height: number;
  face?: CardFaceName;
  /** Frozen or cancelled cards are shown muted. */
  dimmed?: boolean;
  /** Small tiles push the sunburst further right to leave room for text. */
  compact?: boolean;
  /** A tall card carries the sunburst in its upper half, text below. */
  orientation?: 'landscape' | 'portrait';
  style?: StyleProp<ViewStyle>;
};

export function CardFace({
  width,
  height,
  face = 'jade',
  dimmed = false,
  compact = false,
  orientation = 'landscape',
  style,
}: CardFaceProps) {
  // Unique ids so several cards on one screen never share gradients.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const colors = FACES[face] ?? FACES.jade;
  const wordmark = colors.motif === 'wordmark';
  const barred = colors.motif === 'bars';
  const printed = colors.motif === 'surface';
  const portrait = orientation === 'portrait';

  // The motif scales with the card's short side.
  const unit = portrait ? width : height;
  const cx = portrait ? width * 0.5 : width * (compact ? 0.86 : 0.78);
  const cy = portrait ? height * 0.27 : height * (compact ? 0.5 : 0.46);
  // Rays stop short of where the text sits: the left of the card, and the foot,
  // where the holder's name and the network mark are printed.
  const clearLeft = portrait ? null : width * (compact ? 0.6 : 0.5);
  const clearBottom = portrait ? height * 0.44 : height * 0.7;

  const rays = useMemo(() => {
    const inner = unit * 0.19;
    const count = 20;
    return Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Alternate long and short rays, like light breaking through.
      let length = index % 2 === 0 ? unit * (portrait ? 0.72 : 0.8) : unit * (portrait ? 0.48 : 0.52);
      if (clearLeft !== null && cos < 0) length = Math.min(length, (cx - clearLeft) / -cos);
      if (clearBottom !== null && sin > 0) length = Math.min(length, (clearBottom - cy) / sin);
      return {
        x1: cx + cos * inner,
        y1: cy + sin * inner,
        x2: cx + cos * Math.max(length, inner),
        y2: cy + sin * Math.max(length, inner),
      };
    });
  }, [unit, cx, cy, clearLeft, clearBottom]);

  // A run of fine lines standing on a gently curving floor, rising and falling like a sound wave.
  const bars = useMemo(() => {
    if (!barred) return [];
    const count = compact ? 44 : 72;
    const pad = width * 0.06;
    const step = (width - pad * 2) / (count - 1);
    // A handful of lines light up, the way an equaliser catches a peak.
    const lit = new Set(compact ? [10, 17, 22, 27, 33] : [16, 27, 35, 44, 52, 61]);
    return Array.from({ length: count }, (_, index) => {
      const t = index / (count - 1);
      const floor = (0.6 + 0.07 * Math.sin(2.1 * t + 1.2)) * height;
      // Two waves cross, and the whole run leans taller towards the right.
      const wave = 0.12 + 0.2 * Math.sin(3.6 * t + 0.6) + 0.16 * Math.sin(7.7 * t + 2.2) + 0.18 * t;
      const on = lit.has(index);
      const length = Math.max(height * 0.05, wave * height) * (on ? 1.12 : 1);
      return { x: pad + index * step, y: floor - length, height: length, on };
    });
  }, [barred, compact, height, width]);

  const heart = unit * 0.2;
  const star = unit * 0.15;
  const starPath =
    `M ${cx} ${cy - star} Q ${cx} ${cy} ${cx + star} ${cy} ` +
    `Q ${cx} ${cy} ${cx} ${cy + star} Q ${cx} ${cy} ${cx - star} ${cy} ` +
    `Q ${cx} ${cy} ${cx} ${cy - star} Z`;

  if (printed) {
    return (
      <View style={[{ width, height, overflow: 'hidden' }, style]} pointerEvents="none">
        <Image source={colors.surface} style={{ width, height }} resizeMode="cover" />
        <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <LinearGradient id={`side${uid}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#04140F" stopOpacity={0.42} />
              <Stop offset="0.62" stopColor="#04140F" stopOpacity={0.06} />
              <Stop offset="1" stopColor="#04140F" stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id={`foot${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#04140F" stopOpacity={0} />
              <Stop offset="1" stopColor="#04140F" stopOpacity={0.46} />
            </LinearGradient>
          </Defs>
          {/* The finish stays in full view; only the side and foot the card writes on
              are taken down a shade, so white writing keeps its edge. */}
          <Rect x={0} y={0} width={width} height={height} fill={`url(#side${uid})`} />
          <Rect x={0} y={height * 0.52} width={width} height={height * 0.48} fill={`url(#foot${uid})`} />
          {dimmed ? <Rect x={0} y={0} width={width} height={height} fill="#2A2F33" opacity={0.55} /> : null}
        </Svg>
      </View>
    );
  }

  return (
    <Svg width={width} height={height} style={style} pointerEvents="none">
      <Defs>
        <LinearGradient id={`base${uid}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={colors.base[0]} />
          <Stop offset="0.55" stopColor={colors.base[1]} />
          <Stop offset="1" stopColor={colors.base[2]} />
        </LinearGradient>
        <LinearGradient id={`ray${uid}`} gradientUnits="userSpaceOnUse" x1={width} y1={0} x2={width * 0.45} y2={height}>
          <Stop offset="0" stopColor={RAY_LIGHT} />
          <Stop offset="1" stopColor={RAY_DEEP} />
        </LinearGradient>
        <RadialGradient id={`sheen${uid}`} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.14} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
      </Defs>

      <Rect x={0} y={0} width={width} height={height} fill={`url(#base${uid})`} />
      <Ellipse cx={width * 0.18} cy={height * 0.05} rx={width * 0.75} ry={height * 0.85} fill={`url(#sheen${uid})`} />

      {wordmark ? (
        // Set large enough to run off the card, the way the house cards are printed.
        <SvgText
          x={width * 0.1}
          y={height * (portrait ? 0.86 : 1.12)}
          fill={colors.mark}
          opacity={0.62}
          fontFamily={fonts.bold}
          fontWeight="700"
          fontSize={height * (portrait ? 0.46 : 0.62)}
          // Set to the card's width, so the whole name reads on every phone and font.
          textLength={width * 0.84}
          lengthAdjust="spacingAndGlyphs"
        >
          nyzen
        </SvgText>
      ) : null}

      {barred
        ? bars.map((bar, index) => (
            <React.Fragment key={index}>
              <Rect
                x={bar.x}
                y={bar.y}
                width={Math.max(1.1, width * 0.0038)}
                height={bar.height}
                rx={width * 0.002}
                fill={bar.on ? colors.accent : colors.mark}
              />
            </React.Fragment>
          ))
        : null}

      {wordmark || barred ? null : (
        <>
          <G opacity={0.94}>
            {rays.map((ray, index) => (
              <React.Fragment key={index}>
                <Line
                  x1={ray.x1}
                  y1={ray.y1}
                  x2={ray.x2}
                  y2={ray.y2}
                  stroke={`url(#ray${uid})`}
                  strokeWidth={unit * 0.052}
                  strokeLinecap="round"
                />
              </React.Fragment>
            ))}
            <Circle cx={cx} cy={cy} r={heart} fill={`url(#ray${uid})`} />
          </G>
          <Path d={starPath} fill={colors.star} />
        </>
      )}

      {dimmed ? <Rect x={0} y={0} width={width} height={height} fill="#2A2F33" opacity={0.55} /> : null}
    </Svg>
  );
}
