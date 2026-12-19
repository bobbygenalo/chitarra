import { C } from '../data/constants'

/**
 * The zither pin, read from the builder's photos. It is a full-diameter round rod from end to end:
 * a bullet nose, fine threads on the first 0.89 in. (nose included), then a head with two shallow flats ground into
 * opposite sides that taper out toward the tip. The 1/16 in. eye hole goes through the round top and bottom, just
 * past the threads, so the wire runs through it vertically once the flats face left and right.
 * s is the distance from the nose, in inches, along the pin.
 */
export const PIN_R = C.pinDia / 2

/** Radius of the rod at s, including the rounded nose. */
export function pinRadiusAt(s: number): number {
  const nose = PIN_R
  if (s <= 0) return 0
  if (s < nose) return Math.sqrt(Math.max(0, PIN_R * PIN_R - (PIN_R - s) ** 2)) // a quarter-round nose
  return PIN_R
}

/** How deep each of the two flats is ground at s (0 on the threaded part). */
export function pinFlatDepthAt(s: number): number {
  const t0 = C.pinThreadLength
  if (s <= t0) return 0
  const u = Math.min(1, (s - t0) / (C.pinLength - t0))
  return C.pinFlatDepthStart + (C.pinFlatDepthEnd - C.pinFlatDepthStart) * u
}

/** Half the pin's width across the flats at s. */
export const pinHalfWidthAt = (s: number): number => pinRadiusAt(s) - pinFlatDepthAt(s)

/** Where the eye sits along the pin, from the nose. */
export const PIN_EYE_S = C.pinLength - C.pinEyeFromHead

/** Rings to sweep: dense on the nose, a few on the thread, and along the flats. */
export function pinStations(): number[] {
  const out: number[] = []
  for (let i = 0; i <= 6; i++) out.push((PIN_R * i) / 6) // nose
  out.push(C.pinThreadLength) // end of the threads
  const n = 8
  for (let i = 1; i <= n; i++) out.push(C.pinThreadLength + ((C.pinLength - C.pinThreadLength) * i) / n)
  return out
}
