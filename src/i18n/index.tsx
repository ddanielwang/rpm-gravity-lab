import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import zh, { type Dict } from './zh'
import en from './en'
import type { Locale } from '../types'

const dictionaries: Record<Locale, Record<keyof Dict, string>> = { zh, en }
const LOCALE_KEY = 'rpm-gravity-lab.locale'

type Vars = Record<string, string | number>

interface I18nValue {
  locale: Locale
  setLocale: (locale: Locale) => void
  toggleLocale: () => void
  t: (key: keyof Dict | string, vars?: Vars) => string
  num: (value: number, digits?: number) => string
  unitNumber: (value: number, digits?: number) => string
  dateTime: (date: Date) => string
  localeTag: string
}

const I18nContext = createContext<I18nValue | null>(null)

function readInitialLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(LOCALE_KEY)
    if (stored === 'zh' || stored === 'en') return stored
  } catch {
    /* storage can be unavailable in hardened browser contexts */
  }
  return 'en'
}

function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = vars[key]
    return value === undefined ? `{${key}}` : String(value)
  })
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readInitialLocale)

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    try {
      window.localStorage.setItem(LOCALE_KEY, next)
      window.localStorage.setItem('trajviz.lang', next)
      window.localStorage.setItem('rpm-lab-lang', next)
    } catch {
      /* memory is optional */
    }
  }, [])

  const toggleLocale = useCallback(() => {
    setLocaleState((current) => {
      const next: Locale = current === 'zh' ? 'en' : 'zh'
      try {
        window.localStorage.setItem(LOCALE_KEY, next)
        window.localStorage.setItem('trajviz.lang', next)
        window.localStorage.setItem('rpm-lab-lang', next)
      window.localStorage.setItem('trajviz.lang', next)
      window.localStorage.setItem('rpm-lab-lang', next)
      } catch {
        /* memory is optional */
      }
      return next
    })
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
  }, [locale])

  const num = useMemo(() => {
    return (value: number, digits = 1) => {
      if (!Number.isFinite(value)) return '–'
      const abs = Math.abs(value)
      if (abs !== 0 && abs < 1e-6) {
        return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
          notation: 'scientific',
          maximumSignificantDigits: 2,
        }).format(value)
      }
      if (abs !== 0 && abs < 10 ** -digits) {
        return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
          maximumSignificantDigits: 2,
        }).format(value)
      }
      return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
        maximumFractionDigits: digits,
      }).format(value)
    }
  }, [locale])

  const unitNumber = useMemo(
    () =>
      (value: number, digits = 2) =>
        new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
          maximumFractionDigits: digits,
        }).format(value),
    [locale],
  )

  const t = useCallback(
    (key: keyof Dict | string, vars?: Vars) => {
      const dictionary = dictionaries[locale]
      const template = (dictionary as Record<string, string>)[key as string]
      if (template === undefined) {
        if (import.meta.env.DEV) console.warn(`[i18n] missing key: ${key}`)
        return String(key)
      }
      return interpolate(template, vars)
    },
    [locale],
  )

  const dateTime = useCallback(
    (date: Date) =>
      new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(date),
    [locale],
  )

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t,
      num,
      unitNumber,
      dateTime,
      localeTag: locale === 'zh' ? 'zh-CN' : 'en-US',
    }),
    [locale, setLocale, toggleLocale, t, num, unitNumber, dateTime],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used inside I18nProvider')
  return value
}

export type { I18nValue }
