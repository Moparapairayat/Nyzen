import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, ChoiceChip, FormField, SectionLabel, ServiceNote, ServicePage, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { useAuth } from '../../../app/providers/AuthProvider';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { VirtualCardView } from '../components/VirtualCardView';
import { type CardNetwork, cardNetworks, networkFromApi } from '../components/cardTheme';
import { cardHolderName, cardsQueryOptions } from '../cardData';

const AMOUNTS = [10, 25, 50, 100];

const USES: Array<{ icon: 'play' | 'tag' | 'shieldCheck'; text: string }> = [
  { icon: 'play', text: 'Free trials that would renew on their own' },
  { icon: 'tag', text: 'Ad accounts and one-off online payments' },
  { icon: 'shieldCheck', text: 'Sites you’d rather not trust with your main card' },
];

/**
 * A one-time card: loaded once with exactly what a payment needs, Visa or Mastercard, with no
 * card profile questions. When it's spent, it's done; nothing more can be taken from it.
 */
export function OneTimeCardScreen() {
  const navigation = useNavigation<any>();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const holderName = useMemo(() => cardHolderName(session?.user), [session?.user]);

  const query = useQuery(cardsQueryOptions(String(session?.user?.id ?? 'guest')));
  const info = query.data?.one_time;
  const networks: CardNetwork[] = (info?.networks?.length ? info.networks : ['visa', 'mastercard']).map((n) => networkFromApi(n));

  const [network, setNetwork] = useState<CardNetwork>('mastercard');
  const [picked, setPicked] = useState<number | null>(25);
  const [custom, setCustom] = useState('');

  const chosenNetwork = networks.includes(network) ? network : networks[0];
  const amount = picked ?? (Number(custom.replace(/[^0-9.]/g, '')) || 0);
  const min = info?.min_amount ?? 5;
  const max = info?.max_amount ?? 1000;
  const fee = Math.round(((info?.fee_fixed ?? 3) + (amount * (info?.fee_percent ?? 2)) / 100) * 100) / 100;
  const inRange = amount >= min && amount <= max;
  const atLimit = !!info && info.active >= info.max;
  const available = info?.available === true;
  const cardWidth = Math.min(width - spacing.m * 2, 340);

  const review = () =>
    navigation.navigate('VirtualCardReviewScreen', {
      kind: 'one_time',
      cardType: 'virtual',
      cardName: 'One-time card',
      holderName,
      theme: 'signature',
      network: chosenNetwork,
      chipStyle: 'platinum',
      issueFee: fee,
      prefundAmount: amount,
    });

  return (
    <ServicePage
      title="One-time card"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={
        available && !atLimit ? (
          <View>
            <Text style={styles.total}>
              {inRange
                ? `${formatCurrencyAmount(amount, 'USD')} on the card + ${formatCurrencyAmount(fee, 'USD')} fee = ${formatCurrencyAmount(amount + fee, 'USD')}`
                : `Choose $${min} to $${max}`}
            </Text>
            <ActionButton label="Review" onPress={review} disabled={!inRange} />
          </View>
        ) : null
      }
    >
      {query.isLoading ? (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      ) : (
        <>
          <View style={styles.stage}>
            <VirtualCardView
              holderName={holderName}
              last4="••••"
              balance={`USD ${(inRange ? amount : 0).toFixed(2)}`}
              validFrom="--/--"
              validThru="MM/YY"
              brand={chosenNetwork === 'mastercard' ? 'MASTERCARD' : 'VISA'}
              width={cardWidth}
              height={Math.round(cardWidth * 0.63)}
              palette="signature"
            />
            <View style={styles.badge}>
              <AppIcon name="lightning" size={12} color={colors.primary} weight="fill" />
              <Text style={styles.badgeText}>Loaded once · no top-ups</Text>
            </View>
          </View>

          {!available ? (
            <ServiceNote tone="warning" icon="clock">
              Our card partner has paused one-time cards for now. We’ll switch them on as soon as they’re back. A reloadable
              card works today.
            </ServiceNote>
          ) : atLimit ? (
            <ServiceNote tone="warning">
              You have {info?.max} one-time cards. Close one you’ve used up to make a new one.
            </ServiceNote>
          ) : null}

          <SectionLabel>How much for this payment?</SectionLabel>
          <View style={styles.chips}>
            {AMOUNTS.map((value) => (
              <ChoiceChip
                key={String(value)}
                label={`$${value}`}
                selected={picked === value}
                onPress={() => {
                  setPicked(value);
                  setCustom('');
                }}
              />
            ))}
          </View>
          <FormField
            label="Another amount"
            placeholder={`$${min} – $${max}`}
            keyboardType="decimal-pad"
            value={custom}
            onChangeText={(text) => {
              setCustom(text);
              setPicked(null);
            }}
          />

          <SectionLabel>Network</SectionLabel>
          <View style={styles.networks}>
            {cardNetworks
              .filter((item) => networks.includes(item.id))
              .map((item) => {
                const selected = item.id === chosenNetwork;
                return (
                  <Pressable
                    key={item.id}
                    style={({ pressed }) => [styles.network, selected && styles.networkOn, pressed && styles.pressed]}
                    onPress={() => setNetwork(item.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.networkText, selected && styles.networkTextOn]}>{item.label}</Text>
                  </Pressable>
                );
              })}
          </View>

          <View style={styles.uses}>
            {USES.map((use) => (
              <View key={use.text} style={styles.use}>
                <AppIcon name={use.icon} size={16} color={colors.primary} />
                <Text style={styles.useText}>{use.text}</Text>
              </View>
            ))}
          </View>

          <ServiceNote>
            The card holds exactly what you load. It can’t be topped up; when it’s spent, make a new one. No extra
            questions: it’s issued in your verified name.
          </ServiceNote>
        </>
      )}
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    loading: { marginTop: spacing.xl },
    pressed: { opacity: 0.85 },
    stage: { alignItems: 'center', marginBottom: spacing.m, gap: spacing.s },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    badgeText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.s },
    networks: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.m },
    network: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    networkOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    networkText: { fontFamily: fonts.bold, fontSize: 15, color: colors.body },
    networkTextOn: { color: colors.primary },
    uses: { gap: spacing.s, marginBottom: spacing.m },
    use: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    useText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.body },
    total: {
      marginBottom: spacing.s,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.muted,
    },
  });
