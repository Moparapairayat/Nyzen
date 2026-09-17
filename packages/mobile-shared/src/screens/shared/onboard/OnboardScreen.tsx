import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

import { AppButton } from './nzen/components/AppButton';
import { CardPreview } from './nzen/components/CardPreview';
import { Screen } from './nzen/components/Screen';
import { colors, radius, spacing, typography } from './nzen/theme';
import { applyThemeMode } from '../../../services/themeStore';
import { useTheme } from '../../../hooks/useTheme';

type OnboardingSlide = {
  id: string;
  title: string;
  theme: 'islamic' | 'emerald' | 'midnight' | 'ocean' | 'sunset';
  chipStyle: 'gold' | 'platinum';
  showChip: boolean;
};

const slide: OnboardingSlide = {
  id: 'nyzen-everyday-finance',
  title: 'Payments, savings, and cards built for everyday finance.',
  theme: 'midnight',
  chipStyle: 'gold',
  showChip: false,
};

export function OnboardScreen() {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const { colors: themeColors, isDark } = useTheme();
  const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
  const ScreenAny = Screen as unknown as React.ComponentType<any>;
  const { height } = useWindowDimensions();
  const [isNavigatingAway, setIsNavigatingAway] = useState(false);

  const cardFlip = useRef(new Animated.Value(0)).current;
  const cardDrift = useRef(new Animated.Value(0)).current;
  const cardFloat = useRef(new Animated.Value(0)).current;
  const slideEnter = useRef(new Animated.Value(1)).current;
  const routingLockedRef = useRef(false);

  const isCompact = height <= 760;
  const isVeryCompact = height <= 700;
  const horizontalInset = isVeryCompact ? spacing.md : spacing.lg;
  const verticalInset = isVeryCompact ? spacing.md : isCompact ? spacing.lg : spacing.xxl;
  const cardWidth = isVeryCompact ? '64%' : isCompact ? '70%' : '76%';
  const cardMaxWidth = isVeryCompact ? 230 : isCompact ? 260 : 296;
  const cardFrontTheme: OnboardingSlide['theme'] = isDark ? 'midnight' : 'midnight';
  const cardBackGradient = isDark
    ? ['#1A1440', '#3F2B96', '#5A3DCC', '#8E44FF']
    : ['#2A1F63', '#4B2FA3', '#6A38C2', '#A66BFF'];
  const primaryActionIconColor = '#F7FCFF';
  const secondaryActionIconColor = isDark ? '#D9C2FF' : '#5A33A8';

  const stopAllAnimations = () => {
    slideEnter.stopAnimation();
    cardFlip.stopAnimation();
    cardDrift.stopAnimation();
    cardFloat.stopAnimation();
  };

  const goToAuth = (target: 'LoginScreen' | 'RegisterScreen') => {
    if (routingLockedRef.current || isNavigatingAway) {
      return;
    }

    routingLockedRef.current = true;
    setIsNavigatingAway(true);
    stopAllAnimations();

    try {
      navigation.reset({
        index: 0,
        routes: [{ name: target }],
      });
    } catch {
      routingLockedRef.current = false;
      setIsNavigatingAway(false);
    }
  };

  const onNext = () => {
    goToAuth('RegisterScreen');
  };

  const onLogin = () => {
    goToAuth('LoginScreen');
  };

  useEffect(() => {
    if (!isFocused || isNavigatingAway) {
      return;
    }

    slideEnter.stopAnimation();
    slideEnter.setValue(0);
    const enterAnim = Animated.timing(slideEnter, {
      toValue: 1,
      duration: 460,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    enterAnim.start();

    return () => enterAnim.stop();
  }, [slideEnter, isFocused, isNavigatingAway]);

  useEffect(() => {
    if (!isFocused || isNavigatingAway) {
      cardFlip.stopAnimation();
      cardDrift.stopAnimation();
      cardFloat.stopAnimation();
      cardFlip.setValue(0);
      cardDrift.setValue(0);
      cardFloat.setValue(0);
      return;
    }

    const driftLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(cardDrift, {
          toValue: 1,
          duration: 2200,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(cardDrift, {
          toValue: 0,
          duration: 2200,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ])
    );

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(cardFloat, {
          toValue: 1,
          duration: 2600,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(cardFloat, {
          toValue: 0,
          duration: 2600,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ])
    );

    const flipLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(1700),
        Animated.timing(cardFlip, {
          toValue: 1,
          duration: 980,
          easing: Easing.bezier(0.35, 0.05, 0.2, 0.95),
          useNativeDriver: true,
        }),
        Animated.delay(1700),
        Animated.timing(cardFlip, {
          toValue: 0,
          duration: 980,
          easing: Easing.bezier(0.35, 0.05, 0.2, 0.95),
          useNativeDriver: true,
        }),
      ])
    );

    driftLoop.start();
    floatLoop.start();
    flipLoop.start();

    return () => {
      driftLoop.stop();
      floatLoop.stop();
      flipLoop.stop();
    };
  }, [cardFlip, cardDrift, cardFloat, isFocused, isNavigatingAway]);

  const cardTranslateX = cardDrift.interpolate({
    inputRange: [0, 1],
    outputRange: [-8, 8],
  });
  const cardRotateZ = cardDrift.interpolate({
    inputRange: [0, 1],
    outputRange: ['-1deg', '1deg'],
  });
  const cardTranslateY = cardFloat.interpolate({
    inputRange: [0, 1],
    outputRange: [2, -8],
  });
  const cardScale = cardFloat.interpolate({
    inputRange: [0, 1],
    outputRange: [0.996, 1.016],
  });
  const cardFrontRotateY = cardFlip.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });
  const cardBackRotateY = cardFlip.interpolate({
    inputRange: [0, 1],
    outputRange: ['180deg', '360deg'],
  });
  const cardFrontOpacity = cardFlip.interpolate({
    inputRange: [0, 0.49, 0.5, 1],
    outputRange: [1, 1, 0, 0],
  });
  const cardBackOpacity = cardFlip.interpolate({
    inputRange: [0, 0.49, 0.5, 1],
    outputRange: [0, 0, 1, 1],
  });
  const slideOpacity = slideEnter.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });
  const slideTitleTranslateX = slideEnter.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 0],
  });
  const slideVisualTranslateX = slideEnter.interpolate({
    inputRange: [0, 1],
    outputRange: [20, 0],
  });
  const slideVisualTranslateY = slideEnter.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });

  return (
    <ScreenAny withPadding={false}>
      <View
        style={[
          styles.container,
          {
            paddingHorizontal: horizontalInset,
            paddingTop: verticalInset,
            paddingBottom: isVeryCompact ? spacing.lg : spacing.xxl,
          },
        ]}
      >
        <View>
          <AnimatedView style={{ opacity: slideOpacity, transform: [{ translateX: slideTitleTranslateX }] }}>
            <View style={styles.topRow}>
              <Text style={[styles.brand, isDark && styles.brandDark]}>NyZen</Text>
              <Pressable
                style={[
                  styles.themeToggle,
                  isDark
                    ? styles.themeToggleDark
                    : { backgroundColor: themeColors.surface, borderColor: themeColors.border },
                ]}
                onPress={() => applyThemeMode(isDark ? 'light' : 'dark')}
              >
                <Ionicons
                  name={isDark ? 'sunny-outline' : 'moon-outline'}
                  size={20}
                  color={themeColors.primary}
                />
              </Pressable>
            </View>
            <Text
              adjustsFontSizeToFit
              minimumFontScale={0.84}
              numberOfLines={isVeryCompact ? 2 : 3}
              style={[
                styles.title,
                isCompact && styles.titleCompact,
                isVeryCompact && styles.titleVeryCompact,
                isDark && styles.titleDark,
              ]}
            >
              {slide.title}
            </Text>
          </AnimatedView>
        </View>

        <AnimatedView
          style={{
            opacity: slideOpacity,
            transform: [{ translateX: slideVisualTranslateX }, { translateY: slideVisualTranslateY }],
          }}
        >
          <AnimatedView
            style={[
              styles.cardMotionWrap,
              {
                transform: [
                  { translateX: cardTranslateX },
                  { translateY: cardTranslateY },
                  { rotateZ: cardRotateZ },
                  { scale: cardScale },
                ],
              },
            ]}
          >
            <View
              style={[
                styles.card,
                styles.cardFlipStage,
                isCompact && styles.cardCompact,
                { maxWidth: cardMaxWidth, width: cardWidth },
              ]}
            >
              <AnimatedView
                style={[
                  styles.cardFaceLayer,
                  {
                    opacity: cardFrontOpacity,
                    transform: [{ perspective: 1200 }, { rotateY: cardFrontRotateY }],
                  },
                ]}
              >
                <CardPreview
                  orientation="portrait"
                  style={styles.cardFaceContent}
                  theme={cardFrontTheme}
                  chipStyle={slide.chipStyle}
                  showChip={slide.showChip}
                  holderName="NYZEN MEMBER"
                  issuerLabel="NyZen"
                />
              </AnimatedView>

              <AnimatedView
                style={[
                  styles.cardFaceLayer,
                  {
                    opacity: cardBackOpacity,
                    transform: [{ perspective: 1200 }, { rotateY: cardBackRotateY }],
                  },
                ]}
              >
                <LinearGradient
                  colors={cardBackGradient}
                  end={{ x: 1, y: 1 }}
                  start={{ x: 0, y: 0 }}
                  style={[styles.cardBackSurface, isDark && styles.cardBackSurfaceDark]}
                >
                  <View style={[styles.cardBackStripe, isDark && styles.cardBackStripeDark]} />
                  <View style={styles.cardBackAuthRow}>
                    <View style={styles.cardBackSignature}>
                      <Text numberOfLines={1} style={styles.cardBackSignatureText}>
                        NYZEN MEMBER
                      </Text>
                    </View>
                    <View style={styles.cardBackCvvWrap}>
                      <Text style={styles.cardBackCvvLabel}>CVV</Text>
                      <View style={styles.cardBackCvvValueWrap}>
                        <Text style={styles.cardBackCvvValue}>***</Text>
                      </View>
                    </View>
                  </View>
                  <Text style={[styles.cardBackHint, isDark && styles.cardBackHintDark]}>
                    NyZen secure digital card
                  </Text>
                </LinearGradient>
              </AnimatedView>
            </View>
          </AnimatedView>
        </AnimatedView>

        <View style={[styles.buttonWrap, isCompact && styles.buttonWrapCompact]}>
          <AppButton
            disabled={isNavigatingAway}
            title="Get started"
            leftIcon={<Ionicons name="rocket-outline" size={18} color={primaryActionIconColor} />}
            onPress={onNext}
          />
          <AppButton
            disabled={isNavigatingAway}
            title="Sign in"
            variant="ghost"
            leftIcon={<Ionicons name="log-in-outline" size={18} color={secondaryActionIconColor} />}
            onPress={onLogin}
          />
        </View>
      </View>
    </ScreenAny>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  brand: {
    color: colors.primary,
    fontFamily: typography.heading,
    fontSize: 14,
    letterSpacing: 1.2,
  },
  brandDark: {
    color: '#C8AEFF',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  themeToggle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeToggleDark: {
    backgroundColor: 'rgba(31, 24, 59, 0.94)',
    borderColor: 'rgba(161, 124, 255, 0.34)',
  },
  title: {
    color: colors.textPrimary,
    fontFamily: typography.display,
    fontSize: 31,
    letterSpacing: -0.8,
    lineHeight: 35,
    marginTop: spacing.md,
    maxWidth: '92%',
    flexShrink: 1,
  },
  titleDark: {
    color: '#F2ECFF',
  },
  titleCompact: {
    fontSize: 25,
    lineHeight: 29,
    marginTop: spacing.sm,
  },
  titleVeryCompact: {
    fontSize: 21,
    lineHeight: 25,
  },
  card: {
    alignSelf: 'center',
    maxWidth: 296,
    width: '76%',
  },
  cardCompact: {
    maxWidth: 260,
    width: '70%',
  },
  cardMotionWrap: {
    alignSelf: 'center',
  },
  cardFlipStage: {
    aspectRatio: 0.64,
    overflow: 'visible',
    position: 'relative',
  },
  cardFaceLayer: {
    ...StyleSheet.absoluteFillObject,
    backfaceVisibility: 'hidden',
  },
  cardFaceContent: {
    height: '100%',
    width: '100%',
  },
  cardBackSurface: {
    borderColor: 'rgba(106, 56, 194, 0.42)',
    borderRadius: radius.xl,
    borderWidth: 1,
    flex: 1,
    overflow: 'hidden',
  },
  cardBackSurfaceDark: {
    borderColor: 'rgba(166, 107, 255, 0.36)',
  },
  cardBackStripe: {
    backgroundColor: 'rgba(18, 16, 43, 0.86)',
    height: '10%',
    left: 0,
    position: 'absolute',
    right: 0,
    top: '11%',
  },
  cardBackStripeDark: {
    backgroundColor: 'rgba(13, 9, 31, 0.94)',
  },
  cardBackAuthRow: {
    alignItems: 'center',
    flexDirection: 'row',
    left: '7%',
    position: 'absolute',
    right: '7%',
    top: '28%',
  },
  cardBackSignature: {
    backgroundColor: 'rgba(245, 250, 255, 0.95)',
    borderRadius: 7,
    flex: 1,
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  cardBackSignatureText: {
    color: '#5A4B8C',
    fontFamily: typography.bodyMedium,
    fontSize: 11,
    letterSpacing: 0.9,
  },
  cardBackCvvWrap: {
    marginLeft: 10,
  },
  cardBackCvvLabel: {
    color: 'rgba(238, 247, 255, 0.9)',
    fontFamily: typography.bodyMedium,
    fontSize: 9,
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  cardBackCvvValueWrap: {
    alignItems: 'center',
    backgroundColor: '#F7FBFF',
    borderColor: 'rgba(88, 76, 154, 0.22)',
    borderRadius: 7,
    borderWidth: 1,
    height: 32,
    justifyContent: 'center',
    minWidth: 58,
    paddingHorizontal: 8,
  },
  cardBackCvvValue: {
    color: '#3C3569',
    fontFamily: typography.bodyBold,
    fontSize: 12,
    letterSpacing: 1.4,
  },
  cardBackHint: {
    bottom: '11%',
    color: 'rgba(223, 214, 255, 0.9)',
    fontFamily: typography.bodyMedium,
    fontSize: 10,
    left: '7%',
    letterSpacing: 0.7,
    position: 'absolute',
  },
  cardBackHintDark: {
    color: 'rgba(209, 191, 255, 0.92)',
  },
  buttonWrap: {
    gap: spacing.sm,
  },
  buttonWrapCompact: {
    marginTop: spacing.sm,
  },
});
