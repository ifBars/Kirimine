# 霧峰覆道 • Kirimine rockfall gallery

A 48 m gallery crosses the tangent between stations 2058 and 2106. The GLB and Blender file use a level road frame, with +X toward the mountain, +Y up and −Z along the descent. The loader samples the grade and crossfall at every vertex. It keeps the columns upright and the six sodium tubes at the same height above the road throughout the almost four-metre descent.

## Art direction and source

The rhythm of the precast columns, the narrow wet line and the way the shrub layer spills over the coping come from looking at [Tsubakizaka Pass on the former Route 365](https://poseidonttzr.hatenadiary.jp/entry/2021/06/25/153900). The small plaque beneath a projecting roof borrows its proportions from a [Minekata Pass ride report](https://note.com/mah0624/n/n166059b77c8b). Both were visual references only.

All geometry, concrete shuttering, tie marks, rust, fracture fields, foliage, signage and lettering are original. The four characters on the enamel plate read 霧峰覆道. The smaller plate gives the fictional route number, build year and length. The two procedural images are embedded in both models. The game adds the existing concrete and verge surface maps. The review scene uses the same forest HDR as the game.

## Rebuilding

Run from the project root with standard Python, NumPy, Pillow and Blender 5.3.1.

```powershell
python art/gallery/surfaces.py
blender -b --factory-startup --python-exit-code 1 -P art/gallery/gallery.py
bun art/gallery/verify.ts
blender -b --factory-startup --python-exit-code 1 -P art/gallery/review.py -- final entry road pier vines wall side top rear
```

Adding `-- --quick` to the model command and changing `final` to `quick` in the review command keeps the preview in `art/gallery/.qa`. The editable file contains 22 mesh objects grouped by building component and surface. The exporter combines them into five batches with 34,000 triangles and two embedded images. The runtime model contains no cameras or lights.

## Placement and checks

The concrete and foliage extend from station 2057.613 to 2106.387, lateral −6.560 m to +6.433 m and height −1.500 m to +7.558 m. The foundation skirt extends below road level. Low fixtures stay at least 4.7005 m from the road centre. The fixture centres sit at lateral −0.51 m, from station 2062 to 2102 in eight-metre increments.

The Bun check loads the actual GLB through the game loader and tests the road-space transform, clearance of every triangle, side openings, module visibility, lamp placement and caster layers. It substitutes a placeholder for browser image decompression. All twelve left bays were open. Ninety-six uphill rays struck concrete. The lowest result of 288 upward casts at three offsets was 4.8115 m. The conservative vertex bound in the 9.24 m clear width is 4.7345 m.

Blender Agent Studio independently inspected the native scene and a fresh import of the runtime GLB. Both passed geometry checks. A separate assembly check found no definite bounding-box gaps across 15 intended joins. The buried foundations and separate open leaves, sign faces and sheet surfaces account for below-ground and boundary findings. Studio views and Cycles close-ups supplement the in-engine checks.
