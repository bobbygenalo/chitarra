import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { endCutSize, groovePath, profilePolygon, type EndProfileId, type Pt } from '../geometry/profile'

let texture: THREE.CanvasTexture | null = null

/** Procedural maple grain: streaks run along the texture's u axis. Tinted by the material colour. */
export function woodTexture(): THREE.CanvasTexture {
  if (texture) return texture
  const size = 512
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const g = cv.getContext('2d')!
  g.fillStyle = '#f3e9d6'
  g.fillRect(0, 0, size, size)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 260; i++) {
    const y = rnd() * size
    const a = 0.04 + rnd() * 0.12
    g.strokeStyle = rnd() > 0.35 ? `rgba(150,108,58,${a})` : `rgba(255,250,235,${a * 1.4})`
    g.lineWidth = 0.6 + rnd() * 2.6
    g.beginPath()
    g.moveTo(0, y)
    const wob = rnd() * 6
    g.bezierCurveTo(size * 0.3, y + (rnd() - 0.5) * wob, size * 0.6, y + (rnd() - 0.5) * wob, size, y + (rnd() - 0.5) * 2)
    g.stroke()
  }
  texture = new THREE.CanvasTexture(cv)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** A box whose UVs put the grain along `grain` ('x' | 'y' | 'z'), 1 texture tile per 6 in. */
export function woodBoxGeometry(sx: number, sy: number, sz: number, grain: 0 | 1 | 2, seed = 0): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(sx, sy, sz)
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const uv = geo.attributes.uv
  const S = 1 / 6
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    const n = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))]
    const a = n.indexOf(Math.max(...n))
    const others = [0, 1, 2].filter((k) => k !== a)
    let u: number, v: number
    if (grain !== a) {
      u = p[grain]
      v = p[others.find((k) => k !== grain)!]
    } else {
      u = p[others[0]]
      v = p[others[1]]
    }
    uv.setXY(i, u * S + seed * 0.37, v * S + seed * 0.61)
  }
  uv.needsUpdate = true
  return geo
}

/**
 * An end board with the chosen top profile. Local frame as the box version: x is the thickness, y the height,
 * z the length; `out` is the side (+1 or -1 along x) that is the outside face.
 * The cross-section is swept along z. When the profile also slices the two short top edges, the first and last
 * rings are cut down by the slice size, which gives a true 45º slope over that distance.
 */
export function woodEndGeometry(t: number, h: number, depth: number, profile: EndProfileId, size: number, out: 1 | -1, seed = 0): THREE.BufferGeometry {
  let poly = profilePolygon(profile, t, h, size)
  if (out === -1) poly = poly.map(([x, y]) => [-x, y] as Pt).reverse() // mirror, keep counter-clockwise
  const hy = h / 2
  const cut = endCutSize(profile, size)
  const clip = (ring: Pt[], top: number): Pt[] => ring.map(([x, y]) => [x, Math.min(y, top)] as Pt)
  const rings: { z: number; pts: Pt[] }[] = cut > 0
    ? [
        { z: -depth / 2, pts: clip(poly, hy - cut) },
        { z: -depth / 2 + cut, pts: poly },
        { z: depth / 2 - cut, pts: poly },
        { z: depth / 2, pts: clip(poly, hy - cut) },
      ]
    : [{ z: -depth / 2, pts: poly }, { z: depth / 2, pts: poly }]

  const pos: number[] = []
  const tri = (a: V, b: V, c: V) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    if (nx * nx + ny * ny + nz * nz < 1e-14) return // skip degenerate triangles (collapsed points)
    pos.push(...a, ...b, ...c)
  }
  type V = [number, number, number]
  for (let r = 0; r + 1 < rings.length; r++) {
    const A = rings[r], B = rings[r + 1], n = poly.length
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const a: V = [A.pts[i][0], A.pts[i][1], A.z], b: V = [A.pts[j][0], A.pts[j][1], A.z]
      const c: V = [B.pts[j][0], B.pts[j][1], B.z], d: V = [B.pts[i][0], B.pts[i][1], B.z]
      // Where a hip slice has lowered one corner of this quad, the quad is really two planes (the hip and the slope) that
      // meet along the diagonal joining the lowered corner's two neighbours. Split it there, or one triangle lies flat.
      const low = [A.pts[i][1] < B.pts[i][1] - 1e-9, A.pts[j][1] < B.pts[j][1] - 1e-9, B.pts[j][1] < A.pts[j][1] - 1e-9, B.pts[i][1] < A.pts[i][1] - 1e-9]
      const lowered = low.filter(Boolean).length === 1 ? low.indexOf(true) : -1 // 0:a 1:b 2:c 3:d
      if (lowered === 0 || lowered === 2) { tri(a, b, d); tri(b, c, d) } // a or c lowered: its neighbours are b and d
      else { tri(a, b, c); tri(a, c, d) }
    }
  }
  // end caps: triangulate the (de-duplicated) outline at each end
  const cap = (ring: { z: number; pts: Pt[] }, facing: 1 | -1) => {
    const pts = ring.pts.filter((q, i, all) => i === 0 || Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > 1e-9)
    if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop()
    const contour = pts.map(([x, y]) => new THREE.Vector2(x, y))
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const a: V = [pts[i][0], pts[i][1], ring.z], b: V = [pts[j][0], pts[j][1], ring.z], c: V = [pts[k][0], pts[k][1], ring.z]
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) // + when counter-clockwise seen from +z
      if ((area > 0) === (facing === 1)) tri(a, b, c)
      else tri(a, c, b)
    }
  }
  cap(rings[0], -1)
  cap(rings[rings.length - 1], 1)

  let geo: THREE.BufferGeometry = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo = toCreasedNormals(geo, Math.PI / 6) // smooth across the round, crisp at every slice
  const p = geo.attributes.position, nor = geo.attributes.normal
  const uvs = new Float32Array(p.count * 2)
  const S = 1 / 6
  for (let i = 0; i < p.count; i++) {
    const nz = Math.abs(nor.getZ(i))
    // grain runs along the length; on the end-grain caps the texture just follows x and y
    const u = nz > 0.8 ? p.getX(i) : p.getZ(i)
    const v = nz > 0.8 ? p.getY(i) : p.getX(i) + p.getY(i)
    uvs[2 * i] = u * S + seed * 0.37
    uvs[2 * i + 1] = v * S + seed * 0.61
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  return geo
}

/** A thin dark ribbon that follows the top of an end from the flat, over the slice or round, down to the outside face: one guide groove. */
export function grooveRibbonGeometry(t: number, h: number, profile: EndProfileId, size: number, out: 1 | -1, width = 0.03, lift = 0.003): THREE.BufferGeometry {
  const path = groovePath(profile, t, h, size)
  const pos: number[] = [], idx: number[] = []
  path.forEach(({ p: [x, y], n: [nx, ny] }, i) => {
    for (const z of [-width / 2, width / 2]) pos.push(out * (x + nx * lift), y + ny * lift, z)
    if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

let doughTex: THREE.CanvasTexture | null = null

/** Egg-pasta dough: a warm yellow with fine darker specks, faint streaks along the length, and a dusting of flour. */
export function doughTexture(): THREE.CanvasTexture {
  if (doughTex) return doughTex
  const size = 256
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const g = cv.getContext('2d')!
  g.fillStyle = '#f3dc8e'
  g.fillRect(0, 0, size, size)
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 70; i++) { // faint streaks along u (the strand's length)
    g.fillStyle = rnd() > 0.5 ? 'rgba(201,160,70,0.07)' : 'rgba(255,240,180,0.10)'
    g.fillRect(0, rnd() * size, size, 1 + rnd() * 5)
  }
  for (let i = 0; i < 1400; i++) { // specks from the eggs and the semolina
    g.fillStyle = `rgba(${150 + rnd() * 40},${105 + rnd() * 30},${30 + rnd() * 20},${0.10 + rnd() * 0.25})`
    g.beginPath(); g.arc(rnd() * size, rnd() * size, 0.4 + rnd() * 1.1, 0, Math.PI * 2); g.fill()
  }
  for (let i = 0; i < 1100; i++) { // flour
    g.fillStyle = `rgba(255,255,250,${0.18 + rnd() * 0.35})`
    g.beginPath(); g.arc(rnd() * size, rnd() * size, 0.4 + rnd() * 1.4, 0, Math.PI * 2); g.fill()
  }
  doughTex = new THREE.CanvasTexture(cv)
  doughTex.wrapS = doughTex.wrapT = THREE.RepeatWrapping
  doughTex.colorSpace = THREE.SRGBColorSpace
  doughTex.anisotropy = 4
  return doughTex
}
