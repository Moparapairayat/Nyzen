import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { BrandWordmark } from '../../../components/ui/BrandWordmark';
import { CardFace } from '../../../components/ui/CardFace';
import { fonts } from '../../../components/ui/theme';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

/**
 * First screen while the app restores the session: two NyZen cards rise out of the
 * dark, the name is struck across them, and a thin light runs while it waits.
 */
export function SplashScreen() {
  const { width, height } = useWindowDimensions();
  const cardWidth = Math.min(width * 0.62, 260);
  const cardHeight = Math.round(cardWidth * 0.63);
  const styles = useMemo(() => createStyles(), []);

  const rise = useRef(new Animated.Value(0)).current;
  const name = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0)).current;
  const track = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.spring(rise, { toValue: 1, friction: 8, tension: 46, useNativeDriver: true }),
      Animated.timing(name, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(shine, { toValue: 1, duration: 760, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]).start();

    // The glow behind the cards breathes, and a light runs along the track,
    // both for as long as the session takes to come back.
    const glow = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(breath, {
          toValue: 0,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    const runner = Animated.loop(
      Animated.timing(track, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    );
    glow.start();
    runner.start();
    return () => {
      glow.stop();
      runner.stop();
    };
  }, [breath, name, rise, shine, track]);

  const back = {
    opacity: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }),
    transform: [
      { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [70, -18] }) },
      { translateX: rise.interpolate({ inputRange: [0, 1], outputRange: [0, -22] }) },
      { rotate: rise.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-11deg'] }) },
      { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.88, 0.94] }) },
    ],
  };

  const front = {
    opacity: rise,
    transform: [
      { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [90, 12] }) },
      { translateX: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) },
      { rotate: rise.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '6deg'] }) },
      { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
    ],
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#01443D', '#021A17', '#010B0A']}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      <AnimatedView
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }),
            transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.06] }) }],
          },
        ]}
      >
        <Svg style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="splashGlow" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#2FD3B5" stopOpacity={0.3} />
              <Stop offset="1" stopColor="#2FD3B5" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx="50%" cy="42%" rx="72%" ry="34%" fill="url(#splashGlow)" />
        </Svg>
      </AnimatedView>

      <View style={[styles.stage, { height: height * 0.42 }]}>
        <AnimatedView style={[styles.card, back]}>
          <CardFace width={cardWidth} height={cardHeight} face="signature" style={StyleSheet.absoluteFill} />
        </AnimatedView>
        <AnimatedView style={[styles.card, front]}>
          <CardFace width={cardWidth} height={cardHeight} face="jade" style={StyleSheet.absoluteFill} />
        </AnimatedView>
      </View>

      <AnimatedView
        style={[
          styles.brand,
          {
            opacity: name,
            transform: [{ translateY: name.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
          },
        ]}
      >
        <View style={styles.wordmarkClip}>
          <BrandWordmark size={Math.round(Math.min(width * 0.09, 34))} />
          {/* One pass of light across the name, the way a printed card catches it. */}
          <AnimatedView
            pointerEvents="none"
            style={[
              styles.shine,
              {
                opacity: shine.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.5, 0.4, 0] }),
                transform: [
                  { translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.6, width * 0.6] }) },
                  { rotate: '18deg' },
                ],
              },
            ]}
          />
        </View>
        <Text style={styles.tagline}>Banking without borders</Text>
      </AnimatedView>

      <View style={styles.footer} accessibilityLabel="Loading">
        <View style={styles.track}>
          <AnimatedView
            style={[
              styles.runner,
              {
                transform: [{ translateX: track.interpolate({ inputRange: [0, 1], outputRange: [-64, 64] }) }],
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
}

const createStyles = () =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#010B0A',
    },
    stage: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    card: {
      position: 'absolute',
      borderRadius: 20,
      overflow: 'hidden',
    },
    brand: {
      alignItems: 'center',
      marginTop: 28,
    },
    wordmarkClip: {
      overflow: 'hidden',
    },
    shine: {
      position: 'absolute',
      top: -20,
      bottom: -20,
      width: 46,
      backgroundColor: '#FFFFFF',
    },
    tagline: {
      marginTop: 10,
      fontFamily: fonts.regular,
      fontSize: 13,
      letterSpacing: 0.6,
      color: 'rgba(214,240,232,0.68)',
    },
    footer: {
      position: 'absolute',
      bottom: 56,
      alignItems: 'center',
    },
    track: {
      width: 128,
      height: 3,
      borderRadius: 2,
      overflow: 'hidden',
      backgroundColor: 'rgba(127,240,216,0.16)',
    },
    runner: {
      width: 56,
      height: 3,
      borderRadius: 2,
      backgroundColor: '#7FF0D8',
    },
  });
