export type Units = 'in' | 'mm'

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Fractional inches to the nearest 1/16, e.g. 9.5 -> "9-1/2". */
export function fracInches(v: number): string {
  const neg = v < 0
  const sixteenths = Math.round(Math.abs(v) * 16)
  const whole = Math.floor(sixteenths / 16)
  const rem = sixteenths % 16
  let out: string
  if (rem === 0) out = String(whole)
  else {
    const g = gcd(rem, 16)
    const f = `${rem / g}/${16 / g}`
    out = whole ? `${whole}-${f}` : f
  }
  return (neg ? '-' : '') + out
}

/** Length with unit: fractions to 1/16 in. (default) or millimetres. */
export function fmtLen(v: number, units: Units = 'in'): string {
  if (units === 'mm') {
    const mm = v * 25.4
    return `${mm >= 100 ? Math.round(mm) : mm.toFixed(1).replace(/\.0$/, '')} mm`
  }
  return `${fracInches(v)} in.`
}

/** Decimal length (for spacing, clearance and anything where 1/16 rounding would mislead). */
export function fmtDec(v: number, units: Units = 'in', digits = 3): string {
  if (units === 'mm') return `${(v * 25.4).toFixed(2)} mm`
  return `${v.toFixed(digits)} in.`
}

export function fmtFeet(ft: number, units: Units = 'in'): string {
  if (units === 'mm') return `${(ft * 0.3048).toFixed(1)} m`
  return `${Math.round(ft * 10) / 10} ft`
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export function noteName(freq: number): { name: string; cents: number } {
  const midi = 69 + 12 * Math.log2(freq / 440)
  const n = Math.round(midi)
  return { name: `${NOTE_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`, cents: Math.round((midi - n) * 100) }
}

/** Parse a typed length: "2", "1.5", "1-1/2", "1 1/2", "3/4", or millimetres when units is 'mm'. Returns inches, or null. */
export function parseLength(text: string, units: Units = 'in'): number | null {
  const t = text.trim().replace(/(in\.?|"|mm)$/i, '').trim()
  if (!t) return null
  let v: number
  const mixed = t.match(/^(\d+)[\s-]+(\d+)\/(\d+)$/)
  const frac = t.match(/^(\d+)\/(\d+)$/)
  if (mixed) v = Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
  else if (frac) v = Number(frac[1]) / Number(frac[2])
  else v = Number(t)
  if (!Number.isFinite(v)) return null
  return units === 'mm' ? v / 25.4 : v
}
