/**
 * Profiles for the top of the two end boards. Pure functions, no rendering.
 *
 * Cross-section coordinates: x runs through the thickness, y is height, both measured from the centre of the
 * end board. The OUTSIDE face (the one carrying the pins or the wire holes) is at +x, and the INSIDE face (toward
 * the opening) is at -x. Callers mirror x for the front end.
 *
 * Three shapes:
 *   round  a flat top with a quarter-round on the outside edge; a bridge rod lies in a groove across the top
 *   ridge  two 45º slopes meet at a point in the middle of the thickness (with a small flat as the string seat)
 *   ramp   one shallow slope from the outside face up to a point at the inside top edge
 * The two pointed shapes go without a rod: the wire rests on the apex. Each can also have a 45º slope on the two
 * short top edges (a "hip"), which keeps the end of the apex from standing proud above the frame sides.
 */
export type EndProfileId = 'round' | 'point-out' | 'point-both' | 'point-out-ends' | 'point-both-ends'

export type EndShape = 'round' | 'ridge' | 'ramp'

export interface EndProfile {
  id: EndProfileId
  label: string
  shape: EndShape
  /** also a 45º slope on the two short top edges, above the frame sides */
  ends: boolean
  /** whether a bridge rod lies in a groove across the top (only the rounded profile has one) */
  rod: boolean
  blurb: string
}

export const END_PROFILES: EndProfile[] = [
  { id: 'round', label: 'Rounded outside', shape: 'round', ends: false, rod: true, blurb: 'Flat top with a quarter-round on the outside edge. A bridge rod lies in a groove across the top.' },
  { id: 'point-out', label: 'Point, outside slope', shape: 'ramp', ends: false, rod: false, blurb: 'One shallow slope from the outside face up to a point at the inside top edge. No bridge rod: the strings rest on the point.' },
  { id: 'point-both', label: 'Point, 45º ridge', shape: 'ridge', ends: false, rod: false, blurb: 'Two 45º slopes meet in a ridge along the middle of the top. No bridge rod: the strings rest on the ridge.' },
  { id: 'point-out-ends', label: 'Point, slope + hip', shape: 'ramp', ends: true, rod: false, blurb: 'The outside-slope point, plus a 45º slope on each short top edge above the frame sides.' },
  { id: 'point-both-ends', label: 'Point, ridge + hip', shape: 'ridge', ends: true, rod: false, blurb: 'The 45º ridge, plus a 45º slope on each short top edge above the frame sides (a hipped roof).' },
]

/** What the app opens with: the pointed ridge with hipped ends. */
export const DEFAULT_END_PROFILE: EndProfileId = 'point-both-ends'

export const endProfile = (id: EndProfileId): EndProfile => END_PROFILES.find((p) => p.id === id) ?? END_PROFILES[0]

/** Width of the small flat left at the apex as the string seat. A knife edge in hard maple would dent and chip. */
export const APEX_FLAT = 0.0625
/** The outside face drops this far below the apex on the asymmetric point (a shallow slope across the thickness). */
export const RAMP_DROP = 0.5

export type Pt = [number, number]

const ARC_SEGMENTS = 8

/** How far the outside face sits below the top of the board's apex or flat. */
export function outsideDrop(id: EndProfileId, t: number, s: number): number {
  const shape = endProfile(id).shape
  if (shape === 'round') return s
  if (shape === 'ramp') return RAMP_DROP
  return (t - APEX_FLAT) / 2 // 45º slope from the face up to the half-flat
}

/** Local x of the point where the wire leaves the wood (the end of the speaking length), relative to the board centre. */
export function wireInnerX(id: EndProfileId, t: number): number {
  const shape = endProfile(id).shape
  if (shape === 'round') return 0 // the rod is centred on the top
  if (shape === 'ridge') return -APEX_FLAT / 2
  return -t / 2 // ramp: the point is at the inside top edge
}

/** The angles (degrees) the wire turns through, from the top, down the outside, to the face. Empty for a round, which spreads one 90º turn over its arc. */
export function bendAngles(id: EndProfileId, t: number): number[] {
  const shape = endProfile(id).shape
  if (shape === 'round') return []
  if (shape === 'ridge') return [45, 45]
  const slope = (Math.atan2(RAMP_DROP, t - APEX_FLAT) * 180) / Math.PI
  return [slope, 90 - slope]
}

/** Included angle of the wood at the apex, degrees (a thin point is fragile). 180 for a flat top. */
export function apexAngle(id: EndProfileId, t: number): number {
  const shape = endProfile(id).shape
  if (shape === 'round') return 180
  if (shape === 'ridge') return 90
  return 90 - (Math.atan2(RAMP_DROP, t - APEX_FLAT) * 180) / Math.PI
}

/** The treatment on the outside top edge as points, from the outside face up to the apex or flat. `eps` offsets outward (for a wire resting on it). */
export function outsidePath(id: EndProfileId, t: number, h: number, s: number, eps = 0, segments = ARC_SEGMENTS): Pt[] {
  const hx = t / 2, hy = h / 2
  const shape = endProfile(id).shape
  if (shape === 'ridge') {
    const d = outsideDrop(id, t, s), k = eps * Math.SQRT1_2 // outward normal of a 45º slope is (1, 1)/sqrt(2)
    return [[hx + k, hy - d + k], [APEX_FLAT / 2 + k, hy + k]]
  }
  if (shape === 'ramp') {
    const run = t - APEX_FLAT, len = Math.hypot(run, RAMP_DROP)
    const nx = RAMP_DROP / len, ny = run / len // outward normal of the slope
    return [[hx + eps * nx, hy - RAMP_DROP + eps * ny], [-hx + APEX_FLAT + eps * nx, hy + eps * ny]]
  }
  // quarter-round: centre (hx - s, hy - s), radius s, from angle 0 (outside face) to 90º (flat top)
  return Array.from({ length: segments + 1 }, (_, i) => {
    const a = (Math.PI / 2) * (i / segments)
    return [hx - s + (s + eps) * Math.cos(a), hy - s + (s + eps) * Math.sin(a)] as Pt
  })
}

/** Closed cross-section (counter-clockwise) of the end board with the outside face at +x. */
export function profilePolygon(id: EndProfileId, t: number, h: number, s: number, segments = ARC_SEGMENTS): Pt[] {
  const hx = t / 2, hy = h / 2
  const shape = endProfile(id).shape
  const pts: Pt[] = [[-hx, -hy], [hx, -hy]]
  pts.push(...outsidePath(id, t, h, s, 0, segments))
  if (shape === 'ridge') pts.push([-APEX_FLAT / 2, hy], [-hx, hy - outsideDrop(id, t, s)])
  else if (shape === 'ramp') pts.push([-hx, hy])
  else pts.push([-hx, hy])
  // drop consecutive duplicates (a slope that meets a corner exactly)
  return pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 1e-9)
}

/** Size of the 45º slice on the two short top edges (also how far the board top is cut down at its ends), or 0 if they stay square. */
export function endCutSize(id: EndProfileId, s: number, t = 1): number {
  const p = endProfile(id)
  return p.ends ? outsideDrop(id, t, s) : 0
}

/** Does this profile use a bridge rod? */
export const endHasRod = (id: EndProfileId): boolean => endProfile(id).rod

/** The top surface a string runs along, from where it first touches to the outside face, with outward normals, for guide grooves. */
export function groovePath(id: EndProfileId, t: number, h: number, s: number, segments = ARC_SEGMENTS): { p: Pt; n: Pt }[] {
  const hx = t / 2, hy = h / 2
  const shape = endProfile(id).shape
  if (shape === 'ridge') {
    const d = outsideDrop(id, t, s)
    return [
      { p: [-APEX_FLAT / 2, hy], n: [0, 1] },
      { p: [APEX_FLAT / 2, hy], n: [0, 1] },
      { p: [hx, hy - d], n: [Math.SQRT1_2, Math.SQRT1_2] },
    ]
  }
  if (shape === 'ramp') {
    const run = t - APEX_FLAT, len = Math.hypot(run, RAMP_DROP)
    return [
      { p: [-hx, hy], n: [0, 1] },
      { p: [-hx + APEX_FLAT, hy], n: [0, 1] },
      { p: [hx, hy - RAMP_DROP], n: [RAMP_DROP / len, run / len] },
    ]
  }
  const out: { p: Pt; n: Pt }[] = [{ p: [-hx, hy], n: [0, 1] }, { p: [hx - s, hy], n: [0, 1] }]
  for (let i = 1; i <= segments; i++) {
    const a = Math.PI / 2 - (Math.PI / 2) * (i / segments)
    out.push({ p: [hx - s + s * Math.cos(a), hy - s + s * Math.sin(a)], n: [Math.cos(a), Math.sin(a)] })
  }
  return out
}

/** Is the point inside the (closed) polygon? Used by tests to check a wire rests on the surface, not inside the wood. */
export function insidePolygon(pt: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
