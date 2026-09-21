import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { ActionButton, ServicePage, fonts, radius, spacing } from '../../../components/ui';
import { CardFace } from '../../../components/ui/CardFace';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { VirtualCardView } from './components/VirtualCardView';
import {
  type CardNetwork,
  type CardPreviewTheme,
  availableNetworksFromApi,
  cardDesigns,
  mapThemeFromApi,
  networkFromApi,
} from './components/cardTheme';

function resolveProfileHolderName(user: any) {
  const full = [user?.firstname, user?.lastname].filter(Boolean).join(' ').trim();
  const name = full || String(user?.name ?? '').trim() || String(user?.username ?? '').trim();
  return (name || 'NYZEN USER').toUpperCase();
}

/** Choosing how the card looks, big enough to actually see each one. */
export function CardDesignScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = route.params ?? {};

  const { session } = useAuth();
  const holderName = useMemo(
    () => String(params.holderName ?? '').trim() || resolveProfileHolderName(session?.user),
    [params.holderName, session?.user],
  );
  const [networks, setNetworks] = useState<CardNetwork[]>(['visa']);
  const network = networkFromApi(params.network);
  const [theme, setTheme] = useState<CardPreviewTheme>(mapThemeFromApi(params.theme));

  // Which networks are on offer decides whether the next step is shown at all.
  const loadNetworks = useCallback(async () => {
    try {
      const response = await userService.getVirtualCards();
      setNetworks(availableNetworksFromApi(response?.available_networks));
    } catch {
      setNetworks(['visa']);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadNetworks();
    }, [loadNetworks]),
  );

  const cardName = String(params.cardName ?? 'NyZen Card').trim() || 'NyZen Card';

  const goOn = () => {
    // One network on offer is not a choice, so that step is skipped.
    if (networks.length > 1) {
      navigation.navigate('CardNetworkScreen', { theme, networks, holderName, network, cardName });
      return;
    }
    navigation.navigate('CreateVCCardScreen', {
      cardType: 'virtual',
      cardName,
      holderName,
      theme,
      network: networks[0],
      chipStyle: 'gold',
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

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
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
