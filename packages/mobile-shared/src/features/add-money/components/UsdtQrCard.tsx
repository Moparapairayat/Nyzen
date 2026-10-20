import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import QRCode from 'react-native-qrcode-svg';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { haptics } from '../../../lib/device/haptics';
import { useTheme } from '../../../lib/hooks/useTheme';
import { userImages } from '../../../assets/userImages';
import type { StableCoin, UsdtNetwork } from '../api';
import { CoinMark, NetworkMark } from './usdtMarks';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

/** The address in groups of four, so it can be read out and checked against another screen. */
const grouped = (address: string) => address.match(/.{1,4}/g)?.join(' ') ?? address;

/**
 * The deposit address as a QR card: the coin and network on top, the code, the address in full,
 * and the one rule (only this coin, only on this network). The whole card is what gets saved or shared,
 * so whoever sends the money sees the network too, not just a bare code.
 */
export function UsdtQrCard({ network, address, coin = 'USDT' }: { network: UsdtNetwork; address: string; coin?: StableCoin }) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { width } = useWindowDimensions();
  const size = Math.min(232, Math.round(width - spacing.m * 2 - 96));
  const cardRef = useRef<View>(null);
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [copied, setCopied] = useState(false);

  const capture = () => captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
  const message = `My ${coin} address on ${network.label}:\n${address}\n\nSend only ${coin} on ${network.label}.`;

  const copy = async () => {
    await Clipboard.setStringAsync(address);
    haptics.success();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const save = async () => {
    try {
      setBusy('save');
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Allow photo access to save the QR code.');
        return;
      }
      const asset = await MediaLibrary.createAssetAsync(await capture());
      await MediaLibrary.createAlbumAsync('NyZen', asset, false).catch(() => undefined);
      haptics.success();
      Alert.alert('Saved', `Your ${coin} QR is in your gallery.`);
    } catch {
      Alert.alert('Couldn’t save', 'Try again, or share it instead.');
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    try {
      setBusy('share');
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(await capture(), { mimeType: 'image/png', dialogTitle: `Share your ${coin} address` });
        return;
      }
      await Share.share({ message });
    } catch {
      await Share.share({ message }).catch(() => undefined);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <View ref={cardRef} collapsable={false} style={styles.card}>
        <View style={styles.cardHead}>
          <CoinMark coin={coin} size={28} />
          <View style={styles.flex}>
            <Text style={styles.coin}>{coin}</Text>
            <Text style={styles.coinSub}>{coin === 'USDC' ? 'USD Coin' : 'Tether'}</Text>
          </View>
          <View style={styles.networkChip}>
            <NetworkMark code={network.code} size={16} />
            <Text style={styles.networkChipText}>{network.label}</Text>
          </View>
        </View>

        <View style={styles.qrFrame}>
          <QRCode
            value={address}
            size={size}
            color="#0B1F1A"
            backgroundColor="#FFFFFF"
            ecl="H"
            quietZone={6}
            logo={coin === 'USDT' ? userImages.tetherMark : undefined}
            logoSize={Math.round(size * 0.19)}
            logoBackgroundColor="#FFFFFF"
            logoMargin={3}
            logoBorderRadius={999}
          />
        </View>

        <Text style={styles.addressLabel}>YOUR {coin} ADDRESS ON {network.name.toUpperCase()}</Text>
        <Text style={styles.address} selectable>
          {grouped(address)}
        </Text>

        <View style={styles.rule}>
          <AppIcon name="warning" size={14} color="#B45309" weight="fill" />
          <Text style={styles.ruleText}>
            Send only <Text style={styles.bold}>{coin}</Text> on <Text style={styles.bold}>{network.label}</Text>
          </Text>
        </View>

        <Text style={styles.brand}>NyZen</Text>
      </View>

      <View style={styles.actions}>
        <Action
          icon={copied ? 'check' : 'copy'}
          label={copied ? 'Copied' : 'Copy'}
          onPress={() => void copy()}
          active={copied}
          styles={styles}
          colors={colors}
        />
        <Action
          icon="download"
          label="Save"
          busy={busy === 'save'}
          onPress={() => void save()}
          styles={styles}
          colors={colors}
        />
        <Action
          icon="share"
          label="Share"
          busy={busy === 'share'}
          onPress={() => void share()}
          styles={styles}
          colors={colors}
        />
      </View>
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
  busy,
  active,
  styles,
  colors,
}: {
  icon: AppIconName;
  label: string;
  onPress: () => void;
  busy?: boolean;
  active?: boolean;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [styles.action, active && styles.actionActive, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <AppIcon name={icon} size={18} color={active ? colors.white : colors.primary} weight="bold" />
      )}
      <Text style={[styles.actionText, active && styles.actionTextActive]}>{label}</Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    wrap: { paddingHorizontal: spacing.m, paddingBottom: spacing.s, gap: 14 },
    flex: { flex: 1 },
    bold: { fontFamily: fonts.bold },
    // The card is always light, like paper, so the QR scans and the saved image reads anywhere.
    card: {
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 12,
      borderRadius: 24,
      backgroundColor: '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: '#E3ECE9',
    },
    cardHead: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 10 },
    coin: { fontFamily: fonts.bold, fontSize: 15, color: '#0E1714' },
    coinSub: { fontFamily: fonts.regular, fontSize: 11.5, color: '#6B7A76' },
    networkChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingLeft: 4,
      paddingRight: 9,
      height: 26,
      borderRadius: radius.max,
      backgroundColor: '#F1F5F4',
    },
    networkChipText: { fontFamily: fonts.bold, fontSize: 11.5, color: '#0E1714' },
    qrFrame: {
      marginTop: 12,
      padding: 8,
      borderRadius: 20,
      borderWidth: 2,
      borderColor: 'rgba(38,161,123,0.35)',
    },
    addressLabel: { marginTop: 12, fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 0.8, color: '#6B7A76' },
    address: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 14,
      lineHeight: 20,
      letterSpacing: 0.4,
      color: '#0E1714',
      textAlign: 'center',
    },
    rule: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: '#FFF4E0',
    },
    ruleText: { fontFamily: fonts.regular, fontSize: 12, color: '#7A4A06' },
    brand: { marginTop: 10, fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1, color: '#9AA8A4' },
    actions: { flexDirection: 'row', gap: 10 },
    action: {
      flex: 1,
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    actionActive: { backgroundColor: colors.primary },
    actionText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.primary },
    actionTextActive: { color: colors.white },
    pressed: { opacity: 0.8 },
  });
