import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, ServiceNote, ServicePage, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { VirtualCardView } from '../components/VirtualCardView';
import { type CardNetwork, cardNetworks, mapThemeFromApi, networkFromApi } from '../components/cardTheme';
import { FlowSteps } from '../components/ApplyFlowHeader';

const NOTES: Record<CardNetwork, string> = {
  visa: 'Taken almost everywhere online, and the usual choice in Bangladesh.',
  mastercard: 'Just as widely taken; some shops and subscriptions prefer it.',
};

/** Choosing the network the card runs on, with each one shown on the card itself. */
export function CardNetworkScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = route.params ?? {};

  const holderName = String(params.holderName ?? 'NYZEN USER');
  const theme = mapThemeFromApi(params.theme);
  const offered: CardNetwork[] =
    Array.isArray(params.networks) && params.networks.length
      ? params.networks.map((item: unknown) => networkFromApi(item))
      : ['visa'];
  const [network, setNetwork] = useState<CardNetwork>(networkFromApi(params.network));

  const cardWidth = Math.min(width - spacing.m * 2, 340);

  return (
    <ServicePage
      title="Choose a network"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={
        <ActionButton
          label="Continue"
          onPress={() =>
            navigation.navigate('CreateVCCardScreen', {
              cardType: 'virtual',
              cardName: String(params.cardName ?? 'NyZen Card'),
              holderName,
              theme,
              network,
              chipStyle: 'gold',
              steps: 4,
              kind: params.kind,
            })
          }
        />
      }
    >
      <FlowSteps step={2} totalSteps={4} />
      <View style={styles.stage}>
        <VirtualCardView
          holderName={holderName}
          last4="••••"
          balance="USD 0.00"
          validFrom="--/--"
          validThru="MM/YY"
          brand={network === 'mastercard' ? 'MASTERCARD' : 'VISA'}
          width={cardWidth}
          height={Math.round(cardWidth * 0.63)}
          palette={theme}
        />
      </View>

      <View style={styles.list}>
        {cardNetworks
          .filter((item) => offered.includes(item.id))
          .map((item) => {
            const selected = item.id === network;
            return (
              <Pressable
                key={item.id}
                style={({ pressed }) => [styles.row, selected && styles.rowOn, pressed && styles.pressed]}
                onPress={() => setNetwork(item.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={item.label}
              >
                <View style={styles.mark}>
                  {item.id === 'mastercard' ? (
                    <View style={styles.mastercard}>
                      <View style={[styles.mcCircle, { backgroundColor: '#EB001B' }]} />
                      <View style={[styles.mcCircle, styles.mcCircleRight, { backgroundColor: '#F79E1B' }]} />
                    </View>
                  ) : (
                    <Text style={styles.visa}>VISA</Text>
                  )}
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>{item.label}</Text>
                  <Text style={styles.rowBody}>{NOTES[item.id]}</Text>
                </View>
                <View style={[styles.radio, selected && styles.radioOn]}>
                  {selected ? <AppIcon name="check" size={13} color={colors.white} weight="bold" /> : null}
                </View>
              </Pressable>
            );
          })}
      </View>

      <ServiceNote>Both work in dollars and are paid from the same balance.</ServiceNote>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.85,
    },
    stage: {
      alignItems: 'center',
      marginTop: -spacing.xs,
      marginBottom: spacing.l,
    },
    list: {
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    rowOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    mark: {
      width: 56,
      height: 38,
      borderRadius: radius.s,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#0E1B1F',
    },
    visa: {
      fontFamily: fonts.bold,
      fontStyle: 'italic',
      fontSize: 17,
      color: '#FFFFFF',
    },
    mastercard: {
      flexDirection: 'row',
    },
    mcCircle: {
      width: 20,
      height: 20,
      borderRadius: 10,
    },
    mcCircleRight: {
      marginLeft: -7,
      opacity: 0.92,
    },
    rowText: {
      flex: 1,
    },
    rowTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    radioOn: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
  });
