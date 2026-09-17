import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Button, Card, Screen, spacing } from '../../../components/ui';
import { userImages } from '../../../media/userImages';

export function NoInternetScreen() {
  return (
    <Screen title="No Internet Connection" subtitle="Please check your network settings and try again.">
      <Card style={styles.card}>
        <Image source={userImages.noInternet} style={styles.image} resizeMode="contain" />
        <View style={styles.actions}>
          <Button label="Try Again" />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
  },
  image: {
    width: 220,
    height: 180,
    marginBottom: spacing.m,
  },
  actions: {
    width: '100%',
    marginTop: spacing.s,
  },
});

