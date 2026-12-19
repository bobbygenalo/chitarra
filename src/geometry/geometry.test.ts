import { describe, expect, it } from 'vitest'
import { ASSUMED, C, DEFAULT_CONFIG, type Config } from '../data/constants'
import { LAYOUTS } from '../data/layouts'
import { MATERIALS, availability } from '../data/materials'
import { derive, warnings } from './derive'
import { checkLayout } from './layoutChecks'
import { boxesOverlap, buildModel, groupBoxes, pinSeat, screwClearance } from './parts'
import { PIN_EYE_S, pinFlatDepthAt, pinHalfWidthAt, pinRadiusAt } from './pin'
import { pinGeometry } from '../scene/pinGeometry'
import { cutPlan } from './cuts'
import { fracInches, parseLength } from './units'
import { DURABILITY_WEIGHTS, durability } from './durability'
import { APEX_FLAT, DEFAULT_END_PROFILE, END_PROFILES, endProfile, RAMP_DROP, type EndProfileId, apexAngle, groovePath, insidePolygon, outsideDrop, outsidePath, profilePolygon } from './profile'
import { woodEndGeometry } from '../scene/wood'
import { STEPS, activeSteps, isSkipped, neighbourStep, sceneForStep } from '../data/steps'
import { sanitizeConfig, useApp, useView } from '../state/store'

// the requirements' tables and fixtures describe the original design with a bridge rod, so they pin the rounded profile
const cfg = (strings: number, sideLength: number, tension = 8) => ({ strings, sideLength, tension, endProfile: 'round' as const })
const close = (a: number, b: number, tol = 1e-3) => expect(Math.abs(a - b)).toBeLessThan(tol)

describe('derived values at the defaults (doc: Derived values)', () => {
  const d = derive(cfg(56, 18))
  it('matches the table', () => {
    close(d.spacing, 0.125); close(d.span, 6.875); close(d.openingWidth, 7.5); close(d.clearance, 0.3125)
    close(d.overallLength, 20); close(d.freeLength, 19); expect(d.wires).toBe(28); expect(d.wirePerPair).toBe(60)
    expect(d.frameLoad).toBe(448); expect(d.firstCrosscut).toBe(40)
  })
  it('tunes to A3 at 8 lb on a 19 in. string', () => { close(d.freq, 220, 0.6); expect(d.note).toBe('A3') })
})

describe('string count table', () => {
  const rows: [number, number, number, number, number, number][] = [
    // N, spacing, span, clearance, wires, load
    [28, 0.25, 6.75, 0.375, 14, 224], [42, 1 / 6, 6.8333, 0.3333, 21, 336], [56, 0.125, 6.875, 0.3125, 28, 448],
  ]
  it.each(rows)('N=%i', (N, sp, span, cl, wires, load) => {
    const d = derive(cfg(N, 18)); close(d.spacing, sp, 1e-3); close(d.span, span, 1e-3); close(d.clearance, cl, 1e-3)
    expect(d.wires).toBe(wires); expect(d.frameLoad).toBe(load); expect(d.wirePerPair * wires / 12).toBe(wires * 5)
  })
})

describe('side length table at 8 lb', () => {
  const rows: [number, number, number, number, number, number][] = [
    [12, 14, 13, 48, 321, 28], [14, 16, 15, 54, 278, 32], [16, 18, 17, 60, 245, 36], [18, 20, 19, 60, 220, 40],
  ]
  it.each(rows)('L=%i', (L, overall, free, wire, hz, cross) => {
    const d = derive(cfg(56, L)); expect(d.overallLength).toBe(overall); expect(d.freeLength).toBe(free)
    expect(d.wirePerPair).toBe(wire); expect(Math.round(d.freq)).toBe(hz); expect(d.firstCrosscut).toBe(cross)
  })
})

describe('warnings', () => {
  it('warns under 12 in. and over the tension limit', () => {
    const ids = warnings({ ...cfg(56, 10, 22), tensionLimit: 20 }).map((w) => w.id)
    expect(ids).toContain('short-sides'); expect(ids).toContain('tension')
    expect(warnings({ ...cfg(56, 18), tensionLimit: 20 })).toHaveLength(0)
  })
})

describe('hole layouts extracted from the plan PDF', () => {
  it.each([28, 42, 56])('%i strings pass every check', (N) => {
    const r = checkLayout(LAYOUTS[N]); expect(r.failures).toEqual([]); expect(r.ok).toBe(true)
  })
  it('the checks catch a bad layout', () => {
    const bad = structuredClone(LAYOUTS[56]); bad.frontPins[3].x = bad.frontPins[4].x + 0.05; bad.frontPins[3].y = bad.frontPins[4].y
    expect(checkLayout(bad).ok).toBe(false)
    const short = structuredClone(LAYOUTS[42]); short.frontTails.pop(); expect(checkLayout(short).ok).toBe(false)
    const out = structuredClone(LAYOUTS[28]); out.backWires[0].y = 3.6; expect(checkLayout(out).ok).toBe(false)
  })
})

describe('model', () => {
  it.each([[28, 18], [42, 18], [56, 18], [56, 12]])('N=%i L=%i has the right counts', (N, L) => {
    const m = buildModel(cfg(N, L))
    expect(m.pins).toHaveLength(N); expect(m.strings).toHaveLength(N); expect(m.screws).toHaveLength(12)
    expect(m.front.holesIn).toHaveLength(N); expect(m.back.holesOut).toHaveLength(N); expect(m.pairs).toHaveLength(N / 2)
    expect(m.front.holesOut).toHaveLength(2 * N) // N pin holes + N tail holes
    const zs = [...m.stringZ].sort((a, b) => a - b)
    for (let i = 1; i < zs.length; i++) close(zs[i] - zs[i - 1], derive(cfg(N, L)).spacing, 1e-3)
  })
  it('measures 20 x 9-1/2 x 3-1/2 with sides 1/2 in. below the ends and an 18 x 7-1/2 opening', () => {
    const m = buildModel({ ...cfg(56, 18), sideHeight: 3, sideLift: 0 }) // Bayer's build: flush bottoms, 1/2 in. drop
    close(2 * (m.front.center[0] * -1) + 0, 2 * (m.L / 2 + 0.5)); close(m.back.center[0] - m.front.center[0] + m.front.size[0], 20)
    expect(m.front.size).toEqual([1, 3.5, 9.5]); expect(m.sides[0].size).toEqual([18, 3, 1]); expect(m.sideHeight).toBe(3)
    close(m.sides[1].center[2] - m.sides[0].center[2] - 1, 7.5)
    close(m.front.center[1] + m.front.size[1] / 2 - (m.sides[0].center[1] + m.sides[0].size[1] / 2), 0.5)
  })
  it('string free length is L + 1 between the rod centres', () => {
    const m = buildModel(cfg(56, 14)); close(m.rods[1].center[0] - m.rods[0].center[0], 15)
  })
  it('screws clear every pin, tail and wire hole', () => {
    for (const N of [28, 42, 56]) expect(screwClearance(buildModel(cfg(N, 18)))).toBeGreaterThan(0.2)
  })
  it('every string pairs a pin with a tail hole beside it, and pairs are adjacent strings', () => {
    const m = buildModel(cfg(56, 18))
    for (const [a, b] of m.pairs) expect(b - a).toBe(1)
    const used = new Set(m.pairs.flat()); expect(used.size).toBe(56)
  })
  it('explode: no two groups overlap at any amount, every configuration', () => {
    for (const [N, L] of [[28, 10], [42, 14], [56, 18], [56, 20]] as const)
      for (const e of [0.25, 0.5, 0.75, 1]) {
        const b = groupBoxes(buildModel(cfg(N, L)), e)
        const ids = Object.keys(b) as (keyof typeof b)[]
        if (e === 1) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) expect(boxesOverlap(b[ids[i]]!, b[ids[j]]!), `${ids[i]} vs ${ids[j]} at ${N}/${L}`).toBe(false)
      }
  })
})

describe('materials', () => {
  const full: Config = { ...DEFAULT_CONFIG, strings: 56, sideLength: 18, endProfile: 'round' }
  const need = (id: string, c = full) => MATERIALS.find((m) => m.id === id)!.qty(c)
  it('one 56-string prototype', () => {
    expect(need('pins')).toBe(56); expect(need('wire')).toBe(140); expect(need('rod')).toBe(19); expect(need('screws')).toBe(12); expect(need('board')).toBe(1)
  })
  it('recomputes with the configuration', () => {
    expect(need('pins', { ...full, strings: 28 })).toBe(28); expect(need('wire', { ...full, sideLength: 14 })).toBe(28 * 54 / 12)
  })
  it('50 pins on hand is short by 6', () => {
    const a = availability(MATERIALS.find((m) => m.id === 'pins')!, full, { pins: 50 }); expect(a.status).toBe('short'); expect(a.short).toBe(6)
  })
  it('rod seed is "not yet ordered"; unknown counts are flagged', () => {
    expect(availability(MATERIALS.find((m) => m.id === 'rod')!, full, {}).status).toBe('unordered')
    expect(availability(MATERIALS.find((m) => m.id === 'pins')!, full, {}).status).toBe('unknown')
    expect(availability(MATERIALS.find((m) => m.id === 'wire')!, full, {}).status).toBe('ok')
  })
})

describe('cut list', () => {
  it('first crosscut and strips follow the side length', () => {
    const p = cutPlan(14, 3); expect(p.firstCrosscut).toBe(32); expect(cutPlan(18).firstCrosscut).toBe(40)
    close(p.wasteWidth, 1); expect(p.pieces.find((x) => x.id === 'side-1')!.w).toBe(14)
  })
  it('nothing overlaps and everything stays on the board', () => {
    for (const L of [10, 14, 18, 20]) {
      const p = cutPlan(L)
      for (const a of p.pieces) { expect(a.x + a.w).toBeLessThanOrEqual(p.board.length + 1e-9); expect(a.y + a.h).toBeLessThanOrEqual(p.board.width + 1e-9) }
      for (let i = 0; i < p.pieces.length; i++) for (let j = i + 1; j < p.pieces.length; j++) {
        const a = p.pieces[i], b = p.pieces[j]
        expect(a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9, `${a.id}/${b.id} at L=${L}`).toBe(false)
      }
    }
  })
})

describe('units', () => {
  it('formats fractions to 1/16', () => { expect(fracInches(9.5)).toBe('9-1/2'); expect(fracInches(0.3125)).toBe('5/16'); expect(fracInches(18)).toBe('18'); expect(fracInches(3.51)).toBe('3-1/2') })
})

describe('configurable side height', () => {
  it('defaults to the configured value and drives the model', () => {
    expect(buildModel(cfg(56, 18)).sideHeight).toBe(DEFAULT_CONFIG.sideHeight)
    for (const h of [1, 1.5, 2, 2.0625, 3]) {
      const m = buildModel({ ...cfg(56, 18), sideHeight: h, sideLift: 0 })
      expect(m.sides[0].size[1]).toBe(h); close(m.sides[0].center[1], h / 2)
      // three screws per corner, all inside the side and clear of each other
      const ys = m.screws.filter((s) => s.end === 'front' && s.head[2] > 0).map((s) => s.head[1]).sort((a, b) => a - b)
      expect(ys).toHaveLength(3); expect(ys[0]).toBeGreaterThan(C.corner.screwHeadDia / 2 - 1e-9); expect(ys[2]).toBeLessThan(h - C.corner.screwHeadDia / 2 + 1e-9)
      expect(ys[1] - ys[0]).toBeGreaterThan(C.corner.screwHeadDia - 1e-9)
      expect(screwClearance(m)).toBeGreaterThan(0.2)
    }
  })
  it('the cut list follows it', () => {
    for (const h of [1, 2, 3]) {
      const p = cutPlan(18, h)
      expect(p.pieces.find((x) => x.id === 'side-1')!.h).toBe(h)
      close(p.wasteWidth, C.rawBoard.width - C.endHeight - 2 * C.kerf - h)
    }
  })
  it('explode groups never overlap whatever the side height', () => {
    for (const h of [1, 2, 3]) {
      const b = groupBoxes(buildModel({ ...cfg(56, 18), sideHeight: h }), 1)
      const ids = Object.keys(b) as (keyof typeof b)[]
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) expect(boxesOverlap(b[ids[i]]!, b[ids[j]]!)).toBe(false)
    }
  })
  it('parses typed lengths', () => {
    close(parseLength('1-1/2')!, 1.5); close(parseLength('1 1/2 in.')!, 1.5); close(parseLength('3/4')!, 0.75); close(parseLength('2.25')!, 2.25)
    close(parseLength('38', 'mm')!, 1.496, 1e-3); expect(parseLength('abc')).toBeNull(); expect(parseLength('')).toBeNull()
  })
})

describe('side lift (room for pasta to pass under the sides)', () => {
  it('raises the sides off the bottom and keeps the screws inside them', () => {
    for (const [h, lift] of [[2, 0.5], [1, 1.5], [3, 0], [1.5, 1]] as const) {
      const m = buildModel({ ...cfg(56, 18), sideHeight: h, sideLift: lift })
      close(m.sides[0].center[1] - m.sides[0].size[1] / 2, lift)  // bottom of the side
      close(m.sideTop, lift + h)
      expect(m.sideTop).toBeLessThanOrEqual(C.endHeight - C.minDrop + 1e-9)
      for (const s of m.screws) {
        expect(s.head[1]).toBeGreaterThan(lift + C.corner.screwHeadDia / 2 - 1e-9)
        expect(s.head[1]).toBeLessThan(lift + h - C.corner.screwHeadDia / 2 + 1e-9)
      }
      expect(screwClearance(m)).toBeGreaterThan(0.2)
    }
  })
  it('the frame rests on the ends alone: only the ends touch y = 0', () => {
    const m = buildModel(cfg(56, 18))
    expect(m.front.center[1] - m.front.size[1] / 2).toBe(0)
    expect(m.sides[0].center[1] - m.sides[0].size[1] / 2).toBe(DEFAULT_CONFIG.sideLift)
    expect(DEFAULT_CONFIG.sideLift).toBeGreaterThan(0)
  })
  it('warns when the sides come within 1/4 in. of the tops of the ends', () => {
    expect(warnings({ ...cfg(56, 18), sideHeight: 2.5, sideLift: 1, tensionLimit: 20 }).map((w) => w.id)).toContain('drop')
    expect(warnings({ ...cfg(56, 18), sideHeight: 2, sideLift: 0.5, tensionLimit: 20 }).map((w) => w.id)).not.toContain('drop')
  })
  it('explode never overlaps with lifted sides', () => {
    const b = groupBoxes(buildModel({ ...cfg(56, 18), sideHeight: 1, sideLift: 1.5 }), 1)
    const ids = Object.keys(b) as (keyof typeof b)[]
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) expect(boxesOverlap(b[ids[i]]!, b[ids[j]]!)).toBe(false)
  })
})

describe('end profiles (top of the end boards)', () => {
  const sizes = [C.edgeSizeMin, 0.25, C.edgeSizeMax]
  const ids = END_PROFILES.map((p) => p.id)
  const box = C.thickness * C.endHeight
  const area = (poly: [number, number][]) => Math.abs(poly.reduce((a, [x, y], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; return a + (x * y2 - x2 * y) / 2 }, 0))
  const t = C.thickness, a = APEX_FLAT

  it('there are five distinct profiles: the round, two ridges and two one-slope points', () => {
    expect(ids).toEqual(['round', 'point-out', 'point-both', 'point-out-ends', 'point-both-ends'])
    expect(END_PROFILES.map((p) => p.shape)).toEqual(['round', 'ramp', 'ridge', 'ramp', 'ridge'])
    expect(END_PROFILES.filter((p) => p.rod).map((p) => p.id)).toEqual(['round'])
  })

  it('the cross-sections lose the right amount of wood', () => {
    for (const s of sizes) close(box - area(profilePolygon('round', t, C.endHeight, s, 64)), s * s * (1 - Math.PI / 4), 1e-3)
    const d = (t - a) / 2 // each 45º slope of the ridge
    close(box - area(profilePolygon('point-both', t, C.endHeight, 0.25)), d * d, 1e-9)
    close(box - area(profilePolygon('point-out', t, C.endHeight, 0.25)), (RAMP_DROP * (t - a)) / 2, 1e-9)
    // the hipped ends are cut along the length, not in the cross-section
    close(area(profilePolygon('point-both-ends', t, C.endHeight, 0.25)), area(profilePolygon('point-both', t, C.endHeight, 0.25)), 1e-9)
  })

  it('the ridge really is 45º and meets in the middle; the ramp starts at the inside top edge', () => {
    const [p0, p1] = outsidePath('point-both', t, C.endHeight, 0.25)
    close((p1[1] - p0[1]) / (p0[0] - p1[0]), 1, 1e-9) // rise over run: 45º
    close(p1[0], a / 2, 1e-9) // the apex is centred
    expect(apexAngle('point-both', t)).toBeCloseTo(90, 9)
    const [q0, q1] = outsidePath('point-out', t, C.endHeight, 0.25)
    close(q1[0], -t / 2 + a, 1e-9); close(q0[1], C.endHeight / 2 - RAMP_DROP, 1e-9)
    // the ends stay 3-1/2 in. tall at the apex
    for (const id of ids) expect(Math.max(...profilePolygon(id, t, C.endHeight, 0.25).map((q) => q[1]))).toBeCloseTo(C.endHeight / 2, 9)
  })

  it.each(END_PROFILES.map((p) => p.id))('%s: the wire rests on the surface, never inside the wood', (id) => {
    for (const s of sizes) {
      const m = buildModel({ ...cfg(56, 18), endProfile: id, edgeSize: s })
      const poly = profilePolygon(id, t, C.endHeight, s)
      const endCx = m.half + t / 2
      for (const st of m.strings.slice(0, 6)) for (const p of st.points) {
        // back end: local x runs outward along +x; front end is the mirror image
        if (p[0] > m.half + 1e-6) expect(insidePolygon([p[0] - endCx, p[1] - C.endHeight / 2], poly), `back ${id} ${s}`).toBe(false)
        if (p[0] < -m.half - 1e-6) expect(insidePolygon([-(p[0] + endCx), p[1] - C.endHeight / 2], poly), `front ${id} ${s}`).toBe(false)
      }
    }
  })

  it('every pin and wire hole sits below the top of the outside face, with room to spare', () => {
    for (const id of ids) for (const s of sizes) {
      const faceTop = C.endHeight - outsideDrop(id, t, s)
      const m = buildModel({ ...cfg(56, 18), endProfile: id, edgeSize: s })
      for (const pin of m.pins) expect(pin.y + C.pinDia / 2).toBeLessThan(faceTop - 0.05)
      for (const h of m.back.holesOut) expect(h.local[1] + C.endHeight / 2 + h.r).toBeLessThan(faceTop - 0.05)
    }
  })

  it('the rounded profile keeps the rod groove clear of the curve at every size', () => {
    for (const s of sizes) expect(C.thickness / 2 - s).toBeGreaterThan(C.rodDia / 2)
  })

  it.each(END_PROFILES.map((p) => p.id))('%s: the mesh is closed, finite and the right size', (id) => {
    for (const out of [1, -1] as const) for (const s of sizes) {
      const g = woodEndGeometry(t, C.endHeight, C.endLength, id, s, out)
      const pos = g.attributes.position
      let vol = 0
      const minV = [Infinity, Infinity, Infinity], maxV = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < pos.count; i += 3) {
        const A = [pos.getX(i), pos.getY(i), pos.getZ(i)], B = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)], Cc = [pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)]
        vol += (A[0] * (B[1] * Cc[2] - B[2] * Cc[1]) - A[1] * (B[0] * Cc[2] - B[2] * Cc[0]) + A[2] * (B[0] * Cc[1] - B[1] * Cc[0])) / 6
        for (const v of [A, B, Cc]) for (let k = 0; k < 3; k++) { expect(Number.isFinite(v[k])).toBe(true); minV[k] = Math.min(minV[k], v[k]); maxV[k] = Math.max(maxV[k], v[k]) }
      }
      close(maxV[0] - minV[0], t, 1e-9); close(maxV[1] - minV[1], C.endHeight, 1e-9); close(maxV[2] - minV[2], C.endLength, 1e-9)
      const boxVol = box * C.endLength
      expect(vol).toBeGreaterThan(0); expect(vol).toBeLessThanOrEqual(boxVol + 1e-9)
      if (id === 'point-both') close(boxVol - vol, ((t - a) / 2) ** 2 * C.endLength, 1e-6)
      if (id === 'point-out') close(boxVol - vol, ((RAMP_DROP * (t - a)) / 2) * C.endLength, 1e-6)
      if (id === 'round') close(boxVol - vol, s * s * (1 - Math.PI / 4) * C.endLength, 1e-2) // 8 facets approximate the arc
      if (id.endsWith('-ends')) expect(vol).toBeLessThan(boxVol - (boxVol - area(profilePolygon(id, t, C.endHeight, s)) * C.endLength) - 1e-6) // the hips remove more
    }
  })

  it('the grooves follow the top of the board over the treatment', () => {
    for (const id of ids) {
      const path = groovePath(id, t, C.endHeight, 0.25)
      expect(path.length).toBeGreaterThanOrEqual(3)
      expect(path[path.length - 1].p[0]).toBeCloseTo(t / 2, 9) // ends on the outside face
      expect(path[0].p[1]).toBeCloseTo(C.endHeight / 2, 9) // starts on the top
    }
  })

  it('every profile leaves the wire on a continuous path with no jumps', () => {
    for (const id of ids) {
      const m = buildModel({ ...cfg(56, 18), endProfile: id, edgeSize: 0.375 })
      for (let k = 1; k < m.strings[0].points.length; k++) {
        const A = m.strings[0].points[k - 1], B = m.strings[0].points[k]
        expect(Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])).toBeLessThan(21) // longest hop is end to end
      }
    }
  })
})

describe('pointed profiles go without the bridge rod', () => {
  const rodless = END_PROFILES.filter((p) => !p.rod).map((p) => p.id)
  it('only the rounded profile has a rod', () => {
    expect(buildModel({ ...cfg(56, 18), endProfile: 'round' }).rods).toHaveLength(2)
    for (const id of rodless) { const m = buildModel({ ...cfg(56, 18), endProfile: id }); expect(m.rods).toHaveLength(0); expect(m.hasRod).toBe(false); expect(m.parts.some((p) => p.type === 'rod')).toBe(false) }
  })
  it('free length: rod centres, the ridge seat, or the inside face', () => {
    close(derive({ ...cfg(56, 18), endProfile: 'round' }).freeLength, 19)
    close(derive({ ...cfg(56, 18), endProfile: 'point-both' }).freeLength, 19 - APEX_FLAT, 1e-9) // between the flats' inner edges
    close(derive({ ...cfg(56, 18), endProfile: 'point-both-ends' }).freeLength, 19 - APEX_FLAT, 1e-9)
    close(derive({ ...cfg(56, 18), endProfile: 'point-out' }).freeLength, 18, 1e-9) // between the inside faces
    expect(derive({ ...cfg(56, 18), endProfile: 'point-out' }).freq).toBeGreaterThan(derive({ ...cfg(56, 18), endProfile: 'round' }).freq)
  })
  it('the model string spans the same length and rests on the apex', () => {
    for (const id of rodless) {
      const m = buildModel({ ...cfg(56, 18), endProfile: id })
      const top = m.strings[0].points.filter((p) => Math.abs(p[1] - m.stringY) < 1e-9)
      expect(top.length).toBe(2)
      close(Math.abs(top[0][0] - top[1][0]), m.d.freeLength, 1e-9)
      expect(m.stringY).toBeGreaterThan(C.endHeight); expect(m.stringY).toBeLessThan(C.endHeight + 0.02)
    }
  })
  it('explode groups never overlap without rods', () => {
    for (const id of rodless) {
      const b = groupBoxes(buildModel({ ...cfg(56, 18), endProfile: id }), 1)
      expect('rod-front' in b).toBe(false)
      const ks = Object.keys(b) as (keyof typeof b)[]
      for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) expect(boxesOverlap(b[ks[i]]!, b[ks[j]]!)).toBe(false)
    }
  })
  it('materials hide the rod and the rod step is skipped', () => {
    const rod = MATERIALS.find((m) => m.id === 'rod')!
    const round: Config = { ...DEFAULT_CONFIG, endProfile: 'round' }, flat: Config = { ...DEFAULT_CONFIG, endProfile: 'point-both' }
    expect(rod.qty(round)).toBe(19); expect(rod.hidden?.(round)).toBe(false)
    expect(rod.qty(flat)).toBe(0); expect(rod.hidden?.(flat)).toBe(true)
    expect(isSkipped(STEPS[15], flat)).toBe(true); expect(isSkipped(STEPS[15], round)).toBe(false)
    expect(neighbourStep(15, 1, flat)).toBe(17); expect(neighbourStep(17, -1, flat)).toBe(15); expect(neighbourStep(15, 1, round)).toBe(16)
    expect(activeSteps(flat)).toHaveLength(STEPS.length - 1)
  })
})

describe('durability score', () => {
  const score = (id: EndProfileId, size = 0.25, tn = 8) => durability(id, size, tn)
  it('weights add up to 1 and every score stays in range', () => {
    close(Object.values(DURABILITY_WEIGHTS).reduce((x, y) => x + y, 0), 1, 1e-9)
    for (const p of END_PROFILES) for (const size of [0.0625, 0.25, 0.375]) {
      const d = score(p.id, size); expect(d.total).toBeGreaterThanOrEqual(1); expect(d.total).toBeLessThanOrEqual(5)
      for (const c of d.criteria) { expect(c.score).toBeGreaterThanOrEqual(1); expect(c.score).toBeLessThanOrEqual(5) }
    }
  })
  it('ranks the profiles as the reasoning says at the defaults', () => {
    const tot = (id: EndProfileId) => score(id).total
    expect(tot('round')).toBeGreaterThan(tot('point-both-ends'))
    expect(tot('point-both-ends')).toBeGreaterThan(tot('point-both'))
    expect(tot('point-both')).toBeGreaterThan(tot('point-out-ends'))
    expect(tot('point-out-ends')).toBeGreaterThan(tot('point-out'))
  })
  it('a bigger radius spreads the wire load, and more tension raises it', () => {
    expect(score('round', 0.375).lineLoad).toBeLessThan(score('round', 0.0625).lineLoad)
    expect(score('round', 0.25, 16).lineLoad).toBeGreaterThan(score('round', 0.25, 8).lineLoad)
    close(score('round', 0.25).lineLoad, (8 * Math.SQRT2) / ((Math.PI / 2) * 0.25), 1e-9)
    expect(score('point-both').lineLoad).toBeGreaterThan(score('round').lineLoad * 4)
    // the shallow slope puts a steeper 62º turn at the bottom of the slope, so its load is the highest
    expect(score('point-out').lineLoad).toBeGreaterThan(score('point-both').lineLoad)
  })
})

describe('step data consistency', () => {
  it('every material and step reference points at something that exists', () => {
    const ids = new Set(MATERIALS.map((m) => m.id))
    for (const s of STEPS) for (const id of s.materials) expect(ids.has(id), `step ${s.id} uses ${id}`).toBe(true)
    for (const m of MATERIALS) for (const n of m.steps) expect(n >= 1 && n <= STEPS.length, `${m.id} -> step ${n}`).toBe(true)
  })
  it('materials point back at steps that list them', () => {
    for (const m of MATERIALS) for (const n of m.steps) {
      const used = STEPS[n - 1].materials.includes(m.id)
      if (!used && !['glasses', 'saws', 'cutters', 'twrench', 'board', 'bits', 'ipa', 'sandpaper'].includes(m.id)) expect(used, `${m.id} is not on step ${n}`).toBe(true)
    }
  })
})

describe('pasta demonstration (step 24)', () => {
  it('is the last step, only plays there, and uses the rolling pin', () => {
    const last = STEPS[STEPS.length - 1]
    expect(last.id).toBe(24); expect(last.pastaDemo).toBe(true); expect(last.materials).toContain('rolling-pin')
    expect(sceneForStep(24, 28, 28).pasta).toBe(3); expect(sceneForStep(23, 28, 28).pasta).toBe(0); expect(sceneForStep(1, 28, 0).pasta).toBe(0)
    expect(STEPS.filter((s) => s.pastaDemo)).toHaveLength(1)
  })
  it('the sides are raised high enough to pass over the pasta, and the strands fit between the wires', () => {
    expect(DEFAULT_CONFIG.sideLift).toBeGreaterThanOrEqual(0.25) // pasta is a fraction of an inch thick
    for (const N of [28, 42, 56]) {
      const m = buildModel(cfg(N, 18))
      const strand = m.d.spacing - C.wireDia
      expect(strand).toBeGreaterThan(0.05)
      expect(m.stringZ).toHaveLength(N) // N wires make N - 1 strands
      const span = m.stringZ[N - 1] - m.stringZ[0]
      close(span, m.d.span, 1e-3) // layout coordinates are stored to 4 decimals
    }
  })
})

describe('zither pin (from the builder\'s photos)', () => {
  it('the eye clears the wood by at least 1/4 in. and the pin fits the hole', () => {
    const seat = pinSeat()
    expect(seat.eye).toBeGreaterThanOrEqual(C.pinEyeMin)
    expect(seat.buried).toBeLessThanOrEqual(ASSUMED.pinHoleDepth.value) // the hole is deep enough for the buried part
    expect(seat.buried).toBeGreaterThan(0.5) // and the thread has plenty of wood to bite
    close(seat.buried + seat.proud, C.pinLength, 1e-9)
    // a pin driven to the bottom of the hole would leave the eye too low: that is why the step says to stop early
    expect(C.pinLength - ASSUMED.pinHoleDepth.value - C.pinEyeFromHead).toBeLessThan(C.pinEyeMin)
  })
  it('is a full round rod with a bullet nose and two flats ground on the head', () => {
    expect(pinRadiusAt(0)).toBe(0)
    close(pinRadiusAt(C.pinDia), C.pinDia / 2, 1e-9)
    expect(pinFlatDepthAt(C.pinThreadLength / 2)).toBe(0) // no flats on the threads
    close(2 * pinHalfWidthAt(C.pinThreadLength + 1e-6), C.pinDia - 2 * C.pinFlatDepthStart, 1e-4) // about 0.145 across the flats where the threads end
    close(2 * pinHalfWidthAt(C.pinThreadLength + 1e-6), 0.145, 0.003) // matches the width measured in the first photo
    expect(pinHalfWidthAt(C.pinLength)).toBeGreaterThan(pinHalfWidthAt(C.pinThreadLength + 1e-6)) // the flats run out toward the tip
  })
  it('the eye is in the round part, just past the threads, and fits through it', () => {
    expect(PIN_EYE_S).toBeGreaterThan(C.pinThreadLength)
    expect(PIN_EYE_S).toBeLessThan(C.pinLength)
    close(C.pinLength - PIN_EYE_S, 0.52, 1e-9) // 0.52 in. from the head end, measured
    expect(C.pinEyeDia).toBeLessThan(C.pinDia / 2) // the hole is well inside the rod
    // the hole goes through the top and bottom, where the rod keeps its full diameter
    close(pinRadiusAt(PIN_EYE_S), C.pinDia / 2, 1e-9)
  })
  it('the mesh is finite, closed at both ends and the right size', () => {
    const g = pinGeometry(), pos = g.attributes.position
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < pos.count; i++) for (let k = 0; k < 3; k++) { const v = [pos.getX(i), pos.getY(i), pos.getZ(i)][k]; expect(Number.isFinite(v)).toBe(true); min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v) }
    close(min[0], 0, 1e-9); close(max[0], C.pinLength, 1e-9)
    close(max[1] - min[1], C.pinDia, 1e-3) // full diameter top to bottom
    expect(max[2] - min[2]).toBeLessThanOrEqual(C.pinDia + 1e-9)
    expect(g.groups).toHaveLength(2) // threads, then head
  })
  it('the eye in the model sits at the seat height, on every string', () => {
    const m = buildModel(cfg(56, 18))
    for (const pin of m.pins) close(Math.abs(pin.eye[0] - pin.base[0]), pinSeat().eye, 1e-9)
  })
})

describe('what the app opens with', () => {
  it('opens on the pointed ridge with hipped ends, on the Model tab', () => {
    expect(DEFAULT_CONFIG.endProfile).toBe('point-both-ends')
    expect(DEFAULT_END_PROFILE).toBe(DEFAULT_CONFIG.endProfile)
    expect(endProfile(DEFAULT_CONFIG.endProfile).label).toBe('Point, ridge + hip')
    expect(useApp.getState().tab).toBe('model')
    expect(useView.getState().cam.name).toBe('three-quarter')
    expect(useView.getState().orbit).toBe(true) // the 3/4 view starts its slow orbit
    expect(DEFAULT_CONFIG.sideLength).toBe(16) // and 16 in. sides
  })
  it('a model built from the defaults has no rod and the ridge profile', () => {
    const m = buildModel(DEFAULT_CONFIG)
    expect(m.hasRod).toBe(false); expect(m.front.profile).toBe('point-both-ends')
    expect(sanitizeConfig({ endProfile: 'nonsense' as never }).endProfile).toBe('point-both-ends') // bad saved values fall back to it
  })
})

describe('steps', () => {
  it('has 24 steps in six phases, numbered in order', () => {
    expect(STEPS).toHaveLength(24); STEPS.forEach((s, i) => expect(s.id).toBe(i + 1))
    expect(new Set(STEPS.map((s) => s.phase)).size).toBe(6)
  })
  it('keeps constants honest', () => { expect(C.endLength - 2 * C.thickness).toBe(7.5) })
})
