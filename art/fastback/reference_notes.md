# Tsuru ZX

The brief is a fictional late-1990s turbocharged, right-hand-drive fastback for the downhill. The model uses the game's wheelbase, tyre radius and instrument pivots. A low nose with raised retractable lamps, a bowed hatch, a ducktail and horizontal rear optics differentiate it from the taller notchback. The main review views are the rear chase angle, front three-quarter, silhouette, top, wheel detail and driver seat. The wheels need to sit on the road, the arch lips must clear the tyres and the roof and fascia need continuous highlights. The bodywork is open under trim and inside wheel tubs.

Visual references come from the user-supplied videos. The videos are not assets in the export.

- [Gunsai 2025](https://www.youtube.com/watch?v=S0vJpM4ncCg) at the opening, the elevated side shot shows the upper door edge flowing into a strongly bowed rear glass reveal. The next rear angle shows narrow, bright lamp groups and much darker glass. The paddock shot around the second minute shows a slim front air dam, small tyre clearance and deep shadow under the wheel arch.
- [Gunsai 2026](https://www.youtube.com/watch?v=W_iUNsFNJcQ) shows the spread of light across a low bonnet and the reflective edge at the top of the rear quarter. Tyre sidewalls are visibly deep enough to separate the metal rim from the arch.
- [Mountain compilation](https://www.youtube.com/watch?v=RHQMl7SLp8s) includes low rear chase and side views. The roof is short relative to the bonnet and rear glass combined. The narrow waist under the curved shoulder makes both wheel arches read as larger than the door.

These are qualitative proportions from different cars and focal lengths. The vehicle design, proportions, optics, cockpit and markings are original. No logos, liveries, models, bitmaps or sound were imported.

## Build contract

Run `blender --background --factory-startup --python-exit-code 1 -P art/fastback/tsuru.py` at the project root. The source uses the project’s geometric helper module in `art/meshkit.py`. The native scene preserves semantic parts and bevels. The Y-up game export batches rigid parts per pivot and material. The initial car targeted 100,000 to 165,000 triangles. The close-up cabin pass brings the budget to 185,000 triangles, around a hundred mesh nodes and a roughly 4.5 m length. The driver camera is near (0.36, 1.11, 0.19) in game space. The cockpit dials, steering wheel and all four hubs and rims are independently articulated by the runtime.

Use `-- --study` for silhouette studies, or `-- --proof example` for a full isolated candidate under `.qa/tsuru`. Review silhouette, body reflections, seams, each light signature, wheel and cockpit before checking fresh GLB import and native topology.

## Model and review

The nose, greenhouse, door shoulders and arches follow a common network of longitudinal sections in `form.py`. The raised headlamps are fixed in their open position. Every lens, grille, dial and number plate mark is geometry. Paint and lamp adjustments use the same named materials as the other car. The four wheels share local mesh data in the GLB, with individual steering, brake and rotation transforms.

The review passes corrected a protruding intercooler, a gap in the lower bumper returns, the depth of the wheel tubs, mirror housing intersections, tyre lettering and cockpit visibility. Fresh Blender 5.3.1 imports of the completed cabin preserve 184,412 triangles in the assembled car. The export has 104 mesh nodes, 29 materials and 15 pivots. The 4.584 m length includes both the splitter and exhaust. Width including mirrors is 2.180 m, height is 1.263 m and wheelbase is 2.585 m.

Blender Agent Studio checked the native and exported versions with matching front, rear, left, right, top and elevated views. Both passed inspection with the wheels at ground level and no degenerate faces or zero-length edges. Open boundaries on separate sheet surfaces and trim remain intentional. A Three.js load and clone check exercised the steering, wheel and instrument transforms. Rays through the central road view were clear at rest and in six additional steering and suspension poses. Physical clearance at extreme suspension travel remains unverified.

The updated cabin uses millimetre sections in `coach.py` for the apertures, punched spokes, curved pads and control panel. `helm.py` keeps the 153 mm grip line. `dashboard.py` leaves the front 9 mm over the stock gauges free for the game's high-resolution instruments. `interior.py` contains the padded seats, door cards, tunnel and roof lining. `review.py` uses isolated CPU renders to check the reimported game mesh from the driver's eye, across the cockpit, behind the wheel and toward the seats. The Blender file intentionally contains the base instrument geometry. The game supplies active labels, animated gauges, the driver, camera mirrors and dynamic wipers. The model export precedes the shared ambient occlusion bake.
