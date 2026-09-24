import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { payLinkSlug } from './linkKit';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

/**
 * "Got a payment link?" on the Payment screen: paste or scan someone's NyZen pay link and pay it here.
 * On Android a link already on the clipboard is offered straight away.
 */
export function PayLinkEntry() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // iOS asks permission on every clipboard read, so it only reads when Paste is tapped.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    Clipboard.getStringAsync()
      .then((value) => setCopiedSlug(payLinkSlug(value)))
      .catch(() => undefined);
  }, []);

  const go = (slug: string) => {
    haptics.select();
    setOpen(false);
    setText('');
    setError('');
    navigation.navigate('PayLinkScreen', { slug });
  };

  const submit = (value = text) => {
    const slug = payLinkSlug(value);
    if (slug) go(slug);
    else {
      haptics.error();
      setError("That isn't a NyZen payment link. It starts with nyzen.app/pay/");
    }
  };

  const paste = async () => {
    const value = await Clipboard.getStringAsync().catch(() => '');
    setText(value);
    if (payLinkSlug(value)) submit(value);
  };

  if (copiedSlug) {
    return (
      <View style={styles.copied}>
        <View style={styles.icon}>
          <AppIcon name="external" size={18} color={colors.white} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.title}>Pay the link you copied?</Text>
          <Text style={styles.body} numberOfLines={1}>
            nyzen.app/pay/{copiedSlug}
          </Text>
        </View>
        <Pressable style={styles.payButton} onPress={() => go(copiedSlug)} accessibilityRole="button">
          <Text style={styles.payText}>Pay</Text>
        </Pressable>
        <Pressable onPress={() => setCopiedSlug(null)} hitSlop={10} accessibilityLabel="Dismiss">
          <AppIcon name="close" size={16} color={colors.muted} weight="bold" />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.head}
        onPress={() => {
          haptics.select();
          setOpen((value) => !value);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <View style={styles.iconSoft}>
          <AppIcon name="external" size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.title}>Got a payment link?</Text>
          <Text style={styles.body}>Paste or scan it to pay</Text>
        </View>
        <AppIcon name={open ? 'chevronDown' : 'chevronRight'} size={16} color={colors.muted} weight="bold" />
      </Pressable>

      {open ? (
        <View style={styles.entry}>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={(value) => {
                setText(value);
                setError('');
              }}
              placeholder="nyzen.app/pay/…"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="go"
              onSubmitEditing={() => submit()}
              accessibilityLabel="Payment link"
            />
            <Pressable style={styles.inlineButton} onPress={() => void paste()} accessibilityRole="button">
              <Text style={styles.inlineText}>Paste</Text>
            </Pressable>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.buttons}>
            <Pressable
              style={styles.scan}
              onPress={() => navigation.navigate('ScanQrCodeScreen')}
              accessibilityRole="button"
            >
              <AppIcon name="scan" size={16} color={colors.primary} />
              <Text style={styles.inlineText}>Scan QR</Text>
            </Pressable>
            <Pressable
              style={[styles.open, !text.trim() && styles.dim]}
              disabled={!text.trim()}
              onPress={() => submit()}
              accessibilityRole="button"
            >
              <Text style={styles.openText}>Open link</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    card: {
      marginBottom: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
    },
    copied: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: isDark ? colors.border : '#CFE8E2',
    },
    icon: {
      width: 40,
      height: 40,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    iconSoft: {
      width: 40,
      height: 40,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    title: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    body: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    payButton: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    payText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    entry: {
      paddingHorizontal: spacing.s + 4,
      paddingBottom: spacing.s + 4,
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: spacing.m,
      paddingRight: 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    input: {
      flex: 1,
      paddingVertical: spacing.s + 4,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    inlineButton: {
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    inlineText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    error: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    buttons: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      gap: spacing.s,
    },
    scan: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    open: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: colors.primary,
    },
    dim: {
      opacity: 0.5,
    },
    openText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
  });
