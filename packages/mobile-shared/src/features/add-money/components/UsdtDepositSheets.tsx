import React, { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import type { StableCoin, UsdtNetwork } from '../api';
import { CoinMark, NetworkMark } from './usdtMarks';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

/** "0x1a8d…35e0b": enough of an address to tell one from another in a list. */
export const shortAddress = (address: string) =>
  address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-5)}` : address;

/** The address in groups of four, so it can be read out and checked against another screen. */
export const groupedAddress = (address: string) => address.match(/.{1,4}/g)?.join(' ') ?? address;

const FAMILY_TITLES: Record<string, string> = {
  tron: 'TRON network',
  bsc: 'BSC-compatible networks',
  solana: 'SOL-compatible networks',
  evm: 'EVM-compatible networks',
};

/** A sheet rising from the bottom over a dimmed screen; tapping outside closes it. */
export function DepositSheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m, maxHeight: height * 0.86 }]}>
          <View style={styles.handle} />
          {children}
        </View>
      </View>
    </Modal>
  );
}

/** Step 1: the networks, grouped by the kind of address they share, each with its address if made. */
export function NetworkSheetContent({
  networks,
  addresses,
  selected,
  onPick,
}: {
  networks: UsdtNetwork[];
  addresses: Record<string, string>;
  selected: string;
  onPick: (code: string) => void;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const groups = useMemo(() => {
    const order: string[] = [];
    const byFamily = new Map<string, UsdtNetwork[]>();
    networks.forEach((network) => {
      const family = network.family ?? network.code.toLowerCase();
      if (!byFamily.has(family)) {
        byFamily.set(family, []);
        order.push(family);
      }
      byFamily.get(family)!.push(network);
    });
    return order.map((family) => ({ family, networks: byFamily.get(family)! }));
  }, [networks]);

  const separate = networks.filter((network) => network.family !== 'evm').map((network) => network.name);

  return (
    <ScrollView contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator={false}>
      <Text style={styles.step}>STEP 1</Text>
      <Text style={styles.sheetTitle}>Select network</Text>
      <View style={styles.notice}>
        <AppIcon name="info" size={17} color={colors.info} />
        <Text style={styles.noticeText}>
          {separate.length > 1 ? (
            <>
              <Text style={styles.bold}>{separate.join(', ')}</Text> each use a different address.{' '}
            </>
          ) : null}
          <Text style={styles.bold}>Sending on the wrong network loses the money for good.</Text>
        </Text>
      </View>

      {groups.map((group) => (
        <View key={group.family} style={styles.group}>
          <Text style={styles.groupTitle}>{FAMILY_TITLES[group.family] ?? `${group.networks[0].name} network`}</Text>
          {group.networks.map((network) => {
            const address = addresses[network.code];
            const active = network.code === selected;
            return (
              <Pressable
                key={network.code}
                onPress={() => onPick(network.code)}
                style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${network.label}${address ? `, address ${address}` : ''}`}
              >
                <NetworkMark code={network.code} size={32} />
                <View style={styles.optionText}>
                  <Text style={styles.optionHint}>{network.label}</Text>
                  <Text style={[styles.optionMain, !address && styles.optionMainMuted]} numberOfLines={1}>
                    {address ? shortAddress(address) : 'Tap to get your address'}
                  </Text>
                </View>
                {active ? (
                  <AppIcon name="checkCircle" size={19} color="#26A17B" weight="fill" />
                ) : (
                  <AppIcon name="chevronRight" size={17} color={colors.muted} />
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const COIN_NOTES: Record<StableCoin, string> = {
  USDT: 'Kept as USDT, or added to USD',
  USDC: 'Added to your USD balance, 1:1',
};

/** Step 2: the coin, each with where it goes and how many networks it runs on. */
export function CoinSheetContent({
  coins,
  selected,
  networkCounts,
  onPick,
}: {
  coins: Array<{ code: StableCoin; name: string }>;
  selected: StableCoin;
  /** How many of the offered networks take each coin. */
  networkCounts: Partial<Record<StableCoin, number>>;
  onPick: (coin: StableCoin) => void;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  return (
    <View style={styles.sheetBody}>
      <Text style={styles.step}>STEP 2</Text>
      <Text style={styles.sheetTitle}>Select coin</Text>

      {coins.map((coin) => {
        const active = coin.code === selected;
        const count = networkCounts[coin.code];
        return (
          <Pressable
            key={coin.code}
            onPress={() => onPick(coin.code)}
            style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${coin.name}, ${coin.code}`}
          >
            <CoinMark coin={coin.code} size={32} />
            <View style={styles.optionText}>
              <Text style={styles.optionMain}>
                {coin.name} <Text style={styles.optionCode}>{coin.code}</Text>
              </Text>
              <Text style={styles.optionHint}>
                {COIN_NOTES[coin.code]}
                {count ? ` · ${count} network${count === 1 ? '' : 's'}` : ''}
              </Text>
            </View>
            {active ? (
              <AppIcon name="checkCircle" size={19} color="#26A17B" weight="fill" />
            ) : (
              <AppIcon name="chevronRight" size={17} color={colors.muted} />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingTop: 10,
    },
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.border,
      marginBottom: spacing.s,
    },
    sheetBody: { paddingHorizontal: spacing.m, paddingBottom: spacing.s, gap: 10 },
    step: { marginTop: 2, fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 0.8, color: colors.muted },
    sheetTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.text },
    bold: { fontFamily: fonts.bold },
    notice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(96,165,250,0.10)' : '#EEF5FF',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(96,165,250,0.28)' : '#BFD8FB',
    },
    noticeText: { flex: 1, fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.text },
    group: { gap: 8, marginTop: 4 },
    groupTitle: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.muted },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    optionActive: {
      borderColor: '#26A17B',
      backgroundColor: isDark ? 'rgba(38,161,123,0.12)' : 'rgba(38,161,123,0.06)',
    },
    optionText: { flex: 1 },
    optionCode: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
    optionHint: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.muted },
    optionMain: { marginTop: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    optionMainMuted: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
    pressed: { opacity: 0.85 },
  });
