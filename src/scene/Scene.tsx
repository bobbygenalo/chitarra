import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html, Line, OrbitControls } from '@react-three/drei'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { C } from '../data/constants'
import type { CameraName, SceneTarget } from '../data/steps'
import { explodeOffsets, groupBoxes, pinSeat, type Hole, type Model, type V3 } from '../geometry/parts'
import { pinGeometry, threadTexture } from './pinGeometry'
import { fmtDec, fmtLen, type Units } from '../geometry/units'
import { useApp, useView } from '../state/store'
import { endProfile, outsideDrop, type EndProfileId } from '../geometry/profile'
import { cameraPose } from './cameras'
import { clamp01, ease, millGeometry, millPos, MILL_Y, partPose, smooth, stages, type Cur, type MillGeometry } from './poses'
import { doughTexture, grooveRibbonGeometry, woodBoxGeometry, woodEndGeometry, woodTexture } from './wood'

// ------------------------------------------------------------------ palette (scene colours; UI colours live in tokens.css)
const COLORS = {
  maple: '#f1d7a3', mapleFinished: '#cf9a58', dark: '#2a1c10', steel: '#4a5560', nickel: '#c7ccd1', brass: '#d4a73a',
  screw: '#8d96a0', cut: '#d62828', ref: '#d62828', wireHot: '#ff6a00', floor: '#c9d0d5', highlight: '#ff8a1f',
}

// ------------------------------------------------------------------ context
type WoodId = string
interface Mats {
  wood: (id: WoodId) => THREE.MeshStandardMaterial
  woodAll: Map<WoodId, THREE.MeshStandardMaterial>
  dark: THREE.MeshBasicMaterial
  nickel: THREE.MeshStandardMaterial
  pinThread: THREE.MeshStandardMaterial
  pinMats: THREE.Material[]
  eye: THREE.MeshBasicMaterial
  brass: THREE.MeshStandardMaterial
  screw: THREE.MeshStandardMaterial
  cut: THREE.MeshBasicMaterial
  floor: THREE.MeshStandardMaterial
  guide: THREE.LineBasicMaterial
  dough: THREE.MeshStandardMaterial
  strand: THREE.MeshStandardMaterial
  stripe: THREE.MeshBasicMaterial
}
interface Ctx {
  cur: MutableRefObject<Cur>
  model: Model
  mill: MillGeometry
  mats: Mats
  highlight: Set<string>
  select: (id: string | null) => void
  units: Units
}
const SceneCtx = createContext<Ctx>(null as unknown as Ctx)
const useScene = () => useContext(SceneCtx)

const PARTS_WOOD = ['front-end', 'back-end', 'side-l', 'side-r']

function useMats(): Mats {
  return useMemo(() => {
    const tex = woodTexture()
    const woodAll = new Map<WoodId, THREE.MeshStandardMaterial>()
    const wood = (id: WoodId) => {
      let m = woodAll.get(id)
      if (!m) {
        m = new THREE.MeshStandardMaterial({ map: tex, color: COLORS.maple, roughness: 0.78, metalness: 0, emissive: COLORS.highlight, emissiveIntensity: 0 })
        woodAll.set(id, m)
      }
      return m
    }
    const nickel = new THREE.MeshStandardMaterial({ color: COLORS.nickel, roughness: 0.28, metalness: 0.6, emissive: COLORS.highlight, emissiveIntensity: 0 })
    const pinThread = nickel.clone()
    pinThread.bumpMap = threadTexture(); pinThread.bumpScale = 2.2 // the fine thread on the pin
    return {
      pinThread, pinMats: [pinThread, nickel],
      wood, woodAll,
      dark: new THREE.MeshBasicMaterial({ color: COLORS.dark, side: THREE.DoubleSide }),
      nickel,
      eye: new THREE.MeshBasicMaterial({ color: '#15110d' }),
      brass: new THREE.MeshStandardMaterial({ color: COLORS.brass, roughness: 0.35, metalness: 0.6, emissive: COLORS.highlight, emissiveIntensity: 0 }),
      screw: new THREE.MeshStandardMaterial({ color: COLORS.screw, roughness: 0.4, metalness: 0.5, emissive: COLORS.highlight, emissiveIntensity: 0 }),
      cut: new THREE.MeshBasicMaterial({ color: COLORS.cut }),
      floor: new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 1 }),
      guide: new THREE.LineBasicMaterial({ color: '#6b7782', transparent: true, opacity: 0.7 }),
      dough: new THREE.MeshStandardMaterial({ map: doughTexture(), roughness: 0.92, side: THREE.DoubleSide }),
      strand: new THREE.MeshStandardMaterial({ map: doughTexture(), vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
      stripe: new THREE.MeshBasicMaterial({ color: '#6b4a24' }),
    }
  }, [])
}

const dummy = new THREE.Object3D()
const tmpV = new THREE.Vector3()

function useInstancedBounds(ref: MutableRefObject<THREE.InstancedMesh | null>) {
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    m.frustumCulled = false
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4) // instances move every frame; keep ray picking simple
  })
}

const clickable = (id: string, select: (id: string | null) => void) => ({
  onClick: (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return // a drag, not a tap
    e.stopPropagation()
    select(id)
  },
})

// ------------------------------------------------------------------ holes and grooves (drawn exactly at their template positions)
function HoleSet({ holes, prog }: { holes: Hole[]; prog: keyof SceneTarget }) {
  const { cur, mats } = useScene()
  const disc = useRef<THREE.InstancedMesh>(null)
  const bore = useRef<THREE.InstancedMesh>(null)
  const last = useRef(-1)
  const rows = useMemo(() => Math.max(1, ...holes.map((h) => h.row + 1)), [holes])
  useInstancedBounds(disc); useInstancedBounds(bore)
  useLayoutEffect(() => { last.current = -1 }, [holes])
  useFrame(() => {
    const p = cur.current[prog] as number
    if (p === last.current || !disc.current || !bore.current) return
    last.current = p
    holes.forEach((h, i) => {
      const t = clamp01(p * rows - h.row)
      const s = h.r * smooth(t)
      dummy.position.set(h.local[0] + h.normal * 0.003, h.local[1], h.local[2])
      dummy.rotation.set(0, (h.normal * Math.PI) / 2, 0)
      dummy.scale.set(s, s, 1)
      dummy.updateMatrix(); disc.current!.setMatrixAt(i, dummy.matrix)
      const len = Math.max(0.01, h.depth - 0.012)
      dummy.position.set(h.local[0] - h.normal * (len / 2 + 0.006), h.local[1], h.local[2])
      dummy.rotation.set(0, 0, Math.PI / 2)
      dummy.scale.set(s, len * (t > 0 ? 1 : 0), s)
      dummy.updateMatrix(); bore.current!.setMatrixAt(i, dummy.matrix)
    })
    disc.current.instanceMatrix.needsUpdate = true
    bore.current.instanceMatrix.needsUpdate = true
  })
  return (
    <>
      <instancedMesh ref={disc} args={[undefined, undefined, holes.length]} material={mats.dark}>
        <circleGeometry args={[1, 16]} />
      </instancedMesh>
      <instancedMesh ref={bore} args={[undefined, undefined, holes.length]} material={mats.dark}>
        <cylinderGeometry args={[1, 1, 1, 12]} />
      </instancedMesh>
    </>
  )
}

function Grooves({ end }: { end: Model['front'] }) {
  const { cur, mats } = useScene()
  const ref = useRef<THREE.InstancedMesh>(null)
  const last = useRef(-1)
  const n = end.guideZ.length
  useInstancedBounds(ref)
  useLayoutEffect(() => { last.current = -1 }, [end])
  useFrame(() => {
    const p = cur.current.grooves
    if (p === last.current || !ref.current) return
    last.current = p
    const s = Math.max(1e-4, smooth(p))
    end.guideZ.forEach((z, i) => {
      dummy.position.set(0, 0, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, s); dummy.updateMatrix(); ref.current!.setMatrixAt(i, dummy.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  // each guide groove is filed across the rounded edge, so the wire eases down into it
  const geo = useMemo(() => grooveRibbonGeometry(end.size[0], end.size[1], end.profile, end.edge, end.out), [end])
  return <instancedMesh ref={ref} args={[geo, mats.dark, n]} />
}

/** Rod groove as its own instanced mesh so it can have a different footprint from the guide grooves. */
function RodGroove({ end }: { end: Model['front'] }) {
  const { cur, mats } = useScene()
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    if (!ref.current) return
    const s = smooth(cur.current.grooves)
    ref.current.scale.set(1, 1, Math.max(1e-4, s))
    ref.current.visible = s > 0.002
  })
  return <mesh ref={ref} position={[0, end.size[1] / 2 + 0.002, end.rodZ]} material={mats.dark}><boxGeometry args={[C.rodDia * 1.05, 0.01, end.size[2]]} /></mesh>
}

function EndDecor({ side }: { side: 'front' | 'back' }) {
  const { model } = useScene()
  const end = side === 'front' ? model.front : model.back
  const N = model.cfg.strings
  const screwHoles = useMemo<Hole[]>(() => model.screws.filter((s) => s.end === side).map((s, i) => ({
    local: [end.out * (C.thickness / 2), s.head[1] - end.size[1] / 2, s.head[2]] as V3, normal: end.out, r: 0.085, depth: 0.5, row: 0 * i,
  })), [model, side, end])
  const pinHoles = useMemo(() => end.holesOut.slice(0, N), [end, N])
  const rest = useMemo(() => end.holesOut.slice(N), [end, N])
  return (
    <>
      {side === 'front' ? (
        <>
          <HoleSet holes={pinHoles} prog="pinHoles" />
          <HoleSet holes={rest} prog="tailHoles" />
          <HoleSet holes={end.holesIn} prog="tailHoles" />
        </>
      ) : (
        <>
          <HoleSet holes={end.holesOut} prog="wireHoles" />
          <HoleSet holes={end.holesIn} prog="wireHoles" />
        </>
      )}
      <HoleSet holes={screwHoles} prog="screwHoles" />
      <Grooves end={end} />
      {model.hasRod && <RodGroove end={end} />}
    </>
  )
}

// ------------------------------------------------------------------ wooden parts
function WoodPart({ id, size, grain, round, children }: { id: 'front-end' | 'back-end' | 'side-l' | 'side-r'; size: V3; grain: 0 | 1 | 2; round?: { profile: EndProfileId; size: number; out: 1 | -1 }; children?: ReactNode }) {
  const { cur, model, mill, mats, select } = useScene()
  const ref = useRef<THREE.Group>(null)
  const geo = useMemo(() => woodBoxGeometry(size[0], size[1], size[2], grain, PARTS_WOOD.indexOf(id)), [size, grain, id])
  const roundGeo = useMemo(() => (round ? woodEndGeometry(size[0], size[1], size[2], round.profile, round.size, round.out, PARTS_WOOD.indexOf(id)) : null), [size, round?.profile, round?.size, round?.out, id]) // eslint-disable-line react-hooks/exhaustive-deps
  const sharp = useRef<THREE.Mesh>(null)
  const rounded = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const g = ref.current
    if (!g) return
    const c = cur.current
    // the square edge becomes the rounded one when the router step runs
    const isRound = round ? c.profile > 0.5 : false // boards without an edge profile always use the square mesh
    if (sharp.current) sharp.current.visible = !isRound
    if (rounded.current) rounded.current.visible = isRound
    partPose(id, c, model, mill, g.position, g.quaternion)
    const s = stages(c.mill)
    g.visible = id.endsWith('end') ? s.p4 > 0 : s.p5 > 0
  })
  return (
    <group ref={ref} userData={{ partId: id }}>
      <mesh ref={sharp} geometry={geo} material={mats.wood(id)} {...clickable(id, select)} />
      {roundGeo && <mesh ref={rounded} geometry={roundGeo} material={mats.wood(id)} {...clickable(id, select)} />}
      {children}
    </group>
  )
}

/** Plain pieces of the raw board during milling. */
function MillPieces({ L, cutStage, refEdgeLabel }: { L: number; cutStage: number; refEdgeLabel: boolean }) {
  const { cur, mats, mill: g, units } = useScene()
  const k = g.k
  const defs = useMemo(() => {
    const bw = C.rawBoard.width
    const rowGeo = (len: number, w: number, seed: number) => woodBoxGeometry(len, C.thickness, w, 0, seed)
    const wW = C.endHeight, rW = bw - wW - k, nW = g.sh, wasteW = rW - nW - k
    return {
      raw: rowGeo(C.rawBoard.length, bw, 1), chunk: rowGeo(g.c, bw, 2), offcut: rowGeo(C.rawBoard.length - g.c - k, bw, 3),
      w: rowGeo(g.c, wW, 4), r: rowGeo(g.c, rW, 5), n: rowGeo(g.c, nW, 6), waste: rowGeo(g.c, wasteW, 7),
      test: rowGeo(g.testLen, wW, 8), scrap: rowGeo(g.c - 2 * L - 2 * k, nW, 9),
      dims: { wW, rW, nW, wasteW, bw },
    }
  }, [g.c, g.testLen, L, k])
  const refs = { raw: useRef<THREE.Mesh>(null), chunk: useRef<THREE.Mesh>(null), offcut: useRef<THREE.Mesh>(null), w: useRef<THREE.Mesh>(null), r: useRef<THREE.Mesh>(null), n: useRef<THREE.Mesh>(null), waste: useRef<THREE.Mesh>(null), test: useRef<THREE.Mesh>(null), scrap: useRef<THREE.Mesh>(null), ref: useRef<THREE.Mesh>(null) }
  useFrame(() => {
    const c = cur.current
    const s = stages(c.mill)
    const { wW, rW, nW, wasteW, bw } = defs.dims
    const w2 = -2.5 * smooth(s.p2), n3 = -1.2 * smooth(s.p3)
    const set = (m: THREE.Mesh | null, vis: boolean, x: number, z: number, scale = 1) => {
      if (!m) return
      m.visible = vis && scale > 0.01
      m.position.set(x, MILL_Y, z)
      m.scale.setScalar(Math.max(scale, 1e-3))
    }
    const away = clamp01(1 - c.tidy * 3) // waste, offcut and scrap are set aside once the parts are tidied
    set(refs.raw.current, s.p1 === 0, 0, 0)
    set(refs.chunk.current, s.p1 > 0 && s.p2 === 0, g.x0 + g.c / 2, 0)
    set(refs.offcut.current, s.p1 > 0, g.x0 + g.c + k + (C.rawBoard.length - g.c - k) / 2 + 4 * smooth(s.p1), 0, away)
    set(refs.w.current, s.p2 > 0 && s.p4 === 0, g.x0 + g.c / 2, g.zr0 + wW / 2 + w2)
    set(refs.r.current, s.p2 > 0 && s.p3 === 0, g.x0 + g.c / 2, g.zr0 + wW + k + rW / 2)
    set(refs.n.current, s.p3 > 0 && s.p5 === 0, g.x0 + g.c / 2, g.zr0 + g.y2 + nW / 2 + n3)
    set(refs.waste.current, s.p3 > 0, g.x0 + g.c / 2, g.zr0 + g.y2 + nW + k + wasteW / 2, away)
    const tp = millPos('test', c, g, tmpV)
    // test stock stays on the bench until the frame is assembled
    const testTidy = new THREE.Vector3(0, MILL_Y, 5)
    tp.lerp(testTidy, smooth(clamp01(c.tidy)))
    set(refs.test.current, s.p4 > 0 && c.close < 0.02, tp.x, tp.z)
    set(refs.scrap.current, s.p5 > 0, g.x0 + 2 * L + 2 * k + (g.c - 2 * L - 2 * k) / 2 + 1.5 * smooth(s.p5), g.zr0 + g.y2 + nW / 2 + n3, away)
    const m = refs.ref.current
    if (m) {
      m.visible = s.p4 === 0
      const len = s.p1 === 0 ? C.rawBoard.length : g.c
      m.scale.set(len, 1, 1)
      m.position.set(s.p1 === 0 ? 0 : g.x0 + g.c / 2, MILL_Y + C.thickness / 2 + 0.004, g.zr0 + 0.05 + w2)
    }
    void bw
  })
  const mk = (key: keyof typeof refs, geo: THREE.BufferGeometry, id: string) => <mesh key={key} ref={refs[key]} geometry={geo} material={mats.wood(id)} />
  const x0 = g.x0
  const label = (text: string, x: number, z: number) => (
    <Html zIndexRange={[10, 0]} key={text + x + z} position={[x, 1.2, z]} center style={{ pointerEvents: 'none' }}><span className="scene-label cut">{text}</span></Html>
  )
  const stripZ = g.zr0 + C.endHeight / 2 - 2.5
  const nz = g.zr0 + g.y2 + g.sh / 2 - 1.2
  return (
    <>
      {mk('raw', defs.raw, 'raw')}{mk('chunk', defs.chunk, 'chunk')}{mk('offcut', defs.offcut, 'offcut')}
      {mk('w', defs.w, 'strip-w')}{mk('r', defs.r, 'strip-r')}{mk('n', defs.n, 'strip-n')}
      {mk('waste', defs.waste, 'waste')}{mk('test', defs.test, 'test')}{mk('scrap', defs.scrap, 'scrap')}
      <mesh ref={refs.ref} material={mats.cut}><boxGeometry args={[1, 0.02, 0.1]} /></mesh>
      {refEdgeLabel && <Html zIndexRange={[10, 0]} position={[x0 + 6, 1.2, g.zr0 - 0.8]} center style={{ pointerEvents: 'none' }}><span className="scene-label ref">Reference edge</span></Html>}
      {cutStage === 1 && <>
        <mesh material={mats.cut} position={[x0 + g.c + k / 2, 1.03, 0]}><boxGeometry args={[0.1, 0.02, C.rawBoard.width + 0.4]} /></mesh>
        {label(fmtLen(g.c, units), x0 + g.c, g.zr0 - 1.4)}
      </>}
      {cutStage === 2 && <>
        <mesh material={mats.cut} position={[x0 + g.c / 2, 1.03, g.zr0 + C.endHeight + k / 2]}><boxGeometry args={[g.c, 0.02, 0.1]} /></mesh>
        {label(fmtLen(C.endHeight, units), x0 - 1.8, g.zr0 + C.endHeight / 2)}
      </>}
      {cutStage === 3 && <>
        <mesh material={mats.cut} position={[x0 + g.c / 2, 1.03, g.zr0 + g.y2 + g.sh + k / 2]}><boxGeometry args={[g.c, 0.02, 0.1]} /></mesh>
        {label(fmtLen(g.sh, units), x0 - 1.8, g.zr0 + g.y2 + g.sh / 2)}
      </>}
      {cutStage === 4 && <>
        {[x0 + g.e + g.k / 2, x0 + g.c - g.e - g.k / 2].map((x) => <mesh key={x} material={mats.cut} position={[x, 1.03, stripZ]}><boxGeometry args={[0.1, 0.02, C.endHeight + 0.3]} /></mesh>)}
        {label(fmtLen(g.e, units), x0 + g.e / 2, stripZ - 2.6)}
      </>}
      {cutStage === 5 && <>
        {[x0 + L + k / 2, x0 + 2 * L + k * 1.5].map((x) => <mesh key={x} material={mats.cut} position={[x, 1.03, nz]}><boxGeometry args={[0.1, 0.02, g.sh + 0.3]} /></mesh>)}
        {label(fmtLen(L, units), x0 + L / 2, nz + 2.4)}
      </>}
    </>
  )
}

// ------------------------------------------------------------------ rods, pins, screws, strings
function useGroupOffset(ref: MutableRefObject<THREE.Group | null>, id: keyof ReturnType<typeof explodeOffsets>, extra?: (c: Cur) => V3 | null) {
  const { cur } = useScene()
  useFrame(() => {
    const g = ref.current
    if (!g) return
    const o = cur.current.off[id]
    const x = extra?.(cur.current)
    g.position.set(o[0] + (x?.[0] ?? 0), o[1] + (x?.[1] ?? 0), o[2] + (x?.[2] ?? 0))
  })
}

function Rod({ index }: { index: 0 | 1 }) {
  const { cur, model, mats, select } = useScene()
  const rod = model.rods[index]
  const g = useRef<THREE.Group>(null)
  const id = index === 0 ? 'rod-front' : 'rod-back'
  useGroupOffset(g, id, (c) => [0, (1 - smooth(c.rods)) * 2.4, 0])
  const show = useView((s) => s.showRods)
  useFrame(() => { if (g.current) g.current.visible = show && cur.current.rods > 0.01 })
  return (
    <group ref={g}>
      <mesh position={rod.center} rotation={[Math.PI / 2, 0, 0]} material={mats.brass} {...clickable(id, select)}>
        <cylinderGeometry args={[rod.r, rod.r, rod.length, 20]} />
      </mesh>
    </group>
  )
}

function Pins() {
  const { cur, model, mats, select } = useScene()
  const g = useRef<THREE.Group>(null)
  const body = useRef<THREE.InstancedMesh>(null), eye = useRef<THREE.InstancedMesh>(null)
  const last = useRef(-1)
  const show = useView((s) => s.showPins)
  const N = model.pins.length
  useGroupOffset(g, 'pins')
  useInstancedBounds(body); useInstancedBounds(eye)
  useLayoutEffect(() => { last.current = -1 }, [model])
  const seat = useMemo(() => pinSeat(), [])
  const geo = useMemo(() => pinGeometry(), [])
  useFrame(() => {
    if (g.current) g.current.visible = show && cur.current.pins > 0.001
    const p = cur.current.pins
    if (p === last.current || !body.current || !eye.current) return
    last.current = p
    model.pins.forEach((pin, i) => {
      const t = clamp01(p * model.pinRows - pin.row)
      const out = (1 - smooth(t)) * 1.0
      const s = t > 0 ? 1 : 0
      const x0 = pin.base[0]
      // the pin lies along x with its nose buried; the front end's pins point the other way
      dummy.rotation.set(0, pin.dir === 1 ? 0 : Math.PI, 0)
      dummy.position.set(x0 + pin.dir * (-seat.buried + out), pin.y, pin.z)
      dummy.scale.set(s, s, s); dummy.updateMatrix(); body.current!.setMatrixAt(i, dummy.matrix)
      // the eye: a vertical hole through the round top and bottom, a little past the threads
      dummy.rotation.set(0, 0, 0)
      dummy.position.set(x0 + pin.dir * (seat.eye + out), pin.y, pin.z)
      dummy.scale.set(s, s, s); dummy.updateMatrix(); eye.current!.setMatrixAt(i, dummy.matrix)
    })
    body.current.instanceMatrix.needsUpdate = true; eye.current.instanceMatrix.needsUpdate = true
  })
  const onClick = clickable('pins', select)
  return (
    <group ref={g}>
      <instancedMesh ref={body} args={[geo, mats.pinMats, N]} {...onClick} />
      <instancedMesh ref={eye} args={[undefined, undefined, N]} material={mats.eye}><cylinderGeometry args={[C.pinEyeDia / 2, C.pinEyeDia / 2, C.pinDia + 0.004, 10]} /></instancedMesh>
    </group>
  )
}

function ScrewSet({ end }: { end: 'front' | 'back' }) {
  const { cur, model, mats, select } = useScene()
  const g = useRef<THREE.Group>(null)
  const shaft = useRef<THREE.InstancedMesh>(null), head = useRef<THREE.InstancedMesh>(null)
  const last = useRef(-1)
  const show = useView((s) => s.showScrews)
  const list = useMemo(() => model.screws.map((s, i) => ({ s, i })).filter((x) => x.s.end === end), [model, end])
  useGroupOffset(g, end === 'front' ? 'screws-front' : 'screws-back')
  useInstancedBounds(shaft); useInstancedBounds(head)
  useLayoutEffect(() => { last.current = -1 }, [model])
  useFrame(() => {
    if (g.current) g.current.visible = show && cur.current.screws > 0.001
    const p = cur.current.screws
    if (p === last.current || !shaft.current || !head.current) return
    last.current = p
    list.forEach(({ s, i }, j) => {
      const t = clamp01(p * model.screws.length - i)
      const out = (1 - smooth(t)) * 1.6
      const sc = t > 0 ? 1 : 0
      const dir = s.dir[0]
      dummy.rotation.set(0, 0, Math.PI / 2)
      dummy.position.set(s.head[0] + dir * (s.length / 2 - out), s.head[1], s.head[2])
      dummy.scale.set(sc, sc * s.length, sc); dummy.updateMatrix(); shaft.current!.setMatrixAt(j, dummy.matrix)
      dummy.position.set(s.head[0] + dir * (0.02 - out), s.head[1], s.head[2])
      dummy.scale.set(sc, sc, sc); dummy.updateMatrix(); head.current!.setMatrixAt(j, dummy.matrix)
    })
    shaft.current.instanceMatrix.needsUpdate = true; head.current.instanceMatrix.needsUpdate = true
  })
  const onClick = clickable('screws', select)
  return (
    <group ref={g}>
      <instancedMesh ref={shaft} args={[undefined, undefined, list.length]} material={mats.screw} {...onClick}><cylinderGeometry args={[C.corner.screwShaftDia / 2, C.corner.screwShaftDia / 2, 1, 10]} /></instancedMesh>
      <instancedMesh ref={head} args={[undefined, undefined, list.length]} material={mats.screw} {...onClick}><cylinderGeometry args={[C.corner.screwHeadDia / 2, C.corner.screwHeadDia / 2, 0.08, 14]} /></instancedMesh>
    </group>
  )
}

/** Append the first `frac` of a polyline's length as line segments. */
function pushPath(out: number[], pts: V3[], lens: number[], frac: number) {
  const target = frac * lens[lens.length - 1]
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k]
    if (lens[k] <= target) out.push(a[0], a[1], a[2], b[0], b[1], b[2])
    else {
      const t = (target - lens[k - 1]) / (lens[k] - lens[k - 1])
      if (t > 0) out.push(a[0], a[1], a[2], a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
      break
    }
  }
}

/**
 * LineSegmentsGeometry.setPositions swaps the attribute buffers, but three.js caches the draw count from the
 * first buffer it ever bound. A wire that is drawn a little at a time would then keep drawing only its first few
 * segments and never appear. Reset the cached count whenever the segments change.
 */
function setSegments(geometry: LineSegmentsGeometry, positions: number[]) {
  geometry.setPositions(positions)
  const g = geometry as unknown as { instanceCount: number; _maxInstanceCount?: number }
  g.instanceCount = positions.length / 6
  g._maxInstanceCount = undefined
}

function Strings() {
  const { cur, model, select } = useScene()
  const g = useRef<THREE.Group>(null)
  const size = useThree((s) => s.size)
  const show = useView((s) => s.showStrings)
  const trueScale = useView((s) => s.trueScale)
  const selected = useView((s) => s.selected)
  const last = useRef('')
  const buf = useRef<number[]>([])
  const hotBuf = useRef<number[]>([])
  const make = (color: string, px: number) => {
    const material = new LineMaterial({ color, linewidth: px, worldUnits: false })
    const geometry = new LineSegmentsGeometry()
    const lines = new LineSegments2(geometry, material)
    lines.frustumCulled = false
    lines.visible = false
    return { material, geometry, lines }
  }
  // steel for strung wire; bright and thicker for the wire being strung and for the tails still to be trimmed
  const steel = useMemo(() => make(COLORS.steel, 1.4), [])
  const hot = useMemo(() => make(COLORS.wireHot, 3.4), [])
  useGroupOffset(g, 'strings')
  useEffect(() => {
    steel.material.worldUnits = trueScale; steel.material.linewidth = trueScale ? C.wireDia : 1.4
    hot.material.worldUnits = trueScale; hot.material.linewidth = trueScale ? C.wireDia * 1.5 : 3.4
    steel.material.needsUpdate = true; hot.material.needsUpdate = true
  }, [trueScale, steel, hot])
  useEffect(() => { steel.material.resolution.set(size.width, size.height); hot.material.resolution.set(size.width, size.height) }, [size, steel, hot])
  useEffect(() => { steel.material.color.set(selected === 'strings' ? COLORS.highlight : COLORS.steel) }, [selected, steel])
  useLayoutEffect(() => { last.current = '' }, [model])
  useFrame(() => {
    const c = cur.current
    const visible = show && c.strings > 0.001
    if (g.current) g.current.visible = visible
    if (!visible) return
    // the most recently started wire stays highlighted until every wire is in
    const hotPair = c.strings < model.pairs.length - 0.001 ? Math.ceil(c.strings - 1e-6) - 1 : -1
    const key = `${c.strings.toFixed(3)}|${c.stubs.toFixed(2)}|${hotPair}|${model.strings.length}|${model.L}`
    if (key === last.current) return
    last.current = key
    const out = buf.current, hotOut = hotBuf.current
    out.length = 0; hotOut.length = 0
    model.pairs.forEach(([a, b], k) => {
      const f = clamp01(c.strings - k)
      if (f <= 0) return
      const sa = model.strings[a], sb = model.strings[b]
      const dst = k === hotPair ? hotOut : out
      dst.push(...sa.points[0], ...sb.points[0]) // the stitch on the inside face
      pushPath(dst, sa.points, sa.lengths, f)
      pushPath(dst, sb.points, sb.lengths, f)
      if (f >= 0.999 && c.stubs > 0.01) {
        // trimmed tails drop away from the wall instead of just vanishing
        const dy = c.stubs < 0.999 ? -Math.pow(1 - c.stubs, 1.6) * 4 : 0
        for (const st of [sa.stub, sb.stub]) hotOut.push(st[0][0], st[0][1] + dy, st[0][2], st[1][0], st[1][1] + dy, st[1][2])
      }
    })
    steel.lines.visible = out.length > 0
    hot.lines.visible = hotOut.length > 0
    if (out.length) setSegments(steel.geometry, out)
    if (hotOut.length) setSegments(hot.geometry, hotOut)
  })
  const onClick = (e: ThreeEvent<MouseEvent>) => { if (e.delta > 5) return; e.stopPropagation(); select('strings') }
  return (
    <group ref={g}>
      <primitive object={steel.lines} onClick={onClick} />
      <primitive object={hot.lines} onClick={onClick} />
    </group>
  )
}

// ------------------------------------------------------------------ overlays
function GuideLines({ model }: { model: Model }) {
  const { cur, mats } = useScene()
  const ref = useRef<THREE.LineSegments>(null)
  const last = useRef(-1)
  const geo = useMemo(() => new THREE.BufferGeometry(), [])
  useFrame(() => {
    const e = cur.current.explode
    const ln = ref.current
    if (!ln) return
    ln.visible = e > 0.02 && cur.current.close > 0.5
    if (!ln.visible || e === last.current) return
    last.current = e
    const o = explodeOffsets(e)
    const pts: number[] = []
    const seg = (a: V3, b: V3) => pts.push(...a, ...b)
    const add = (p: V3, d: V3): V3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]
    for (const pin of model.pins) seg(add(pin.base, o.pins), add(pin.base, o['front-end']))
    for (const s of model.screws) seg(add(s.head, o[s.end === 'front' ? 'screws-front' : 'screws-back']), add(s.head, o[s.end === 'front' ? 'front-end' : 'back-end']))
    model.rods.forEach((r, i) => seg(add(r.center, o[i === 0 ? 'rod-front' : 'rod-back']), add(r.center, o[i === 0 ? 'front-end' : 'back-end'])))
    seg(add(model.front.center, o['front-end']), model.front.center); seg(add(model.back.center, o['back-end']), model.back.center)
    seg(add(model.sides[0].center, o['side-l']), model.sides[0].center); seg(add(model.sides[1].center, o['side-r']), model.sides[1].center)
    const b = groupBoxes(model, 0).strings
    for (const x of [b.min[0], b.max[0]]) for (const z of [b.min[2], b.max[2]]) seg([x + o.strings[0], b.min[1] + o.strings[1], z], [x, b.min[1], z])
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  })
  return <lineSegments ref={ref} geometry={geo} material={mats.guide} frustumCulled={false} />
}

const GROUP_LABELS: { id: 'front-end' | 'back-end' | 'side-l' | 'side-r' | 'rod-front' | 'rod-back' | 'pins' | 'screws-front' | 'screws-back' | 'strings'; text: (m: Model) => string; dy: number }[] = [
  // one label per group (the sides, the rods and the screws are each one group); dy > 0 puts it above, < 0 below
  { id: 'front-end', text: () => 'Front end × 1', dy: 2.4 },
  { id: 'back-end', text: () => 'Back end × 1', dy: 2.4 },
  { id: 'side-r', text: () => 'Side × 2', dy: 2.2 },
  { id: 'rod-front', text: () => 'Bridge rod × 2', dy: 1.8 },
  { id: 'pins', text: (m) => `Zither pin × ${m.pins.length}`, dy: -2.6 },
  { id: 'screws-front', text: () => 'Corner screw × 12', dy: 2.4 },
  { id: 'strings', text: (m) => `String × ${m.strings.length}`, dy: 2 },
]

function ExplodeLabels({ model, explode }: { model: Model; explode: number }) {
  const boxes = useMemo(() => groupBoxes(model, explode), [model, explode])
  if (explode <= 0.5) return null
  const fade = clamp01((explode - 0.5) * 4)
  return (
    <group>
      {GROUP_LABELS.map(({ id, text, dy }) => {
        const b = boxes[id]
        if (!b) return null // that group does not exist for this profile (no rods)
        const c: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]
        const a: V3 = [c[0], dy > 0 ? b.max[1] + dy : Math.max(0.4, b.min[1] + dy), c[2]]
        return (
          <group key={id}>
            <Line points={[c, a]} color="#44525e" lineWidth={1} transparent opacity={0.7 * fade} />
            <Html zIndexRange={[10, 0]} position={a} center style={{ pointerEvents: 'none', opacity: fade }}><span className="scene-label part">{text(model)}</span></Html>
          </group>
        )
      })}
    </group>
  )
}

/** Marks the inside wall the tails are cut flush with, and labels a tail. */
function TailGuide({ model, label }: { model: Model; label: string }) {
  const x = -model.half + 0.012
  const hw = model.d.openingWidth / 2 - 0.05
  const rect: V3[] = [[x, 0.05, -hw], [x, 2.95, -hw], [x, 2.95, hw], [x, 0.05, hw], [x, 0.05, -hw]]
  const mid = model.strings[Math.floor(model.strings.length / 2)].stub
  const tip: V3 = [mid[1][0] + 0.9, mid[1][1] + 0.6, mid[1][2]]
  return (
    <group>
      <Line points={rect} color="#d62828" lineWidth={2.5} dashed dashSize={0.35} gapSize={0.2} />
      <Line points={[mid[0], tip]} color="#d62828" lineWidth={2} />
      <Html zIndexRange={[10, 0]} position={tip} center style={{ pointerEvents: 'none' }}><span className="scene-label cut">{label}</span></Html>
    </group>
  )
}

function Dim({ a, b, label, off = [0, 0, 0] }: { a: V3; b: V3; label: string; off?: V3 }) {
  const mid: V3 = [(a[0] + b[0]) / 2 + off[0], (a[1] + b[1]) / 2 + off[1], (a[2] + b[2]) / 2 + off[2]]
  return (
    <group>
      <Line points={[a, b]} color="#0b5cad" lineWidth={2} />
      <Html zIndexRange={[10, 0]} position={mid} center style={{ pointerEvents: 'none' }}><span className="scene-label dim">{label}</span></Html>
    </group>
  )
}

/** A label tied to a part by a short leader line. */
function Tag({ at, to, label }: { at: V3; to: V3; label: string }) {
  return (
    <group>
      <Line points={[at, to]} color="#0b5cad" lineWidth={1.5} dashed dashSize={0.2} gapSize={0.15} />
      <Html zIndexRange={[10, 0]} position={to} center style={{ pointerEvents: 'none' }}><span className="scene-label dim">{label}</span></Html>
    </group>
  )
}

function edgeLabel(id: EndProfileId, size: number, f: (v: number) => string): string {
  const shape = endProfile(id).shape
  if (shape === 'round') return `Edge radius ${f(size)}`
  const drop = outsideDrop(id, C.thickness, size)
  return shape === 'ridge' ? `45º ridge, ${f(drop)} drop` : `Point: outside drops ${f(drop)}`
}

interface Present { rods: boolean; pins: boolean; screws: boolean; strings: boolean }
const ALL_PRESENT: Present = { rods: true, pins: true, screws: true, strings: true }

function Dimensions({ model, units, present = ALL_PRESENT }: { model: Model; units: Units; present?: Present }) {
  const stored = useApp((s) => s.dims)
  // in the Build view a material is only labelled once the step has put it on the frame
  const on = { ...stored, rod: stored.rod && present.rods, pin: stored.pin && present.pins, screw: stored.screw && present.screws, string: stored.string && present.strings }
  const { d } = model
  const Lo = d.overallLength, W = C.endLength, H = C.endHeight, half = model.half
  const f = (v: number) => fmtLen(v, units)
  const zFront = W / 2 + 1.4
  const z0 = model.stringZ[0], z1 = model.stringZ[model.stringZ.length - 1]
  const y = model.stringY + 0.5
  const N = model.strings.length
  const endCx = half + C.thickness / 2
  const pin = model.pins[model.pins.length - 1]
  const screw = model.screws.find((s) => s.end === 'back' && s.head[2] > 0)!
  const midZ = model.stringZ[Math.floor(N / 2)]
  return (
    <group>
      {on.length && <Dim a={[-Lo / 2, 0, zFront]} b={[Lo / 2, 0, zFront]} label={`Length ${f(Lo)}`} />}
      {on.width && <Dim a={[-Lo / 2 - 1.4, 0, -W / 2]} b={[-Lo / 2 - 1.4, 0, W / 2]} label={`Width ${f(W)}`} />}
      {on.height && <Dim a={[Lo / 2 + 1.4, 0, zFront - 1.4]} b={[Lo / 2 + 1.4, H, zFront - 1.4]} label={`Height ${f(H)}`} />}
      {on.opening && <Dim a={[-half, model.sideTop, -d.openingWidth / 2]} b={[half, model.sideTop, -d.openingWidth / 2]} label={`Opening ${f(model.L)} × ${f(d.openingWidth)}`} off={[0, 0.9, 1.2]} />}
      {on.span && <Dim a={[0, y, z0]} b={[0, y, z1]} label={`String span ${fmtDec(d.span, units)}`} off={[0, 0.8, 0]} />}
      {on.spacing && <Dim a={[half - 1.2, y, 0]} b={[half - 1.2, y, d.spacing]} label={`Spacing ${fmtDec(d.spacing, units)}`} off={[0, 0.8, 1.0]} />}
      {on.drop && <Dim a={[half - 0.6, model.sideTop, -4.25]} b={[half - 0.6, H, -4.25]} label={`Drop ${f(H - model.sideTop)}`} off={[0, 0.5, -1.0]} />}
      {on.lift && model.sideLift > 0 && <Dim a={[-half * 0.5, 0, W / 2 - 0.5]} b={[-half * 0.5, model.sideLift, W / 2 - 0.5]} label={`Side lift ${f(model.sideLift)}`} off={[0, 0.2, 1.4]} />}
      {on.edge && <Tag at={[Lo / 2 - model.back.edge / 2, H - model.back.edge / 2, -W / 2 + 1.6]} to={[Lo / 2 + 1.6, H + 1.4, -W / 2 + 1.6]} label={edgeLabel(model.back.profile, model.back.edge, f)} />}
      {on.end && <Tag at={[endCx, H, -W / 2 + 1]} to={[endCx + 0.5, H + 2.6, -W / 2 + 1]} label={`End × 2: ${f(W)} × ${f(H)} × ${f(C.thickness)}`} />}
      {on.side && <Tag at={[-half * 0.4, model.sideTop, W / 2 - 0.5]} to={[-half * 0.4, H + 1.7, W / 2 + 1.6]} label={`Side × 2: ${f(model.L)} × ${f(model.sideHeight)} × ${f(C.thickness)}`} />}
      {on.rod && model.hasRod && <Tag at={[endCx, model.rodTop, W / 2]} to={[endCx + 1.2, model.rodTop + 1.8, W / 2 + 1.4]} label={`Rod × 2: ${fmtDec(C.rodDia, units)} dia × ${f(W)}`} />}
      {on.pin && <Tag at={pin.eye} to={[pin.eye[0] - 1.6, pin.eye[1] + 1.8, pin.eye[2]]} label={`Pin × ${N}: ${fmtDec(C.pinDia, units)} dia × ${f(C.pinLength)}`} />}
      {on.screw && <Tag at={screw.head} to={[screw.head[0] + 1.6, screw.head[1] - 0.2, screw.head[2] + 1.6]} label={`Screw × 12: #8 × ${f(screw.length)}`} />}
      {on.string && <Tag at={[0, model.stringY, midZ]} to={[0, model.stringY + 2.6, midZ]} label={`Wire × ${N}: ${fmtDec(C.wireDia, units)} dia, ${f(d.freeLength)} free`} />}
    </group>
  )
}

// ------------------------------------------------------------------ camera
const savedCam: Record<string, { pos: V3; target: V3 }> = {}

function CameraRig({ mode, model, camName, nonce, reduced, aspect }: { mode: string; model: Model; camName: CameraName; nonce: number; reduced: boolean; aspect: number }) {
  const { camera, gl } = useThree()
  const controls = useRef<OrbitControlsImpl>(null)
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null)
  const first = useRef(true)
  const nameRef = useRef(camName)
  nameRef.current = camName
  const modelRef = useRef(model); modelRef.current = model

  // go to a named pose whenever a camera command arrives (never on a configuration change)
  useEffect(() => {
    const p = cameraPose(nameRef.current, modelRef.current, aspect, mode === 'model' ? useView.getState().explode : 0)
    const pos = new THREE.Vector3(...p.pos), target = new THREE.Vector3(...p.target)
    if (first.current) {
      first.current = false
      const s = mode === 'model' ? savedCam[mode] : undefined
      if (s) { pos.set(...s.pos); target.set(...s.target) }
      camera.position.copy(pos)
      controls.current?.target.copy(target)
      controls.current?.update()
      return
    }
    if (reduced) {
      camera.position.copy(pos); controls.current?.target.copy(target); controls.current?.update()
    } else goal.current = { pos, target }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, mode])

  useEffect(() => () => {
    if (controls.current) savedCam[mode] = { pos: camera.position.toArray() as V3, target: controls.current.target.toArray() as V3 }
  }, [camera, mode])

  // double-tap anywhere on the canvas resets to the current named view
  useEffect(() => {
    const el = gl.domElement
    let lastT = 0, lx = 0, ly = 0
    const up = (e: PointerEvent) => {
      const now = performance.now()
      if (now - lastT < 320 && Math.hypot(e.clientX - lx, e.clientY - ly) < 36) {
        lastT = 0
        const p = cameraPose(nameRef.current, modelRef.current, aspect, mode === 'model' ? useView.getState().explode : 0)
        goal.current = { pos: new THREE.Vector3(...p.pos), target: new THREE.Vector3(...p.target) }
        if (reduced) { camera.position.set(...p.pos); controls.current?.target.set(...p.target); controls.current?.update(); goal.current = null }
      } else { lastT = now; lx = e.clientX; ly = e.clientY }
    }
    el.addEventListener('pointerup', up)
    return () => el.removeEventListener('pointerup', up)
  }, [gl, camera, reduced, aspect, mode])

  useFrame((_, dt) => {
    if ((window as unknown as { __debugCam?: boolean }).__debugCam) (window as unknown as { __cam?: unknown }).__cam = { pos: camera.position.toArray(), target: controls.current?.target.toArray(), goal: goal.current && { pos: goal.current.pos.toArray(), target: goal.current.target.toArray() }, aspect }
    const g = goal.current, c = controls.current
    // the slow orbit only runs once a camera move has finished, or the two would fight and the camera never arrives
    if (c) c.autoRotate = mode === 'model' && useView.getState().orbit && !reduced && !g
    if (!g || !c) return
    const k = 1 - Math.exp(-6 * Math.min(dt, 0.05))
    camera.position.lerp(g.pos, k)
    c.target.lerp(g.target, k)
    c.update()
    if (camera.position.distanceTo(g.pos) < 0.05 && c.target.distanceTo(g.target) < 0.05) goal.current = null
  })

  return (
    <OrbitControls
      ref={controls} makeDefault enableDamping dampingFactor={0.12} rotateSpeed={0.7} zoomSpeed={0.9} panSpeed={0.9}
      minDistance={3} maxDistance={140} maxPolarAngle={Math.PI / 2 - 0.02}
      autoRotateSpeed={0.675} // 25% slower again: about 90 seconds a lap
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }} mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
      onStart={() => { goal.current = null; if (mode === 'model') useView.getState().set({ orbit: false }) }} // touching the model takes over from the show
    />
  )
}

// ------------------------------------------------------------------ rig: eases the scene toward its target every frame
function Rig({ target, explode, reduced, snap, children }: { target: SceneTarget; explode: number; reduced: boolean; snap: number; children: ReactNode }) {
  const { cur, mats, highlight } = useScene()
  const tgt = useRef({ ...target, explode })
  tgt.current = { ...target, explode }
  // a jump across several steps goes straight to the final state instead of replaying every step it skipped
  useLayoutEffect(() => { if (snap > 0) { Object.assign(cur.current, tgt.current); cur.current.off = explodeOffsets(tgt.current.explode) } }, [snap]) // eslint-disable-line react-hooks/exhaustive-deps
  const seeThrough = useView((s) => s.seeThrough)
  const selected = useView((s) => s.selected)
  const finishA = useMemo(() => new THREE.Color(COLORS.maple), [])
  const finishB = useMemo(() => new THREE.Color(COLORS.mapleFinished), [])
  const fpsAcc = useRef({ n: 0, t: 0 })
  const threeScene = useThree((s) => s.scene)
  useEffect(() => { if ((window as unknown as { __debugCam?: boolean }).__debugCam) (window as unknown as { __scene?: unknown }).__scene = threeScene }, [threeScene])
  useFrame((_, dt) => {
    ease(cur.current, tgt.current, Math.min(dt, 0.05), reduced)
    if ((window as unknown as { __debugCam?: boolean }).__debugCam) (window as unknown as { __cur?: unknown; __tgt?: unknown }).__cur = { ...cur.current, off: undefined }, (window as unknown as { __tgt?: unknown }).__tgt = tgt.current
    const c = cur.current
    for (const [id, m] of mats.woodAll) {
      const isPart = PARTS_WOOD.includes(id)
      if (isPart) m.color.copy(finishA).lerp(finishB, clamp01(c.finish))
      const glow = highlight.has(id) || selected === id
      m.emissiveIntensity = glow ? (selected === id ? 0.55 : 0.32) : 0
      const tr = isPart && seeThrough
      if (m.transparent !== tr) { m.transparent = tr; m.opacity = tr ? 0.26 : 1; m.depthWrite = !tr; m.needsUpdate = true }
    }
    for (const [key, m] of [['pins', mats.nickel], ['pins', mats.pinThread], ['screws', mats.screw], ['rod-front', mats.brass]] as const) {
      const glow = highlight.has(key) || selected === key || (key === 'rod-front' && (highlight.has('rod-back') || selected === 'rod-back'))
      m.emissiveIntensity = glow ? 0.4 : 0
    }
    // measured frame rate, exposed for the performance check
    const f = fpsAcc.current
    f.n++; f.t += dt
    if (f.t >= 1) { (window as unknown as { __fps: number }).__fps = Math.round(f.n / f.t); f.n = 0; f.t = 0 }
  }, -10)
  return <>{children}</>
}

// ------------------------------------------------------------------ pasta demonstration (step 24)
const SLIDE = 11 // how far the frame slides sideways, inches
const SHEET_T = 0.08 // dough thickness: a sheet rolled to about 2 mm
const PIN_R = 0.75
const PIN_LEN = 11
const TABLE_Y = 0.03

/** Slides the whole frame sideways at the end of the demonstration; the raised sides pass over the pasta. */
function SlideGroup({ children }: { children: ReactNode }) {
  const { cur } = useScene()
  const ref = useRef<THREE.Group>(null)
  useFrame(() => {
    const g = ref.current
    if (g) g.position.z = smooth(clamp01((cur.current.pasta - 2.25) / 0.75)) * SLIDE
  })
  return <group ref={ref}>{children}</group>
}

/** Cross-section of one strand: a rounded rectangle, as 8 points with outward normals, in (across, up) coordinates. */
const RING = 8
const ringPoint = (j: number, hw: number, ht: number): { u: number; v: number; nu: number; nv: number } => {
  const a = (j / RING) * Math.PI * 2, n = 4 // a superellipse of exponent 4 is a square with soft corners
  const c = Math.cos(a), s = Math.sin(a)
  const u = hw * Math.sign(c) * Math.abs(c) ** (2 / n), v = ht * Math.sign(s) * Math.abs(s) ** (2 / n)
  const gu = Math.sign(u) * Math.abs(u / hw) ** (n - 1) / hw, gv = Math.sign(v) * Math.abs(v / ht) ** (n - 1) / ht
  const l = Math.hypot(gu, gv) || 1
  return { u, v, nu: gu / l, nv: gv / l }
}

/**
 * A sheet of dough laid on the strings, a rolling pin that rolls over it, and the strands that drop between the wires
 * onto the table behind the pin. cur.pasta: 0 nothing, 1 sheet laid, 2 rolled through, 3 pin lifted and frame slid away.
 * Each strand is a rounded-square tube, like real chitarra pasta, with its own fall timing and a gentle wander.
 */
function Pasta() {
  const { cur, model, mats } = useScene()
  const N = model.strings.length, M = N - 1, K = 14
  const S = model.d.freeLength
  const xs = -(S - 1) / 2, xe = (S - 1) / 2
  const zs = model.stringZ
  const span = zs[N - 1] - zs[0]
  const hw = ((model.d.spacing - C.wireDia) / 2) * 0.97 // the strand is as wide as the gap between two wires
  const ht = SHEET_T / 2
  const sheetY = model.stringY + ht + 0.004
  const restY = sheetY + ht + PIN_R

  // per-strand character, fixed for a given configuration
  const traits = useMemo(() => {
    let seed = 5
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    return Array.from({ length: M }, (_, i) => ({
      drop: 2.0 + rnd() * 1.5, // how long the fall is
      delay: rnd() * 0.6, // strands let go a little behind the pin
      amp: 0.008 + rnd() * 0.04, // sideways wander on the table
      lam: 2.5 + rnd() * 3.5,
      phi: rnd() * Math.PI * 2,
      lift: (i % 3) * 0.004, // neighbours that overlap never share a surface
      shade: 0.94 + rnd() * 0.1,
    }))
  }, [M])

  const geo = useMemo(() => {
    const nV = M * (K + 1) * RING
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nV * 3), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nV * 3), 3))
    const uv = new Float32Array(nV * 2), col = new Float32Array(nV * 3)
    for (let i = 0; i < M; i++) for (let k = 0; k <= K; k++) for (let j = 0; j < RING; j++) {
      const o = (i * (K + 1) + k) * RING + j
      uv[o * 2] = (k / K) * 3 + i * 0.37; uv[o * 2 + 1] = (j / RING) * 0.5 + i * 0.11
      const sh = traits[i].shade
      col[o * 3] = sh; col[o * 3 + 1] = sh * 0.99; col[o * 3 + 2] = sh * 0.96
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    const idx: number[] = []
    for (let i = 0; i < M; i++) for (let k = 0; k < K; k++) for (let j = 0; j < RING; j++) {
      const a = (i * (K + 1) + k) * RING + j, b = (i * (K + 1) + k) * RING + ((j + 1) % RING), c = a + RING, d = b + RING
      idx.push(a, c, b, b, c, d) // wound so the faces look outward
    }
    g.setIndex(idx)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3)
    return g
  }, [M, traits])
  const ring = useMemo(() => Array.from({ length: RING }, (_, j) => ringPoint(j, hw, ht)), [hw, ht])

  const sheet = useRef<THREE.Mesh>(null)
  const strands = useRef<THREE.Mesh>(null)
  const pin = useRef<THREE.Group>(null)
  const roll = useRef<THREE.Group>(null)
  const label = useRef<HTMLSpanElement>(null)
  const last = useRef('')
  useLayoutEffect(() => { last.current = '' }, [geo, model])

  useFrame(() => {
    const P = cur.current.pasta
    const place = smooth(clamp01(P))
    const r = clamp01(P - 1)
    const lift = smooth(clamp01((P - 2) / 0.25))
    const pinX = xs + (xe - xs) * r
    if (sheet.current) {
      sheet.current.visible = P > 0.02 && r < 0.999
      sheet.current.position.set((pinX + xe) / 2, sheetY + (1 - place) * 2.6, (zs[0] + zs[N - 1]) / 2)
      sheet.current.scale.set(Math.max(1e-3, xe - pinX), 1, span)
    }
    if (pin.current && roll.current) {
      const arrive = smooth(clamp01((P - 0.55) / 0.45))
      pin.current.visible = P > 0.55 && lift < 0.999
      pin.current.position.set(pinX, restY + (1 - arrive) * 4.5 + lift * 4.5, (zs[0] + zs[N - 1]) / 2)
      roll.current.rotation.z = -(pinX - xs) / PIN_R
    }
    if (strands.current) {
      strands.current.visible = r > 0.001
      const key = `${r.toFixed(4)}|${clamp01((P - 2) / 0.5).toFixed(3)}`
      if (r > 0.001 && key !== last.current) {
        last.current = key
        const pos = geo.attributes.position as THREE.BufferAttribute
        const nor = geo.attributes.normal as THREE.BufferAttribute
        const restCentre = TABLE_Y + ht
        // once the pin has gone, the last ends are cut free and drop to the table too
        const settle = smooth(clamp01((P - 2) / 0.5))
        const topY = sheetY + (restCentre - sheetY) * settle
        for (let i = 0; i < M; i++) {
          const t = traits[i]
          const zc = (zs[i] + zs[i + 1]) / 2
          const tip = Math.max(xs, pinX - t.delay) // where this strand lets go
          const flatEnd = Math.max(xs, tip - t.drop)
          // centre line of the strand: flat on the table, then up the fall to the sheet at the pin
          const xk: number[] = [], yk: number[] = [], zk: number[] = []
          for (let k = 0; k <= K; k++) {
            let x: number
            if (k === 0) x = xs
            else if (k === 1) x = (xs + flatEnd) / 2
            else if (k === 2) x = flatEnd
            else if (k < K) x = flatEnd + ((tip - flatEnd) * (k - 2)) / (K - 3)
            else x = pinX
            const u = tip - flatEnd > 1e-6 ? clamp01((x - flatEnd) / (tip - flatEnd)) : 1
            const y = restCentre + t.lift + (topY - restCentre - t.lift) * smooth(u) ** 1.5
            const settle = 1 - u // the wander is on the table, fading out up the fall
            xk.push(x); yk.push(y); zk.push(zc + t.amp * Math.sin(((x - xs) / t.lam) * Math.PI * 2 + t.phi) * settle)
          }
          for (let k = 0; k <= K; k++) {
            // frame along the strand: tangent in the x-y plane, up perpendicular to it, across is z
            const k0 = Math.max(0, k - 1), k1 = Math.min(K, k + 1)
            const dx = xk[k1] - xk[k0] || 1e-6, dy = yk[k1] - yk[k0]
            const len = Math.hypot(dx, dy)
            const ux = -dy / len, uy = dx / len // "up" for the cross-section
            for (let j = 0; j < RING; j++) {
              const p = ring[j]
              const o = (i * (K + 1) + k) * RING + j
              pos.setXYZ(o, xk[k] + p.v * ux, yk[k] + p.v * uy, zk[k] + p.u)
              nor.setXYZ(o, p.nv * ux, p.nv * uy, p.nu)
            }
          }
        }
        pos.needsUpdate = true; nor.needsUpdate = true
      }
    }
    if (label.current) {
      const msg = P < 0.05 ? '' : P <= 1.001 ? 'Lay the sheet across the strings' : P < 2 ? 'Roll once: the strings cut strands that drop through' : P < 2.25 ? 'Lift the rolling pin' : P < 2.97 ? 'Slide the frame sideways: the raised sides pass over the pasta' : 'The pasta is left on the table'
      if (label.current.textContent !== msg) label.current.textContent = msg
      label.current.style.display = msg ? 'inline-block' : 'none'
    }
  })

  return (
    <group>
      <mesh ref={sheet} material={mats.dough}><boxGeometry args={[1, SHEET_T, 1]} /></mesh>
      <mesh ref={strands} geometry={geo} material={mats.strand} frustumCulled={false} />
      <group ref={pin}>
        <group ref={roll}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.wood('rolling-pin')}><cylinderGeometry args={[PIN_R, PIN_R, PIN_LEN, 28]} /></mesh>
          <mesh position={[PIN_R + 0.005, 0, 0]} material={mats.stripe}><boxGeometry args={[0.02, 0.12, PIN_LEN * 0.8]} /></mesh>
        </group>
      </group>
      <Html zIndexRange={[10, 0]} position={[0, 5.5, (zs[0] + zs[N - 1]) / 2]} center style={{ pointerEvents: 'none' }}><span ref={label} className="scene-label part" style={{ display: 'none' }} /></Html>
    </group>
  )
}

// ------------------------------------------------------------------ public component
export interface ChitarraSceneProps {
  mode: 'model' | 'build'
  model: Model
  target: SceneTarget
  explode: number
  highlight: string[]
  units: Units
  reduced: boolean
  cutStage: number
  showRefEdge: boolean
  tailGuide?: string
  camName: CameraName
  camNonce: number
  aspect: number
  /** bump to make the scene jump to its target without animating */
  snap?: number
}

function SceneBody(p: ChitarraSceneProps) {
  const mats = useMats()
  const cur = useRef<Cur>({ ...p.target, explode: p.explode, off: explodeOffsets(p.explode) })
  const select = useView((s) => s.set)
  const mill = useMemo(() => millGeometry(p.model.L, p.model.sideHeight), [p.model.L, p.model.sideHeight])
  const highlight = useMemo(() => new Set(p.highlight), [p.highlight])
  const dims = useView((s) => s.dimensions)
  const ctx = useMemo<Ctx>(() => ({
    cur, model: p.model, mill, mats, highlight, units: p.units,
    select: (id) => select({ selected: id }),
  }), [p.model, mill, mats, highlight, p.units, select])
  const m = p.model
  return (
    <SceneCtx.Provider value={ctx}>
      <Rig target={p.target} explode={p.explode} reduced={p.reduced} snap={p.snap ?? 0}>
        <color attach="background" args={['#dde3e8']} />
        <hemisphereLight args={['#ffffff', '#9aa3ab', 1.25]} />
        <directionalLight position={[-20, 40, 25]} intensity={1.7} />
        <directionalLight position={[25, 18, -18]} intensity={0.55} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} material={mats.floor} onClick={() => select({ selected: null })}>
          <planeGeometry args={[400, 400]} />
        </mesh>
        <MillPieces L={m.L} cutStage={p.cutStage} refEdgeLabel={p.showRefEdge} />
        <SlideGroup>
          <WoodPart id="front-end" size={m.front.size} grain={2} round={{ profile: m.front.profile, size: m.front.edge, out: m.front.out }}><EndDecor side="front" /></WoodPart>
          <WoodPart id="back-end" size={m.back.size} grain={2} round={{ profile: m.back.profile, size: m.back.edge, out: m.back.out }}><EndDecor side="back" /></WoodPart>
          <WoodPart id="side-l" size={m.sides[0].size} grain={0} />
          <WoodPart id="side-r" size={m.sides[1].size} grain={0} />
          {m.rods.length > 0 && <><Rod index={0} /><Rod index={1} /></>}
          <Pins />
          <ScrewSet end="front" /><ScrewSet end="back" />
          <Strings />
          {p.mode === 'build' && p.tailGuide && p.target.stubs > 0.5 && <TailGuide model={m} label={p.tailGuide} />}
        </SlideGroup>
        {p.mode === 'build' && p.target.pasta > 0 && <Pasta />}
        <TestStockHoles show={p.target.testHoles > 0.5 && p.target.close < 0.5} />
        {p.mode === 'model' && <GuideLines model={m} />}
        {p.mode === 'model' && <ExplodeLabels model={m} explode={p.explode} />}
        {p.mode === 'model' && dims && p.explode < 0.02 && <Dimensions model={m} units={p.units} />}
        {p.mode === 'build' && dims && p.target.close > 0.9 && p.target.screws > 0.5 && (
          <Dimensions model={m} units={p.units} present={{ rods: p.target.rods > 0.5, pins: p.target.pins > 0.5, screws: p.target.screws > 0.5, strings: p.target.strings > 0.5 }} />
        )}
      </Rig>
      <CameraRig mode={p.mode} model={m} camName={p.camName} nonce={p.camNonce} reduced={p.reduced} aspect={p.aspect} />
    </SceneCtx.Provider>
  )
}

/** The two trial holes (3/16 in. and #15) and pins in the test stock, step 7. */
function TestStockHoles({ show }: { show: boolean }) {
  const { cur, mats, mill: g } = useScene()
  const ref = useRef<THREE.Group>(null)
  useFrame(() => {
    const grp = ref.current
    if (!grp) return
    const c = cur.current
    const tp = millPos('test', c, g, tmpV)
    tp.lerp(new THREE.Vector3(0, MILL_Y, 5), smooth(clamp01(c.tidy)))
    grp.position.set(tp.x, MILL_Y + C.thickness / 2, tp.z)
    const s = smooth(c.testHoles)
    grp.visible = s > 0.01 && c.close < 0.02
    grp.scale.setScalar(Math.max(s, 1e-3))
  })
  return (
    <group ref={ref}>
      {[-1.5, 1.5].map((x, i) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} material={mats.dark}><circleGeometry args={[i === 0 ? 0.094 : 0.09, 20]} /></mesh>
          <mesh geometry={pinGeometry()} material={mats.pinMats} rotation={[0, 0, Math.PI / 2]} position={[0, -pinSeat().buried, 0]} />
        </group>
      ))}
      {show && <Html zIndexRange={[10, 0]} position={[-1.5, 1.2, 0]} center style={{ pointerEvents: 'none' }}><span className="scene-label part">3/16 in.</span></Html>}
      {show && <Html zIndexRange={[10, 0]} position={[1.5, 1.2, 0]} center style={{ pointerEvents: 'none' }}><span className="scene-label part">#15</span></Html>}
    </group>
  )
}

export function ChitarraScene(props: ChitarraSceneProps) {
  const p = cameraPose(props.camName, props.model, props.aspect, 0)
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ fov: 38, near: 0.2, far: 600, position: p.pos }}
      gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
      onPointerMissed={() => useView.getState().set({ selected: null })}
      style={{ touchAction: 'none' }}
    >
      <SceneBody {...props} />
    </Canvas>
  )
}
