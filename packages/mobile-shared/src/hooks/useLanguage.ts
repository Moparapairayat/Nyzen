import { useMemo, useSyncExternalStore } from 'react';
import { translateText } from '../services/i18n';
import { getLanguageSnapshot, subscribeLanguage } from '../services/languageStore';

export function useLanguageCode() {
  return useSyncExternalStore(subscribeLanguage, getLanguageSnapshot, getLanguageSnapshot);
}

export function useLanguage() {
  const language = useLanguageCode();

  return useMemo(
    () => ({
      language,
      t: (text: string) => translateText(text, language),
    }),
    [language],
  );
}

