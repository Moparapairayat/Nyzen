import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { fonts } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import type { AvatarCrop } from '../api';

export type CropPhoto = { uri: string; width: number; height: number };

type AvatarCropperProps = {
  photo: CropPhoto | null;
  onCancel: () => void;
  onDone: (crop: AvatarCrop) => void;
};

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

const MAX_ZOOM = 5;
const SIDE_MARGIN = 28;

type Touch = { x: number; y: number };

type TouchEvent = { nativeEvent: { touches: ReadonlyArray<{ pageX: number; pageY: number }> } };

function touchesOf(event: TouchEvent): Touch[] {
  return event.nativeEvent.touches.map((touch) => ({ x: touch.pageX, y: touch.pageY }));
}

function centreOf(touches: Touch[]): Touch {
  const sum = touches.reduce((acc, touch) => ({ x: acc.x + touch.x, y: acc.y + touch.y }), { x: 0, y: 0 });
  return { x: sum.x / touches.length, y: sum.y / touches.length };
}

function spreadOf(touches: Touch[]): number {
  if (touches.length < 2) return 0;
  return Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y);
}

/**
 * Framing a new profile photo: the photo under a round window the size it will be cut to. Drag to
 * move it, pinch to zoom; the photo always fills the circle. Gives back the square as fractions of
 * the photo, which the server cuts, so nothing is re-encoded on the phone.
 */
export function AvatarCropper({ photo, onCancel, onDone }: AvatarCropperProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [area, setArea] = useState({ width: 0, height: 0 });

  const diameter = Math.max(0, Math.min(area.width - SIDE_MARGIN * 2, area.height - SIDE_MARGIN * 2, 360));
  const photoWidth = photo?.width || 1;
  const photoHeight = photo?.height || 1;
  // At zoom 1 the photo's shorter side spans the circle exactly.
  const base = diameter / Math.min(photoWidth, photoHeight);

  const view = useRef({ zoom: 1, x: 0, y: 0 });
  const zoom = useRef(new Animated.Value(1)).current;
  const offset = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const gesture = useRef({ count: 0, centre: { x: 0, y: 0 }, spread: 0, zoom: 1, x: 0, y: 0 });
  const geometry = useRef({ base, diameter, photoWidth, photoHeight });
  geometry.current = { base, diameter, photoWidth, photoHeight };

  const apply = (nextZoom: number, nextX: number, nextY: number) => {
    const { base: b, diameter: d, photoWidth: w, photoHeight: h } = geometry.current;
    const z = Math.min(MAX_ZOOM, Math.max(1, nextZoom));
    const reachX = Math.max(0, (w * b * z - d) / 2);
    const reachY = Math.max(0, (h * b * z - d) / 2);
    const x = Math.min(reachX, Math.max(-reachX, nextX));
    const y = Math.min(reachY, Math.max(-reachY, nextY));
    view.current = { zoom: z, x, y };
    zoom.setValue(z);
    offset.setValue({ x, y });
  };

  // A new photo starts centred and unzoomed.
  useEffect(() => {
    apply(1, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo?.uri, diameter]);

  const startFrom = (touches: Touch[]) => {
    gesture.current = {
      count: touches.length,
      centre: centreOf(touches),
      spread: spreadOf(touches),
      ...view.current,
    };
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => startFrom(touchesOf(event as unknown as TouchEvent)),
        onPanResponderMove: (event) => {
          const touches = touchesOf(event as unknown as TouchEvent);
          if (!touches.length) return;
          // A finger added or lifted: carry on from where the photo is now.
          if (touches.length !== gesture.current.count) {
            startFrom(touches);
            return;
          }
          const start = gesture.current;
          const centre = centreOf(touches);
          const spread = spreadOf(touches);
          const nextZoom = start.spread > 0 && spread > 0 ? start.zoom * (spread / start.spread) : start.zoom;
          // Zoom about the middle of the circle, so the part in the middle stays put.
          const ratio = Math.min(MAX_ZOOM, Math.max(1, nextZoom)) / start.zoom;
          apply(nextZoom, start.x * ratio + (centre.x - start.centre.x), start.y * ratio + (centre.y - start.centre.y));
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const finish = () => {
    const { zoom: z, x, y } = view.current;
    const scale = base * z;
    const side = diameter / scale;
    const centreX = photoWidth / 2 - x / scale;
    const centreY = photoHeight / 2 - y / scale;
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    onDone({
      x: clamp((centreX - side / 2) / photoWidth),
      y: clamp((centreY - side / 2) / photoHeight),
      size: clamp(1 / z),
    });
  };

  const cx = area.width / 2;
  const cy = area.height / 2;
  const r = diameter / 2;
  // The dimmed surround: the whole area with the circle cut out of it.
  const surround = `M0 0H${area.width}V${area.height}H0Z M${cx - r} ${cy}a${r} ${r} 0 1 0 ${diameter} 0a${r} ${r} 0 1 0 ${-diameter} 0Z`;

  return (
    <Modal visible={Boolean(photo)} animationType="slide" statusBarTranslucent onRequestClose={onCancel}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.header}>
          <Pressable onPress={onCancel} hitSlop={12} accessibilityRole="button">
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
          <Text style={styles.title}>Move and scale</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.area} onLayout={(event) => setArea({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })} {...responder.panHandlers}>
          {photo && diameter > 0 ? (
            <>
              <AnimatedView
                style={{
                  position: 'absolute',
                  width: photoWidth * base,
                  height: photoHeight * base,
                  left: cx - (photoWidth * base) / 2,
                  top: cy - (photoHeight * base) / 2,
                  transform: [{ translateX: offset.x }, { translateY: offset.y }, { scale: zoom }],
                }}
              >
                <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} />
              </AnimatedView>
              <Svg width={area.width} height={area.height} style={StyleSheet.absoluteFill} pointerEvents="none">
                <Path d={surround} fill="rgba(0,0,0,0.62)" fillRule="evenodd" />
                <Circle cx={cx} cy={cy} r={r} stroke="rgba(255,255,255,0.9)" strokeWidth={1.5} fill="none" />
              </Svg>
            </>
          ) : null}
        </View>

        <Text style={styles.hint}>Drag to move · pinch to zoom</Text>
        <Pressable
          onPress={finish}
          style={({ pressed }) => [styles.button, { backgroundColor: colors.primary }, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>Use photo</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000',
  },
  header: {
    height: 52,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cancel: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: 'rgba(255,255,255,0.85)',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: '#fff',
  },
  headerSpacer: {
    width: 52,
  },
  area: {
    flex: 1,
    overflow: 'hidden',
  },
  hint: {
    marginTop: 14,
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 13,
    color: 'rgba(255,255,255,0.6)',
  },
  button: {
    marginTop: 18,
    marginHorizontal: 20,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: '#fff',
  },
  pressed: {
    opacity: 0.85,
  },
});
