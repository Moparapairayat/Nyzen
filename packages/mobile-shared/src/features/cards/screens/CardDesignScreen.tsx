import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, ServicePage, fonts, radius, spacing } from '../../../ui';
import { CardFace } from '../../../ui/CardFace';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import { VirtualCardView } from '../components/VirtualCardView';
import {
  type CardNetwork,
  type CardPreviewTheme,
  availableNetworksFromApi,
  cardDesigns,
  mapThemeFromApi,
  networkFromApi,
} from '../components/cardTheme';
import { useQueryClient } from '@tanstack/react-query';
import { FlowSteps } from '../components/ApplyFlowHeader';
import { cardHolderName, cardsQueryOptions } from '../cardData';

export function CardDesignScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = route.params ?? {};

  const { session } = useAuth();
  const queryClient = useQueryClient();
  const holderName = useMemo(
    () => String(params.holderName ?? '').trim() || cardHolderName(session?.user),
    [params.holderName, session?.user],
  );
  const [networks, setNetworks] = useState<CardNetwork[]>(['visa']);
  const network = networkFromApi(params.network);
  const [theme, setTheme] = useState<CardPreviewTheme>(mapThemeFromApi(params.theme));

  // Which networks are on offer decides whether the next step is shown at all.
  const loadNetworks = useCallback(async () => {
    try {
      const response = await queryClient.fetchQuery(cardsQueryOptions(String(session?.user?.id ?? 'guest')));
      // A one-time card comes in Visa or Mastercard even while reloadable ones are Visa only.
      setNetworks(
        availableNetworksFromApi(params.kind === 'one_time' ? response?.one_time?.networks : response?.available_networks),
      );
    } catch {
      setNetworks(['visa']);
    }
  }, [queryClient, session?.user?.id, params.kind]);

  useFocusEffect(
    useCallback(() => {
      void loadNetworks();
    }, [loadNetworks]),
  );

  const cardName = String(params.cardName ?? 'NyZen Card').trim() || 'NyZen Card';

  const goOn = () => {
    // One network on offer is not a choice, so that step is skipped.
    if (networks.length > 1) {
      navigation.navigate('CardNetworkScreen', { theme, networks, holderName, network, cardName, steps: 4, kind: params.kind });
      return;
    }
    navigation.navigate('CreateVCCardScreen', {
      cardType: 'virtual',
      cardName,
      holderName,
      theme,
      network: networks[0],
      chipStyle: 'gold',
      steps: 3,
      kind: params.kind,
    });
  };

  const cardWidth = Math.min(width - spacing.m * 2, 340);
  // Two to a row, with the page's own margins and the gap between them taken off.
  const tileWidth = (width - spacing.m * 2 - spacing.s - 8) / 2;
  const tileHeight = Math.round(tileWidth * 0.63);

  return (
    <ServicePage
      title="Choose a design"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={<ActionButton label="Continue" onPress={goOn} />}
    >
      <FlowSteps step={1} totalSteps={networks.length > 1 ? 4 : 3} />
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

      <View style={styles.grid}>
        {cardDesigns.map((design) => {
          const selected = design.id === theme;
          return (
            <Pressable
              key={design.id}
              style={styles.tile}
              onPress={() => setTheme(design.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${design.label} design`}
            >
              <View style={[styles.frame, selected && styles.frameOn, { width: tileWidth + 8 }]}>
                <View style={[styles.thumb, { width: tileWidth, height: tileHeight }]}>
                  <CardFace width={tileWidth} height={tileHeight} face={design.face} style={StyleSheet.absoluteFill} />
                </View>
                {selected ? (
                  <View style={styles.check}>
                    <AppIcon name="check" size={12} color={colors.white} weight="bold" />
                  </View>
                ) : null}
              </View>
              <Text style={[styles.label, selected && styles.labelOn]}>{design.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    stage: {
      alignItems: 'center',
      marginTop: -spacing.xs,
      marginBottom: spacing.l,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: spacing.m,
    },
    tile: {
      alignItems: 'center',
      gap: 6,
    },
    frame: {
      padding: 4,
      borderRadius: radius.l + 4,
      borderWidth: 2,
      borderColor: 'transparent',
      alignItems: 'center',
    },
    frameOn: {
      borderColor: colors.primary,
    },
    thumb: {
      borderRadius: radius.l,
      overflow: 'hidden',
      backgroundColor: colors.surfaceAlt,
    },
    check: {
      position: 'absolute',
      right: 0,
      top: 0,
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    label: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    labelOn: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
