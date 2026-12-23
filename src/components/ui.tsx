import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'
import { useI18n } from '../i18n'

export function InfoTip({ text }: { text: string }) {
  const triggerRef = useRef<HTMLSpanElement | null>(null)
  const id = useId().replace(/:/g, '')
  const [tip, setTip] = useState<{ left: number; top: number; placement: 'top' | 'bottom' } | null>(null)

  const show = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const half = 118
    const left = Math.min(window.innerWidth - half - 8, Math.max(half + 8, rect.left + rect.width / 2))
    const placement = rect.top > 150 ? 'top' : 'bottom'
    setTip({ left, top: placement === 'top' ? rect.top - 8 : rect.bottom + 8, placement })
  }
  const hide = () => setTip(null)

  useEffect(() => {
    if (!tip) return
    const close = () => setTip(null)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [tip])

  return (
    <>
      <span
        ref={triggerRef}
        className="info-tip"
        aria-label={text}
        aria-describedby={tip ? `info-tip-${id}` : undefined}
        role="img"
        tabIndex={0}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        i
      </span>
      {tip
        ? createPortal(
            <span
              id={`info-tip-${id}`}
              className={`info-tip-tooltip placement-${tip.placement}`}
              style={{ left: tip.left, top: tip.top }}
              role="tooltip"
            >
              {text}
            </span>,
            document.body,
          )
        : null}
    </>
  )
}

export function PanelSection({
  icon,
  title,
  subtitle,
  right,
  children,
  className = '',
}: {
  icon?: IconName
  title: string
  subtitle?: string
  right?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`panel-section ${className}`}>
      <header className="section-head">
        <div className="section-title-wrap">
          {icon ? (
            <span className="section-icon">
              <Icon name={icon} size={15} />
            </span>
          ) : null}
          <div>
            <h3 className="section-title">{title}</h3>
            {subtitle ? <p className="section-sub">{subtitle}</p> : null}
          </div>
        </div>
        {right}
      </header>
      {children}
    </section>
  )
}

interface RangeFieldProps {
  label: string
  help?: string
  value: number
  min: number
  max: number
  step: number
  unit: string
  digits?: number
  onChange: (value: number) => void
  disabled?: boolean
  accent?: 'amber' | 'teal' | 'neutral'
  compact?: boolean
}

function fieldNumber(value: number, digits: number): string {
  if (!Number.isFinite(value)) return ''
  const fixed = value.toFixed(Math.min(20, Math.max(0, digits)))
  return fixed.includes('.')
    ? fixed.replace(/0+$/, '').replace(/\.$/, '')
    : fixed
}

export function RangeField({
  label,
  help,
  value,
  min,
  max,
  step,
  unit,
  digits = 2,
  onChange,
  disabled = false,
  accent = 'neutral',
  compact = false,
}: RangeFieldProps) {
  const [draft, setDraft] = useState<string>(() => fieldNumber(value, digits))
  const focusedRef = useRef(false)

  useEffect(() => {
    if (!focusedRef.current) setDraft(fieldNumber(value, digits))
  }, [value, digits])

  const commit = (raw: string) => {
    const parsed = Number.parseFloat(raw.trim().replace(/\s/g, '').replace(/,/g, ''))
    if (!Number.isFinite(parsed)) {
      setDraft(fieldNumber(value, digits))
      return
    }
    const clamped = Math.min(max, Math.max(min, parsed))
    onChange(clamped)
    setDraft(fieldNumber(clamped, digits))
  }

  const percent = max > min ? ((value - min) / (max - min)) * 100 : 0
  const style = { '--slider-fill': `${Math.max(0, Math.min(100, percent))}%` } as CSSProperties

  return (
    <div className={`range-field accent-${accent} ${compact ? 'compact' : ''} ${disabled ? 'disabled' : ''}`}>
      <div className="range-head">
        <label className="range-label">
          {label}
          {help ? <InfoTip text={help} /> : null}
        </label>
        <div className="range-value">
          {disabled ? (
            <span className="range-number">{draft}</span>
          ) : (
            <input
              className="range-number-input"
              type="text"
              inputMode="decimal"
              value={draft}
              aria-label={label}
              onFocus={() => {
                focusedRef.current = true
              }}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={(event) => {
                focusedRef.current = false
                commit(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  focusedRef.current = false
                  commit((event.target as HTMLInputElement).value)
                  ;(event.target as HTMLInputElement).blur()
                }
              }}
            />
          )}
          <span className="range-unit">{unit}</span>
        </div>
      </div>
      {!compact ? (
        <input
          className="range-input"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          style={style}
          aria-label={label}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      ) : null}
      {help ? <p className="range-help">{help}</p> : null}
    </div>
  )
}

interface SegmentedOption<T extends string> {
  value: T
  label: string
  hint?: string
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
  ariaLabel,
}: {
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
  size?: 'sm' | 'md'
  ariaLabel?: string
}) {
  return (
    <div className={`segmented segmented-${size}`} role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`segmented-item ${value === option.value ? 'active' : ''}`}
          title={option.hint}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function ToggleChip({
  label,
  checked,
  onChange,
  accent = 'neutral',
  icon,
}: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
  accent?: 'amber' | 'teal' | 'neutral'
  icon?: IconName
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`toggle-chip accent-${accent} ${checked ? 'checked' : ''}`}
      onClick={() => onChange(!checked)}
    >
      {icon ? <Icon name={icon} size={14} /> : <span className="toggle-dot" />}
      <span>{label}</span>
    </button>
  )
}

export function Badge({
  children,
  tone = 'neutral',
  dot = false,
}: {
  children: ReactNode
  tone?: 'neutral' | 'amber' | 'teal' | 'red' | 'green'
  dot?: boolean
}) {
  return (
    <span className={`badge tone-${tone}`}>
      {dot ? <span className="badge-dot" /> : null}
      {children}
    </span>
  )
}

export function IconButton({
  icon,
  label,
  onClick,
  variant = 'ghost',
  size = 36,
}: {
  icon: IconName
  label: string
  onClick: () => void
  variant?: 'ghost' | 'solid'
  size?: number
}) {
  return (
    <button
      type="button"
      className={`icon-button ${variant}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{ width: size, height: size }}
    >
      <Icon name={icon} size={Math.round(size * 0.46)} />
    </button>
  )
}

export function Collapsible({
  title,
  subtitle,
  children,
  defaultOpen = false,
  icon,
  action,
}: {
  title: string
  subtitle?: string
  children: ReactNode
  defaultOpen?: boolean
  icon?: IconName
  action?: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  const { t } = useI18n()
  return (
    <div className={`collapsible ${open ? 'open' : ''}`}>
      <div className="collapsible-head">
        <button
          type="button"
          className="collapsible-trigger"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((prev) => !prev)}
          aria-label={t('aria.collapse')}
        >
          {icon ? <Icon name={icon} size={14} /> : null}
          <span>
            <span className="collapsible-title">{title}</span>
            {subtitle ? <span className="collapsible-sub">{subtitle}</span> : null}
          </span>
          <span className="collapsible-hint">
            {open ? t('common.readLess') : t('common.readMore')}
          </span>
          <Icon name="chevron" size={15} className={`chevron ${open ? 'open' : ''}`} />
        </button>
        {action}
      </div>
      {open ? (
        <div className="collapsible-body" id={id}>
          {children}
        </div>
      ) : null}
    </div>
  )
}
