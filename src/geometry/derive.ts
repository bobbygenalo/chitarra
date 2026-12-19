import { C, DEFAULT_CONFIG } from '../data/constants'
import { noteName } from './units'
import { DEFAULT_END_PROFILE, wireInnerX, type EndProfileId } from './profile'

export interface DeriveInput {
  strings: number
  sideLength: number
  /** inches; defaults to the configured default */
  sideHeight?: number
  /** gap under the sides, inches */
  sideLift?: number
  endProfile?: EndProfileId
  edgeSize?: number
  tension: number
}

export interface Derived {
  strings: number
  stringsPerInch: number
  spacing: number
  span: number
  openingWidth: number
  clearance: number
  overallLength: number
  freeLength: number
  wires: number
  wirePerPair: number
  wireFeetPerBuild: number
  frameLoad: number
  firstCrosscut: number
  freq: number
  note: string
  cents: number
}

/** Bayer's relation: f = sqrt(T x 1158 x feetPerPound) / S  (T in lb, S in inches, f in Hz). */
export function pitchFor(tension: number, freeLength: number): number {
  return Math.sqrt(tension * 1158 * C.wireFeetPerPound) / freeLength
}

export function derive(cfg: DeriveInput): Derived {
  const N = cfg.strings
  const L = cfg.sideLength
  const spi = C.stringsPerInch[N]
  const spacing = 1 / spi
  const span = (N - 1) * spacing
  const openingWidth = C.endLength - 2 * C.thickness
  const overallLength = L + 2 * C.thickness
  // The string speaks between the two points where it leaves the wood: the rod centres (L + 1 in.) for the rounded
  // profile, the inner edge of the apex flat for a ridge, or the inside face for the one-slope point.
  const profile = cfg.endProfile ?? DEFAULT_END_PROFILE
  const freeLength = L + C.thickness + 2 * wireInnerX(profile, C.thickness)
  const wirePerPair = Math.ceil((2 * overallLength + C.wireExtra) / C.wireRound - 1e-9) * C.wireRound
  const freq = pitchFor(cfg.tension, freeLength)
  const { name, cents } = noteName(freq)
  return {
    strings: N,
    stringsPerInch: spi,
    spacing,
    span,
    openingWidth,
    clearance: (openingWidth - span) / 2,
    overallLength,
    freeLength,
    wires: N / 2,
    wirePerPair,
    wireFeetPerBuild: ((N / 2) * wirePerPair) / 12,
    frameLoad: N * cfg.tension,
    firstCrosscut: 2 * L + C.cutAllowance,
    freq,
    note: name,
    cents,
  }
}

export interface Warning {
  id: 'short-sides' | 'clearance' | 'tension' | 'drop'
  text: string
}

export function warnings(cfg: DeriveInput & { tensionLimit: number }, d = derive(cfg)): Warning[] {
  const out: Warning[] = []
  if (cfg.sideLength < 12) out.push({ id: 'short-sides', text: 'Sides under 12 in. leave a very short cutting area. Bayer calls a 10 in. cutting area impractically short.' })
  if (d.clearance < 0.25) out.push({ id: 'clearance', text: `Outer strings sit only ${d.clearance.toFixed(3)} in. from the sides. Under 1/4 in. is tight for the rolling pin.` })
  const top = (cfg.sideLift ?? DEFAULT_CONFIG.sideLift) + (cfg.sideHeight ?? DEFAULT_CONFIG.sideHeight)
  if (C.endHeight - top < 0.25) out.push({ id: 'drop', text: `The sides rise to within ${(C.endHeight - top).toFixed(3)} in. of the tops of the ends. Bayer says a 1/4 in. drop clears the rolling pin; less may let it catch the sides.` })
  if (cfg.tension > cfg.tensionLimit) out.push({ id: 'tension', text: `${cfg.tension} lb per string is above the ${cfg.tensionLimit} lb limit (provisional).` })
  return out
}
