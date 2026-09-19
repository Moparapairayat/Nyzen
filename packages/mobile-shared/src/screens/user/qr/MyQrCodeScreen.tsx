import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useNavigation, useRoute } from '@react-navigation/native';
import QRCode from 'react-native-qrcode-svg';
import { useAuth } from '../../../auth/AuthProvider';
import { Button, Card, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';

export function MyQrCodeScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const [isLoadingQr, setIsLoadingQr] = useState(true);
  const [isResetting, setIsResetting] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<Record<string, any> | null>(null);
  const qrRef = useRef<QRCode | null>(null);
  const activeCurrency = getActiveCurrency();
  const flow = String(route.params?.flow ?? '').trim().toLowerCase();
  const isRequestFlow = flow === 'request_money';
  const requestAmount = Number(route.params?.amount ?? 0);
  const hasRequestAmount = Number.isFinite(requestAmount) && requestAmount > 0;
  const requestNote = String(route.params?.note ?? '').trim();
  const requestTargetName = String(route.params?.contactName ?? '').trim();

  const qrValue = String(qrPayload?.qr?.value ?? '').trim();
  const walletId = String(qrPayload?.wallet?.id ?? '').trim();
  const displayName =
    String(qrPayload?.wallet?.display_name ?? '').trim() ||
    String(session?.user?.name ?? '').trim() ||
    'NyZen User';
  const displayPhone =
    String(qrPayload?.wallet?.phone ?? '').trim() ||
    String(session?.user?.mobile ?? session?.user?.phone ?? '').trim() ||
    '--';
  const heroTitle = isRequestFlow ? 'Collect with QR' : 'Share your QR';
  const heroSubtitle = isRequestFlow
    ? hasRequestAmount
      ? `Share this QR to request ${formatCurrencyAmount(requestAmount, activeCurrency as any)}${requestTargetName ? ` from ${requestTargetName}` : ''}.`
      : 'Share this QR so someone can scan and pay or review your request instantly.'
    : 'Let others scan to pay you in seconds.';
  const topBarTitle = isRequestFlow ? 'Request QR' : 'My QR Code';
  const topBarSubtitle = isRequestFlow ? 'Share to collect money' : 'Receive money instantly';
  const shareMessage = isRequestFlow
    ? `Request QR${hasRequestAmount ? ` for ${formatCurrencyAmount(requestAmount, activeCurrency as any)}` : ''}: ${qrValue}`
    : `Wallet QR: ${qrValue}`;

  const qrPalette = useMemo(
    () => ({
      foreground: isDark ? '#0F172A' : colors.primary,
      background: isDark ? '#F8FAFC' : colors.white,
    }),
    [colors.primary, colors.white, isDark],
  );

  const loadQr = async () => {
    try {
      setIsLoadingQr(true);
      setQrError(null);
      const response = await userService.getMyQrCode({
        amount: isRequestFlow && hasRequestAmount ? requestAmount : undefined,
        note: isRequestFlow && requestNote ? requestNote : undefined,
      });
      setQrPayload(response ?? null);
    } catch (error: any) {
      const message =
        String(error?.response?.data?.message ?? '').trim() ||
        'Unable to load QR code right now.';
      setQrError(message);
    } finally {
      setIsLoadingQr(false);
    }
  };

  useEffect(() => {
    void loadQr();
  }, []);

  const getQrBase64 = () =>
    new Promise<string>((resolve, reject) => {
      if (!qrRef.current) {
        reject(new Error('QR not ready'));
        return;
      }
      qrRef.current.toDataURL((data) => resolve(data));
    });

  const ensureQrFile = async () => {
    const base64 = await getQrBase64();
    const fs = FileSystem as any;
    const cacheDir = fs.cacheDirectory || fs.documentDirectory || '';
    if (!cacheDir) throw new Error('No writable cache directory available');
    const fileUri = `${cacheDir}nyzen-qr.png`;
    await FileSystem.writeAsStringAsync(fileUri, base64, {
      encoding: fs.EncodingType?.Base64 ?? ('base64' as any),
    });
    return fileUri;
  };

  const handleShare = async () => {
    if (!qrValue) {
      Alert.alert('QR unavailable', 'Generate your QR first.');
      return;
    }

    try {
      const fileUri = await ensureQrFile();
      const sharingAvailable = await Sharing.isAvailableAsync();
      if (sharingAvailable) {
        await Sharing.shareAsync(fileUri);
        return;
      }
      await Share.share({ message: shareMessage });
    } catch {
      Alert.alert('Share failed', 'Unable to share QR code right now.');
    }
  };

  const handleCopy = async () => {
    if (!qrValue) {
      Alert.alert('QR unavailable', 'Generate your QR first.');
      return;
    }

    await Clipboard.setStringAsync(qrValue);
    Alert.alert('Copied', 'QR code data copied to clipboard.');
  };

  const handleSave = async () => {
    if (!qrValue) {
      Alert.alert('QR unavailable', 'Generate your QR first.');
      return;
    }

    try {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Allow photo access to save QR code.');
        return;
      }
      const fileUri = await ensureQrFile();
      const asset = await MediaLibrary.createAssetAsync(fileUri);
      await MediaLibrary.createAlbumAsync('Wallet', asset, false);
      Alert.alert('Saved', 'QR code saved to your gallery.');
    } catch {
      Alert.alert('Save failed', 'Unable to save QR code right now.');
    }
  };

  const handleResetQr = async () => {
    try {
      setIsResetting(true);
      setQrError(null);
      await userService.removeMyQrCode();
      await loadQr();
      Alert.alert(
        'QR reset',
        isRequestFlow
          ? 'Your old request QR has been revoked and a fresh one is ready.'
          : 'Your old QR has been revoked and a new QR is ready.',
      );
    } catch (error: any) {
      const message =
        String(error?.response?.data?.message ?? '').trim() ||
        'Unable to reset QR right now.';
      Alert.alert('Reset failed', message);
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title={topBarTitle}
        subtitle={topBarSubtitle}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroTitle}>{heroTitle}</Text>
          <Text style={styles.heroSubtitle}>{heroSubtitle}</Text>
          {isRequestFlow && hasRequestAmount ? (
            <View style={styles.heroRequestPill}>
              <AppIcon ionicon="cash-outline" size={14} color={colors.white} />
              <Text style={styles.heroRequestPillText}>
                {formatCurrencyAmount(requestAmount, activeCurrency as any)}
              </Text>
            </View>
          ) : null}
        </LinearGradient>

        <Card style={styles.qrCard}>
          <View style={styles.qrBox}>
            <View style={[styles.qrCanvas, { backgroundColor: qrPalette.background }]}>
              {qrValue ? (
                <QRCode
                  key={qrValue}
                  value={qrValue}
                  size={180}
                  color={qrPalette.foreground}
                  backgroundColor={qrPalette.background}
                  getRef={(ref) => (qrRef.current = ref)}
                />
              ) : (
                <Text style={styles.loadingText}>{isLoadingQr ? 'Loading QR...' : 'QR unavailable'}</Text>
              )}
            </View>
          </View>
          <Text style={styles.qrCodeText}>{isRequestFlow ? 'REQUEST QR' : 'MOBILE'} - {walletId || '--'}</Text>
          <View style={styles.actionRow}>
            <ActionPill icon="share-social-outline" label="Share" onPress={handleShare} styles={styles} colors={colors} isDark={isDark} />
            <ActionPill icon="download-outline" label="Save" onPress={handleSave} styles={styles} colors={colors} isDark={isDark} />
            <ActionPill icon="copy-outline" label="Copy" onPress={handleCopy} styles={styles} colors={colors} isDark={isDark} />
          </View>
          {qrError ? <Text style={styles.errorText}>{qrError}</Text> : null}
          <Button
            label={isResetting ? 'Resetting...' : 'Reset QR'}
            variant="ghost"
            disabled={isResetting}
            style={styles.resetButton}
            onPress={() => void handleResetQr()}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Details</Text>
          <ListItem title="Name" subtitle={displayName} />
          <ListItem title="Wallet ID" subtitle={walletId || '--'} />
          <ListItem title="Phone" subtitle={displayPhone} />
          {isRequestFlow && hasRequestAmount ? (
            <ListItem title="Requested Amount" subtitle={formatCurrencyAmount(requestAmount, activeCurrency as any)} />
          ) : null}
          {isRequestFlow && requestNote ? <ListItem title="Request Note" subtitle={requestNote} /> : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function ActionPill({
  icon,
  label,
  onPress,
  styles,
  colors,
  isDark,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
  isDark: boolean;
}) {
  return (
    <Pressable
      style={[
        styles.actionPill,
        {
          backgroundColor: isDark ? colors.surface : colors.white,
          borderColor: isDark ? colors.border : colors.borderLight,
        },
      ]}
      onPress={onPress}
    >
      <AppIcon ionicon={icon as any} size={16} color={colors.primary} />
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: 20,
      padding: spacing.l,
      marginBottom: spacing.m,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    heroRequestPill: {
      marginTop: spacing.m,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
    },
    heroRequestPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    qrCard: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.surface : colors.card,
      ...shadows.soft,
    },
    qrBox: {
      width: 240,
      height: 240,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
    },
    qrCanvas: {
      width: 210,
      height: 210,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    qrCodeText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      marginBottom: spacing.m,
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    actionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
    },
    actionLabel: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
      textAlign: 'center',
    },
    resetButton: {
      marginTop: spacing.s,
    },
  });
