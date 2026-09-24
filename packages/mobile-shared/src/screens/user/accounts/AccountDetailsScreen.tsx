import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../auth/AuthProvider';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { ActionButton, PageHeader, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { type AccountDetailsReply } from '../../../services/ui/accountDetails';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { ACCOUNT_FIELDS, CURRENCY_NAMES, flagForCurrency } from './accountKit';
import { GetPaidGuide } from './GetPaidGuide';
import { PayersSection } from './PayersSection';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const BENEFITS: Array<{ icon: AppIconName; title: string; body: string }> = [
  { icon: 'briefcase', title: 'Get paid like a local', body: 'Employers and clients abroad pay you by bank transfer.' },
  { icon: 'lightning', title: 'Lands in your balance', body: 'Money arrives straight in your NyZen wallet.' },
  { icon: 'shieldCheck', title: 'In your own name', body: 'The account is issued to you, not shared.' },
];

const PURPOSES: Array<{ key: string; icon: AppIconName; label: string }> = [
  { key: 'freelancing', icon: 'laptop', label: 'Freelancing' },
  { key: 'salary', icon: 'briefcase', label: 'Salary' },
  { key: 'business', icon: 'store', label: 'Business' },
  { key: 'other', icon: 'moreCircle', label: 'Other' },
];

const VOLUMES: Array<{ key: string; label: string }> = [
  { key: '0-1000', label: 'Up to $1k' },
  { key: '1000-5000', label: '$1k – $5k' },
  { key: '5000+', label: 'Over $5k' },
];

const formatDay = (value: unknown) => {
  const date = value ? new Date(String(value)) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/**
 * The bank details someone abroad uses to pay you in a currency: shown and copyable once issued,
 * and a way to ask for them until then.
 */
export function AccountDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const code = String(route.params?.code ?? 'USD').toUpperCase();
  const fields = ACCOUNT_FIELDS[code];
  const [copied, setCopied] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const user = session?.user as any;
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [purpose, setPurpose] = useState('');
  const [volume, setVolume] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [payingDue, setPayingDue] = useState(false);

  const kv = Number(user?.kv ?? 0);
  const kyc: 'ok' | 'pending' | 'required' = kv === 1 ? 'ok' : kv === 2 ? 'pending' : 'required';
  const holderName =
    String(user?.name ?? '').trim() || [user?.firstname, user?.lastname].filter(Boolean).join(' ').trim();
  const holderAddress = [user?.address, user?.city, user?.state, user?.zip, user?.country_name ?? user?.country]
    .map((part: unknown) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(', ');

  const detailsQuery = useQuery({
    queryKey: ['account-details', code],
    queryFn: () => userService.getAccountDetails(code),
    enabled: Boolean(fields),
    retry: false,
  });
  const payload = detailsQuery.data?.account_details ?? null;
  const status = String(detailsQuery.data?.status ?? payload?.status ?? '').toLowerCase();
  const issued = Boolean(payload && fields?.some((field) => String(payload[field.key] ?? '').trim()));
  const rejected = !issued && /reject|declin|denied/.test(status);
  const pending = !issued && !rejected && /pend|review|request|submit|process/.test(status);
  const underReview = /review|process/.test(status);
  const requestedAt = formatDay(detailsQuery.data?.requested_at ?? payload?.requested_at);
  const reply = detailsQuery.data as AccountDetailsReply | undefined;
  const unsupported = status === 'unsupported';
  const pricing = reply?.pricing ?? null;
  const billing = reply?.billing ?? null;
  const billingDue = issued && (status === 'payment_due' || status === 'suspended');
  const eligibility = reply?.eligibility ?? null;
  const eligibilityBlock =
    kyc === 'ok' && eligibility && eligibility.can_open === false ? String(eligibility.message ?? '').trim() : '';
  const money = (value: number) => formatCurrencyAmount(value, code as any);
  const rejectionReason = String(detailsQuery.data?.rejection_reason ?? '').trim();

  const openRequest = () => {
    haptics.select();
    setNotice(null);
    setConfirmed(false);
    setStep(1);
  };

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (key: string, value: string) => {
    await Clipboard.setStringAsync(value).catch(() => undefined);
    haptics.select();
    setCopied(key);
  };

  const shareAll = async () => {
    if (!payload || !fields) return;
    const lines = fields
      .map((field) => [field.label, String(payload[field.key] ?? '').trim()] as const)
      .filter(([, value]) => value)
      .map(([label, value]) => `${label}: ${value}`);
    await Share.share({
      title: `My ${code} account details`,
      message: [`My ${code} account details`, ...lines].join('\n'),
    });
  };

  const request = async () => {
    setRequesting(true);
    setNotice(null);
    try {
      const response = await userService.requestAccountDetails(code, {
        purpose,
        monthly_volume: volume,
        full_name: holderName || undefined,
        address: holderAddress || undefined,
      });
      haptics.success();
      setStep(0);
      // Show the new account straight away; the full record follows from the server.
      queryClient.setQueryData(['account-details', code], { ...reply, ...response, pricing, eligibility });
      setNotice({
        tone: 'ok',
        text: response?.account_details
          ? `Your ${code} account is ready. Share the details below to get paid.`
          : "Request received. We'll notify you as soon as your details are ready.",
      });
      void queryClient.invalidateQueries({ queryKey: ['account-details', code] });
      void queryClient.invalidateQueries({ queryKey: ['bank-accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
    } catch (error) {
      haptics.error();
      setStep(0);
      setNotice({
        tone: 'bad',
        text: extractApiErrorMessage(error, 'Could not send the request right now. Please try again.'),
      });
    } finally {
      setRequesting(false);
    }
  };

  const payDue = async () => {
    if (!reply?.account_id) return;
    setPayingDue(true);
    setNotice(null);
    try {
      await userService.payDueBankAccount(reply.account_id);
      haptics.success();
      setNotice({ tone: 'ok', text: 'Paid. Your account is back to normal.' });
      await queryClient.invalidateQueries({ queryKey: ['account-details', code] });
      void queryClient.invalidateQueries({ queryKey: ['bank-accounts'] });
    } catch (error) {
      haptics.error();
      setNotice({
        tone: 'bad',
        text: extractApiErrorMessage(error, 'Could not take the payment. Add money and try again.'),
      });
    } finally {
      setPayingDue(false);
    }
  };

  if (!fields) {
    // Taka is paid in through a local bank account rather than issued details.
    return (
      <SafeAreaView style={styles.safe}>
        <PageHeader title={`${code} details`} onBack={() => navigation.goBack()} />
        <View style={styles.localWrap}>
          <View style={styles.flagCircle}>
            <Text style={styles.flag}>{flagForCurrency(code)}</Text>
          </View>
          <Text style={styles.title}>Get paid in {CURRENCY_NAMES[code] ?? code}</Text>
          <Text style={styles.body}>
            Share your ZenTag or QR with anyone on NyZen, or open a local bank account to receive transfers.
          </Text>
          <View style={styles.localActions}>
            <ActionButton label="Show my QR" onPress={() => navigation.navigate('MyQrCodeScreen')} />
            <Pressable style={styles.secondary} onPress={() => navigation.navigate('BankAccountListScreen')}>
              <Text style={styles.secondaryText}>Bank accounts</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title={`${code} account details`} onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.flagCircle}>
            <Text style={styles.flag}>{flagForCurrency(code)}</Text>
          </View>
          <Text style={styles.title}>
            {issued
              ? `Your ${code} account`
              : unsupported
                ? `${code} account details are coming`
                : `Get your own ${code} account details`}
          </Text>
          <Text style={styles.body}>
            {issued
              ? `Share these with anyone who pays you in ${CURRENCY_NAMES[code]}. Money lands in your ${code} balance.`
              : unsupported
                ? `We're working on ${CURRENCY_NAMES[code] ?? code} accounts. Until then, USD and GBP details work for payers abroad.`
                : `A ${CURRENCY_NAMES[code]} account in your name, so people can pay you by bank transfer.`}
          </Text>
          {unsupported ? (
            <View style={styles.pendingPill}>
              <AppIcon name="clock" size={13} color={isDark ? colors.warning : '#B45309'} weight="fill" />
              <Text style={styles.pendingText}>Coming soon</Text>
            </View>
          ) : null}
          {pending ? (
            <View style={styles.pendingPill}>
              <AppIcon name="clock" size={13} color={isDark ? colors.warning : '#B45309'} weight="fill" />
              <Text style={styles.pendingText}>{underReview ? 'Under review' : 'Requested · being set up'}</Text>
            </View>
          ) : null}
        </View>

        {pending ? (
          <View style={styles.timeline}>
            {[
              { title: 'Request submitted', body: requestedAt || 'We have your request', state: 'done' },
              {
                title: 'Under review',
                body: underReview ? 'Our team is checking your request' : 'Usually within 1–2 working days',
                state: 'active',
              },
              { title: 'Details ready', body: "We'll send you a notification", state: 'todo' },
            ].map((item, index, list) => (
              <View key={item.title} style={styles.stepRow}>
                <View style={styles.stepRail}>
                  <View
                    style={[
                      styles.stepDot,
                      item.state === 'done' && styles.stepDotDone,
                      item.state === 'active' && styles.stepDotActive,
                    ]}
                  >
                    {item.state === 'done' ? (
                      <AppIcon name="check" size={12} color="#FFFFFF" weight="bold" />
                    ) : item.state === 'active' ? (
                      <View style={styles.stepPulse} />
                    ) : null}
                  </View>
                  {index < list.length - 1 ? (
                    <View style={[styles.stepLine, item.state === 'done' && styles.stepLineDone]} />
                  ) : null}
                </View>
                <View style={styles.stepText}>
                  <Text style={[styles.stepTitle, item.state === 'todo' && styles.stepTitleTodo]}>{item.title}</Text>
                  <Text style={styles.stepBody}>{item.body}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {rejected ? (
          <View style={styles.rejected}>
            <View style={styles.rejectedHead}>
              <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
              <Text style={styles.rejectedTitle}>We couldn't issue your details</Text>
            </View>
            <Text style={styles.rejectedBody}>
              {rejectionReason || 'Your last request was not approved. Check your profile details and try again.'}
            </Text>
            <Pressable
              onPress={() =>
                navigation.navigate('NewTicketScreen', {
                  subject: `${code} account details request`,
                  message: rejectionReason ? `My request was declined: ${rejectionReason}` : '',
                })
              }
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.rejectedLink}>Contact support</Text>
            </Pressable>
          </View>
        ) : null}

        {!issued && !pending && kyc !== 'ok' ? (
          <View style={styles.kycCard}>
            <View style={styles.benefitIcon}>
              <AppIcon name="shieldCheck" size={18} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.benefitTitle}>
                {kyc === 'pending' ? 'Identity check in progress' : 'Verify your identity first'}
              </Text>
              <Text style={styles.benefitBody}>
                {kyc === 'pending'
                  ? 'You can request account details as soon as your identity is verified.'
                  : 'Account details are issued in your name, so we need to verify who you are.'}
              </Text>
            </View>
          </View>
        ) : null}

        {detailsQuery.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <View style={styles.card}>
            {fields.map((field, index) => {
              const value = issued ? String(payload?.[field.key] ?? '').trim() : '';
              if (issued && !value) return null;
              return (
                <View key={field.key} style={[styles.row, index > 0 && styles.rowDivider]}>
                  <View style={styles.rowText}>
                    <Text style={styles.rowLabel}>{field.label}</Text>
                    {issued ? (
                      <Text style={styles.rowValue} selectable>
                        {value}
                      </Text>
                    ) : (
                      <View style={styles.placeholder} />
                    )}
                  </View>
                  {issued ? (
                    <Pressable
                      style={styles.copy}
                      onPress={() => void copy(field.key, value)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Copy ${field.label}`}
                    >
                      <AppIcon
                        name={copied === field.key ? 'check' : 'copy'}
                        size={16}
                        color={copied === field.key ? colors.success : colors.primary}
                      />
                    </Pressable>
                  ) : (
                    <AppIcon name="lock" size={14} color={colors.muted} />
                  )}
                </View>
              );
            })}
          </View>
        )}

        {billingDue && billing ? (
          <View style={[styles.billing, status === 'suspended' && styles.billingBad]}>
            <View style={styles.rejectedHead}>
              <AppIcon
                name={status === 'suspended' ? 'pause' : 'warning'}
                size={18}
                color={status === 'suspended' ? colors.danger : isDark ? colors.warning : '#B45309'}
                weight="fill"
              />
              <Text style={styles.rejectedTitle}>
                {status === 'suspended' ? 'Account paused' : 'Monthly fee is due'}
              </Text>
            </View>
            <Text style={styles.rejectedBody}>
              {status === 'suspended'
                ? `Payers can't send money here until the ${money(billing.payment_due_amount)} fee is paid${
                    billing.closure_date ? `. The account closes on ${formatDay(billing.closure_date)}` : ''
                  }.`
                : `Pay ${money(billing.payment_due_amount)} ${
                    billing.grace_expires_at ? `before ${formatDay(billing.grace_expires_at)} ` : ''
                  }to keep receiving money.`}
            </Text>
            <Pressable
              style={styles.billingButton}
              onPress={() => void payDue()}
              disabled={payingDue}
              accessibilityRole="button"
            >
              <Text style={styles.billingButtonText}>
                {payingDue ? 'Paying…' : `Pay ${money(billing.payment_due_amount)} now`}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {!issued && !unsupported && pricing ? (
          <View style={styles.pricing}>
            <View style={styles.priceItem}>
              <Text style={styles.priceValue}>{pricing.setup_fee > 0 ? money(pricing.setup_fee) : 'Free'}</Text>
              <Text style={styles.priceLabel}>To open</Text>
            </View>
            <View style={styles.priceDivider} />
            <View style={styles.priceItem}>
              <Text style={styles.priceValue}>{pricing.monthly_fee > 0 ? money(pricing.monthly_fee) : 'Free'}</Text>
              <Text style={styles.priceLabel}>Each month</Text>
            </View>
            {pricing.transfer_fee_label ? (
              <>
                <View style={styles.priceDivider} />
                <View style={styles.priceItem}>
                  <Text style={styles.priceValue}>{pricing.transfer_fee_label}</Text>
                  <Text style={styles.priceLabel}>Per transfer</Text>
                </View>
              </>
            ) : null}
          </View>
        ) : null}

        {eligibilityBlock && !issued && !pending ? (
          <View style={styles.kycCard}>
            <View style={styles.benefitIcon}>
              <AppIcon name="info" size={18} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.benefitTitle}>One more step</Text>
              <Text style={styles.benefitBody}>{eligibilityBlock}</Text>
            </View>
          </View>
        ) : null}

        {!issued && !unsupported ? (
          <View style={styles.benefits}>
            {BENEFITS.map((item) => (
              <View key={item.title} style={styles.benefit}>
                <View style={styles.benefitIcon}>
                  <AppIcon name={item.icon} size={18} color={colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.benefitTitle}>{item.title}</Text>
                  <Text style={styles.benefitBody}>{item.body}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : unsupported ? null : (
          <>
            <Text style={styles.note}>
              Only share these with people you trust to pay you. NyZen will never ask you to send money to these
              details.
            </Text>
            <PayersSection code={code} />
            {payload ? <GetPaidGuide code={code} details={payload} /> : null}
          </>
        )}

        {notice ? (
          <View style={[styles.notice, notice.tone === 'bad' && styles.noticeBad]}>
            <AppIcon
              name={notice.tone === 'bad' ? 'alertCircle' : 'checkCircle'}
              size={16}
              color={notice.tone === 'bad' ? colors.danger : colors.success}
              weight="fill"
            />
            <Text style={styles.noticeText}>{notice.text}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {issued ? (
          <ActionButton label="Share all details" onPress={() => void shareAll()} />
        ) : unsupported ? (
          <ActionButton label="Coming soon" disabled onPress={() => undefined} />
        ) : pending ? (
          <ActionButton label="Request sent · we'll notify you" disabled onPress={() => undefined} />
        ) : kyc === 'required' ? (
          <ActionButton label="Verify your identity" onPress={() => navigation.navigate('KycScreen')} />
        ) : kyc === 'pending' ? (
          <ActionButton label="Waiting for identity check" disabled onPress={() => undefined} />
        ) : eligibilityBlock ? (
          <ActionButton label="Complete your profile" onPress={() => navigation.navigate('ProfileInformationScreen')} />
        ) : (
          <ActionButton
            label={rejected ? 'Try again' : `Get ${code} account details`}
            loading={detailsQuery.isLoading}
            onPress={openRequest}
          />
        )}
      </View>

      <Modal
        visible={step !== 0}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => (requesting ? undefined : setStep(0))}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.backdrop}
            onPress={() => (requesting ? undefined : setStep(0))}
            accessibilityLabel="Close"
          />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetSteps}>
              <View style={[styles.sheetStepBar, styles.sheetStepBarOn]} />
              <View style={[styles.sheetStepBar, step === 2 && styles.sheetStepBarOn]} />
            </View>
            <Text style={styles.sheetEyebrow}>Step {step} of 2</Text>

            {step === 1 ? (
              <>
                <Text style={styles.sheetTitle}>What will you use it for?</Text>
                <View style={styles.purposeGrid}>
                  {PURPOSES.map((item) => {
                    const on = purpose === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        style={[styles.purpose, on && styles.purposeOn]}
                        onPress={() => {
                          haptics.select();
                          setPurpose(item.key);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <AppIcon name={item.icon} size={20} color={on ? colors.primary : colors.muted} />
                        <Text style={[styles.purposeText, on && styles.purposeTextOn]}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.sheetLabel}>How much do you expect to receive each month?</Text>
                <View style={styles.volumeRow}>
                  {VOLUMES.map((item) => {
                    const on = volume === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        style={[styles.volume, on && styles.purposeOn]}
                        onPress={() => {
                          haptics.select();
                          setVolume(item.key);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={[styles.purposeText, on && styles.purposeTextOn]}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={styles.sheetAction}>
                  <ActionButton label="Continue" disabled={!purpose || !volume} onPress={() => setStep(2)} />
                </View>
              </>
            ) : (
              <>
                <Text style={styles.sheetTitle}>Check your details</Text>
                <Text style={styles.sheetBody}>Your {code} account will be opened in this name.</Text>
                <View style={styles.reviewCard}>
                  <View style={styles.reviewRow}>
                    <Text style={styles.rowLabel}>Account holder</Text>
                    <Text style={styles.reviewValue}>{holderName || 'Not set'}</Text>
                  </View>
                  <View style={[styles.reviewRow, styles.rowDivider]}>
                    <Text style={styles.rowLabel}>Address</Text>
                    <Text style={[styles.reviewValue, !holderAddress && styles.reviewMissing]}>
                      {holderAddress || 'Add your address to continue'}
                    </Text>
                  </View>
                  <View style={[styles.reviewRow, styles.rowDivider]}>
                    <Text style={styles.rowLabel}>Used for</Text>
                    <Text style={styles.reviewValue}>
                      {PURPOSES.find((item) => item.key === purpose)?.label} ·{' '}
                      {VOLUMES.find((item) => item.key === volume)?.label} a month
                    </Text>
                  </View>
                  {pricing ? (
                    <View style={[styles.reviewRow, styles.rowDivider]}>
                      <Text style={styles.rowLabel}>Fees</Text>
                      <Text style={styles.reviewValue}>
                        {pricing.setup_fee > 0 ? `${money(pricing.setup_fee)} now` : 'Free to open'}
                        {pricing.monthly_fee > 0 ? ` · ${money(pricing.monthly_fee)} a month` : ''}
                      </Text>
                      {pricing.setup_fee > 0 ? (
                        <Text style={styles.feeHint}>Taken from your {code} balance when the account opens.</Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => {
                    setStep(0);
                    navigation.navigate('ProfileInformationScreen');
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={styles.editLink}>Something wrong? Edit profile</Text>
                </Pressable>
                <Pressable
                  style={styles.confirm}
                  onPress={() => {
                    haptics.select();
                    setConfirmed((value) => !value);
                  }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: confirmed }}
                >
                  <View style={[styles.checkbox, confirmed && styles.checkboxOn]}>
                    {confirmed ? <AppIcon name="check" size={13} color="#FFFFFF" weight="bold" /> : null}
                  </View>
                  <Text style={styles.confirmText}>
                    I confirm these details are correct and belong to me
                    {pricing && (pricing.setup_fee > 0 || pricing.monthly_fee > 0) ? ', and I agree to the fees' : ''}.
                  </Text>
                </Pressable>
                <View style={styles.sheetButtons}>
                  <Pressable
                    style={styles.backButton}
                    onPress={() => setStep(1)}
                    disabled={requesting}
                    accessibilityRole="button"
                  >
                    <Text style={styles.secondaryText}>Back</Text>
                  </Pressable>
                  <View style={styles.rowText}>
                    <ActionButton
                      label={
                        pricing && pricing.setup_fee > 0 ? `Open account · ${money(pricing.setup_fee)}` : 'Open account'
                      }
                      loading={requesting}
                      disabled={!confirmed || !holderName || !holderAddress}
                      onPress={() => void request()}
                    />
                  </View>
                </View>
              </>
            )}
          </View>
        </View>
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
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.m,
      paddingBottom: spacing.l,
    },
    flagCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    flag: {
      fontSize: 34,
    },
    title: {
      marginTop: spacing.m,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    body: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    pendingPill: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: isDark ? 'rgba(251,191,36,0.16)' : '#FEF3C7',
    },
    pendingText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: isDark ? colors.warning : '#B45309',
    },
    loading: {
      paddingVertical: spacing.xl,
      alignItems: 'center',
    },
    card: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s + 6,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowText: {
      flex: 1,
    },
    rowLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    placeholder: {
      marginTop: 6,
      width: '55%',
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.surfaceAlt,
    },
    copy: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    benefits: {
      marginTop: spacing.l,
      gap: spacing.m,
    },
    benefit: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    benefitIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    benefitTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    benefitBody: {
      marginTop: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    note: {
      marginTop: spacing.m,
      marginHorizontal: spacing.xs,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    notice: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8',
    },
    noticeBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    noticeText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
    localWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
    },
    localActions: {
      alignSelf: 'stretch',
      marginTop: spacing.l,
    },
    secondary: {
      alignSelf: 'center',
      paddingVertical: spacing.s + 4,
    },
    secondaryText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    billing: {
      marginBottom: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FFF6E0',
    },
    billingBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    billingButton: {
      marginTop: spacing.s + 4,
      alignSelf: 'flex-start',
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    billingButtonText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    pricing: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    priceItem: {
      flex: 1,
      alignItems: 'center',
    },
    priceDivider: {
      width: 1,
      height: 28,
      backgroundColor: colors.borderLight,
    },
    priceValue: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    priceLabel: {
      marginTop: 2,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    feeHint: {
      marginTop: 3,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    timeline: {
      marginBottom: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    stepRow: {
      flexDirection: 'row',
      gap: spacing.s + 4,
    },
    stepRail: {
      alignItems: 'center',
    },
    stepDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    stepDotDone: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    stepDotActive: {
      borderColor: colors.primary,
    },
    stepPulse: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    stepLine: {
      flex: 1,
      width: 2,
      minHeight: 20,
      marginVertical: 3,
      backgroundColor: colors.borderLight,
    },
    stepLineDone: {
      backgroundColor: colors.primary,
    },
    stepText: {
      flex: 1,
      paddingBottom: spacing.m,
    },
    stepTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepTitleTodo: {
      color: colors.muted,
    },
    stepBody: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rejected: {
      marginBottom: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    rejectedHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    rejectedTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rejectedBody: {
      marginTop: spacing.xs + 2,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    rejectedLink: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    kycCard: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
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
    sheetSteps: {
      flexDirection: 'row',
      gap: 6,
    },
    sheetStepBar: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderLight,
    },
    sheetStepBarOn: {
      backgroundColor: colors.primary,
    },
    sheetEyebrow: {
      marginTop: spacing.m,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    sheetTitle: {
      marginTop: 2,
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
    sheetLabel: {
      marginTop: spacing.l,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetAction: {
      marginTop: spacing.l,
    },
    purposeGrid: {
      marginTop: spacing.m,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    purpose: {
      width: '48.5%',
      flexGrow: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 6,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.background,
    },
    purposeOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    purposeText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    purposeTextOn: {
      color: colors.primary,
    },
    volumeRow: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      gap: spacing.s,
    },
    volume: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.background,
    },
    reviewCard: {
      marginTop: spacing.m,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    reviewRow: {
      paddingVertical: spacing.s + 4,
    },
    reviewValue: {
      marginTop: 2,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    reviewMissing: {
      color: colors.danger,
    },
    editLink: {
      marginTop: spacing.s + 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    confirm: {
      marginTop: spacing.m,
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
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    confirmText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    sheetButtons: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    backButton: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
    },
  });
