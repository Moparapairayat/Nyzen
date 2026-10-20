import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { AppIcon } from '../../../ui/AppIcon';
import { FormField, PageHeader, UserAvatar, fonts, hasAvatarPhoto, radius, spacing } from '../../../ui';
import { profileApi, type AvatarCrop } from '../api';
import { AvatarCropper, type CropPhoto } from '../components/AvatarCropper';
import { PhotoOptionsSheet } from '../components/PhotoOptionsSheet';
import { useAuth } from '../../../app/providers/AuthProvider';
import { getApiMessage } from '../../../lib/api/helpers';
import { useTheme } from '../../../lib/hooks/useTheme';

type ProfileForm = {
  firstname: string;
  lastname: string;
  address: string;
  city: string;
  state: string;
  zip: string;
};

/** The server's limits for a profile photo: JPG or PNG, 5 MB, 200 pixels on the short side. */
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_MIN_SIDE = 200;
/** How much the gallery re-encodes the photo: enough to shrink it, not enough to show. */
const AVATAR_QUALITY = 0.8;

/** The photo's type if it is one the server takes, by what the picker says or else the file's ending. */
function avatarType(mimeType: string | null | undefined, uri: string): 'image/jpeg' | 'image/png' | null {
  const mime = String(mimeType ?? '').toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'image/jpeg';
  if (mime === 'image/png') return 'image/png';
  if (mime) return null;
  const ending = uri.split('?')[0].split('.').pop()?.toLowerCase();
  return ending === 'jpg' || ending === 'jpeg' ? 'image/jpeg' : ending === 'png' ? 'image/png' : null;
}

export function ProfileEditScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [error, setError] = useState('');
  const [form, setForm] = useState<ProfileForm>({ firstname: '', lastname: '', address: '', city: '', state: '', zip: '' });
  const [initial, setInitial] = useState<ProfileForm | null>(null);
  const [framing, setFraming] = useState<(CropPhoto & { name?: string; type?: string }) | null>(null);
  const [photoOptions, setPhotoOptions] = useState(false);

  const { data: profileData } = useQuery({
    queryKey: ['user-info'],
    queryFn: () => profileApi.getUserInfo(),
  });

  const profile = profileData?.user ?? session?.user ?? {};
  const profileName = [profile.firstname, profile.lastname].filter(Boolean).join(' ').trim() || String(profile.name ?? '').trim() || 'User';

  useEffect(() => {
    if (!profile) return;
    const loaded: ProfileForm = {
      firstname: profile.firstname ?? '',
      lastname: profile.lastname ?? '',
      address: profile.address ?? '',
      city: profile.city ?? '',
      state: profile.state ?? '',
      zip: profile.zip ?? '',
    };
    setForm(loaded);
    setInitial(loaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const mutation = useMutation({
    mutationFn: profileApi.submitProfile,
    onSuccess: async (result) => {
      setError('');
      const updatedUser = (result as any)?.user;
      let nextUser = updatedUser;
      if (updatedUser) {
        await updateSession({ user: updatedUser });
      } else {
        const fresh = await profileApi.getUserInfo();
        if (fresh?.user) {
          nextUser = fresh.user;
          await updateSession({ user: fresh.user });
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['user-info'] });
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
    mutationFn: ({ crop, ...file }: { uri: string; name?: string; type?: string; crop?: AvatarCrop }) =>
      profileApi.uploadProfileAvatar(file, undefined, crop),
    onSuccess: async (result) => {
      setError('');
      const response = (result ?? {}) as any;
      const updatedUser = response?.user && typeof response.user === 'object' ? response.user : {};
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

  const removeMutation = useMutation({
    mutationFn: () => profileApi.removeProfileAvatar(),
    onSuccess: async (result) => {
      setError('');
      const nextUser: Record<string, any> = { ...(session?.user ?? {}), ...(result?.user ?? {}) };
      for (const key of ['image', 'avatar', 'image_url', 'profile_image', 'image_src', 'profile_photo_path']) {
        nextUser[key] = null;
      }
      await updateSession({ user: nextUser });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['user-info'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
    onError: (err: any) => {
      setError(getApiMessage(err?.response?.data?.message) || err?.message || 'Unable to remove profile photo.');
    },
  });

  // With a photo up, ask what to do with it; without one, go straight to choosing.
  const hasPhoto = hasAvatarPhoto(profile);
  const handlePhotoPress = () => {
    if (hasPhoto) setPhotoOptions(true);
    else void handlePickAvatar();
  };

  const handlePickAvatar = async () => {
    try {
      // Re-encoded a little on the way out of the gallery: a 10 MB camera photo leaves as 1–2 MB,
      // and an iPhone's HEIC as JPEG. The picture is cut to a 512px square anyway.
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: AVATAR_QUALITY });
      if (picked.canceled || !picked.assets?.length) return;

      const asset = picked.assets[0];
      const fileUri = String(asset.uri ?? '').trim();
      if (!fileUri) {
        Alert.alert('Upload failed', 'Selected image path is invalid.');
        return;
      }
      // JPG or PNG up to 5 MB, as the server takes them: anything else is said now, not after an upload.
      const type = avatarType(asset.mimeType, fileUri);
      if (!type) {
        Alert.alert('Use a JPG or PNG photo', 'This photo’s format can’t be used for your profile. Choose another one.');
        return;
      }
      if (asset.fileSize && asset.fileSize > AVATAR_MAX_BYTES) {
        Alert.alert('Photo too large', `This photo is ${(asset.fileSize / 1024 / 1024).toFixed(1)} MB. Choose one up to 5 MB.`);
        return;
      }
      if (asset.width > 0 && asset.height > 0 && Math.min(asset.width, asset.height) < AVATAR_MIN_SIDE) {
        Alert.alert('Photo too small', `Choose a photo at least ${AVATAR_MIN_SIDE} pixels across, so it stays sharp.`);
        return;
      }
      const photo = {
        uri: fileUri,
        name: `avatar-${Date.now()}.${type === 'image/png' ? 'png' : 'jpg'}`,
        type,
      };
      // Frame it in the circle first; without its size there's nothing to frame, so it goes as is.
      if (asset.width > 0 && asset.height > 0) {
        setFraming({ ...photo, width: asset.width, height: asset.height });
      } else {
        avatarMutation.mutate(photo);
      }
    } catch (e: any) {
      setError(String(e?.message ?? '').trim() || 'Unable to pick image.');
    }
  };

  const update = (key: keyof ProfileForm) => (value: string) => setForm((previous) => ({ ...previous, [key]: value }));
  const changed = initial ? (Object.keys(form) as Array<keyof ProfileForm>).some((key) => form[key] !== initial[key]) : false;
  const nameMissing = !form.firstname.trim() || !form.lastname.trim();
  // From Home's setup card: straight to choosing the photo.
  const pickedOnOpen = useRef(false);
  useEffect(() => {
    if (!route.params?.pickPhoto || pickedOnOpen.current) return;
    pickedOnOpen.current = true;
    handlePickAvatar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.pickPhoto]);

  const busy = mutation.isPending || avatarMutation.isPending || removeMutation.isPending;

  const save = () => {
    if (nameMissing) {
      setError('Enter your first and last name.');
      return;
    }
    setError('');
    mutation.mutate(form);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Edit profile" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.avatarBlock}>
            <Pressable
              onPress={handlePhotoPress}
              onLongPress={() => hasPhoto && setPhotoOptions(true)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={hasPhoto ? 'Photo options' : 'Add photo'}
            >
              <UserAvatar user={profile} name={profileName} size={96} imageSize={96} self />
              <View style={styles.cameraBadge}>
                {avatarMutation.isPending || removeMutation.isPending ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <AppIcon name="camera" size={15} color={colors.white} weight="fill" />
                )}
              </View>
            </Pressable>
            <Pressable onPress={handlePhotoPress} disabled={busy} hitSlop={8} accessibilityRole="button">
              <Text style={styles.changePhoto}>
                {avatarMutation.isPending ? 'Uploading…' : removeMutation.isPending ? 'Removing…' : hasPhoto ? 'Change photo' : 'Add photo'}
              </Text>
            </Pressable>
            <Text style={styles.photoHint}>JPG or PNG, up to 5 MB</Text>
          </View>

          <Text style={styles.sectionTitle}>Name</Text>
          <View style={styles.row2}>
            <View style={styles.flex}>
              <FormField label="First name" value={form.firstname} onChangeText={update('firstname')} autoCapitalize="words" placeholder="First name" />
            </View>
            <View style={styles.flex}>
              <FormField label="Last name" value={form.lastname} onChangeText={update('lastname')} autoCapitalize="words" placeholder="Last name" />
            </View>
          </View>

          <Text style={styles.sectionTitle}>Contact</Text>
          <FormField label="Email" value={String(profile.email ?? '')} locked />
          <FormField
            label="Mobile number"
            value={String(profile.mobile ?? profile.phone ?? '')}
            locked
            hint="Email and mobile number can't be changed here, for your security."
          />

          <Text style={styles.sectionTitle}>Address</Text>
          <FormField label="Street address" value={form.address} onChangeText={update('address')} placeholder="House, road, area" />
          <View style={styles.row2}>
            <View style={styles.flex}>
              <FormField label="City" value={form.city} onChangeText={update('city')} placeholder="City" />
            </View>
            <View style={styles.zip}>
              <FormField label="Postal code" value={form.zip} onChangeText={update('zip')} placeholder="ZIP" autoCapitalize="characters" />
            </View>
          </View>
          <FormField label="State / region" value={form.state} onChangeText={update('state')} placeholder="State or region" />

          {error ? (
            <View style={styles.errorBanner}>
              <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [styles.saveButton, (!changed || busy) && styles.saveDisabled, pressed && changed && !busy && styles.pressed]}
            onPress={save}
            disabled={!changed || busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: !changed || busy }}
          >
            {mutation.isPending ? <ActivityIndicator color={colors.white} /> : <Text style={styles.saveText}>Save changes</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <PhotoOptionsSheet
        visible={photoOptions}
        onClose={() => setPhotoOptions(false)}
        onChoose={() => void handlePickAvatar()}
        onRemove={() => removeMutation.mutate()}
      />
      <AvatarCropper
        photo={framing}
        onCancel={() => setFraming(null)}
        onDone={(crop) => {
          if (framing) avatarMutation.mutate({ uri: framing.uri, name: framing.name, type: framing.type, crop });
          setFraming(null);
        }}
      />
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    avatarBlock: {
      marginTop: spacing.s,
      alignItems: 'center',
    },
    cameraBadge: {
      position: 'absolute',
      right: 0,
      bottom: 2,
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderWidth: 3,
      borderColor: colors.background,
    },
    changePhoto: {
      marginTop: spacing.s + 4,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    photoHint: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    row2: {
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    zip: {
      width: '38%',
    },
    errorBanner: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    saveButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    saveDisabled: {
      opacity: 0.45,
    },
    saveText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
