# Wheel options

Make four original late-1990s sport rim options for the Tsuru and Kaido. Leave their complete tyres, fixed calipers, brake discs and track widths in place. A compact GLB with one copy of each design supplies each player's four spindles. Keep the machined, bolted or rolled edges readable on the garage camera and visually distinct at driving distance. Use the existing hero-car lighting and compare in daylight and at night.

Each wheel uses its centre at the stock spindle origin, +X outward, Y up, −Z forward. The two tyres have 207 and 215 mm bead radii. The larger caliper extends to radius 191.8 mm and the outer spring to X=62.5 mm. Allow for the swept profile throughout a full revolution. Preserve the original 316 mm rolling radius. Use real open windows, softly chamfered castings, separate lug hardware, rolled inner/outer lips and a fitted valve on each. Aim for less than 9,000 triangles and up to seven finished surfaces per rim. Studio cameras, trials and validation stay outside the game assets.

## Observations

The [JDM Parts mesh rim](https://www.jdm-parts.co.nz/product/auto-strada-mesh-step-lip-3-piece-15x6-5j-15-15x7j-8-4x114-3-cb73-x4/) shows a slim web, a bright turned shoulder and recessed split-face hardware. The [Compomotive example](https://www.comp.co.uk/products/product.asp?item=mo1673-28-156) shows the way broad motorsport spokes blend through large radii into both the dish and the rim. An [oblique view of a split fork wheel](https://baanvelgen.com/products/brixton-pf5-ultrasport) shows a narrow edge highlight and a low centre. These informed the proportions only. Each casting, stamp, cap emblem and finish was constructed in Blender from scratch.

## Rebuild

Run from the project root. Blender 5.3.1 saves an editable bench with separate components, then combines the game meshes by spindle and material. The exporter runs the same two-sided 64-ray cavity bake as the cars. Each spindle occludes itself independently. The game uses the spin nodes from the original car and discards the bench spacing.

```powershell
blender -b --factory-startup --disable-autoexec -t 5 --python-exit-code 1 -P art/wheels/wheels.py
bun art/wheels/check.ts
blender -b --factory-startup --disable-autoexec -t 6 --python-exit-code 1 -P art/wheels/review.py -- public/models/wheels.glb bench front hero back left right top Raika-detail
$env:FIT_CAR = 'tsuru'
blender -b --factory-startup --disable-autoexec -t 6 --python-exit-code 1 -P art/wheels/review.py -- public/models/wheels.glb fitted Kiri-side Kumo-side Shiro-side Raika-side
Remove-Item Env:FIT_CAR
```

Set `FIT_CAR` to `kaido` for the other car. The CPU review images go into `.qa/tsuru/rims/`. Append `-- --proof trial` to the build command for an unbaked trial in that directory. This preserves the shipped files.

## Fit and validation

| Rim | Construction | Triangles | Batches | Kaido clearance | Tsuru clearance |
| --- | --- | ---: | ---: | ---: | ---: |
| Kiri Step | Five swept blades, stepped lip, gold lugs | 7,826 | 7 | 5.91 mm | 11.91 mm |
| Kumo Mesh | Open diamond lattice and 24 bolted seats | 8,896 | 6 | 5.90 mm | 11.90 mm |
| Shiro Six | Broad white spokes, blue centre and paired red marks | 7,612 | 7 | 5.75 mm | 11.75 mm |
| Raika Y | Angled forks with bright inner cuts | 8,810 | 6 | 5.59 mm | 11.59 mm |

Clearances are conservative lower bounds to fixed brake hardware, rounded to 0.01 mm. The check sweeps every triangle through a full turn around the spindle, including closest points within edges. It also checks the separate rotor envelope, both tyre seats, open vents, raised spoke lettering, the original rolling radius, every paint and rim selection, and restoration of factory meshes.

Blender Agent Studio inspected the editable bench and a fresh GLB import. Both contain 33,144 triangles and 12 materials. The 192 native mesh objects export to 26 game meshes in 828,388 bytes. Neither inspection found missing materials, invalid or isolated vertices, zero-length edges or degenerate faces. The two-sided surfaces and raised stamps include intentional open boundaries.

The first trial had bulky lug seats. The revised casting uses a flatter pad and rounded counterbores. A close view exposed a partially obscured letter on the split forging. The final stamp follows the actual tessellation by projection. Both cars were reviewed in daylight and the dark and gold wheels were also inspected at night. The graphite finish has low contrast in an unlit garage.
