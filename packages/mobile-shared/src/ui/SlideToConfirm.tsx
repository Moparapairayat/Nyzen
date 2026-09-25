import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from './AppIcon';
import { fonts, radius, spacing } from './theme';
import { useTheme } from '../lib/hooks/useTheme';

type ThemeColors = typeof import('./theme').lightColors;

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
const KNOB = 52;
const TRACK_PAD = 4;
type SlideToConfirmProps = {
  label: string;
  disabled?: boolean;
  onComplete: () => void;
  colors?: ThemeColors;
};

/** Drag the knob to the end to confirm: for sending money, where a stray tap shouldn't be enough. */
export function SlideToConfirm({ label, disabled, onComplete, colors: given }: SlideToConfirmProps) {
  const theme = useTheme();
  const colors = given ?? theme.colors;
  const [trackWidth, setTrackWidth] = useState(0);
  const knobX = useRef(new Animated.Value(0)).current;
  const maxTranslate = Math.max(trackWidth - KNOB - TRACK_PAD * 2, 0);

  // The responder is created once, so it reads live values through refs.
  const maxRef = useRef(0);
  const disabledRef = useRef(Boolean(disabled));
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  maxRef.current = maxTranslate;
  disabledRef.current = Boolean(disabled);
  onCompleteRef.current = onComplete;

  const springTo = (value: number) =>
    Animated.spring(knobX, { toValue: value, useNativeDriver: true, bounciness: 4, speed: 18 }).start();

  const reset = () => {
    completedRef.current = false;
    springTo(0);
  };

  useEffect(() => {
    if (disabled) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: (_, gesture) => !disabledRef.current && Math.abs(gesture.dx) > 4,
      onPanResponderMove: (_, gesture) => {
        if (disabledRef.current || completedRef.current) return;
        knobX.setValue(Math.min(Math.max(0, gesture.dx), maxRef.current));
      },
      onPanResponderRelease: (_, gesture) => {
        const max = maxRef.current;
        if (disabledRef.current || completedRef.current || max <= 0) {
          reset();
          return;
        }
        if (gesture.dx >= max * 0.8) {
          completedRef.current = true;
          Animated.timing(knobX, { toValue: max, duration: 120, useNativeDriver: true }).start(() => {
            onCompleteRef.current();
            setTimeout(reset, 250);
          });
          return;
        }
        reset();
      },
      onPanResponderTerminate: () => reset(),
    }),
  ).current;

  const labelOpacity = knobX.interpolate({
    inputRange: [0, Math.max(maxTranslate * 0.6, 1)],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  // A tinted fill trails the knob across the track.
  const fillOffset = KNOB + TRACK_PAD * 2 - trackWidth;
  const fillX = knobX.interpolate({ inputRange: [0, 1], outputRange: [fillOffset, fillOffset + 1] });

  return (
    <View
      style={[slideStyles.track, { backgroundColor: colors.primarySoft }, disabled && slideStyles.disabled]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      {trackWidth > 0 ? (
        <AnimatedView
          pointerEvents="none"
          style={[
            slideStyles.fill,
            { width: trackWidth, backgroundColor: colors.primary, transform: [{ translateX: fillX }] },
          ]}
        />
      ) : null}
      <AnimatedView pointerEvents="none" style={[slideStyles.labelWrap, { opacity: labelOpacity }]}>
        <Text style={[slideStyles.label, { color: colors.primary }]} numberOfLines={1}>
          {label}
        </Text>
        <AppIcon name="chevronRight" size={14} color={colors.primary} weight="bold" style={{ opacity: 0.35 }} />
        <AppIcon
          name="chevronRight"
          size={14}
          color={colors.primary}
          weight="bold"
          style={{ opacity: 0.6, marginLeft: -8 }}
        />
      </AnimatedView>
      <AnimatedView
        style={[slideStyles.knob, { backgroundColor: colors.primary, transform: [{ translateX: knobX }] }]}
        {...panResponder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => !disabled && onComplete()}
      >
        <AppIcon name="arrowRight" size={22} color={colors.white} weight="bold" />
      </AnimatedView>
    </View>
  );
}

const slideStyles = StyleSheet.create({
  track: {
    height: KNOB + TRACK_PAD * 2,
    borderRadius: radius.max,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  disabled: {
    opacity: 0.5,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    opacity: 0.16,
  },
  labelWrap: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: KNOB,
    paddingRight: spacing.m,
    gap: 6,
  },
  label: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  knob: {
    position: 'absolute',
    left: TRACK_PAD,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
