import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from './AppIcon';
import { BrandWordmark } from './BrandWordmark';
import { authColors, fonts, radius, spacing } from './theme';
import { appLock } from '../lib/storage/appLock';
import { useAuth } from '../app/providers/AuthProvider';

type Mode = 'open' | 'cover' | 'locked';

/**
 * Lies over the whole signed-in app. While NyZen is in the background it shows only the
 * wordmark, so balances don't appear in the app switcher; after the chosen time away it locks,
 * and opens with the fingerprint, face or the phone's screen lock.
 */
export function AppLockHost() {
  const { signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('open');
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const leftAt = useRef<number | null>(null);
  const supported = useRef(false);

  const unlock = useCallback(async () => {
    if (asking) return;
    setAsking(true);
    setFailed(false);
    const ok = await appLock.unlock();
    setAsking(false);
    if (ok) setMode('open');
    else setFailed(true);
  }, [asking]);

  // Opened from cold with a saved session: lock, unless they've just signed in.
  useEffect(() => {
    let active = true;
    void appLock.isSupported().then((ok) => {
      supported.current = ok;
      if (!active || !ok) return;
      const { enabled } = appLock.preference();
      if (enabled && !appLock.unlockedRecently()) setMode('locked');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === 'background' || state === 'inactive') {
        if (state === 'background' && leftAt.current === null) leftAt.current = Date.now();
        setMode((current) => (current === 'locked' ? current : 'cover'));
        return;
      }
      if (state !== 'active') return;

      // Only a real trip to the background counts: pulling down the notification shade or a
      // system prompt only makes the app "inactive".
      const wentAway = leftAt.current !== null;
      const away = wentAway ? (Date.now() - (leftAt.current as number)) / 1000 : 0;
      leftAt.current = null;
      const { enabled, after } = appLock.preference();
      setMode((current) => {
        if (current === 'locked') return current;
        const lock = enabled && supported.current && wentAway && away >= after && !appLock.unlockedRecently(5_000);
        return lock ? 'locked' : 'open';
      });
    };
    const subscription = AppState.addEventListener('change', onChange);
    return () => subscription.remove();
  }, []);

  // Ask straight away when it locks, as a banking app should.
  useEffect(() => {
    if (mode === 'locked' && AppState.currentState === 'active') void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  if (mode === 'open') return null;

  return (
    <View style={[styles.fill, { paddingTop: insets.top + spacing.l, paddingBottom: insets.bottom + spacing.l }]}>
      <View style={styles.top}>
        <BrandWordmark size={16} />
      </View>

      {mode === 'locked' ? (
        <>
          <View style={styles.center}>
            <Pressable
              onPress={() => void unlock()}
              style={({ pressed }) => [styles.ring, pressed && styles.ringPressed]}
              accessibilityRole="button"
              accessibilityLabel="Unlock NyZen"
            >
              <View style={styles.core}>
                <AppIcon name="fingerprint" size={34} color={authColors.primaryLight} />
              </View>
            </Pressable>
            <Text style={styles.title}>NyZen is locked</Text>
            <Text style={styles.body}>
              {failed
                ? 'That didn’t work. Try again with your fingerprint or screen lock.'
                : 'Use your fingerprint, face or screen lock to open it.'}
            </Text>
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => void unlock()}
              disabled={asking}
              style={({ pressed }) => [styles.button, (pressed || asking) && styles.buttonPressed]}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>{asking ? 'Waiting…' : 'Unlock'}</Text>
            </Pressable>
            <Pressable onPress={() => void signOut()} hitSlop={10} accessibilityRole="button">
              <Text style={styles.link}>Log out instead</Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 1000,
    backgroundColor: authColors.background,
    paddingHorizontal: spacing.l,
  },
  top: {
    alignItems: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: authColors.border,
    backgroundColor: 'rgba(20,184,160,0.06)',
  },
  ringPressed: {
    transform: [{ scale: 0.97 }],
  },
  core: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: authColors.primarySoft,
  },
  title: {
    marginTop: spacing.l,
    fontSize: 22,
    fontFamily: fonts.bold,
    color: authColors.text,
  },
  body: {
    marginTop: spacing.s,
    maxWidth: 280,
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: authColors.body,
  },
  actions: {
    alignItems: 'center',
    gap: spacing.m,
  },
  button: {
    alignSelf: 'stretch',
    height: 54,
    borderRadius: radius.l,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: authColors.primary,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    fontSize: 16,
    fontFamily: fonts.bold,
    color: '#021A17',
  },
  link: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: authColors.muted,
  },
});
