# 山場隧道 • Yamaba Tunnel

The tunnel carries the road out of sight 42 metres beyond the timing line. Thirty-one arch stones frame an inset barrel with twelve construction joints. Two rows of amber lamps recede towards a dark baffle. Bright stud reflectors, white pavement lines and a continuous orange centreline carry the geometry of the approach into the bore.

## References and artwork

The entrance proportions, courses of masonry, mineral staining, angled lamps and small roadside reflectors draw on [a record of Unomisaki Tunnel](https://ameblo.jp/subaru6ss/entry-12834598543.html). The lining joints and the transition from daylight to a dark bore draw on [the Utsunoya tunnel photographs](https://meralu.livedoor.blog/archives/11893560.html). Both were visual references only.

The geometry and the three packed textures are original. `paint.py` draws the four characters on the nameplate from strokes, builds the texture of aged masonry, and generates a second concrete finish for the lining and edge details. The game adds surface detail from the project's Poly Haven maps, the game botany atlas and the pass lighting system. The studio render uses the existing forest HDR.

## Rebuilding

Run from the project root with Python, NumPy, Pillow and Blender 5.3.1.

```powershell
python art/portal/paint.py
blender -b --factory-startup --python-exit-code 1 -P art/portal/portal.py
bun art/portal/verify.ts
blender -b --factory-startup --python-exit-code 1 -P art/portal/review.py -- final finish quarter bore crown
```

Adding `-- --quick` to the model command and changing `final` to `quick` in the review command sends both draft models and renders to `art/portal/.qa`. The editable scene retains 513 individual meshes and their modifiers. The runtime GLB groups them into seven material batches with 23,866 triangles, 42,152 split vertices and three embedded JPEGs. It contains no lights, cameras or animations.

## Road fit and hillside

The local coordinates are +X to the right, +Y up and −Z into the tunnel. The origin sits on the road centreline at `course.length + 42`. The arch has a 10.28 m span, a 2.74 m spring line and a 7.28 m crown. The wing walls flare towards the driver for approximately 10.8 m. The dark baffle stands 44.863 m behind the entrance. The playable course ends before the tunnel.

`buildPortal` fits the finish to the local road grade and bank, then adds the overlying terrain and ground plants in two more batches with 25,312 triangles. The crest spans 30 m with a longer skirt over the valley side. `portalHeight(d, depth)` places mature trees relative to the same road frame as the terrain. Positive depth is measured into the hill. Start the loader after the game has assigned the foliage atlas if the ground plants are desired.

## Validation

Blender Agent Studio inspected both the native scene and an independent import of the production GLB. Neither had degenerate faces, zero-length edges, invalid coordinates or isolated vertices. Its assembly check found no definite bounding-box gaps at 23 intended contacts. The lining, markings and sign use open surfaces, and the foundations intentionally extend below ground. Fresh Cycles views cover the approach, the wall junction, the inscription and the bore.

The Bun check loads the production model through the game loader, replacing only browser image decoding and the surrounding texture inputs. It tests the camera visibility cutoff and checks transformed vertices and normals. Over 623 pavement and ceiling samples at seven offsets, the least headroom was 5.158 m. The overlying terrain cleared the roof in all 609 covered samples. Twenty rays from the finish line reached the dark baffle, and eighteen planting points had ground support. The game views supplied for review showed the approach in daylight and darkness.
