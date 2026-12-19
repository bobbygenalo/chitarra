import { ASSUMED, C, FINISH, type Config } from './constants'
import type { Derived } from '../geometry/derive'
import { cutPlan } from '../geometry/cuts'
import { APEX_FLAT, RAMP_DROP, endHasRod, endProfile, outsideDrop } from '../geometry/profile'
import { fmtLen, fracInches } from '../geometry/units'

export type Phase = 'Mill' | 'Prepare' | 'Assemble' | 'String' | 'Tune' | 'Finish'
export const PHASES: Phase[] = ['Mill', 'Prepare', 'Assemble', 'String', 'Tune', 'Finish']

export type CameraName =
  | 'mill' | 'bench' | 'test-stock' | 'bench-edge' | 'bench-front' | 'bench-back'
  | 'three-quarter' | 'top' | 'front' | 'back' | 'side' | 'interior' | 'interior-back' | 'pins-close' | 'wire-close' | 'tails' | 'pasta'

/** Everything the 3D scene is driven by. 0..1 unless noted. */
export interface SceneTarget {
  /** the pasta demonstration: 0 nothing, 1 sheet laid on the strings, 2 rolled and cut, 3 frame slid away */
  pasta: number
  profile: number // the top of the ends, 0 square .. 1 shaped to the chosen profile
  mill: number // 0 raw board .. 5 all cuts made (fractions animate the cuts)
  cut: number // which cut line is shown (0 none, 1..5)
  tidy: number // loose parts tidied onto the bench
  testHoles: number // the two trial holes and pins in the test stock
  close: number // 0 loose parts on the bench, 1 frame assembled
  finish: number
  grooves: number // rod grooves and string guide grooves
  screwHoles: number
  pinHoles: number
  tailHoles: number
  wireHoles: number
  screws: number
  rods: number
  pins: number
  strings: number // wires strung, 0..N/2 (fractions draw the wire along its path)
  stubs: number // tails left inside until they are trimmed
}

export const SCENE_ZERO: SceneTarget = {
  pasta: 0, profile: 0, mill: 0, cut: 0, tidy: 0, testHoles: 0, close: 0, finish: 0, grooves: 0, screwHoles: 0,
  pinHoles: 0, tailHoles: 0, wireHoles: 0, screws: 0, rods: 0, pins: 0, strings: 0, stubs: 0,
}

/** The fully built tool, as shown in the Model view. */
export const SCENE_BUILT: SceneTarget = {
  ...SCENE_ZERO, profile: 1, mill: 5, tidy: 1, close: 1, finish: 1, grooves: 1, screwHoles: 1, pinHoles: 1, tailHoles: 1, wireHoles: 1,
  screws: 1, rods: 1, pins: 1, strings: 1e6, stubs: 0,
}

type ScenePatch = Partial<Omit<SceneTarget, 'strings'>> & { strings?: number | 'counter' | 'all' }

export interface StepCtx {
  cfg: Config
  d: Derived
  /** length formatter honoring the unit setting */
  len: (inches: number) => string
}

export interface Step {
  id: number
  phase: Phase
  title: string | ((c: StepCtx) => string)
  /** instruction text with computed quantities */
  text: (c: StepCtx) => string
  /** what the model shows, in words */
  shows: string
  tools: string[]
  /** MATERIALS ids */
  materials: string[]
  cautions: CautionId[]
  /** open-items numbers this step depends on; the step is marked provisional */
  provisional: number[]
  /** true when this configuration does not need the step (e.g. no bridge rod); navigation steps over it */
  skip?: (cfg: Config) => boolean
  /** short note when the step repeats per part or per board */
  repeat?: string
  highlight: string[]
  camera: CameraName
  scene: ScenePatch
  /** applied after a delay, to play a second beat (e.g. the frame closes, then the screws drive) */
  then?: { delay: number; scene: ScenePatch }
  /** the step has the pasta demonstration controls */
  pastaDemo?: boolean
  /** pair-by-pair stringing counter */
  counter?: 'pairs'
  wait?: { label: string; hours: number }
  /** the step shows wire-count / tension info */
  tuning?: boolean
  /** label the wire tails and the inside wall they are cut flush with */
  tailGuide?: string
}

export type CautionId = 'router' | 'scorch' | 'finish-vent' | 'finish-before-holes' | 'hole-depth' | 'glasses' | 'tune-small'

export const CAUTIONS: Record<CautionId, string> = {
  router: 'Wear safety glasses and hearing protection. Clamp the end firmly, keep your hands clear of the bit, and rout in light passes with the bit rotating against the feed.',
  scorch: 'Hard maple scorches on a jobsite saw. Use a sharp blade and a steady feed, and do not pause mid-cut.',
  'finish-vent': 'Finish in a ventilated space. Lay oily rags flat outdoors to dry; wadded rags can self-heat and ignite.',
  'finish-before-holes': 'Finish goes on before the pin holes are drilled, so no finish reaches the holes and weakens the pins’ grip.',
  'hole-depth': 'Stop the pin holes short of the inside face, at the depth set in the constants.',
  glasses: 'Wear safety glasses. Cut wire ends are sharp and can spring.',
  'tune-small': 'Tune in small movements. A fraction of a turn changes tension a lot once the slack is out. Do not exceed the tension limit.',
}

const f = fracInches

export const STEPS: Step[] = [
  {
    id: 1, phase: 'Mill', title: 'Inspect the board and mark the reference edge',
    text: ({ len }) => `Look the ${len(C.rawBoard.length)} board over. Pick the straightest long edge as the reference edge and mark it. Every rip below runs with this edge against the fence.`,
    shows: 'Raw board, reference edge marked', tools: ['Pencil'], materials: ['board'], cautions: [], provisional: [],
    highlight: ['raw'], camera: 'mill', scene: {},
  },
  {
    id: 2, phase: 'Mill', title: 'Crosscut the board',
    text: ({ cfg, len }) => { const p = cutPlan(cfg.sideLength, cfg.sideHeight); return `Crosscut at 2 x L + 4 in. = ${len(p.firstCrosscut)}. Set the offcut, about ${f(p.offcutLength)} in., aside as spare.` },
    shows: 'Cut line; offcut slides away', tools: ['Miter saw'], materials: ['board'], cautions: ['scorch'], provisional: [],
    highlight: [], camera: 'mill', scene: { mill: 1, cut: 1 },
  },
  {
    id: 3, phase: 'Mill', title: 'Rip the 3-1/2 in. strip',
    text: () => `Rip a ${f(C.endHeight)} in. strip with the reference edge against the fence. This wide strip makes the two ends and the test stock.`,
    shows: 'Rip line; wide strip separates', tools: ['Table saw'], materials: ['board'], cautions: ['scorch'], provisional: [],
    highlight: [], camera: 'mill', scene: { mill: 2, cut: 2 },
  },
  {
    id: 4, phase: 'Mill', title: 'Rip the side strip',
    text: ({ cfg, len }) => `Rip a ${len(cfg.sideHeight)} strip from what remains (the side height you set in Settings). About ${len(cutPlan(cfg.sideLength, cfg.sideHeight).wasteWidth)} is left as waste. This narrow strip makes the two sides.`,
    shows: 'Rip line; narrow strip separates', tools: ['Table saw'], materials: ['board'], cautions: ['scorch'], provisional: [],
    highlight: [], camera: 'mill', scene: { mill: 3, cut: 3 },
  },
  {
    id: 5, phase: 'Mill', title: 'Cut the two ends and the test stock',
    text: ({ cfg }) => `Crosscut two ends at ${f(C.endLength)} in. from the wide strip. Keep the rest, about ${f(cutPlan(cfg.sideLength, cfg.sideHeight).testStockLength)} in., as test stock. Label one end front and one back, with the reference edge as the top.`,
    shows: 'Two ends and the test stock', tools: ['Miter saw'], materials: ['board'], cautions: ['scorch'], provisional: [],
    repeat: 'Both ends come from the same strip.', highlight: ['front-end', 'back-end'], camera: 'mill', scene: { mill: 4, cut: 4 },
  },
  {
    id: 6, phase: 'Mill', title: 'Cut the two sides',
    text: ({ cfg, len }) => `Crosscut two sides at L = ${len(cfg.sideLength)} from the narrow strip.`,
    shows: 'Two sides', tools: ['Miter saw'], materials: ['board'], cautions: ['scorch'], provisional: [],
    repeat: 'Cut both sides to the same length.', highlight: ['side-l', 'side-r'], camera: 'mill', scene: { mill: 5, cut: 5 },
  },
  {
    id: 7, phase: 'Prepare', title: 'Test the pin holes',
    text: () => `In the test stock, drill one hole with the 3/16 in. bit and one with the #15 bit. Drive a pin into each, until its eye is about ${f(ASSUMED.pinEyeHeight.value)} in. above the wood, and measure how deep that leaves it buried. Keep the bit that gives a snug fit without splitting. The hole depth is ${f(ASSUMED.pinHoleDepth.value)} in. until you confirm it here.`,
    shows: 'Test stock with two holes and a pin', tools: ['Drill press', 'T wrench'], materials: ['pins', 'bits', 'twrench'], cautions: [], provisional: [5],
    highlight: ['test'], camera: 'test-stock', scene: { tidy: 1, cut: 0, testHoles: 1 },
  },
  {
    id: 8, phase: 'Prepare', title: 'Sand all four parts',
    text: () => 'Sand all four parts through 120, 180 and 220 grit.',
    shows: 'Four loose parts', tools: ['Sandpaper'], materials: ['sandpaper'], cautions: [], provisional: [],
    repeat: 'Both ends and both sides.', highlight: ['front-end', 'back-end', 'side-l', 'side-r'], camera: 'bench', scene: {},
  },
  {
    id: 9, phase: 'Prepare', title: 'Dry-fit the frame and drill the screw holes',
    text: ({ cfg, len }) => `Clamp the frame dry: ends outside, resting on the bench. Each side sits ${len(cfg.sideLift)} up from the bench (rest it on a spacer of that thickness) so cut pasta can pass under it, and ${len(C.endHeight - cfg.sideLift - cfg.sideHeight)} below the tops of the ends. Drill and countersink 3 screw holes per corner through the ends, with pilot holes into the sides. Take it apart.`,
    shows: 'Frame closes, 12 holes appear, frame opens', tools: ['Drill', 'Clamps'], materials: ['screws', 'bits'], cautions: [], provisional: [6],
    repeat: 'Four corners, 3 holes each.', highlight: ['front-end', 'back-end'], camera: 'three-quarter',
    scene: { close: 1, screwHoles: 1 }, then: { delay: 2600, scene: { close: 0 } },
  },
  {
    id: 10, phase: 'Prepare', title: 'Shape the top of both ends',
    text: ({ cfg, len }) => {
      const p = endProfile(cfg.endProfile)
      const parts: string[] = []
      if (p.shape === 'round') {
        parts.push(`Fit a ${len(cfg.edgeSize)} radius roundover bit in the router and round the top edge on the outside face of each end: the face that carries the pins on the front end and the wire holes on the back end. Leave the top edge toward the opening square.`)
      } else if (p.shape === 'ridge') {
        parts.push(`Cut a 45º slope on each side of the top of each end so the two meet in a ridge along the middle of the ${len(C.thickness)} thickness. Each slope drops ${len(outsideDrop(p.id, C.thickness, cfg.edgeSize))} at the face. Stop ${len(APEX_FLAT)} short of a sharp point and leave that flat as the seat for the strings: a knife edge in hard maple dents and chips. Use a table saw with the blade tilted to 45º (one pass per side, the end standing on its edge), or a 45º chamfer bit in the router.`)
      } else {
        const deg = Math.round((Math.atan2(RAMP_DROP, C.thickness - APEX_FLAT) * 180) / Math.PI)
        parts.push(`Cut one shallow slope on each end from the outside face up to the top of the inside face, so the outside face drops ${len(RAMP_DROP)} (about ${deg}º) and the top comes to a point at the inside edge. Leave a ${len(APEX_FLAT)} flat at the point as the seat for the strings. The outside face is the one that carries the pins on the front end and the wire holes on the back end. Use the table saw with the blade tilted to about ${deg}º.`)
      }
      if (p.ends) parts.push(`Then cut a 45º slope on each of the two short top edges, the ones that sit above the frame sides, so the top finishes in a hip.`)
      parts.push('Take light passes, because hard maple burns easily, then ease any sharp arris with 220 grit. Do this before the grooves, so every guide groove is filed across the shaped top and the wire eases down onto the face.')
      return parts.join(' ')
    },
    shows: 'The top of each end changes from square to the chosen profile', tools: ['Router', 'Sandpaper'], materials: ['router', 'router-bit', 'sandpaper'], cautions: ['router', 'scorch'], provisional: [],
    repeat: 'Both ends, the same profile on each.', highlight: ['front-end', 'back-end'], camera: 'bench-edge', scene: { profile: 1 },
  },
  {
    id: 11, phase: 'Prepare', title: (c) => (endHasRod(c.cfg.endProfile) ? 'File the rod groove and the string grooves' : 'File the string grooves'),
    text: ({ cfg, d, len }) => `${endHasRod(cfg.endProfile) ? 'Cut the rod groove along the top edge of each end. ' : ''}File one guide groove per string, ${cfg.strings} per end, at the template spacing of ${d.spacing.toFixed(3)} in. (${len(d.spacing)}).`,
    shows: 'Top edge close-up, grooves appear', tools: ['Files'], materials: ['files', 'rod'], cautions: [], provisional: [3],
    repeat: 'On both ends.', highlight: ['front-end', 'back-end'], camera: 'bench-edge', scene: { grooves: 1 },
  },
  {
    id: 12, phase: 'Prepare', title: 'Finish the raw wood',
    text: () => `Apply finish to the raw wood: ${FINISH.coats} coats, ${FINISH.hoursBetweenCoats} hours apart, scuffing with 400 grit between coats.`,
    shows: 'Parts change tone', tools: ['Rags'], materials: ['finish', 'ipa', 'sandpaper'], cautions: ['finish-vent', 'finish-before-holes'], provisional: [10],
    repeat: 'All four parts, every coat.', highlight: [], camera: 'bench', scene: { finish: 1 },
    wait: { label: 'Between coats', hours: FINISH.hoursBetweenCoats },
  },
  {
    id: 13, phase: 'Prepare', title: 'Drill the pin and tail holes in the front end',
    text: ({ cfg }) => `Tape the template to the outside face of the front end, centered. Drill ${cfg.strings} pin holes with the chosen bit and ${cfg.strings} tail holes at 1/16 in. Stop the pin holes ${f(C.thickness - ASSUMED.pinHoleDepth.value)} in. short of the inside face.`,
    shows: 'Front end face-on; holes appear row by row', tools: ['Drill press'], materials: ['bits'], cautions: ['finish-before-holes', 'hole-depth'], provisional: [5],
    repeat: 'Row by row, working across the template.', highlight: ['front-end'], camera: 'bench-front', scene: { pinHoles: 1, tailHoles: 1 },
  },
  {
    id: 14, phase: 'Prepare', title: 'Drill the wire holes in the back end',
    text: ({ cfg }) => `Tape the template to the back end. Drill ${cfg.strings} wire holes at 1/16 in., in pairs.`,
    shows: 'Back end face-on; holes appear', tools: ['Drill press'], materials: ['bits'], cautions: [], provisional: [],
    highlight: ['back-end'], camera: 'bench-back', scene: { wireHoles: 1 },
  },
  {
    id: 15, phase: 'Assemble', title: 'Screw the frame together',
    text: ({ cfg, len }) => `Screw the frame together, 3 screws per corner. No glue. Keep each side on its ${len(cfg.sideLift)} spacer while you drive the screws, then remove the spacers: the frame now rests on the two ends alone.`,
    shows: 'Ends close onto sides; 12 screws drive in', tools: ['Driver'], materials: ['screws'], cautions: [], provisional: [6],
    repeat: '12 screws, 3 at each corner.', highlight: ['screws'], camera: 'three-quarter', scene: { close: 1 }, then: { delay: 1700, scene: { screws: 1 } },
  },
  {
    id: 16, phase: 'Assemble', title: 'Lay the bridge rods',
    text: () => 'Lay a bridge rod in the groove on each end.',
    shows: 'Rods drop into grooves', tools: [], materials: ['rod'], cautions: [], provisional: [3], skip: (cfg) => !endHasRod(cfg.endProfile),
    repeat: 'One rod on each end.', highlight: ['rod-front', 'rod-back'], camera: 'three-quarter', scene: { rods: 1 },
  },
  {
    id: 17, phase: 'Assemble', title: 'Drive the pins',
    text: ({ cfg }) => `Start each of the ${cfg.strings} pins by hand, then turn it clockwise with the wrench. Stop with the eye at least ${f(C.pinEyeMin)} in. above the wood (about ${f(ASSUMED.pinEyeHeight.value)} in. is right) and pointing up and down. Do not drive a pin all the way to the bottom of its hole: the eye is ${f(C.pinEyeFromHead)} in. from the head, so a pin that bottoms out in a ${f(ASSUMED.pinHoleDepth.value)} in. hole leaves the eye too low.`,
    shows: 'Pins thread in one row at a time', tools: ['T wrench'], materials: ['pins', 'twrench'], cautions: [], provisional: [5],
    repeat: 'One row at a time.', highlight: ['pins'], camera: 'pins-close', scene: { pins: 1 },
  },
  {
    id: 18, phase: 'String', title: 'Clean and cut the wire',
    text: ({ cfg, d, len }) => `Wipe the wire with isopropyl alcohol. Cut ${d.wires} lengths at the wire-per-pair length (${len(d.wirePerPair)}). That is ${cfg.strings} strings from ${d.wires} wires.`,
    shows: 'Wire count', tools: ['Cutters'], materials: ['wire', 'ipa', 'cutters'], cautions: ['glasses'], provisional: [],
    highlight: [], camera: 'three-quarter', scene: {},
  },
  {
    id: 19, phase: 'String', title: 'Thread a wire through the back end',
    text: () => 'Thread both ends of one wire through a pair of holes in the back end, from the inside, pulling them back and away from the frame like shoelaces to even lengths. Pull the stitch tight, then leave it alone: fussing with it only kinks the wire.',
    shows: 'One wire, stitch on the inside face', tools: ['Pliers'], materials: ['wire', 'cutters'], cautions: ['glasses'], provisional: [],
    repeat: 'Once for every wire.', highlight: ['strings'], camera: 'wire-close', scene: { strings: 0.2 },
  },
  {
    id: 20, phase: 'String', title: (c) => (endHasRod(c.cfg.endProfile) ? 'Run each end over the rods, through the pin and tail hole' : 'Run each end across the top, through the pin and tail hole'),
    text: ({ cfg }) => `Leave the second end dangling. Take the first end up and over the frame, ${endHasRod(cfg.endProfile) ? 'over both rods' : 'across the flat top of each end, in its grooves'}, down through its pin’s eye and back through the tail hole (a loop makes that tight turn easier; keep it untwisted between pinched fingers so it cannot kink). Pull with pliers until a few fingers of slack stand above the frame, leaving a few inches of tail inside. Check the wire sits in the correct grooves at both ends, lift it for finger tension, then wind the pin: start a bit sloppy, then pull tighter once the wind is set. Repeat with the other end, then start the next wire.`,
    shows: 'Wire traces its path; strings fill in pair by pair', tools: ['T wrench', 'Pliers'], materials: ['wire', 'twrench', 'cutters'], cautions: ['glasses', 'tune-small'], provisional: [3, 4, 8],
    repeat: 'Pair by pair, until every wire is strung.', highlight: ['strings'], camera: 'three-quarter', scene: { strings: 'counter', stubs: 1 }, counter: 'pairs',
  },
  {
    id: 21, phase: 'Tune', title: 'Tune every string to pitch',
    text: ({ d, cfg }) => `Take out the slack with the T wrench, tight enough to hold each wire in its grooves but not so tight that a loose end pulls through the holes in the back. Then bring every string to the target pitch: ${d.freq.toFixed(0)} Hz (${d.note}) at ${cfg.tension} lb. Work across the frame in several passes, because the frame gives a little as the load builds and the first strings go flat.`,
    shows: 'All strings; pitch and total load shown', tools: ['T wrench', 'Tuner'], materials: ['twrench', 'tuner'], cautions: ['glasses', 'tune-small'], provisional: [7, 8],
    repeat: 'Several passes across all strings.', highlight: ['strings'], camera: 'three-quarter', scene: { strings: 'all', stubs: 1 }, tuning: true, tailGuide: 'Tail: trimmed in the next step',
  },
  {
    id: 22, phase: 'Tune', title: 'Trim the tails',
    text: () => 'Every string ends in a tail: the end of the wire that came back through its tail hole and sticks out into the opening. Pinch a tail between your fingers (or needle-nose pliers) so it cannot fly, press the flush cutters against the inside wall and cut so no wire is left standing proud. Repeat for every tail and sweep up the clippings. The stitches on the back wall stay exactly as they are: only these front tails are cut.',
    shows: 'Interior view; tails disappear', tools: ['Flush cutters'], materials: ['cutters', 'glasses'], cautions: ['glasses'], provisional: [],
    repeat: 'Every string has one tail.', highlight: [], camera: 'tails', scene: { strings: 'all', stubs: 1 }, then: { delay: 3200, scene: { stubs: 0 } }, tailGuide: 'Cut each tail flush with this wall',
  },
  {
    id: 23, phase: 'Finish', title: 'Cure and wipe',
    text: () => `Let the finish cure ${FINISH.cureHours} hours after the last coat. Then wipe the wood with a damp cloth.`,
    shows: 'Finished tool, three-quarter view', tools: [], materials: ['finish'], cautions: [], provisional: [10, 11],
    highlight: [], camera: 'three-quarter', scene: { strings: 'all' },
    wait: { label: 'Cure after the last coat', hours: FINISH.cureHours },
  },
  {
    id: 24, phase: 'Finish', title: 'Cut a sheet of pasta',
    text: ({ cfg, len }) => `Trim a sheet of dough to the width of the strings (${len(buildSpan(cfg))}) and lay it flat across the strings. Roll the rolling pin once from the front end to the back end, pressing firmly: the strings cut the sheet into strands, and the strands drop between the wires onto the table. Lift the pin. Now slide the whole frame sideways, without lifting it. The sides are raised ${len(cfg.sideLift)} off the table, so they pass over the fresh pasta and leave it lying on the table. Discard this first test batch.`,
    shows: 'Dough laid on the strings, rolled and cut, then the frame slides away to show the pasta', tools: ['Rolling pin'], materials: ['rolling-pin'], cautions: [], provisional: [11],
    repeat: 'Roll once, firmly, in one direction.', highlight: [], camera: 'pasta', scene: { strings: 'all', pasta: 3 }, pastaDemo: true,
  },
]

export const stepTitle = (s: Step, ctx: StepCtx): string => (typeof s.title === 'function' ? s.title(ctx) : s.title)
export const isSkipped = (s: Step, cfg: Config): boolean => !!s.skip?.(cfg)
/** Steps this configuration actually needs (the bridge-rod step is skipped for the chamfered profiles). */
export const activeSteps = (cfg: Config): Step[] => STEPS.filter((s) => !isSkipped(s, cfg))
/** The next (dir 1) or previous (dir -1) step that applies, or null at either end. */
export function neighbourStep(from: number, dir: 1 | -1, cfg: Config): number | null {
  for (let n = from + dir; n >= 1 && n <= STEPS.length; n += dir) if (!isSkipped(STEPS[n - 1], cfg)) return n
  return null
}

const buildSpan = (cfg: Config): number => (cfg.strings - 1) / C.stringsPerInch[cfg.strings]

/** Resolve a step's scene by folding every earlier step's patch, so the data stays compact. */
export function sceneForStep(stepNo: number, pairs: number, pairCounter: number, patch = false): SceneTarget {
  const out: SceneTarget = { ...SCENE_ZERO }
  const apply = (p: ScenePatch) => {
    for (const [k, v] of Object.entries(p)) {
      if (k === 'strings') out.strings = v === 'all' ? pairs : v === 'counter' ? pairCounter : (v as number) * 1
      else (out as unknown as Record<string, number>)[k] = v as number
    }
  }
  for (const s of STEPS) {
    if (s.id > stepNo) break
    apply(s.scene)
    if (s.then && (s.id < stepNo || patch)) apply(s.then.scene)
  }
  // fractional string values mean "this much of the first wire's path"
  return out
}

export const stepCtx = (cfg: Config, d: Derived): StepCtx => ({ cfg, d, len: (v) => fmtLen(v, cfg.units) })

/** Open-item numbers a step depends on, as readable labels. */
export const PROVISIONAL_LABEL: Record<number, string> = {
  1: 'Hole layout', 2: 'Pin orientation', 3: 'Bridge rod size and position', 4: 'String free length', 5: 'Pin hole size and depth',
  6: 'Corner screws', 7: 'Target tension', 8: 'Tension limit', 9: 'Pins on hand', 10: 'Finish product', 11: 'Rolling pin', 12: 'Tablet',
}
