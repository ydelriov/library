import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import esCO from './locales/es-CO.json';

export const DEFAULT_LANGUAGE = 'es-CO';

const resources = {
  'es-CO': { translation: esCO },
} as const;

type SupportedLanguage = keyof typeof resources;

function isSupported(tag: string | null | undefined): tag is SupportedLanguage {
  return tag != null && tag in resources;
}

function detectLanguage(): SupportedLanguage {
  const deviceTag = getLocales()[0]?.languageTag;
  return isSupported(deviceTag) ? deviceTag : DEFAULT_LANGUAGE;
}

const i18n = createInstance();

void i18n.use(initReactI18next).init({
  resources,
  lng: detectLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: Object.keys(resources),
  initAsync: false,
  interpolation: { escapeValue: false },
});

export default i18n;
