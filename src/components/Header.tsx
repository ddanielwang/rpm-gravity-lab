import { memo, useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { Icon } from './Icon'

interface HeaderProps {
  computing: boolean
  canOpenReport: boolean
  onOpenGuide: () => void
  onOpenReport: () => void
  onOpenFigures: () => void
}

function HeaderBase({
  computing,
  canOpenReport,
  onOpenGuide,
  onOpenReport,
  onOpenFigures,
}: HeaderProps) {
  const { t, locale, setLocale } = useI18n()
  const [labAvailable, setLabAvailable] = useState(false)
  const staticLabLinks = typeof window !== 'undefined' && window.location.pathname.startsWith('/design')

  useEffect(() => {
    let mounted = true
    fetch('/api/health', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (mounted) setLabAvailable(Boolean(payload?.ok && payload?.device?.name === 'im600-V3.13'))
      })
      .catch(() => {
        if (mounted) setLabAvailable(false)
      })
    return () => { mounted = false }
  }, [])

  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-copy">
          <div className="brand-line">
            <h1>{t('app.name')}</h1>
            <span className="brand-chip">SO(3)</span>
          </div>
          <p>{t('app.tagline')}</p>
        </div>
      </div>

      {labAvailable || staticLabLinks ? (
        <nav className="header-lab-links" aria-label="Laboratory modules">
          <a href="/">Home</a>
          <a href="/measure/">Inertia Measurement</a>
          <a href="/figures/">Figures &amp; Report</a>
        </nav>
      ) : null}

      <div className="header-center">
        <span className="header-eyebrow">{t('app.eyebrow')}</span>
        <span className={`engine-status ${computing ? 'computing' : ''}`}>
          <span className="status-dot" />
          {computing ? t('header.computing') : t('header.synced')}
        </span>
      </div>

      <nav className="header-actions" aria-label={t('aria.primaryNav')}>
        <button
          type="button"
          className="header-button"
          onClick={onOpenGuide}
          title={t('header.coordinates')}
          aria-label={t('aria.openCoordinates')}
        >
          <Icon name="info" size={16} />
          <span>{t('header.coordinates')}</span>
        </button>
        <button
          type="button"
          className="header-button"
          onClick={onOpenFigures}
          disabled={!canOpenReport}
          title={t('header.figures')}
          aria-label={t('header.figures')}
        >
          <Icon name="chart" size={16} />
          <span>{t('header.figures')}</span>
        </button>
        <button
          type="button"
          className="header-button report-button"
          onClick={onOpenReport}
          disabled={!canOpenReport}
          title={t('header.experimentReport')}
          aria-label={t('aria.openExperimentReport')}
        >
          <Icon name="chart" size={16} />
          <span>{t('header.experimentReport')}</span>
        </button>
        <div className="lang-switch" role="group" aria-label={t('header.language')}>
          <Icon name="globe" size={15} />
          <button
            type="button"
            className={locale === 'zh' ? 'active' : ''}
            onClick={() => setLocale('zh')}
            aria-pressed={locale === 'zh'}
            aria-label={t('aria.languageZh')}
          >
            中文
          </button>
          <span className="lang-divider" />
          <button
            type="button"
            className={locale === 'en' ? 'active' : ''}
            onClick={() => setLocale('en')}
            aria-pressed={locale === 'en'}
            aria-label={t('aria.languageEn')}
          >
            EN
          </button>
        </div>
      </nav>
    </header>
  )
}

export const Header = memo(HeaderBase)
