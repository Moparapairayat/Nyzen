import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { CardFace } from '../../../components/ui/CardFace';
import {
  ActionButton,
  PageHeader,
  PinSheet,
  SettingsGroup,
  SettingsRow,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { haptics } from '../../../services/haptics';
import { extractApiErrorMessage, extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { newIdempotencyKey } from '../../../services/ui/idempotency';
import { refreshCardData, toCard } from './cardData';
import { cardDesignLabel, cardDesigns, faceForTheme, mapThemeFromApi } from './components/cardTheme';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type Sheet = 'rename' | 'design' | 'limits' | 'upgrade' | 'lost' | 'cancel' | null;
type Banner = { tone: 'ok' | 'bad'; text: string };

const NAME_LIMIT = 22;
const DAILY_CAPS: Array<number | null> = [null, 50, 100, 250, 500];
const MONTHLY_CAPS: Array<number | null> = [null, 500, 1000, 2500, 5000];

const numberOrNull = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

/** Everything you can change about one card: security, limits, how it looks, alerts, and closing it. */
export function CardSettingsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const cardId = String(route.params?.cardId ?? '').trim();

  const [sheet, setSheet] = useState<Sheet>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const idempotencyKeyRef = useRef(newIdempotencyKey('card-limit'));
  const [pinError, setPinError] = useState<string | null>(null);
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
    queryFn: () => userService.getVirtualCardDetails(cardId),
    enabled: Boolean(cardId),
  });
  const raw = cardQuery.data?.card ?? null;
  const card = raw ? toCard(raw) : null;
  const saved = (raw?.settings ?? raw?.meta?.settings ?? {}) as Record<string, any>;
  const settings = {
    name: String(local.card_name ?? card?.name ?? ''),
    theme: mapThemeFromApi(String(local.theme ?? card?.theme ?? '')),
    daily: 'daily_limit' in local ? local.daily_limit : numberOrNull(saved.daily_limit),
    monthly: 'monthly_limit' in local ? local.monthly_limit : numberOrNull(saved.monthly_limit),
    spendAlerts: local.spend_alerts ?? saved.spend_alerts !== false,
    declineAlerts: local.decline_alerts ?? saved.decline_alerts !== false,
  };
  const isCanceled = canceled || /cancel|terminat/.test(card?.status ?? '');

  // The limit upgrade: a verified profile sent to the card provider, who moves the card up a tier.
  const upgradedTier = /upgrad|premium|tier_?2|high/.test(String(raw?.limit_tier ?? '').toLowerCase());
  const upgradeStatus = upgradedTier
    ? 'approved'
    : upgradeSent
      ? 'pending'
      : String(raw?.upgrade_status ?? 'none').toLowerCase();
  const upgradeReason = String(raw?.upgrade_failure_reason ?? '').trim();
  const tierLimits = (raw?.limits ?? {}) as Record<string, any>;
  const user = (session?.user ?? {}) as Record<string, any>;
  const text = (value: unknown) => String(value ?? '').trim();
  const profileChecks: Array<{ key: string; label: string; value: string; ok: boolean; fix: 'profile' | 'kyc' }> = [
    {
      key: 'name',
      label: 'Full name',
      value: [text(user.firstname), text(user.lastname)].filter(Boolean).join(' ') || text(user.name),
      ok: Boolean(text(user.firstname) && text(user.lastname)) || text(user.name).includes(' '),
      fix: 'profile',
    },
    {
      key: 'dob',
      label: 'Date of birth',
      value: Number(user.kv) === 1 ? 'From your verified ID' : '',
      ok: Number(user.kv) === 1,
      fix: 'kyc',
    },
    {
      key: 'address',
      label: 'Home address',
      value: [text(user.address), text(user.city), text(user.zip)].filter(Boolean).join(', '),
      ok: Boolean(text(user.address) && text(user.city) && text(user.zip)),
      fix: 'profile',
    },
    {
      key: 'country',
      label: 'Country',
      value: text(user.country_name ?? user.country_code ?? user.country),
      ok: Boolean(text(user.country_code ?? user.country)),
      fix: 'profile',
    },
    {
      key: 'phone',
      label: 'Mobile number',
      value: text(user.mobile ?? user.phone),
      ok: Boolean(text(user.mobile ?? user.phone)),
      fix: 'profile',
    },
    { key: 'email', label: 'Email', value: text(user.email), ok: Boolean(text(user.email)), fix: 'profile' },
  ];
  const missing = profileChecks.filter((check) => !check.ok);
  const tierLine = (tier: 'standard' | 'upgraded') => {
    const limits = tierLimits?.[tier] ?? {};
    const spend = Number(limits.spend ?? limits.monthly_spend ?? limits.transaction ?? 0);
    const hold = Number(limits.balance ?? limits.max_balance ?? 0);
    return [
      spend > 0 ? `Spend up to ${formatCurrencyAmount(spend, (card?.currency ?? 'USD') as any)}` : '',
      hold > 0 ? `Hold up to ${formatCurrencyAmount(hold, (card?.currency ?? 'USD') as any)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };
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
      await userService.updateVirtualCardControls(card.cardId, { [key]: value });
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
      await userService.updateVirtualCardSettings(card.cardId, patch);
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
      await userService.upgradeVirtualCardLimit(card.cardId, { pin }, idempotencyKeyRef.current);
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
      returnTo: 'CardSettingsScreen',
    });
  };

  const cancelCard = async () => {
    if (!card) return;
    setBusy('cancel');
    try {
      await userService.cancelVirtualCard(card.cardId);
      haptics.success();
      setCanceled(true);
      refresh();
    } catch (error) {
      haptics.error();
      setSheet(null);
      setBanner({ tone: 'bad', text: extractCardApiErrorMessage(error, 'cancel') });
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
  const limitsLine =
    settings.daily || settings.monthly
      ? [
          settings.daily ? `${money(settings.daily)} a day` : '',
          settings.monthly ? `${money(settings.monthly)} a month` : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : 'No caps set';
  const lostSteps: Array<{ key: string; title: string; body: string; done: boolean; icon: AppIconName }> = [
    {
      key: 'freeze',
      title: 'Freeze the card',
      body: 'Stops every new payment straight away.',
      done: card.frozen || isCanceled,
      icon: 'snow',
    },
    {
      key: 'move',
      title: hasBalance ? `Move ${money(card.balance)} to your wallet` : 'Card balance is empty',
      body: 'Keeps your money safe before the card is closed.',
      done: !hasBalance,
      icon: 'incoming',
    },
    {
      key: 'cancel',
      title: 'Cancel the card',
      body: 'The card number stops working for good.',
      done: isCanceled,
      icon: 'closeCircle',
    },
    {
      key: 'new',
      title: 'Get a new card',
      body: 'A fresh number for your online shopping.',
      done: false,
      icon: 'card',
    },
  ];
  const nextLostStep = lostSteps.find((step) => !step.done)?.key;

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
                  <AppIcon name="lightning" size={11} color="#B45309" weight="fill" />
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
                  disabled: busy !== null,
                }}
              />
              <SettingsRow
                icon="laptop"
                title="Online payments"
                subtitle="Shops, apps and subscriptions"
                busy={busy === 'online_enabled'}
                toggle={{
                  value: card.controls.online_enabled,
                  onChange: (value) => void setControl('online_enabled', value),
                  disabled: busy !== null,
                }}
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
                  disabled: busy !== null,
                }}
              />
              <SettingsRow
                icon="alertCircle"
                title="Declined payments"
                subtitle="Know right away when a payment fails"
                toggle={{
                  value: settings.declineAlerts,
                  onChange: (value) => void saveSettings({ decline_alerts: value }),
                  disabled: busy !== null,
                }}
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
        title="Raise your card limit"
        subtitle="We send your verified details to the card provider. A missing date of birth or address will stop the request."
        icon="rocket"
        busy={busy === 'limit'}
        error={pinError}
        onClose={() => (busy === 'limit' ? undefined : setPinOpen(false))}
        onSubmit={(pin) => void raiseLimit(pin)}
      />

      <Modal
        visible={sheet !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => (busy ? undefined : setSheet(null))}
      >
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable
            style={styles.backdrop}
            onPress={() => (busy ? undefined : setSheet(null))}
            accessibilityLabel="Close"
          />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
            <View style={styles.sheetHandle} />

            {sheet === 'rename' ? (
              <>
                <Text style={styles.sheetTitle}>Card name</Text>
                <Text style={styles.sheetBody}>Only you see this name, to tell your cards apart.</Text>
                <TextInput
                  style={styles.input}
                  value={nameDraft}
                  onChangeText={setNameDraft}
                  maxLength={NAME_LIMIT}
                  autoFocus
                  placeholder="e.g. Subscriptions"
                  placeholderTextColor={colors.muted}
                  accessibilityLabel="Card name"
                />
                <Text style={styles.counter}>
                  {nameDraft.length}/{NAME_LIMIT}
                </Text>
                <ActionButton
                  label="Save"
                  disabled={!nameDraft.trim() || nameDraft.trim() === settings.name}
                  onPress={() => {
                    setSheet(null);
                    void saveSettings({ card_name: nameDraft.trim() }, 'Card name updated.');
                  }}
                />
              </>
            ) : sheet === 'design' ? (
              <>
                <Text style={styles.sheetTitle}>Design</Text>
                <Text style={styles.sheetBody}>How the card looks in the app. The card number stays the same.</Text>
                <View style={styles.designs}>
                  {cardDesigns.map((design) => {
                    const on = settings.theme === design.id;
                    const tileWidth = (Math.min(width, 480) - spacing.m * 2 - 8 - spacing.s * 2) / 3;
                    return (
                      <Pressable
                        key={design.id}
                        style={styles.design}
                        onPress={() => {
                          setSheet(null);
                          if (!on) void saveSettings({ theme: design.id }, `Design changed to ${design.label}.`);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <View style={[styles.designFrame, on && styles.designFrameOn]}>
                          <CardFace
                            width={tileWidth}
                            height={Math.round(tileWidth * 0.63)}
                            face={design.face}
                            compact
                          />
                        </View>
                        <Text style={[styles.designLabel, on && styles.designLabelOn]}>{design.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : sheet === 'limits' ? (
              <>
                <Text style={styles.sheetTitle}>Spending caps</Text>
                <Text style={styles.sheetBody}>Set your own ceiling. Payments that would go over it are declined.</Text>
                {[
                  { label: 'Each day', caps: DAILY_CAPS, value: dailyDraft, set: setDailyDraft },
                  { label: 'Each month', caps: MONTHLY_CAPS, value: monthlyDraft, set: setMonthlyDraft },
                ].map((row) => (
                  <View key={row.label}>
                    <Text style={styles.capLabel}>{row.label}</Text>
                    <View style={styles.caps}>
                      {row.caps.map((cap) => {
                        const on = row.value === cap;
                        return (
                          <Pressable
                            key={String(cap)}
                            style={[styles.cap, on && styles.capOn]}
                            onPress={() => {
                              haptics.select();
                              row.set(cap);
                            }}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: on }}
                          >
                            <Text style={[styles.capText, on && styles.capTextOn]}>
                              {cap === null ? 'No cap' : money(cap).replace(/\.00$/, '')}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
                <View style={styles.sheetAction}>
                  <ActionButton
                    label="Save caps"
                    onPress={() => {
                      setSheet(null);
                      void saveSettings(
                        { daily_limit: dailyDraft, monthly_limit: monthlyDraft },
                        'Spending caps saved.',
                      );
                    }}
                  />
                </View>
              </>
            ) : sheet === 'upgrade' ? (
              <>
                <Text style={styles.sheetTitle}>Raise your card limit</Text>
                <Text style={styles.sheetBody}>
                  The card provider checks your details once, then moves this card to a higher limit.
                </Text>
                <View style={styles.tiers}>
                  <View style={styles.tier}>
                    <Text style={styles.tierName}>Standard</Text>
                    <Text style={styles.tierBody}>{tierLine('standard') || 'Everyday limit'}</Text>
                  </View>
                  <AppIcon name="arrowRight" size={16} color={colors.muted} weight="bold" />
                  <View style={[styles.tier, styles.tierUp]}>
                    <View style={styles.nameRow}>
                      <AppIcon name="lightning" size={13} color={colors.primary} weight="fill" />
                      <Text style={[styles.tierName, { color: colors.primary }]}>Upgraded</Text>
                    </View>
                    <Text style={styles.tierBody}>
                      {tierLine('upgraded') || 'Spend more and hold a bigger balance'}
                    </Text>
                  </View>
                </View>
                {upgradeStatus === 'failed' && upgradeReason ? (
                  <View style={[styles.banner, styles.bannerBad, styles.sheetBanner]}>
                    <AppIcon name="alertCircle" size={16} color={colors.danger} weight="fill" />
                    <Text style={styles.bannerText}>Last time: {upgradeReason}</Text>
                  </View>
                ) : null}
                <Text style={styles.capLabel}>We'll share these with the card provider</Text>
                <View style={styles.checks}>
                  {profileChecks.map((check) => (
                    <View key={check.key} style={styles.check}>
                      <AppIcon
                        name={check.ok ? 'checkCircle' : 'closeCircle'}
                        size={18}
                        color={check.ok ? colors.success : colors.danger}
                        weight="fill"
                      />
                      <Text style={styles.checkLabel}>{check.label}</Text>
                      <Text style={[styles.checkValue, !check.ok && styles.checkMissing]} numberOfLines={1}>
                        {check.ok ? check.value : 'Missing'}
                      </Text>
                    </View>
                  ))}
                </View>
                <View style={styles.sheetAction}>
                  {missing.length ? (
                    <ActionButton
                      label={
                        missing.some((check) => check.fix === 'kyc') && missing.length === 1
                          ? 'Verify your identity'
                          : 'Complete your profile'
                      }
                      onPress={() => {
                        setSheet(null);
                        navigation.navigate(
                          missing.every((check) => check.fix === 'kyc') ? 'KycScreen' : 'ProfileInformationScreen',
                        );
                      }}
                    />
                  ) : (
                    <ActionButton
                      label="Continue"
                      onPress={() => {
                        setSheet(null);
                        setPinError(null);
                        setPinOpen(true);
                      }}
                    />
                  )}
                </View>
                {missing.length ? (
                  <Text style={[styles.muted, styles.centerText]}>
                    {missing.length === 1 ? '1 detail is' : `${missing.length} details are`} missing. The provider turns
                    requests down without them.
                  </Text>
                ) : null}
              </>
            ) : sheet === 'lost' ? (
              <>
                <Text style={styles.sheetTitle}>Lost or compromised card</Text>
                <Text style={styles.sheetBody}>Work through these in order. It only takes a minute.</Text>
                {lostSteps.map((step, index) => {
                  const current = step.key === nextLostStep;
                  return (
                    <View key={step.key} style={styles.lostRow}>
                      <View style={[styles.lostDot, step.done && styles.lostDotDone, current && styles.lostDotNow]}>
                        {step.done ? (
                          <AppIcon name="check" size={13} color="#FFFFFF" weight="bold" />
                        ) : (
                          <Text style={[styles.lostNumber, current && styles.lostNumberNow]}>{index + 1}</Text>
                        )}
                      </View>
                      <View style={styles.flex}>
                        <Text style={[styles.lostTitle, step.done && styles.lostTitleDone]}>{step.title}</Text>
                        <Text style={styles.muted}>{step.body}</Text>
                      </View>
                      {current ? (
                        <Pressable
                          style={[styles.lostButton, step.key === 'cancel' && styles.lostButtonDanger]}
                          disabled={busy !== null}
                          onPress={() => {
                            if (step.key === 'freeze') void setControl('freeze', true);
                            else if (step.key === 'move') moveBalanceOff();
                            else if (step.key === 'cancel') void cancelCard();
                            else {
                              setSheet(null);
                              navigation.navigate('VirtualCardsScreen');
                            }
                          }}
                          accessibilityRole="button"
                        >
                          {busy === 'freeze' || busy === 'cancel' ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Text style={styles.lostButtonText}>
                              {step.key === 'freeze'
                                ? 'Freeze'
                                : step.key === 'move'
                                  ? 'Move'
                                  : step.key === 'cancel'
                                    ? 'Cancel'
                                    : 'Start'}
                            </Text>
                          )}
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
                <Pressable
                  style={styles.help}
                  onPress={() => {
                    setSheet(null);
                    navigation.navigate('NewTicketScreen', {
                      subject: `Card ending ${card.last4} lost or compromised`,
                      message: 'I think my card details were lost or used by someone else.',
                    });
                  }}
                  accessibilityRole="button"
                >
                  <AppIcon name="headset" size={15} color={colors.primary} />
                  <Text style={styles.link}>See a payment you don't recognise? Tell us</Text>
                </Pressable>
              </>
            ) : sheet === 'cancel' ? (
              canceled ? (
                <View style={styles.doneWrap}>
                  <View style={styles.doneIcon}>
                    <AppIcon name="check" size={30} color="#FFFFFF" weight="bold" />
                  </View>
                  <Text style={styles.sheetTitle}>Card canceled</Text>
                  <Text style={[styles.sheetBody, styles.centerText]}>
                    The card ending {card.last4} no longer works. Subscriptions on it will fail from now on.
                  </Text>
                  <View style={styles.sheetAction}>
                    <ActionButton
                      label="Get a new card"
                      onPress={() => {
                        setSheet(null);
                        navigation.navigate('VirtualCardsScreen');
                      }}
                    />
                  </View>
                  <Pressable style={styles.secondary} onPress={goToCards} accessibilityRole="button">
                    <Text style={styles.link}>Back to cards</Text>
                  </Pressable>
                </View>
              ) : hasBalance ? (
                <>
                  <Text style={styles.sheetTitle}>Move your money first</Text>
                  <Text style={styles.sheetBody}>
                    This card still holds {money(card.balance)}. Move it to your wallet, then come back to cancel the
                    card.
                  </Text>
                  <View style={styles.sheetAction}>
                    <ActionButton label={`Move ${money(card.balance)} to wallet`} onPress={moveBalanceOff} />
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.sheetTitle}>Cancel this card?</Text>
                  <Text style={styles.sheetBody}>
                    The card ending {card.last4} will stop working for good. Subscriptions and saved payments on it will
                    fail. This can't be undone.
                  </Text>
                  <Pressable
                    style={styles.confirm}
                    onPress={() => {
                      haptics.select();
                      setUnderstood((value) => !value);
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: understood }}
                  >
                    <View style={[styles.checkbox, understood && styles.checkboxOn]}>
                      {understood ? <AppIcon name="check" size={13} color="#FFFFFF" weight="bold" /> : null}
                    </View>
                    <Text style={styles.confirmText}>I understand this card can't be used again.</Text>
                  </Pressable>
                  <View style={styles.sheetAction}>
                    <ActionButton
                      label="Cancel card"
                      tone="danger"
                      loading={busy === 'cancel'}
                      disabled={!understood}
                      onPress={() => void cancelCard()}
                    />
                  </View>
                  <Pressable
                    style={styles.secondary}
                    onPress={() => {
                      setSheet(null);
                      void setControl('freeze', true);
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={styles.link}>Just freeze it for now</Text>
                  </Pressable>
                </>
              )
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
    },
    centerText: {
      textAlign: 'center',
    },
    muted: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    link: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    cardRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    boltBadge: {
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#FEF3C7',
    },
    tierPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.max,
    },
    tierPillWait: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.14)' : '#FEF3C7',
    },
    tierPillOk: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    tierPillBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC',
    },
    tierPillText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    tiers: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    tier: {
      flex: 1,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    tierUp: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    tierName: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    tierBody: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetBanner: {
      marginTop: spacing.m,
    },
    checks: {
      paddingHorizontal: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
    },
    check: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: 9,
    },
    checkLabel: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    checkValue: {
      flex: 1,
      textAlign: 'right',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    checkMissing: {
      color: colors.danger,
      fontFamily: fonts.bold,
    },
    cardName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    status: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.max,
    },
    statusOk: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    statusFrozen: {
      backgroundColor: isDark ? 'rgba(96,165,250,0.14)' : '#E3ECFF',
    },
    statusBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC',
    },
    statusText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    banner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8',
    },
    bannerBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    bannerText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    canceledNote: {
      marginTop: spacing.l,
      alignItems: 'center',
      gap: spacing.s,
    },
    group: {
      marginTop: spacing.l,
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
    sheetTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBody: {
      marginTop: spacing.xs,
      marginBottom: spacing.m,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetAction: {
      marginTop: spacing.m,
      alignSelf: 'stretch',
    },
    secondary: {
      alignSelf: 'center',
      paddingVertical: spacing.s + 4,
    },
    input: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
      fontSize: 16,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    counter: {
      marginTop: 4,
      marginBottom: spacing.m,
      alignSelf: 'flex-end',
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    designs: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    design: {
      alignItems: 'center',
    },
    designFrame: {
      padding: 3,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    designFrameOn: {
      borderColor: colors.primary,
    },
    designLabel: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    designLabelOn: {
      color: colors.primary,
    },
    capLabel: {
      marginTop: spacing.s,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    caps: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    cap: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.max,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    capOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    capText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    capTextOn: {
      color: colors.primary,
    },
    lostRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    lostDot: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
    },
    lostDotDone: {
      borderColor: colors.success,
      backgroundColor: colors.success,
    },
    lostDotNow: {
      borderColor: colors.primary,
    },
    lostNumber: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    lostNumberNow: {
      color: colors.primary,
    },
    lostTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    lostTitleDone: {
      color: colors.muted,
      textDecorationLine: 'line-through',
    },
    lostButton: {
      minWidth: 70,
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    lostButtonDanger: {
      backgroundColor: colors.danger,
    },
    lostButtonText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    help: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: spacing.s,
    },
    confirm: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
    },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
    },
    checkboxOn: {
      borderColor: colors.danger,
      backgroundColor: colors.danger,
    },
    confirmText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    doneWrap: {
      alignItems: 'center',
    },
    doneIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      marginBottom: spacing.m,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.success,
    },
  });
