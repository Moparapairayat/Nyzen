import * as SecureStore from 'expo-secure-store';

type RegistrationResumeItem = {
  email: string;
  verificationToken: string;
  expiresAt: number;
  firstName?: string;
  lastName?: string;
  username?: string;
  country?: string;
  mobileNumber?: string;
};

type RegistrationResumeMap = Record<string, RegistrationResumeItem>;

const STORE_KEY = 'registration_resume_store_v1';

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

async function readStore(): Promise<RegistrationResumeMap> {
  const raw = await SecureStore.getItemAsync(STORE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as RegistrationResumeMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeStore(data: RegistrationResumeMap) {
  await SecureStore.setItemAsync(STORE_KEY, JSON.stringify(data));
}

export const registrationResumeStore = {
  async getForEmail(email: string): Promise<RegistrationResumeItem | null> {
    const key = normalizeEmail(email);
    if (!key) return null;
    const store = await readStore();
    const item = store[key];
    if (!item) return null;
    if (typeof item.expiresAt !== 'number' || item.expiresAt <= Date.now()) {
      delete store[key];
      await writeStore(store);
      return null;
    }
    return item;
  },

  async set(item: RegistrationResumeItem) {
    const key = normalizeEmail(item.email);
    if (!key || !item.verificationToken) return;
    const store = await readStore();
    store[key] = {
      ...item,
      email: key,
      expiresAt: Number(item.expiresAt || 0),
    };
    await writeStore(store);
  },

  async clearForEmail(email: string) {
    const key = normalizeEmail(email);
    if (!key) return;
    const store = await readStore();
    if (!store[key]) return;
    delete store[key];
    await writeStore(store);
  },

  async clearAll() {
    await SecureStore.deleteItemAsync(STORE_KEY);
  },
};

