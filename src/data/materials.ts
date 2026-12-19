import { ASSUMED, C, type Config } from './constants'
import { derive } from '../geometry/derive'
import { endHasRod, endProfile } from '../geometry/profile'
import { fracInches } from '../geometry/units'

export type Category = 'wood' | 'hardware' | 'wire' | 'finish' | 'consumables' | 'tools'
export const CATEGORY_LABEL: Record<Category, string> = {
  wood: 'Wood', hardware: 'Hardware', wire: 'Wire', finish: 'Finish', consumables: 'Consumables', tools: 'Tools',
}
export const CATEGORY_ORDER: Category[] = ['wood', 'hardware', 'wire', 'finish', 'consumables', 'tools']

export interface MaterialItem {
  id: string
  name: string
  category: Category
  spec: string
  /** spec that depends on the configuration (overrides `spec`) */
  specFor?: (cfg: Config) => string
  supplier: string
  partNo: string
  /** the rule in words, shown in the detail sheet; the maths lives in `qty` */
  rule: string
  /** quantity needed for the whole configuration ; never stored */
  qty: (cfg: Config) => number
  unit: string
  /** on hand at seed: a number, or null for "count to confirm" */
  onHandSeed: number | null
  /** not yet ordered: shows as "Not yet ordered" while on hand is 0 */
  toOrder?: boolean
  /** +/- step for the on-hand control */
  inc: number
  steps: number[]
  /** hide the row for configurations that do not need it (it never counts as short) */
  hidden?: (cfg: Config) => boolean
  note: string
  partId?: string
  /** open-items numbers this row depends on; the UI marks the row provisional */
  provisional?: number[]
}

export const MATERIALS: MaterialItem[] = [
  {
    id: 'board', name: 'Hard maple board', category: 'wood', spec: '61-1/2 x 7-3/4 x 1 in., surfaced', supplier: 'Delivered', partNo: '—',
    rule: 'One board makes one frame', qty: () => 1, unit: 'board', onHandSeed: 2, inc: 1, steps: [1, 2, 3, 4, 5, 6],
    note: 'One board yields one complete frame, plus test stock and a spare offcut. A second board is on hand as a spare.',
  },
  {
    id: 'pins', name: 'Zither pins', category: 'hardware', spec: '0.198 x 1-5/8 in., nickel plated: fine threads and a bullet nose, two flats ground on the head (about 0.145 in. across), 1/16 in. eye hole 1/2 in. from the head end', supplier: 'Howard Piano Industries', partNo: 'Pack size to confirm',
    rule: 'Pins = N', qty: (c) => c.strings, unit: 'pcs', onHandSeed: null, inc: 1, steps: [7, 17], partId: 'pins',
    note: 'A 56-string build needs 56 pins, more than one 50-pack. Count the delivered pins.', provisional: [5],
  },
  {
    id: 'screws', name: 'Corner screws', category: 'hardware', spec: `#8 stainless, ${ASSUMED.screwLength.value} in. long (length provisional)`, supplier: 'To confirm', partNo: '—',
    rule: '12 screws, 3 per corner', qty: () => 12, unit: 'pcs', onHandSeed: null, inc: 1, steps: [9, 15], partId: 'screws',
    note: 'Bayer’s worked example is a 2 in. #8 screw in thinner stock. Confirm what is on hand.', provisional: [6],
  },
  {
    id: 'rod', name: 'Bridge rod', category: 'hardware', spec: '1/8 in. dia, 260 brass or 304 stainless, two pieces of 9-1/2 in.', supplier: 'To order', partNo: '—',
    rule: 'Rod = 2 x end length (only with the rounded profile)', qty: (c) => (endHasRod(c.endProfile) ? 2 * C.endLength : 0), hidden: (c) => !endHasRod(c.endProfile), unit: 'in', onHandSeed: 0, toOrder: true, inc: 1, steps: [11, 16], partId: 'rod-front',
    note: 'Do not buy 360 brass: McMaster-Carr lists it at 2.5 to 3.7 percent lead. Decide size and position (open item 3) before ordering.', provisional: [3],
  },
  {
    id: 'wire', name: 'String wire', category: 'wire', spec: '304 spring-back stainless, 0.014 in., 470 ft coil', supplier: 'McMaster-Carr', partNo: '9495K57',
    rule: 'Wire = N / 2 x wire per pair', qty: (c) => derive(c).wireFeetPerBuild, unit: 'ft', onHandSeed: 470, inc: 10, steps: [18, 19, 20], partId: 'strings',
    note: 'Wire per pair is 2 x overall length + 20 in., rounded up to the next 6 in.',
  },
  {
    id: 'finish', name: 'Finish', category: 'finish', spec: 'Watco Butcher Block Oil & Finish, clear. 2 to 3 coats', supplier: 'Watco (Rust-Oleum)', partNo: '—',
    rule: '1/2 pint', qty: () => 0.5, unit: 'pint', onHandSeed: null, inc: 0.5, steps: [12, 23],
    note: 'Mineral oil with beeswax is the alternative; it has no cure time and would change steps 12 and 23.', provisional: [10],
  },
  {
    id: 'rolling-pin', name: 'Rolling pin', category: 'wood', spec: 'Maple dowel, size to confirm', supplier: 'To confirm', partNo: '—',
    rule: 'One', qty: () => 1, unit: 'pcs', onHandSeed: null, inc: 1, steps: [24],
    note: 'Shown as an 11 in. cylinder in the pasta demonstration. No size is set.', provisional: [11],
  },
  {
    id: 'sandpaper', name: 'Sandpaper', category: 'consumables', spec: '120, 180 and 220 grit; 400 grit between finish coats', supplier: '—', partNo: '—',
    rule: 'One set', qty: () => 1, unit: 'set', onHandSeed: null, inc: 1, steps: [8, 10, 12], note: 'Surface prep and finishing.',
  },
  {
    id: 'ipa', name: 'Isopropyl alcohol and lint-free rags', category: 'consumables', spec: 'Rags also apply the finish', supplier: '—', partNo: '—',
    rule: 'One set', qty: () => 1, unit: 'set', onHandSeed: null, inc: 1, steps: [12, 18], note: 'Cleans drawing residue off the wire; applies finish. Lay oily rags flat outdoors to dry.',
  },
  {
    id: 'bits', name: 'Drill bits', category: 'consumables', spec: '3/16 in. and #15 (0.180 in.) for pin holes; 1/16 in. for wire and tail holes; countersink', supplier: '—', partNo: '—',
    rule: 'One set', qty: () => 1, unit: 'set', onHandSeed: null, inc: 1, steps: [7, 9, 13, 14], note: 'Step 7 picks the pin-hole bit on test stock.', provisional: [5],
  },
  {
    id: 'router-bit', name: 'Edge router bit', category: 'consumables', spec: 'Roundover or 45º chamfer, carbide', specFor: (c) => (endProfile(c.endProfile).shape === 'round' ? `${fracInches(c.edgeSize)} in. radius roundover, carbide` : '45º chamfer bit, carbide (or cut the slopes on the table saw with the blade tilted)'), supplier: '—', partNo: '—',
    rule: 'One', qty: () => 1, unit: 'pcs', onHandSeed: null, inc: 1, steps: [10], note: 'Follows the end profile you pick in Settings. Hard maple burns easily, so take light passes.',
  },
  {
    id: 'files', name: 'Small files', category: 'consumables', spec: 'A needle file for string grooves; a round file near 1/8 in. for the rod groove', supplier: '—', partNo: '—',
    rule: 'One set', qty: () => 1, unit: 'set', onHandSeed: null, inc: 1, steps: [11], note: 'Grooves on the top edges.',
  },
  { id: 'router', name: 'Router', category: 'tools', spec: 'With the edge bit for the chosen end profile', supplier: '—', partNo: '—', rule: 'One', qty: () => 1, unit: 'pcs', onHandSeed: null, inc: 1, steps: [10], note: 'Shapes the top of both ends (step 10). A 45º slice can also be cut on the table saw with the blade tilted.' },
  { id: 'twrench', name: 'T tuning wrench', category: 'tools', spec: 'Fits the pins’ square head', supplier: '—', partNo: '—', rule: 'One', qty: () => 1, unit: 'pcs', onHandSeed: null, inc: 1, steps: [7, 17, 20, 21], note: 'Driving and tuning pins.' },
  { id: 'cutters', name: 'Flush wire cutters and needle-nose pliers', category: 'tools', spec: '', supplier: '—', partNo: '—', rule: 'One set', qty: () => 1, unit: 'set', onHandSeed: null, inc: 1, steps: [18, 19, 20, 22], note: 'Stringing and trimming.' },
  { id: 'glasses', name: 'Safety glasses', category: 'tools', spec: '', supplier: '—', partNo: '—', rule: 'One', qty: () => 1, unit: 'pcs', onHandSeed: null, inc: 1, steps: [2, 3, 4, 5, 6, 10, 18, 19, 20, 21, 22], note: 'Cutting and trimming wire.' },
  { id: 'tuner', name: 'Chromatic tuner app', category: 'tools', spec: 'Any', supplier: '—', partNo: '—', rule: 'One', qty: () => 1, unit: 'pcs', onHandSeed: null, inc: 1, steps: [21], note: 'Tuning to the target pitch.' },
  { id: 'saws', name: 'Table saw, miter saw, drill press', category: 'tools', spec: 'Owned', supplier: '—', partNo: '—', rule: 'Owned', qty: () => 1, unit: 'set', onHandSeed: 1, inc: 1, steps: [2, 3, 4, 5, 6, 7, 13, 14], note: 'Milling and drilling. DeWalt jobsite table saw, DeWalt miter saw, drill press.' },
]

export type Status = 'ok' | 'short' | 'unordered' | 'unknown'
export interface Availability { status: Status; need: number; have: number | null; short: number }

export function availability(item: MaterialItem, cfg: Config, onHand: Record<string, number | null | undefined>): Availability {
  const need = item.qty(cfg)
  const have = onHand[item.id] === undefined ? item.onHandSeed : (onHand[item.id] as number | null)
  if (have === null) return { status: 'unknown', need, have, short: 0 }
  const short = Math.max(0, need - have)
  if (short <= 1e-9) return { status: 'ok', need, have, short: 0 }
  if (item.toOrder && have === 0) return { status: 'unordered', need, have, short }
  return { status: 'short', need, have, short }
}
