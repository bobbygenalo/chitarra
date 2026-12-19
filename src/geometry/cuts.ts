import { C, DEFAULT_CONFIG } from '../data/constants'

export interface CutPiece { id: string; label: string; kind: 'end' | 'side' | 'test' | 'offcut' | 'waste' | 'leftover'; x: number; y: number; w: number; h: number }
export interface CutLine { id: string; axis: 'cross' | 'rip'; at: number; from: number; to: number; label: string; step: number }

export interface CutPlan {
  board: { length: number; width: number }
  pieces: CutPiece[]
  cuts: CutLine[]
  kerf: number
  firstCrosscut: number
  offcutLength: number
  testStockLength: number
  wasteWidth: number
}

/**
 * Board layout, in board coordinates: x along the 61-1/2 in. length from the left end,
 * y across the 7-3/4 in. width from the reference edge.
 */
export function cutPlan(sideLength: number, sideHeight: number = DEFAULT_CONFIG.sideHeight): CutPlan {
  const { length, width } = C.rawBoard
  const k = C.kerf
  const L = sideLength
  const c = 2 * L + C.cutAllowance
  const strip1 = C.endHeight // 3-1/2 in. strip for the ends
  const strip2 = sideHeight // strip for the sides
  const y2 = strip1 + k
  const wasteY = y2 + strip2 + k
  const e = C.endLength
  const testLen = c - 2 * e - 2 * k
  const pieces: CutPiece[] = [
    { id: 'front-end', label: 'Front end', kind: 'end', x: 0, y: 0, w: e, h: strip1 },
    { id: 'test', label: 'Test stock', kind: 'test', x: e + k, y: 0, w: testLen, h: strip1 },
    { id: 'back-end', label: 'Back end', kind: 'end', x: c - e, y: 0, w: e, h: strip1 },
    { id: 'side-1', label: 'Side', kind: 'side', x: 0, y: y2, w: L, h: strip2 },
    { id: 'side-2', label: 'Side', kind: 'side', x: L + k, y: y2, w: L, h: strip2 },
    { id: 'leftover', label: 'Scrap', kind: 'leftover', x: 2 * L + 2 * k, y: y2, w: c - (2 * L + 2 * k), h: strip2 },
    { id: 'waste', label: 'Waste', kind: 'waste', x: 0, y: wasteY, w: c, h: width - wasteY },
    { id: 'offcut', label: 'Spare offcut', kind: 'offcut', x: c + k, y: 0, w: length - c - k, h: width },
  ]
  const cuts: CutLine[] = [
    { id: 'x1', axis: 'cross', at: c, from: 0, to: width, label: `${c}`, step: 2 },
    { id: 'r1', axis: 'rip', at: strip1, from: 0, to: c, label: `${strip1}`, step: 3 },
    { id: 'r2', axis: 'rip', at: y2 + strip2, from: 0, to: c, label: `${strip2}`, step: 4 },
    { id: 'x2', axis: 'cross', at: e, from: 0, to: strip1, label: `${e}`, step: 5 },
    { id: 'x3', axis: 'cross', at: c - e - k, from: 0, to: strip1, label: `${e}`, step: 5 },
    { id: 'x4', axis: 'cross', at: L, from: y2, to: y2 + strip2, label: `${L}`, step: 6 },
    { id: 'x5', axis: 'cross', at: 2 * L + k, from: y2, to: y2 + strip2, label: `${L}`, step: 6 },
  ]
  return { board: { length, width }, pieces, cuts, kerf: k, firstCrosscut: c, offcutLength: length - c - k, testStockLength: testLen, wasteWidth: width - wasteY }
}
