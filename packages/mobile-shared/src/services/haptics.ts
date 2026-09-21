import { Platform } from 'react-native';

/*
 * The small taps the phone gives back when something happens. They are a courtesy,
 * never a requirement: a build without the native module, a browser, or a phone
 * with vibration switched off all carry on silently.
 */

type HapticsModule = typeof import('expo-haptics');

let cached: HapticsModule | null | undefined;

function load(): HapticsModule | null {
  if (cached !== undefined) return cached;
  if (Platform.OS === 'web') {
    cached = null;
    return cached;
  }
  try {
    // A build made before this module was added simply has nothing to call.
    cached = require('expo-haptics') as HapticsModule;
  } catch {
    cached = null;
  }
  return cached;
}

function run(play: (module: HapticsModule) => Promise<void> | void) {
  const module = load();
  if (!module) return;
  try {
    void Promise.resolve(play(module)).catch(() => undefined);
  } catch {
    // A phone that cannot buzz is not a problem worth reporting.
  }
}

export const haptics = {
  /** Moving between things: a tab, a key, an item in a list. */
  select() {
    run((module) => module.selectionAsync());
  },
  /** A button that does something, e.g. paying or confirming. */
  tap() {
    run((module) => module.impactAsync(module.ImpactFeedbackStyle.Light));
  },
  /** A heavier change, e.g. freezing a card. */
  press() {
    run((module) => module.impactAsync(module.ImpactFeedbackStyle.Medium));
  },
  /** It worked. */
  success() {
    run((module) => module.notificationAsync(module.NotificationFeedbackType.Success));
  },
  /** It did not work, e.g. a wrong PIN. */
  error() {
    run((module) => module.notificationAsync(module.NotificationFeedbackType.Error));
  },
};
