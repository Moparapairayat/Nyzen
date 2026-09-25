import React, { useMemo, useRef, useState } from 'react';
import { Alert, Share, StyleSheet, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from './AppIcon';
import ViewShot, { captureScreen } from 'react-native-view-shot';
import { useTheme } from '../lib/hooks/useTheme';
import { userService } from '../lib/api/user';
import { ActionButton } from './ServiceKit';
import type { SuccessDetail } from './SuccessDetailsCard';
import { fonts, spacing } from './theme';

type ReceiptActionsProps = {
  details: SuccessDetail[];
  receiptTitle?: string;
  filePrefix?: string;
  transactionReference?: string;
  hideShareButton?: boolean;
  /** Draws a custom share control in place of the default button. */
  renderTrigger?: (trigger: { share: () => void; busy: boolean }) => React.ReactNode;
};

type ReceiptMeta = {
  verificationHash?: string;
  generatedAt?: string;
};

const toSafeFileSuffix = (value: string) =>
  value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();

export function ReceiptActions({
  details,
  receiptTitle = 'Transaction Receipt',
  filePrefix = 'nyzen-transaction',
  transactionReference,
  hideShareButton = false,
  renderTrigger,
}: ReceiptActionsProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [isSharing, setIsSharing] = useState(false);
  const [captureDetails, setCaptureDetails] = useState<SuccessDetail[]>(details);
  const [captureGeneratedAt, setCaptureGeneratedAt] = useState(() => new Date().toLocaleString());
  const receiptMetaRef = useRef<ReceiptMeta | null>(null);
  const hasRequestedServerReceiptRef = useRef(false);
  const viewShotRef = useRef<any>(null);

  const transactionId = useMemo(() => {
    const row = details.find((item) => item.label.toLowerCase() === 'transaction id');
    return String(row?.value ?? '').trim();
  }, [details]);

  const referenceValue = useMemo(() => {
    const explicit = String(transactionReference ?? '').trim();
    if (explicit) return explicit;
    const row = details.find((item) => item.label.toLowerCase() === 'reference');
    const fallbackReference = String(row?.value ?? '').trim();
    if (fallbackReference) return fallbackReference;
    return transactionId;
  }, [details, transactionId, transactionReference]);

  const amountValue = useMemo(() => {
    const row = details.find((item) => item.label.toLowerCase() === 'amount');
    return String(row?.value ?? '').trim();
  }, [details]);

  const statusValue = useMemo(() => {
    const row = details.find((item) => item.label.toLowerCase() === 'status');
    return String(row?.value ?? 'Success').trim() || 'Success';
  }, [details]);

  const methodValue = useMemo(() => {
    const row = details.find((item) => item.label.toLowerCase() === 'method');
    return String(row?.value ?? '').trim();
  }, [details]);

  const statusTone = useMemo(() => {
    const normalized = statusValue.toLowerCase();
    if (normalized.includes('fail') || normalized.includes('reject')) {
      return {
        accent: '#FF6B7D',
        pillBg: 'rgba(255,107,125,0.18)',
        pillBorder: 'rgba(255,107,125,0.34)',
        heroStart: '#462136',
        heroEnd: '#162A27',
      };
    }
    if (normalized.includes('pending') || normalized.includes('process')) {
      return {
        accent: '#F4C542',
        pillBg: 'rgba(244,197,66,0.2)',
        pillBorder: 'rgba(244,197,66,0.36)',
        heroStart: '#3D2D17',
        heroEnd: '#272018',
      };
    }
    return {
      accent: '#62E8A5',
      pillBg: 'rgba(98,232,165,0.2)',
      pillBorder: 'rgba(98,232,165,0.35)',
      heroStart: '#0B5A4E',
      heroEnd: '#06332C',
    };
  }, [statusValue]);

  const mergeReceiptDetails = (rows: SuccessDetail[], meta: ReceiptMeta | null) => {
    if (!meta) return rows;
    const merged = [...rows];
    if (meta.verificationHash && !merged.some((row) => row.label.toLowerCase() === 'verification hash')) {
      merged.push({ label: 'Verification Hash', value: meta.verificationHash });
    }
    if (meta.generatedAt && !merged.some((row) => row.label.toLowerCase() === 'receipt generated')) {
      merged.push({ label: 'Receipt Generated', value: meta.generatedAt });
    }
    return merged;
  };

  const fetchServerReceiptMeta = async (): Promise<ReceiptMeta | null> => {
    if (hasRequestedServerReceiptRef.current) {
      return receiptMetaRef.current;
    }
    hasRequestedServerReceiptRef.current = true;
    if (!referenceValue) {
      return null;
    }

    try {
      const payload = await userService.getWalletTransactionReceipt(referenceValue);
      const verificationHash = String(payload?.receipt?.verification_hash ?? '').trim();
      const generatedAt = String(payload?.receipt?.generated_at ?? '').trim();
      const meta: ReceiptMeta | null =
        verificationHash || generatedAt
          ? {
              verificationHash: verificationHash || undefined,
              generatedAt: generatedAt || undefined,
            }
          : null;
      receiptMetaRef.current = meta;
      return meta;
    } catch {
      receiptMetaRef.current = null;
      return null;
    }
  };

  const prepareReceiptCapture = async () => {
    const meta = await fetchServerReceiptMeta();
    const mergedDetails = mergeReceiptDetails(details, meta);
    const generatedAt = new Date().toLocaleString();
    setCaptureDetails(mergedDetails);
    setCaptureGeneratedAt(generatedAt);
    await new Promise((resolve) => setTimeout(resolve, 120));

    return {
      mergedDetails,
      generatedAt,
    };
  };

  const captureReceiptImage = async () => {
    const { mergedDetails } = await prepareReceiptCapture();
    const fallbackId = `receipt-${Date.now()}`;
    const baseSuffix = toSafeFileSuffix(transactionId || fallbackId) || fallbackId;
    const safeSuffix = `${baseSuffix}-${Date.now()}`;
    const cacheDir = (FileSystem as any).cacheDirectory || (FileSystem as any).documentDirectory || '';
    if (!cacheDir) {
      throw new Error('File system directory unavailable');
    }

    const rawUri = await viewShotRef.current?.capture?.();
    if (!rawUri) {
      throw new Error('Unable to capture receipt image.');
    }

    const targetUri = `${cacheDir}${filePrefix}-${safeSuffix}.png`;
    await FileSystem.copyAsync({ from: rawUri, to: targetUri });

    return {
      targetUri,
      mergedDetails,
    };
  };

  const shareImageUri = async (uri: string) => {
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Receipt image',
        UTI: 'public.png',
      });
      return;
    }

    await Share.share({
      title: receiptTitle,
      message: 'Receipt image',
      url: uri,
    });
  };

  if (!details?.length) {
    return null;
  }

  const handleShareReceipt = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const { targetUri } = await captureReceiptImage();
      await shareImageUri(targetUri);
    } catch {
      try {
        const rawUri = await captureScreen({
          format: 'png',
          quality: 1,
          result: 'tmpfile',
        });
        await shareImageUri(rawUri);
      } catch {
        Alert.alert(
          'Image share unavailable',
          'Unable to generate receipt image. Rebuild the app once and try again.',
        );
      }
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <>
      {renderTrigger ? (
        renderTrigger({ share: () => void handleShareReceipt(), busy: isSharing })
      ) : (
      <View style={styles.actions}>
        {!hideShareButton ? (
          <ActionButton
            label="Share receipt"
            tone="secondary"
            loading={isSharing}
            loadingLabel="Preparing receipt…"
            onPress={() => void handleShareReceipt()}
          />
        ) : null}
      </View>
      )}

      <View pointerEvents="none" style={styles.captureHost}>
        <ViewShot ref={viewShotRef} collapsable={false} options={{ format: 'png', quality: 1, result: 'tmpfile' }}>
          <View collapsable={false} style={styles.captureCard}>
            <LinearGradient
              colors={['#01443D', '#021A17', '#010B0A']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.captureBackdrop}
            />
            <View style={styles.captureGlowTop} />
            <View style={styles.captureGlowBottom} />
            <Text style={styles.captureWatermark}>NYZEN</Text>

            <View style={styles.captureHeader}>
              <View style={styles.captureBrandWrap}>
                <View style={styles.captureLogoBadge}>
                  <AppIcon ionicon="shield-checkmark-outline" size={13} color="#F7FBFA" />
                </View>
                <Text style={styles.captureBrand}>NyZen</Text>
              </View>
              <Text
                style={[
                  styles.capturePill,
                  {
                    color: statusTone.accent,
                    backgroundColor: statusTone.pillBg,
                    borderColor: statusTone.pillBorder,
                  },
                ]}
              >
                {statusValue || 'Receipt'}
              </Text>
            </View>

            <Text style={styles.captureTitle}>{receiptTitle}</Text>
            <Text style={styles.captureSubtitle}>Secure transaction summary</Text>
            <Text style={styles.captureEdition}>Premium Receipt</Text>

            <LinearGradient
              colors={[statusTone.heroStart, statusTone.heroEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.captureHero}
            >
              <Text style={styles.captureHeroLabel}>Transaction Amount</Text>
              <Text style={styles.captureHeroAmount}>{amountValue || 'Unavailable'}</Text>
              <View style={styles.captureHeroMetaRow}>
                <View style={styles.captureHeroMetaPill}>
                  <Text style={styles.captureHeroMetaText}>{methodValue || 'NyZen Transfer'}</Text>
                </View>
                <View style={styles.captureHeroMetaPill}>
                  <Text style={styles.captureHeroMetaText}>{statusValue}</Text>
                </View>
              </View>
            </LinearGradient>

            <View style={styles.captureMetaRow}>
              <View style={styles.captureMetaCard}>
                <Text style={styles.captureMetaLabel}>Generated</Text>
                <Text style={styles.captureMetaValue}>{captureGeneratedAt}</Text>
              </View>
              <View style={styles.captureMetaCard}>
                <Text style={styles.captureMetaLabel}>Reference</Text>
                <Text style={styles.captureMetaValue}>{referenceValue || 'Unavailable'}</Text>
              </View>
            </View>

            <View style={styles.captureDetailsCard}>
              {captureDetails.map((row, index) => (
                <View
                  key={`${row.label}-${row.value}`}
                  style={[
                    styles.captureDetailRow,
                    index === captureDetails.length - 1 ? styles.captureDetailRowLast : null,
                  ]}
                >
                  <Text style={styles.captureDetailLabel}>{row.label}</Text>
                  <Text style={styles.captureDetailValue}>{row.value}</Text>
                </View>
              ))}
            </View>

            <Text style={styles.captureFoot}>Generated by NyZen</Text>
          </View>
        </ViewShot>
      </View>
    </>
  );
}

const createStyles = (colors: typeof import('./theme').lightColors) =>
  StyleSheet.create({
    actions: {
      width: '100%',
      gap: spacing.s,
      marginTop: spacing.m,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    captureHost: {
      position: 'absolute',
      left: -10000,
      top: -10000,
      width: 390,
    },
    captureCard: {
      position: 'relative',
      width: 380,
      backgroundColor: '#021A17',
      borderRadius: 28,
      padding: 24,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      overflow: 'hidden',
    },
    captureBackdrop: {
      ...StyleSheet.absoluteFillObject,
    },
    captureGlowTop: {
      position: 'absolute',
      top: -60,
      right: -40,
      width: 180,
      height: 180,
      borderRadius: 999,
      backgroundColor: 'rgba(18, 160, 138, 0.24)',
    },
    captureGlowBottom: {
      position: 'absolute',
      bottom: -70,
      left: -50,
      width: 190,
      height: 190,
      borderRadius: 999,
      backgroundColor: 'rgba(35, 112, 101, 0.18)',
    },
    captureWatermark: {
      position: 'absolute',
      right: 18,
      top: 102,
      fontFamily: fonts.bold,
      fontSize: 40,
      color: 'rgba(255,255,255,0.04)',
      letterSpacing: 2.5,
    },
    captureHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.m,
    },
    captureBrandWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    captureLogoBadge: {
      width: 24,
      height: 24,
      borderRadius: 8,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.22)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    captureBrand: {
      fontFamily: fonts.bold,
      fontSize: 24,
      color: '#F7FBFA',
    },
    capturePill: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: '#D0E7E4',
      backgroundColor: 'rgba(20, 184, 160, 0.16)',
      borderWidth: 1,
      borderColor: 'rgba(20, 184, 160, 0.28)',
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
      overflow: 'hidden',
    },
    captureTitle: {
      fontFamily: fonts.bold,
      fontSize: 22,
      color: '#F7FBFA',
      marginBottom: 4,
    },
    captureSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: '#B5C9C5',
      marginBottom: 6,
    },
    captureEdition: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: '#9EF5E9',
      textTransform: 'uppercase',
      letterSpacing: 1.2,
      marginBottom: spacing.m,
    },
    captureHero: {
      borderRadius: 22,
      padding: 18,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      marginBottom: spacing.m,
    },
    captureHeroLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: '#93AAA5',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      marginBottom: 8,
    },
    captureHeroAmount: {
      fontFamily: fonts.bold,
      fontSize: 28,
      color: '#FFFFFF',
      marginBottom: 12,
    },
    captureHeroMetaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    captureHeroMetaPill: {
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.07)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    captureHeroMetaText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: '#E6EFED',
    },
    captureMetaRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    captureMetaCard: {
      flex: 1,
      backgroundColor: 'rgba(255,255,255,0.06)',
      borderRadius: 16,
      padding: 12,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.06)',
    },
    captureMetaLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: '#8AA29D',
      marginBottom: 6,
      textTransform: 'uppercase',
    },
    captureMetaValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: '#F7FBFA',
    },
    captureDetailsCard: {
      backgroundColor: '#FFFFFF',
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    captureDetailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: '#E4EDEB',
    },
    captureDetailRowLast: {
      borderBottomWidth: 0,
    },
    captureDetailLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: '#4D5E5B',
    },
    captureDetailValue: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: '#0E1B1F',
      textAlign: 'right',
    },
    captureFoot: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: '#9AB3AE',
      textAlign: 'center',
      marginTop: spacing.m,
      letterSpacing: 0.3,
    },
  });



