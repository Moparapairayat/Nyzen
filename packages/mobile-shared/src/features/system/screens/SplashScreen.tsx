import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StatusBar, StyleSheet, View } from 'react-native';
import { BrandWordmark } from '../../../ui/BrandWordmark';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

/** The colour of the native splash (apps/user/app.config.js); the two must match exactly. */
const NIGHT = '#021A17';

/**
 * The name the native splash draws, as wide as it draws it: the square splash image is shown
 * 170pt wide and the wordmark fills 52% of it. Matching it makes the hand-over invisible.
 */
const WORDMARK_WIDTH = 170 * 0.52;
const WORDMARK_SIZE = WORDMARK_WIDTH / ((486 / 143) * 1.5);

/**
 * While the session is restored. It continues the native splash rather than replacing it: the
 * same colour, the name in the same place. Only if it takes a moment does a hairline appear
 * under the name and run; a quick start shows nothing but the name.
 */
export function SplashScreen() {
  const wait = useRef(new Animated.Value(0)).current;
  const run = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const appear = Animated.sequence([
      Animated.delay(700),
      Animated.timing(wait, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]);
    const loop = Animated.loop(
      Animated.timing(run, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    );
    appear.start();
    loop.start();
    return () => {
      appear.stop();
      loop.stop();
    };
  }, [run, wait]);

  return (
    <View style={styles.screen} accessibilityLabel="NyZen is starting">
      <StatusBar barStyle="light-content" backgroundColor={NIGHT} />
      <BrandWordmark size={WORDMARK_SIZE} />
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

const TRACK = 40;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: NIGHT,
  },
  // Sits below the name without moving it off centre.
  track: {
    position: 'absolute',
    top: '50%',
    marginTop: 44,
    width: TRACK,
    height: 2,
    borderRadius: 1,
    overflow: 'hidden',
    backgroundColor: 'rgba(234,244,242,0.12)',
  },
  runner: {
    width: TRACK * 0.45,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(234,244,242,0.7)',
  },
});
