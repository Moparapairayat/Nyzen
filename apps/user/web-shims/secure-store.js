// expo-secure-store has no browser side. In the demo the same calls are kept,
// backed by localStorage, so every store in the app keeps working.
const memory = new Map();

const read = (key) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memory.has(key) ? memory.get(key) : null;
  }
};

export async function getItemAsync(key) {
  return read(key);
}

export async function setItemAsync(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    memory.set(key, String(value));
  }
}

export async function deleteItemAsync(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    memory.delete(key);
  }
}

export async function isAvailableAsync() {
  return true;
}

export const WHEN_UNLOCKED = 'whenUnlocked';
export const AFTER_FIRST_UNLOCK = 'afterFirstUnlock';
export const ALWAYS = 'always';

export default { getItemAsync, setItemAsync, deleteItemAsync, isAvailableAsync };
