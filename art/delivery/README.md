# Summit tea delivery

The unbranded kei truck lives at the far end of the summit tea house apron. The
[shape studies](reference_notes.md) explain the proportions. All geometry,
lettering, colours and light transport in the GLB are original. No images,
fonts or external 3D assets are embedded.

## Editing and rebuilding

Run these commands from the repository root with Blender on the command path.
The authoring and review tools were tested with Blender 5.3.1 on CPU.

```powershell
blender --background --factory-startup --threads 5 --python-exit-code 1 --python art/delivery/build.py
blender --background --factory-startup --threads 5 --python-exit-code 1 --python art/delivery/validate.py -- --strict
blender --background --factory-startup --threads 5 --python-exit-code 1 --python art/delivery/validate.py -- --glb
blender --background --factory-startup --threads 5 --python-exit-code 1 --python art/delivery/review.py -- hero rear front back left right top bottom nose wheel hardware load gate label
bun art/delivery/check.ts
```

The build regenerates both `art/delivery/delivery.blend` and
`public/models/delivery.glb`. Keep changes in the authoring scripts to
preserve them across rebuilds. The Blender file retains named parts and live
modifiers. Its metre-based coordinates convert to +Y up and +Z forward in the
game, with the driver on the negative X side and ground at Y = 0.

- Start with `cab.py` for the pressed exterior, glass and door openings, then
  `detail.py` for the lamps, bumpers, trim and cabin.
- `chassis.py` builds the suspension, wheel wells, pressed wheels and tyres.
- `bed.py` and `cargo.py` build the drop sides, rack, tarped load, ropes and
  returnable crates. `plate.py` defines the hand-drawn registration and load
  markings.
- `kit.py` uses the project's own `art/meshkit.py` primitives. `publish.py`
  evaluates the modifiers, bakes short-range occlusion into the vertex
  colours, and writes the indexed and quantized GLB.

Use `build.py -- --quick` to produce a lower-sample draft under
`art/delivery/.qa` without replacing the published model. Pass
`review.py -- --quick hero rear` to inspect that draft and
`validate.py -- --draft --strict` to check its source. For a higher resolution
review of the published GLB, run `review.py -- --full hero rear`.
The review script adds lights, camera and floor only in memory.

## Placement and runtime

The compact GLB contains six batches and no camera or lights. Positions have a
uniform 2 m decode scale shared by the model node and the surface shader in
`src/render/delivery.ts`. Keep the six material names, vertex colours and scale
in sync with that module. The single alpha-blended glass batch sits outside
the five sun-shadow batches. A separate procedural contact shadow sits 4 mm
above the level apron. The truck is static scenery with a 188 m range cutoff.

The source checks cover mesh validity, attachment within 1.5 mm and box
clearance below the tarp. The Bun check loads the shipped truck and tea house
through Three.js. It verifies four tyre contacts and measures the truck against
the apron, road, terrain, shop, utility survey and tree envelopes. It also
checks nearby low vegetation and rocks against a 32 cm wind margin and tests
the distance switch. Re-run it after moving the site or adjusting the truck.
