import React, { useId, useMemo } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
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
} from 'react-native-svg';

/**
 * NyZen card artwork: a deep, matte base with a champagne-gold sunburst and a
 * four-point star at its heart. Every card design shares the motif; only the
 * base colour changes, so any card reads as a NyZen card at a glance.
 */

export type CardFaceName = 'jade' | 'forest' | 'emerald' | 'teal' | 'midnight' | 'navy' | 'burgundy';

const FACES: Record<CardFaceName, { base: [string, string, string]; star: string }> = {
  jade: { base: ['#0E4A40', '#0B3D35', '#062A24'], star: '#0B3D35' },
  forest: { base: ['#4A5A32', '#36452A', '#212B18'], star: '#36452A' },
  emerald: { base: ['#12634F', '#0D4E3F', '#073A2F'], star: '#0D4E3F' },
  teal: { base: ['#115863', '#0C4751', '#07323A'], star: '#0C4751' },
  midnight: { base: ['#262B31', '#181C21', '#0C0F12'], star: '#181C21' },
  navy: { base: ['#1C2F55', '#142342', '#0A152A'], star: '#142342' },
  burgundy: { base: ['#5C2130', '#471926', '#2C0E17'], star: '#471926' },
};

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
  const portrait = orientation === 'portrait';

  // The motif scales with the card's short side.
  const unit = portrait ? width : height;
  const cx = portrait ? width * 0.5 : width * (compact ? 0.86 : 0.78);
  const cy = portrait ? height * 0.27 : height * (compact ? 0.5 : 0.46);
  // Rays stop short of where the text sits: the left of a wide card, the
  // lower half of a tall one.
  const clearLeft = portrait ? null : width * (compact ? 0.6 : 0.5);
  const clearBottom = portrait ? height * 0.44 : null;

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

  const heart = unit * 0.2;
  const star = unit * 0.15;
  const starPath =
    `M ${cx} ${cy - star} Q ${cx} ${cy} ${cx + star} ${cy} ` +
    `Q ${cx} ${cy} ${cx} ${cy + star} Q ${cx} ${cy} ${cx - star} ${cy} ` +
    `Q ${cx} ${cy} ${cx} ${cy - star} Z`;

  return (
    <Svg width={width} height={height} style={style} pointerEvents="none">
      <Defs>
        <LinearGradient id={`base${uid}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={colors.base[0]} />
          <Stop offset="0.55" stopColor={colors.base[1]} />
          <Stop offset="1" stopColor={colors.base[2]} />
        </LinearGradient>
        <LinearGradient
          id={`ray${uid}`}
          gradientUnits="userSpaceOnUse"
          x1={width}
          y1={0}
          x2={width * 0.45}
          y2={height}
        >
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

      {dimmed ? <Rect x={0} y={0} width={width} height={height} fill="#2A2F33" opacity={0.55} /> : null}
    </Svg>
  );
}
