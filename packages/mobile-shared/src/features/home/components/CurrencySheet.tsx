import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { formatCurrencyAmount, type CurrencyCode } from '../../../lib/money/currencyStore';
import { CURRENCY_NAMES, flagForCurrency } from '../../accounts/accountKit';
import { hiddenBalance } from '../homeData';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

type CurrencySheetProps = {
  visible: boolean;
  onClose: () => void;
  currencies: CurrencyCode[];
  active: CurrencyCode;
  /** What each wallet holds, by currency code; a missing one reads as nothing yet. */
  balances: Record<string, number>;
  showBalance: boolean;
  onPick: (code: CurrencyCode) => void;
};

/** Every wallet with what it holds, so the one to show on Home is picked knowing what's in each. */
export function CurrencySheet({ visible, onClose, currencies, active, balances, showBalance, onPick }: CurrencySheetProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.l }]}>
          <View style={styles.handle} />
          <Text style={styles.title}>Your wallets</Text>
          <Text style={styles.subtitle}>Pick the one to show on Home.</Text>

          <View style={styles.list}>
            {currencies.map((code) => {
              const selected = code === active;
              const amount = formatCurrencyAmount(balances[code] ?? 0, code);
              return (
                <Pressable
                  key={code}
                  onPress={() => {
                    onClose();
                    if (!selected) onPick(code);
                  }}
                  style={({ pressed }) => [styles.row, selected && styles.rowActive, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${CURRENCY_NAMES[code] ?? code}, ${showBalance ? amount : 'balance hidden'}`}
                >
                  <View style={styles.flag}>
                    <Text style={[styles.flagText, code === 'USDT' && styles.tetherText]}>{flagForCurrency(code)}</Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.code}>{code}</Text>
                    <Text style={styles.name} numberOfLines={1}>
                      {CURRENCY_NAMES[code] ?? code}
                    </Text>
                  </View>
                  <Text style={styles.amount} numberOfLines={1}>
                    {showBalance ? amount : hiddenBalance(amount)}
                  </Text>
                  <View style={[styles.radio, selected && styles.radioOn]}>
                    {selected ? <AppIcon name="check" size={12} color={colors.white} weight="bold" /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.backdrop },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s + 2,
    },
    handle: { alignSelf: 'center', width: 44, height: 4, borderRadius: 2, backgroundColor: colors.border },
    title: { marginTop: spacing.m, fontSize: 18, fontFamily: fonts.bold, color: colors.text },
    subtitle: { marginTop: 2, fontSize: 13, fontFamily: fonts.regular, color: colors.muted },
    list: { marginTop: spacing.m, gap: 4 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 10,
      paddingVertical: 10,
      borderRadius: 16,
    },
    rowActive: { backgroundColor: colors.primarySoft },
    pressed: { opacity: 0.7 },
    flag: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    flagText: { fontSize: 20 },
    tetherText: { fontSize: 18, fontFamily: fonts.bold, color: '#26A17B' },
    flex: { flex: 1, minWidth: 0 },
    code: { fontSize: 15, fontFamily: fonts.bold, color: colors.text },
    name: { marginTop: 1, fontSize: 12, fontFamily: fonts.regular, color: colors.muted },
    amount: { fontSize: 14, fontFamily: fonts.bold, color: colors.text },
    radio: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  });
