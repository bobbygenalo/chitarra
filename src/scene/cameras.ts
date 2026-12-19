import type { CameraName } from '../data/steps'
import type { Model, V3 } from '../geometry/parts'

export interface CamPose { pos: V3; target: V3 }

export const MODEL_PRESETS: { name: CameraName; label: string }[] = [
  { name: 'three-quarter', label: '3/4' },
  { name: 'top', label: 'Top' },
  { name: 'front', label: 'Front end' },
  { name: 'back', label: 'Back end' },
  { name: 'side', label: 'Side' },
  { name: 'interior', label: 'Interior' },
]

/** Camera pose for a named view. Distances scale with the frame so every side length fits. */
export function cameraPose(name: CameraName, m: Model, aspect = 1.5, exploded = 0): CamPose {
  const Lo = m.L + 2
  const half = m.half
  const fit = Math.max(1, 1.45 / aspect) // portrait screens need to stand further back
  const k = 1 + exploded * 0.7
  const dist = (Lo * 1.05 + 7) * fit * k
  switch (name) {
    case 'three-quarter': {
      const d = dist
      return { pos: [-d * 0.62, d * 0.5, d * 0.72], target: [0, 1.3, 0] }
    }
    case 'top': return { pos: [0.01, dist * 1.12, 0.6], target: [0, 1.5, 0] }
    case 'front': return { pos: [-dist * 0.95, 2.6 + exploded * 3, 0.01], target: [0, 1.75, 0] }
    case 'back': return { pos: [dist * 0.95, 2.6 + exploded * 3, 0.01], target: [0, 1.75, 0] }
    case 'side': return { pos: [0, 2.6 + exploded * 3, dist * 0.85], target: [0, 1.6, 0] }
    case 'interior': return { pos: [-half + 8.5, 6, 6.5], target: [-half, 1.4, -0.4] }
    case 'interior-back': return { pos: [half - 8.5, 6, -6.5], target: [half, 1.4, 0.4] }
    case 'wire-close': {
      // close on the first pair of wire holes, looking at the inside face of the back end
      const p = m.strings[m.pairs[0][0]].points[0]
      return { pos: [half - 4.2, p[1] + 3, p[2] + 3.6], target: [half, p[1] - 0.2, p[2] + 0.2] }
    }
    case 'pasta': { const s = (m.L * 0.95 + 10) * fit; return { pos: [-0.62 * s, 0.62 * s, -0.95 * s], target: [0, 0.6, 3.5] } }
    case 'tails': return { pos: [-half + 5.5, 8.5, 5], target: [-half + 0.6, 1.7, -0.8] }
    case 'pins-close': return { pos: [-half - 9.5, 6.5, 8.5], target: [-half - 0.8, 1.6, -0.5] }
    case 'mill': {
      // the 61-1/2 in. board must fit the width of the view: visible width = 2 x dist x tan(fov/2) x aspect
      const dist = Math.min(150, Math.max(62, 106 / aspect))
      return { pos: [0, 0.5 + dist * 0.78, dist * 0.62], target: [0, 0.5, 0] }
    }
    case 'bench': { const dist = Math.max(40, (2 * m.L + 12) / (0.69 * aspect)); return { pos: [0, 0.5 + dist * 0.84, 0.8 + dist * 0.54], target: [0, 0.5, 0.8] } }
    case 'test-stock': return { pos: [0, 15 * fit, 10 * fit], target: [0, 0.5, 4.5] }
    case 'bench-edge': return { pos: [-6 - 8.5 * fit, 3.6, -5.4 - 4.2 * fit], target: [-6, 0.7, -5.4] }
    case 'bench-front': return { pos: [-6, 13 * fit, -1.2], target: [-6, 0.5, -4.5] }
    case 'bench-back': return { pos: [6, 13 * fit, -1.2], target: [6, 0.5, -4.5] }
  }
}
