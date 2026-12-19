import { C } from '../data/constants'
import { apexAngle, bendAngles, endProfile, type EndProfileId } from './profile'

/**
 * A reasoned durability score for an end profile. It is a judgment model, not measured data: nobody has tested how a
 * 0.014 in. stainless wire ages on hard maple. Each criterion is scored 1 to 5 from the geometry, then weighted.
 * Edit the weights here; they must add up to 1.
 */
export const DURABILITY_WEIGHTS = { wireLoad: 0.3, chip: 0.25, finish: 0.15, cleaning: 0.15, replaceable: 0.15 } as const

export interface Criterion { key: keyof typeof DURABILITY_WEIGHTS; label: string; weight: number; score: number; detail: string }
export interface Durability { total: number; criteria: Criterion[]; lineLoad: number }

/** Width of wood the wire effectively crushes at a sharp arris, inches. An assumption; it only scales the chamfer figure. */
const ARRIS_CONTACT = 0.03

const clamp = (v: number, lo = 1, hi = 5) => Math.min(hi, Math.max(lo, v))
const r1 = (v: number) => Math.round(v * 10) / 10

export function durability(id: EndProfileId, size: number, tension: number): Durability {
  const p = endProfile(id)
  const shape = p.shape
  const t = C.thickness

  // 1. Load per inch of edge where the wire turns down the outside. A round spreads one 90º turn over its arc; the
  //    pointed profiles put one or two shallower turns on near-knife arrises, so the sharpest single turn decides.
  const angles = bendAngles(id, t)
  const lineLoad = shape === 'round'
    ? (tension * Math.SQRT2) / ((Math.PI / 2) * size)
    : Math.max(...angles.map((a) => (2 * tension * Math.sin(((a * Math.PI) / 180) / 2)) / ARRIS_CONTACT))
  const wireLoad = lineLoad <= 40 ? 5 : lineLoad <= 80 ? 4 : lineLoad <= 150 ? 3 : lineLoad <= 250 ? 2 : 1

  // 2. Chipping: a square 90º long edge, square end-grain corners, and a thin apex are the weak points.
  const sharpInside = shape === 'ridge' ? 0 : 1 // the ridge slopes away on the inside; the others end in a 90º corner there
  const apex = apexAngle(id, t)
  const apexPenalty = shape === 'round' ? 0 : Math.max(0, (90 - apex) / 30) // a 60º point is fragile, a 90º ridge is fine
  const chip = clamp(5 - sharpInside - (p.ends ? 0 : 1.5) - apexPenalty)

  // 3. Finish: oil wears through first on sharp arrises. Round costs nothing, an obtuse slope arris a little, a square edge most.
  const pen = (kind: 'round' | 'slope' | 'square') => (kind === 'round' ? 0 : kind === 'slope' ? 0.25 : 1)
  const finish = clamp(5 - 0.75 * (pen(shape === 'round' ? 'round' : 'slope') + pen(shape === 'ridge' ? 'slope' : 'square') + 2 * pen(p.ends ? 'slope' : 'square') + (shape === 'round' ? 0 : 0.25)))

  // 4. Cleaning: dough and moisture sit in crevices. Every profile has the string grooves; a rod adds its groove.
  const cleaning = clamp(5 - 0.5 - (p.rod ? 1.5 : 0))

  // 5. A rod takes the wear and can be swapped. Without one, wear goes into the frame for good.
  const replaceable = p.rod ? 5 : 1

  const W = DURABILITY_WEIGHTS
  const turn = shape === 'round' ? 'spread over the curve' : angles.map((a) => `${Math.round(a)}º`).join(' and ') + ' turns on sharp arrises'
  const criteria: Criterion[] = [
    { key: 'wireLoad', label: 'Wire load on the wood', weight: W.wireLoad, score: wireLoad, detail: `${Math.round(lineLoad)} lb per inch of edge at ${tension} lb per string (${turn})` },
    { key: 'chip', label: 'Chip and dent resistance', weight: W.chip, score: r1(chip), detail: `${shape === 'round' ? 'square inside edge' : shape === 'ridge' ? `${Math.round(apex)}º ridge, sloped on both sides` : `${Math.round(apex)}º point and a square inside edge`}; ${p.ends ? 'hipped' : 'square'} end-grain corners` },
    { key: 'finish', label: 'Finish on the edges', weight: W.finish, score: r1(finish), detail: 'Oil thins first on square arrises; rounds and obtuse slopes hold it longer' },
    { key: 'cleaning', label: 'Ease of cleaning', weight: W.cleaning, score: r1(cleaning), detail: p.rod ? 'The rod groove is one more crevice for dough and moisture' : 'No rod groove, only the string grooves' },
    { key: 'replaceable', label: 'Replaceable wear part', weight: W.replaceable, score: replaceable, detail: p.rod ? 'The rod is the wear surface and can be replaced' : 'Wear goes into the wood, which cannot be replaced' },
  ]
  const total = criteria.reduce((s, c) => s + c.weight * c.score, 0)
  return { total: Math.round(total * 100) / 100, criteria, lineLoad }
}
