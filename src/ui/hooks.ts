import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useApp } from '../state/store'
import { derive, warnings } from '../geometry/derive'
import { buildModel, type Model } from '../geometry/parts'
import { stepCtx, type StepCtx } from '../data/steps'

/** Derived values and warnings for the live configuration. */
export function useDerived() {
  const cfg = useApp((s) => s.cfg)
  return useMemo(() => ({ cfg, d: derive(cfg), warns: warnings(cfg) }), [cfg])
}

/** The model depends only on string count and side length, so a tension change never rebuilds geometry. */
export function useModel(): Model {
  const strings = useApp((s) => s.cfg.strings)
  const sideLength = useApp((s) => s.cfg.sideLength)
  const sideHeight = useApp((s) => s.cfg.sideHeight)
  const sideLift = useApp((s) => s.cfg.sideLift)
  const endProfile = useApp((s) => s.cfg.endProfile)
  const edgeSize = useApp((s) => s.cfg.edgeSize)
  return useMemo(() => buildModel({ strings, sideLength, sideHeight, sideLift, endProfile, edgeSize, tension: 8 }), [strings, sideLength, sideHeight, sideLift, endProfile, edgeSize])
}

export function useStepCtx(): StepCtx {
  const { cfg, d } = useDerived()
  return useMemo(() => stepCtx(cfg, d), [cfg, d])
}

export function useReduced(): boolean {
  const pref = useApp((s) => s.reducedMotion)
  const [os, setOs] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setOs(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return pref ?? os
}

/** Keep the screen awake while mounted. Falls back quietly where the browser has no wake lock. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const acquire = async () => {
      try {
        const l = await navigator.wakeLock.request('screen')
        if (cancelled) void l.release()
        else lock = l
      } catch { /* denied or unsupported: carry on */ }
    }
    void acquire()
    const vis = () => { if (document.visibilityState === 'visible') void acquire() }
    document.addEventListener('visibilitychange', vis)
    return () => { cancelled = true; document.removeEventListener('visibilitychange', vis); void lock?.release() }
  }, [active])
}

export function useElementSize(ref: RefObject<HTMLElement>) {
  const [size, setSize] = useState({ w: 1, h: 1 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 1, h: el.clientHeight || 1 }))
    ro.observe(el)
    setSize({ w: el.clientWidth || 1, h: el.clientHeight || 1 })
    return () => ro.disconnect()
  }, [ref])
  return size
}

export function useInterval(cb: () => void, ms: number | null) {
  const saved = useRef(cb)
  saved.current = cb
  useEffect(() => {
    if (ms === null) return
    const id = setInterval(() => saved.current(), ms)
    return () => clearInterval(id)
  }, [ms])
}
