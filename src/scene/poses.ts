import * as THREE from 'three'
import { C } from '../data/constants'
import { explodeOffsets, type Model } from '../geometry/parts'
import type { SceneTarget } from '../data/steps'

export type Cur = SceneTarget & { explode: number; off: ReturnType<typeof explodeOffsets> }

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
export const smooth = (t: number) => t * t * (3 - 2 * t)

export const MILL_Y = 0.5

/** Flat-on-the-bench orientations. The outside face of each end faces up and the top edge points toward the reference edge. */
const basis = (ex: THREE.Vector3, ey: THREE.Vector3) => {
  const ez = new THREE.Vector3().crossVectors(ex, ey)
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, ey, ez))
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const FLAT: Record<string, THREE.Quaternion> = {
  'front-end': basis(V(0, -1, 0), V(0, 0, -1)),
  'back-end': basis(V(0, 1, 0), V(0, 0, -1)),
  'side-l': basis(V(1, 0, 0), V(0, 0, 1)),
  'side-r': basis(V(1, 0, 0), V(0, 0, 1)),
}
const IDENT = new THREE.Quaternion()

export interface MillGeometry {
  x0: number
  zr0: number
  c: number
  k: number
  e: number
  testLen: number
  y2: number
  L: number
  /** side height: width of the narrow strip */
  sh: number
}
export function millGeometry(L: number, sh: number): MillGeometry {
  const k = C.kerf
  const c = 2 * L + C.cutAllowance
  const e = C.endLength
  return { x0: -C.rawBoard.length / 2, zr0: -C.rawBoard.width / 2, c, k, e, testLen: c - 2 * e - 2 * k, y2: C.endHeight + k, L, sh }
}

/** Progress of each milling stage from the animated `mill` value. */
export const stages = (mill: number) => ({
  p1: clamp01(mill), p2: clamp01(mill - 1), p3: clamp01(mill - 2), p4: clamp01(mill - 3), p5: clamp01(mill - 4),
})

/** Centre of the strip each piece is cut from, in the milling layout. */
export function millPos(id: string, cur: Pick<Cur, 'mill'>, g: MillGeometry, out: THREE.Vector3) {
  const s = stages(cur.mill)
  const wz = g.zr0 + C.endHeight / 2 - 2.5 * smooth(s.p2)
  const nz = g.zr0 + g.y2 + g.sh / 2 - 1.2 * smooth(s.p3)
  switch (id) {
    case 'front-end': return out.set(g.x0 + g.e / 2 - 1.5 * smooth(s.p4), MILL_Y, wz)
    case 'back-end': return out.set(g.x0 + g.c - g.e / 2 + 1.5 * smooth(s.p4), MILL_Y, wz)
    case 'test': return out.set(g.x0 + g.e + g.k + g.testLen / 2, MILL_Y, wz)
    case 'side-l': return out.set(g.x0 + g.L / 2 - 1.5 * smooth(s.p5), MILL_Y, nz)
    case 'side-r': return out.set(g.x0 + g.L + g.k + g.L / 2, MILL_Y, nz)
  }
  return out.set(0, MILL_Y, 0)
}

/** Tidy bench layout: ends at the back, sides in the middle, test stock in front. */
export function benchPos(id: string, L: number, out: THREE.Vector3) {
  switch (id) {
    case 'front-end': return out.set(-6, MILL_Y, -4.5)
    case 'back-end': return out.set(6, MILL_Y, -4.5)
    case 'side-l': return out.set(-(L / 2 + 0.5), MILL_Y, 0.5)
    case 'side-r': return out.set(L / 2 + 0.5, MILL_Y, 0.5)
    case 'test': return out.set(0, MILL_Y, 5)
  }
  return out.set(0, MILL_Y, 0)
}

const tmpA = new THREE.Vector3()
const tmpB = new THREE.Vector3()

/** Position and orientation of a wooden part: milling layout -> bench -> assembled frame, plus its explode offset. */
export function partPose(id: 'front-end' | 'back-end' | 'side-l' | 'side-r', cur: Cur, m: Model, g: MillGeometry, pos: THREE.Vector3, quat: THREE.Quaternion) {
  millPos(id, cur, g, tmpA)
  benchPos(id, m.L, tmpB)
  tmpA.lerp(tmpB, smooth(clamp01(cur.tidy)))
  const asm = id === 'front-end' ? m.front.center : id === 'back-end' ? m.back.center : id === 'side-l' ? m.sides[0].center : m.sides[1].center
  tmpB.set(asm[0], asm[1], asm[2])
  const t = smooth(clamp01(cur.close))
  pos.copy(tmpA).lerp(tmpB, t)
  quat.copy(FLAT[id]).slerp(IDENT, t)
  const o = cur.off[id]
  pos.x += o[0] * t; pos.y += o[1] * t; pos.z += o[2] * t
}

/** Rates (1/s) at which the scene eases toward its target. */
const RATE: Partial<Record<keyof SceneTarget | 'explode', number>> = {
  pasta: 0.4, profile: 2.5, mill: 2.2, close: 2.4, tidy: 2.6, finish: 2.4, rods: 3, screws: 1.8, pins: 1.6, strings: 3.2, explode: 6,
  pinHoles: 2.2, tailHoles: 2.2, wireHoles: 2.2, screwHoles: 3, grooves: 3, testHoles: 3, stubs: 4, cut: 8,
}

export function ease(cur: Cur, tgt: SceneTarget & { explode: number }, dt: number, instant: boolean) {
  const c = cur as unknown as Record<string, number>
  const t = tgt as unknown as Record<string, number>
  let moving = false
  for (const k of Object.keys(t)) {
    const rate = RATE[k as keyof typeof RATE] ?? 3
    const d = t[k] - c[k]
    if (Math.abs(d) < 1e-4 || instant) { c[k] = t[k]; continue }
    moving = true
    if (k === 'pasta') {
      // the demonstration plays at a steady pace, forward or back
      const step = 0.42 * dt
      c[k] = Math.abs(d) <= step ? t[k] : c[k] + Math.sign(d) * step
    } else if (k === 'strings') {
      // linear so a wire is drawn at a steady pace, with a little easing near the end
      const step = Math.max(0.9, Math.abs(d) * rate) * dt
      c[k] = Math.abs(d) <= step ? t[k] : c[k] + Math.sign(d) * step
    } else c[k] += d * (1 - Math.exp(-rate * dt))
  }
  cur.off = explodeOffsets(cur.explode)
  return moving
}
