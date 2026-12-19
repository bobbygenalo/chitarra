import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { C, DEFAULT_CONFIG, type Config } from '../data/constants'
import { STEPS } from '../data/steps'
import { DEFAULT_DIMS, type DimKey } from '../data/dimensions'
import { END_PROFILES } from '../geometry/profile'

export type Tab = 'materials' | 'model' | 'build'
export interface Progress { step: number; done: number[]; pair: number }
const SCHEMA_VERSION = 4

interface Persisted {
  cfg: Config
  /** on-hand overrides by material id; absent = use the seed value */
  onHand: Record<string, number | null>
  progress: Progress
  tab: Tab
  /** null follows the operating system setting */
  reducedMotion: boolean | null
  /** which dimension labels the Model canvas shows */
  dims: Record<DimKey, boolean>
}

interface Actions {
  setDim: (key: DimKey, on: boolean) => void
  setDims: (keys: DimKey[], on: boolean) => void
  setCfg: (patch: Partial<Config>) => void
  setOnHand: (id: string, v: number | null) => void
  setTab: (t: Tab) => void
  setStep: (n: number) => void
  toggleDone: (n: number) => void
  setPair: (n: number) => void
  setReducedMotion: (v: boolean | null) => void
  resetProgress: () => void
}

export type AppState = Persisted & Actions

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export function sanitizeConfig(c: Partial<Config>): Config {
  const base = { ...DEFAULT_CONFIG, ...c }
  const sideHeight = clamp(Math.round(Number(base.sideHeight) / C.sideHeightStep) * C.sideHeightStep, C.sideHeightMin, C.sideHeightMax) || DEFAULT_CONFIG.sideHeight
  return {
    strings: ([28, 42, 56] as const).includes(base.strings as 28) ? base.strings : DEFAULT_CONFIG.strings,
    sideHeight,
    endProfile: END_PROFILES.some((p) => p.id === base.endProfile) ? base.endProfile : DEFAULT_CONFIG.endProfile,
    edgeSize: clamp(Math.round((Number(base.edgeSize) || DEFAULT_CONFIG.edgeSize) / C.edgeSizeStep) * C.edgeSizeStep, C.edgeSizeMin, C.edgeSizeMax),
    // the sides never rise closer than minDrop to the tops of the ends, so the lift gives way first
    sideLift: clamp(Math.round((Number.isFinite(Number(base.sideLift)) ? Number(base.sideLift) : DEFAULT_CONFIG.sideLift) / C.sideHeightStep) * C.sideHeightStep, 0, Math.min(C.sideLiftMax, C.endHeight - sideHeight - C.minDrop)),
    sideLength: clamp(Math.round(Number(base.sideLength) / C.stepLength) * C.stepLength, C.sideLengthMin, C.sideLengthMax) || DEFAULT_CONFIG.sideLength,
    tension: clamp(Number(base.tension) || DEFAULT_CONFIG.tension, 5, 20),
    tensionLimit: clamp(Number(base.tensionLimit) || DEFAULT_CONFIG.tensionLimit, 5, 60),
    units: base.units === 'mm' ? 'mm' : 'in',
  }
}

const emptyProgress = (): Progress => ({ step: 1, done: [], pair: 0 })
const urlConfig = (): Partial<Config> & { tab?: Tab } => {
  try {
    const q = new URLSearchParams(window.location.search)
    const out: Partial<Config> & { tab?: Tab } = {}
    if (q.has('n')) out.strings = Number(q.get('n')) as Config['strings']
    if (q.has('l')) out.sideLength = Number(q.get('l'))
    if (q.has('h')) out.sideHeight = Number(q.get('h'))
    if (q.has('k')) out.sideLift = Number(q.get('k'))
    if (q.has('p')) out.endProfile = q.get('p') as Config['endProfile']
    if (q.has('e')) out.edgeSize = Number(q.get('e'))
    if (q.has('t')) out.tension = Number(q.get('t'))
    if (q.has('lim')) out.tensionLimit = Number(q.get('lim'))
    if (q.get('u') === 'mm' || q.get('u') === 'in') out.units = q.get('u') as 'in' | 'mm'
    const tab = q.get('tab')
    if (tab === 'materials' || tab === 'model' || tab === 'build') out.tab = tab
    return out
  } catch {
    return {}
  }
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      cfg: DEFAULT_CONFIG,
      onHand: {},
      progress: emptyProgress(),
      tab: 'model', // the app opens on the Model; a ?tab= in the URL overrides it
      reducedMotion: null,
      dims: DEFAULT_DIMS,
      setDim: (key, on) => set((s) => ({ dims: { ...s.dims, [key]: on } })),
      setDims: (keys, on) => set((s) => ({ dims: { ...s.dims, ...Object.fromEntries(keys.map((k) => [k, on])) } })),
      setCfg: (patch) => set((s) => ({ cfg: sanitizeConfig({ ...s.cfg, ...patch }) })),
      setOnHand: (id, v) => set((s) => ({ onHand: { ...s.onHand, [id]: v === null ? null : Math.max(0, Math.round(v * 100) / 100) } })),
      setTab: (tab) => set({ tab }),
      setStep: (n) => set((s) => ({ progress: { ...s.progress, step: clamp(n, 1, STEPS.length) } })),
      toggleDone: (n) => set((s) => {
        const p = s.progress
        const done = p.done.includes(n) ? p.done.filter((x) => x !== n) : [...p.done, n].sort((a, b) => a - b)
        return { progress: { ...p, done } }
      }),
      setPair: (n) => set((s) => ({ progress: { ...s.progress, pair: Math.max(0, n) } })),
      setReducedMotion: (v) => set({ reducedMotion: v }),
      resetProgress: () => set({ progress: emptyProgress() }),
    }),
    {
      name: 'chitarra:v1',
      version: SCHEMA_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ cfg: s.cfg, onHand: s.onHand, progress: s.progress, reducedMotion: s.reducedMotion, dims: s.dims }),
      migrate: (persisted, version) => {
        const p = persisted as Record<string, unknown>
        if (version < 2) { // v1 kept progress for two builds; keep build 1's
          const old = p.progress as Record<string, Progress> | undefined
          p.progress = old?.['1'] ?? emptyProgress()
          delete p.activeBuild
          if (p.cfg) delete (p.cfg as Record<string, unknown>).builds
        }
        if (version < 4 && (p.cfg as Record<string, unknown> | undefined)?.sideLength === 18) delete (p.cfg as Record<string, unknown>).sideLength // 18 was the old default; 16 is the new one
        if (version < 3) { // v3 changed the opening profile: start everyone on the new default once
          if (p.cfg) delete (p.cfg as Record<string, unknown>).endProfile
          delete p.tab
        }
        return p as unknown as AppState
      },
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Persisted>
        const u = urlConfig()
        const { tab: urlTab, ...urlCfg } = u
        return {
          ...current, ...p,
          cfg: sanitizeConfig({ ...current.cfg, ...p.cfg, ...urlCfg }), // the URL wins over saved state
          tab: urlTab ?? current.tab,
          progress: { ...emptyProgress(), ...p.progress },
          dims: { ...DEFAULT_DIMS, ...p.dims },
        }
      },
    },
  ),
)

/** Mirror the configuration into the URL so a link reproduces it. */
export function syncUrl(s: Pick<Persisted, 'cfg' | 'tab'>) {
  try {
    const q = new URLSearchParams({ n: String(s.cfg.strings), l: String(s.cfg.sideLength), h: String(s.cfg.sideHeight), k: String(s.cfg.sideLift), p: s.cfg.endProfile, e: String(s.cfg.edgeSize), t: String(s.cfg.tension), u: s.cfg.units, tab: s.tab })
    if (s.cfg.tensionLimit !== DEFAULT_CONFIG.tensionLimit) q.set('lim', String(s.cfg.tensionLimit))
    window.history.replaceState(null, '', `${window.location.pathname}?${q.toString()}`)
  } catch { /* file:// or sandboxed */ }
}

// ---------------------------------------------------------------- view state (not persisted)
import type { CameraName } from '../data/steps'

export interface ViewState {
  explode: number
  staged: boolean
  selected: string | null
  focusItem: string | null
  showStrings: boolean
  showPins: boolean
  showRods: boolean
  showScrews: boolean
  seeThrough: boolean
  dimensions: boolean
  trueScale: boolean
  /** slow auto-orbit in the 3/4 view; it stops as soon as the viewer touches the model */
  orbit: boolean
  cam: { name: CameraName; nonce: number }
  set: (p: Partial<ViewState>) => void
  gotoCamera: (name: CameraName) => void
}
export const useView = create<ViewState>((set) => ({
  explode: 0, staged: false, selected: null, focusItem: null, showStrings: true, showPins: true, showRods: true, showScrews: true,
  seeThrough: false, dimensions: false, trueScale: false, orbit: true, cam: { name: 'three-quarter', nonce: 0 },
  set: (p) => set(p),
  gotoCamera: (name) => set((s) => ({ cam: { name, nonce: s.cam.nonce + 1 } })),
}))
