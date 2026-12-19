import { ASSUMED, C, DEFAULT_CONFIG } from '../data/constants'
import { getLayout, type HoleLayout } from '../data/layouts'
import { derive, type Derived, type DeriveInput } from './derive'
import { DEFAULT_END_PROFILE, endHasRod, outsidePath, wireInnerX, type EndProfileId } from './profile'

/**
 * World frame (inches): +x runs from the front end to the back end, +y is up, +z is across the frame.
 * Bottoms are at y = 0. The frame is centred on x = 0 and z = 0.
 * Template coordinates (x right, y up, viewed from outside the end face) map to:
 *   front end:  z = x - W/2   (looking along +x, right is +z)
 *   back end:   z = W/2 - x   (looking along -x, right is -z)
 */
export type V3 = [number, number, number]

export type PartType = 'end' | 'side' | 'rod' | 'pin' | 'screw' | 'string'

export interface PartInfo {
  id: string
  type: PartType
  name: string
  qty: number
  /** box: [x, y, z] extents as installed; cyl: [diameter, length] */
  size: number[]
  shape: 'box' | 'cyl' | 'wire'
  material: string
  installStep: number
  role: string
}

export interface Hole {
  /** centre on the face, in the end's local frame (origin at the end's centre) */
  local: V3
  /** +1 or -1: which way the hole opens, along local x */
  normal: 1 | -1
  r: number
  depth: number
  /** row index for "row by row" reveals */
  row: number
}

export interface EndGeom {
  id: 'front' | 'back'
  center: V3
  size: V3
  /** outward direction along world x */
  out: 1 | -1
  holesOut: Hole[] // on the outside face
  holesIn: Hole[] // on the inside face
  guideZ: number[] // local z of each string guide groove
  /** profile of the top of the board and the size of its slices or radius */
  profile: EndProfileId
  edge: number
  rodZ: number
}

export interface Pin { i: number; base: V3; dir: 1 | -1; y: number; z: number; row: number; eye: V3 }
export interface Screw { head: V3; dir: V3; end: 'front' | 'back'; length: number }
export interface StringPath { i: number; points: V3[]; stub: [V3, V3]; pair: number; lengths: number[]; total: number }

export interface Model {
  cfg: DeriveInput
  d: Derived
  layout: HoleLayout
  L: number
  /** height of the two sides */
  sideHeight: number
  /** gap under the sides; the frame rests on the two ends */
  sideLift: number
  /** y of the tops of the sides */
  sideTop: number
  half: number
  W: number
  front: EndGeom
  back: EndGeom
  sides: { id: string; center: V3; size: V3 }[]
  /** empty when the end profile goes without a bridge rod */
  rods: { id: string; center: V3; length: number; r: number }[]
  hasRod: boolean
  rodTop: number
  stringY: number
  pins: Pin[]
  screws: Screw[]
  strings: StringPath[]
  stitches: [V3, V3][]
  stringZ: number[]
  pairs: [number, number][]
  parts: PartInfo[]
  pinRows: number
}

const dist3 = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** How a pin sits in the end board: the eye is a set height above the wood, which fixes how much of the pin is buried. */
export function pinSeat(): { eye: number; proud: number; buried: number } {
  const eye = ASSUMED.pinEyeHeight.value
  const proud = eye + C.pinEyeFromHead
  return { eye, proud, buried: C.pinLength - proud }
}

/** Distinct, sorted values of ys (rounded to 0.01) -> row index lookup. */
function rowIndex(ys: number[]): (y: number) => number {
  const rows = [...new Set(ys.map((y) => Math.round(y * 100)))].sort((a, b) => a - b)
  return (y) => rows.indexOf(Math.round(y * 100))
}

export function buildModel(cfg: DeriveInput, layout: HoleLayout = getLayout(cfg.strings)): Model {
  const d = derive(cfg)
  const N = cfg.strings
  const L = cfg.sideLength
  const sh = cfg.sideHeight ?? DEFAULT_CONFIG.sideHeight
  const lift = cfg.sideLift ?? DEFAULT_CONFIG.sideLift
  const profile = cfg.endProfile ?? DEFAULT_END_PROFILE
  const edge = cfg.edgeSize ?? DEFAULT_CONFIG.edgeSize
  const t = C.thickness
  const half = L / 2
  const W = C.endLength
  const eH = C.endHeight
  const faceX = half + t // outside face of the back end; the front is the mirror image
  const endCx = half + t / 2
  const depth = ASSUMED.pinHoleDepth.value
  const rodR = C.rodDia / 2
  const hasRod = endHasRod(profile)
  const rodTop = hasRod ? eH - ASSUMED.rodGrooveDepth.value + rodR + rodR : eH // groove depth below the edge, rod centre on the edge
  const rodCy = eH - ASSUMED.rodGrooveDepth.value + rodR
  const stringY = rodTop + C.wireDia / 2 + (hasRod ? 0 : 0.002) // the wire rests on the rod, or straight on the flat top

  // string index = groove order (z ascending)
  const stringZ = layout.grooves.map((g) => g.x - W / 2)
  const rowOf = rowIndex(layout.frontPins.map((p) => p.y))
  const wireRow = rowIndex(layout.backWires.map((p) => p.y))

  const frontLocal = (m: { x: number; y: number }): [number, number] => [m.y - eH / 2, m.x - W / 2] // [local y, local z]
  const backLocal = (m: { x: number; y: number }): [number, number] => [m.y - eH / 2, W / 2 - m.x]

  const front: EndGeom = { id: 'front', center: [-endCx, eH / 2, 0], size: [t, eH, W], out: -1, holesOut: [], holesIn: [], guideZ: stringZ.slice(), profile, edge, rodZ: 0 }
  const back: EndGeom = { id: 'back', center: [endCx, eH / 2, 0], size: [t, eH, W], out: 1, holesOut: [], holesIn: [], guideZ: stringZ.slice(), profile, edge, rodZ: 0 }

  // front end: pin holes (blind) and tail holes (through) on the outside face
  const pins: Pin[] = []
  layout.frontPins.forEach((p, i) => {
    const [ly, lz] = frontLocal(p)
    front.holesOut.push({ local: [-t / 2, ly, lz], normal: -1, r: p.d / 2, depth, row: rowOf(p.y) })
    pins.push({
      i, dir: -1, y: p.y, z: lz, row: rowOf(p.y),
      base: [-faceX, p.y, lz],
      eye: [-faceX - ASSUMED.pinEyeHeight.value, p.y, lz],
    })
  })
  layout.frontTails.forEach((p, i) => {
    const [ly, lz] = frontLocal(p)
    front.holesOut.push({ local: [-t / 2, ly, lz], normal: -1, r: p.d / 2, depth: t, row: rowOf(layout.frontPins[i].y) })
    front.holesIn.push({ local: [t / 2, ly, lz], normal: 1, r: p.d / 2, depth: t, row: rowOf(layout.frontPins[i].y) })
  })
  // back end: wire holes through the thickness
  const backZ = layout.backWires.map((m) => backLocal(m)[1])
  layout.backWires.forEach((p, j) => {
    const [ly, lz] = backLocal(p)
    const row = wireRow(p.y)
    back.holesOut.push({ local: [t / 2, ly, lz], normal: 1, r: p.d / 2, depth: t, row })
    back.holesIn.push({ local: [-t / 2, ly, lz], normal: -1, r: p.d / 2, depth: t, row })
    void j
  })
  // which back hole serves which string (match by z)
  const holeOfString = stringZ.map((z) => {
    let best = 0, bd = Infinity
    backZ.forEach((bz, j) => { const dd = Math.abs(bz - z); if (dd < bd) { bd = dd; best = j } })
    return best
  })
  const stringOfHole: number[] = []
  holeOfString.forEach((j, i) => (stringOfHole[j] = i))
  const pairs: [number, number][] = layout.backWirePairs.map(([a, b]) => {
    const s = [stringOfHole[a], stringOfHole[b]].sort((x, y) => x - y) as [number, number]
    return s
  })
  pairs.sort((a, b) => a[0] - b[0])
  const pairOfString: number[] = []
  pairs.forEach(([a, b], k) => { pairOfString[a] = k; pairOfString[b] = k })

  const sides = [
    { id: 'side-l', center: [0, lift + sh / 2, -(d.openingWidth / 2 + t / 2)] as V3, size: [L, sh, t] as V3 },
    { id: 'side-r', center: [0, lift + sh / 2, d.openingWidth / 2 + t / 2] as V3, size: [L, sh, t] as V3 },
  ]
  const rods = hasRod ? [
    { id: 'rod-front', center: [-endCx, rodCy, 0] as V3, length: W, r: rodR },
    { id: 'rod-back', center: [endCx, rodCy, 0] as V3, length: W, r: rodR },
  ] : []

  // corner screws: 3 per corner, on the centreline of the sides, at 1/2, 1-1/2 and 2-1/2 in. up
  const screws: Screw[] = []
  const sideZ = d.openingWidth / 2 + t / 2
  for (const end of ['front', 'back'] as const) {
    const sx = end === 'front' ? -faceX : faceX
    const dirX = end === 'front' ? 1 : -1
    for (const zz of [-sideZ, sideZ])
      for (let k = 0; k < C.corner.screwsPerCorner; k++) {
        const y = lift + ((k + 0.5) * sh) / C.corner.screwsPerCorner
        screws.push({ head: [sx, y, zz], dir: [dirX, 0, 0], end, length: ASSUMED.screwLength.value })
      }
  }

  // string paths, ordered back stitch -> back hole -> up -> over rods -> front face -> eye -> tail hole
  const eps = 0.012
  // the wire rests on whatever the top outside edge is: a quarter-round or a 45º slice (local x runs outward)
  const over = outsidePath(profile, t, eH, edge, eps)
  const overFront = over.slice().reverse().map(([px, py]) => [-endCx - px, eH / 2 + py] as [number, number])
  const innerX = endCx + wireInnerX(profile, t) // where a rodless wire leaves the wood (the apex flat's inner edge)
  const restBack = (z: number): V3[] => [hasRod ? [endCx, stringY, z] : [innerX, stringY, z]]
  const restFront = (z: number): V3[] => [hasRod ? [-endCx, stringY, z] : [-innerX, stringY, z]]
  const strings: StringPath[] = []
  for (let i = 0; i < N; i++) {
    const z = stringZ[i]
    const bh = layout.backWires[holeOfString[i]]
    const by = bh.y
    const pin = pins[i]
    const tail = layout.frontTails[i]
    const [tly, tlz] = frontLocal(tail)
    const ty = tly + eH / 2
    const eyeX = pin.eye[0]
    const pts: V3[] = [
      [half, by, z], // on the inside face (stitch end)
      [faceX + eps, by, z], // out of the hole
      ...over.map(([px, py]) => [endCx + px, eH / 2 + py, z] as V3), // up the face and over the treated back edge
      ...restBack(z), // over the back rod, or onto the flat top where the wire leaves the wood
      ...restFront(z), // over the front rod, or the matching point at the front
      ...overFront.map(([px, py]) => [px, py, z] as V3), // over the treated front edge and down the face
      [eyeX, pin.y + 0.18, pin.z], // above the pin eye
      [eyeX, pin.y - 0.18, pin.z], // below the pin eye
      [-faceX - eps, ty, tlz], // at the tail hole
      [-half, ty, tlz], // through, flush with the inside face
    ]
    const lengths: number[] = [0]
    for (let k = 1; k < pts.length; k++) lengths.push(lengths[k - 1] + dist3(pts[k - 1], pts[k]))
    strings.push({
      i, points: pts, pair: pairOfString[i],
      stub: [pts[pts.length - 1], [-half + ASSUMED.tailStub.value, ty, tlz]],
      lengths, total: lengths[lengths.length - 1],
    })
  }
  const stitches: [V3, V3][] = pairs.map(([a, b]) => [strings[a].points[0], strings[b].points[0]])

  const parts: PartInfo[] = [
    { id: 'front-end', type: 'end', name: 'Front end', qty: 1, size: [t, eH, W], shape: 'box', material: 'Hard maple', installStep: 15, role: `Holds ${N} zither pins and ${N} tail holes. Top outside edge ${profile === 'round' ? `rounded to a ${edge} in. radius` : `sliced at 45º, ${edge} in.`}.` },
    { id: 'back-end', type: 'end', name: 'Back end', qty: 1, size: [t, eH, W], shape: 'box', material: 'Hard maple', installStep: 15, role: `Holds ${N} wire holes, drilled in pairs. Top outside edge ${profile === 'round' ? `rounded to a ${edge} in. radius` : `sliced at 45º, ${edge} in.`}.` },
    { id: 'side-l', type: 'side', name: 'Side', qty: 2, size: [L, sh, t], shape: 'box', material: 'Hard maple', installStep: 15, role: `Spacer between the ends; raised ${lift} in. off the bottom so cut pasta can pass under.` },
    { id: 'side-r', type: 'side', name: 'Side', qty: 2, size: [L, sh, t], shape: 'box', material: 'Hard maple', installStep: 15, role: `Spacer between the ends; raised ${lift} in. off the bottom so cut pasta can pass under.` },
    ...(hasRod ? [{ id: 'rod-front', type: 'rod', name: 'Bridge rod', qty: 2, size: [C.rodDia, W], shape: 'cyl', material: '260 brass or 304 stainless', installStep: 16, role: 'Strings rest on it at each end.' } as PartInfo, { id: 'rod-back', type: 'rod', name: 'Bridge rod', qty: 2, size: [C.rodDia, W], shape: 'cyl', material: '260 brass or 304 stainless', installStep: 16, role: 'Strings rest on it at each end.' } as PartInfo] : []),
    { id: 'pins', type: 'pin', name: 'Zither pin', qty: N, size: [C.pinDia, C.pinLength], shape: 'cyl', material: 'Nickel-plated steel', installStep: 17, role: 'One per string; winds and holds the wire.' },
    { id: 'screws', type: 'screw', name: 'Corner screw', qty: 12, size: [0.164, ASSUMED.screwLength.value], shape: 'cyl', material: '#8 stainless', installStep: 15, role: '3 per corner, through the face of each end into the end grain of the sides.' },
    { id: 'strings', type: 'string', name: 'String', qty: N, size: [C.wireDia, d.freeLength], shape: 'wire', material: '304 spring-tempered stainless', installStep: 20, role: `Cut as ${N / 2} wires, each forming two strings.` },
  ]

  return {
    cfg, d, layout, L, sideHeight: sh, sideLift: lift, sideTop: lift + sh, half, W, front, back, sides, rods, hasRod, rodTop, stringY, pins, screws, strings, stitches,
    stringZ, pairs, parts, pinRows: Math.max(...pins.map((p) => p.row)) + 1,
  }
}

// ---------------------------------------------------------------- exploded view

export const EXPLODE = { end: 6, side: 6, rod: 4, pin: 3.5, screw: 8, string: 8 } as const

export type GroupId = 'front-end' | 'back-end' | 'side-l' | 'side-r' | 'rod-front' | 'rod-back' | 'pins' | 'screws-front' | 'screws-back' | 'strings'

/** Translation of each part group at explode amount e (0..1), along the direction it was installed from. */
export function explodeOffsets(e: number): Record<GroupId, V3> {
  const E = EXPLODE
  return {
    'front-end': [-E.end * e, 0, 0],
    'back-end': [E.end * e, 0, 0],
    'side-l': [0, 0, -E.side * e],
    'side-r': [0, 0, E.side * e],
    'rod-front': [-E.end * e, E.rod * e, 0],
    'rod-back': [E.end * e, E.rod * e, 0],
    pins: [-(E.end + E.pin) * e, 0, 0],
    'screws-front': [-(E.end + E.screw) * e, 0, 0],
    'screws-back': [(E.end + E.screw) * e, 0, 0],
    strings: [0, E.string * e, 0],
  }
}

export interface Box { min: V3; max: V3 }
const boxOf = (c: V3, s: V3): Box => ({ min: [c[0] - s[0] / 2, c[1] - s[1] / 2, c[2] - s[2] / 2], max: [c[0] + s[0] / 2, c[1] + s[1] / 2, c[2] + s[2] / 2] })
const shift = (b: Box, o: V3): Box => ({ min: [b.min[0] + o[0], b.min[1] + o[1], b.min[2] + o[2]], max: [b.max[0] + o[0], b.max[1] + o[1], b.max[2] + o[2]] })
export function boxOfPoints(pts: V3[], pad = 0): Box {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of pts) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k] - pad); max[k] = Math.max(max[k], p[k] + pad) }
  return { min, max }
}
export const boxesOverlap = (a: Box, b: Box) => [0, 1, 2].every((k) => a.min[k] < b.max[k] - 1e-6 && b.min[k] < a.max[k] - 1e-6)

/** Axis-aligned bounds of every explode group at amount e. Used by tests and the label layout. */
export function groupBoxes(m: Model, e: number): Partial<Record<GroupId, Box>> & Record<'front-end' | 'back-end' | 'side-l' | 'side-r' | 'pins' | 'screws-front' | 'screws-back' | 'strings', Box> {
  const o = explodeOffsets(e)
  const pinPts: V3[] = m.pins.flatMap((p) => [
    [p.base[0] + p.dir * pinSeat().proud, p.y - C.pinDia / 2, p.z - C.pinDia / 2] as V3,
    [p.base[0] - p.dir * pinSeat().buried, p.y + C.pinDia / 2, p.z + C.pinDia / 2] as V3,
  ])
  const scr = (end: 'front' | 'back'): Box => boxOfPoints(m.screws.filter((s) => s.end === end).flatMap((s) => [s.head, [s.head[0] + s.dir[0] * s.length, s.head[1], s.head[2]] as V3]), C.corner.screwHeadDia / 2)
  const strPts = m.strings.flatMap((s) => [...s.points, ...s.stub])
  const rod = (r: Model['rods'][number]) => boxOf(r.center, [r.r * 2, r.r * 2, r.length])
  return {
    'front-end': shift(boxOf(m.front.center, m.front.size), o['front-end']),
    'back-end': shift(boxOf(m.back.center, m.back.size), o['back-end']),
    'side-l': shift(boxOf(m.sides[0].center, m.sides[0].size), o['side-l']),
    'side-r': shift(boxOf(m.sides[1].center, m.sides[1].size), o['side-r']),
    ...(m.rods.length ? { 'rod-front': shift(rod(m.rods[0]), o['rod-front']), 'rod-back': shift(rod(m.rods[1]), o['rod-back']) } : {}),
    pins: shift(boxOfPoints(pinPts), o.pins),
    'screws-front': shift(scr('front'), o['screws-front']),
    'screws-back': shift(scr('back'), o['screws-back']),
    strings: shift(boxOfPoints(strPts), o.strings),
  }
}

/** Do the screws clear every pin, tail and wire hole? Returns the smallest gap found (inches, negative if they collide). */
export function screwClearance(m: Model): number {
  let min = Infinity
  const sr = C.corner.screwHeadDia / 2
  for (const s of m.screws) {
    const holes = s.end === 'front' ? [...m.front.holesOut, ...m.front.holesIn] : [...m.back.holesOut, ...m.back.holesIn]
    const c = s.end === 'front' ? m.front.center : m.back.center
    for (const h of holes) {
      const hy = c[1] + h.local[1], hz = c[2] + h.local[2]
      min = Math.min(min, Math.hypot(hy - s.head[1], hz - s.head[2]) - sr - h.r)
    }
  }
  return min
}
