# Tsuru cabin close-up pass

The right-hand-drive pilot should see one softly moulded dashboard leading into a hooded instrument pod, sloping centre stack and tailored door pads. Controls are usable without the wheel obscuring the active bezels. Preserve the 153 mm steering radius, gauges, wipers, mirrors, canopy, hinges and hub frames. Aim for at most 185,000 triangles, 110 mesh nodes, shared wheel buffers, editable Blender 5.3.1 source, compressed native scene and game GLB. The earlier exterior budget applied to the first cockpit.

- Reference views are in `.qa/tsuru-{cabin,cabin-night,int,rev}-old.png`. The demister blades stood above the pad. The large centre boss obscured the dials. Untrimmed floor returns exposed white paint. The door, tunnel and overhead fittings need secondary forms.
- [Toyo Keizai, RX-7 cockpit](https://toyokeizai.net/articles/-/659004?page=2) [photo](https://tk.ismcdn.jp/mwimgs/2/f/1140/img_2f21c40834ac8193a60466dc8616c30a807275.jpg) shows a dark, gently curved dash, paired outlets in a common recess and split glovebox reveal. [Toprank cabin](https://toprankglobal.jp/stockdetail/99828/) [photo](https://toprankglobal.jp/picture/vehicle/99828_13.jpg) shows contrasting rim panels, tapered stalk, rising console and boot folds. These are visual observations of a related period car, seen in perspective. The Tsuru keeps its own packaging, instrument spacing, styling and insignia. No external geometry or imagery enters the model.
- Review the wheel, controls, cabin trim, seat shells and exterior silhouette in fixed CPU views. Re-import the game GLB, check mesh integrity and camera rays, verify driver and wiper tests, and compare in-game interior captures.

## Cabin handoff

The final editable scene has SHA-256 `CC3F56E74F82F29B365BB9DA643251C93A729C028472B5E1FF6F2E4E20EAC10C`. The base GLB before ambient occlusion has SHA-256 `2A11711FE65A0FDBBA65051DB82D8ACBE8D10B9B226F035BC9802ED19F91767F`.

- `.qa/tsuru/cabin1/` exposed intersections at the instrument well. The backplate now fits under the curved lip. `.qa/tsuru/cabin2/` exposed split rail ends and clipped seat cushions. The pillar wraps continuously over the side glass and the fitted pads clear their bolsters. `.qa/tsuru/cabin3/` confirmed the repairs.
- The first in-game cabin close-ups, `.qa/tsuru-*-1.png`, confirmed gauge placement and steering. The visor front panel was made planar and the heater switches raised from behind their lip. `.qa/tsuru/cabin-ao/` shows the completed base GLB. The switch glyphs and both rear harness slots are visible. Full instrument graphics appear in game only.
- Native and fresh GLB Blender Agent Studio inspection passed with 184,412 triangles and zero degenerates in both files. The 1,728 editable meshes merge to 104 exported mesh nodes. Driver, rain and six-pose camera tests passed. Ambient occlusion is applied separately, after the base export.

