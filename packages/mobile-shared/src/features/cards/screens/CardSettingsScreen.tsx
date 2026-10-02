import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { CardFace } from '../../../ui/CardFace';
import { PageHeader, PinSheet, SettingsGroup, SettingsRow, fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { extractApiErrorMessage, extractCardApiErrorMessage } from '../../../lib/api/helpers';
import { cardsApi } from '../api';
import { refreshCardData, toCard } from '../cardData';
import {
  capsLine,
  lostCardSteps,
  readCardSettings,
  tierLine,
  upgradeProfileChecks,
  upgradeStatusOf } from '../cardSettings';
import {
  CancelCardSheet,
  CapsSheet,
  CardSheet,
  DesignSheet,
  LostCardSheet,
  RenameSheet,
  UpgradeSheet } from '../components/CardSettingsSheets';
import { cardDesignLabel, faceForTheme } from '../components/cardTheme';
import { serverAnswered, useIdempotencyKey } from '../idempotency';

type ThemeColors = typeof import('../../../ui/theme').lightColors;
type Sheet = 'rename' | 'design' | 'limits' | 'upgrade' | 'lost' | 'cancel' | null;
type Banner = { tone: 'ok' | 'bad'; text: string };

/** Everything you can change about one card: security, limits, how it looks, alerts, and closing it. */
export function CardSettingsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const cardId = String(route.params?.cardId ?? '').trim();

  const [sheet, setSheet] = useState<Sheet>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  // The PIN sheet serves raising the limit and closing the card.
  const [pinFor, setPinFor] = useState<'limit' | 'cancel'>('limit');
  const closeKey = useIdempotencyKey('card-close');
  const [nameDraft, setNameDraft] = useState('');
  const [dailyDraft, setDailyDraft] = useState<number | null>(null);
  const [monthlyDraft, setMonthlyDraft] = useState<number | null>(null);
  const [understood, setUnderstood] = useState(false);
  const [canceled, setCanceled] = useState(false);
  const [upgradeSent, setUpgradeSent] = useState(false);
  const { session } = useAuth();
  // Choices saved on this screen show at once, before the server confirms them.
  const [local, setLocal] = useState<Record<string, any>>({});

  const cardQuery = useQuery({
    queryKey: ['virtual-card', cardId],
    queryFn: () => cardsApi.getVirtualCardDetails(cardId),
    enabled: Boolean(cardId) });
  const raw = cardQuery.data?.card ?? null;
  const card = raw ? toCard(raw) : null;
  const settings = readCardSettings(raw, card, local);
  const isCanceled = canceled || /cancel|terminat/.test(card?.status ?? '');

  // The limit upgrade: a verified profile sent to the card provider, who moves the card up a tier.
  const upgradeStatus = upgradeStatusOf(raw, upgradeSent);
  const upgradeReason = String(raw?.upgrade_failure_reason ?? '').trim();
  const tierLimits = (raw?.limits ?? {}) as Record<string, any>;
  const profileChecks = upgradeProfileChecks((session?.user ?? {}) as Record<string, any>);
  const money = (value: number) => formatCurrencyAmount(value, (card?.currency ?? 'USD') as any);

  // Money moved off the card comes back here with a note.
  const flash = route.params?.flash as string | undefined;
  useEffect(() => {
    if (flash) setBanner({ tone: 'ok', text: flash });
  }, [flash]);

  const refresh = () => {
    refreshCardData(queryClient);
  };

  const setControl = async (key: 'freeze' | 'online_enabled', value: boolean) => {
    if (!card) return;
    setBusy(key);
    setBanner(null);
    try {
      await cardsApi.updateVirtualCardControls(card.cardId, { [key]: value });
      haptics.success();
      refresh();
    } catch (error) {
      haptics.error();
      setBanner({ tone: 'bad', text: extractCardApiErrorMessage(error, 'controls') });
    } finally {
      setBusy(null);
    }
  };

  const saveSettings = async (patch: Record<string, any>, done?: string) => {
    if (!card) return;
    const before = local;
    setLocal((current) => ({ ...current, ...patch }));
    setBusy('settings');
    setBanner(null);
    try {
      await cardsApi.updateVirtualCardSettings(card.cardId, patch);
      haptics.success();
      if (done) setBanner({ tone: 'ok', text: done });
      refresh();
    } catch (error) {
      haptics.error();
      setLocal(before);
      setBanner({ tone: 'bad', text: extractApiErrorMessage(error, "Couldn't save that change. Please try again.") });
    } finally {
      setBusy(null);
    }
  };

  const raiseLimit = async (pin: string) => {
    if (!card) return;
    setBusy('limit');
    setPinError(null);
    try {
      await cardsApi.upgradeVirtualCardLimit(card.cardId, { pin });
      haptics.success();
      setPinOpen(false);
      setUpgradeSent(true);
      setBanner({ tone: 'ok', text: "Request sent. We'll let you know when the provider approves it." });
      refresh();
    } catch (error) {
      haptics.error();
      setPinError(extractCardApiErrorMessage(error, 'upgrade'));
    } finally {
      setBusy(null);
    }
  };

  const moveBalanceOff = () => {
    if (!card) return;
    setSheet(null);
    navigation.navigate('CardMoveMoneyScreen', {
      cardId: card.cardId,
      cardName: card.name,
      last4: card.last4,
      mode: 'withdraw',
      currency: card.currency,
      cardBalance: card.balance,
      walletBalance: null,
      amount: card.balance,
      returnTo: 'CardSettingsScreen' });
  };

  // Closing can't be undone and moves the card's money, so it asks for the PIN first.
  const cancelCard = () => {
    if (!card) return;
    setSheet(null);
    setPinError(null);
    setPinFor('cancel');
    setPinOpen(true);
  };

  const closeCard = async (pin: string) => {
    if (!card) return;
    setBusy('cancel');
    setPinError(null);
    try {
      await cardsApi.cancelVirtualCard(card.cardId, pin, closeKey.key());
      closeKey.renew();
      haptics.success();
      setPinOpen(false);
      setCanceled(true);
      setSheet('cancel');
      refresh();
    } catch (error) {
      if (serverAnswered(error)) closeKey.renew();
      haptics.error();
      setPinError(extractCardApiErrorMessage(error, 'cancel'));
    } finally {
      setBusy(null);
    }
  };

  const openSheet = (next: Sheet) => {
    haptics.select();
    setUnderstood(false);
    if (next === 'rename') setNameDraft(settings.name);
    if (next === 'limits') {
      setDailyDraft(settings.daily);
      setMonthlyDraft(settings.monthly);
    }
    setSheet(next);
  };

  const goToCards = () => {
    setSheet(null);
    navigation.navigate('DashboardScreen', { tab: 'Cards', at: Date.now() });
  };

  if (!card) {
    return (
      <SafeAreaView style={styles.safe}>
        <PageHeader title="Card settings" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          {cardQuery.isLoading ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Text style={styles.muted}>This card couldn't be loaded. Pull down on the card to try again.</Text>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const hasBalance = card.balance > 0.004;
  const limitsLine = capsLine(settings.daily, settings.monthly, money);
  const lostSteps = lostCardSteps(card, isCanceled, money);

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Card settings" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.cardRow}>
          <CardFace
            width={64}
            height={40}
            face={faceForTheme(settings.theme)}
            dimmed={card.frozen || isCanceled}
            compact
          />
          <View style={styles.flex}>
            <View style={styles.nameRow}>
              <Text style={styles.cardName} numberOfLines={1}>
                {settings.name}
              </Text>
              {upgradeStatus === 'approved' ? (
                <View style={styles.boltBadge}>
                  <AppIcon name="lightning" size={11} color={colors.warning} weight="fill" />
                </View>
              ) : null}
            </View>
            <Text style={styles.muted}>
              {card.brand === 'mastercard' ? 'Mastercard' : 'Visa'} •••• {card.last4} · {money(card.balance)}
            </Text>
          </View>
          <View
            style={[styles.status, isCanceled ? styles.statusBad : card.frozen ? styles.statusFrozen : styles.statusOk]}
          >
            <Text
              style={[
                styles.statusText,
                { color: isCanceled ? colors.danger : card.frozen ? colors.info : colors.success },
              ]}
            >
              {isCanceled ? 'Canceled' : card.frozen ? 'Frozen' : 'Active'}
            </Text>
          </View>
        </View>

        {banner ? (
          <View style={[styles.banner, banner.tone === 'bad' && styles.bannerBad]}>
            <AppIcon
              name={banner.tone === 'bad' ? 'alertCircle' : 'checkCircle'}
              size={16}
              color={banner.tone === 'bad' ? colors.danger : colors.success}
              weight="fill"
            />
            <Text style={styles.bannerText}>{banner.text}</Text>
          </View>
        ) : null}

        {isCanceled ? (
          <View style={styles.canceledNote}>
            <Text style={styles.muted}>This card is canceled. Its settings can no longer be changed.</Text>
            <Pressable onPress={() => navigation.navigate('VirtualCardsScreen')} accessibilityRole="button">
              <Text style={styles.link}>Get a new card</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <SettingsGroup title="Security" style={styles.group}>
              <SettingsRow
                icon="snow"
                title="Freeze card"
                subtitle={card.frozen ? 'Payments are paused' : 'Pause payments while you look into something'}
                busy={busy === 'freeze'}
                toggle={{
                  value: card.frozen,
                  onChange: (value) => void setControl('freeze', value),
                  disabled: busy !== null }}
              />
              <SettingsRow
                icon="laptop"
                title="Online payments"
                subtitle="Shops, apps and subscriptions"
                busy={busy === 'online_enabled'}
                toggle={{
                  value: card.controls.online_enabled,
                  onChange: (value) => void setControl('online_enabled', value),
                  disabled: busy !== null }}
              />
              <SettingsRow
                icon="shieldHalf"
                title="Report lost or compromised"
                subtitle="Freeze, save your money and replace the card"
                onPress={() => openSheet('lost')}
              />
            </SettingsGroup>

            <SettingsGroup
              title="Limits"
              style={styles.group}
              footer="Caps are your own; payments above them are declined."
            >
              <SettingsRow
                icon="options"
                title="Spending caps"
                subtitle={limitsLine}
                onPress={() => openSheet('limits')}
              />
              {/* ZiiroPay sets card limits itself: nothing to raise here. */}
              {raw?.limit_upgrade_available === false ? null : (
                <SettingsRow
                  icon="rocket"
                title={upgradeStatus === 'approved' ? 'Card limit upgraded' : 'Raise card limit'}
                subtitle={
                  upgradeStatus === 'approved'
                    ? 'Your card is on the higher limit'
                    : upgradeStatus === 'pending'
                      ? 'In review with the card provider'
                      : upgradeStatus === 'failed'
                        ? upgradeReason || 'Not approved last time. Tap to try again'
                        : 'Verify your details for a higher limit'
                }
                right={
                  upgradeStatus === 'pending' ? (
                    <View style={[styles.tierPill, styles.tierPillWait]}>
                      <Text style={[styles.tierPillText, { color: isDark ? colors.warning : '#B45309' }]}>
                        In review
                      </Text>
                    </View>
                  ) : upgradeStatus === 'approved' ? (
                    <View style={[styles.tierPill, styles.tierPillOk]}>
                      <Text style={[styles.tierPillText, { color: colors.success }]}>Upgraded</Text>
                    </View>
                  ) : upgradeStatus === 'failed' ? (
                    <View style={[styles.tierPill, styles.tierPillBad]}>
                      <Text style={[styles.tierPillText, { color: colors.danger }]}>Not approved</Text>
                    </View>
                  ) : undefined
                }
                onPress={
                  upgradeStatus === 'approved' || upgradeStatus === 'pending' ? undefined : () => openSheet('upgrade')
                }
              />
              )}
            </SettingsGroup>

            <SettingsGroup title="Personalise" style={styles.group}>
              <SettingsRow icon="edit" title="Card name" value={settings.name} onPress={() => openSheet('rename')} />
              <SettingsRow
                icon="palette"
                title="Design"
                value={cardDesignLabel(settings.theme)}
                onPress={() => openSheet('design')}
              />
            </SettingsGroup>

            <SettingsGroup title="Notifications" style={styles.group}>
              <SettingsRow
                icon="bell"
                title="Every payment"
                subtitle="A notification each time the card is used"
                toggle={{
                  value: settings.spendAlerts,
                  onChange: (value) => void saveSettings({ spend_alerts: value }),
                  disabled: busy !== null }}
              />
              <SettingsRow
                icon="alertCircle"
                title="Declined payments"
                subtitle="Know right away when a payment fails"
                toggle={{
                  value: settings.declineAlerts,
                  onChange: (value) => void saveSettings({ decline_alerts: value }),
                  disabled: busy !== null }}
              />
            </SettingsGroup>

            <SettingsGroup title="Close card" style={styles.group}>
              <SettingsRow
                icon="trash"
                title="Cancel card"
                subtitle="Close this card for good"
                danger
                onPress={() => openSheet('cancel')}
              />
            </SettingsGroup>
          </>
        )}
      </ScrollView>

      <PinSheet
        visible={pinOpen}
        title={pinFor === 'cancel' ? 'Close this card' : 'Raise your card limit'}
        subtitle={
          pinFor === 'cancel'
            ? 'Anything left on the card goes back to your wallet. A closed card can’t be opened again.'
            : 'We send your verified details to the card provider. A missing date of birth or address will stop the request.'
        }
        icon={pinFor === 'cancel' ? 'lock' : 'rocket'}
        busy={busy === pinFor}
        error={pinError}
        onClose={() => (busy === pinFor ? undefined : setPinOpen(false))}
        onSubmit={(pin) => void (pinFor === 'cancel' ? closeCard(pin) : raiseLimit(pin))}
      />

      <CardSheet visible={sheet !== null} locked={busy !== null} onClose={() => setSheet(null)}>
        {sheet === 'rename' ? (
          <RenameSheet
            draft={nameDraft}
            onDraft={setNameDraft}
            current={settings.name}
            onSave={(name) => {
              setSheet(null);
              void saveSettings({ card_name: name }, 'Card name updated.');
            }}
          />
        ) : sheet === 'design' ? (
          <DesignSheet
            current={settings.theme}
            onPick={(design) => {
              setSheet(null);
              if (design.id !== settings.theme) {
                void saveSettings({ theme: design.id }, `Design changed to ${design.label}.`);
              }
            }}
          />
        ) : sheet === 'limits' ? (
          <CapsSheet
            daily={dailyDraft}
            monthly={monthlyDraft}
            onDaily={setDailyDraft}
            onMonthly={setMonthlyDraft}
            money={money}
            onSave={() => {
              setSheet(null);
              void saveSettings({ daily_limit: dailyDraft, monthly_limit: monthlyDraft }, 'Spending caps saved.');
            }}
          />
        ) : sheet === 'upgrade' ? (
          <UpgradeSheet
            standard={tierLine(tierLimits.standard, money)}
            upgraded={tierLine(tierLimits.upgraded, money)}
            lastFailure={upgradeStatus === 'failed' ? upgradeReason : undefined}
            checks={profileChecks}
            onFix={(where) => {
              setSheet(null);
              navigation.navigate(where === 'kyc' ? 'KycScreen' : 'ProfileInformationScreen');
            }}
            onContinue={() => {
              setSheet(null);
              setPinError(null);
              setPinFor('limit');
              setPinOpen(true);
            }}
          />
        ) : sheet === 'lost' ? (
          <LostCardSheet
            steps={lostSteps}
            busy={busy}
            onStep={(step) => {
              if (step === 'freeze') void setControl('freeze', true);
              else if (step === 'move') moveBalanceOff();
              else if (step === 'cancel') cancelCard();
              else {
                setSheet(null);
                navigation.navigate('VirtualCardsScreen');
              }
            }}
            onReport={() => {
              setSheet(null);
              navigation.navigate('NewTicketScreen', {
                subject: `Card ending ${card.last4} lost or compromised`,
                message: 'I think my card details were lost or used by someone else.' });
            }}
          />
        ) : sheet === 'cancel' ? (
          <CancelCardSheet
            last4={card.last4}
            canceled={canceled}
            balance={hasBalance ? money(card.balance) : undefined}
            understood={understood}
            onUnderstood={() => setUnderstood((value) => !value)}
            cancelling={busy === 'cancel'}
            onCancel={cancelCard}
            onMoveBalance={moveBalanceOff}
            onFreezeInstead={() => {
              setSheet(null);
              void setControl('freeze', true);
            }}
            onNewCard={() => {
              setSheet(null);
              navigation.navigate('VirtualCardsScreen');
            }}
            onBackToCards={goToCards}
          />
        ) : null}
      </CardSheet>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background },
    flex: {
      flex: 1 },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l },
    muted: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted },
    link: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary },
    cardRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6 },
    boltBadge: {
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accentSoft },
    tierPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.max },
    tierPillWait: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.14)' : '#FEF3C7' },
    tierPillOk: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8' },
    tierPillBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC' },
    tierPillText: {
      fontSize: 11,
      fontFamily: fonts.bold },
    cardName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text },
    status: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.max },
    statusOk: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8' },
    statusFrozen: {
      backgroundColor: isDark ? 'rgba(96,165,250,0.14)' : '#E3ECFF' },
    statusBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC' },
    statusText: {
      fontSize: 11,
      fontFamily: fonts.bold },
    banner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8' },
    bannerBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC' },
    bannerText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text },
    canceledNote: {
      marginTop: spacing.l,
      alignItems: 'center',
      gap: spacing.s },
    group: {
      marginTop: spacing.l } });
