# Valley birds

[birds.ts](../../src/render/birds.ts) builds both species from original swept sections and overlapping feather vanes. Each species shares one geometry. Each bird has ten animated transforms for the body, neck, feet, tail and paired three-part wings. There are no runtime imports of art or sound.

The [Hong Kong Bird Watching Society’s Black Kite account](https://avifauna.hkbws.org.hk/species/0180/026100) informed the wrist shape and forked tail. The [Bird Research species sheet](https://www.bird-research.jp/1_shiryo/seitai/crow.pdf) informed the bill, proportions and plumage of the large-billed crows. Both were visual references only.

## Playback

Call the function returned by `buildBirds(rig, course)` with the player’s station in metres and the replay clock in seconds before updating world matrices. Repeated samples hold the same pose. Crows launch at 852.1 m and 854.6 m. A seek into an existing takeoff estimates the crossing time at 80 km/h. Continuous playback interpolates the actual crossing instead.

For a daylight review, check the hood camera at 854–859 m and the ridgelines near 1183 m and 2145 m. The exact silhouettes vary with time.

## Verification

From the repository root, run `bun art/birds/check.ts`. It tests the posed vertices, foot contact against the actual guardrail triangles, course and canopy clearance, replay timing, visibility and triangle budget. The CPU timing includes posing and counting active meshes.

To review the posed meshes in isolation, run both commands below. The seven Blender views use neutral lighting and go into the ignored `art/birds/.qa/` directory.

```sh
bun art/birds/check.ts --proof
blender --background --factory-startup --threads 3 --python-exit-code 1 --python art/birds/proof.py
```
