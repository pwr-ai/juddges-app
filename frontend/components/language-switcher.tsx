'use client';

import { Globe, Check, ChevronsUpDown } from 'lucide-react';
import { useLanguage, useTranslation } from '@/contexts/LanguageContext';
import type { LocaleCode } from '@/lib/i18n/types';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface LanguageSwitcherProps {
  /** Show the full language name, or just the two-letter code */
  showFullName?: boolean;
  /** Kept for API compatibility; flags are no longer drawn. */
  showFlag?: boolean;
  /** Full-width row for the sidebar footer */
  compact?: boolean;
  /** Custom className */
  className?: string;
  /** Align dropdown menu */
  align?: 'start' | 'center' | 'end';
}

/**
 * Language switcher: a menu of the available interface languages.
 * Updates the UI language and persists the selection.
 */
export function LanguageSwitcher({
  showFullName = true,
  compact = false,
  className,
  align = 'end',
}: LanguageSwitcherProps) {
  const { locale, config, availableLocales, setLocale, isRTL } = useLanguage();
  const { t } = useTranslation();

  const handleLocaleChange = (newLocale: LocaleCode) => {
    setLocale(newLocale);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            'gap-2 px-2 font-normal text-ink-soft hover:bg-muted hover:text-foreground active:bg-border/70',
            compact && 'w-full justify-start pointer-coarse:h-11',
            isRTL && 'flex-row-reverse',
            className
          )}
          aria-label={`${t('navigation.language')}: ${config.nativeName}`}
        >
          <Globe className="size-4 text-ink-muted" aria-hidden />
          <span className={cn(compact && 'flex-1 text-left')}>
            {showFullName || compact ? config.nativeName : config.code.toUpperCase()}
          </span>
          <ChevronsUpDown className="size-4 text-ink-muted" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={compact ? 'start' : align}
        side={compact ? 'top' : 'bottom'}
        className="min-w-40"
      >
        {availableLocales.map((localeConfig) => (
          <DropdownMenuItem
            key={localeConfig.code}
            onClick={() => handleLocaleChange(localeConfig.code)}
            lang={localeConfig.code}
            className="flex cursor-pointer items-center justify-between gap-4"
          >
            <span className="flex flex-col">
              <span>{localeConfig.nativeName}</span>
              {localeConfig.nativeName !== localeConfig.englishName && (
                <span className="text-xs text-ink-muted">{localeConfig.englishName}</span>
              )}
            </span>
            <Check
              aria-hidden
              className={cn(
                'size-4 text-foreground',
                locale === localeConfig.code ? 'opacity-100' : 'opacity-0'
              )}
            />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Full-width language row for the sidebar footer
 */
export function LanguageSwitcherMinimal({ className }: { className?: string }) {
  return <LanguageSwitcher compact className={className} />;
}

/**
 * Language switcher button group variant
 * Displays all languages as inline buttons
 */
export function LanguageSwitcherButtons({ className }: { className?: string }) {
  const { locale, availableLocales, setLocale } = useLanguage();

  return (
    <div className={cn('flex items-center gap-1', className)}>
      {availableLocales.map((localeConfig) => (
        <Button
          key={localeConfig.code}
          variant={locale === localeConfig.code ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => setLocale(localeConfig.code)}
          aria-pressed={locale === localeConfig.code}
          title={localeConfig.nativeName}
          className="px-2"
        >
          {localeConfig.code.toUpperCase()}
        </Button>
      ))}
    </div>
  );
}
