import { useMemo } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { C } from '../data/constants'
import { PIN_EYE_S } from '../geometry/pin'
import { pinGeometry, threadTexture } from '../scene/pinGeometry'
import { fmtDec, fmtLen, type Units } from '../geometry/units'

/** A single zither pin you can turn, to hold next to the real one. */
export function PinViewer({ units }: { units: Units }) {
  const mats = useMemo(() => {
    const nickel = new THREE.MeshStandardMaterial({ color: '#c7ccd1', roughness: 0.28, metalness: 0.6 })
    const thread = nickel.clone(); thread.bumpMap = threadTexture(); thread.bumpScale = 2.2
    return { list: [thread, nickel], eye: new THREE.MeshBasicMaterial({ color: '#15110d' }) }
  }, [])
  return (
    <div className="pinviewer">
      <Canvas dpr={[1, 2]} camera={{ position: [0.25, 0.75, 1.55], fov: 30 }} style={{ touchAction: 'none' }}>
        <color attach="background" args={['#dde3e8']} />
        <hemisphereLight args={['#ffffff', '#9aa3ab', 1.3]} />
        <directionalLight position={[2, 4, 3]} intensity={1.8} />
        <directionalLight position={[-3, 1, -2]} intensity={0.6} />
        <group position={[-C.pinLength / 2, 0, 0]}>
          <mesh geometry={pinGeometry()} material={mats.list} />
          <mesh position={[PIN_EYE_S, 0, 0]} material={mats.eye}><cylinderGeometry args={[C.pinEyeDia / 2, C.pinEyeDia / 2, C.pinDia + 0.004, 12]} /></mesh>
        </group>
        <OrbitControls enablePan={false} enableZoom={false} autoRotate autoRotateSpeed={1.4} minPolarAngle={0.2} maxPolarAngle={Math.PI - 0.2} />
      </Canvas>
      <p className="hl">{fmtLen(C.pinLength, units)} long, {fmtDec(C.pinDia, units)} across. Nose and fine threads for the first {fmtLen(C.pinThreadLength, units)}, then two shallow flats on the head (about {fmtDec(C.pinDia - 2 * C.pinFlatDepthStart, units)} across the flats where the threads end). The {fmtLen(C.pinEyeDia, units)} eye goes through the round top and bottom, {fmtLen(C.pinEyeFromHead, units)} from the head end. Drag to turn it.</p>
    </div>
  )
}
