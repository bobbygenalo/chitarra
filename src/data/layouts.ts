import l28 from './layouts/layout28.json'
import l42 from './layouts/layout42.json'
import l56 from './layouts/layout56.json'

export interface Mark { x: number; y: number; d: number }
export interface HoleLayout {
  source: string
  strings: number
  /** true only for a generated placeholder; the UI then labels it "approximate, not Bayer's layout". */
  approximate: boolean
  grooves: { x: number }[]
  frontPins: Mark[]
  frontTails: Mark[]
  backWires: Mark[]
  backWirePairs: [number, number][]
}

export const LAYOUTS: Record<number, HoleLayout> = {
  28: l28 as unknown as HoleLayout,
  42: l42 as unknown as HoleLayout,
  56: l56 as unknown as HoleLayout,
}
export const getLayout = (n: number): HoleLayout => LAYOUTS[n]
