import { useState } from 'react'
import { ASSUMED, C } from '../data/constants'
import { fmtDec, fmtFeet, fmtLen } from '../geometry/units'
import { endProfile } from '../geometry/profile'
import { useApp } from '../state/store'
import { useDerived } from './hooks'
import { SettingsSheet } from './Settings'

export function ConfigBar() {
  const { cfg, d, warns } = useDerived()
  const setCfg = useApp((s) => s.setCfg)
  const [open, setOpen] = useState(false)
  const L = cfg.sideLength
  const step = (dir: 1 | -1) => setCfg({ sideLength: L + dir * C.stepLength })
  return (
    <>
      <header className="cfg" aria-label="Configuration">
        <div className="grp">
          <span className="lbl" id="strings-lbl">Strings</span>
          <div className="seg" role="radiogroup" aria-labelledby="strings-lbl">
            {C.stringCounts.map((n) => (
              <button key={n} role="radio" aria-checked={cfg.strings === n} onClick={() => setCfg({ strings: n })}>{n}</button>
            ))}
          </div>
        </div>
        <div className="grp">
          <span className="lbl" id="side-lbl">Sides</span>
          <div className="stepper">
            <button className="btn" aria-label="Shorter sides" disabled={L <= C.sideLengthMin} onClick={() => step(-1)}>−</button>
            <span className="val" aria-live="polite" aria-labelledby="side-lbl">{fmtLen(L, cfg.units)}</span>
            <button className="btn" aria-label="Longer sides" disabled={L >= C.sideLengthMax} onClick={() => step(1)}>+</button>
          </div>
          <input type="range" aria-label="Side length" min={C.sideLengthMin} max={C.sideLengthMax} step={C.stepLength} value={L} onChange={(e) => setCfg({ sideLength: Number(e.target.value) })} />
        </div>
        <span className="frame">Frame {fmtLen(d.overallLength, cfg.units)}</span>
        <span className="grow" />
        <button className="btn" onClick={() => setOpen(true)} aria-label="Settings and about"><span className="ico" aria-hidden>⚙</span><span className="sr">Settings</span></button>
      </header>
      <div className="strip" role="group" aria-label="Summary for this configuration">
        <Stat label="Sides" v={`${fmtLen(cfg.sideHeight, cfg.units)} high`} sub={`${fmtLen(cfg.sideLift, cfg.units)} up`} />
        <Stat label="End top" v={endProfile(cfg.endProfile).label} sub={fmtLen(cfg.edgeSize, cfg.units)} />
        <Stat label="Spacing" v={fmtDec(d.spacing, cfg.units)} />
        <Stat label="Span" v={fmtDec(d.span, cfg.units)} />
        <Stat label="Pins" v={`${cfg.strings}`} />
        <Stat label="Wire" v={fmtFeet(d.wireFeetPerBuild, cfg.units)} sub={`${fmtLen(d.wirePerPair, cfg.units)} per pair`} />
        <Stat label="Frame load" v={`${d.frameLoad} lb`} sub={`${cfg.tension} lb / string`} />
        <Stat label="Pitch" v={`${d.freq.toFixed(0)} Hz ${d.note}`} sub={`${cfg.tension} lb on ${fmtLen(d.freeLength, cfg.units)}`} />
      </div>
      <div className="warns" role="status">
        {warns.map((w) => (
          <div className="warn" key={w.id}><span className="ico" aria-hidden>▲</span><span><b>Warning: </b>{w.text}</span></div>
        ))}
      </div>
      {open && <SettingsSheet onClose={() => setOpen(false)} />}
    </>
  )
}

function Stat({ label, v, sub }: { label: string; v: string; sub?: string }) {
  return <div className="stat"><span>{label}</span><b>{v}</b>{sub && <span className="sub">{sub}</span>}</div>
}

void ASSUMED
