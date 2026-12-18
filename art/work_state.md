# Kirimine Pass · validation notes

Windows, 17 December 2026. The standalone package contains 59 embedded assets in 44,205,919 bytes. Its SHA-256 is `13C4E5029AF002B60A00687A1D6C37810CBAF987B02F7773DB8826DF015B67FC`. After unpacking, all 47,921,983 bytes of the sounds, models and surface maps matched the source assets and the web build. The embedded JavaScript, CSS and Three.js licence also matched the web build.

## Driving the packaged game

[check-offline.mjs](../tools/check-offline.mjs) opens the local file with networking disabled in an isolated Chrome profile. It presses the actual keyboard controls, follows the HUD prompts with a short delay, holds the throttle throughout and reads the result screen. It has no access to the development test hook. All four runs returned **Clean drift**. The test continued into Tracking replay, switched weather and lights and returned to the menu.

| Practice | Speed in → out | Sliding | Peak angle | Score | Contacts |
| --- | --- | --- | --- | --- | --- |
| 159° right | 37 → 51 mph | 4.30 s | 42° | 550 | 0 |
| 144° left | 35 → 48 mph | 3.54 s | 42° | 374 | 0 |
| 132° left | 36 → 46 mph | 3.38 s | 42° | 378 | 0 |
| 176° right | 33 → 46 mph | 4.70 s | 43° | 542 | 0 |

The turnaround film uses full keyboard inputs on the straight at 2,800 m. The steering changes at 45° and 99°, then centres at 173°. The car finishes facing 179.36° from its original heading, after one reverse leg and no impacts. Peak speed is 7.36 mph. The same input sequence is covered by the [manoeuvre tests](../tests/maneuvers.test.ts).

[check-garage.mjs](../tools/check-garage.mjs) saved independent builds, reloaded, verified cosmetics and tuning, checked the four garage tabs at eight viewport sizes, restored stock, modified the engine and drove from the grid. [check-controls.mjs](../tools/check-controls.mjs) tested keyboard events, two simultaneous touch contacts, simulated standard gamepad inputs, recovery, pause interlocks, lamp travel and a PNG download. Physical controller feel, vibration and mobile GPU performance remain unverified.

## Forest detail and performance

The silent comparison pairs the previous and updated renderers. The first shot holds the scale of seven tree varieties in a test row while the camera moves from 225 to 63 m. The counter gives the perpendicular distance to the row. Each tree crosses its own distance threshold. From 10.83 seconds the camera follows the road through the woods using a long lens, then switches to the normal hood view at 15.23 seconds. The first two shots play at half speed. Both versions use the same camera positions, wind clock and Ultra settings.

The [renderer](../src/render/canopy.ts) captures 66 directions for each variety from the same geometry that appears at the end of the transition. The three surrounding views contribute colour, material, normal and depth information. The main view uses eight tapered strips and writes the reconstructed depth. A single quad per tree in the lower resolution reflections saves work, with approximate depth ordering when crowns overlap. Weather, wind and time of day are evaluated in the game. The two forms share [foliage lighting](../src/render/leaf-light.ts) and complementary pixel tests during the changeover, which runs from about 101 to 70 m on Ultra.

The [coverage check](../tools/check-canopy.mjs) measures how much of the image each group covers compared with the equivalent mesh. These are desktop results at four samples per pixel across six rotations and five elevations. Mean absolute error measures the average size of each difference so a thinner and a thicker view cannot cancel each other out.

| Range | Cedar area vs mesh | Cedar mean absolute error | Maple area vs mesh | Maple mean absolute error |
| --- | ---: | ---: | ---: | ---: |
| 89 m | 99.8% | 2.7% | 100.5% | 2.3% |
| 135 m | 103.7% | 3.9% | 98.8% | 1.6% |
| 220 m | 101.2% | 3.8% | 99.8% | 2.8% |
| 310 m | 101.6% | 5.3% | 102.0% | 3.5% |

Similar areas can still have different outlines. In the level 89 m reference view the sum of the absolute pixel differences for the cedars fell from 90% to 29% of mesh coverage. At 220 m the mean difference across all views was 34%. Fine branches can still change shape under magnification. In a separate moving test, the largest change in coverage across a half-metre step through the blend was 1.1% of the preceding row. Both atlas sizes passed, including a separate 89 m test without MSAA. The compact path ran on a desktop GPU using touch emulation.

On the same RTX 3060 Ti, each timing below averages eight groups of 70 frames. The four sections start at 0, 480, 1,170 and 2,080 m, each run twice. The camera advances 0.43 m per frame. A GPU readback brackets each batch in uncapped headless Chrome at a 1,920 × 1,080 viewport, using each preset's render scale. These timings include drawing the full scene and exclude startup and frame presentation.

| Preset | Previous mean | Updated mean |
| --- | ---: | ---: |
| Performance | 2.73 ms | 2.70 ms |
| Balanced | 4.20 ms | 4.61 ms |
| Ultra | 6.27 ms | 6.80 ms |
| Cinematic | 15.10 ms | 15.56 ms |

The first atlas bake took 292 ms including shader compilation, up from 281 ms. The two mipmapped RGBA8 textures and D16 depth storage occupy approximately 154 MiB on desktop and 39 MiB on compact settings, previously about 128 and 44 MiB respectively. Driver allocations can differ. The four tree programs stayed compiled through the quality, weather and view switches.

The full 2,875 m descent in daylight rain averaged **78.53 fps** on the updated build, using the 1080p Ultra driver view in uncapped headless Chrome on the same RTX 3060 Ti. The median interval was 12.0 ms, the 95th percentile was 18.5 ms and the 99th was 24.3 ms. Of 10,854 intervals, 92 exceeded 25 ms. This run included a Pro rival, three cockpit mirrors, wet roads, windshield rain and operating wipers. It finished in 138.20 seconds without contact. The replay, photo and ghost checks passed with no WebGL errors. The earlier run in the same configuration averaged 90.80 fps. The difference between sessions includes any variation in machine load, unlike the back-to-back render tests above.

## Earlier frame pacing tests

Recorded with headless Chrome through ANGLE / Direct3D 11 on an NVIDIA GeForce RTX 3060 Ti. The drawing buffer was 1,920 × 1,080 with **Ultra**, the desktop default. In rain the scripted driver ran the same 2,875 m descent as the Pro rival, following slightly behind. Both rain tests include reflections, the second car, operating wipers, a wet windscreen, three cockpit mirrors and spray. Measurements exclude asset preparation, the grid and video capture.

| Test | Average FPS | Median frame | 95th percentile | 99th percentile | Frames over 25 ms |
| --- | --- | --- | --- | --- | --- |
| Clear, chase view, day, browser paced | 56.57 | 17.7 ms | 18.2 ms | 18.5 ms | 1 / 7,774 |
| Rain, driver view, night, browser paced | 56.64 | 17.6 ms | 18.2 ms | 18.6 ms | 2 / 7,827 |
| Rain, driver view, day, uncapped | 90.80 | 10.2 ms | 17.1 ms | 21.1 ms | 24 / 12,550 |

Uncapped runs turn off the frame limiter and GPU vsync in the test process. The longest interval in that run was 78.2 ms. The average measures available throughput. A browser's presentation schedule, GPU, resolution, drivers and other workloads can change the result. For comparison, the [empty WebGL canvas](../tools/cadence.mjs) averaged 56.63 animation callbacks per second over 304 measured intervals in the same session.

[playtest.mjs](../tools/playtest.mjs) samples the clock at the start of each driving update. It also verifies completion, the pace car gap when following, wall contacts, replay timing, camera changes, photos, a stored ghost and WebGL status. The daylight chase run finished ahead of Club in 137.435 seconds. Both rain runs finished behind Pro in 138.200 seconds. Across all three runs there were no wall contacts or reported WebGL errors. The drive film separately advances two physics ticks per output frame, so it should never be used as a performance measurement.

The drive film contains twelve driving segments, 3,600 frames in 60 seconds with 48 kHz stereo audio. All consecutive frame timestamps were 16.666–16.667 ms apart. The last shot ends before the timing beam. Earshot measured −18.4 LUFS integrated, −3.8 dBTP and zero clipped samples on the decoded AAC track.

The [daylight wall view](showcase/Kirimine.png) revisits the retaining wall at 386 m. [Night mist](showcase/Night-mist.png) shows lamp scattering and cable silhouettes. The two cabin studies show [the Kaido on a dry road](showcase/Driver.png) and [the Tsuru in rain](showcase/Windscreen.png). The stills use staged in-game camera positions and the Cinematic preset at 150% internal scale. Their output is 1,920 × 1,080.

## Geometry, materials and lighting

The Blender 5.3.1 sources use metres. In the exported Y-up GLBs the nose points down negative Z. The body, wheel hubs, steering, instruments and retractable lamps have independent pivots. Blender Agent Studio was used for asset inspection. See the [driver](driver/work_state.md), [Tsuru](fastback/work_state.md) and [source video](reference_notes.md) notes for the detailed work.

- The GPU depth pass batches opaque geometry with a common pivot. [Depth checks](../tests/depth.test.ts) compare every indexed vertex at each pivot against the original opaque mesh stream. They also cover wheel swaps, disposal and player versus opponent layers.
- Both cabins passed 120 central sightline rays each. Maximum front-glass fitting errors were 0.117 mm for the Kaido and 0.204 mm for the Tsuru. All four aftermarket wheel designs cleared the brakes by at least 5.59 mm. The [lamp test](popup/check.ts) preserves 5,212 triangles in the moving assembly and verifies motion, shadow parenting, ghost poses and weather transitions.
- The world check inspected 17,246 trees, 7,929 wire segments and 290 roadside fixtures. The closest tested crown to a wire in the same height band was 1.657 m away. The minimum sampled terrain separation was 0.265 m at the pavement and gutter and 0.947 m at retaining walls. The covered road had at least 4.81 m of headroom. These are sampled clearances and conservative geometry checks.
- The silver grass sweep checked 139,138 vertex positions. Three fabric installations passed 19,200 poses. Wind and leaf tests cover branches, weather-dependent lift, passing cars, slides, banked landings, repeated pickup and interception by a roof.
- Visual checks included the two marked wall locations, the dashboard and front wings, headlights at rest, partway through travel and raised, braking and reverse lamps, exhaust pulses, weather, the open-sided gallery, the finish tunnel, foliage, cables and road reflections. The tunnel shader now measures the outdoor path in front of the bore. The mist filter preserves partial coverage of thin utility lines.

## Sound and reproducibility

The playable HTML uses the original Earshot Forge bank. Pass `--capture` to the offline check to save the first practice run's output bus as `.qa/portable/run.webm`. The 9.66-second test capture measured −19.9 LUFS integrated and −10.4 dBTP in Earshot. Recognition identified a revving vehicle, with a tonal buzz among the alternate readings. This is a synthesized engine. Listening preferences and driving feel still need human feedback.

The One More trailer is an offline 24 fps render. The [production notes](../tools/trailer/README.md) cover the camera work, English voices, race telemetry, original Earshot soundtrack and export process. The 4K and HD files each passed a 1,560-frame software decode. Both measure −14.6 LUFS integrated. True peak reached −1.4 dBTP in 4K and −1.5 dBTP in HD. The decoded English dialogue matched all seven lines in the script. All 471 decoded pictures in the hairpin excerpt and 588 in the finish and ending matched the same section of the HD film exactly. The game includes a final adjustment to distant crown opacity made after the film was captured.

The [build instructions](../README.md#build-and-check) include the reproducible checks. Bun reported 215 passing tests across 18 files. TypeScript, the world checks, the Vite build and standalone packing completed. Vite warns about the size of the single JavaScript bundle, which the offline packer embeds into the HTML.
