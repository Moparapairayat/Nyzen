import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { nyzenMarkDataUri } from '../../../media/nyzenMarkBase64';

type GetPaidSheetProps = {
  visible: boolean;
  onClose: () => void;
  user: Record<string, any> | null | undefined;
  displayName: string;
  /** With the @, e.g. "@ayesha". */
  handle: string;
  onRequestAmount: () => void;
  onOpenFullQr: () => void;
  onPaymentLink?: () => void;
};

/** Everything someone needs to pay you: your QR, your ZenTag, and one-tap sharing. */
export function GetPaidSheet({
  visible,
  onClose,
  user,
  displayName,
  handle,
  onRequestAmount,
  onOpenFullQr,
  onPaymentLink,
}: GetPaidSheetProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [qrValue, setQrValue] = useState('');
  const [qrState, setQrState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The QR is fetched the first time the sheet opens, then kept.
  useEffect(() => {
    if (!visible || qrState === 'loading' || qrState === 'ready') return;
    let active = true;
    setQrState('loading');
    userService
      .getMyQrCode()
      .then((response: any) => {
        if (!active) return;
        const value = String(response?.qr?.value ?? '').trim();
        setQrValue(value);
        setQrState(value ? 'ready' : 'failed');
      })
      .catch(() => {
        if (active) setQrState('failed');
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  const copy = async () => {
    if (!handle) return;
    await Clipboard.setStringAsync(handle);
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1600);
  };

  const share = () => {
    if (!handle) return;
    void Share.share({ message: `Pay me on NyZen: ${handle}` });
  };

  const actions: Array<{ key: string; icon: AppIconName; label: string; onPress: () => void }> = [
    { key: 'copy', icon: copied ? 'check' : 'copy', label: copied ? 'Copied' : 'Copy', onPress: () => void copy() },
    { key: 'share', icon: 'share', label: 'Share', onPress: share },
    { key: 'qr', icon: 'qr', label: 'Full QR', onPress: onOpenFullQr },
    ...(onPaymentLink
      ? [{ key: 'link', icon: 'external' as AppIconName, label: 'Pay link', onPress: onPaymentLink }]
      : []),
  ];

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.who}>
            <UserAvatar user={user as any} name={displayName} size={56} imageSize={56} />
            <Text style={styles.name} numberOfLines={1}>
              {displayName}
            </Text>
            {handle ? <Text style={styles.handleText}>{handle}</Text> : null}
          </View>

          <View style={styles.qrCard}>
            {qrState === 'ready' ? (
              <QRCode
                value={qrValue}
                size={188}
                color="#023730"
                backgroundColor="#FFFFFF"
                ecl="H"
                logo={{ uri: nyzenMarkDataUri }}
                logoSize={40}
                logoBackgroundColor="#FFFFFF"
                logoMargin={4}
                logoBorderRadius={10}
              />
            ) : qrState === 'failed' ? (
              <View style={styles.qrEmpty}>
                <AppIcon name="qr" size={28} color={colors.muted} />
                <Text style={styles.qrEmptyText}>QR isn't available right now. Your ZenTag still works.</Text>
              </View>
            ) : (
              <View style={styles.qrEmpty}>
                <ActivityIndicator color={colors.primary} />
              </View>
            )}
          </View>
          <Text style={styles.hint}>Scan with NyZen to pay me, or share my ZenTag</Text>

          <View style={styles.actions}>
            {actions.map((action) => (
              <Pressable
                key={action.key}
                style={styles.action}
                onPress={action.onPress}
                disabled={(action.key === 'copy' || action.key === 'share') && !handle}
                accessibilityRole="button"
                accessibilityLabel={action.key === 'copy' ? `Copy ${handle}` : action.label}
              >
                {({ pressed }) => (
                  <>
                    <View style={[styles.actionCircle, pressed && styles.actionCirclePressed]}>
                      <AppIcon
                        name={action.icon}
                        size={20}
                        color={colors.primary}
                        weight={action.key === 'copy' && copied ? 'bold' : 'regular'}
                      />
                    </View>
                    <Text style={styles.actionLabel}>{action.label}</Text>
                  </>
                )}
              </Pressable>
            ))}
          </View>

          <Pressable
            style={({ pressed }) => [styles.request, pressed && styles.pressed]}
            onPress={onRequestAmount}
            accessibilityRole="button"
          >
            <AppIcon name="request" size={18} color={colors.primary} />
            <Text style={styles.requestText}>Request a specific amount</Text>
            <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
      paddingBottom: spacing.xl,
    },
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    pressed: {
      opacity: 0.7,
    },
    who: {
      marginTop: spacing.m,
      alignItems: 'center',
    },
    name: {
      marginTop: spacing.s,
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    handleText: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    qrCard: {
      marginTop: spacing.m,
      alignSelf: 'center',
      width: 220,
      height: 220,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.xl,
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    qrEmpty: {
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
    },
    qrEmptyText: {
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    hint: {
      marginTop: spacing.s + 2,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    actions: {
      marginTop: spacing.l,
      flexDirection: 'row',
      justifyContent: 'space-evenly',
    },
    action: {
      minWidth: 72,
      alignItems: 'center',
      gap: 6,
    },
    actionCircle: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    actionCirclePressed: {
      opacity: 0.7,
    },
    actionLabel: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    request: {
      marginTop: spacing.l,
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    requestText: {
      flex: 1,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
  });
