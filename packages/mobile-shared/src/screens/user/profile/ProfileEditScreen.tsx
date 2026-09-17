import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Chip, Input, TopBar, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { getApiMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';
import * as DocumentPicker from 'expo-document-picker';

const steps = ['Basic', 'Address', 'Confirm'];
const genders = ['Male', 'Female', 'Other'];

export function ProfileEditScreen() {
  const navigation = useNavigation<any>();
  const { session, updateSession } = useAuth();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const compactLayout = width < 390;
  const [stepIndex, setStepIndex] = useState(0);
  const [gender, setGender] = useState(genders[0]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    firstname: '',
    lastname: '',
    address: '',
    city: '',
    state: '',
    zip: '',
  });

  const { data: profileData } = useQuery({
    queryKey: ['user-info'],
    queryFn: () => userService.getUserInfo(),
  });

  const profile = profileData?.user ?? session?.user ?? {};
  const profileName =
    [profile.firstname, profile.lastname].filter(Boolean).join(' ').trim() ||
    String(profile.name ?? '').trim() ||
    'User';

  useEffect(() => {
    if (!profile) return;
    setForm((prev) => ({
      ...prev,
      firstname: profile.firstname ?? prev.firstname,
      lastname: profile.lastname ?? prev.lastname,
      address: profile.address ?? prev.address,
      city: profile.city ?? prev.city,
      state: profile.state ?? prev.state,
      zip: profile.zip ?? prev.zip,
    }));
  }, [profile?.id]);

  const mutation = useMutation({
    mutationFn: userService.submitProfile,
    onSuccess: async (result) => {
      setError('');
      const updatedUser = (result as any)?.user;
      let nextUser = updatedUser;
      if (updatedUser) {
        await updateSession({ user: updatedUser });
      } else {
        const fresh = await userService.getUserInfo();
        if (fresh?.user) {
          nextUser = fresh.user;
          await updateSession({ user: fresh.user });
        }
      }
      navigation.replace('ProfileUpdateSuccessScreen', {
        profile: nextUser ?? session?.user ?? {},
      });
    },
    onError: (err: any) => {
      const message =
        getApiMessage(err?.response?.message) ||
        getApiMessage(err?.response?.data?.message) ||
        err?.message ||
        'Unable to update profile.';
      setError(message);
    },
  });

  const avatarMutation = useMutation({
    mutationFn: (file: { uri: string; name?: string; type?: string }) =>
      userService.uploadProfileAvatar(file),
    onSuccess: async (result) => {
      setError('');
      const response = (result ?? {}) as any;
      const updatedUser =
        response?.user && typeof response.user === 'object' ? response.user : {};
      const avatarUrl = String(response?.avatar?.url ?? '').trim();
      const avatarPath = String(response?.avatar?.path ?? '').trim();
      const nextUser: Record<string, any> = {
        ...(session?.user ?? {}),
        ...updatedUser,
      };

      if (avatarUrl) {
        nextUser.image = avatarUrl;
        nextUser.avatar = avatarUrl;
        nextUser.image_url = avatarUrl;
        nextUser.profile_image = avatarUrl;
        nextUser.image_src = avatarUrl;
      }
      if (avatarPath && !nextUser.profile_photo_path) {
        nextUser.profile_photo_path = avatarPath;
      }

      await updateSession({ user: nextUser });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['user-info'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
    onError: (err: any) => {
      const message =
        getApiMessage(err?.response?.message) ||
        getApiMessage(err?.response?.data?.message) ||
        err?.message ||
        'Unable to upload profile photo.';
      setError(message);
    },
  });

  const handlePickAvatar = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'],
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (picked.canceled || !picked.assets?.length) return;

      const asset = picked.assets[0];
      const fileUri = String(asset.uri ?? '').trim();
      if (!fileUri) {
        Alert.alert('Upload failed', 'Selected image path is invalid.');
        return;
      }

      avatarMutation.mutate({
        uri: fileUri,
        name: asset.name ?? `avatar-${Date.now()}.jpg`,
        type: asset.mimeType ?? 'image/jpeg',
      });
    } catch (e: any) {
      const message = String(e?.message ?? '').trim() || 'Unable to pick image.';
      setError(message);
    }
  };

  const progressPercent = useMemo(() => Math.round(((stepIndex + 1) / steps.length) * 100), [stepIndex]);
  const isLastStep = stepIndex === steps.length - 1;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Edit Profile" subtitle={`Step ${stepIndex + 1} of ${steps.length}`} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <LinearGradient colors={gradients.brandSoft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <View>
              <Text style={styles.progressTitle}>Update your profile</Text>
              <Text style={styles.progressSubtitle}>{steps[stepIndex]} details</Text>
            </View>
            <Text style={styles.progressValue}>{progressPercent}%</Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
          </View>
          <View style={styles.stepRow}>
            {steps.map((step, index) => (
              <View key={step} style={[styles.stepChip, index === stepIndex && styles.stepChipActive]}>
                <Text style={[styles.stepLabel, index === stepIndex && styles.stepLabelActive]}>{step}</Text>
              </View>
            ))}
          </View>
        </LinearGradient>

        {stepIndex === 0 && (
          <Card style={styles.formCard}>
            <View style={styles.avatarSection}>
              <UserAvatar user={profile} name={profileName} size={84} imageSize={64} style={styles.avatarPreview} />
              <View style={styles.avatarMeta}>
                <Text style={styles.avatarTitle}>Profile Photo</Text>
                <Text style={styles.avatarHint}>JPG, PNG, WEBP up to 5MB</Text>
                <Button
                  label={avatarMutation.isPending ? 'Uploading...' : 'Upload Photo'}
                  size="sm"
                  fullWidth={false}
                  style={styles.avatarButton}
                  disabled={avatarMutation.isPending || mutation.isPending}
                  onPress={handlePickAvatar}
                />
              </View>
            </View>
            <Text style={styles.sectionTitle}>Basic Details</Text>
            <Input
              label="First Name"
              placeholder="Enter first name"
              value={form.firstname}
              onChangeText={(value) => setForm((prev) => ({ ...prev, firstname: value }))}
            />
            <Input
              label="Last Name"
              placeholder="Enter last name"
              value={form.lastname}
              onChangeText={(value) => setForm((prev) => ({ ...prev, lastname: value }))}
            />

            <View style={styles.lockedHintRow}>
              <Ionicons name="lock-closed-outline" size={14} color={colors.muted} />
              <Text style={styles.lockedHintText}>Email and mobile number are locked for security.</Text>
            </View>
            <Input
              label="Email (locked)"
              value={String(profile.email ?? '')}
              editable={false}
            />
            <Input
              label="Mobile (locked)"
              value={String(profile.mobile ?? profile.phone ?? '')}
              editable={false}
            />
            <Text style={styles.sectionTitle}>Gender</Text>
            <View style={styles.chipRow}>
              {genders.map((item) => (
                <Chip key={item} label={item} selected={gender === item} onPress={() => setGender(item)} />
              ))}
            </View>
          </Card>
        )}

        {stepIndex === 1 && (
          <Card style={styles.formCard}>
            <Text style={styles.sectionTitle}>Address</Text>
            <Input
              label="Street Address"
              placeholder="Enter address"
              value={form.address}
              onChangeText={(value) => setForm((prev) => ({ ...prev, address: value }))}
            />
            <View style={[styles.inlineRow, compactLayout && styles.inlineRowCompact]}>
              <View style={styles.inlineItem}>
                <Input
                  label="City"
                  placeholder="City"
                  value={form.city}
                  onChangeText={(value) => setForm((prev) => ({ ...prev, city: value }))}
                />
              </View>
              <View style={styles.inlineItem}>
                <Input
                  label="Postal Code"
                  placeholder="ZIP"
                  value={form.zip}
                  onChangeText={(value) => setForm((prev) => ({ ...prev, zip: value }))}
                />
              </View>
            </View>
            <Input
              label="State"
              placeholder="State"
              value={form.state}
              onChangeText={(value) => setForm((prev) => ({ ...prev, state: value }))}
            />
          </Card>
        )}

        {stepIndex === 2 && (
          <Card style={styles.formCard}>
            <Text style={styles.sectionTitle}>Confirm Details</Text>
            <View style={styles.confirmRow}>
              <Ionicons name="person-outline" size={18} color={colors.primary} />
              <Text style={styles.confirmText}>Name: {form.firstname} {form.lastname}</Text>
            </View>
            <View style={styles.confirmRow}>
              <Ionicons name="location-outline" size={18} color={colors.primary} />
              <Text style={styles.confirmText}>Address: {form.address}</Text>
            </View>
            <View style={styles.confirmRow}>
              <Ionicons name="map-outline" size={18} color={colors.primary} />
              <Text style={styles.confirmText}>City: {form.city}</Text>
            </View>
            <View style={styles.confirmRow}>
              <Ionicons name="pin-outline" size={18} color={colors.primary} />
              <Text style={styles.confirmText}>State: {form.state} | ZIP: {form.zip}</Text>
            </View>
          </Card>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.actionRow}>
          <Button
            label={stepIndex === 0 ? 'Cancel' : 'Back'}
            variant="secondary"
            fullWidth={false}
            style={styles.actionButton}
            disabled={mutation.isPending || avatarMutation.isPending}
            onPress={() => {
              if (stepIndex === 0) {
                if (navigation.canGoBack()) navigation.goBack();
              } else {
                setStepIndex((prev) => prev - 1);
              }
            }}
          />
          <Button
            label={isLastStep ? (mutation.isPending ? 'Saving...' : 'Save Changes') : 'Next'}
            fullWidth={false}
            style={styles.actionButton}
            disabled={mutation.isPending || avatarMutation.isPending}
            onPress={() => {
              if (isLastStep) {
                setError('');
                mutation.mutate(form);
              } else {
                setStepIndex((prev) => prev + 1);
              }
            }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl + spacing.m,
    },
    progressCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    progressHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    progressTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.white,
    },
    progressSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
    },
    progressValue: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.white,
    },
    progressTrack: {
      marginTop: spacing.s,
      height: 6,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.2)',
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: colors.white,
    },
    stepRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    stepChip: {
      flex: 1,
      paddingVertical: spacing.xs,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.2)',
      alignItems: 'center',
    },
    stepChipActive: {
      backgroundColor: colors.white,
    },
    stepLabel: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    stepLabelActive: {
      color: colors.primary,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    formCard: {
      backgroundColor: isDark ? 'rgba(27, 30, 66, 0.9)' : '#F6F1FF',
      borderColor: isDark ? 'rgba(166, 132, 255, 0.3)' : '#D8CBF5',
      borderWidth: 1,
    },
    avatarSection: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.m,
      paddingBottom: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    avatarPreview: {
      borderColor: isDark ? colors.borderLight : colors.border,
    },
    avatarMeta: {
      flex: 1,
      minWidth: 0,
    },
    avatarTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    avatarHint: {
      marginTop: spacing.xs,
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    avatarButton: {
      alignSelf: 'flex-start',
    },
    lockedHintRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginBottom: spacing.s,
      marginTop: spacing.xs,
    },
    lockedHintText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.muted,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.s,
    },
    inlineRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    inlineRowCompact: {
      flexDirection: 'column',
      gap: 0,
    },
    inlineItem: {
      flex: 1,
    },
    confirmRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    confirmText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
    actionRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    actionButton: {
      flex: 1,
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
    },
  });
