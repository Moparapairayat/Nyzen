import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { ActionButton, FormField, fonts, radius, spacing } from '../../../ui';
import { BrandWordmark } from '../../../ui/BrandWordmark';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { cardsApi, type PhysicalCardWaitlist } from '../api';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const WAITLIST_KEY = ['physical-card-waitlist'];

const PERKS: Array<{ icon: AppIconName; title: string; body: string }> = [
  { icon: 'wifi', title: 'Tap to pay', body: 'Contactless in shops, cafés and on transport.' },
  { icon: 'cash', title: 'Cash at ATMs', body: 'Withdraw local cash wherever you travel.' },
  { icon: 'wallet', title: 'One balance', body: 'Spends from the same NyZen balance as your virtual cards.' },
];

/**
 * The physical card banner on the Cards pages. It isn't out yet: tapping opens a sheet to join
 * the waitlist, and once joined the banner shows your place in line.
 */
export function PhysicalCardBanner({ subtitle }: { subtitle: string }) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  const waitlist = useQuery({
    queryKey: WAITLIST_KEY,
    queryFn: () => cardsApi.getPhysicalWaitlist(),
    staleTime: 60_000,
  });
  const joined = Boolean(waitlist.data?.joined);

  return (
    <>
      <Pressable
        onPress={() => {
          haptics.select();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={
          joined
            ? `Physical card waitlist, you are number ${waitlist.data?.position ?? ''}`
            : 'Physical card, join the waitlist'
        }
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        <LinearGradient
          colors={isDark ? ['#15181C', '#23282E'] : ['#111418', '#2B3036']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.banner}
        >
          <View style={styles.bannerText}>
            <View style={[styles.pill, joined && styles.pillJoined]}>
              {joined ? <AppIcon name="check" size={11} color={colors.accent} weight="bold" /> : null}
              <Text style={styles.pillText}>
                {joined ? `On the waitlist · #${waitlist.data?.position ?? ''}` : 'Coming soon'}
              </Text>
            </View>
            <Text style={styles.bannerTitle}>NyZen physical card</Text>
            <Text style={styles.bannerSubtitle}>{subtitle}</Text>
            <View style={styles.bannerLink}>
              <Text style={styles.bannerLinkText}>{joined ? 'See your place' : 'Join the waitlist'}</Text>
              <AppIcon name="arrowRight" size={13} color={colors.accent} weight="bold" />
            </View>
          </View>
          <View style={styles.bannerArt}>
            <AppIcon name="card" size={30} color={colors.accent} weight="duotone" duotoneOpacity={0.3} />
          </View>
        </LinearGradient>
      </Pressable>
      <WaitlistSheet visible={open} onClose={() => setOpen(false)} status={waitlist.data} />
    </>
  );
}

function WaitlistSheet({
  visible,
  onClose,
  status,
}: {
  visible: boolean;
  onClose: () => void;
  status: PhysicalCardWaitlist | undefined;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const profileCity = String((session?.user as any)?.city ?? '').trim();
  const [city, setCity] = useState<string | null>(null);
  const deliverTo = city ?? profileCity;
  const joined = Boolean(status?.joined);

  const onDone = (data: PhysicalCardWaitlist) => queryClient.setQueryData(WAITLIST_KEY, data);
  const join = useMutation({
    mutationFn: () => cardsApi.joinPhysicalWaitlist(deliverTo.trim()),
    onSuccess: (data) => {
      haptics.success();
      onDone(data);
    },
    onError: (error) => Alert.alert('Could not join the waitlist', extractApiErrorMessage(error, 'Please try again.')),
  });
  const leave = useMutation({
    mutationFn: () => cardsApi.leavePhysicalWaitlist(),
    onSuccess: (data) => {
      onDone(data);
      setCity(null);
      onClose();
    },
    onError: (error) => Alert.alert('Could not leave the waitlist', extractApiErrorMessage(error, 'Please try again.')),
  });
  const busy = join.isPending || leave.isPending;
  const close = () => (busy ? undefined : onClose());

  const confirmLeave = () =>
    Alert.alert('Leave the waitlist?', 'You will lose your place in line. You can join again later, at the back.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => leave.mutate() },
    ]);

  const others = Math.max(0, (status?.total ?? 0) - 1);

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
          <View style={styles.sheetHandle} />

          <LinearGradient
            colors={['#0B1F1C', '#16302C', '#0E1416']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cardArt}
          >
            <View style={styles.cardArtTop}>
              <BrandWordmark size={14} />
              <View style={styles.contactless}>
                <AppIcon name="wifi" size={18} color="rgba(255,255,255,0.7)" />
              </View>
            </View>
            <View style={styles.chip} />
            <View style={styles.cardArtBottom}>
              <Text style={styles.cardArtNumber}>•••• •••• •••• ••••</Text>
              <Text style={styles.cardArtNetwork}>VISA</Text>
            </View>
          </LinearGradient>

          {joined ? (
            <>
              <Text style={styles.eyebrow}>You're on the list</Text>
              <Text style={styles.place}>#{status?.position}</Text>
              <Text style={[styles.body, styles.centered]}>
                {others > 0
                  ? `${others} other ${others === 1 ? 'person is' : 'people are'} waiting with you. `
                  : ''}
                We'll tell you the moment the card can be ordered
                {status?.city ? `, with delivery to ${status.city}` : ''}.
              </Text>
              <View style={styles.action}>
                <ActionButton label="Done" onPress={onClose} />
              </View>
              <Pressable
                onPress={confirmLeave}
                disabled={busy}
                hitSlop={8}
                style={styles.leave}
                accessibilityRole="button"
              >
                <Text style={styles.leaveText}>{leave.isPending ? 'Leaving…' : 'Leave the waitlist'}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.title}>Get the card in your hand</Text>
              <Text style={styles.body}>
                The NyZen physical card is on its way. Join the waitlist to be among the first to get one.
              </Text>
              <View style={styles.perks}>
                {PERKS.map((perk) => (
                  <View key={perk.title} style={styles.perk}>
                    <View style={styles.perkIcon}>
                      <View style={perk.icon === 'wifi' ? styles.contactless : undefined}>
                        <AppIcon name={perk.icon} size={18} color={colors.primary} />
                      </View>
                    </View>
                    <View style={styles.perkText}>
                      <Text style={styles.perkTitle}>{perk.title}</Text>
                      <Text style={styles.perkBody}>{perk.body}</Text>
                    </View>
                  </View>
                ))}
              </View>
              <FormField
                label="Deliver to (city)"
                icon="location"
                value={deliverTo}
                onChangeText={setCity}
                placeholder="e.g. Dhaka"
                maxLength={80}
                autoCapitalize="words"
                returnKeyType="done"
              />
              <View style={styles.action}>
                <ActionButton
                  label="Join the waitlist"
                  loading={join.isPending}
                  disabled={!deliverTo.trim()}
                  onPress={() => join.mutate()}
                />
              </View>
              <Text style={styles.fine}>Free to join. Nothing is charged until you order the card.</Text>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.88,
    },
    banner: {
      marginTop: spacing.m + 4,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.xl,
      padding: spacing.m,
    },
    bannerText: {
      flex: 1,
    },
    pill: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      paddingVertical: 2,
      borderRadius: radius.max,
      backgroundColor: 'rgba(232,182,90,0.2)',
      marginBottom: spacing.s,
    },
    pillJoined: {
      backgroundColor: 'rgba(232,182,90,0.28)',
    },
    pillText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.accent,
    },
    bannerTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    bannerSubtitle: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    bannerLink: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    bannerLinkText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.accent,
    },
    bannerArt: {
      width: 60,
      height: 60,
      borderRadius: 30,
      marginLeft: spacing.s,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.08)',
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
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    cardArt: {
      alignSelf: 'center',
      width: '78%',
      aspectRatio: 1.586,
      borderRadius: 16,
      padding: spacing.m,
      justifyContent: 'space-between',
      marginBottom: spacing.m + 4,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
    },
    cardArtTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    // The wifi fan turned on its side reads as the contactless mark.
    contactless: {
      transform: [{ rotate: '90deg' }],
    },
    chip: {
      width: 34,
      height: 26,
      borderRadius: 5,
      backgroundColor: '#D9B46A',
      opacity: 0.9,
    },
    cardArtBottom: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
    },
    cardArtNumber: {
      fontSize: 13,
      letterSpacing: 1,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.75)',
    },
    cardArtNetwork: {
      fontSize: 18,
      fontStyle: 'italic',
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    eyebrow: {
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    place: {
      textAlign: 'center',
      fontSize: 44,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    centered: {
      textAlign: 'center',
    },
    title: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    body: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    perks: {
      marginTop: spacing.m,
      marginBottom: spacing.m,
      gap: spacing.s + 4,
    },
    perk: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    perkIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    perkText: {
      flex: 1,
    },
    perkTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    perkBody: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    action: {
      marginTop: spacing.m,
    },
    fine: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    leave: {
      alignSelf: 'center',
      marginTop: spacing.m,
    },
    leaveText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.danger,
    },
  });
