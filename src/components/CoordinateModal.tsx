import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { Icon } from './Icon'

type GuideTab = 'principles' | 'coordinates' | 'method'

export function CoordinateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const onCloseRef = useRef(onClose)
  const [activeTab, setActiveTab] = useState<GuideTab>('principles')

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (open) setActiveTab('principles')
  }, [open])

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  if (!open) return null

  const coordinateSections = [
    { title: t('coordinate.sphereTitle'), body: t('coordinate.sphereBody') },
    {
      title: t('coordinate.singleTitle'),
      body: t('coordinate.singleBody'),
      formula: t('coordinate.formulaSingle'),
    },
    {
      title: t('coordinate.dualTitle'),
      body: t('coordinate.dualBody'),
      formula: t('coordinate.formulaDual'),
    },
    { title: t('coordinate.heatTitle'), body: t('coordinate.heatBody') },
    { title: t('coordinate.diagTitle'), body: t('coordinate.diagBody') },
    { title: t('coordinate.centrifugeTitle'), body: t('coordinate.centrifugeBody') },
    { title: t('coordinate.signTitle'), body: t('coordinate.signBody') },
  ]

  const principles = [
    {
      title: t('principles.rotationTitle'),
      intuition: t('principles.rotationIntuition'),
      method: t('principles.rotationMethod'),
      limit: t('principles.rotationLimit'),
      formula: t('principles.rotationFormula'),
    },
    {
      title: t('principles.residualTitle'),
      intuition: t('principles.residualIntuition'),
      method: t('principles.residualMethod'),
      limit: t('principles.residualLimit'),
      formula: t('principles.residualFormula'),
    },
    {
      title: t('principles.heatTitle'),
      intuition: t('principles.heatIntuition'),
      method: t('principles.heatMethod'),
      limit: t('principles.heatLimit'),
      formula: t('principles.heatFormula'),
    },
    {
      title: t('principles.performanceTitle'),
      intuition: t('principles.performanceIntuition'),
      method: t('principles.performanceMethod'),
      limit: t('principles.performanceLimit'),
      formula: '',
    },
    {
      title: t('principles.centrifugeTitle'),
      intuition: t('principles.centrifugeIntuition'),
      method: t('principles.centrifugeMethod'),
      limit: t('principles.centrifugeLimit'),
      formula: t('principles.centrifugeFormula'),
    },
    {
      title: t('principles.reportTitle'),
      intuition: t('principles.reportIntuition'),
      method: t('principles.reportMethod'),
      limit: t('principles.reportLimit'),
      formula: '',
    },
  ]

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="modal coordinate-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <div className="eyebrow">{t('guide.subtitle')}</div>
            <h2 id="guide-title">{t('guide.title')}</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label={t('guide.close')}
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="guide-tabs" role="tablist" aria-label={t('guide.title')}>
          <button
            type="button"
            role="tab"
            id="guide-tab-principles"
            aria-selected={activeTab === 'principles'}
            aria-controls="guide-panel-principles"
            className={`guide-tab ${activeTab === 'principles' ? 'active' : ''}`}
            onClick={() => setActiveTab('principles')}
          >
            <Icon name="spark" size={14} />
            {t('guide.tabPrinciples')}
          </button>
          <button
            type="button"
            role="tab"
            id="guide-tab-coordinates"
            aria-selected={activeTab === 'coordinates'}
            aria-controls="guide-panel-coordinates"
            className={`guide-tab ${activeTab === 'coordinates' ? 'active' : ''}`}
            onClick={() => setActiveTab('coordinates')}
          >
            <Icon name="grid" size={14} />
            {t('guide.tabCoordinates')}
          </button>
          <button
            type="button"
            role="tab"
            id="guide-tab-method"
            aria-selected={activeTab === 'method'}
            aria-controls="guide-panel-method"
            className={`guide-tab ${activeTab === 'method' ? 'active' : ''}`}
            onClick={() => setActiveTab('method')}
          >
            <Icon name="info" size={14} />
            {t('guide.tabMethod')}
          </button>
        </div>

        <div className="modal-body guide-body">
          {activeTab === 'principles' ? (
            <div
              id="guide-panel-principles"
              role="tabpanel"
              aria-labelledby="guide-tab-principles"
            >
              <p className="guide-intro">{t('guide.principlesIntro')}</p>
              <div className="principle-grid">
                {principles.map((principle) => (
                  <section key={principle.title} className="principle-card">
                    <h3>{principle.title}</h3>
                    <div className="principle-block">
                      <span className="principle-label">{t('guide.intuitionLabel')}</span>
                      <p>{principle.intuition}</p>
                    </div>
                    <div className="principle-block">
                      <span className="principle-label">{t('guide.methodLabel')}</span>
                      <p>{principle.method}</p>
                    </div>
                    <div className="principle-block">
                      <span className="principle-label">{t('guide.limitLabel')}</span>
                      <p>{principle.limit}</p>
                    </div>
                    {principle.formula ? (
                      <code className="formula principle-formula">{principle.formula}</code>
                    ) : null}
                  </section>
                ))}
              </div>
            </div>
          ) : activeTab === 'coordinates' ? (
            <div
              id="guide-panel-coordinates"
              role="tabpanel"
              aria-labelledby="guide-tab-coordinates"
              className="coordinate-grid"
            >
              {coordinateSections.map((section) => (
                <section key={section.title} className="coordinate-section">
                  <h3>{section.title}</h3>
                  <p>{section.body}</p>
                  {section.formula ? <code className="formula">{section.formula}</code> : null}
                </section>
              ))}
            </div>
          ) : (
            <div
              id="guide-panel-method"
              role="tabpanel"
              aria-labelledby="guide-tab-method"
            >
              <p className="guide-intro">{t('analysis.methodSub')}</p>
              <div className="principle-grid">
                <section className="principle-card">
                  <h3>{t('analysis.methodToggle')}</h3>
                  <p className="method-body">{t('analysis.methodBody')}</p>
                  <p className="method-body">{t('analysis.methodBody2')}</p>
                </section>
              </div>
            </div>
          )}
        </div>

        <footer className="modal-footer">
          <span className="modal-formula">{t('guide.footer')}</span>
          <span>SO(3) · g = 9.80665 m/s²</span>
        </footer>
      </div>
    </div>
  )
}
