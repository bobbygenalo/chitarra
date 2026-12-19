import type { EndProfileId } from '../geometry/profile'

// All dimensions are decimal inches. Edit a value here and the model, cut list,
// materials quantities and step text all follow.

/** Fixed design constants from the requirements ("Fixed constants"). */
export const C = {
  endLength: 9.5,
  endHeight: 3.5,
  edgeSizeMin: 0.0625, // smallest slice / radius on the top of the ends
  edgeSizeMax: 0.375, // keeps the rod groove (centred on the top) clear of both slices
  edgeSizeStep: 0.0625,
  sideHeightMin: 1.0, // lowest allowed side height: three screws per corner still fit
  sideHeightMax: 3.0,
  sideHeightStep: 0.0625, // 1/16 in.
  sideLiftMax: 1.5, // highest allowed gap under the sides
  minDrop: 0.125, // the sides always stay at least this far below the tops of the ends
  thickness: 1.0,
  rawBoard: { length: 61.5, width: 7.75, thickness: 1.0 },
  kerf: 0.125,
  wireDia: 0.014,
  pinDia: 0.198,
  // Zither pin: 0.198 x 1-5/8 in. as listed and confirmed by the builder. The other dimensions were measured from the
  // builder's photo of a pin on a tape measure (good to about +/- 0.02 in.).
  pinLength: 1.625,
  pinThreadLength: 0.89, // fine threads, from the rounded nose (the nose is included)
  pinFlatDepthStart: 0.0265, // each of the two flats on the head is this deep where the threads end ...
  pinFlatDepthEnd: 0.004, // ... and runs out almost to nothing at the tip
  pinEyeFromHead: 0.52, // the 1/16 in. wire hole sits this far from the head end, through the round top and bottom
  pinEyeDia: 0.0625,
  pinEyeMin: 0.25,
  holeDia: 0.0625, // tail and wire holes
  rodDia: 0.125,
  templateWidth: 9.0,
  templateOffset: 0.25,
  wireFeetPerPound: 1880, // from the 470 ft, 1/4 lb coil
  stringsPerInch: { 28: 4, 42: 6, 56: 8 } as Record<number, number>,
  /** Derived-rule constants */
  wireExtra: 20, // wire per pair = 2 x overall length + this ...
  wireRound: 6, // ... rounded up to the next multiple of this
  cutAllowance: 4, // first crosscut = 2 x L + this
  stepLength: 0.5, // side length stepper, inches
  sideLengthMin: 10,
  sideLengthMax: 20,
  corner: { screwsPerCorner: 3, screwHeadDia: 0.32, screwShaftDia: 0.164 },
  stringCounts: [28, 42, 56] as const,
} as const

export interface Assumption<T = number> {
  /** Open-items number in the requirements. */
  item: number
  label: string
  value: T
  unit?: string
  how: string
}

/**
 * Every value that is an assumption, not a settled fact ("Open items").
 * Steps and the UI that depend on one are flagged "provisional".
 */
export const ASSUMED = {
  pinHoleDepth: { item: 5, label: 'Pin hole depth', value: 0.875, unit: 'in', how: 'Try it on the test stock (step 7).' },
  screwLength: { item: 6, label: 'Corner screw length (#8)', value: 2.5, unit: 'in', how: 'Confirm what is on hand.' },
  tensionLimit: { item: 8, label: 'Per-string tension limit', value: 20, unit: 'lb', how: 'Look up the rating for 0.014 in. 304 spring wire.' },
  targetTension: { item: 7, label: 'Target tension per string', value: 8, unit: 'lb', how: 'Tune the first prototype to it.' },
  rodPosition: { item: 3, label: 'Bridge rod: 1/8 in. rod centred on the 1 in. top edge', value: 0.5, unit: 'in from outside face', how: 'Bayer’s text gives no rod size or position. His bridge-detail photo is consistent with about 1/8 in. brass rod half-sunk in a groove, with the string guide notches on the outer side of the rod. Position along the 1 in. edge is not clear from the photo; measure on the test stock.' },
  rodGrooveDepth: { item: 3, label: 'Rod groove depth', value: 0.0625, unit: 'in', how: 'Check Bayer’s bridge-detail photo.' },
  pinEyeHeight: { item: 5, label: 'Pin eye height above the wood', value: 0.3125, unit: 'in', how: 'Drive each pin until its eye is this high. Bayer wants at least 1/4 in. With the eye 1/2 in. from the head end, a pin driven to the bottom of a 7/8 in. hole would leave the eye only about 3/16 in. up, so stop driving early.' },
  finishProduct: { item: 10, label: 'Finish: Watco Butcher Block Oil', value: 'Watco', unit: '', how: 'Mineral oil and beeswax has no cure time and would change steps 11 and 22.' } as Assumption<string>,
  rollingPinSize: { item: 11, label: 'Rolling pin size', value: 0, unit: '', how: 'Builder decides.' },
  tablet: { item: 12, label: 'Tablet', value: 0, unit: '', how: 'iPad assumed.' },
  tailStub: { item: 5, label: 'Tail left inside before trimming (drawn long enough to see; Bayer leaves a few inches)', value: 1.0, unit: 'in', how: 'Display only.' },
} as const

export type AssumptionKey = keyof typeof ASSUMED

/** Finish timings used in step text. */
export const FINISH = { coats: '2 to 3', hoursBetweenCoats: 6, cureHours: 72 } as const

/** Default configuration. */
export const DEFAULT_CONFIG = {
  strings: 56 as 28 | 42 | 56,
  sideLength: 16,
  /** Height of the two sides. Lower sides let you slide the frame off cut pasta; configurable in Settings. */
  sideHeight: 2.0,
  /** Gap under each side: the frame rests on the two ends, so cut pasta passes under the sides. */
  sideLift: 0.5,
  /** Profile of the top of the two end boards (see geometry/profile.ts). */
  endProfile: 'point-both-ends' as EndProfileId,
  /** Radius of the roundover, or leg of each 45º slice, in inches. */
  edgeSize: 0.25,
  tension: ASSUMED.targetTension.value as number,
  tensionLimit: ASSUMED.tensionLimit.value as number,
  units: 'in' as 'in' | 'mm',
}

export type Config = typeof DEFAULT_CONFIG

export const SOURCES = {
  bayer: { label: 'Making a Pasta Guitar (Dave Bayer)', url: 'https://www.math.columbia.edu/~bayer/Chitarra' },
  plans: { label: 'Chitarra plans PDF (Dave Bayer)', url: 'https://www.math.columbia.edu/~bayer/Chitarra/ChitarraPlans.pdf' },
  cooks: { label: 'Making a Pasta Guitar (The Cook’s Cook)', url: 'https://thecookscook.com/article/making-pasta-guitar/' },
  wire: { label: 'McMaster-Carr music and spring wire', url: 'https://www.mcmaster.com/products/music-wire/' },
  brass: { label: 'McMaster-Carr 360 brass composition', url: 'https://www.mcmaster.com/product/2575T1/' },
  pins: { label: 'Howard Piano Industries tuning pins', url: 'https://www.howardpianoindustries.com/tuning-pins-for-dulcimer-zither-harpsichord-or-harp-set-of-25/' },
  watco: { label: 'Watco Butcher Block Oil & Finish technical data', url: 'https://www.rustoleum.com/-/media/4579488A3CB441FD91004D267E9BDE58.ashx' },
}

/** Extra margin between pin holes (centre to centre = pin diameter + this) so the T wrench fits. */
export const WRENCH_MARGIN = 0.2
