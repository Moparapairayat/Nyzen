import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { useNavigation, useRoute } from '@react-navigation/native';
import QRCode from 'react-native-qrcode-svg';
import { useAuth } from '../../../auth/AuthProvider';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { BrandWordmark } from '../../../components/ui/BrandWordmark';
import { UserAvatar } from '../../../components/ui/UserAvatar';
import {
  HeaderIconButton,
  PageHeader,
  SettingsGroup,
  SettingsRow,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { userImages } from '../../../media/userImages';
import { haptics } from '../../../services/haptics';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';

/**
 * The colours a QR card can wear. The code itself always stays dark on white so any
 * camera can read it; the colour lives in the card and the frame around it.
 */
const QR_THEMES = [
  {
    key: 'jade',
    label: 'Jade',
    card: ['#16B89C', '#007A6C', '#01443D'],
    ring: ['#B9FBEA', '#FFFFFF', '#6FE3CB'],
    code: ['#01443D', '#007A6C'],
  },
  {
    key: 'lavender',
    label: 'Lavender',
    card: ['#A99BFF', '#6B4FE0', '#35258A'],
    ring: ['#DDD6FF', '#FFFFFF', '#A99BFF'],
    code: ['#2E1F7A', '#5B3FD0'],
  },
  {
    key: 'sunset',
    label: 'Sunset',
    card: ['#FFA26E', '#F0545E', '#9C2356'],
    ring: ['#FFD6BF', '#FFFFFF', '#FF9DA3'],
    code: ['#8A1C45', '#D9434F'],
  },
  {
    key: 'ocean',
    label: 'Ocean',
    card: ['#56C8F5', '#1E7FD9', '#12408F'],
    ring: ['#C2EAFF', '#FFFFFF', '#8CC8FF'],
    code: ['#0F3A80', '#1B6FC4'],
  },
  {
    key: 'rose',
    label: 'Rose',
    card: ['#FF94BC', '#E0457E', '#8F1F4E'],
    ring: ['#FFD4E5', '#FFFFFF', '#FF9CC3'],
    code: ['#7A1A43', '#C73A6E'],
  },
  {
    key: 'midnight',
    label: 'Midnight',
    card: ['#46536F', '#1B2233', '#0B0F1A'],
    ring: ['#CDD5E4', '#FFFFFF', '#8E9AB5'],
    code: ['#0B0F1A', '#2A3550'],
  },
] as const;

type QrThemeKey = (typeof QR_THEMES)[number]['key'];

const QR_THEME_KEY = 'qr_card_theme';

// The balances money can land in.
const RECEIVE_CURRENCIES = [
  { code: 'USD', name: 'US Dollar', flag: '🇺🇸' },
  { code: 'EUR', name: 'Euro', flag: '🇪🇺' },
  { code: 'GBP', name: 'British Pound', flag: '🇬🇧' },
  { code: 'BDT', name: 'Bangladeshi Taka', flag: '🇧🇩' },
];

type Requested = { amount?: number; note?: string };

export function MyQrCodeScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [isLoadingQr, setIsLoadingQr] = useState(true);
  const [isResetting, setIsResetting] = useState(false);
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);
  const [copied, setCopied] = useState<'tag' | 'link' | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<Record<string, any> | null>(null);
  const [themeKey, setThemeKey] = useState<QrThemeKey>('jade');
  const qrRef = useRef<any>(null);
  const cardRef = useRef<View>(null);
  const activeCurrency = getActiveCurrency();
  const [receiveCurrency, setReceiveCurrency] = useState<string>(
    RECEIVE_CURRENCIES.some((item) => item.code === activeCurrency) ? String(activeCurrency) : 'USD',
  );
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const receive = RECEIVE_CURRENCIES.find((item) => item.code === receiveCurrency) ?? RECEIVE_CURRENCIES[0];

  const flow = String(route.params?.flow ?? '')
    .trim()
    .toLowerCase();
  const isRequestFlow = flow === 'request_money';
  const requestAmount = Number(route.params?.amount ?? 0);
  const hasRequestAmount = isRequestFlow && Number.isFinite(requestAmount) && requestAmount > 0;
  const requestNote = isRequestFlow ? String(route.params?.note ?? '').trim() : '';
  const requestTargetName = String(route.params?.contactName ?? '').trim();

  // What the QR currently asks for, and what is being typed for the next one.
  const [requested, setRequested] = useState<Requested>({
    amount: hasRequestAmount ? requestAmount : undefined,
    note: requestNote || undefined,
  });
  const [amountOn, setAmountOn] = useState(hasRequestAmount);
  const [amountText, setAmountText] = useState(hasRequestAmount ? String(requestAmount) : '');
  const [noteText, setNoteText] = useState(requestNote);

  const theme = QR_THEMES.find((item) => item.key === themeKey) ?? QR_THEMES[0];
  const qrValue = String(qrPayload?.qr?.value ?? '').trim();
  const walletId = String(qrPayload?.wallet?.id ?? '').trim();
  const user = session?.user as any;
  const displayName =
    String(qrPayload?.wallet?.display_name ?? '').trim() || String(user?.name ?? '').trim() || 'NyZen User';
  const firstName = displayName.split(/\s+/)[0] || displayName;
  const username = String(qrPayload?.wallet?.username ?? user?.username ?? '')
    .trim()
    .replace(/^@+/, '');
  const zenTag = username ? `@${username}` : '';
  const displayPhone =
    String(qrPayload?.wallet?.phone ?? '').trim() || String(user?.mobile ?? user?.phone ?? '').trim();
  const requestedAmount = requested.amount ? formatCurrencyAmount(requested.amount, receiveCurrency as any) : '';
  const shareMessage = requestedAmount
    ? `Pay ${requestedAmount} to ${displayName} on NyZen: ${qrValue}`
    : `Pay ${displayName}${zenTag ? ` (${zenTag})` : ''} on NyZen: ${qrValue}`;

  const qrSize = Math.max(160, Math.min(220, width - 170));

  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(QR_THEME_KEY)
      .then((saved) => {
        if (alive && QR_THEMES.some((item) => item.key === saved)) setThemeKey(saved as QrThemeKey);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const loadQr = async (ask: Requested = requested, currency: string = receiveCurrency) => {
    try {
      setIsLoadingQr(true);
      setQrError(null);
      const response = await userService.getMyQrCode({ amount: ask.amount, note: ask.note, currency });
      setQrPayload(response ?? null);
    } catch (error: any) {
      const message = String(error?.response?.data?.message ?? '').trim() || 'Unable to load QR code right now.';
      setQrError(message);
    } finally {
      setIsLoadingQr(false);
    }
  };

  useEffect(() => {
    void loadQr();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickTheme = (key: QrThemeKey) => {
    if (key === themeKey) return;
    haptics.select();
    setThemeKey(key);
    SecureStore.setItemAsync(QR_THEME_KEY, key).catch(() => undefined);
  };

  const flashCopied = (what: 'tag' | 'link') => {
    haptics.success();
    setCopied(what);
    setTimeout(() => setCopied((current) => (current === what ? null : current)), 1600);
  };

  const toggleAmount = (next: boolean) => {
    setAmountOn(next);
    if (!next && (requested.amount || requested.note)) {
      // Back to a plain QR: anyone scanning chooses the amount.
      const plain: Requested = {};
      setRequested(plain);
      void loadQr(plain);
    }
  };

  const typedAmount = Number(amountText.replace(/,/g, ''));
  const amountValid = Number.isFinite(typedAmount) && typedAmount > 0;
  const amountChanged = amountValid && (typedAmount !== requested.amount || noteText.trim() !== (requested.note ?? ''));

  const applyAmount = () => {
    if (!amountValid) return;
    Keyboard.dismiss();
    const ask: Requested = { amount: typedAmount, note: noteText.trim() || undefined };
    setRequested(ask);
    void loadQr(ask);
  };

  const getQrBase64 = () =>
    new Promise<string>((resolve, reject) => {
      if (!qrRef.current) {
        reject(new Error('QR not ready'));
        return;
      }
      qrRef.current.toDataURL((data: string) => resolve(data));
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

  // The whole card makes the better picture; the bare code is the fallback.
  const ensureCardImage = async () => {
    try {
      return await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
    } catch {
      return ensureQrFile();
    }
  };

  const handleShare = async () => {
    if (!qrValue) {
      Alert.alert('QR unavailable', 'Generate your QR first.');
      return;
    }

    try {
      setBusy('share');
      const sharingAvailable = await Sharing.isAvailableAsync();
      if (sharingAvailable) {
        const fileUri = await ensureCardImage();
        await Sharing.shareAsync(fileUri, { mimeType: 'image/png', dialogTitle: 'Share your QR' });
        return;
      }
      await Share.share({ message: shareMessage });
    } catch {
      Alert.alert('Share failed', 'Unable to share QR code right now.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    if (!qrValue) {
      Alert.alert('QR unavailable', 'Generate your QR first.');
      return;
    }

    await Clipboard.setStringAsync(qrValue);
    flashCopied('link');
  };

  const handleCopyTag = async () => {
    if (!zenTag) return;
    await Clipboard.setStringAsync(zenTag);
    flashCopied('tag');
  };

  const handleSave = async () => {
    if (!qrValue) {
      Alert.alert('QR unavailable', 'Generate your QR first.');
      return;
    }

    try {
      setBusy('save');
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Allow photo access to save QR code.');
        return;
      }
      const fileUri = await ensureCardImage();
      const asset = await MediaLibrary.createAssetAsync(fileUri);
      await MediaLibrary.createAlbumAsync('NyZen', asset, false);
      haptics.success();
      Alert.alert('Saved', 'Your QR is in your gallery.');
    } catch {
      Alert.alert('Save failed', 'Unable to save QR code right now.');
    } finally {
      setBusy(null);
    }
  };

  const handleResetQr = async () => {
    try {
      setIsResetting(true);
      setQrError(null);
      await userService.removeMyQrCode();
      await loadQr();
      Alert.alert('QR reset', 'Your old QR has been revoked and a new one is ready.');
    } catch (error: any) {
      const message = String(error?.response?.data?.message ?? '').trim() || 'Unable to reset QR right now.';
      Alert.alert('Reset failed', message);
    } finally {
      setIsResetting(false);
    }
  };

  const confirmReset = () =>
    Alert.alert('Reset your QR?', 'Your current QR stops working and a new one is made in its place.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => void handleResetQr() },
    ]);

  const hint = requestedAmount
    ? `Scan with NyZen to pay ${requestedAmount}`
    : `Scan with NyZen to pay ${firstName} in ${receiveCurrency}`;

  const pickCurrency = (code: string) => {
    haptics.select();
    setCurrencyOpen(false);
    if (code === receiveCurrency) return;
    setReceiveCurrency(code);
    void loadQr(requested, code);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title={isRequestFlow ? 'Request with QR' : 'Receive payment'}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={<HeaderIconButton icon="refresh" label="Reset QR" busy={isResetting} onPress={confirmReset} />}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {isRequestFlow && requestTargetName ? (
          <Text style={styles.lead}>Show this to {requestTargetName}, or share it with them.</Text>
        ) : null}

        <View ref={cardRef} collapsable={false} style={[styles.cardShadow, { shadowColor: theme.card[1] }]}>
          <LinearGradient
            colors={theme.card as unknown as [string, string, ...string[]]}
            locations={[0, 0.55, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.card}
          >
            <View pointerEvents="none" style={[styles.orb, styles.orbTop]} />
            <View pointerEvents="none" style={[styles.orb, styles.orbBottom]} />

            <View style={styles.identity}>
              <View style={styles.avatarRing}>
                <UserAvatar user={user} name={displayName} size={50} preferInitials />
              </View>
              <View style={styles.identityText}>
                <Text style={styles.name} numberOfLines={1}>
                  {displayName}
                </Text>
                {zenTag ? (
                  <Pressable
                    style={({ pressed }) => [styles.tag, pressed && styles.pressed]}
                    onPress={() => void handleCopyTag()}
                    accessibilityRole="button"
                    accessibilityLabel={`Copy ${zenTag}`}
                    hitSlop={6}
                  >
                    <Text style={styles.tagText} numberOfLines={1}>
                      {zenTag}
                    </Text>
                    <AppIcon name={copied === 'tag' ? 'check' : 'copy'} size={13} color="#FFFFFF" weight="bold" />
                  </Pressable>
                ) : displayPhone ? (
                  <Text style={styles.phone}>{displayPhone}</Text>
                ) : null}
              </View>
            </View>

            <LinearGradient
              colors={theme.ring as unknown as [string, string, ...string[]]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.frame}
            >
              <View style={styles.paper}>
                {qrValue ? (
                  <QRCode
                    key={`${qrValue}-${theme.key}`}
                    value={qrValue}
                    size={qrSize}
                    color={theme.code[0]}
                    backgroundColor="#FFFFFF"
                    enableLinearGradient
                    linearGradient={[theme.code[0], theme.code[1]]}
                    ecl="H"
                    logo={userImages.logo}
                    logoSize={Math.round(qrSize * 0.2)}
                    logoBackgroundColor="#FFFFFF"
                    logoMargin={4}
                    logoBorderRadius={12}
                    quietZone={2}
                    getRef={(ref) => (qrRef.current = ref)}
                  />
                ) : (
                  <View style={[styles.qrEmpty, { width: qrSize, height: qrSize }]}>
                    {isLoadingQr ? (
                      <ActivityIndicator color={theme.code[1]} />
                    ) : (
                      <>
                        <AppIcon name="qr" size={30} color="#9AA6A3" />
                        <Text style={styles.qrEmptyText}>QR isn't available right now.</Text>
                      </>
                    )}
                  </View>
                )}
              </View>
            </LinearGradient>

            {requestedAmount ? (
              <View style={styles.asking}>
                <Text style={styles.askingLabel}>Requesting</Text>
                <Text style={styles.askingAmount} numberOfLines={1} adjustsFontSizeToFit>
                  {requestedAmount}
                </Text>
                {requested.note ? (
                  <Text style={styles.askingNote} numberOfLines={2}>
                    “{requested.note}”
                  </Text>
                ) : null}
              </View>
            ) : null}

            <Text style={styles.hint}>{hint}</Text>

            <View style={styles.cardFoot}>
              <BrandWordmark size={10} />
              {walletId ? <Text style={styles.walletId}>ID · {walletId}</Text> : null}
            </View>
          </LinearGradient>
        </View>

        <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="QR card colour">
          {QR_THEMES.map((item) => {
            const on = item.key === themeKey;
            return (
              <Pressable
                key={item.key}
                onPress={() => pickTheme(item.key)}
                style={[styles.swatch, on && { borderColor: item.card[1] }]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={item.label}
                hitSlop={4}
              >
                <LinearGradient
                  colors={[item.card[0], item.card[2]]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.swatchFill}
                >
                  {on ? <AppIcon name="check" size={14} color="#FFFFFF" weight="bold" /> : null}
                </LinearGradient>
              </Pressable>
            );
          })}
        </View>

        <SettingsGroup style={styles.group}>
          <SettingsRow
            icon="wallet"
            title="Receive money in"
            subtitle="Payments land in this balance"
            value={`${receive.flag} ${receive.code}`}
            onPress={() => setCurrencyOpen(true)}
          />
          <SettingsRow
            icon="addMoney"
            title="Set amount"
            subtitle={amountOn ? 'The payer sees this amount ready to pay' : 'Ask for an exact amount'}
            toggle={{ value: amountOn, onChange: toggleAmount, disabled: isLoadingQr && !qrPayload }}
          />
        </SettingsGroup>

        {amountOn ? (
          <View style={styles.amountPanel}>
            <View style={styles.amountField}>
              <Text style={styles.amountCurrency}>{receiveCurrency}</Text>
              <TextInput
                value={amountText}
                onChangeText={(text) => setAmountText(text.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))}
                placeholder="0.00"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                style={styles.amountInput}
                returnKeyType="done"
                onSubmitEditing={applyAmount}
                accessibilityLabel="Amount to request"
              />
            </View>
            <TextInput
              value={noteText}
              onChangeText={setNoteText}
              placeholder="What's it for? (optional)"
              placeholderTextColor={colors.muted}
              maxLength={80}
              style={styles.noteInput}
              returnKeyType="done"
              onSubmitEditing={applyAmount}
              accessibilityLabel="Note"
            />
            <Pressable
              style={({ pressed }) => [
                styles.applyButton,
                { backgroundColor: theme.card[1] },
                (!amountChanged || isLoadingQr) && styles.applyOff,
                pressed && styles.pressed,
              ]}
              onPress={applyAmount}
              disabled={!amountChanged || isLoadingQr}
              accessibilityRole="button"
            >
              {isLoadingQr && amountValid ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.applyText}>
                  {requested.amount && !amountChanged ? 'QR updated' : 'Put this amount on the QR'}
                </Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {qrError ? <Text style={styles.errorText}>{qrError}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <RoundAction
          icon={busy === 'save' ? undefined : 'download'}
          label="Save to gallery"
          onPress={() => void handleSave()}
          disabled={!qrValue || busy !== null}
          styles={styles}
          color={colors.text}
        />
        <RoundAction
          icon={copied === 'link' ? 'check' : 'copy'}
          label="Copy QR link"
          onPress={() => void handleCopy()}
          disabled={!qrValue}
          styles={styles}
          color={copied === 'link' ? colors.success : colors.text}
        />
        <Pressable
          style={({ pressed }) => [
            styles.shareButton,
            { backgroundColor: theme.card[1] },
            (!qrValue || busy !== null) && styles.applyOff,
            pressed && styles.pressed,
          ]}
          onPress={() => {
            haptics.tap();
            void handleShare();
          }}
          disabled={!qrValue || busy !== null}
          accessibilityRole="button"
        >
          {busy === 'share' ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <AppIcon name="share" size={18} color="#FFFFFF" weight="bold" />
              <Text style={styles.shareText}>Share QR</Text>
            </>
          )}
        </Pressable>
      </View>
      <Modal
        visible={currencyOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setCurrencyOpen(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setCurrencyOpen(false)} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Receive money in</Text>
            <Text style={styles.sheetBody}>People who scan pay into your {receive.name} balance.</Text>
            {RECEIVE_CURRENCIES.map((item) => {
              const selected = item.code === receiveCurrency;
              return (
                <Pressable
                  key={item.code}
                  style={[styles.sheetRow, selected && styles.sheetRowOn]}
                  onPress={() => pickCurrency(item.code)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text style={styles.sheetFlag}>{item.flag}</Text>
                  <View style={styles.sheetText}>
                    <Text style={styles.sheetName}>{item.name}</Text>
                    <Text style={styles.sheetCode}>{item.code}</Text>
                  </View>
                  {selected ? <AppIcon name="checkCircle" size={22} color={colors.primary} weight="fill" /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function RoundAction({
  icon,
  label,
  onPress,
  disabled,
  styles,
  color,
}: {
  icon?: AppIconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  styles: ReturnType<typeof createStyles>;
  color: string;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.round, disabled && styles.applyOff, pressed && styles.pressed]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon ? <AppIcon name={icon} size={20} color={color} /> : <ActivityIndicator color={color} />}
    </Pressable>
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
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.l,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    lead: {
      marginBottom: spacing.m,
      textAlign: 'center',
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    cardShadow: {
      borderRadius: 28,
      shadowOffset: { width: 0, height: 14 },
      shadowOpacity: isDark ? 0.5 : 0.32,
      shadowRadius: 24,
      elevation: 10,
      backgroundColor: 'transparent',
    },
    card: {
      borderRadius: 28,
      overflow: 'hidden',
      paddingHorizontal: spacing.l - 4,
      paddingTop: spacing.l - 4,
      paddingBottom: spacing.m,
      alignItems: 'center',
    },
    orb: {
      position: 'absolute',
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.09)',
    },
    orbTop: {
      width: 240,
      height: 240,
      top: -120,
      right: -80,
    },
    orbBottom: {
      width: 200,
      height: 200,
      bottom: -110,
      left: -70,
      backgroundColor: 'rgba(0,0,0,0.08)',
    },
    identity: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      marginBottom: spacing.m + 4,
    },
    avatarRing: {
      padding: 2,
      borderRadius: 30,
      backgroundColor: 'rgba(255,255,255,0.35)',
    },
    identityText: {
      flex: 1,
      alignItems: 'flex-start',
    },
    name: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    tag: {
      marginTop: 5,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      maxWidth: '100%',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.18)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.35)',
    },
    tagText: {
      flexShrink: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    phone: {
      marginTop: 3,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.82)',
    },
    frame: {
      padding: 5,
      borderRadius: 30,
    },
    paper: {
      padding: 14,
      borderRadius: 25,
      backgroundColor: '#FFFFFF',
    },
    qrEmpty: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
    },
    qrEmptyText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: '#5B6865',
      textAlign: 'center',
    },
    asking: {
      marginTop: spacing.m,
      alignItems: 'center',
      maxWidth: '100%',
    },
    askingLabel: {
      fontSize: 12,
      letterSpacing: 0.4,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.75)',
      textTransform: 'uppercase',
    },
    askingAmount: {
      marginTop: 2,
      fontSize: 30,
      lineHeight: 36,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    askingNote: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.italic,
      color: 'rgba(255,255,255,0.85)',
      textAlign: 'center',
    },
    hint: {
      marginTop: spacing.m,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.88)',
      textAlign: 'center',
    },
    cardFoot: {
      alignSelf: 'stretch',
      marginTop: spacing.m,
      paddingTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: 'rgba(255,255,255,0.28)',
    },
    walletId: {
      fontSize: 11,
      letterSpacing: 0.3,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.72)',
    },
    swatches: {
      marginTop: spacing.l,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.s + 4,
    },
    swatch: {
      width: 38,
      height: 38,
      padding: 3,
      borderRadius: 19,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    swatchFill: {
      flex: 1,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    group: {
      marginTop: spacing.l,
    },
    amountPanel: {
      marginTop: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      gap: spacing.s + 4,
    },
    amountField: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      height: 60,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    modalRoot: {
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
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    sheetTitle: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBody: {
      marginTop: 4,
      marginBottom: spacing.s + 4,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m - 4,
      borderRadius: radius.l,
      marginBottom: spacing.xs,
    },
    sheetRowOn: {
      backgroundColor: colors.primarySoft,
    },
    sheetFlag: {
      fontSize: 26,
    },
    sheetText: {
      flex: 1,
    },
    sheetName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetCode: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    amountCurrency: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    amountInput: {
      flex: 1,
      fontSize: 26,
      fontFamily: fonts.bold,
      color: colors.text,
      paddingVertical: 0,
    },
    noteInput: {
      height: 48,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    applyButton: {
      height: 48,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
    },
    applyOff: {
      opacity: 0.45,
    },
    applyText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    errorText: {
      marginTop: spacing.m,
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.danger,
      textAlign: 'center',
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
    round: {
      width: 54,
      height: 54,
      borderRadius: 27,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    shareButton: {
      flex: 1,
      height: 54,
      borderRadius: 27,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
    },
    shareText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
  });
