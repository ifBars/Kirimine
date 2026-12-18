[![Watch TOUGE: Kirimine Pass - Official Trailer](art/trailer/One-More.jpg)](https://ifbars.github.io/Kirimine/trailer/)

**[▶ Watch the official trailer](https://ifbars.github.io/Kirimine/trailer/)** · **[Play in your browser](https://ifbars.github.io/Kirimine/)** · [Download the offline game](https://ifbars.github.io/Kirimine/Kirimine.zip)

# Tōge · Kirimine Pass

Two right-hand-drive coupés. A 2.875 km descent through a mountain forest. Five ways down.

Open the game in a browser with WebGL 2 and hardware acceleration. The first load prepares the shaders, trees and reflections. Press **Enter**, then **W** to pull away. **T** on the main menu jumps straight to hairpin practice. On phones, turn the screen sideways and try **Settings → Graphics → Use Lite preset**.

To play offline, unzip the download and open `Touge.html` in your browser.

[English subtitles](art/trailer/One-More.en.srt) · [How the trailer was made](tools/trailer/README.md) · [Art and performance checks](art/work_state.md)

## Screenshots

[Kaido RZ](art/showcase/Kaido-RZ.png) · [Tsuru ZX](art/showcase/Tsuru-ZX.png) · [Inside the Kaido](art/showcase/Driver.png) · [Rain in the Tsuru](art/showcase/Windscreen.png) · [Night mist](art/showcase/Night-mist.png)

## Driving

| Action | Keyboard | Standard controller |
| --- | --- | --- |
| Accelerate | W / ↑ | RT |
| Brake, then reverse when stopped | S / ↓ | LT |
| Steer | A D / ← → | Left stick or D-pad |
| Handbrake | Space | X or A |
| Cycle camera | C | Y |
| Recover, +3 s in a full run | R | LB |
| Photo mode | P | RB |
| Pause | Esc | Menu |
| Garage or settings tabs | Q / E | LB / RB |

The right stick looks around. Touch pedals and steering buttons can be enabled in Settings. **U** changes speed units, **L** switches daylight and night, **V** cycles the weather, **H** hides the instruments and **M** toggles sound.

**Fullscreen** is available from the top-right corners icon on the main menu and during a run, from the pause menu, or with **F**. Tap again to exit. On iPhones without browser fullscreen, open the game in Safari, use **Share → Add to Home Screen** and launch it from the new icon.

**Learn one bend.** Press T, hold W and follow the approach cue. When the arrow calls for the turn, steer into it and tap Space for about a sixth of a second. Keep the throttle open to carry the slide, then release the steering on the exit cue. R repeats the bend and N advances to the next of four. The cues follow your speed. They never steer the car. On a full descent, brake before the tight turns.

**Turn around.** Start near the right-hand edge of a straight. Hold W+A until the nose has swung about 45°. Hold S+D through the stop and reverse until the car has turned about 100° in total. Switch back to W+A and let go of A just before you face uphill. Swap left and right when starting on the opposite edge. Short steering inputs at speed are filtered separately from parking manoeuvres.

## Events and records

Use ← and → on the main menu to select an event.

- **Time attack** runs against the clock. A completed fastest run provides a ghost on the next attempt.
- **Drift run** awards points for new ground covered sideways above 8 m/s, starting at about 11.5° of slip. Link changes of direction for up to 5×. Straighten for 1.25 seconds to bank a chain. A hard impact costs the active chain.
- **Club duel** and **Pro duel** pit you against a non-contact rival using the same vehicle simulation. The rival looks ahead for grade, banking and curvature and keeps its factory setup.
- **Hairpin practice** records each section separately and reports the slide, exit speed and wall contacts.

**G** opens the garage. The Kaido RZ and Tsuru ZX have different bodies, cabins, instruments and engine voices. They share a stock handling baseline. Each remembers its own paint, finish, livery, aero kit, wheel set, rim and caliper colours, parts and tuning. The ECU, turbo, tyres, brakes and weight stages affect driving. Fine-tune final drive, front and rear pressures, brake bias and suspension. Shorter gearing increases wheel torque and brings the next shift sooner.

Records are divided into **stock** and **modified** classes. Cosmetic changes keep the stock classification. Personal bests, settings and builds use local browser storage. A different browser, site address or file location can have separate saves. If storage is unavailable, keep the page open for the current session.

## Views, sound and weather

- Cycle through chase, far chase, hood, driver and bumper. Settings has **Driving**, **Camera**, **Graphics** and **Sound** tabs. Start with Progressive steering. Relaxed softens initial response and Direct makes it faster.
- Try **After rain** late in the afternoon for puddles and sunlit spray. In **Rain** at night, the driver view shows moving wipers, instruments, traffic in the mirror and light on the glass. **Valley mist** shortens the view down the mountain. Weather changes the scene and audio. Tyre grip stays consistent across presets.
- The Tsuru's headlight covers open for darkness, rain, mist and the covered road. A tuned engine can briefly light the tailpipe and pavement on a high-rev lift. The effect shares its trigger with the exhaust sound.
- **P** freezes a shot. Drag to orbit, use the wheel to zoom and tap the subject to focus. Open the aperture to soften the background. R reframes and Enter saves a PNG. Temporary lighting and weather changes in photo mode are restored on exit. Use the replay after a run to change cameras with C, play or pause with Space and seek five seconds with the arrow keys. From Trackside, two presses of C select Tracking.
- **Lite** is the default for new touch players. Choose **Settings → Graphics → Use Lite preset** on any device to reduce distant detail and disable dynamic shadows, live reflections, mirrors, ground cover, particles, bloom, motion blur and anti-aliasing. Try 40% or 35% render scale if 50% is still slow. You can restore individual effects in Graphics.
- **Limit to 30 FPS** is optional and stays independent of the preset. It reduces GPU demand on long runs while input and physics continue on every display tick.
- **Ultra** is the desktop default, with temporal filtering and 4× multisampling. **Cinematic** starts at 150% scale, with higher shadow and reflection detail. For more headroom try Balanced, then reduce resolution or choose Performance. Actual drawing-buffer dimensions appear in Graphics. Extremely large targets are capped for video memory.
- The sound bank is synthesized. RPM controls individual firing intervals. Audio starts on interaction. Sound has separate controls for the engine, tyres, road and wind, rival, impacts, rain and interface.

## Build and check

Use Bun for package management. The browser verification scripts also use Node, Playwright and an installed Chrome browser. The film renderer needs FFmpeg with libx264. The playable file needs none of these tools.

```sh
bun install --frozen-lockfile
bun run dev --port 5187 --strictPort
```

In a second terminal, from this directory, run the relevant checks.

```sh
bun test
bun run check:world
bun run portable
node tools/check-offline.mjs
bun run check:garage
bun run check:controls http://127.0.0.1:5187/
node tools/check-canopy.mjs http://127.0.0.1:5187/
node tools/check-canopy.mjs http://127.0.0.1:5187/ --compact
node tools/cadence.mjs
bun run playtest http://127.0.0.1:5187/ --quality=high --width=1920 --height=1080 --realtime --weather=rain --view=driver --follow
bun run capture http://127.0.0.1:5187/
```

`bun run build` creates the web build in `dist`. `bun run portable` builds that same code and embeds the local assets into `play/Touge.html`. The garage check uses the standalone file. Controls, playtest and capture use a development-only hook in isolated browser profiles. `--quality=high` is the UI's Ultra preset. Add `--uncapped` to measure throughput with frame limiting and GPU vsync disabled in the test browser only. Keep other graphics tests and capture jobs idle when measuring.

The 60 fps drive film uses two 120 Hz simulation ticks per frame, scripted rival runs, a handbrake slide and a separate render of the game's sound mix. The 24 fps [trailer](tools/trailer/README.md) uses the same world and driving simulation with offline supersampling, cinematic camera moves, slow motion and an original score. The [test notes](art/work_state.md) report real-time measurements separately.

## Assets and acknowledgements

- Original vehicle, driver, wheel, roadside and building geometry lives under `art` with its Blender authoring scripts. The runtime uses local GLBs. Road, terrain, trees, small foliage, atmospheric effects and UI are built in this project. No downloaded vehicle or scenery models are included.
- The [tree renderer](src/render/canopy.ts) draws on two independent demonstrations of [strip geometry and depth parallax](https://www.youtube.com/watch?v=fu5HhA6oGco&t=13s) and [instanced impostors](https://www.youtube.com/watch?v=JIMvWMFqFPA&t=72s). It generates the views from the game's own geometry at startup.
- The [reference notes](art/reference_notes.md) credit the five driving videos and sound comparisons. [Strada by Leonxlnx](https://github.com/Leonxlnx/Strada) inspired the presentation and photo mode. [VDrift](https://github.com/VDrift/vdrift), [SuperTuxKart](https://github.com/supertuxkart/stk-code) and [Arcade Car Physics](https://github.com/Saarg/Arcade_Car_Physics) informed steering research.
- [Poly Haven](https://polyhaven.com/) supplied CC0 surfaces and HDRs. The material IDs, processing and packed relief maps are in [materials.ts](tools/materials.ts), [relief.ts](tools/relief.ts) and [dome.ts](tools/dome.ts). The lighting sources are [Sunset Forest](https://polyhaven.com/a/sunset_forest) and [Kloppenheim 06 Pure Sky](https://polyhaven.com/a/kloppenheim_06_puresky).
- [Three.js](https://threejs.org/) provides the WebGL layer. Its MIT notice is included in the web and offline builds. Multi-view tree impostors and their WebGL shaders are local implementations.
- The game sounds and the trailer's score and effects use Earshot Forge. The [game recipes](tools/audio) and [trailer production notes](tools/trailer/README.md) include the sources and the trailer's original synthetic voice performances. No audio from the reference videos is distributed.
