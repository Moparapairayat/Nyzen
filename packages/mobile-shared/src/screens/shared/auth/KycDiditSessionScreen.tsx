import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userImages } from '../../../media/userImages';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

type DiditScreenStatus =
  | 'APPROVED'
  | 'PENDING_REVIEW'
  | 'STARTED'
  | 'CREATED'
  | 'REJECTED'
  | 'FAILED'
  | 'CANCELED'
  | 'NOT_STARTED';

type DiditResolution = {
  code?: string | null;
  en?: string | null;
  bn?: string | null;
  tips?: string[];
};

type Params = {
  KycDiditSessionScreen?: {
    forceNew?: boolean;
  };
};

type KycDiditRoute = RouteProp<Params, 'KycDiditSessionScreen'>;
const stepLabels = ['Create session', 'Launch SDK', 'Confirm status'];

function normalizeDiditStatus(status: unknown): string {
  return String(status ?? '')
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function toDiditScreenStatus(rawStatus: unknown): DiditScreenStatus {
  const status = normalizeDiditStatus(rawStatus);
  if (['approved', 'verified', 'success', 'completed'].includes(status)) return 'APPROVED';
  if (['declined', 'rejected'].includes(status)) return 'REJECTED';
  if (['failed'].includes(status)) return 'FAILED';
  if (['abandoned', 'canceled', 'cancelled', 'expired'].includes(status)) return 'CANCELED';
  if (['started'].includes(status)) return 'STARTED';
  if (['created', 'not started', 'session created'].includes(status)) return 'CREATED';
  if (['pending', 'in review', 'inreview', 'submitted', 'processing', 'escalated'].includes(status)) return 'PENDING_REVIEW';
  return 'NOT_STARTED';
}

function isTerminalDiditStatus(status: DiditScreenStatus): boolean {
  return status === 'APPROVED' || status === 'REJECTED' || status === 'FAILED' || status === 'CANCELED';
}

function extractSessionTokenFromUrl(url: unknown): string | null {
  const input = String(url ?? '').trim();
  if (!input) return null;

  const queryIndex = input.indexOf('?');
  if (queryIndex >= 0) {
    const query = input.slice(queryIndex + 1);
    const params = new URLSearchParams(query);
    const token = String(params.get('session_token') ?? params.get('token') ?? '').trim();
    if (token) return token;
  }

  const match = input.match(/\/session\/([^/?#]+)/i);
  if (match?.[1]) {
    return decodeURIComponent(match[1]).trim() || null;
  }

  return null;
}

function getDiditSdkModule(): any | null {
  try {
    return require('@didit-protocol/sdk-react-native');
  } catch {
    return null;
  }
}

function getDiditStartVerification():
  | ((sessionToken: string) => Promise<any>)
  | null {
  const sdkModule = getDiditSdkModule();
  if (!sdkModule) return null;

  if (typeof sdkModule?.startVerification === 'function') {
    return (sessionToken: string) =>
      sdkModule.startVerification(sessionToken, {
        languageCode: 'en',
      });
  }

  const legacy = sdkModule?.DiditIdentitySDK ?? sdkModule?.default ?? sdkModule;
  if (legacy && typeof legacy.startVerification === 'function') {
    return async (sessionToken: string) => {
      try {
        return await legacy.startVerification({ sessionToken });
      } catch {
        return legacy.startVerification(sessionToken);
      }
    };
  }

  return null;
}

function statusFromSdkResult(result: any): DiditScreenStatus {
  const resultType = normalizeDiditStatus(result?.type);
  if (resultType === 'cancelled') return 'CANCELED';
  if (resultType === 'failed') return 'FAILED';
  if (resultType === 'completed') {
    return toDiditScreenStatus(result?.session?.status ?? result?.status);
  }

  return toDiditScreenStatus(
    result?.session?.status ?? result?.status ?? result?.decision ?? result?.result ?? resultType,
  );
}

function reasonFromSdkResult(result: any): string | null {
  const reason = String(
    result?.error?.message ??
      result?.reason ??
      result?.message ??
      '',
  ).trim();
  return reason || null;
}

function resolveStep(statusText: string): 1 | 2 | 3 {
  const text = statusText.trim().toLowerCase();
  if (text.includes('waiting') || text.includes('confirm')) return 3;
  if (text.includes('launch') || text.includes('verification')) return 2;
  return 1;
}

export function KycDiditSessionScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<KycDiditRoute>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [statusText, setStatusText] = useState('Creating secure verification session...');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const finalizedRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const step = useMemo(() => resolveStep(statusText), [statusText]);

  useEffect(() => {
    let active = true;
    finalizedRef.current = false;
    setErrorText(null);

    const finalize = (
      rawStatus: unknown,
      reason?: unknown,
      resolution?: DiditResolution | null,
      canRetry?: boolean,
    ) => {
      if (!active || finalizedRef.current) return;
      finalizedRef.current = true;
      navigation.replace('KycSuccessScreen', {
        didit: {
          sessionId: sessionIdRef.current,
          status: toDiditScreenStatus(rawStatus),
          reason: reason ? String(reason) : null,
          resolution: resolution ?? null,
          canRetry: Boolean(canRetry),
        },
      });
    };

    const pollStatus = async (
      attempts = 20,
      intervalMs = 2000,
    ): Promise<
      | {
          status: DiditScreenStatus;
          reason: string | null;
          resolution: DiditResolution | null;
          canRetry: boolean;
        }
      | null
    > => {
      for (let i = 0; i < attempts; i += 1) {
        if (!active || finalizedRef.current) return null;
        try {
          const response = await userService.getDiditKycSessionStatus({ refresh: true });
          const didit = response?.didit ?? {};
          const decision = response?.decision ?? didit?.decision;
          const providerStatus = response?.provider_status ?? didit?.provider_status;
          const lifecycleStatus = didit?.status ?? response?.kyc_status;
          const next = toDiditScreenStatus(lifecycleStatus || decision || providerStatus);
          const resolution: DiditResolution | null =
            didit?.resolution && typeof didit.resolution === 'object' ? didit.resolution : null;
          const canRetry = Boolean(didit?.can_retry);
          const reason =
            resolution?.en ??
            resolution?.bn ??
            response?.didit?.reason ??
            response?.reason ??
            null;
          if (isTerminalDiditStatus(next)) {
            return {
              status: next,
              reason,
              resolution,
              canRetry,
            };
          }
          if (active && !finalizedRef.current) {
            setStatusText('Waiting for final verification confirmation...');
          }
        } catch {
          // Continue polling; transient failures should not block flow.
        }

        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }

      return null;
    };

    const run = async () => {
      try {
        const forceNew = Boolean(route.params?.forceNew || isRetrying);
        setStatusText('Creating secure verification session...');
        const session = await userService.startDiditKycSession({ force_new: forceNew });
        sessionIdRef.current = String(
          session?.session_id ?? session?.didit?.session_id ?? '',
        ).trim() || null;

        const didit = session?.didit ?? {};
        const decision = session?.decision ?? didit?.decision;
        const providerStatus = session?.provider_status ?? didit?.provider_status;
        const lifecycleStatus = didit?.status ?? session?.kyc_status;
        const immediateStatus = toDiditScreenStatus(lifecycleStatus || decision || providerStatus);
        const resolution: DiditResolution | null =
          didit?.resolution && typeof didit.resolution === 'object' ? didit.resolution : null;
        const canRetry = Boolean(didit?.can_retry);
        const reason = resolution?.en ?? resolution?.bn ?? session?.didit?.reason ?? session?.reason ?? null;
        if (immediateStatus === 'APPROVED' || immediateStatus === 'REJECTED' || immediateStatus === 'FAILED' || immediateStatus === 'CANCELED') {
          finalize(immediateStatus, reason, resolution, canRetry);
          return;
        }

        const tokenDirect = String(
          session?.session_token ?? session?.didit?.session_token ?? '',
        ).trim();
        const tokenFromUrl = extractSessionTokenFromUrl(
          session?.verification_url ?? session?.didit?.verification_url,
        );
        const sessionToken = tokenDirect || tokenFromUrl || '';

        if (!sessionToken) {
          setStatusText('Session created. Waiting for verification update...');
          const terminal = await pollStatus(60, 2000);
          if (terminal && !finalizedRef.current) {
            finalize(terminal.status, terminal.reason, terminal.resolution, terminal.canRetry);
            return;
          }
          if (!finalizedRef.current) {
            finalize('PENDING_REVIEW', reason, resolution, canRetry);
          }
          return;
        }

        const startVerification = getDiditStartVerification();
        if (!startVerification) {
          throw new Error('Verification SDK is not available in this build.');
        }

        setStatusText('Launching secure verification...');
        const sdkResult = await startVerification(sessionToken);
        if (!active || finalizedRef.current) return;

        const resultStatus = statusFromSdkResult(sdkResult);
        const resultReason = reasonFromSdkResult(sdkResult);
        if (isTerminalDiditStatus(resultStatus)) {
          finalize(resultStatus, resultReason);
          return;
        }

        setStatusText('Waiting for status confirmation...');
        const terminal = await pollStatus(75, 2000);
        if (terminal && !finalizedRef.current) {
          finalize(terminal.status, terminal.reason, terminal.resolution, terminal.canRetry);
          return;
        }
        if (!finalizedRef.current) {
          finalize(
            resultStatus === 'NOT_STARTED' ? 'PENDING_REVIEW' : resultStatus,
            resultReason,
            null,
            false,
          );
        }
      } catch (error) {
        if (!active || finalizedRef.current) return;
        setErrorText(extractApiErrorMessage(error, 'Unable to start verification.'));
      }
    };

    void run();

    return () => {
      active = false;
    };
  }, [isRetrying, navigation, route.params?.forceNew]);

  return (
    <SafeAreaView style={styles.safe}>
      <View pointerEvents="none" style={styles.bgOrbTop} />
      <View pointerEvents="none" style={styles.bgOrbBottom} />
      <View style={styles.centerWrap}>
        <Card style={styles.card}>
          <LinearGradient
            colors={isDark ? ['#2E2169', '#1D1E47'] : ['#F2E8FF', '#EDE4FF']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroPanel}
          >
            <View style={styles.heroIconWrap}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
            </View>
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroTitle}>Secure verification gateway</Text>
              <Text style={styles.heroSubtitle}>Typical completion time: under 1 minute.</Text>
            </View>
          </LinearGradient>

          <View style={styles.headerRow}>
            <View style={styles.logoWrap}>
              <Image source={userImages.logoIcon} style={styles.logo} resizeMode="contain" />
            </View>
            <View style={styles.headerTextWrap}>
              <Text style={styles.eyebrow}>NyZen Secure Identity</Text>
              <Text style={styles.title}>Identity Verification</Text>
            </View>
          </View>

          <View
            style={[
              styles.statusPill,
              {
                borderColor: errorText ? colors.danger : colors.primary,
                backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
              },
            ]}
          >
            <Ionicons
              name={errorText ? 'alert-circle-outline' : 'shield-checkmark-outline'}
              size={14}
              color={errorText ? colors.danger : colors.primary}
            />
            <Text style={[styles.statusPillText, { color: errorText ? colors.danger : colors.primary }]}>
              {errorText ? 'Action required' : `Step ${step} of 3`}
            </Text>
          </View>

          <Text style={styles.subtitle}>{statusText}</Text>
          <View style={styles.progressRow}>
            {[1, 2, 3].map((index) => {
              const active = index <= step && !errorText;
              return (
                <View key={index} style={styles.progressItem}>
                  <View
                    style={[
                      styles.progressDot,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.primary : 'transparent',
                      },
                    ]}
                  />
                  {index < 3 ? (
                    <View
                      style={[
                        styles.progressLine,
                        { backgroundColor: index < step && !errorText ? colors.primary : colors.border },
                      ]}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
          <View style={styles.progressLabelRow}>
            {stepLabels.map((label, index) => {
              const active = index + 1 <= step && !errorText;
              return (
                <Text key={label} style={[styles.progressLabel, active && styles.progressLabelActive]}>
                  {label}
                </Text>
              );
            })}
          </View>

          <View style={styles.securityBox}>
            <Ionicons name="lock-closed-outline" size={14} color={colors.body} />
            <Text style={styles.securityText}>
              Your verification is encrypted and processed securely.
            </Text>
          </View>

          {!errorText ? <ActivityIndicator size="small" color={colors.primary} style={styles.loader} /> : null}

          {errorText ? (
            <View style={styles.errorWrap}>
              <Text style={styles.errorText}>{errorText}</Text>
              <Button
                label="Retry Verification"
                onPress={() => setIsRetrying((value) => !value)}
              />
            </View>
          ) : null}

          <Pressable onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} style={styles.backPressable}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
        </Card>
      </View>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    bgOrbTop: {
      position: 'absolute',
      width: 220,
      height: 220,
      borderRadius: 110,
      top: -70,
      right: -70,
      backgroundColor: isDark ? 'rgba(142, 68, 255, 0.2)' : 'rgba(142, 68, 255, 0.12)',
    },
    bgOrbBottom: {
      position: 'absolute',
      width: 180,
      height: 180,
      borderRadius: 90,
      bottom: -50,
      left: -40,
      backgroundColor: isDark ? 'rgba(42, 219, 191, 0.15)' : 'rgba(42, 219, 191, 0.1)',
    },
    centerWrap: {
      flex: 1,
      justifyContent: 'center',
      padding: spacing.m,
    },
    card: {
      alignItems: 'stretch',
      backgroundColor: isDark ? colors.surface : colors.card,
      gap: spacing.s,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      maxWidth: 460,
      alignSelf: 'center',
      width: '100%',
    },
    heroPanel: {
      borderRadius: 14,
      padding: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(182,132,255,0.35)' : 'rgba(142,68,255,0.2)',
    },
    heroIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(17,19,39,0.65)' : 'rgba(255,255,255,0.9)',
    },
    heroTextWrap: {
      flex: 1,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      lineHeight: 18,
      color: colors.text,
      marginBottom: 1,
    },
    heroSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 11,
      lineHeight: 15,
      color: colors.body,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    logoWrap: {
      width: 42,
      height: 42,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    logo: {
      width: 26,
      height: 26,
    },
    headerTextWrap: {
      flex: 1,
    },
    eyebrow: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      marginBottom: 2,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 17,
      color: colors.text,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
    },
    statusPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    progressRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
    },
    progressItem: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
    },
    progressDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      borderWidth: 1.5,
    },
    progressLine: {
      flex: 1,
      height: 2,
      marginHorizontal: 6,
      borderRadius: 999,
    },
    progressLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: -2,
      gap: 4,
    },
    progressLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
      lineHeight: 14,
      textAlign: 'center',
    },
    progressLabelActive: {
      color: colors.primary,
      fontFamily: fonts.bold,
    },
    securityBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      padding: spacing.s,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surfaceAlt : '#F7F8FD',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    securityText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 11,
      lineHeight: 16,
      color: colors.body,
    },
    loader: {
      marginTop: spacing.xs,
      alignSelf: 'center',
    },
    errorWrap: {
      width: '100%',
      gap: spacing.s,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
      textAlign: 'center',
    },
    backPressable: {
      marginTop: spacing.xs,
      paddingVertical: spacing.xs,
      alignSelf: 'center',
    },
    backText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
  });
