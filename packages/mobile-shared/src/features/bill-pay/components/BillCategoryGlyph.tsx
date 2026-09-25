import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/*
 * One drawn icon per bill category, all on a 24 grid with the same line, so the category
 * grid reads as a set. Each has one filled detail in the category's colour.
 */
const GLYPHS: Record<string, { line: string; fill?: string; dot?: [number, number, number] }> = {
  // A bulb with a spark inside.
  electricity: {
    line: 'M9.3 17.6h5.4 M10.2 20.6h3.6 M12 3.2a6.1 6.1 0 0 0-3.7 11c.6.5.9 1.1.9 1.8v1.6h5.6V16c0-.7.3-1.3.9-1.8A6.1 6.1 0 0 0 12 3.2z',
    fill: 'M12.9 6.9 10.4 10.7h2.3l-1.2 3.3 2.9-4.3h-2.2z',
  },
  // A flame, with a hotter core.
  gas: {
    line: 'M12 2.9c1 3.3 5.7 5.6 5.7 10.9a5.7 5.7 0 0 1-11.4 0c0-2.8 1.5-4.6 2.9-6 .1 1.9.9 3.1 2 3.6-.3-3.3-.1-6 .8-8.5z',
    fill: 'M12 13.1c1 1.2 2 1.9 2 3.3a2 2 0 0 1-4 0c0-1.4 1-2.1 2-3.3z',
  },
  // A drop with a shine.
  water: {
    line: 'M12 3.1c2.9 3.7 6.1 7.1 6.1 11a6.1 6.1 0 0 1-12.2 0c0-3.9 3.3-7.3 6.1-11z',
    fill: 'M9.3 14.3a.9.9 0 0 1 1.1.8 2.4 2.4 0 0 0 2 2.2.9.9 0 1 1-.3 1.8 4.2 4.2 0 0 1-3.5-3.8.9.9 0 0 1 .7-1z',
  },
  // Signal waves over a dot.
  internet: {
    line: 'M3.4 9.4a12.2 12.2 0 0 1 17.2 0 M6.4 12.5a7.9 7.9 0 0 1 11.2 0 M9.3 15.5a3.8 3.8 0 0 1 5.4 0',
    dot: [12, 18.7, 1.5],
  },
  // A screen on a stand, with its aerial.
  tv: {
    line: 'M4 7.2h16a1.6 1.6 0 0 1 1.6 1.6v8.4a1.6 1.6 0 0 1-1.6 1.6H4a1.6 1.6 0 0 1-1.6-1.6V8.8A1.6 1.6 0 0 1 4 7.2z M9 21.2h6',
    fill: 'M8.3 2.4a.9.9 0 0 1 1.3 0L12 4.8l2.4-2.4a.9.9 0 1 1 1.3 1.3l-3 3a.9.9 0 0 1-1.3 0l-3-3a.9.9 0 0 1 0-1.3z',
  },
  // A public building on its steps, with a filled pediment.
  government: {
    line: 'M3.2 10.2 12 4.7l8.8 5.5 M4.6 12.6h14.8 M3.8 20.3h16.4 M7.4 12.6v5.7 M12 12.6v5.7 M16.6 12.6v5.7 M5.4 18.3h13.2',
    fill: 'M12 6.9 8.5 9.2h7z',
  },
  // A shield with a check inside it.
  insurance: {
    line: 'M12 3.2 5.5 5.9v5.4c0 4.1 2.7 7.4 6.5 8.8 3.8-1.4 6.5-4.7 6.5-8.8V5.9z',
    fill: 'M9.2 11.3 11.2 13.3 15.4 9.1 16.6 10.3 11.2 15.7 8 12.5z',
  },
};

export function hasBillCategoryGlyph(id: string) {
  return Boolean(GLYPHS[id]);
}

/** The drawn icon for a bill category, or nothing for categories without one. */
export function BillCategoryGlyph({ id, color, size = 24 }: { id: string; color: string; size?: number }) {
  const glyph = GLYPHS[id];
  if (!glyph) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={glyph.line} fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
      {glyph.fill ? <Path d={glyph.fill} fill={color} /> : null}
      {glyph.dot ? <Circle cx={glyph.dot[0]} cy={glyph.dot[1]} r={glyph.dot[2]} fill={color} /> : null}
    </Svg>
  );
}
