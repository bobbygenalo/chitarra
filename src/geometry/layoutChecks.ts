import { C, WRENCH_MARGIN } from '../data/constants'
import type { HoleLayout, Mark } from '../data/layouts'

export interface CheckResult { ok: boolean; failures: string[] }

const dist = (a: Mark, b: Mark) => Math.hypot(a.x - b.x, a.y - b.y)

/** The checks the requirements say the hole-layout data must pass. Coordinates are template inches after the centring shift. */
export function checkLayout(l: HoleLayout, tol = 0.01): CheckResult {
  const fail: string[] = []
  const N = l.strings
  const spacing = 1 / C.stringsPerInch[N]
  const lists: [string, unknown[]][] = [
    ['front pin holes', l.frontPins], ['front tail holes', l.frontTails], ['back wire holes', l.backWires], ['groove positions', l.grooves],
  ]
  for (const [name, list] of lists) if (list.length !== N) fail.push(`${name}: ${list.length} entries, expected ${N}`)

  // even spacing of string positions, and the outer span
  const gx = l.grooves.map((g) => g.x).sort((a, b) => a - b)
  for (let i = 1; i < gx.length; i++) if (Math.abs(gx[i] - gx[i - 1] - spacing) > tol) { fail.push(`groove spacing at ${i} is ${(gx[i] - gx[i - 1]).toFixed(4)}, expected ${spacing.toFixed(4)}`); break }
  const span = gx[gx.length - 1] - gx[0]
  if (Math.abs(span - (N - 1) * spacing) > tol) fail.push(`outer span ${span.toFixed(4)}, expected ${((N - 1) * spacing).toFixed(4)}`)
  const wx = l.backWires.map((m) => m.x).sort((a, b) => a - b)
  for (let i = 0; i < wx.length; i++) if (Math.abs(wx[i] - gx[i]) > tol) { fail.push('back wire holes do not sit on the string positions'); break }

  // inside the outline (the 9.5 x 3.5 in. end face after the shift)
  for (const [name, list] of [['pin', l.frontPins], ['tail', l.frontTails], ['wire', l.backWires]] as [string, Mark[]][])
    for (const m of list) {
      const r = m.d / 2
      if (m.x - r < 0 || m.x + r > C.endLength || m.y - r < 0 || m.y + r > C.endHeight) { fail.push(`${name} hole at (${m.x}, ${m.y}) is outside the outline`); break }
    }

  // pin clearance for the T wrench
  const need = C.pinDia + WRENCH_MARGIN
  outer: for (let i = 0; i < l.frontPins.length; i++)
    for (let j = i + 1; j < l.frontPins.length; j++)
      if (dist(l.frontPins[i], l.frontPins[j]) < need - 1e-9) { fail.push(`pins ${i} and ${j} are ${dist(l.frontPins[i], l.frontPins[j]).toFixed(3)} in. apart, under ${need.toFixed(3)}`); break outer }

  // each tail pairs with exactly one pin (array index i is the string; the nearest pin must be pin i)
  l.frontTails.forEach((t, i) => {
    let best = 0, bd = Infinity
    l.frontPins.forEach((p, j) => { const d = dist(p, t); if (d < bd) { bd = d; best = j } })
    if (best !== i) fail.push(`tail ${i} is nearer to pin ${best}`)
  })

  // each wire hole belongs to exactly one pair
  const seen = new Map<number, number>()
  for (const [a, b] of l.backWirePairs) for (const k of [a, b]) seen.set(k, (seen.get(k) ?? 0) + 1)
  if (l.backWirePairs.length !== N / 2) fail.push(`${l.backWirePairs.length} wire pairs, expected ${N / 2}`)
  for (let k = 0; k < N; k++) if (seen.get(k) !== 1) { fail.push(`wire hole ${k} is in ${seen.get(k) ?? 0} pairs`); break }

  return { ok: fail.length === 0, failures: fail }
}
