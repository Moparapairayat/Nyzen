import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { useAuth } from '../../../auth/AuthProvider';
import { userImages } from '../../../media/userImages';
import { userService } from '../../../services/ui/user';
import { authService } from '../../../services/ui/auth';

const nextSteps = [
  'Your KYC request has been submitted for verification.',
  'Approved KYC updates your account status automatically.',
  'Once approved, full NyZen features and higher limits unlock.',
];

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
  KycSuccessScreen?: {
    didit?: {
      sessionId?: string | null;
      status?: string;
      reason?: string | null;
      resolution?: DiditResolution | null;
      canRetry?: boolean;
    };
  };
};

type KycSuccessRoute = RouteProp<Params, 'KycSuccessScreen'>;

const statusTitle: Record<string, string> = {
  APPROVED: 'KYC Approved',
  PENDING_REVIEW: 'Verification Submitted',
  STARTED: 'Verification In Progress',
  CREATED: 'Session Created',
  REJECTED: 'Verification Rejected',
  FAILED: 'Verification Failed',
  CANCELED: 'Verification Canceled',
};

const statusMeta: Record<string, { icon: keyof typeof Ionicons.glyphMap; colorKey: 'success' | 'warning' | 'danger' | 'primary' }> = {
  APPROVED: { icon: 'checkmark-circle', colorKey: 'success' },
  PENDING_REVIEW: { icon: 'time', colorKey: 'warning' },
  STARTED: { icon: 'play-circle', colorKey: 'primary' },
  CREATED: { icon: 'ellipsis-horizontal-circle', colorKey: 'primary' },
  REJECTED: { icon: 'close-circle', colorKey: 'danger' },
  FAILED: { icon: 'close-circle', colorKey: 'danger' },
  CANCELED: { icon: 'close-circle', colorKey: 'danger' },
  NOT_STARTED: { icon: 'radio-button-off', colorKey: 'primary' },
};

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
  if (['pending', 'in review', 'inreview', 'submitted', 'processing', 'escalated'].includes(status)) {
    return 'PENDING_REVIEW';
  }
  return 'NOT_STARTED';
}

function isTerminalDiditStatus(status: DiditScreenStatus): boolean {
  return status === 'APPROVED' || status === 'REJECTED' || status === 'FAILED' || status === 'CANCELED';
}

export function KycSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<KycSuccessRoute>();
  const { updateStage, updateSession, session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const initialStatus = toDiditScreenStatus(route.params?.didit?.status ?? 'PENDING_REVIEW');
  const initialResolution = route.params?.didit?.resolution ?? null;
  const initialReason = route.params?.didit?.reason ?? null;

  const [liveStatus, setLiveStatus] = useState<DiditScreenStatus>(initialStatus);
  const [liveReason, setLiveReason] = useState<string | null>(initialReason);
  const [liveResolution, setLiveResolution] = useState<DiditResolution | null>(initialResolution);
  const [liveCanRetry, setLiveCanRetry] = useState<boolean>(Boolean(route.params?.didit?.canRetry));
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncHint, setSyncHint] = useState<string | null>(null);
  const approvalSyncedRef = useRef(false);

  const syncApprovedSession = useCallback(async () => {
    if (approvalSyncedRef.current) return;
    approvalSyncedRef.current = true;
    try {
      const me = await authService.me();
      const latestUser = me.data?.user;
      if (latestUser) {
        await updateSession({
          user: {
            ...(session?.user ?? {}),
            ...latestUser,
          },
          stage: 'ready',
        });
        return;
      }
    } catch {
      // Keep the user flow resilient even when profile refresh fails.
    }
    await updateStage('ready');
  }, [session?.user, updateSession, updateStage]);

  const refreshDiditStatus = useCallback(async (): Promise<DiditScreenStatus | null> => {
    try {
      const response = await userService.getDiditKycSessionStatus({ refresh: true });
      const didit = response?.didit ?? {};
      const decision = response?.decision ?? didit?.decision;
      const providerStatus = response?.provider_status ?? didit?.provider_status;
      const lifecycleStatus = didit?.status ?? response?.kyc_status;
      const next = toDiditScreenStatus(lifecycleStatus || decision || providerStatus);
      const resolution: DiditResolution | null =
        didit?.resolution && typeof didit.resolution === 'object' ? didit.resolution : null;
      const reason =
        resolution?.en ??
        resolution?.bn ??
        response?.didit?.reason ??
        response?.reason ??
        null;
      const canRetry = Boolean(didit?.can_retry);

      setLiveStatus(next);
      setLiveReason(reason);
      setLiveResolution(resolution);
      setLiveCanRetry(canRetry);
      setSyncHint(null);

      if (next === 'APPROVED') {
        await syncApprovedSession();
      }

      return next;
    } catch {
      setSyncHint('Waiting for provider confirmation...');
      return null;
    }
  }, [syncApprovedSession]);

  useEffect(() => {
    let active = true;

    const loop = async () => {
      if (isTerminalDiditStatus(liveStatus)) {
        if (liveStatus === 'APPROVED') {
          await syncApprovedSession();
        }
        return;
      }

      setIsSyncing(true);
      for (let i = 0; i < 60; i += 1) {
        if (!active) return;
        const next = await refreshDiditStatus();
        if (!active) return;
        if (next && isTerminalDiditStatus(next)) break;
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
      if (active) {
        setIsSyncing(false);
      }
    };

    void loop();

    return () => {
      active = false;
    };
  }, [liveStatus, refreshDiditStatus, syncApprovedSession]);

  const resolvedTitle = statusTitle[liveStatus] ?? 'Verification Submitted';
  const meta = statusMeta[liveStatus] ?? statusMeta.NOT_STARTED;
  const statusColor = colors[meta.colorKey];
  const isApproved = liveStatus === 'APPROVED';
  const isRejected = liveStatus === 'REJECTED' || liveStatus === 'FAILED' || liveStatus === 'CANCELED';
  const tips = Array.isArray(liveResolution?.tips)
    ? liveResolution.tips.map((item) => String(item ?? '').trim()).filter(Boolean)
    : [];
  const canRetry = Boolean(liveCanRetry || isRejected);

  const handleBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    if (isApproved) {
      void syncApprovedSession();
      return;
    }

    navigation.replace('KycDiditSessionScreen');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="KYC Verification" subtitle="Nyzen verification status" onBack={handleBack} />
      <View style={styles.content}>
        <Card style={styles.heroCard}>
          <View style={styles.brandBadge}>
            <Image source={userImages.logoIcon} style={styles.logo} resizeMode="contain" />
          </View>

          <View style={styles.statusIconWrap}>
            <Ionicons name={meta.icon} size={56} color={statusColor} />
          </View>

          <Text style={styles.title}>{resolvedTitle}</Text>
          <Text style={styles.subtitle}>
            {isApproved
              ? 'Your identity is verified. You can now access full Nyzen account features.'
              : isRejected
                ? 'Verification did not pass. Please re-start KYC and submit clear documents.'
                : 'Your KYC has been submitted. We are waiting for final verification confirmation.'}
          </Text>

          <View style={[styles.statusPill, { backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft }]}>
            <Ionicons name={meta.icon} size={14} color={statusColor} />
            <Text style={[styles.statusText, { color: statusColor }]}>Status: {liveStatus}</Text>
          </View>

          {isSyncing && !isTerminalDiditStatus(liveStatus) ? (
            <Text style={styles.syncText}>Checking live status...</Text>
          ) : null}
          {syncHint ? <Text style={styles.syncHintText}>{syncHint}</Text> : null}
          {liveReason ? <Text style={styles.reasonText}>Reason: {liveReason}</Text> : null}
          {tips.length ? (
            <View style={styles.tipWrap}>
              {tips.map((tip) => (
                <Text key={tip} style={styles.tipText}>- {tip}</Text>
              ))}
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Next Steps</Text>
          {nextSteps.map((step, index) => (
            <View key={step} style={styles.stepRow}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>{index + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </Card>

        <View style={styles.actionRow}>
          <Button
            label={isApproved ? 'Continue to Dashboard' : 'Refresh Status'}
            onPress={() => {
              if (isApproved) {
                void syncApprovedSession();
                return;
              }
              void refreshDiditStatus();
            }}
          />
          <Button
            label={isRejected ? 'Retry KYC' : 'Open KYC Screen'}
            variant="secondary"
            onPress={() =>
              navigation.navigate('KycDiditSessionScreen', {
                forceNew: canRetry,
              })
            }
          />
        </View>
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
    content: {
      flex: 1,
      padding: spacing.m,
      gap: spacing.s,
    },
    heroCard: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surface : colors.card,
    },
    brandBadge: {
      width: 48,
      height: 48,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      marginBottom: spacing.s,
    },
    logo: {
      width: 28,
      height: 28,
    },
    statusIconWrap: {
      width: 92,
      height: 92,
      borderRadius: 46,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      marginBottom: spacing.s,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 18,
      lineHeight: 24,
      color: colors.text,
      marginBottom: spacing.xs,
      textAlign: 'center',
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.s,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.m,
      paddingVertical: 6,
      borderRadius: 999,
      marginBottom: spacing.s,
    },
    statusText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      lineHeight: 16,
    },
    syncText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.xs,
    },
    syncHintText: {
      fontFamily: fonts.regular,
      fontSize: 11,
      lineHeight: 16,
      color: colors.muted,
      textAlign: 'center',
      marginBottom: spacing.xs,
    },
    reasonText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.xs,
    },
    tipWrap: {
      width: '100%',
      marginTop: spacing.xs,
      gap: 4,
    },
    tipText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      lineHeight: 19,
      color: colors.text,
      marginBottom: spacing.s,
    },
    stepRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    stepBadge: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.primarySoft : colors.primarySoft,
    },
    stepBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      lineHeight: 15,
      color: colors.primary,
    },
    stepText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    actionRow: {
      gap: spacing.s,
    },
  });
