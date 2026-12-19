import { useState } from 'react'
import { ASSUMED, C, SOURCES, type AssumptionKey } from '../data/constants'
import { fmtLen, parseLength } from '../geometry/units'
import { LAYOUTS } from '../data/layouts'
import { PROVISIONAL_LABEL } from '../data/steps'
import { useApp } from '../state/store'
import { EndProfilePicker } from './EndProfilePicker'
import { endProfile } from '../geometry/profile'
import { Sheet } from './Sheet'

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const cfg = useApp((s) => s.cfg)
  const setCfg = useApp((s) => s.setCfg)
  const reduced = useApp((s) => s.reducedMotion)
  const setReduced = useApp((s) => s.setReducedMotion)
  const resetProgress = useApp((s) => s.resetProgress)
  const approx = Object.values(LAYOUTS).some((l) => l.approximate)
  const entries = Object.entries(ASSUMED) as [AssumptionKey, (typeof ASSUMED)[AssumptionKey]][]
  return (
    <Sheet title="Settings and about" onClose={onClose}>
      <SideFields />
      <div className="field">
        <span className="lbl">Top of the end pieces</span>
        <EndProfilePicker showSize={false} />
      </div>
      <EdgeSizeField />
      <div className="field">
        <span className="lbl">Target tension: {cfg.tension} lb per string</span>
        <input type="range" min={5} max={20} step={0.5} value={cfg.tension} onChange={(e) => setCfg({ tension: Number(e.target.value) })} style={{ width: '100%', height: 52 }} aria-label="Target tension" />
        <p className="hl">A proposed starting point (8 lb), to be validated on the first prototype. The app holds tension constant and derives the pitch.</p>
      </div>
      <div className="field">
        <span className="lbl">Tension limit: {cfg.tensionLimit} lb per string (provisional)</span>
        <input type="range" min={10} max={45} step={1} value={cfg.tensionLimit} onChange={(e) => setCfg({ tensionLimit: Number(e.target.value) })} style={{ width: '100%', height: 52 }} aria-label="Tension limit" />
        <p className="hl">The wire’s breaking load is estimated at 45 to 50 lb and is unverified. The app warns above this value.</p>
      </div>
      <div className="field">
        <span className="lbl">Units</span>
        <div className="seg" role="radiogroup" aria-label="Units" style={{ justifySelf: 'start' }}>
          <button role="radio" aria-checked={cfg.units === 'in'} onClick={() => setCfg({ units: 'in' })}>Inches</button>
          <button role="radio" aria-checked={cfg.units === 'mm'} onClick={() => setCfg({ units: 'mm' })}>mm</button>
        </div>
        <p className="hl">Display only. All stored values are decimal inches.</p>
      </div>
      <div className="field">
        <span className="lbl">Motion</span>
        <div className="seg" role="radiogroup" aria-label="Motion" style={{ justifySelf: 'start' }}>
          <button role="radio" aria-checked={reduced === null} onClick={() => setReduced(null)}>System</button>
          <button role="radio" aria-checked={reduced === false} onClick={() => setReduced(false)}>Animate</button>
          <button role="radio" aria-checked={reduced === true} onClick={() => setReduced(true)}>Cuts only</button>
        </div>
      </div>
      <div className="field">
        <span className="lbl">Step progress</span>
        <button className="btn" style={{ justifySelf: 'start' }} onClick={() => { if (confirm('Clear step progress?')) resetProgress() }}>Reset progress</button>
      </div>

      <div className="panel">
        <h2>Assumptions (open items)</h2>
        <p className="hl">These are named constants in <code>src/data/constants.ts</code>. Steps that depend on one are marked provisional.</p>
        <table className="assume">
          <thead><tr><th>#</th><th>Item</th><th>Value</th></tr></thead>
          <tbody>
            {entries.filter(([, a]) => typeof a.value === 'number' && a.value !== 0 || typeof a.value === 'string').map(([k, a]) => (
              <tr key={k}><td>{a.item}</td><td>{a.label}<br /><small>{a.how}</small></td><td>{String(a.value)} {a.unit ?? ''}</td></tr>
            ))}
            <tr><td>1</td><td>{PROVISIONAL_LABEL[1]}</td><td>{approx ? 'Approximate, not Bayer’s layout' : 'Extracted from Bayer’s plan PDF'}</td></tr>
            <tr><td>12</td><td>Tablet</td><td>iPad assumed</td></tr>
          </tbody>
        </table>
      </div>

      <div className="panel">
        <h2>About and credits</h2>
        <p>This is a build companion for a hand-made chitarra (pasta guitar). The design follows the second prototype in Dave Bayer’s “Making a Pasta Guitar”, adapted to 1 in. hard maple.</p>
        <p>The pin and hole positions are coordinates read from the vector drawing in Bayer’s plan PDF (the 9 in. plans for 28, 42 and 56 strings) and shifted 0.25 in. to centre on the 9-1/2 in. end. Only the derived coordinates are stored here. His PDF and photos are not rehosted. His page carries a 2003 to 2004 copyright notice.</p>
        <ul>
          {Object.values(SOURCES).map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}
        </ul>
      </div>
    </Sheet>
  )
}

/** A length setting: slider, 1/16 in. stepper and an exact entry (fractions, decimals or mm). */
function LengthField({ id, title, value, min, max, step, units, onChange, readout, help }: {
  id: string; title: string; value: number; min: number; max: number; step: number; units: 'in' | 'mm'
  onChange: (v: number) => void; readout: string; help: string
}) {
  const [text, setText] = useState<string | null>(null)
  const shown = text ?? (units === 'mm' ? String(Math.round(value * 25.4 * 10) / 10) : String(value))
  const commit = () => {
    const v = text === null ? null : parseLength(text, units)
    if (v !== null) onChange(v)
    setText(null)
  }
  return (
    <div className="field">
      <span className="lbl">{title}: {readout}</span>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <button className="btn" aria-label={`Decrease ${title.toLowerCase()}`} disabled={value <= min + 1e-9} onClick={() => onChange(value - step)}>−</button>
        <input type="range" aria-label={title} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ flex: 1, height: 40 }} />
        <button className="btn" aria-label={`Increase ${title.toLowerCase()}`} disabled={value >= max - 1e-9} onClick={() => onChange(value + step)}>+</button>
      </div>
      <div className="row">
        <label htmlFor={id}><b>Exact value ({units === 'mm' ? 'mm' : 'in.'})</b></label>
        <input
          id={id} className="onhand" style={{ width: 120 }} inputMode="decimal" value={shown}
          onChange={(e) => setText(e.target.value)} onFocus={(e) => e.currentTarget.select()} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        />
      </div>
      <p className="hl">{help}</p>
    </div>
  )
}

function SideFields() {
  const cfg = useApp((s) => s.cfg)
  const setCfg = useApp((s) => s.setCfg)
  const top = cfg.sideLift + cfg.sideHeight
  const liftMax = Math.min(C.sideLiftMax, C.endHeight - cfg.sideHeight - C.minDrop)
  const f = (v: number) => fmtLen(v, cfg.units)
  return (
    <>
      <LengthField
        id="side-h-exact" title="Side height" value={cfg.sideHeight} min={C.sideHeightMin} max={C.sideHeightMax} step={C.sideHeightStep} units={cfg.units}
        onChange={(v) => setCfg({ sideHeight: v })} readout={`${f(cfg.sideHeight)} (tops ${f(C.endHeight - top)} below the ends)`}
        help={`${f(C.sideHeightMin)} to ${f(C.sideHeightMax)} in 1/16 in. steps; fractions like 1-1/2 work. This is the board height; the model, cut list, screw positions and step text follow it.`}
      />
      <LengthField
        id="side-lift-exact" title="Side lift" value={cfg.sideLift} min={0} max={liftMax} step={C.sideHeightStep} units={cfg.units}
        onChange={(v) => setCfg({ sideLift: v })} readout={f(cfg.sideLift)}
        help={`The gap under each side. The frame rests on the two ends alone, so cut pasta can pass under the sides when you slide it. 0 puts the sides flush with the bottoms of the ends as in Bayer's build. The sides never rise closer than ${f(C.minDrop)} to the tops of the ends, so the most you can lift them is ${f(liftMax)} at this side height.`}
      />
    </>
  )
}

function EdgeSizeField() {
  const cfg = useApp((s) => s.cfg)
  const setCfg = useApp((s) => s.setCfg)
  const p = endProfile(cfg.endProfile)
  if (p.shape !== 'round') return null // the pointed profiles have fixed 45º slopes and a fixed flat
  return (
    <LengthField
      id="edge-size-exact" title="Edge radius" value={cfg.edgeSize} min={C.edgeSizeMin} max={C.edgeSizeMax} step={C.edgeSizeStep} units={cfg.units}
      onChange={(v) => setCfg({ edgeSize: v })} readout={fmtLen(cfg.edgeSize, cfg.units)}
      help={`The radius of the roundover. The most is ${fmtLen(C.edgeSizeMax, cfg.units)}, so the rod groove in the middle of the top always stays clear. The pointed profiles have fixed slopes, so this only applies to the rounded one.`}
    />
  )
}
