import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, G, Image as SvgImage, LinearGradient as SvgGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
import { userImages } from '../../../assets/userImages';
import { fonts } from '../../../ui/theme';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
const AnimatedRect = Animated.createAnimatedComponent(Rect as any) as unknown as React.ComponentType<any>;

/** The colour of the native splash (apps/user/app.config.js); the two must match exactly. */
const NIGHT = '#021A17';
const INK = '#EEF5F3';

/** The wordmark's own proportions, and how wide the native splash draws it (52% of a 170pt image). */
const RATIO = 486 / 143;
const NATIVE_WIDTH = 170 * 0.52;
const WIDTH = 150;
const HEIGHT = WIDTH / RATIO;

/**
 * The fine interlaced lines printed on banknotes and cheques, the same pattern NyZen statements
 * carry: a band of waves, each a sum of two sines, every line shifted a little from the last.
 * Drawn one wavelength wider than the screen so it can drift and loop without a seam.
 */
function guillochePaths(width: number, height: number, wavelength: number, lines: number, flip: boolean) {
  const mid = height / 2;
  const paths: string[] = [];
  for (let line = 0; line < lines; line += 1) {
    const phase = (line / lines) * Math.PI * 2;
    const amp = height * 0.3 + Math.sin(phase) * height * 0.06;
    let d = '';
    for (let x = 0; x <= width + wavelength; x += 4) {
      const t = (x / wavelength) * Math.PI * 2;
      const y = mid + (flip ? -1 : 1) * (amp * Math.sin(t + phase) * 0.72 + amp * 0.28 * Math.sin(t * 3 - phase));
      d += `${x === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)} `;
    }
    paths.push(d);
  }
  return paths.join('');
}

/**
 * While the session is restored. It starts exactly where the native splash leaves off, the name
 * in the same place at the same size, then comes alive: the guilloché of a printed note surfaces
 * behind it, the name settles larger, a light runs through its letters (and only its letters),
 * and the four currencies appear beneath. If starting takes a while, the light keeps passing.
 */
export function SplashScreen() {
  const { width } = useWindowDimensions();
  const bandHeight = 240;
  const wavelength = Math.round(width * 0.62);

  const lines = useMemo(
    () => ({
      front: guillochePaths(width, bandHeight, wavelength, 16, false),
      back: guillochePaths(width, bandHeight, wavelength, 16, true),
    }),
    [width, wavelength],
  );

  const surface = useRef(new Animated.Value(0)).current;
  const settle = useRef(new Animated.Value(0)).current;
  const sheen = useRef(new Animated.Value(0)).current;
  const words = useRef(new Animated.Value(0)).current;
  const drift = useRef(new Animated.Value(0)).current;
  const wait = useRef(new Animated.Value(0)).current;
  const run = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const entrance = Animated.parallel([
      Animated.timing(surface, { toValue: 1, duration: 700, delay: 80, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(settle, { toValue: 1, duration: 900, delay: 80, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(words, { toValue: 1, duration: 520, delay: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    // The light crosses the name, rests, and crosses again for as long as the wait lasts.
    const shine = Animated.loop(
      Animated.sequence([
        Animated.delay(260),
        Animated.timing(sheen, { toValue: 1, duration: 1250, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
        Animated.delay(1100),
        Animated.timing(sheen, { toValue: 0, duration: 0, useNativeDriver: false }),
      ]),
    );
    const flow = Animated.loop(
      Animated.timing(drift, { toValue: 1, duration: 14000, easing: Easing.linear, useNativeDriver: true }),
    );
    const slow = Animated.sequence([
      Animated.delay(1400),
      Animated.timing(wait, { toValue: 1, duration: 360, useNativeDriver: true }),
    ]);
    const loader = Animated.loop(
      Animated.timing(run, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    );
    [entrance, shine, flow, slow, loader].forEach((animation) => animation.start());
    return () => [entrance, shine, flow, slow, loader].forEach((animation) => animation.stop());
  }, [drift, run, settle, sheen, surface, wait, words]);

  const start = NATIVE_WIDTH / WIDTH;
  const band = (direction: 1 | -1) => ({
    transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, direction * -wavelength] }) }],
  });

  return (
    <View style={styles.screen} accessibilityLabel="NyZen is starting">
      <StatusBar barStyle="light-content" backgroundColor={NIGHT} />

      {/* The printed band behind the name, faded at its edges into the night. */}
      <AnimatedView pointerEvents="none" style={[styles.band, { height: bandHeight, opacity: surface }]}>
        <AnimatedView style={[StyleSheet.absoluteFill, band(1)]}>
          <Svg width={width + wavelength} height={bandHeight}>
            <G stroke="rgba(110,231,200,0.11)" strokeWidth={0.8} fill="none">
              <Path d={lines.front} />
            </G>
          </Svg>
        </AnimatedView>
        <AnimatedView style={[StyleSheet.absoluteFill, { left: -wavelength }, band(-1)]}>
          <Svg width={width + wavelength} height={bandHeight}>
            <G stroke="rgba(238,245,243,0.06)" strokeWidth={0.7} fill="none">
              <Path d={lines.back} />
            </G>
          </Svg>
        </AnimatedView>
        <LinearGradient colors={[NIGHT, 'rgba(2,26,23,0)', 'rgba(2,26,23,0)', NIGHT]} locations={[0, 0.3, 0.7, 1]} style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={[NIGHT, 'rgba(2,26,23,0)', 'rgba(2,26,23,0)', NIGHT]}
          locations={[0, 0.18, 0.82, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </AnimatedView>

      {/* The name: it begins at the native splash's size and settles larger. */}
      <AnimatedView
        style={{ transform: [{ scale: settle.interpolate({ inputRange: [0, 1], outputRange: [start, 1] }) }] }}
      >
        <Svg width={WIDTH} height={HEIGHT}>
          <Defs>
            <Mask id="letters" x="0" y="0" width={WIDTH} height={HEIGHT} maskUnits="userSpaceOnUse">
              <SvgImage href={userImages.wordmark} x="0" y="0" width={WIDTH} height={HEIGHT} preserveAspectRatio="xMidYMid meet" />
            </Mask>
            <SvgGradient id="light" x1="0" y1="0" x2="1" y2="0.35">
              <Stop offset="0" stopColor={INK} stopOpacity={0} />
              <Stop offset="0.42" stopColor="#BFF7E8" stopOpacity={0} />
              <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={1} />
              <Stop offset="0.58" stopColor="#BFF7E8" stopOpacity={0} />
              <Stop offset="1" stopColor={INK} stopOpacity={0} />
            </SvgGradient>
          </Defs>
          <G mask="url(#letters)">
            <Rect x="0" y="0" width={WIDTH} height={HEIGHT} fill={INK} />
            <AnimatedRect
              y="0"
              width={WIDTH * 0.9}
              height={HEIGHT}
              fill="url(#light)"
              x={sheen.interpolate({ inputRange: [0, 1], outputRange: [-WIDTH * 0.9, WIDTH] })}
            />
          </G>
        </Svg>
      </AnimatedView>

      <AnimatedView
        style={[
          styles.currencies,
          { opacity: words, transform: [{ translateY: words.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
        ]}
      >
        {['USD', 'USDT', 'GBP', 'BDT'].map((code, index) => (
          <React.Fragment key={code}>
            {index > 0 ? <View style={styles.sep} /> : null}
            <Text style={styles.code}>{code}</Text>
          </React.Fragment>
        ))}
      </AnimatedView>

      <AnimatedView style={[styles.track, { opacity: wait }]} accessibilityElementsHidden>
        <AnimatedView
          style={[
            styles.runner,
            { transform: [{ translateX: run.interpolate({ inputRange: [0, 1], outputRange: [-TRACK, TRACK] }) }] },
          ]}
        />
      </AnimatedView>
    </View>
  );
}

const TRACK = 44;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: NIGHT,
  },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: -120,
    overflow: 'hidden',
  },
  currencies: {
    position: 'absolute',
    top: '50%',
    marginTop: HEIGHT / 2 + 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  code: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 2.4,
    color: 'rgba(238,245,243,0.55)',
  },
  sep: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(110,231,200,0.6)',
  },
  track: {
    position: 'absolute',
    bottom: 72,
    width: TRACK,
    height: 2,
    borderRadius: 1,
    overflow: 'hidden',
    backgroundColor: 'rgba(238,245,243,0.12)',
  },
  runner: {
    width: TRACK * 0.45,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(238,245,243,0.7)',
  },
});
