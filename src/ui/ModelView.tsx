import { useRef } from 'react'
import { SCENE_BUILT, type CameraName } from '../data/steps'
import { fmtDec, fmtLen } from '../geometry/units'
import type { Model } from '../geometry/parts'
import { MODEL_PRESETS } from '../scene/cameras'
import { ChitarraScene } from '../scene/Scene'
import { DimensionPicker } from './DimensionPicker'
import { EndProfilePicker } from './EndProfilePicker'
import { useApp, useView } from '../state/store'
import { useDerived, useElementSize, useModel, useReduced } from './hooks'

const PART_CHIPS: { id: string; label: string }[] = [
  { id: 'front-end', label: 'Front end' }, { id: 'back-end', label: 'Back end' }, { id: 'side-l', label: 'Side' }, { id: 'side-r', label: 'Side' },
  { id: 'rod-front', label: 'Front rod' }, { id: 'rod-back', label: 'Back rod' }, { id: 'pins', label: 'Pins' }, { id: 'screws', label: 'Screws' }, { id: 'strings', label: 'Strings' },
]

function PartCard({ model }: { model: Model }) {
  const selected = useView((s) => s.selected)
  const set = useView((s) => s.set)
  const units = useApp((s) => s.cfg.units)
  const setTab = useApp((s) => s.setTab)
  const setStep = useApp((s) => s.setStep)
  if (!selected) return <p className="hl">Tap a part in the model, or pick one above, to see its card.</p>
  const part = model.parts.find((p) => p.id === selected)
  if (!part) return null
  const dims = part.shape === 'box'
    ? [...part.size].sort((a, b) => b - a).map((v) => fmtLen(v, units).replace(' in.', '')).join(' × ') + (units === 'in' ? ' in.' : ' mm')
    : part.shape === 'wire' ? `${fmtDec(part.size[0], units)} dia × ${fmtLen(part.size[1], units)} free length` : `${fmtDec(part.size[0], units)} dia × ${fmtLen(part.size[1], units)}`
  return (
    <div className="partcard" aria-live="polite">
      <h3><span>{part.name}</span><button className="btn small" onClick={() => set({ selected: null })}>Clear</button></h3>
      <dl>
        <dt>Quantity</dt><dd>{part.qty}</dd>
        <dt>Dimensions</dt><dd>{dims}</dd>
        <dt>Material</dt><dd>{part.material}</dd>
        <dt>Role</dt><dd>{part.role}</dd>
        <dt>Installed</dt><dd><button className="chip" onClick={() => { setStep(part.installStep); setTab('build') }}>Step {part.installStep}</button></dd>
      </dl>
    </div>
  )
}

export function ModelView() {
  const model = useModel()
  const { d } = useDerived()
  const units = useApp((s) => s.cfg.units)
  const v = useView()
  const reduced = useReduced()
  const wrap = useRef<HTMLDivElement>(null)
  const { w, h } = useElementSize(wrap)
  const target = { ...SCENE_BUILT, strings: d.wires }
  const toggle = (k: 'showStrings' | 'showPins' | 'showRods' | 'showScrews' | 'seeThrough' | 'dimensions' | 'trueScale' | 'orbit', label: string) => (
    <button className="toggle" aria-pressed={v[k]} onClick={() => v.set({ [k]: !v[k] })}><span className="box" aria-hidden>{v[k] ? '✓' : ''}</span>{label}</button>
  )
  const refit = () => v.gotoCamera(v.cam.name)
  return (
    <div className="split">
      <div className="canvas-wrap" ref={wrap}>
        <ChitarraScene
          mode="model" model={model} target={target} explode={v.explode} highlight={v.selected ? [v.selected] : []}
          units={units} reduced={reduced} cutStage={0} showRefEdge={false} camName={v.cam.name} camNonce={v.cam.nonce} aspect={w / h}
        />
        <div className="overlay-top" role="group" aria-label="Camera views">
          {MODEL_PRESETS.map((p) => <button key={p.name} className="preset" aria-pressed={v.cam.name === p.name} onClick={() => { v.gotoCamera(p.name as CameraName); v.set({ orbit: p.name === 'three-quarter' }) }}>{p.label}</button>)}
        </div>
        <div className="hint">1 finger orbit · pinch zoom · 2 fingers pan · double-tap reset</div>
      </div>
      <aside className="side scroll" aria-label="Model controls">
        <div className="body">
          <div className="slider-row">
            <label htmlFor="explode"><span>Exploded view</span><span>{Math.round(v.explode * 100)}%</span></label>
            <input id="explode" type="range" min={0} max={100} value={Math.round(v.explode * 100)} onChange={(e) => v.set({ explode: Number(e.target.value) / 100 })} onPointerUp={refit} onKeyUp={refit} />
            <div className="row"><button className="btn small" onClick={() => { v.set({ explode: 0 }); refit() }}>Assemble</button><button className="btn small" onClick={() => { v.set({ explode: 1 }); refit() }}>Explode all</button></div>
          </div>
          <div className="toggles" role="group" aria-label="Show and hide">
            {toggle('showStrings', 'Strings')}{toggle('showPins', 'Pins')}{model.hasRod && toggle('showRods', 'Rods')}{toggle('showScrews', 'Screws')}
            {toggle('orbit', 'Slow orbit')}{toggle('seeThrough', 'See-through')}{toggle('dimensions', 'Dimensions')}{toggle('trueScale', 'True-scale')}
          </div>
          <div className="parts-row" role="group" aria-label="Select a part">
            {PART_CHIPS.filter((c) => model.hasRod || !c.id.startsWith('rod')).map((c) => <button key={c.id} className="chip" aria-pressed={v.selected === c.id} style={v.selected === c.id ? { background: 'var(--accent)', color: '#fff' } : undefined} onClick={() => v.set({ selected: v.selected === c.id ? null : c.id })}>{c.label}</button>)}
          </div>
          {v.dimensions && (
            <div className="panel dimpanel">
              <h3>Dimensions on the model</h3>
              <DimensionPicker hasRod={model.hasRod} />
              {v.explode > 0.02 && <p className="hl">Dimensions show on the assembled model. Set the exploded view to 0%.</p>}
            </div>
          )}
          <div className="panel dimpanel">
            <h3>Top of the end pieces</h3>
            <EndProfilePicker />
          </div>
          <PartCard model={model} />
          {model.layout.approximate && <p className="provnote">Hole layout: approximate, not Bayer’s layout.</p>}
        </div>
      </aside>
    </div>
  )
}
