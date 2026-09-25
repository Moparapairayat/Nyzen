import React from 'react';
import { StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Screen } from '../../../ui';
import { AuthDone } from '../components/AuthBits';

export function ResetPasswordSuccessScreen() {
  const navigation = useNavigation<any>();
  return (
    <Screen scroll={false} contentStyle={styles.content}>
      <AuthDone
        title="Password changed"
        body="Log in with your new password."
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
