import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import type { Config } from '../data/constants'
import { CATEGORY_LABEL, CATEGORY_ORDER, MATERIALS, availability, type Availability, type MaterialItem } from '../data/materials'
import { PROVISIONAL_LABEL } from '../data/steps'
import { fmtFeet, fmtLen, type Units } from '../geometry/units'
import { useApp, useView } from '../state/store'
import { CutList } from './CutList'
import { useDerived } from './hooks'

const round = (v: number) => Math.round(v * 100) / 100

export function fmtQty(item: MaterialItem, v: number, units: Units): string {
  if (item.unit === 'in') return fmtLen(v, units)
  if (item.unit === 'ft') return fmtFeet(v, units)
  return `${round(v)} ${item.unit}`
}

const PinViewer = lazy(() => import('./PinViewer').then((m) => ({ default: m.PinViewer })))

function StatusBadge({ a, item, units }: { a: Availability; item: MaterialItem; units: Units }) {
  switch (a.status) {
    case 'ok': return <span className="badge ok"><span className="ico" aria-hidden>✓</span> Have enough</span>
    case 'short': return <span className="badge short"><span className="ico" aria-hidden>▲</span> Short by {fmtQty(item, a.short, units)}</span>
    case 'unordered': return <span className="badge unordered"><span className="ico" aria-hidden>○</span> Not yet ordered</span>
    default: return <span className="badge unknown"><span className="ico" aria-hidden>?</span> Count to confirm</span>
  }
}

function OnHand({ item, a }: { item: MaterialItem; a: Availability }) {
  const setOnHand = useApp((s) => s.setOnHand)
  const have = a.have
  const bump = (n: number) => setOnHand(item.id, Math.max(0, (have ?? 0) + n))
  const big = item.inc === 1 && a.need >= 30 ? 10 : item.inc === 1 ? 0 : item.inc * 5
  return (
    <div className="qty" aria-label={`${item.name} on hand`}>
      {big > 0 && <button className="btn small" aria-label={`Minus ${big}`} onClick={() => bump(-big)}>−{big}</button>}
      <button className="btn small" aria-label={`Minus ${item.inc}`} onClick={() => bump(-item.inc)}>−</button>
      <input
        className="onhand" inputMode="decimal" aria-label={`${item.name}: quantity on hand`} placeholder="—"
        value={have === null ? '' : String(round(have))}
        onChange={(e) => { const t = e.target.value.trim(); setOnHand(item.id, t === '' ? null : Number.isFinite(Number(t)) ? Number(t) : have) }}
        onFocus={(e) => e.currentTarget.select()}
      />
      <button className="btn small" aria-label={`Plus ${item.inc}`} onClick={() => bump(item.inc)}>+</button>
      {big > 0 && <button className="btn small" aria-label={`Plus ${big}`} onClick={() => bump(big)}>+{big}</button>}
    </div>
  )
}

function Detail({ item, a, units, cfg }: { item: MaterialItem; a: Availability; units: Units; cfg: Config }) {
  const setTab = useApp((s) => s.setTab)
  const setStep = useApp((s) => s.setStep)
  const setView = useView((s) => s.set)
  const setOnHand = useApp((s) => s.setOnHand)
  return (
    <div className="detail">
      <dl>
        <dt>Specification</dt><dd>{(item.specFor?.(cfg) ?? item.spec) || '—'}</dd>
        <dt>Supplier</dt><dd>{item.supplier}{item.partNo !== '—' ? ` · part no. ${item.partNo}` : ''}</dd>
        <dt>Quantity rule</dt><dd>{item.rule}</dd>
        <dt>Needed</dt><dd>{fmtQty(item, a.need, units)}</dd>
        <dt>Note</dt><dd>{item.note}</dd>
      </dl>
      {item.id === 'pins' && <Suspense fallback={null}><PinViewer units={units} /></Suspense>}
      <div className="row"><b>Used in steps:</b>
        {item.steps.map((s) => <button key={s} className="chip" style={{ minHeight: 48 }} onClick={() => { setStep(s); setTab('build') }}>Step {s}</button>)}
      </div>
      {item.provisional && <div className="row">{item.provisional.map((n) => <span key={n} className="chip prov">Provisional: {PROVISIONAL_LABEL[n]}</span>)}</div>}
      <div className="row">
        <button className="btn small" onClick={() => setOnHand(item.id, a.need)}>I have all {fmtQty(item, a.need, units)}</button>
        {item.partId && <button className="btn small" onClick={() => { setView({ selected: item.partId! }); setTab('model') }}>Show in model</button>}
      </div>
    </div>
  )
}

export function Materials() {
  const { cfg } = useDerived()
  const onHand = useApp((s) => s.onHand)
  const [open, setOpen] = useState<string | null>(null)
  const focusItem = useView((s) => s.focusItem)
  const refs = useRef<Record<string, HTMLDivElement | null>>({})
  useEffect(() => {
    if (focusItem) { setOpen(focusItem); refs.current[focusItem]?.scrollIntoView({ block: 'center' }); useView.getState().set({ focusItem: null }) }
  }, [focusItem])

  const rows = MATERIALS.filter((item) => !item.hidden?.(cfg)).map((item) => ({ item, a: availability(item, cfg, onHand) }))
  const short = rows.filter((r) => r.a.status === 'short' || r.a.status === 'unordered')
  const unknown = rows.filter((r) => r.a.status === 'unknown')
  return (
    <div className="mat scroll" style={{ flex: 1 }}>
      <section className={`panel short-summary ${short.length ? 'bad' : 'ok'}`} aria-live="polite">
        <h2>{short.length ? `Short on ${short.length} ${short.length === 1 ? 'item' : 'items'}` : 'Nothing short'}</h2>
        {short.length > 0 && (
          <ul className="short-list">
            {short.map(({ item, a }) => (
              <li key={item.id}><span>{item.name}</span><span>{a.status === 'unordered' ? `order ${fmtQty(item, a.need, cfg.units)}` : `short ${fmtQty(item, a.short, cfg.units)}`}</span></li>
            ))}
          </ul>
        )}
        {unknown.length > 0 && <p className="hl" style={{ marginTop: 8 }}>{unknown.length} {unknown.length === 1 ? 'item still needs' : 'items still need'} a count: {unknown.map((r) => r.item.name).join(', ')}.</p>}
        <p className="hl" style={{ marginTop: 6 }}>For one {cfg.strings}-string prototype with {fmtLen(cfg.sideLength, cfg.units)} sides.</p>
      </section>

      {CATEGORY_ORDER.map((cat) => {
        const list = rows.filter((r) => r.item.category === cat)
        if (!list.length) return null
        return (
          <section className="cat" key={cat} aria-label={CATEGORY_LABEL[cat]}>
            <h2>{CATEGORY_LABEL[cat]}</h2>
            {list.map(({ item, a }) => (
              <div className={`item${open === item.id ? ' open' : ''}`} key={item.id} ref={(el) => { refs.current[item.id] = el }}>
                <div className="head">
                  <div className="name">
                    <button className="btn" style={{ justifyContent: 'flex-start', border: 0, background: 'none', padding: 0, fontSize: 'var(--text)' }} aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? null : item.id)}>
                      <b>{item.name}</b> {item.provisional && <span className="chip prov" style={{ minHeight: 24 }}>Provisional</span>}
                    </button>
                    <small>{(item.specFor?.(cfg) ?? item.spec) || 'Tap the name for details'}</small>
                  </div>
                  <div className="qty">
                    <span className="need">Need <b>{fmtQty(item, a.need, cfg.units)}</b></span>
                    <StatusBadge a={a} item={item} units={cfg.units} />
                  </div>
                  <OnHand item={item} a={a} />
                </div>
                {open === item.id && <Detail item={item} a={a} units={cfg.units} cfg={cfg} />}
              </div>
            ))}
          </section>
        )
      })}

      <CutList sideLength={cfg.sideLength} sideHeight={cfg.sideHeight} units={cfg.units} />
    </div>
  )
}
