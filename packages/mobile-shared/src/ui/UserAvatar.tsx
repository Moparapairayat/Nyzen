import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  ImageSourcePropType,
  ImageStyle,
  Platform,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { userImages } from '../assets/userImages';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts } from './theme';

type UserLike = {
  firstname?: string;
  lastname?: string;
  name?: string;
  image?: string;
  avatar?: string;
  image_url?: string;
  profile_image?: string;
  image_src?: string;
  profile_photo_path?: string;
};

type UserAvatarProps = {
  user?: UserLike | null;
  name?: string;
  size?: number;
  imageSize?: number;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  textStyle?: StyleProp<TextStyle>;
  fallbackSource?: ImageSourcePropType;
  /**
   * The signed-in user's own avatar: with no photo it shows the default avatar picture, filling
   * the circle. Anyone else (merchants, recipients, payers) gets tinted initials instead.
   */
  self?: boolean;
  /** Kept for older callers; initials are the default for anyone but the user now. */
  preferInitials?: boolean;
};

// Soft background / strong text pairs for initials, picked per name so the
// same person always gets the same colour.
const INITIALS_TONES = [
  { light: ['#E0F2EE', '#00695D'], dark: ['rgba(20,184,160,0.18)', '#5EDCC4'] },
  { light: ['#FBF1DC', '#8A5A00'], dark: ['rgba(240,198,116,0.18)', '#F0C674'] },
  { light: ['#E3ECFF', '#1D4ED8'], dark: ['rgba(96,165,250,0.18)', '#93C5FD'] },
  { light: ['#FDE7EF', '#B4235A'], dark: ['rgba(244,114,182,0.18)', '#F9A8D4'] },
  { light: ['#F0F7F6', '#17645A'], dark: ['rgba(78, 236, 215, 0.18)', '#CCE6E2'] },
  { light: ['#E6F6EA', '#166534'], dark: ['rgba(74,222,128,0.18)', '#86EFAC'] },
];

function toneForName(name: string, isDark: boolean): { background: string; text: string } {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) >>> 0;
  }
  const tone = INITIALS_TONES[hash % INITIALS_TONES.length];
  const [background, text] = isDark ? tone.dark : tone.light;
  return { background, text };
}

const invalidValues = new Set(['', 'null', 'undefined', 'none', 'n/a', 'na']);

const avatarKeys: Array<keyof UserLike> = [
  'image_url',
  'profile_image',
  'avatar',
  'image',
  'image_src',
  'profile_photo_path',
];

function resolveApiOrigin() {
  const raw = String(
    process.env.EXPO_PUBLIC_API_BASE_URL ?? process.env.EXPO_PUBLIC_API_URL ?? '',
  ).trim();

  if (raw) {
    const withProtocol = /^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`;
    try {
      const parsed = new URL(withProtocol);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      // Ignore malformed value and fallback to local dev origin.
    }
  }

  const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
  return `http://${host}:8000`;
}

function normalizeAvatarUri(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;

  const value = raw.trim();
  if (!value || invalidValues.has(value.toLowerCase())) return null;
  const apiOrigin = resolveApiOrigin();

  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      const apiParsed = new URL(apiOrigin);
      if (
        parsed.host !== apiParsed.host &&
        parsed.pathname.toLowerCase().startsWith('/storage/')
      ) {
        return `${apiOrigin}${parsed.pathname}${parsed.search}`;
      }
    } catch {
      // Ignore malformed urls and return raw value below.
    }
    return value;
  }

  if (/^(data:image\/|file:\/\/|content:\/\/|asset:\/\/)/i.test(value)) {
    return value;
  }

  if (value.startsWith('//')) {
    return `https:${value}`;
  }

  const normalizedPath = value.replace(/^\/+/, '');
  if (!normalizedPath) return null;

  const lowerPath = normalizedPath.toLowerCase();
  if (normalizedPath.startsWith('public/')) {
    return `${apiOrigin}/storage/${normalizedPath.slice('public/'.length)}`;
  }

  if (lowerPath.startsWith('storage/')) {
    return `${apiOrigin}/${normalizedPath}`;
  }

  // Laravel commonly stores relative avatar paths like "avatars/abc.jpg" on the public disk.
  if (lowerPath.startsWith('avatars/') || lowerPath.startsWith('profile-photos/')) {
    return `${apiOrigin}/storage/${normalizedPath}`;
  }

  return `${apiOrigin}/${normalizedPath}`;
}

function resolveRemoteUri(user?: UserLike | null): string | null {
  if (!user) return null;

  for (const key of avatarKeys) {
    const uri = normalizeAvatarUri(user[key]);
    if (uri) return uri;
  }

  return null;
}

/** Whether the user has put up a photo of their own (not the default picture). */
export function hasAvatarPhoto(user?: UserLike | null): boolean {
  return Boolean(resolveRemoteUri(user));
}

function resolveName(user?: UserLike | null, explicitName?: string): string {
  const direct = String(explicitName ?? '').trim();
  if (direct) return direct;

  const full = [user?.firstname, user?.lastname]
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
    .join(' ');
  if (full) return full;

  const fallback = String(user?.name ?? '').trim();
  return fallback || 'User';
}

function initialsFromName(name: string): string {
  const parts = name
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (!parts.length) return 'U';

  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function UserAvatar({
  user,
  name,
  size = 48,
  imageSize,
  style,
  imageStyle,
  textStyle,
  fallbackSource = userImages.profileAvatarDefault,
  self = false,
}: UserAvatarProps) {
  const { colors, isDark } = useTheme();
  const resolvedName = useMemo(() => resolveName(user, name), [name, user]);
  const initials = useMemo(() => initialsFromName(resolvedName), [resolvedName]);
  const remoteUri = useMemo(() => resolveRemoteUri(user), [user]);
  const [remoteFailed, setRemoteFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setRemoteFailed(false);
  }, [remoteUri]);

  const resolvedImageSize = Math.max(12, Math.round(imageSize ?? size * 0.72));
  const canUseRemote = Boolean(remoteUri) && !remoteFailed;
  const canUseFallback = !canUseRemote && self && !fallbackFailed;
  const initialsTone = useMemo(() => toneForName(resolvedName, isDark), [resolvedName, isDark]);
  const showsInitials = !canUseRemote && !canUseFallback;

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor:
            showsInitials
              ? initialsTone.background
              : isDark
                ? 'rgba(255,255,255,0.08)'
                : colors.surfaceAlt,
          borderColor: showsInitials ? 'transparent' : isDark ? colors.borderLight : colors.border,
        },
        style,
      ]}
    >
      {canUseRemote ? (
        <Image
          source={{ uri: String(remoteUri) }}
          style={[styles.image, { width: resolvedImageSize, height: resolvedImageSize }, imageStyle]}
          resizeMode="cover"
          onError={() => setRemoteFailed(true)}
        />
      ) : canUseFallback ? (
        <Image
          source={fallbackSource}
          style={[styles.image, { width: size, height: size }, imageStyle]}
          resizeMode="cover"
          onError={() => setFallbackFailed(true)}
        />
      ) : (
        <Text
          style={[
            styles.initials,
            {
              color: initialsTone.text,
              fontSize: Math.max(12, Math.round(size * 0.34)),
            },
            textStyle,
          ]}
          numberOfLines={1}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
  },
  image: {
    borderRadius: 999,
  },
  initials: {
    fontFamily: fonts.bold,
    letterSpacing: 0.4,
  },
});
