import * as THREE from 'three'
import { C } from '../data/constants'
import { pinFlatDepthAt, pinRadiusAt, pinStations } from '../geometry/pin'

const SIDES = 28

let cached: THREE.BufferGeometry | null = null

/**
 * The pin as one mesh along +x, the nose at x = 0 and the head at x = pinLength. Cross-section is a circle with two
 * flats at +/-z (the width of the head); y is up. Group 0 is the nose and threads, group 1 the head, so the threads
 * can carry their own bump map.
 */
export function pinGeometry(): THREE.BufferGeometry {
  if (cached) return cached
  const stations = pinStations()
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const threadRings = stations.findIndex((s) => s >= C.pinThreadLength - 1e-9)
  stations.forEach((s) => {
    const r = pinRadiusAt(s)
    const zmax = Math.max(0, r - pinFlatDepthAt(s)) // the flat chord
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2
      const z = Math.max(-zmax, Math.min(zmax, r * Math.cos(a)))
      // keep the round shoulders honest where the flat meets the circle
      const y = r * Math.sin(a)
      pos.push(s, y, z)
      uv.push(j / SIDES, Math.min(s, C.pinThreadLength) * 62) // about 62 threads per inch
    }
  })
  const ringCount = stations.length
  const faces = (r0: number, r1: number) => {
    for (let r = r0; r < r1; r++) for (let j = 0; j < SIDES; j++) {
      const a = r * SIDES + j, b = r * SIDES + ((j + 1) % SIDES), c = a + SIDES, d = b + SIDES
      idx.push(a, c, b, b, c, d) // wound so the faces look outward
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const start0 = idx.length
  faces(0, threadRings)
  g.addGroup(start0, idx.length - start0, 0)
  const start1 = idx.length
  faces(threadRings, ringCount - 1)
  // the flat end face of the head, on its own vertices so it keeps a crisp edge
  const capStart = pos.length / 3
  const lastRing = (ringCount - 1) * SIDES
  for (let j = 0; j < SIDES; j++) { pos.push(pos[(lastRing + j) * 3], pos[(lastRing + j) * 3 + 1], pos[(lastRing + j) * 3 + 2]); uv.push(0.5, 0) }
  const centre = pos.length / 3
  pos.push(C.pinLength, 0, 0); uv.push(0.5, 0)
  for (let j = 0; j < SIDES; j++) idx.push(capStart + j, centre, capStart + ((j + 1) % SIDES))
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.addGroup(start1, idx.length - start1, 1)
  g.setIndex(idx)
  g.computeVertexNormals()
  cached = g
  return g
}

let threadTex: THREE.CanvasTexture | null = null

/** Fine ridges for the threaded part: a light and dark band repeated along the pin. */
export function threadTexture(): THREE.CanvasTexture {
  if (threadTex) return threadTex
  const cv = document.createElement('canvas')
  cv.width = 4; cv.height = 32
  const g = cv.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 32)
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.5, '#6a6a6a'); grad.addColorStop(1, '#ffffff')
  g.fillStyle = grad; g.fillRect(0, 0, 4, 32)
  threadTex = new THREE.CanvasTexture(cv)
  threadTex.wrapS = threadTex.wrapT = THREE.RepeatWrapping
  threadTex.anisotropy = 8
  return threadTex
}
