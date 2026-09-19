import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Button, Card, Input, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type ScanHistoryItem = {
  id: string;
  title: string;
  type: string;
  amount?: number;
};

export function ScanQrCodeScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const [manualCode, setManualCode] = useState('');
  const [hasScanned, setHasScanned] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>([]);
  const [permission, requestPermission] = useCameraPermissions();
  const activeCurrency = getActiveCurrency();

  const addHistory = (item: ScanHistoryItem) => {
    setScanHistory((prev) => {
      const next = [item, ...prev.filter((row) => row.id !== item.id)];
      return next.slice(0, 6);
    });
  };

  const resolveAndRoute = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) {
      Alert.alert('Missing code', 'Scan or enter a QR code first.');
      return;
    }

    try {
      setIsProcessing(true);
      const response = await userService.scanQrCode({ code });
      const scan = response?.scan ?? response ?? {};
      const recipient =
        scan?.recipient && typeof scan.recipient === 'object' ? scan.recipient : {};
      const name = String(recipient?.name ?? recipient?.display_name ?? '').trim() || 'Recipient';
      const mobile = String(recipient?.mobile ?? recipient?.phone ?? '').trim();
      const username = String(recipient?.username ?? '').trim();
      const walletId = String(recipient?.wallet_id ?? '').trim();
      const identifier = username ? `@${username}` : mobile || walletId;
      const action = String(scan?.action ?? 'transfer').trim().toLowerCase();
      const type = String(scan?.type ?? 'transfer').trim();
      const amountValue = Number(scan?.amount ?? 0);
      const hasAmount = Number.isFinite(amountValue) && amountValue > 0;
      const note = String(scan?.note ?? '').trim();

      addHistory({
        id: `${recipient?.id ?? identifier ?? code}`,
        title: name,
        type: type || 'Transfer',
        amount: hasAmount ? amountValue : undefined,
      });

      if (action === 'self') {
        Alert.alert(
          'This is your QR',
          'You scanned your own QR code. Share it with others to receive money.',
          [
            { text: 'Close' },
            {
              text: 'Open My QR',
              onPress: () => navigation.navigate('MyQrCodeScreen'),
            },
          ],
        );

        return;
      }

      const summary = hasAmount
        ? `${name} - ${formatCurrencyAmount(amountValue, activeCurrency)}`
        : `${name} - ${identifier || 'Wallet transfer'}`;

      Alert.alert('QR Scanned', summary, [
        { text: 'Cancel' },
        {
          text: 'Continue',
          onPress: () =>
            navigation.navigate('SendMoneyAmountScreen', {
              recipient: {
                name,
                phone: identifier || mobile || walletId || name,
                identifier: identifier || mobile || walletId || name,
              },
              initialAmount: hasAmount ? String(amountValue) : '',
              initialNote: note,
              qrSource: true,
            }),
        },
      ]);
    } catch (error: any) {
      const message = extractApiErrorMessage(error, 'Invalid or unsupported QR code.');
      Alert.alert('Scan failed', message);
    } finally {
      setIsProcessing(false);
      setHasScanned(false);
    }
  };

  const handleScan = ({ data }: { data: string }) => {
    if (hasScanned || isProcessing) return;
    setHasScanned(true);
    void resolveAndRoute(data);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Scan QR Code"
        subtitle="Pay or receive instantly"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.scanCard}>
          <View style={styles.scanBox}>
            {permission?.granted ? (
              <CameraView
                style={styles.camera}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={hasScanned || isProcessing ? undefined : handleScan}
              >
                <View style={styles.scanOverlay}>
                  <View style={styles.scanFrame} />
                  <Text style={styles.scanTitle}>Align QR within the frame</Text>
                  <Text style={styles.scanSubtitle}>Make sure the code is well lit.</Text>
                  {isProcessing ? <Text style={styles.processingText}>Validating scan...</Text> : null}
                </View>
              </CameraView>
            ) : (
              <View style={styles.permissionBox}>
                <AppIcon ionicon="camera-outline" size={40} color={colors.primary} />
                <Text style={styles.scanTitle}>Camera access required</Text>
                <Text style={styles.scanSubtitle}>Enable camera to scan QR codes.</Text>
                <Button label="Allow Camera" onPress={requestPermission} />
              </View>
            )}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Enter code manually</Text>
          <Input
            label="QR Code"
            placeholder="Paste QR code or payment ID"
            value={manualCode}
            onChangeText={setManualCode}
          />
          <Button
            label={isProcessing ? 'Checking...' : 'Continue'}
            disabled={isProcessing}
            onPress={() => void resolveAndRoute(manualCode)}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Recent Scans</Text>
          {scanHistory.length === 0 ? (
            <Text style={styles.emptyText}>No scans yet in this session.</Text>
          ) : (
            scanHistory.map((item) => (
              <ListItem
                key={item.id}
                title={item.title}
                subtitle={
                  item.amount && item.amount > 0
                    ? `${item.type} - ${formatCurrencyAmount(item.amount, activeCurrency)}`
                    : item.type
                }
              />
            ))
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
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
    scanCard: {
      marginBottom: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.card,
      ...shadows.soft,
    },
    scanBox: {
      height: 320,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      overflow: 'hidden',
    },
    camera: {
      flex: 1,
    },
    scanOverlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.25)',
    },
    scanFrame: {
      width: 210,
      height: 210,
      borderRadius: 18,
      borderWidth: 2,
      borderColor: colors.white,
      marginBottom: spacing.m,
    },
    processingText: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
      textAlign: 'center',
    },
    permissionBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      padding: spacing.m,
    },
    scanTitle: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
      textAlign: 'center',
    },
    scanSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
  });
