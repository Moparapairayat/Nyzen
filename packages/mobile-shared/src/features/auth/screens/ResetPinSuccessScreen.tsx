import React from 'react';
import { StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Screen } from '../../../ui';
import { AuthDone } from '../components/AuthBits';

export function ResetPinSuccessScreen() {
  const navigation = useNavigation<any>();
  return (
    <Screen scroll={false} contentStyle={styles.content}>
      <AuthDone
        title="PIN changed"
        body="Use your new PIN to log in and approve payments."
        action="Log in"
        onAction={() => navigation.reset({ index: 0, routes: [{ name: 'LoginScreen' }] })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
  },
});
