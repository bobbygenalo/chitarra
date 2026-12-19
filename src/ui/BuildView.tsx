import { useEffect, useMemo, useRef, useState } from 'react'
import { CAUTIONS, PHASES, PROVISIONAL_LABEL, STEPS, activeSteps, isSkipped, neighbourStep, sceneForStep, stepTitle, type CameraName } from '../data/steps'
import { MATERIALS } from '../data/materials'
import { fmtLen } from '../geometry/units'
import { ChitarraScene } from '../scene/Scene'
import { useApp, useView } from '../state/store'
import { DimensionPicker } from './DimensionPicker'
import { useDerived, useElementSize, useInterval, useModel, useReduced, useStepCtx, useWakeLock } from './hooks'
import { Sheet } from './Sheet'

export function BuildView() {
  const model = useModel()
  const { cfg, d } = useDerived()
  const ctx = useStepCtx()
  const reduced = useReduced()
  const progress = useApp((s) => s.progress)
  const setStep = useApp((s) => s.setStep)
  const toggleDone = useApp((s) => s.toggleDone)
  const setPair = useApp((s) => s.setPair)
  const [listOpen, setListOpen] = useState(false)
  const [dimOpen, setDimOpen] = useState(false)
  const showDims = useView((s) => s.dimensions)
  const setView = useView((s) => s.set)
  const [patched, setPatched] = useState(false)
  const [replay, setReplay] = useState(0)
  const [snap, setSnap] = useState(0)
  const prevStep = useRef(progress.step)
  useEffect(() => {
    if (Math.abs(progress.step - prevStep.current) > 1) setSnap((n) => n + 1) // far jump: cut, do not replay the steps in between
    prevStep.current = progress.step
  }, [progress.step])
  const [playing, setPlaying] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const { w, h } = useElementSize(wrap)
  useWakeLock(true)

  const step = STEPS[progress.step - 1]
  const done = progress.done.includes(step.id)
  const pairs = d.wires
  const [pastaStage, setPastaStage] = useState<number | null>(null) // null: the demonstration plays by itself
  const baseTarget = useMemo(() => sceneForStep(step.id, pairs, Math.min(progress.pair, pairs), patched), [step.id, pairs, progress.pair, patched])
  const target = useMemo(() => (pastaStage === null ? baseTarget : { ...baseTarget, pasta: pastaStage }), [baseTarget, pastaStage])

  // second beat of a step (e.g. the frame closes, then the screws drive in); reduced motion shows the end state at once
  useEffect(() => {
    setPatched(false)
    if (!step.then) return
    const t = setTimeout(() => setPatched(true), step.then.delay)
    return () => clearTimeout(t)
  }, [step.id, step.then, reduced, replay])

  // each step flies the camera to its own pose; configuration changes do not
  const [cam, setCam] = useState<{ name: CameraName; nonce: number }>({ name: step.camera, nonce: 0 })
  const firstCam = useRef(true)
  useEffect(() => {
    if (firstCam.current) { firstCam.current = false; return }
    setCam((c) => ({ name: step.camera, nonce: c.nonce + 1 }))
  }, [step.id, step.camera])
  useEffect(() => { panel.current?.scrollTo({ top: 0 }) }, [step.id])
  useEffect(() => { setPlaying(false); setPastaStage(null) }, [step.id])
  // stringing opens on the first wire so there is always something to see
  useEffect(() => { if (step.counter === 'pairs' && progress.pair === 0) setPair(1) }, [step.id])  // eslint-disable-line react-hooks/exhaustive-deps

  useInterval(() => {
    if (progress.pair >= pairs) setPlaying(false)
    else setPair(progress.pair + 1)
  }, playing ? 1300 : null)

  const go = (n: number) => setStep(n)
  const active = activeSteps(cfg)
  const skipped = isSkipped(step, cfg)
  const prevId = neighbourStep(step.id, -1, cfg)
  const nextId = neighbourStep(step.id, 1, cfg)
  const firstId = active[0].id
  const lastId = active[active.length - 1].id

  // Left and right arrow keys step through the build. They are left alone when they already mean something: in a text
  // field or on a slider (where they adjust the value), with a modifier held, or while any sheet or dialog is open.
  const keyNav = useRef({ prevId, nextId, go })
  keyNav.current = { prevId, nextId, go }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (document.querySelector('.sheet-backdrop')) return
      const { prevId: p, nextId: n, go: goTo } = keyNav.current
      const to = e.key === 'ArrowLeft' ? p : n
      if (to === null) return
      e.preventDefault()
      goTo(to)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const title = stepTitle(step, ctx)
  const text = step.text(ctx)
  const mats = step.materials.map((id) => MATERIALS.find((m) => m.id === id)).filter((m) => m && !m.hidden?.(cfg))
  const doneCount = progress.done.filter((id) => active.some((s) => s.id === id)).length
  const phaseDone = PHASES.map((p) => { const ids = active.filter((s) => s.phase === p); return ids.length ? ids.filter((s) => progress.done.includes(s.id)).length / ids.length : 1 })
  const stringsInPlace = Math.min(progress.pair, pairs) * 2

  return (
    <>
      <div className="progressbar">
        <div className="top">
          <span>Step {step.id} of {STEPS.length} · {step.phase}</span>
          <span>{doneCount} of {active.length} done</span>
        </div>
        <div className="phases" aria-hidden>
          {PHASES.map((p, i) => <div key={p} className={`ph${p === step.phase ? ' now' : ''}`}><i style={{ width: `${phaseDone[i] * 100}%` }} /></div>)}
        </div>
      </div>
      <div className="split">
        <div className="canvas-wrap" ref={wrap}>
          <ChitarraScene
            mode="build" model={model} target={target} explode={0} highlight={step.highlight} units={cfg.units} reduced={reduced}
            cutStage={target.cut} showRefEdge={step.id === 1} tailGuide={step.tailGuide} snap={snap} camName={cam.name} camNonce={cam.nonce} aspect={w / h}
          />
          <div className="overlay-top" role="group" aria-label="Dimensions">
            <button className="preset" aria-pressed={showDims} onClick={() => setView({ dimensions: !showDims })}>Dimensions</button>
            {showDims && <button className="preset" onClick={() => setDimOpen(true)}>Choose…</button>}
            {showDims && target.screws < 0.5 && <span className="hint" style={{ position: 'static' }}>Labels appear once the frame is screwed together (step 15).</span>}
          </div>
          <div className="hint">1 finger orbit · pinch zoom · 2 fingers pan · double-tap reset</div>
        </div>
        <aside className="side scroll" ref={panel} aria-label="Step instructions">
          <div className="body step">
            <div>
              <div className="row"><span className="chip">{step.phase}</span>{step.provisional.length > 0 && <span className="chip prov">Provisional</span>}</div>
              <h1>{title}</h1>
              {skipped && <div className="provnote"><b>Not needed with this end profile.</b> The chamfered profiles go without a bridge rod: the strings rest on the flat top of each end. Skip ahead to the next step.</div>}
              <p className="text">{text}</p>
              <p className="shows">Model shows: {step.shows}.</p>
            </div>
            {step.cautions.map((c) => <div key={c} className="caution" role="alert"><span className="ico" aria-hidden>⚠</span><span>{CAUTIONS[c]}</span></div>)}
            {step.pastaDemo && (
              <div className="counter" role="group" aria-label="Pasta demonstration">
                <div className="row" style={{ justifyContent: 'space-between' }}><b>Pasta demonstration</b><span className="hl">{pastaStage === null ? 'playing' : 'you are in control'}</span></div>
                <div className="ctl" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                  <button className="btn" aria-pressed={pastaStage === 1} onClick={() => setPastaStage(1)}>1 Lay the sheet</button>
                  <button className="btn" aria-pressed={pastaStage === 2} onClick={() => setPastaStage(2)}>2 Roll and cut</button>
                  <button className="btn" aria-pressed={pastaStage === 3} onClick={() => setPastaStage(3)}>3 Slide the frame</button>
                  <button className="btn primary" onClick={() => { setPastaStage(0); setSnap((n) => n + 1); setTimeout(() => setPastaStage(null), 80) }}>↻ Replay</button>
                </div>
              </div>
            )}
            {step.counter === 'pairs' && (
              <div className="counter" aria-live="polite">
                <div className="big">Pair {Math.min(progress.pair, pairs)} of {pairs}</div>
                <div className="bar" aria-hidden><i style={{ width: `${(Math.min(progress.pair, pairs) / pairs) * 100}%` }} /></div>
                <div style={{ textAlign: 'center', fontWeight: 700 }}>{stringsInPlace} of {cfg.strings} strings in place</div>
                <div className="ctl">
                  <button className="btn" aria-label="Previous pair" disabled={progress.pair <= 0} onClick={() => { setPlaying(false); setPair(progress.pair - 1) }}>−</button>
                  <button className="btn primary" aria-label="Next pair" disabled={progress.pair >= pairs} onClick={() => { setPlaying(false); setPair(progress.pair + 1) }}>+ Pair</button>
                  <button className="btn" onClick={() => setPlaying((p) => !p)} disabled={progress.pair >= pairs}>{playing ? 'Pause' : 'Play'}</button>
                  <button className="btn" onClick={() => { setPlaying(false); setPair(pairs) }}>All</button>
                </div>
                <button className="btn small" onClick={() => { setPlaying(false); setPair(0) }} style={{ justifySelf: 'start' }}>Start over</button>
              </div>
            )}
            {step.tuning && (
              <div className="tuning" aria-label="Tuning targets">
                <div className="stat"><span>Target pitch</span><b>{d.freq.toFixed(0)} Hz</b><span style={{ textTransform: 'none' }}>{d.note}{d.cents ? ` ${d.cents > 0 ? '+' : ''}${d.cents}¢` : ''}</span></div>
                <div className="stat"><span>Per string</span><b>{cfg.tension} lb</b><span style={{ textTransform: 'none' }}>limit {cfg.tensionLimit}</span></div>
                <div className="stat"><span>Frame load</span><b>{d.frameLoad} lb</b><span style={{ textTransform: 'none' }}>{cfg.strings} strings</span></div>
              </div>
            )}
            {step.repeat && <div className="repeat">↻ {step.repeat}</div>}
            {step.wait && <div className="repeat">⏱ {step.wait.label}: {step.wait.hours} hours</div>}
            {step.tools.length > 0 && <div><b>Tools</b><div className="row" style={{ marginTop: 6 }}>{step.tools.map((t) => <span className="chip" key={t}>{t}</span>)}</div></div>}
            {mats.length > 0 && <div><b>Materials</b><div className="row" style={{ marginTop: 6 }}>{mats.map((m) => <span className="chip" key={m!.id}>{m!.name}</span>)}</div></div>}
            {step.provisional.length > 0 && (
              <div className="provnote"><b>Provisional: </b>{step.provisional.map((n) => PROVISIONAL_LABEL[n]).join('; ')}. This step depends on an assumption from the open items. Confirm it before you commit.</div>
            )}
            {step.id === 13 && <p className="hl">Pin holes {fmtLen(0.875, cfg.units)} deep (provisional), tail holes through.</p>}
            {step.then && <button className="btn" onClick={() => setReplay((n) => n + 1)}>↻ Replay animation</button>}
            <button className="btn donebtn" aria-pressed={done} onClick={() => toggleDone(step.id)} style={{ minHeight: 62 }}>{done ? '✓ Step done' : 'Mark step done'}</button>
          </div>
        </aside>
      </div>
      <nav className="navbar" aria-label="Step navigation">
        <button className="btn menu" aria-label="All steps" onClick={() => setListOpen(true)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
        <button className="btn" onClick={() => go(firstId)} disabled={step.id === firstId}>First</button>
        <button className="btn" aria-keyshortcuts="ArrowLeft" title="Previous step (left arrow key)" onClick={() => prevId && go(prevId)} disabled={prevId === null}>Previous</button>
        <button className="btn primary" aria-keyshortcuts="ArrowRight" title="Next step (right arrow key)" onClick={() => nextId && go(nextId)} disabled={nextId === null}>Next</button>
        <button className="btn" onClick={() => go(lastId)} disabled={step.id === lastId}>Last</button>
      </nav>
      {dimOpen && (
        <Sheet title="Dimensions on the model" onClose={() => setDimOpen(false)}>
          <DimensionPicker hasRod={model.hasRod} />
          <p className="hl">Materials are labelled once the step has put them on the frame: rods from step 16 (rounded profile only), pins from step 17, wire from step 19.</p>
        </Sheet>
      )}
      {listOpen && (
        <Sheet title="All steps" onClose={() => setListOpen(false)}>
          <ol className="steplist">
            {STEPS.map((s) => (
              <li key={s.id} className={`${s.id === step.id ? 'now' : ''} ${progress.done.includes(s.id) ? 'done' : ''} ${isSkipped(s, cfg) ? 'skipped' : ''}`}>
                <button onClick={() => { go(s.id); setListOpen(false) }}>
                  <span className="num">{s.id}</span>
                  <span className="t">{stepTitle(s, ctx)} <small>· {isSkipped(s, cfg) ? 'not needed with this profile' : s.phase}</small></span>
                  <span className="tick" aria-label={progress.done.includes(s.id) ? 'done' : 'not done'}>{progress.done.includes(s.id) ? '✓ done' : ''}</span>
                </button>
              </li>
            ))}
          </ol>
        </Sheet>
      )}
    </>
  )
}
