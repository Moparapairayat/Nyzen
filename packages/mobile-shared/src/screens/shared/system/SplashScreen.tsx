import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StatusBar, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { fonts } from '../../../components/ui/theme';
import { nyzenMarkDataUri } from '../../../media/nyzenMarkBase64';

/**
 * First screen while the app restores the session: the NyZen mark on the
 * brand's midnight jade, with a quiet three-dot pulse.
 */
export function SplashScreen() {
  const pulse = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

  useEffect(() => {
    Animated.timing(reveal, {
      toValue: 1,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1200,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reveal]);

  // Each dot peaks a third of a cycle after the one before it.
  const dotOpacity = (offset: number) =>
    pulse.interpolate({
      inputRange: [0, offset, offset + 0.2, offset + 0.4, 1],
      outputRange: [0.3, 0.3, 1, 0.3, 0.3],
      extrapolate: 'clamp',
    });

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#01443D', '#021A17', '#010B0A']}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Svg pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="splashGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#2FD3B5" stopOpacity={0.28} />
            <Stop offset="1" stopColor="#2FD3B5" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="44%" rx="70%" ry="32%" fill="url(#splashGlow)" />
      </Svg>

      <AnimatedView
        style={[
          styles.center,
          {
            opacity: reveal,
            transform: [{ scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
          },
        ]}
      >
        <View style={styles.markWrap}>
          <Image source={{ uri: nyzenMarkDataUri }} style={styles.mark} resizeMode="contain" fadeDuration={0} />
        </View>
        <Text style={styles.wordmark}>NyZen</Text>
        <Text style={styles.tagline}>Banking without borders</Text>
      </AnimatedView>

      <View style={styles.footer} accessibilityLabel="Loading">
        <View style={styles.dots}>
          {[0, 0.2, 0.4].map((offset) => (
            <AnimatedView key={offset} style={[styles.dot, { opacity: dotOpacity(offset) }]} />
          ))}
        </View>
        <Text style={styles.wait}>Please wait…</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#021A17',
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
  },
  markWrap: {
    width: 112,
    height: 112,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  mark: {
    width: 76,
    height: 76,
    borderRadius: 20,
  },
  wordmark: {
    marginTop: 22,
    fontSize: 34,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  tagline: {
    marginTop: 6,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: 'rgba(234,244,242,0.62)',
    letterSpacing: 0.4,
  },
  footer: {
    position: 'absolute',
    bottom: 64,
    alignItems: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#5EDCC4',
  },
  wait: {
    marginTop: 12,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: 'rgba(234,244,242,0.55)',
  },
});
