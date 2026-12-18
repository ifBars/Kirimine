# Kirimine roadside study

All models, lettering, emblems, markings and pictograms are authored here. The web renderer also uses the scene's existing Poly Haven forest HDR for the reflection in the convex mirrors. No photo, font file, mesh, or trademark was imported.

## Visual references

- The five supplied clips informed the height of the guardrails, spacing of lit and dark stretches, patches of rusty colour at the road edge and the need for signs to be recognisable across a bend.
- [Shinei Bussan](https://www.shinei-bussan.com/products/6821/) shows [two mirror types](https://www.shinei-bussan.com/wp-content/uploads/cdfc40c190327ad8d8e45598c96dcfdb.jpg) and the [relationship between mast, fascia and warning strip](https://www.shinei-bussan.com/wp-content/uploads/2faa6edc3ec2663fe4e4ed52842477dd.jpg). A round mirror has a shallow upper visor with a longer projection at the crown. The narrow white strip below is separate from the orange mast. Keep the mirror above the car's roof and catch the sun on the thin lip.
- [Japanese ministry of transport sign guide](https://www.mlit.go.jp/road/sign/sign/annai/direction-sign.htm) illustrates [Japanese names above romanization](https://www.mlit.go.jp/road/sign/sign/annai/direction_sign/sign1-1.png) and [an isolated numeral on blue](https://www.mlit.go.jp/road/sign/sign/annai/direction_sign/sign1-3.png). Use a hexagonal prefectural shield, a pointing arrow, two lines of original lettering on blue and white inset rules. No copied artwork.
- [Federation of Electric Power Companies of Japan, 2024](https://www.fepc.or.jp/pr/news/sonota/__icsFiles/afieldfile/2024/10/30/oshirase_20241031.pdf#page=2) includes a photo of the slender tapered mast, two levels of porcelain pins above the transformer can, side hooks, cable clamps, and lower black wires. The off-axis photo does not establish exact dimensions. The game has simplified, fictional equipment.
- [Japan Ring’s wall-mounted rockfall fence](https://www.japan-ring.net/method/txi/) and [Tokyo Rope’s installation diagrams](https://isabou.net/sponsor/tokyorope/pdf/sekisetsu_rf.pdf#page=5) informed the steel uprights, anchoring plates, fine diamond mesh, cable fixings and end bracing. The game uses an original simplified assembly.

## Working brief

Place at fixed road stations in metres, using +Y up and +Z toward the approaching driver. Preserve lane clearance. Check shadows and the backs as well as the viewer-facing material. Verify the sign orientation from the approach, hoods, stem fasteners, wire attachment centres, light centres, post sockets, and profile in a fresh export. Keep post collars below the road bed to accommodate the bank.

The driver needs the curve symbol, reflective chevrons and speed number on approach. The overhead boards identify 霧峰峠 (Kirimine Pass) and 山場 (Yamaba), framed by Route 38 shields. The 38 shield is a local identity mark. Small inspection stamps and the mirror's vertical 注意 are close-view details. None are interactive navigation. The letter outlines and brush paths are the author's own.

## Rebuilding the set

Run these from the project root with Python, Pillow, NumPy, Blender and Bun available. The Blender script replaces the native assembly and the game export. Preserve any hand edits before rebuilding.

```sh
python art/roadside/plates.py
blender --background --factory-startup --python-exit-code 1 --python art/roadside/roadside.py
bun art/roadside/check.ts
```

The atlas proof and layout trials go in `.qa/roadside`. The atlas is packed into the blend file and GLB. The editable model keeps the named parts separate. The game export combines parts that share a finish, including disconnected fasteners and open surfaces for the printed films and glass.

The check loads the GLB through the game's fixture builder and compares the direction of each sign on the road with the current survey. It also samples the cables against the road. It skips JPEG decoding and cannot judge the readability of the artwork. Inspect the menu mirror, the approach to 305 m, the first hairpin, the night mirror at 1,122 m and the approach to 2,517 m after changes.

The convex mirror shader uses the local road plane, analytic car silhouette, nearby lights and the shared forest panorama. It avoids a second scene render, so distant bends, buildings and other vehicles do not appear in the mirror.

## Gallery and rockfall netting

The gallery section has a single elevated cable span. Crossings use a lengthened section of the plain concrete pole below the hardware. Keep the extra height in the fixture loader and the cable endpoints in sync. The last hairpin and speed warnings sit before the entrance.

The Blender file contains a single `NetPost` anchored at the top of the wall. The game shears its base to follow the grade and crossfall of the coping. It builds the two outer cables, the end braces and the sagging panels between posts. The four intermediate ropes and the weave use filtered coverage in the fragment shader. The fence has no collision surface. Its cables and posts cast shadows, and the mesh stays translucent.

Check the spans in `src/render/roadside/survey.ts` again after changing the rocks, trees or wall profile. The side view near 1,600 m shows the cable seats and the weave. The wider views near 1,038 m and 2,625 m show the end braces against the cliff.
