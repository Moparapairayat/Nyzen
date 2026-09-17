import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { spacing } from '../../../components/ui/theme';
import { nyzenSplashLogoDataUri } from '../../../media/nyzenSplashBase64';

export function SplashScreen() {
  const loaderSpin = useRef(new Animated.Value(0)).current;
  const loaderPulse = useRef(new Animated.Value(0)).current;
  const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

  useEffect(() => {
    Animated.loop(
      Animated.timing(loaderSpin, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(loaderPulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(loaderPulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [loaderPulse, loaderSpin]);

  return (
    <LinearGradient colors={['#FFFFFF', '#FFFFFF']} style={styles.container}>
      <View style={styles.backgroundLayer} pointerEvents="none">
        <View style={styles.blobTopLeft} />
        <View style={styles.blobTopRight} />
        <View style={styles.blobBottom} />
        <View style={styles.blobCenter} />
        <View style={styles.ring} />
        <View style={styles.ringSoft} />
      </View>

      <View style={styles.content}>
        <View style={styles.logoWrap}>
          <Image
            source={{ uri: nyzenSplashLogoDataUri }}
            style={styles.logo}
            resizeMode="contain"
            fadeDuration={0}
          />
        </View>

        <View style={styles.loader}>
          <AnimatedView
            style={[
              styles.loaderRing,
              {
                transform: [
                  {
                    rotate: loaderSpin.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0deg', '360deg'],
                    }),
                  },
                ],
              },
            ]}
          />
          <AnimatedView
            style={[
              styles.loaderDot,
              {
                opacity: loaderPulse.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.5, 1],
                }),
                transform: [
                  {
                    scale: loaderPulse.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.9, 1.15],
                    }),
                  },
                ],
              },
            ]}
          />
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  backgroundLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    elevation: 20,
    paddingHorizontal: spacing.l,
  },
  blobTopLeft: {
    position: 'absolute',
    top: -140,
    left: -80,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(22,163,74,0.14)',
  },
  blobTopRight: {
    position: 'absolute',
    top: -110,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(34,197,94,0.12)',
  },
  blobBottom: {
    position: 'absolute',
    bottom: -160,
    right: -60,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(16,185,129,0.14)',
  },
  blobCenter: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(22,163,74,0.08)',
  },
  ring: {
    position: 'absolute',
    width: 360,
    height: 360,
    borderRadius: 180,
    borderWidth: 1,
    borderColor: 'rgba(22,163,74,0.2)',
  },
  ringSoft: {
    position: 'absolute',
    width: 520,
    height: 520,
    borderRadius: 260,
    borderWidth: 1,
    borderColor: 'rgba(22,163,74,0.08)',
  },
  logoWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
    elevation: 30,
    marginBottom: spacing.m,
  },
  logo: {
    width: 220,
    height: 170,
  },
  loader: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderRing: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'rgba(22,163,74,0.3)',
    borderTopColor: '#16A34A',
  },
  loaderDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#16A34A',
  },
});
