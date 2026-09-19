import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

// One ribbon, pivoting at (0, 0): up from the pivot, curling over at the top.
const RIBBON = 'M0 0 C-30 -40 -95 -120 -118 -205 C-124 -232 -100 -250 -80 -232 C-60 -190 -30 -110 0 0 Z';
// Its outer edge, which catches the light.
const EDGE = 'M0 0 C-30 -40 -95 -120 -118 -205 C-124 -232 -100 -250 -80 -232';

// A fan of ribbons, each smaller and turned a little further than the one behind.
const COUNT = 8;
const TURN = 12;
const SHRINK = 0.045;
const FIRST_TURN = -46;
const FIRST_SCALE = 0.72;

// How far the fan reaches above and to the left of the pivot at size 1, so Home can size
// it to the space it has.
export const HERO_RIBBONS_FAN_HEIGHT = 131;
export const HERO_RIBBONS_FAN_REACH = 177;

// Drawn on a 384 x 250 box whose right edge is the hero's right edge.
export const HERO_RIBBONS_WIDTH = 384;
export const HERO_RIBBONS_HEIGHT = 250;
const PIVOT_X = 400;
// The pivot sits this far past the hero's right edge.
export const HERO_RIBBONS_PIVOT_OUTSIDE = PIVOT_X - HERO_RIBBONS_WIDTH;
// Where the ribbons meet, from the top of the box; Home lines this up with its buttons.
export const HERO_RIBBONS_PIVOT_Y = 238;

/** Layered jade ribbons with lit edges: the 3D texture behind the Home balance. */
export function HeroRibbons({ size = 1, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <Svg
      pointerEvents="none"
      width={HERO_RIBBONS_WIDTH}
      height={HERO_RIBBONS_HEIGHT}
      viewBox={`0 0 ${HERO_RIBBONS_WIDTH} ${HERO_RIBBONS_HEIGHT}`}
      style={style}
    >
      <Defs>
        <LinearGradient id="heroRibbonFill" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#1BC9A6" stopOpacity={0.4} />
          <Stop offset="0.28" stopColor="#06705F" stopOpacity={0.88} />
          <Stop offset="1" stopColor="#011C18" stopOpacity={0.98} />
        </LinearGradient>
        <LinearGradient id="heroRibbonEdge" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor="#9FFFE8" stopOpacity={0.15} />
          <Stop offset="0.6" stopColor="#9FFFE8" stopOpacity={0.85} />
          <Stop offset="1" stopColor="#D9FFF6" stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <G opacity={0.85}>
        {Array.from({ length: COUNT }, (_, index) => {
          const scale = (FIRST_SCALE - index * SHRINK) * size;
          const turn = FIRST_TURN + index * TURN;
          return (
            <G key={index} transform={`translate(${PIVOT_X} ${HERO_RIBBONS_PIVOT_Y}) rotate(${turn}) scale(${scale})`}>
              <Path d={RIBBON} fill="url(#heroRibbonFill)" />
              {/* A wide faint stroke under the fine one reads as a glow. */}
              <Path
                d={EDGE}
                fill="none"
                stroke="#7FF0D8"
                strokeOpacity={0.16}
                strokeWidth={5 / scale}
                strokeLinecap="round"
              />
              <Path
                d={EDGE}
                fill="none"
                stroke="url(#heroRibbonEdge)"
                strokeWidth={1.4 / scale}
                strokeLinecap="round"
              />
            </G>
          );
        })}
      </G>
    </Svg>
  );
}
