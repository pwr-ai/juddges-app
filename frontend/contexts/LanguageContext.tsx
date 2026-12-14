'use client';

import React, {
  createContext,
  useContext,
  useCallback,
  useMemo,
  useState,
  useEffect,
  useSyncExternalStore,
} from 'react';
import type {
  LocaleCode,
  LocaleConfig,
  TextDirection,
  Translations,
  TranslationKey,
  InterpolationValues,
} from '@/lib/i18n/types';
import {
  DEFAULT_LOCALE,
  getBestLocale,
  getLocaleConfig,
  getAvailableLocales,
  isRTL,
  persistLocale,
} from '@/lib/i18n/config';
import { getTranslations } from '@/lib/i18n/translations';
import { setTrackLocale } from '@/lib/analytics/track';
import {
  createTranslator,
  formatNumber,
  formatDate,
  formatCurrency,
  formatRelativeTime,
} from '@/lib/i18n/utils';

/**
 * Language context value interface
 */
interface LanguageContextValue {
  /** Current locale code */
  locale: LocaleCode;
  /** Current locale configuration */
  config: LocaleConfig;
  /** Text direction (ltr or rtl) */
  direction: TextDirection;
  /** Whether current locale is RTL */
  isRTL: boolean;
  /** All current locale translations */
  translations: Translations;
  /** Available locales for switching */
  availableLocales: LocaleConfig[];

  /** Translation function */
  t: (key: TranslationKey, values?: InterpolationValues) => string;
  /** Check if translation exists */
  hasTranslation: (key: TranslationKey) => boolean;
  /** Get all translations for a namespace */
  getNamespace: <K extends keyof Translations>(namespace: K) => Translations[K];

  /** Change the current locale */
  setLocale: (locale: LocaleCode) => void;

  /** Formatting functions */
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (date: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
  formatCurrency: (value: number, currency?: string) => string;
  formatRelativeTime: (date: Date | string | number) => string;
}

// Browser state read here never notifies, so there is nothing to subscribe to.
const subscribeNoop = () => () => {};

const LanguageContext = createContext<LanguageContextValue | null>(null);

interface LanguageProviderProps {
  children: React.ReactNode;
  /** Override initial locale (for testing/SSR) */
  initialLocale?: LocaleCode;
}

/**
 * Language provider component
 *
 * Provides language configuration and translation functions to all child components.
 * The locale is determined by:
 * 1. initialLocale prop (if provided)
 * 2. Persisted preference in localStorage
 * 3. Browser language detection
 * 4. Default locale ('en')
 */
export function LanguageProvider({ children, initialLocale }: LanguageProviderProps) {
  // `chosen` is the locale fixed by initialLocale or by setLocale. Until then
  // the locale is detected from storage/browser. useSyncExternalStore serves
  // the default locale (and isHydrated=false) while hydrating and the detected
  // one right after, so there is no hydration mismatch and no setState-in-effect.
  const [chosen, setChosen] = useState<LocaleCode | null>(initialLocale ?? null);
  const detected = useSyncExternalStore(subscribeNoop, getBestLocale, () => DEFAULT_LOCALE);
  const locale = chosen ?? detected;
  const isHydrated = useSyncExternalStore(subscribeNoop, () => true, () => false);

  // Update HTML attributes when locale changes
  useEffect(() => {
    if (isHydrated) {
      const config = getLocaleConfig(locale);
      document.documentElement.lang = locale;
      document.documentElement.dir = config.direction;

      // Add/remove RTL class for styling
      if (config.direction === 'rtl') {
        document.documentElement.classList.add('rtl');
      } else {
        document.documentElement.classList.remove('rtl');
      }
    }
  }, [locale, isHydrated]);

  // Stamp the active locale on every app_events flush, including events
  // tracked outside React (lib/api modules) that cannot read this context.
  useEffect(() => {
    if (isHydrated) setTrackLocale(locale);
  }, [locale, isHydrated]);

  // Set locale and persist
  const setLocale = useCallback((newLocale: LocaleCode) => {
    setChosen(newLocale);
    persistLocale(newLocale);
  }, []);

  // Create translator for current locale
  const translator = useMemo(() => createTranslator(locale), [locale]);

  // Memoize formatting functions bound to current locale
  const formatNumberFn = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) => formatNumber(value, locale, options),
    [locale]
  );

  const formatDateFn = useCallback(
    (date: Date | string | number, options?: Intl.DateTimeFormatOptions) =>
      formatDate(date, locale, options),
    [locale]
  );

  const formatCurrencyFn = useCallback(
    (value: number, currency?: string) => formatCurrency(value, locale, currency),
    [locale]
  );

  const formatRelativeTimeFn = useCallback(
    (date: Date | string | number) => formatRelativeTime(date, locale),
    [locale]
  );

  // Build context value
  const value = useMemo<LanguageContextValue>(() => {
    const config = getLocaleConfig(locale);
    const translations = getTranslations(locale);

    return {
      locale,
      config,
      direction: config.direction,
      isRTL: isRTL(locale),
      translations,
      availableLocales: getAvailableLocales(),

      t: translator.t,
      hasTranslation: translator.hasTranslation,
      getNamespace: translator.getNamespace,

      setLocale,

      formatNumber: formatNumberFn,
      formatDate: formatDateFn,
      formatCurrency: formatCurrencyFn,
      formatRelativeTime: formatRelativeTimeFn,
    };
  }, [locale, translator, setLocale, formatNumberFn, formatDateFn, formatCurrencyFn, formatRelativeTimeFn]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

/**
 * Hook to access language context
 *
 * @throws Error if used outside of LanguageProvider
 */
export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);

  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }

  return context;
}

/**
 * Translator of the nearest LanguageProvider, or of the default locale when
 * there is none. For shared components that also render outside the provider
 * (tests, isolated surfaces) and must not throw there.
 */
export function useOptionalTranslation(): {
  t: (key: TranslationKey, values?: InterpolationValues) => string;
  locale: LocaleCode;
} {
  const context = useContext(LanguageContext);
  const fallback = useMemo(() => createTranslator(DEFAULT_LOCALE), []);
  return context
    ? { t: context.t, locale: context.locale }
    : { t: fallback.t, locale: DEFAULT_LOCALE };
}

/**
 * Hook to get the translation function only
 * Useful for components that only need translations
 */
export function useTranslation() {
  const { t, hasTranslation, getNamespace, locale } = useLanguage();
  return { t, hasTranslation, getNamespace, locale };
}

/**
 * Hook to get formatting functions only
 * Useful for components that only need formatting
 */
export function useFormatting() {
  const {
    formatNumber,
    formatDate,
    formatCurrency,
    formatRelativeTime,
    locale,
  } = useLanguage();

  return { formatNumber, formatDate, formatCurrency, formatRelativeTime, locale };
}

/**
 * Hook to check if current locale is RTL
 */
export function useIsRTL(): boolean {
  const { isRTL } = useLanguage();
  return isRTL;
}

/**
 * Hook to get current text direction
 */
export function useTextDirection(): TextDirection {
  const { direction } = useLanguage();
  return direction;
}
