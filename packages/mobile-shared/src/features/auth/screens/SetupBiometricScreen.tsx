import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { Screen, fonts, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import { FingerprintCancelled, deviceKey } from '../../../lib/storage/deviceKey';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { AuthButton } from '../components/AuthButton';
import { AuthError } from '../components/AuthBits';
import { SignupProgress } from '../components/SignupStep';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

/** Straight after sign-up: one tap to log in with a fingerprint from now on. */
export function SetupBiometricScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const next = () => navigation.reset({ index: 0, routes: [{ name: 'RegisterSuccessScreen', params: route.params }] });

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      next();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEnable = async () => {
    setError('');
    setBusy(true);
    try {
      // Saving this phone's key asks for the fingerprint: that touch is the yes.
      const user = (session?.user ?? {}) as Record<string, any>;
      const firstName = String(user.firstname ?? user.first_name ?? String(user.name ?? '').split(' ')[0] ?? '').trim();
      await deviceKey.enable(firstName);
      next();
    } catch (err) {
      if (err instanceof FingerprintCancelled) return;
      setError(extractApiErrorMessage(err, "We couldn't turn it on right now. You can do it later in Security."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll={false} contentStyle={styles.body} authTop={<SignupProgress step="done" />}>
      <View style={styles.hero}>
        <View style={styles.mark}>
          <AnimatedView
            style={[
              StyleSheet.absoluteFill,
              styles.halo,
              {
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
                transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.06] }) }],
              },
            ]}
          />
          <LinearGradient
            colors={['#14B8A0', '#007A6C']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.badge}
          >
            <AppIcon name="fingerprint" size={52} color="#FFFFFF" />
          </LinearGradient>
        </View>
        <Text style={styles.title}>Log in with your fingerprint</Text>
        <Text style={styles.text}>
          Faster than typing your PIN, and only you can use it. You can turn it off in Security any time.
        </Text>
        <AuthError message={error} />
      </View>

      <View style={styles.actions}>
        <AuthButton label="Turn on fingerprint" icon="fingerprint" onPress={() => void handleEnable()} loading={busy} />
        <AuthButton label="Not now" variant="glass" onPress={next} disabled={busy} />
      </View>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    body: {
      justifyContent: 'space-between',
      paddingBottom: spacing.m,
    },
    hero: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    mark: {
      width: 170,
      height: 170,
      alignItems: 'center',
      justifyContent: 'center',
    },
    halo: {
      borderRadius: 85,
      backgroundColor: 'rgba(47,211,181,0.14)',
    },
    badge: {
      width: 112,
      height: 112,
      borderRadius: 56,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 26,
      lineHeight: 32,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    text: {
      marginTop: spacing.s,
      paddingHorizontal: spacing.s,
      textAlign: 'center',
      fontSize: 15,
      lineHeight: 22,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    actions: {
      gap: spacing.s + 4,
    },
  });
