import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { C } from '../data/constants'
import { woodEndGeometry } from '../scene/wood'
import { APEX_FLAT, END_PROFILES, endCutSize, outsideDrop, profilePolygon, type EndProfileId, type Pt } from './profile'

const t = C.thickness, H = C.endHeight, W = C.endLength

/** Highest y of the polygon at x (the top surface of the cross-section). */
function topAt(poly: Pt[], x: number): number {
  let best = -Infinity
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length]
    if ((x0 - x) * (x1 - x) <= 0 && x0 !== x1) best = Math.max(best, y0 + ((y1 - y0) * (x - x0)) / (x1 - x0))
  }
  return best
}

function expectedTop(id: EndProfileId, size: number, outSign: 1 | -1, x: number, z: number): number {
  let poly = profilePolygon(id, t, H, size)
  if (outSign === -1) poly = poly.map(([px, py]) => [-px, py] as Pt)
  let y = topAt(poly, x)
  const cut = endCutSize(id, size, t)
  if (cut > 0) y = Math.min(y, H / 2 - cut + Math.min(z + W / 2, W / 2 - z)) // the hip: 45 degrees up from each end face
  return y
}

describe('end meshes match their exact surfaces', () => {
  const ray = new THREE.Raycaster()
  for (const p of END_PROFILES) for (const out of [1, -1] as const) {
    it(`${p.id} (${out === 1 ? 'back' : 'front'} end): the top surface is exact, everywhere`, () => {
      const size = 0.25
      const mesh = new THREE.Mesh(woodEndGeometry(t, H, W, p.id, size, out), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
      mesh.updateMatrixWorld(true)
      let worst = 0, checked = 0
      for (let x = -0.48; x <= 0.481; x += 0.06) for (const z of [-4.74, -4.68, -4.6, -4.5, -4.4, -4.34, -4.28, -4.0, -2.2, 0, 1.3, 4.0, 4.28, 4.34, 4.4, 4.5, 4.6, 4.68, 4.74]) {
        ray.set(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0))
        const hit = ray.intersectObject(mesh)[0]
        expect(hit, `no hit at x=${x} z=${z}`).toBeTruthy()
        const err = Math.abs(hit.point.y - expectedTop(p.id, size, out, x, z))
        worst = Math.max(worst, err); checked++
        expect(err, `${p.id} at x=${x.toFixed(2)} z=${z}: mesh ${hit.point.y.toFixed(4)}, exact ${expectedTop(p.id, size, out, x, z).toFixed(4)}`).toBeLessThan(1e-6)
      }
      console.log(`${p.id} ${out === 1 ? 'back' : 'front'}: ${checked} rays, worst error ${worst.toExponential(2)} in.`)
    })
    it(`${p.id} (${out === 1 ? 'back' : 'front'} end): watertight, every edge shared by exactly two faces`, () => {
      const g = woodEndGeometry(t, H, W, p.id, 0.25, out)
      const pos = g.attributes.position
      const key = (i: number) => `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`
      const edges = new Map<string, number>()
      const add = (a: string, b: string) => { const k = a < b ? `${a}|${b}` : `${b}|${a}`; edges.set(k, (edges.get(k) ?? 0) + 1) }
      for (let i = 0; i < pos.count; i += 3) { const a = key(i), b = key(i + 1), c = key(i + 2); add(a, b); add(b, c); add(c, a) }
      const bad = [...edges].filter(([, n]) => n !== 2)
      expect(bad.length, `${bad.length} edges not shared by exactly two faces, e.g. ${bad.slice(0, 3).map(([k, n]) => `${n}x ${k}`).join(' ; ')}`).toBe(0)
    })
  }
  it('the hip slope is exactly 45 degrees and the ridge slopes are too', () => {
    for (const id of ['point-both-ends', 'point-out-ends'] as const) {
      const cut = endCutSize(id, 0.25, t)
      expect(cut).toBeCloseTo(outsideDrop(id, t, 0.25), 12) // rise equals run
    }
    expect((t - APEX_FLAT) / 2).toBeCloseTo(outsideDrop('point-both', t, 0.25), 12) // each ridge slope drops as much as it runs
  })
})
