# Driver detail pass

## Working constraints

Keep the seated adult in a closed helmet, with a readable silhouette through a dark side window and a believable close first-person view of both wrists. Preserve seat, wheel, radio and gauge clearances on both cars. Both wheels keep their existing rotation pivots and gain different moulded leather thumb rests, spoke shapes and cross sections. The new maximum steering input is ±0.825 rad at the road wheels. The rim turns through ±8.0025 rad.

## Verification

The first finger fit caught the palm on the thickened rim. A small increase in knuckle clearance fixed the contact. The first dynamic steering sweep also showed the hand advance oscillating when unwinding from full lock. The return now takes the remaining arm travel into account.

- Blender Agent Studio passed both the editable scene and the reimported GLB at 75,102 triangles, with no isolated vertices, degenerate faces or missing materials. The export uses 9 meshes and 6 materials. Stitched inserts, trim and piping have open edges.
- Four pairs of surface samples per wrist were checked across six poses on each car in the source and export. All stayed within the 4 mm cuff allowance. The largest measured separation was 3.902 mm.
- The automated tests in [check.ts](check.ts) and [clearance.py](clearance.py) found no glove-to-wheel triangle intersections in 1,830 sampled hand poses per car. Minimum spacing between grip pivots was 232 mm on the Kaido and 219 mm on the Tsuru. All 120 central sightline rays per car were clear.
- Reviewed the actual daylight, night, steering and side-window captures from both cars. The night pass prompted a reduction in reflected glare on the gloves. The stills establish appearance at sampled poses. They do not measure frame rate or continuous motion.

The editable build, test commands, steering conventions and photographic references are recorded in [reference_notes.md](reference_notes.md).
