import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { userImages } from '../../../media/userImages';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../../hooks/useTheme';

export function ProfileCompleteScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [form, setForm] = useState({
    firstname: '',
    lastname: '',
    username: '',
    email: '',
    pin: '',
    address: '',
    city: '',
    state: '',
    zip: '',
  });
  const [error, setError] = useState('');
  const pinDigits = 6;

  const handleSubmit = () => {
    setError('');
    const required = ['firstname', 'lastname', 'username', 'email', 'pin'];
    const missing = required.filter((key) => !form[key as keyof typeof form]?.trim());
    if (missing.length) {
      setError('Please fill in all required fields.');
      return;
    }
    const cleanedUsername = form.username.trim().toLowerCase().replace(/\s+/g, '');
    if (!/^[a-z0-9_]{6,}$/.test(cleanedUsername)) {
      setError('Username must be at least 6 characters and contain only letters, numbers, or underscore.');
      return;
    }
    if (!/^\d+$/.test(form.pin.trim())) {
      setError('PIN must contain digits only.');
      return;
    }
    if (pinDigits && form.pin.trim().length !== pinDigits) {
      setError(`PIN must be exactly ${pinDigits} digits.`);
      return;
    }
    navigation.reset({
      index: 0,
      routes: [{ name: 'RegisterScreen' }],
    });
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Complete Profile"
        subtitle="Use the registration flow to complete and save these details."
        logoSource={userImages.logoIcon}
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Personal information</Text>
            <Text style={styles.cardSubtitle}>
              This information helps us personalize your experience.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="document-text-outline" size={16} color={colors.primary} />
          </View>
        </View>
        <View style={styles.progressTrack}>
          <View style={styles.progressFill} />
        </View>
        <Input label="First Name" placeholder="Enter your first name" value={form.firstname} onChangeText={(value) => setForm((prev) => ({ ...prev, firstname: value }))} />
        <Input label="Last Name" placeholder="Enter your last name" value={form.lastname} onChangeText={(value) => setForm((prev) => ({ ...prev, lastname: value }))} />
        <Input label="Username" placeholder="Choose a username" value={form.username} onChangeText={(value) => setForm((prev) => ({ ...prev, username: value }))} />
        <Input label="Email" placeholder="you@example.com" keyboardType="email-address" value={form.email} onChangeText={(value) => setForm((prev) => ({ ...prev, email: value }))} />
        <Input label="Set PIN" placeholder={`Create ${pinDigits}-digit PIN`} secureTextEntry keyboardType="numeric" value={form.pin} onChangeText={(value) => setForm((prev) => ({ ...prev, pin: value }))} />
        <Input label="Address" placeholder="Enter your address" value={form.address} onChangeText={(value) => setForm((prev) => ({ ...prev, address: value }))} />
        <Input label="City" placeholder="Enter your city" value={form.city} onChangeText={(value) => setForm((prev) => ({ ...prev, city: value }))} />
        <Input label="State" placeholder="Enter your state" value={form.state} onChangeText={(value) => setForm((prev) => ({ ...prev, state: value }))} />
        <Input label="Zip Code" placeholder="Enter your zip code" keyboardType="numeric" value={form.zip} onChangeText={(value) => setForm((prev) => ({ ...prev, zip: value }))} />
      </Card>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label="Continue setup" style={styles.primaryAction} onPress={handleSubmit} />
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
  content: {
    paddingTop: spacing.l,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.bold,
    color: colors.text,
  },
  cardHeader: {
    position: 'relative',
    paddingRight: 44,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.m,
    marginBottom: spacing.s,
  },
  cardBadge: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  cardSubtitle: {
    marginTop: spacing.xs,
    marginBottom: spacing.m,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.body,
    lineHeight: 18,
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 999,
    backgroundColor: colors.borderLight,
    marginBottom: spacing.m,
    overflow: 'hidden',
  },
  progressFill: {
    width: '70%',
    height: '100%',
    backgroundColor: colors.primary,
  },
  primaryAction: {
    width: '100%',
  },
  error: {
    marginTop: spacing.s,
    color: colors.danger,
    fontFamily: fonts.regular,
  },
  });
