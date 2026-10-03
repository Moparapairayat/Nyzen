import { useMemo, useSyncExternalStore } from 'react';
import { translateText } from '../i18n/i18n';
import type { LanguageApp } from '../i18n/i18n';
import { getLanguageSnapshot, subscribeLanguage } from '../storage/languageStore';

export function useLanguageCode() {
  return useSyncExternalStore(subscribeLanguage, getLanguageSnapshot, getLanguageSnapshot);
}

export function useLanguage(app: LanguageApp = 'user') {
  const language = useLanguageCode();

  return useMemo(
    () => ({
      language,
      t: (text: string) => translateText(text, language, app),
    }),
    [app, language],
  );
}

