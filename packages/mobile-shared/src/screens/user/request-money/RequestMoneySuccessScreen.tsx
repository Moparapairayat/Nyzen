import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { ActionButton, ReceiptActions, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import type { SuccessDetail } from '../../../components/ui/SuccessDetailsCard';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { haptics } from '../../../services/haptics';
import { useTheme } from '../../../hooks/useTheme';
import { expiresIn, firstName, formatDateTime } from './requestKit';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

type Flow = 'request_sent' | 'request_approved' | 'request_rejected';

/**
 * The end of every request path: a request you sent, one you paid, or one you declined.
 */
export function RequestMoneySuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;

  const flow: Flow =
    params.flow === 'request_approved' || params.flow === 'request_rejected' ? params.flow : 'request_sent';
  const sent = flow === 'request_sent';
  const paid = flow === 'request_approved';
  const declined = flow === 'request_rejected';

  const currency = String(params.currency ?? getActiveCurrency()).toUpperCase();
  const amount = Number(params.amount ?? 0) || 0;
  const formattedAmount = formatCurrencyAmount(amount, currency as any);
  const name = String(params.account ?? params.recipient ?? '').trim() || 'NyZen user';
  const who = firstName(name);
  const identifier = String(params.accountIdentifier ?? '').trim();
  const reference = String(params.trx ?? params.reference ?? '').trim();
  const note = String(params.note ?? '').trim();
  const createdAt = formatDateTime(params.created_at ?? new Date().toISOString());
  const expiresAt = String(params.expires_at ?? '').trim();
  const newBalance = params.new_balance;
  const [copied, setCopied] = useState(false);

  const tone = declined
    ? { color: colors.muted, soft: colors.surfaceAlt, icon: 'close' as AppIconName }
    : paid
      ? { color: colors.success, soft: isDark ? 'rgba(52,211,153,0.16)' : '#E3F4E8', icon: 'check' as AppIconName }
      : { color: colors.primary, soft: colors.primarySoft, icon: 'send' as AppIconName };

  const title = paid ? 'Payment sent' : declined ? 'Request declined' : 'Request sent';
  const toLine = paid ? 'to' : declined ? 'from' : 'from';
  const statusLine = paid
    ? `${who} has the money`
    : declined
      ? 'No money left your wallet'
      : `Waiting for ${who} to pay`;

  const appear = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (declined) haptics.tap();
    else haptics.success();
    Animated.spring(appear, { toValue: 1, useNativeDriver: true, friction: 5, tension: 70 }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ripple, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(ripple, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(500),
      ]),
      { iterations: declined ? 1 : 3 },
    );
    loop.start();
    return () => loop.stop();
  }, [appear, declined, ripple]);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const goHome = () => navigation.navigate('DashboardScreen');
  const goRequests = () =>
    navigation.navigate('RequestMoneyHistoryScreen', { tab: sent ? 'sent' : 'received', at: Date.now() });

  // The request is done; back leaves it rather than stepping into the finished review.
  const goHomeRef = useRef(goHome);
  goHomeRef.current = goHome;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goHomeRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);

  // Sent, then seen once they open it, then paid. `seen_at` arrives when the server tracks opens.
  const seenAt = String(params.seen_at ?? '').trim();
  const steps: Array<{ label: string; detail: string; done: boolean; active: boolean }> = sent
    ? [
        { label: 'Request sent', detail: createdAt, done: true, active: false },
        {
          label: `Seen by ${who}`,
          detail: seenAt ? formatDateTime(seenAt) : 'Not opened yet',
          done: Boolean(seenAt),
          active: !seenAt,
        },
        {
          label: `${who} pays`,
          detail: expiresAt ? expiresIn(expiresAt) : 'Open until they answer',
          done: false,
          active: Boolean(seenAt),
        },
      ]
    : [];

  const receipt: SuccessDetail[] = [
    { label: paid ? 'Paid amount' : 'Request amount', value: formattedAmount },
    { label: paid ? 'Paid to' : sent ? 'Asked' : 'Requested by', value: name },
    { label: 'Identifier', value: identifier },
    { label: 'Reference', value: reference },
    { label: 'Status', value: paid ? 'Paid' : declined ? 'Declined' : 'Pending' },
    { label: 'Note', value: note },
    { label: 'Expires', value: sent && expiresAt ? formatDateTime(expiresAt) : '' },
    { label: 'Time', value: createdAt },
  ].filter((row) => row.value);

  const copyReference = async () => {
    if (!reference) return;
    try {
      await Clipboard.setStringAsync(reference);
      haptics.select();
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const renderAction = (icon: AppIconName, label: string, onPress: () => void, busy?: boolean) => (
    <Pressable
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.actionCircle}>
        {busy ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <AppIcon name={icon} size={22} color={colors.primary} />
        )}
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );

  const rippleScale = ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] });
  const rippleOpacity = ripple.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });
  const badgeScale = appear.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });

  return (
    <SafeAreaView style={styles.safe}>
      <Svg pointerEvents="none" style={styles.glow}>
        <Defs>
          <RadialGradient id="requestGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={tone.color} stopOpacity={isDark ? 0.22 : 0.16} />
            <Stop offset="1" stopColor={tone.color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="30%" rx="75%" ry="32%" fill="url(#requestGlow)" />
      </Svg>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.badgeWrap}>
            <AnimatedView
              pointerEvents="none"
              style={[
                styles.ripple,
                { borderColor: tone.color, opacity: rippleOpacity, transform: [{ scale: rippleScale }] },
              ]}
            />
            <AnimatedView
              style={[
                styles.badgeHalo,
                { backgroundColor: tone.soft, opacity: appear, transform: [{ scale: badgeScale }] },
              ]}
            >
              <View style={[styles.badge, { backgroundColor: tone.color }]}>
                <AppIcon name={tone.icon} size={36} color={colors.white} weight="bold" />
              </View>
            </AnimatedView>
          </View>

          <Text style={styles.title}>{title}</Text>
          <Text style={[styles.amount, declined && styles.amountMuted]} numberOfLines={1} adjustsFontSizeToFit>
            {formattedAmount}
          </Text>

          <View style={styles.toChip}>
            <UserAvatar user={{ avatar: params.avatar_url }} name={name} size={26} imageSize={26} preferInitials />
            <Text style={styles.toText} numberOfLines={1}>
              {toLine} <Text style={styles.toName}>{name}</Text>
            </Text>
          </View>

          <View style={[styles.statusPill, { backgroundColor: tone.soft }]}>
            <AppIcon
              name={paid ? 'lightning' : declined ? 'minusCircle' : 'clock'}
              size={13}
              color={tone.color}
              weight="fill"
            />
            <Text style={[styles.statusText, { color: tone.color }]}>{statusLine}</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <ReceiptActions
            details={receipt}
            receiptTitle={paid ? 'Request payment receipt' : 'Request receipt'}
            filePrefix="nyzen-request"
            transactionReference={reference}
            renderTrigger={({ share, busy }) => renderAction('share', 'Share', share, busy)}
          />
          {sent
            ? renderAction('qr', 'Show QR', () =>
                navigation.navigate('MyQrCodeScreen', {
                  flow: 'request_money',
                  amount,
                  note,
                  contactName: name,
                }),
              )
            : null}
          {renderAction('request', sent ? 'New request' : 'Requests', () =>
            sent ? navigation.navigate('RequestMoneyScreen') : goRequests(),
          )}
        </View>

        {steps.length ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Progress</Text>
            {steps.map((step, index) => {
              const dotColor = step.done ? colors.success : step.active ? colors.primary : colors.border;
              return (
                <View key={step.label} style={styles.timelineRow}>
                  <View style={styles.timelineRail}>
                    <View
                      style={[
                        styles.timelineDot,
                        { borderColor: dotColor },
                        step.done ? { backgroundColor: dotColor } : step.active ? styles.timelineDotActive : null,
                      ]}
                    >
                      {step.done ? <AppIcon name="check" size={9} color={colors.white} weight="bold" /> : null}
                    </View>
                    {index < steps.length - 1 ? (
                      <View style={[styles.timelineLine, step.done && { backgroundColor: colors.success }]} />
                    ) : null}
                  </View>
                  <View style={styles.timelineBody}>
                    <Text style={[styles.timelineLabel, !step.done && !step.active && { color: colors.muted }]}>
                      {step.label}
                    </Text>
                    {step.detail ? <Text style={styles.timelineTime}>{step.detail}</Text> : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={[styles.row, styles.rowFirst]}>
            <Text style={styles.rowLabel}>{paid ? 'Paid to' : sent ? 'Asked' : 'From'}</Text>
            <View style={styles.rowRight}>
              <Text style={styles.rowValue} numberOfLines={1}>
                {name}
              </Text>
              {identifier ? (
                <Text style={styles.rowSub} numberOfLines={1}>
                  {identifier}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Amount</Text>
            <Text style={styles.rowValue}>{formattedAmount}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Fee</Text>
            <Text style={[styles.rowValue, { color: colors.success }]}>Free</Text>
          </View>
          {note ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Note</Text>
              <Text style={[styles.rowValue, styles.noteValue]} numberOfLines={2}>
                {note}
              </Text>
            </View>
          ) : null}
          {paid && newBalance !== undefined && newBalance !== null && newBalance !== '' ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Your balance</Text>
              <Text style={styles.rowValue}>{formatCurrencyAmount(Number(newBalance), currency as any)}</Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Date</Text>
            <Text style={styles.rowValue}>{createdAt}</Text>
          </View>
          {reference ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Reference</Text>
              <Pressable
                style={styles.copyRow}
                onPress={() => void copyReference()}
                accessibilityRole="button"
                accessibilityLabel="Copy reference"
                hitSlop={6}
              >
                <Text style={styles.rowValue} numberOfLines={1}>
                  {reference}
                </Text>
                <AppIcon
                  name={copied ? 'check' : 'copy'}
                  size={15}
                  color={copied ? colors.success : colors.primary}
                  weight={copied ? 'bold' : 'regular'}
                />
              </Pressable>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <ActionButton label="Done" onPress={goHome} />
        <Pressable style={styles.secondaryButton} onPress={goRequests} accessibilityRole="button" hitSlop={6}>
          <Text style={styles.secondaryText}>{sent ? 'See your requests' : 'Back to requests'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    glow: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 520,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.97 }],
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.xl,
    },
    badgeWrap: {
      width: 112,
      height: 112,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ripple: {
      position: 'absolute',
      width: 84,
      height: 84,
      borderRadius: 42,
      borderWidth: 2,
    },
    badgeHalo: {
      width: 104,
      height: 104,
      borderRadius: 52,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      width: 76,
      height: 76,
      borderRadius: 38,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      marginTop: spacing.m,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    amount: {
      marginTop: 2,
      fontSize: 42,
      lineHeight: 50,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    amountMuted: {
      color: colors.muted,
      textDecorationLine: 'line-through',
    },
    toChip: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      maxWidth: '100%',
      paddingLeft: 4,
      paddingRight: spacing.s + 4,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    toText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    toName: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statusPill: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: 6,
      borderRadius: radius.max,
    },
    statusText: {
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    actions: {
      marginTop: spacing.l,
      marginBottom: spacing.l,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.xl,
    },
    action: {
      alignItems: 'center',
      width: 72,
    },
    actionCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    actionLabel: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    card: {
      marginBottom: spacing.m,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cardTitle: {
      paddingTop: spacing.s + 4,
      paddingBottom: spacing.s,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    timelineRow: {
      flexDirection: 'row',
      gap: spacing.s + 4,
    },
    timelineRail: {
      width: 18,
      alignItems: 'center',
    },
    timelineDot: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    timelineDotActive: {
      backgroundColor: colors.primarySoft,
    },
    timelineLine: {
      flex: 1,
      width: 2,
      minHeight: 18,
      marginVertical: 2,
      backgroundColor: colors.borderLight,
    },
    timelineBody: {
      flex: 1,
      paddingBottom: spacing.s + 4,
    },
    timelineLabel: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    timelineTime: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      paddingVertical: spacing.s + 6,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowFirst: {
      borderTopWidth: 0,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    rowRight: {
      flexShrink: 1,
      alignItems: 'flex-end',
    },
    rowValue: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'right',
    },
    rowSub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    noteValue: {
      fontFamily: fonts.italic,
    },
    copyRow: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.xs,
    },
    secondaryButton: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
