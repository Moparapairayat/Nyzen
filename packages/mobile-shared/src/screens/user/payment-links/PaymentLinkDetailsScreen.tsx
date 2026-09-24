import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import QRCode from 'react-native-qrcode-svg';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../auth/AuthProvider';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { PageHeader, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { nyzenMarkDataUri } from '../../../media/nyzenMarkBase64';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { haptics } from '../../../services/haptics';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { STATUS_LABELS, expiryText, formatLinkDate, mapPaymentLink, shareMessage } from './linkKit';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

/** One payment link: a shareable card with its QR, what it has collected, and who paid. */
export function PaymentLinkDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { session } = useAuth();
  const user = session?.user as any;
  const name =
    String(user?.name ?? '').trim() || [user?.firstname, user?.lastname].filter(Boolean).join(' ').trim() || 'Me';
  const cardRef = useRef<View>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const initial = route.params?.link ? mapPaymentLink(route.params.link) : null;
  const id = String(route.params?.id ?? initial?.id ?? '');
  const linkQuery = useQuery({
    queryKey: ['payment-links', 'one', id],
    queryFn: () => userService.getPaymentLink(id),
    enabled: Boolean(id),
    retry: false,
  });
  const fetched = linkQuery.data?.payment_link ?? linkQuery.data?.link ?? linkQuery.data?.data ?? null;
  const link = fetched ? mapPaymentLink(fetched) : initial;

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  if (!link) {
    return (
      <SafeAreaView style={styles.safe}>
        <PageHeader title="Payment link" onBack={() => navigation.goBack()} />
        <View style={styles.missing}>
          <AppIcon name="alertCircle" size={28} color={colors.muted} />
          <Text style={styles.missingText}>
            {linkQuery.isLoading ? 'Loading…' : "This link couldn't be loaded. Please try again."}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const money = (value: number) => formatCurrencyAmount(value, link.currency as any);
  const amountText = link.amount ? money(link.amount) : null;
  const active = link.status === 'active';
  const message = shareMessage(link, name, amountText);

  const copy = async () => {
    await Clipboard.setStringAsync(link.url).catch(() => undefined);
    haptics.select();
    setCopied(true);
  };

  const shareText = () => {
    haptics.select();
    void Share.share({ message, url: link.url, title: 'Payment link' });
  };

  const shareImage = async () => {
    haptics.select();
    try {
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share payment link' });
        return;
      }
    } catch {
      // Falls back to sharing the text below.
    }
    void Share.share({ message });
  };

  const turnOff = () => {
    Alert.alert('Turn off this link?', 'No one will be able to pay through it. This cannot be undone.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Turn off',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          setError('');
          try {
            await userService.deactivatePaymentLink(link.id);
            haptics.success();
            await queryClient.invalidateQueries({ queryKey: ['payment-links'] });
          } catch (err) {
            haptics.error();
            setError(extractApiErrorMessage(err, 'Could not turn off the link. Please try again.'));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const actions: Array<{ key: string; icon: AppIconName; label: string; onPress: () => void }> = [
    {
      key: 'copy',
      icon: copied ? 'check' : 'copy',
      label: copied ? 'Copied' : 'Copy link',
      onPress: () => void copy(),
    },
    { key: 'share', icon: 'share', label: 'Share', onPress: shareText },
    { key: 'image', icon: 'image', label: 'Share card', onPress: () => void shareImage() },
  ];

  const statusTone =
    link.status === 'active'
      ? { bg: colors.primarySoft, fg: colors.primary }
      : link.status === 'paid'
        ? { bg: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8', fg: colors.success }
        : { bg: colors.surfaceAlt, fg: colors.muted };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Payment link" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {route.params?.justCreated ? (
          <View style={styles.created}>
            <AppIcon name="checkCircle" size={18} color={colors.success} weight="fill" />
            <Text style={styles.createdText}>Your link is ready. Share it anywhere to get paid.</Text>
          </View>
        ) : null}

        <View ref={cardRef} collapsable={false} style={styles.cardShell}>
          <LinearGradient
            colors={['#01443D', '#007A6C', '#14A58E']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.card}
          >
            <View style={styles.cardWho}>
              <UserAvatar user={user} name={name} size={44} />
              <View style={styles.flex}>
                <Text style={styles.cardEyebrow}>Pay</Text>
                <Text style={styles.cardName} numberOfLines={1}>
                  {name}
                </Text>
              </View>
            </View>
            <Text style={styles.cardAmount} numberOfLines={1} adjustsFontSizeToFit>
              {amountText ?? 'Any amount'}
            </Text>
            {link.note ? (
              <Text style={styles.cardNote} numberOfLines={2}>
                {link.note}
              </Text>
            ) : null}
            <View style={styles.qrWrap}>
              <QRCode
                value={link.url}
                size={168}
                color="#023730"
                backgroundColor="#FFFFFF"
                ecl="H"
                logo={{ uri: nyzenMarkDataUri }}
                logoSize={36}
                logoBackgroundColor="#FFFFFF"
                logoMargin={4}
                logoBorderRadius={9}
              />
            </View>
            <Text style={styles.cardUrl} numberOfLines={1}>
              {link.url.replace(/^https?:\/\//, '')}
            </Text>
            <Text style={styles.cardFoot}>Scan or open the link · pay with NyZen or any card</Text>
          </LinearGradient>
        </View>

        <View style={styles.actions}>
          {actions.map((action) => (
            <Pressable
              key={action.key}
              style={styles.action}
              onPress={action.onPress}
              disabled={!active}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              {({ pressed }) => (
                <>
                  <View style={[styles.actionCircle, pressed && styles.pressed, !active && styles.dim]}>
                    <AppIcon name={action.icon} size={20} color={colors.primary} />
                  </View>
                  <Text style={styles.actionLabel}>{action.label}</Text>
                </>
              )}
            </Pressable>
          ))}
        </View>

        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{money(link.collected)}</Text>
            <Text style={styles.statLabel}>Collected</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{link.paymentsCount}</Text>
            <Text style={styles.statLabel}>{link.paymentsCount === 1 ? 'Payment' : 'Payments'}</Text>
          </View>
          <View style={styles.stat}>
            <View style={[styles.statusPill, { backgroundColor: statusTone.bg }]}>
              <Text style={[styles.statusText, { color: statusTone.fg }]}>{STATUS_LABELS[link.status]}</Text>
            </View>
            <Text style={styles.statLabel}>
              {expiryText(link) || (link.reusable ? 'Many payments' : 'One payment')}
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Payments</Text>
        <View style={styles.list}>
          {link.payments.length ? (
            link.payments.map((payment, index) => (
              <Pressable
                key={payment.reference || index}
                style={({ pressed }) => [styles.payment, index > 0 && styles.divider, pressed && styles.pressed]}
                disabled={!payment.reference}
                onPress={() =>
                  navigation.navigate('TransactionDetailsScreen', {
                    txReference: payment.reference,
                    preferRemoteDetails: true,
                  })
                }
                accessibilityRole="button"
              >
                <UserAvatar name={payment.payerName} size={38} preferInitials />
                <View style={styles.flex}>
                  <Text style={styles.paymentName} numberOfLines={1}>
                    {payment.payerName}
                  </Text>
                  <Text style={styles.paymentMeta}>
                    {[formatLinkDate(payment.createdAt), payment.viaWeb ? 'Card on web' : 'NyZen app']
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Text style={styles.paymentAmount}>+{money(payment.amount)}</Text>
              </Pressable>
            ))
          ) : (
            <View style={styles.empty}>
              <AppIcon name="clock" size={18} color={colors.muted} />
              <Text style={styles.emptyText}>No payments yet. We'll notify you the moment someone pays.</Text>
            </View>
          )}
        </View>

        {error ? (
          <View style={styles.error}>
            <AppIcon name="alertCircle" size={16} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {active ? (
          <Pressable style={styles.turnOff} onPress={turnOff} disabled={busy} accessibilityRole="button">
            <Text style={styles.turnOffText}>{busy ? 'Turning off…' : 'Turn off link'}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    missing: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.l,
    },
    missingText: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    created: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8',
    },
    createdText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cardShell: {
      marginTop: spacing.m,
      borderRadius: radius.xl,
      overflow: 'hidden',
      backgroundColor: colors.background,
    },
    card: {
      alignItems: 'center',
      padding: spacing.l,
    },
    cardWho: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
    },
    cardEyebrow: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.75)',
    },
    cardName: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    cardAmount: {
      marginTop: spacing.m,
      fontSize: 36,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    cardNote: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.85)',
      textAlign: 'center',
    },
    qrWrap: {
      marginTop: spacing.m,
      padding: 12,
      borderRadius: 20,
      backgroundColor: '#FFFFFF',
    },
    cardUrl: {
      marginTop: spacing.m,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    cardFoot: {
      marginTop: 4,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.7)',
    },
    actions: {
      marginTop: spacing.m,
      flexDirection: 'row',
      justifyContent: 'space-around',
    },
    action: {
      alignItems: 'center',
      gap: 6,
      minWidth: 80,
    },
    actionCircle: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    pressed: {
      opacity: 0.75,
    },
    dim: {
      opacity: 0.4,
    },
    actionLabel: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stats: {
      marginTop: spacing.l,
      flexDirection: 'row',
      gap: spacing.s,
    },
    stat: {
      flex: 1,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    statValue: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statLabel: {
      marginTop: 3,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    statusPill: {
      alignSelf: 'flex-start',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: radius.max,
    },
    statusText: {
      fontSize: 12,
      fontFamily: fonts.bold,
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    list: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    payment: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 4,
    },
    divider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    paymentName: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    paymentMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    paymentAmount: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    empty: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.m,
    },
    emptyText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    error: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    turnOff: {
      marginTop: spacing.l,
      alignItems: 'center',
      paddingVertical: spacing.s + 4,
    },
    turnOffText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.danger,
    },
  });
