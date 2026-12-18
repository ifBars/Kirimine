# Kirimine Pass environment models

The production assets are `art/landmarks/landmarks.blend` and `public/models/landmarks.glb`. The Blender file contains 107 editable mesh objects with five original images packed inside. The GLB combines rigid components into 25 surface batches across three independent roots. There are no cameras, lights or animation tracks in either file.

All dimensions use metres in the game’s Y-up coordinate system. Each site faces +Z with street level at Y = 0. The three root offsets in the inspection layout are −11, 0 and +8 metres on X. The game loader removes those offsets. Negative Y values are buried foundations.

| Root | Local X | Local Y | Local Z | Triangles | Batches |
| --- | --- | --- | --- | ---: | ---: |
| Kiosk | −5.3656 to 5.3656 | −0.1346 to 4.4345 | −6.2808 to −0.0350 | 38,572 | 11 |
| Shrine | −2.5750 to 2.5750 | −0.1003 to 4.8295 | −9.2910 to −0.0605 | 38,314 | 7 |
| Shelter | −2.4416 to 2.3150 | −0.1060 to 2.4819 | −2.2703 to −0.0640 | 10,332 | 7 |

## Rebuild from the repository root

Use Python with NumPy and Pillow for the procedural artwork. Blender 5.3.1 was used for authoring, baking, glTF export and verification. Rebuilding overwrites the two production assets.

```powershell
python art/landmarks/paint.py
blender --background --factory-startup --python-exit-code 1 -P art/landmarks/build.py
blender --background --factory-startup --python-exit-code 1 -P art/landmarks/review.py -- final tea cash gate stop
```

For a lighter preview, add `-- --quick` to the build command and replace `final` with `quick` in the review command. A preview skips the ambient visibility bake and mesh packing, and writes only to `.qa/landmarks`. Additional review cameras include `shop detail door service approach altar hall lantern shelter bus seat`. The game’s forest HDR lights the review scene. It is excluded from both assets.

- `paint.py` draws the Japanese signs, packaging, payment instructions, timetable, metals, wood and masonry from original paths and seeded fields. No font files or photographic pixels are used.
- `tea.py` and `wayside.py` author the buildings and objects in local space. See [reference notes](reference_notes.md) for proportion studies.
- `model.py` defines the construction primitives, surface projection, atlas mapping and corner colour bake. `build.py` saves the semantic groups before batching them for the game.
- `pack.py` uses the glTF KHR_mesh_quantization extension with a common grid for adjacent materials. Maximum per-axis position rounding is 0.084 mm. The GLB is 6,806,428 bytes, down from 8,880,288 bytes before packing.

## Verification

Blender Agent Studio independently read the Blender file and the reimported GLB. Both passed its geometry gate with 87,218 triangles and 11 materials, with zero missing assignments, invalid vertices, isolated vertices, degenerate faces, wire edges or zero-length edges. Disconnected pieces and open boundaries are expected on signage, folded sheet panels, foliage, the glazing and split texture coordinates. These meshes are designed for rendering.

The first assembly check found a 6.5 mm gap between the seat supports and their footing. The revised feet overlap the plinth and support rails join the moulded seats. The rear apron also extends under both service units. The final assembly report found no definite bounding-box gaps in 24 intended joins. Five foundation warnings refer to the deliberate burial below street level. The six standard views and the road-level close cameras provide the visual check for those placements.

Three’s GLTFLoader decoded the packed buffers in Bun, checking all normals, root bounds and triangle counts. This check used a placeholder for browser image decoding. Blender independently decoded the packed images during the Cycles renders.
