# One More

[Watch the official trailer](https://ifbars.github.io/Kirimine/trailer/) · [English captions](../../art/trailer/One-More.en.srt)

A driver loses by eight hundredths of a second. The engineer knows where it happened. The next time through that bend, the white Kaido takes the inside as the red Tsuru runs wide.

The film runs 65 seconds at 24 frames per second. Both MP4s use the same 1,560 frames, 48 kHz stereo mix and optional English subtitle track. The HD image is 1920 × 804 and the full image is 3840 × 1608. The [poster](../../art/trailer/One-More.png) is a separate 16∶9 frame rendered with the game camera.

## The last turn

- At 34 seconds the camera enters the gallery behind the Kaido at about 82 km/h. The lights catch the painted brake strips and the tunnel gives way to afternoon sun. The cars keep moving through the lighting change.
- From the tunnel to the hairpin exit, ten angles share one continuous simulation. The shot from the driver's side window shows the red car coming back towards the white car. The front view holds as they draw level. The camera stays on the same side for the close-up of the two bumpers. An overhead shot shows the separation.
- The Kaido moves into the lead about 41.25 seconds in, at roughly 40° of sideslip. The closest approach is about 42.88 seconds in. The conservative plan-view outlines are about 16 cm apart at their closest sampled position. That is a projection of the geometry, with the mirrors, body kit, wheels, travel, pitch and roll included. It is sampled 240 times per simulated second.
- After the turn, the red car closes some of the gap. The Kaido wins by the same eight hundredths it lost at the start. The time comes from the race clock, before slow motion.
- The percussion thins out on the final straight. A sustained string chord follows the cars over the line at 51.69 and 51.79 seconds. The picture cuts to black at 52.25. The exhaust recedes first and the chord rings into the darkness. After a pause the engineer calls the record. The engine idles in the rain, the driver says “Again,” and a one-second flyby leads into the title. The light trail in the wordmark comes from the actual tail lamps in the last shot.

[Performance](performance.mjs) drives the original game simulation with rehearsed inputs. [Timeline](timeline.mjs) specifies the cuts, lenses and time maps. [Clearance](clearance.mjs) checks both models at each step. [Rig](rig.mjs) integrates camera aperture and shutter samples in the game renderer. The film uses offline supersampling, tracking cameras, speed changes, a separate grade and sound mix. Its playback speed is independent of the performance of the [playable game](https://ifbars.github.io/Kirimine/).

## Sound

The [score](score.py) develops a four-note idea over a 120 BPM pulse. Struck and bowed sounds, percussion, bass and brass are synthesized in Earshot Forge. The suspended phrase resolves on the title. There are no stock sound effects, music samples or car recordings.

[Telemetry](telemetry.mjs) compares the shot records with the simulation, then samples each vehicle on the edit clock at 120 Hz. [Foley](foley.py) keeps engine phase continuous through changes of camera. It uses the positions of the cars and microphones to change propagation delay, pitch and stereo position. [Contact](contact.py) supplies the road, wipers, rain and mechanical details. The final pass combines the trailer engine with a [render of the game's own synthesized engine](recorder.mjs). [Master](master.py) rides the mix around the dialogue and limits both channels together.

The English voices are synthetic. [Original text directions and seeds](cast.py) use [Qwen3-TTS VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign). Japanese pronunciation conditioning is used for the driver's English opening. The two breaths and last word come from the first English take. No person was sampled or imitated. [Radio](radio.py) edits the three unprocessed mono files in [voices](voices/), processes the two microphones with Earshot Forge and writes the subtitle cues. The supplied takes are enough to rebuild the entire soundtrack.

## Rebuild locally

Run from the project root. Use Bun for dependencies, Node and installed Chrome for the renderer, and FFmpeg and FFprobe on PATH. The picture tools were run with Python 3.12, NumPy, SciPy, OpenCV, Numba, Pillow and SoundFile. The typography uses the Windows Bahnschrift variable font. The sound tools use the Python environment that contains Earshot Forge.

```powershell
bun install --frozen-lockfile
bun run dev --port 5187 --strictPort
```

In a second terminal, keep the GPU free for the capture. The renderer connects to loopback only. Intermediate plates, telemetry, stems and review sheets go under `.qa/trailer/`.

```powershell
bun test tests/trailer.test.mjs
bun tools/trailer/clearance.mjs
node tools/trailer/shoot.mjs master --force
node tools/trailer/shoot.mjs master --cover --force
node tools/trailer/shoot.mjs sound again --force
bun tools/trailer/telemetry.mjs
```

To evaluate just a few camera positions first, run `node tools/trailer/shoot.mjs proof hold,skim,arc` followed by `python tools/trailer/board.py proof hold,skim,arc`. Omit `--force` for a resumed take with unchanged game code and assets. Use it after changing shaders, models or textures.

```powershell
$env:PYTHONUTF8 = '1'
$ear = Join-Path $env:APPDATA 'uv/tools/earshot/Scripts/python.exe'
& $ear tools/trailer/radio.py
& $ear tools/trailer/score.py
& $ear tools/trailer/foley.py
& $ear tools/trailer/master.py
python -X utf8 tools/trailer/finish.py all
python -X utf8 tools/trailer/cover.py
python -X utf8 tools/trailer/review.py
```

For a sound-only revision, rerun the affected stem, the mix, `finish.py mux` and `review.py`. The original H.264 pictures are stream-copied during mux. The hairpin excerpt starts at the preceding tail-lamp cut and holds for the last chord over black. The ending excerpt starts as the cars draw level and plays through the title, with optional English subtitles timed to its two lines.

Review checks every decoded frame and timestamp, verifies cut keyframes, checks the optional captions against the sidecar, and compares each second of decoded stereo to the premaster. The first 52 seconds must keep a continuous music bed. Separate checks cover the sustained chord through the finish, its decay across the picture cut and both rests before the flyby. The review also hashes the decoded pictures in both excerpts against the corresponding frames of the HD film and compares each stereo excerpt to the premaster with short edge fades applied.

Optional recasting uses a separate local environment with Qwen TTS 0.1.1, Transformers 4.57.3, PyTorch and a local VoiceDesign model folder. Run `python tools/trailer/cast.py <model-directory> driver`, or choose `spotter` or `pickup`. The different takes use CPU float32 or CUDA bfloat16. New performances go to the auditions folder and require a new timing pass.

## References and credits

The [opening dialogue](https://www.youtube.com/watch?v=GQ4QZ-O-Ck4) and [race editing](https://www.youtube.com/watch?v=sXRAtBX5HRw) in *Cars* informed the contrast between the quiet conversation and the racing inserts. The [DiRT Rally 2.0 opening](https://www.youtube.com/watch?v=iEcf6Arn77k), [EA Sports WRC reveal](https://www.youtube.com/watch?v=uZfLyIC9vuQ) and [Japanese Drift Master launch film](https://www.youtube.com/watch?v=khfb60AZm9Y) informed the roadside and cockpit coverage. The [Forza Horizon 5 announcement](https://www.youtube.com/watch?v=FYH9n37B7Yw) was a reference for the brief wide view of the valley. All footage, dialogue, score and effects in this film were produced for this game.

The [driving references](../../art/reference_notes.md) and [game credits](../../README.md#assets-and-acknowledgements) cover the original Blender models, Poly Haven textures and skies, and presentation inspiration from [Strada](https://github.com/Leonxlnx/Strada).
