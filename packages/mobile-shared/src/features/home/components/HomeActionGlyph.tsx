import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type HomeActionGlyphName = 'add' | 'request' | 'send' | 'more';

type HomeActionGlyphProps = {
  name: HomeActionGlyphName;
  size?: number;
  /** The main line colour. */
  color?: string;
  /** The one bright detail each glyph carries. */
  accent?: string;
};

// Deep jade for marks drawn on top of the accent.
const INK = '#023730';

/**
 * The Home money actions, drawn as one set on a 24 grid: the same thin line as
 * the ring around them, rounded ends, and a single mint detail each.
 */
export function HomeActionGlyph({ name, size = 26, color = '#FFFFFF', accent = '#7FF0D8' }: HomeActionGlyphProps) {
  const line = {
    stroke: color,
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  const lit = { ...line, stroke: accent };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'add' ? (
        <>
          {/* A wallet with a card tucked behind it, and a plus badge. */}
          <Rect x={2.25} y={9} width={14.5} height={11} rx={2.75} {...line} />
          <Path d="M4.75 9 L12.4 6.45 A1.25 1.25 0 0 1 14 7.6 V9" {...line} />
          <Path d="M16.75 12.75 H13.75 A1.75 1.75 0 0 0 13.75 16.25 H16.75" {...line} />
          <Circle cx={19.5} cy={5.5} r={3.6} fill={accent} />
          <Path d="M19.5 3.9 V7.1 M17.9 5.5 H21.1" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
        </>
      ) : null}

      {name === 'request' ? (
        <>
          {/* A banknote, and money coming in down to the left: send's mirror. */}
          <Rect x={2.25} y={9.5} width={15.5} height={10} rx={2.25} {...line} />
          <Circle cx={10} cy={14.5} r={2.25} {...line} />
          <Path d="M5.25 14.5 H5.3 M14.7 14.5 H14.75" {...line} strokeOpacity={0.6} />
          <Path d="M20.75 2.75 L16.25 7.25 M16.25 3.25 V7.25 H20.25" {...lit} />
        </>
      ) : null}

      {name === 'send' ? (
        <>
          {/* A banknote, and money leaving up and to the right. */}
          <Rect x={2.25} y={9.5} width={15.5} height={10} rx={2.25} {...line} />
          <Circle cx={10} cy={14.5} r={2.25} {...line} />
          <Path d="M5.25 14.5 H5.3 M14.7 14.5 H14.75" {...line} strokeOpacity={0.6} />
          <Path d="M16.25 7.25 L20.75 2.75 M16.75 2.75 H20.75 V6.75" {...lit} />
        </>
      ) : null}

      {name === 'more' ? (
        <>
          <Circle cx={7} cy={7} r={3.25} {...line} />
          <Circle cx={17} cy={7} r={3.25} {...lit} />
          <Circle cx={7} cy={17} r={3.25} {...line} />
          <Circle cx={17} cy={17} r={3.25} {...line} />
        </>
      ) : null}
    </Svg>
  );
}
