type LocationCountryOptions = {
  timeoutMs?: number;
  forceRefresh?: boolean;
};

const DEFAULT_TIMEOUT_MS = 5000;

let resolved = false;
let cachedCountryCode: string | undefined;
let pendingRequest: Promise<string | undefined> | null = null;

function normalizeCountryCode(value: unknown): string | undefined {
  const code = String(value ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : undefined;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('location-timeout')), timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

async function requestGpsCountryCode(timeoutMs: number): Promise<string | undefined> {
  try {
    const Location = await import('expo-location');

    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted' && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (permission.status !== 'granted') return undefined;

    const lastKnown = await Location.getLastKnownPositionAsync();
    const current =
      lastKnown ??
      (await withTimeout(
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          mayShowUserSettingsDialog: true,
        }),
        timeoutMs,
      ));

    if (!current?.coords) return undefined;

    const geocoded = await withTimeout(
      Location.reverseGeocodeAsync({
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      }),
      timeoutMs,
    );

    const first = geocoded?.[0];
    return normalizeCountryCode(first?.isoCountryCode);
  } catch {
    return undefined;
  }
}

export async function detectCountryCodeByGps(
  options: LocationCountryOptions = {},
): Promise<string | undefined> {
  const timeoutMs = Math.max(1500, Number(options.timeoutMs ?? DEFAULT_TIMEOUT_MS));
  const forceRefresh = options.forceRefresh === true;

  if (!forceRefresh && resolved) return cachedCountryCode;
  if (!forceRefresh && pendingRequest) return pendingRequest;

  pendingRequest = requestGpsCountryCode(timeoutMs)
    .then((code) => {
      cachedCountryCode = code;
      resolved = true;
      return code;
    })
    .finally(() => {
      pendingRequest = null;
    });

  return pendingRequest;
}
