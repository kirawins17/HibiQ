/**
 * shadcn-pattern components (open code over Radix primitives), trimmed to what the panel uses.
 * Styled for a dark, warm control surface; the accent follows the current album.
 */
import { Select as S, Slider as Sl, Switch as Sw, ToggleGroup as TG } from 'radix-ui'
import { useRef, type ReactNode } from 'react'
import { useDrop } from '@/ui/Liquid'

export function Button({ className, variant = 'ghost', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'ghost' | 'solid' | 'quiet' }) {
  return <button type="button" className={`gl-btn gl-btn-${variant} ${className ?? ''}`} {...p} />
}

function Field({ label, value, children, htmlFor }: { label: string; value?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="gl-field">
      <div className="gl-field-head">
        <label htmlFor={htmlFor}>{label}</label>
        {value !== undefined && <span className="gl-field-val">{value}</span>}
      </div>
      {children}
    </div>
  )
}

export function Slider({ value, onChange, min, max, step = 0.01, label, format }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; label: string; format?: (v: number) => string }) {
  return (
    <Field label={label} value={format ? format(value) : undefined}>
      <Sl.Root className="gl-slider" value={[value]} min={min} max={max} step={step} onValueChange={(v) => onChange(v[0])} aria-label={label}>
        <Sl.Track className="gl-slider-track">
          <Sl.Range className="gl-slider-range" />
        </Sl.Track>
        <Sl.Thumb className="gl-slider-thumb" aria-label={label} />
      </Sl.Root>
    </Field>
  )
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  const id = `sw-${label.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <div className="gl-switch-row">
      <label htmlFor={id}>
        {label}
        {hint && <small>{hint}</small>}
      </label>
      <Sw.Root id={id} className="gl-switch" checked={checked} onCheckedChange={onChange}>
        <Sw.Thumb className="gl-switch-thumb" />
      </Sw.Root>
    </div>
  )
}

/** a choice of a few: a drop of liquid glass lies under the chosen one and flows to the next (useDrop) */
export function Segmented<T extends string>({ value, onChange, options, label, hint }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; hint?: string }) {
  const bar = useRef<HTMLDivElement>(null), drop = useRef<HTMLElement>(null)
  useDrop(bar, drop)
  return (
    <Field label={label}>
      <TG.Root ref={bar} type="single" className="gl-seg lq-seg" value={value} onValueChange={(v) => v && onChange(v as T)} aria-label={label}>
        <i ref={drop} className="lq-drop" aria-hidden="true" />
        {options.map((o) => (
          <TG.Item key={o.value} value={o.value} className="gl-seg-item">
            {o.label}
          </TG.Item>
        ))}
      </TG.Root>
      {hint && <small className="gl-hint">{hint}</small>}
    </Field>
  )
}

export function Select<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; style?: React.CSSProperties }[]; label: string }) {
  return (
    <Field label={label}>
      <S.Root value={value} onValueChange={(v) => onChange(v as T)}>
        <S.Trigger className="gl-select" aria-label={label}>
          <S.Value />
          <S.Icon className="gl-select-icon">
            <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" stroke="currentColor" fill="none" strokeWidth="1.4" /></svg>
          </S.Icon>
        </S.Trigger>
        <S.Portal>
          <S.Content className="gl-select-content" position="popper" sideOffset={4}>
            <S.Viewport>
              {options.map((o) => (
                <S.Item key={o.value} value={o.value} className="gl-select-item" style={o.style}>
                  <S.ItemText>{o.label}</S.ItemText>
                </S.Item>
              ))}
            </S.Viewport>
          </S.Content>
        </S.Portal>
      </S.Root>
    </Field>
  )
}

export function ColorInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="gl-color">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      <span>{label}</span>
      <code>{value}</code>
    </label>
  )
}
