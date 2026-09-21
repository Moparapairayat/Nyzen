import React from 'react';
import { Image, StyleProp, ViewStyle } from 'react-native';
import { userImages } from '../../media/userImages';

/*
 * The NyZen logotype — the slashed mark and the name — as one piece. The artwork
 * is white, which is how it is printed on a card; a colour can be passed for the
 * rare place that needs a different ink.
 */

type BrandWordmarkProps = {
  /** Cap height of the name; the rest of the artwork follows from it. */
  size: number;
  /** A different ink, for light backgrounds. */
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/** The artwork's own proportions (486 x 143). */
const RATIO = 486 / 143;

export function BrandWordmark({ size, color, style }: BrandWordmarkProps) {
  // The artwork is taller than the letters: the mark runs above and below them.
  const height = size * 1.5;

  return (
    <Image
      source={userImages.wordmark}
      style={[{ width: height * RATIO, height, tintColor: color ?? '#FFFFFF' }, style]}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
      accessibilityLabel="NyZen"
    />
  );
}
