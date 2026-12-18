# Lower body aero

The Street kit follows each car’s bumper, wraps around its side skirts and adds four rear vanes. Circuit adds a wider splitter, adjustable stays, turned endplates, a taller outlet, a rolled wear strip and two additional diffuser fences. Both retain the stock panels, spoiler, exhaust, registration, reflectors, tow eye and wheel hardware.

## Rebuild and review

Run from the repository root after building both stock cars. The model uses the game’s X-right, Y-up, −Z-forward frame. Drafting measurements are in millimetres. Blender and the exported meshes use metres.

```powershell
blender -b --factory-startup --disable-autoexec -t 5 --python-exit-code 1 -P art/aero/aero.py
bun art/aero/check.ts
blender -b --factory-startup --disable-autoexec -t 5 --python-exit-code 1 -P art/aero/review.py -- public/models/aero.glb review kaido stock-front street-front circuit-front circuit-back circuit-lock circuit-lockR circuit-feet circuit-passenger
```

Use `tsuru` in place of `kaido` for the fastback. The review script imports the production GLBs, uses fixed cameras in CPU Cycles and writes its renders under `.qa/aero/review`. For geometry-only drafts, append `-- --proof trial` to the build command. This writes an editable scene and an unbaked GLB to `.qa/aero`.

The four assemblies have separate positions in `aero.blend`. The runtime resets the selected root to the origin and attaches it to the sprung Body. Only the active kit is attached. The original Pearl material supplies the car’s colour, coat and livery. Graphite UVs follow the developed surfaces of the mouldings and repeat over 15 mm. The game generates one 64×64 linear twill map per installed set. Mipmapping preserves the average colour and roughness at distance.

| Assembly | Triangles | Material batches |
| --- | ---: | ---: |
| Kaido Street | 12,708 | 3 |
| Kaido Circuit | 19,900 | 4 |
| Tsuru Street | 12,332 | 3 |
| Tsuru Circuit | 18,368 | 4 |

Each production kit bakes four normalized occlusion channels with 64 rays per face side. It sees the matching lower stock shell and its own geometry. The calibration meshes and review lighting stay out of the export.

## Fit checks

The CPU check verifies closed edge pairs after positional welding, valid normals and UVs, paint sharing, front cooling openings, rear clearance, both carpeted footwells and all wheel options. The wheel test bounds the full steer, spin and camber sweep with the measured sphere of each assembly. Pitch up to ±0.10 rad leaves at least 21.3 mm to the kit.

At full lock the stock carpet originally extended into the wheel wells. Both carpet blanks now end at ±881 mm, past the footwell bulkheads and inside the wheel tubs. The existing factory GLB ambient occlusion, indices, normals and other geometry were retained.

The visual suspension stop uses the lowest points of both shells and kits. It affects the sprung shell only. The tests use seven driving sequences with stock settings and an extreme soft setup, plus 5,043 independent combinations of body attitude and heave. The minimum sampled clearance is 2.2 mm against the local road plane. Kerbs, barriers and sharp bends in the road surface are outside this flat-plane check.
