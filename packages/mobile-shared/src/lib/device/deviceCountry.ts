/**
 * Where the phone is from, without asking for any permission: the SIM card's country and the
 * phone's Region setting. Both need native code that older app builds don't have, so each is
 * loaded only if present and simply gives nothing otherwise.
 */

let cellular: any = null;
try {
  cellular = require('expo-cellular');
} catch {
  cellular = null;
}

let localization: any = null;
try {
  localization = require('expo-localization');
} catch {
  localization = null;
}

function isoCode(value: unknown): string | undefined {
  const code = String(value ?? '')
    .trim()
    .toUpperCase();
  // iOS answers "--" once carrier details stopped being shared; anything else not two letters is noise.
  return /^[A-Z]{2}$/.test(code) ? code : undefined;
}

/** The country of the SIM card, or undefined with no SIM, on iOS 16+, or in a browser. */
export async function getSimCountryCode(): Promise<string | undefined> {
  try {
    return isoCode(await cellular?.getIsoCountryCodeAsync?.());
  } catch {
    return undefined;
  }
}

/** The phone's Region setting, which stays put when someone switches the language to English. */
export function getRegionCountryCode(): string | undefined {
  try {
    return isoCode(localization?.getLocales?.()?.[0]?.regionCode);
  } catch {
    return undefined;
  }
}
