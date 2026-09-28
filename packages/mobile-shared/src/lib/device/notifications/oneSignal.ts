import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { OneSignal } from 'react-native-onesignal';
import { devicesApi } from '../../api/devices';
import { openNotificationLink } from '../../../app/navigation/notificationLinks';

export type PushPermissionStatus = 'granted' | 'denied' | 'unavailable';

let initialized = false;
let activeExternalId: string | null = null;
let lastSyncedSubscriptionKey = '';

function getAppId(): string {
  const configured =
    Constants.expoConfig?.extra?.oneSignalAppId ??
    Constants.manifest2?.extra?.expoClient?.extra?.oneSignalAppId ??
    process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID ??
    '';

  return String(configured).trim();
}

function supportsPush(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

async function registerCurrentSubscription(): Promise<void> {
  if (!activeExternalId) return;

  const subscriptionId = await OneSignal.User.pushSubscription.getIdAsync();
  if (!subscriptionId) return;

  const cacheKey = `${activeExternalId}:${subscriptionId}`;
  if (cacheKey === lastSyncedSubscriptionKey) return;

  try {
    await devicesApi.addDeviceToken({
      token: subscriptionId,
      platform: `onesignal-${Platform.OS}`,
    });
  } catch {
    // Best effort, often racing a session being renewed: it is tried again on the next sync.
    return;
  }

  lastSyncedSubscriptionKey = cacheKey;
}

export async function initializeOneSignal(): Promise<boolean> {
  if (!supportsPush()) return false;

  const appId = getAppId();
  if (appId === '') return false;
  if (initialized) return true;

  OneSignal.initialize(appId);
  // A tapped push opens the screen it is about, e.g. last month's statement.
  OneSignal.Notifications.addEventListener('click', (event: any) => {
    openNotificationLink(event?.notification?.additionalData);
  });
  OneSignal.User.pushSubscription.addEventListener('change', () => {
    void registerCurrentSubscription();
  });

  initialized = true;
  return true;
}

export async function syncOneSignalUser(user?: Record<string, any> | null): Promise<boolean> {
  const ready = await initializeOneSignal();
  if (!ready) return false;

  const externalId = user?.id ? String(user.id) : '';
  if (externalId === '') {
    activeExternalId = null;
    lastSyncedSubscriptionKey = '';
    OneSignal.logout();
    return true;
  }

  activeExternalId = externalId;
  OneSignal.login(externalId);

  const language = String(user?.language ?? user?.app_language ?? '').trim();
  if (language !== '') {
    OneSignal.User.setLanguage(language.slice(0, 2));
  }

  await registerCurrentSubscription();

  return true;
}

export async function requestPushPermission(): Promise<PushPermissionStatus> {
  const ready = await initializeOneSignal();
  if (!ready) return 'unavailable';

  const granted = await OneSignal.Notifications.requestPermission(true);
  if (!granted) return 'denied';

  OneSignal.User.pushSubscription.optIn();
  await registerCurrentSubscription();

  return 'granted';
}

export async function setPushSubscriptionEnabled(enabled: boolean): Promise<boolean> {
  const ready = await initializeOneSignal();
  if (!ready) return false;

  if (enabled) {
    OneSignal.User.pushSubscription.optIn();
    await registerCurrentSubscription();
  } else {
    OneSignal.User.pushSubscription.optOut();
  }

  return true;
}

export async function getPushPermissionState(): Promise<{
  configured: boolean;
  granted: boolean;
  optedIn: boolean;
}> {
  const ready = await initializeOneSignal();
  if (!ready) {
    return {
      configured: false,
      granted: false,
      optedIn: false,
    };
  }

  const [granted, optedIn] = await Promise.all([
    OneSignal.Notifications.getPermissionAsync(),
    OneSignal.User.pushSubscription.getOptedInAsync(),
  ]);

  return {
    configured: true,
    granted,
    optedIn,
  };
}
