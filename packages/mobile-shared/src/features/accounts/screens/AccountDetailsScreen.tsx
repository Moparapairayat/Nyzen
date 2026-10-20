import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../app/providers/AuthProvider';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, PageHeader, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { accountsApi } from '../api';
import { type AccountDetailsReply } from '../../../lib/api/accountDetails';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { ACCOUNT_FIELDS, CURRENCY_NAMES, flagForCurrency } from '../accountKit';
import { GetPaidGuide } from '../components/GetPaidGuide';
import { PayersSection } from '../components/PayersSection';
import { AccountRequestSheet } from '../components/AccountRequestSheet';
import {
  BenefitsList,
  BillingNotice,
  DetailsList,
  InfoCard,
  PricingStrip,
  RejectedCard,
  RequestTimeline,
} from '../components/AccountDetailsParts';
import {
  type FooterAction,
  accountDetailsState,
  accountHolder,
  detailsMessage,
  footerActionFor,
} from '../accountDetailsState';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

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
  // USDT is received on its TRC20 address, not on bank details.
  useEffect(() => {
    if (code === 'USDT') navigation.replace('UsdtDepositScreen');
  }, [code, navigation]);
  const fields = ACCOUNT_FIELDS[code];
  const [copied, setCopied] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const { session } = useAuth();
  const user = session?.user as any;
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [purpose, setPurpose] = useState('');
  const [volume, setVolume] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [payingDue, setPayingDue] = useState(false);

  const holder = accountHolder(user);

  const detailsQuery = useQuery({
    queryKey: ['account-details', code],
    queryFn: () => accountsApi.getAccountDetails(code),
    enabled: Boolean(fields),
    retry: false,
  });
  const reply = detailsQuery.data as AccountDetailsReply | undefined;
  const payload = reply?.account_details ?? null;
  const state = accountDetailsState(
    reply,
    (fields ?? []).map((field) => field.key),
    user?.kv,
  );
  const { kyc, issued, rejected, pending, underReview, unsupported, billingDue, eligibilityBlock } = state;
  const pricing = reply?.pricing ?? null;
  const billing = reply?.billing ?? null;
  const money = (value: number) => formatCurrencyAmount(value, code as any);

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
    await Share.share({
      title: `My ${code} account details`,
      message: detailsMessage(code, fields, payload),
    });
  };

  const request = async () => {
    setRequesting(true);
    setNotice(null);
    try {
      const response = await accountsApi.requestAccountDetails(code, {
        purpose,
        monthly_volume: volume,
        full_name: holder.name || undefined,
        address: holder.address || undefined,
      });
      haptics.success();
      setStep(0);
      // Show the new account straight away; the full record follows from the server.
      queryClient.setQueryData(['account-details', code], {
        ...reply,
        ...response,
        pricing,
        eligibility: reply?.eligibility ?? null,
      });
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
      await accountsApi.payDueBankAccount(reply.account_id);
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

  // One button at the bottom; what it does depends on what's blocking.
  const footer = (() => {
    const action = footerActionFor(state);
    const go = (screen: string) => () => navigation.navigate(screen);
    const buttons: Record<FooterAction, { label: string; onPress?: () => void }> = {
      share: { label: 'Share all details', onPress: () => void shareAll() },
      soon: { label: 'Coming soon' },
      sent: { label: "Request sent · we'll notify you" },
      verify: { label: 'Verify your identity', onPress: go('KycScreen') },
      verifying: { label: 'Waiting for identity check' },
      profile: { label: 'Complete your profile', onPress: go('ProfileInformationScreen') },
      retry: { label: 'Try again', onPress: openRequest },
      request: { label: `Get ${code} account details`, onPress: openRequest },
    };
    return { action, ...buttons[action] };
  })();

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
                ? `We're working on ${CURRENCY_NAMES[code] ?? code} accounts. Until then, USD details and your USDT address work for payers abroad.`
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

        {pending ? <RequestTimeline requestedAt={state.requestedAt} underReview={underReview} /> : null}

        {rejected ? (
          <RejectedCard
            reason={state.rejectionReason}
            onContact={() =>
              navigation.navigate('NewTicketScreen', {
                subject: `${code} account details request`,
                message: state.rejectionReason ? `My request was declined: ${state.rejectionReason}` : '',
              })
            }
          />
        ) : null}

        {!issued && !pending && kyc !== 'ok' ? (
          <InfoCard
            icon="shieldCheck"
            title={kyc === 'pending' ? 'Identity check in progress' : 'Verify your identity first'}
            body={
              kyc === 'pending'
                ? 'You can request account details as soon as your identity is verified.'
                : 'Account details are issued in your name, so we need to verify who you are.'
            }
          />
        ) : null}

        {detailsQuery.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <DetailsList
            fields={fields}
            values={payload}
            issued={issued}
            copied={copied}
            onCopy={(key, value) => void copy(key, value)}
          />
        )}

        {billingDue && billing ? (
          <BillingNotice
            suspended={state.suspended}
            billing={billing}
            money={money}
            paying={payingDue}
            onPay={() => void payDue()}
          />
        ) : null}

        {!issued && !unsupported && pricing ? <PricingStrip pricing={pricing} money={money} /> : null}

        {eligibilityBlock && !issued && !pending ? (
          <InfoCard icon="info" title="One more step" body={eligibilityBlock} />
        ) : null}

        {!issued && !unsupported ? (
          <BenefitsList />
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
        <ActionButton
          label={footer.label}
          disabled={!footer.onPress}
          loading={footer.action === 'request' && detailsQuery.isLoading}
          onPress={footer.onPress ?? (() => undefined)}
        />
      </View>

      <AccountRequestSheet
        code={code}
        step={step}
        onStep={setStep}
        purpose={purpose}
        onPurpose={setPurpose}
        volume={volume}
        onVolume={setVolume}
        holder={holder}
        pricing={pricing}
        money={money}
        confirmed={confirmed}
        onConfirmed={() => setConfirmed((value) => !value)}
        requesting={requesting}
        onSubmit={() => void request()}
        onEditProfile={() => {
          setStep(0);
          navigation.navigate('ProfileInformationScreen');
        }}
      />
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
  });
