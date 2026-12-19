# Chitarra build companion

Live: **https://bobbygenalo.com/chitarra/**

A tablet-first, static web app that guides one builder from a maple board to a tuned chitarra (wire-strung pasta cutter), following the second prototype in Dave Bayer's "Making a Pasta Guitar", adapted to 1 in. hard maple. Three views share one configuration:

- **Materials**: every part, consumable and tool, quantities computed from the configuration, editable on-hand counts, a shortage summary, and a to-scale cut list.
- **Model**: a parametric 3D model with an exploded view, dimension overlay, see-through wood and part cards.
- **Build**: 24 steps in six phases; the model assembles in the same order as the real build.

String count (28, 42, 56) and side length (10 to 20 in., 1/2 in. steps) update everything.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # type-check, then build to dist/
npm run preview      # serve dist/ on http://localhost:4173
npm test             # unit tests (geometry, layout checks, materials, cut list)
npm run screenshots  # Playwright: Model screenshots at 28/42/56 strings and 12/18 in., plus an offline reload check
```

`dist/` is plain files with relative URLs, so it runs from any static host or sub-path. Serve it over http(s): browsers will not run ES modules or a service worker from `file://`. Open it once online and it works offline afterwards.

## What it opens with

The app opens on the **Model** tab with the **Point, ridge + hip** end profile (no bridge rod), with 16 in. sides, in the 3/4 view, slowly orbiting (about 90 seconds a lap). The orbit stops as soon as someone touches the model, and the *Slow orbit* toggle or the 3/4 button starts it again. It is off with reduced motion. A `?tab=` or `?p=` in the URL overrides the opening tab and profile, and the app does not remember the last tab between visits, though it still remembers your configuration, counts and step progress.

## Keyboard

On the Build view the left and right arrow keys go to the previous and next step (skipping steps a configuration does not need). They are ignored while a text field or slider has focus, with a modifier held, or while a sheet is open.

## Where things live

| Path | What |
| --- | --- |
| `src/data/constants.ts` | Every fixed dimension, plus `ASSUMED`: each open-items assumption as a named constant (pin hole depth, screw length, tension limit, rod groove, eye height, and so on) |
| `src/data/layouts/layout{28,42,56}.json` | Hole layouts read from the vector drawing in Bayer's plan PDF (see below) |
| `src/data/materials.ts`, `src/data/steps.ts` | Materials rows with quantity rules; the 24 steps, cautions, cameras and the scene each step targets |
| `src/geometry/` | Pure functions: `derive.ts` (derived values, pitch), `parts.ts` (the one geometry module: parts, holes, strings, screws, explode), `cuts.ts` (cut list), `layoutChecks.ts` |
| `src/scene/` | react-three-fiber scene: procedural wood, poses, instanced pins/screws/holes, fat-line strings, camera rig |
| `src/ui/` | Views, config bar, settings |
| `src/styles/tokens.css` | Design tokens. Restyle the app by editing this file |

Persisted state (configuration, on-hand counts, step progress) lives in `localStorage` under `chitarra:v1`; the configuration is also mirrored into the URL.

## The hole layout

The coordinates come from the vector content of `ChitarraPlans.pdf`, pages 1 to 3 (the 9 in. plans), not from the rendered image. The drawing shows the front end on top (pin holes as 0.198 in. circles, tail holes 1/16 in. beside each) and the back end below (wire holes, joined in adjacent pairs by diagonal lines). Each plan outline measures exactly 9 x 3.5 in. All x values are shifted +0.25 in. to centre on the 9-1/2 in. end. Screw positions are not copied from the plan: they sit on the centreline of the sides at 1/2, 1-1/2 and 2-1/2 in. up, and a test confirms they clear every hole.

`src/geometry/layoutChecks.ts` runs the checks from the requirements (entry counts, even spacing, outer span, inside the outline, pin clearance for the wrench, tail-to-pin and wire-pair pairing) and the tests run it on all three layouts. Only derived coordinates are stored; the PDF and photos are not rehosted, and the About panel credits Bayer.

## Verified, and not verified

Checked: derived-value tables, string-count and side-length tables, layout checks, materials rules for one 56-string prototype (56 pins / 140 ft / 19 in. / 12 screws / 1 board; 50 pins on hand is short by 6), cut list, explode groups never overlap at any amount in four configurations, config changes keep camera / step / explode, offline reload after one online load, screenshots of the Model view in six configurations.

**Not verified on a real tablet:** the 30 fps target at 56 strings (the headless browser used here renders in software), iPad Safari wake lock, and double-tap reset on touch. Measure on the device: `window.__fps` holds the last measured frame rate.

## Decisions worth a second look

- **Zither pin.** 1-5/8 in. long and 0.198 in. across (listed and confirmed), read from the builder's photos (`src/geometry/pin.ts`): a full-diameter round rod with a bullet nose, fine threads on the first 0.89 in. (about 62 per inch), then two shallow flats ground on opposite sides of the head (about 0.145 in. across the flats where the threads end, running out toward the tip), and a 1/16 in. eye hole 0.52 in. from the head end, drilled through the round top and bottom so the wire runs through it vertically. The eye is that far down the pin, so a pin driven to the bottom of the 7/8 in. hole would leave the eye only about 0.23 in. above the wood. The pins are therefore driven until the eye stands 5/16 in. up (at least 1/4 in. is needed), which buries about 13/16 in. and leaves about 1/12 in. of the hole empty. The step text says to stop early, and a test checks the geometry. A turnable 3D pin in the Materials detail for the zither pins lets you hold a real pin next to the model.

- **Pasta demonstration (step 24).** The last step plays a short animation: a sheet of dough is laid on the strings, a rolling pin rolls across and the strands drop between the wires onto the table, the pin lifts, and the whole frame slides sideways. The raised sides pass over the pasta, which stays on the table. It plays by itself, and there are buttons for each stage and a replay. The dough is drawn about 1/16 in. thick and the rolling pin 11 in. long, 1-1/2 in. across (no size is set in the requirements).

- **Side lift** (default 1/2 in., 0 to 1-1/2 in.) raises each side off the bottom, so the frame rests on the two ends alone and cut pasta can pass under the sides. The sides never rise closer than 1/8 in. to the tops of the ends, and a warning shows under 1/4 in. (Bayer's rolling-pin clearance).
- **Side height** is a setting (Settings, 1 to 3 in. in 1/16 in. steps, or type an exact value such as 1-1/2 or millimetres), default 2 in. Lower sides let you slide the frame sideways off cut pasta without lifting. The model, screw positions, cut list, summary strip and step text all follow it. Bayer's own build is 3 in. (1/2 in. below the ends).
- **Durability score.** Each end profile shows a 1 to 5 durability score (`src/geometry/durability.ts`), weighted from five criteria: wire load on the wood (30%), chip resistance (25%), finish on the edges (15%), cleaning (15%) and a replaceable wear part (15%). It is a reasoned estimate, not tested data. It uses your tension setting and edge size, and the weights are one constant to edit.
- **End profile.** The top of both end boards has five selectable profiles (`src/geometry/profile.ts`): rounded outside (default; flat top with a quarter-round and a bridge rod), and four pointed ones with no rod. A **ridge** is two 45º slopes meeting in the middle of the 1 in. thickness; the **point with an outside slope** is one shallow slope from the outside face (it drops 1/2 in.) up to the inside top edge. Each pointed shape leaves a 1/16 in. flat at the apex as the string seat, and each can add a 45º **hip** on the two short top edges above the frame sides. "Outside" is the face that carries the pins or wire holes. Ends stay 3-1/2 in. tall at the apex, and every pin and wire hole sits below the lowered outside face (tested). Without a rod the wire rests on the apex, so the free length is L + 1 in. minus the flat for a ridge (about 18.94 in.), or L for the one-slope point, and the pitch rises accordingly. The rod, its groove, its Materials row and build step 16 drop out. The meshes are checked against their exact surfaces (`src/geometry/endMesh.test.ts`): vertical rays at hundreds of points per profile must hit the analytic height to within a millionth of an inch, and every mesh must be watertight. Pick the profile in the Model view panel or Settings; the model, grooves, wire paths, step 10, the free length, the pitch and the durability score all follow.
- **Template orientation.** Each template is assumed to be viewed from outside its end face (front: z = x − 4.75 in.; back: mirrored). The layout is symmetric, but the lean of the pin stagger depends on this. Compare the Model's front-end view with Bayer's photos before drilling.
- **Pin and wire assignment.** Each string runs from its groove to the pin whose circle its drawn line touches; the tail hole sits at a fixed offset (−0.099, −0.198 in.) from that pin.
- **Rod geometry** (open items 3 and 4): 1/8 in. rod half-sunk in a groove centred on the 1 in. top edge, so the string free length is L + 1 in.
- **Test stock** comes out at about 20-3/4 in. (the requirements say "about 20"), because the saw kerf is counted.

## Not built yet

The app serves a single prototype by design (the builds setting and CFG-7 are dropped). STP-9 (step timers; waiting times are shown as durations), EXP-7 (staged explode), and the printable 1:1 drilling template.

## Deploying

The live site is GitHub Pages for `bobbygenalo/bobbygenalo.github.io`, which publishes its **`website-2024`** branch. The app lives there as a `chitarra/` folder holding the contents of `dist/`:

```bash
npm run build
# in a clone of bobbygenalo.github.io, on branch website-2024:
rm -rf chitarra && mkdir chitarra && cp -R /path/to/chitarra/dist/. chitarra/
git add chitarra && git commit -m "Update chitarra" && git push origin website-2024
```

The build uses relative URLs, so it works from any sub-path, and the service worker scopes itself to its own folder.
