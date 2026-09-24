import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { ActionButton, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { haptics } from '../../../services/haptics';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { payLinkSlug } from '../payment-links/linkKit';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

const JADE = '#5EDCC4';
const DIM = 'rgba(1,12,11,0.62)';

type Found = {
  self: boolean;
  name: string;
  username: string;
  mobile: string;
  walletId: string;
  amount?: number;
  note: string;
};

type Sheet = { kind: 'code' } | { kind: 'found'; found: Found } | null;

/** Point the camera at a NyZen QR: who it belongs to comes up, and one tap starts the payment. */
export function ScanQrCodeScreen() {
  const navigation = useNavigation<any>();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [checking, setChecking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const locked = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeCurrency = getActiveCurrency();

  const frame = Math.round(Math.min(width * 0.7, 280, height * 0.42));
  const sweep = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  // The light keeps sweeping the frame while the camera is looking.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sweep, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [sweep]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const showToast = (message: string) => {
    haptics.error();
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  };

  const release = (after = 1200) => {
    setTimeout(() => {
      locked.current = false;
    }, after);
  };

  /** Asks the server whose QR this is. Returns an error message instead of throwing. */
  const resolve = async (rawCode: string): Promise<string | null> => {
    const value = rawCode.trim();
    if (!value) return 'Scan or enter a QR code first.';

    // A NyZen payment link opens its pay screen here instead of the browser.
    const slug = payLinkSlug(value);
    if (slug) {
      haptics.success();
      setSheet(null);
      navigation.navigate('PayLinkScreen', { slug });
      release(1500);
      return null;
    }

    try {
      setChecking(true);
      const response = await userService.scanQrCode({ code: value });
      const scan = response?.scan ?? response ?? {};
      const recipient = scan?.recipient && typeof scan.recipient === 'object' ? scan.recipient : {};
      const amount = Number(scan?.amount ?? 0);
      const found: Found = {
        self: String(scan?.action ?? '').toLowerCase() === 'self',
        name: String(recipient?.name ?? recipient?.display_name ?? '').trim() || 'NyZen user',
        username: String(recipient?.username ?? '')
          .trim()
          .replace(/^@+/, ''),
        mobile: String(recipient?.mobile ?? recipient?.phone ?? '').trim(),
        walletId: String(recipient?.wallet_id ?? '').trim(),
        amount: Number.isFinite(amount) && amount > 0 ? amount : undefined,
        note: String(scan?.note ?? '').trim(),
      };
      haptics.success();
      setSheet({ kind: 'found', found });
      return null;
    } catch (error: any) {
      return extractApiErrorMessage(error, "That isn't a NyZen QR code.");
    } finally {
      setChecking(false);
    }
  };

  const handleScan = ({ data }: { data: string }) => {
    if (locked.current || sheet) return;
    locked.current = true;
    haptics.tap();
    Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 140, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 260, useNativeDriver: true }),
    ]).start();
    void resolve(data).then((error) => {
      if (error) {
        showToast(error);
        release(2000);
      }
    });
  };

  const submitCode = async () => {
    setCodeError(null);
    const error = await resolve(code);
    if (error) {
      haptics.error();
      setCodeError(error);
    }
  };

  const closeSheet = () => {
    setSheet(null);
    setCodeError(null);
    release();
  };

  const openCode = () => {
    locked.current = true;
    setCode('');
    setCodeError(null);
    setSheet({ kind: 'code' });
  };

  // A QR someone sent as a picture: read it straight from the photo.
  const scanFromGallery = async () => {
    if (locked.current || checking) return;
    locked.current = true;
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      const uri = picked.canceled ? '' : String(picked.assets?.[0]?.uri ?? '');
      if (!uri) {
        release(300);
        return;
      }
      const results = await scanFromURLAsync(uri, ['qr']);
      const data = String(results?.[0]?.data ?? '');
      if (!data) {
        showToast("Couldn't find a QR code in that photo.");
        release(600);
        return;
      }
      const error = await resolve(data);
      if (error) {
        showToast(error);
        release(1500);
      }
    } catch {
      showToast("Couldn't read that photo.");
      release(600);
    }
  };

  const pasteCode = async () => {
    const text = (await Clipboard.getStringAsync().catch(() => '')) || '';
    if (text.trim()) setCode(text.trim());
  };

  const pay = (found: Found) => {
    const identifier = found.username ? `@${found.username}` : found.mobile || found.walletId;
    setSheet(null);
    setTorch(false);
    release(800);
    navigation.navigate('SendMoneyAmountScreen', {
      recipient: {
        name: found.name,
        phone: identifier || found.name,
        identifier: identifier || found.name,
      },
      initialAmount: found.amount ? String(found.amount) : '',
      initialNote: found.note,
      qrSource: true,
    });
  };

  const openMyQr = () => {
    setSheet(null);
    setTorch(false);
    release(800);
    navigation.navigate('MyQrCodeScreen');
  };

  const goBack = () => (navigation.canGoBack() ? navigation.goBack() : undefined);

  const granted = Boolean(permission?.granted);
  const cornerStyle = {
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }],
  };
  const sweepStyle = {
    transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [0, frame - 44] }) }],
  };
  const found = sheet?.kind === 'found' ? sheet.found : null;

  return (
    <View style={styles.root}>
      {/* Light icons over the camera, only while this screen is on top. */}
      {focused ? <StatusBar barStyle="light-content" /> : null}

      {granted ? (
        <>
          {focused ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={sheet || checking ? undefined : handleScan}
            />
          ) : null}

          {/* The room goes dark around the frame, so the eye lands on it. */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <View style={[styles.dim, { flex: 1 }]} />
            <View style={{ flexDirection: 'row', height: frame }}>
              <View style={[styles.dim, { flex: 1 }]} />
              <View style={{ width: frame, height: frame }}>
                {/* Dims the four corners too, so the window is as round as its marks. */}
                <Svg width={frame} height={frame} style={StyleSheet.absoluteFill}>
                  <Path d={roundWindow(frame, 24)} fill={DIM} fillRule="evenodd" />
                </Svg>
                <AnimatedView style={[StyleSheet.absoluteFill, cornerStyle]}>
                  <View style={[styles.corner, styles.cornerTL]} />
                  <View style={[styles.corner, styles.cornerTR]} />
                  <View style={[styles.corner, styles.cornerBL]} />
                  <View style={[styles.corner, styles.cornerBR]} />
                </AnimatedView>
                {checking ? (
                  <View style={styles.checkingFill} />
                ) : (
                  <View style={styles.sweepClip}>
                    <AnimatedView style={[styles.sweep, sweepStyle]}>
                      <LinearGradient
                        colors={['rgba(94,220,196,0)', 'rgba(94,220,196,0.22)']}
                        style={styles.sweepTrail}
                      />
                      <LinearGradient
                        colors={['rgba(94,220,196,0)', JADE, 'rgba(94,220,196,0)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.sweepLine}
                      />
                    </AnimatedView>
                  </View>
                )}
              </View>
              <View style={[styles.dim, { flex: 1 }]} />
            </View>
            <View style={[styles.dim, styles.below]}>
              {checking ? (
                <View style={styles.pill}>
                  <ActivityIndicator size="small" color={JADE} />
                  <Text style={styles.pillText}>Checking…</Text>
                </View>
              ) : toast ? (
                <View style={[styles.pill, styles.pillError]}>
                  <AppIcon name="alertCircle" size={16} color="#FFB4B4" />
                  <Text style={styles.pillText} numberOfLines={2}>
                    {toast}
                  </Text>
                </View>
              ) : (
                <Text style={styles.hint}>Point your camera at a NyZen QR code</Text>
              )}
            </View>
          </View>
        </>
      ) : (
        <LinearGradient colors={['#01443D', '#021A17', '#010B0A']} style={StyleSheet.absoluteFill}>
          <View style={styles.askWrap}>
            {permission ? (
              <>
                <View style={styles.askIcon}>
                  <AppIcon name="camera" size={34} color={JADE} />
                </View>
                <Text style={styles.askTitle}>Allow camera to scan</Text>
                <Text style={styles.askBody}>
                  NyZen uses the camera only to read QR codes. Nothing is recorded or saved.
                </Text>
                <Pressable
                  style={({ pressed }) => [styles.askButton, pressed && styles.pressed]}
                  onPress={() => (permission.canAskAgain ? void requestPermission() : void Linking.openSettings())}
                  accessibilityRole="button"
                >
                  <Text style={styles.askButtonText}>{permission.canAskAgain ? 'Allow camera' : 'Open settings'}</Text>
                </Pressable>
                {!permission.canAskAgain ? (
                  <Text style={styles.askNote}>Turn on Camera for NyZen in Settings, then come back.</Text>
                ) : null}
                {toast ? (
                  <View style={[styles.pill, styles.pillError, styles.askToast]}>
                    <AppIcon name="alertCircle" size={16} color="#FFB4B4" />
                    <Text style={styles.pillText} numberOfLines={2}>
                      {toast}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : (
              <ActivityIndicator color={JADE} />
            )}
          </View>
        </LinearGradient>
      )}

      <View style={[styles.header, { paddingTop: insets.top + spacing.s }]}>
        <GlassButton icon="arrowLeft" label="Back" onPress={goBack} styles={styles} />
        <Text style={styles.headerTitle}>Scan to pay</Text>
        {granted ? (
          <GlassButton
            icon="lightning"
            label={torch ? 'Turn torch off' : 'Turn torch on'}
            onPress={() => {
              haptics.select();
              setTorch((on) => !on);
            }}
            active={torch}
            styles={styles}
          />
        ) : (
          <View style={styles.glass} />
        )}
      </View>

      <View style={[styles.dock, { paddingBottom: insets.bottom + spacing.l }]}>
        <DockButton icon="image" label="Gallery" onPress={() => void scanFromGallery()} styles={styles} />
        <DockButton icon="qr" label="My QR" onPress={openMyQr} styles={styles} />
        <DockButton icon="keypad" label="Enter code" onPress={openCode} styles={styles} />
      </View>

      <Modal
        visible={sheet !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={closeSheet}
      >
        <KeyboardAvoidingView style={styles.sheetRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={checking ? undefined : closeSheet} accessibilityLabel="Close" />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
            <View style={styles.handle} />

            {sheet?.kind === 'code' ? (
              <>
                <Text style={styles.sheetTitle}>Enter a code</Text>
                <Text style={styles.sheetBody}>Paste the QR link or code someone sent you.</Text>
                <View style={[styles.field, codeError && styles.fieldError]}>
                  <TextInput
                    value={code}
                    onChangeText={(text) => {
                      setCode(text);
                      if (codeError) setCodeError(null);
                    }}
                    placeholder="nyzen://pay?token=…"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoFocus
                    style={styles.fieldInput}
                    returnKeyType="go"
                    onSubmitEditing={() => void submitCode()}
                    accessibilityLabel="QR code"
                  />
                  <Pressable onPress={() => void pasteCode()} hitSlop={8} accessibilityRole="button">
                    <Text style={styles.paste}>Paste</Text>
                  </Pressable>
                </View>
                {codeError ? <Text style={styles.error}>{codeError}</Text> : null}
                <View style={styles.sheetAction}>
                  <ActionButton
                    label="Continue"
                    onPress={() => void submitCode()}
                    loading={checking}
                    disabled={!code.trim()}
                  />
                </View>
              </>
            ) : found?.self ? (
              <>
                <View style={styles.selfIcon}>
                  <AppIcon name="qr" size={28} color={colors.primary} />
                </View>
                <Text style={[styles.sheetTitle, styles.center]}>This is your QR</Text>
                <Text style={[styles.sheetBody, styles.center]}>
                  Share it with others so they can pay you. You can't pay yourself.
                </Text>
                <View style={styles.sheetAction}>
                  <ActionButton label="Open My QR" onPress={openMyQr} />
                </View>
                <Pressable style={styles.secondary} onPress={closeSheet} accessibilityRole="button">
                  <Text style={styles.secondaryText}>Scan again</Text>
                </Pressable>
              </>
            ) : found ? (
              <>
                <View style={styles.who}>
                  <UserAvatar name={found.name} size={64} preferInitials />
                  <Text style={styles.whoName} numberOfLines={1}>
                    {found.name}
                  </Text>
                  {found.username || found.mobile ? (
                    <View style={styles.whoTag}>
                      <AppIcon name="shieldCheck" size={13} color={colors.primary} weight="fill" />
                      <Text style={styles.whoTagText} numberOfLines={1}>
                        {found.username ? `@${found.username}` : found.mobile}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {found.amount ? (
                  <View style={styles.asks}>
                    <Text style={styles.asksLabel}>Asking for</Text>
                    <Text style={styles.asksAmount} numberOfLines={1} adjustsFontSizeToFit>
                      {formatCurrencyAmount(found.amount, activeCurrency as any)}
                    </Text>
                    {found.note ? (
                      <Text style={styles.asksNote} numberOfLines={2}>
                        “{found.note}”
                      </Text>
                    ) : null}
                  </View>
                ) : (
                  <Text style={[styles.sheetBody, styles.center]}>You'll choose the amount on the next step.</Text>
                )}

                <View style={styles.sheetAction}>
                  <ActionButton label={`Pay ${found.name.split(/\s+/)[0] || found.name}`} onPress={() => pay(found)} />
                </View>
                <Pressable style={styles.secondary} onPress={closeSheet} accessibilityRole="button">
                  <Text style={styles.secondaryText}>Cancel</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function GlassButton({
  icon,
  label,
  onPress,
  active,
  styles,
}: {
  icon: AppIconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.glass, active && styles.glassOn, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      <AppIcon name={icon} size={20} color={active ? '#01443D' : '#FFFFFF'} weight={active ? 'fill' : 'bold'} />
    </Pressable>
  );
}

function DockButton({
  icon,
  label,
  onPress,
  styles,
}: {
  icon: AppIconName;
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.dockItem, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.dockCircle}>
        <AppIcon name={icon} size={24} color="#FFFFFF" />
      </View>
      <Text style={styles.dockLabel}>{label}</Text>
    </Pressable>
  );
}

/** A square with a rounded window cut out of it. */
function roundWindow(size: number, r: number) {
  const e = size - r;
  return (
    `M0 0 H${size} V${size} H0 Z ` +
    `M${r} 0 H${e} A${r} ${r} 0 0 1 ${size} ${r} V${e} A${r} ${r} 0 0 1 ${e} ${size} ` +
    `H${r} A${r} ${r} 0 0 1 0 ${e} V${r} A${r} ${r} 0 0 1 ${r} 0 Z`
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const CORNER = 36;
const CORNER_WIDTH = 4;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: '#010B0A',
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.97 }],
    },
    dim: {
      backgroundColor: DIM,
    },
    below: {
      flex: 1.35,
      alignItems: 'center',
      paddingTop: spacing.l,
      paddingHorizontal: spacing.l,
    },
    corner: {
      position: 'absolute',
      width: CORNER,
      height: CORNER,
      borderColor: JADE,
    },
    cornerTL: {
      top: 0,
      left: 0,
      borderTopWidth: CORNER_WIDTH,
      borderLeftWidth: CORNER_WIDTH,
      borderTopLeftRadius: 24,
    },
    cornerTR: {
      top: 0,
      right: 0,
      borderTopWidth: CORNER_WIDTH,
      borderRightWidth: CORNER_WIDTH,
      borderTopRightRadius: 24,
    },
    cornerBL: {
      bottom: 0,
      left: 0,
      borderBottomWidth: CORNER_WIDTH,
      borderLeftWidth: CORNER_WIDTH,
      borderBottomLeftRadius: 24,
    },
    cornerBR: {
      bottom: 0,
      right: 0,
      borderBottomWidth: CORNER_WIDTH,
      borderRightWidth: CORNER_WIDTH,
      borderBottomRightRadius: 24,
    },
    checkingFill: {
      ...StyleSheet.absoluteFillObject,
      margin: CORNER_WIDTH + 2,
      borderRadius: 20,
      backgroundColor: 'rgba(94,220,196,0.16)',
    },
    sweepClip: {
      ...StyleSheet.absoluteFillObject,
      margin: CORNER_WIDTH + 6,
      overflow: 'hidden',
      borderRadius: 18,
    },
    sweep: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      height: 30,
    },
    sweepTrail: {
      flex: 1,
    },
    sweepLine: {
      height: 3,
      borderRadius: 2,
    },
    hint: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.78)',
      textAlign: 'center',
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      maxWidth: '100%',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.12)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.22)',
    },
    pillError: {
      backgroundColor: 'rgba(220,38,38,0.22)',
      borderColor: 'rgba(255,180,180,0.35)',
    },
    pillText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    header: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    glass: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.24)',
    },
    glassOn: {
      backgroundColor: JADE,
      borderColor: JADE,
    },
    dock: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.xl + spacing.s,
    },
    dockItem: {
      alignItems: 'center',
    },
    dockCircle: {
      width: 62,
      height: 62,
      borderRadius: 31,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.26)',
    },
    dockLabel: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    askWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xl,
      paddingBottom: 80,
    },
    askIcon: {
      width: 84,
      height: 84,
      borderRadius: 42,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(94,220,196,0.12)',
      borderWidth: 1,
      borderColor: 'rgba(94,220,196,0.3)',
    },
    askTitle: {
      marginTop: spacing.l,
      fontSize: 22,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
      textAlign: 'center',
    },
    askBody: {
      marginTop: spacing.s,
      fontSize: 14,
      lineHeight: 21,
      fontFamily: fonts.regular,
      color: 'rgba(214,240,232,0.75)',
      textAlign: 'center',
    },
    askButton: {
      marginTop: spacing.l,
      height: 52,
      paddingHorizontal: spacing.xl,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: JADE,
    },
    askButtonText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: '#01332D',
    },
    askToast: {
      marginTop: spacing.l,
    },
    askNote: {
      marginTop: spacing.m,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(214,240,232,0.6)',
      textAlign: 'center',
    },
    sheetRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      paddingHorizontal: spacing.l,
      paddingTop: spacing.s,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: isDark ? colors.surface : colors.background,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: 2,
      marginBottom: spacing.m,
      backgroundColor: colors.border,
    },
    center: {
      textAlign: 'center',
    },
    sheetTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBody: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    field: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      height: 54,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    fieldError: {
      borderColor: colors.danger,
    },
    fieldInput: {
      flex: 1,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
      paddingVertical: 0,
    },
    paste: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    error: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    sheetAction: {
      marginTop: spacing.l,
    },
    secondary: {
      alignSelf: 'center',
      paddingVertical: spacing.s + 4,
      paddingHorizontal: spacing.l,
    },
    secondaryText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    selfIcon: {
      alignSelf: 'center',
      width: 64,
      height: 64,
      borderRadius: 32,
      marginBottom: spacing.m,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    who: {
      alignItems: 'center',
    },
    whoName: {
      marginTop: spacing.s + 4,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    whoTag: {
      marginTop: spacing.xs + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    whoTagText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    asks: {
      marginTop: spacing.m,
      paddingVertical: spacing.m,
      paddingHorizontal: spacing.m,
      alignItems: 'center',
      borderRadius: radius.xl,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    asksLabel: {
      fontSize: 12,
      letterSpacing: 0.4,
      fontFamily: fonts.bold,
      color: colors.muted,
      textTransform: 'uppercase',
    },
    asksAmount: {
      marginTop: 2,
      fontSize: 32,
      lineHeight: 40,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    asksNote: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: fonts.italic,
      color: colors.body,
      textAlign: 'center',
    },
  });
