# Driver fit

This is an original, compact adult driver in a closed full-face helmet. The game uses metres, +X right, +Y up and −Z forward. The neutral model fits the Tsuru ZX, with a separate right-hand seating adjustment in the Kaido RZ. The visor stays shut. Outfit details, shell, harness, boots and gloves are built as geometry. No character model, photographic texture, identifying marks or motion data are imported.

## Viewed design references

The project’s mountain-road clips provide exterior context. The following cockpit, glove and helmet photographs were viewed as proportion references only. Clothing colors and markings are original. Interior photos have perspective distortion and partial occlusion, so the distances below come from our own vehicle geometry.

- [SEAT Toledo GT cockpit](https://www.seatcocheshistoricos.es/SEATHistoricos/en/2000/toledogt.php) shows diagonal webbing over the ribcage, broad cuffs and cloth compression near the elbow. [Cockpit photo](https://www.seatcocheshistoricos.es/SEATHistoricos/assets/ToledoGT_QR_10.jpg)
- [Golf touring car test](https://www.newcarnet.co.uk/news-articles/2016/3/21/volkswagen-golf-gti-tcr-tested) shows the chin bar projecting ahead of the chest and shoulder belts fitted close to the collar. [Profile photo](https://images.squarespace-cdn.com/content/v1/55d74953e4b054689caf6e9c/1458575167521-E4B43TKE5IQJBEKVNOWW/05_2016-03-18_vwms_kundensport_tcr-test_dt.JPG?format=1500w)
- [Full-face helmet](https://nextkarting.co.uk/products/arai-white-gp-5w-helmet) shows a smooth dome, dark visor, recessed fasteners and steeply rising lower rear rim. [Helmet photo](https://nextkarting.co.uk/cdn/shop/files/400077_whi_3.png?crop=center&height=430&v=1751595466&width=430)
- [Gloved wheel grip](https://gamergeardirect.com.au/products/sparco-hypergrip-sim-racing-gloves) shows four flexed finger joints opposite the thumb, a palm taper into the wrist and padded lines across the knuckles. [Grip photo](https://gamergeardirect.com.au/cdn/shop/files/SparcoHypergripSimRacingGloves_5_1000x1000.jpg?v=1755749008)
- [Alpinestars Tech-1 ZX V4](https://eu.alpinestars.com/products/tech-1-zx-v4-gloves-black-white-red) and [OMP racing gloves](https://ybracing.store/products/2025-omp-sport-racing-driver-gloves-entry-level-fireproof-spec-fia-8856-2018) show a close weave, overlocked finger seams, a flexible thumb panel and the way an extended cuff gathers over a suit sleeve.
- [Porsche Motorsport cockpit photos](https://newsroom.porsche.com/en_AU/2020/sport-lifestyle/porsche-mobil-1-supercup-interview-michael-fassbender-21946.html) show shoulder harness placement and the relation between helmet hardware, chin bar and collar.

## Fit targets

The seat center is x = 0.36 m. Tsuru uses a 153 mm rim radius at y = 743 mm and z = −226 mm. Kaido uses a 162 mm rim radius at y = 684 mm and z = −139 mm. The Tsuru shoulder webbing runs through the seat slots. The Kaido shape key routes it over the backrest outside the headrest rods. Both fits keep the visor shut. The seated hips and feet are fitted to these two cabins, with no standing or pedal animation.

The helmet is rigid. The sleeves are skinned, and each glove has five shape keys. `Release` uncurls the fingers, opens the thumb and relaxes the palm. `Little`, `Ring`, `Middle` and `Index` adjust the grip over the spoke saddles. In the Blender scene the sliders on `Grip_L` and `Grip_R` drive every panel and stitch of the corresponding hand. The export combines the panels into one mesh per hand and bakes local occlusion into its vertex colors. A procedural twill tile is sampled in the rest frame, keeping the weave on the cloth as it moves.

## Rebuild and verify

Run these commands from the project root. The first command regenerates the editable Blender scene and the runtime GLB. Append `-- --proof candidate` to keep a trial build inside this directory’s ignored `.qa` folder.

```powershell
blender --background --factory-startup --python-exit-code 1 -P art/driver/driver.py
bun art/driver/check.ts
bun art/driver/check.ts --clearance
```

The GLB carries nine meshes and 22 sleeve joints. `src/render/car/driver.ts` solves the arm poses at runtime. Keep the eleven stations per side in sync with `sleeve.py`. The final station follows the wrist inside each `Grip_L` and `Grip_R` glove. The driver uses alternating push-pull strokes, with a speed limit on each arm during rapid countersteering. The dashboard view hides `Helmet` and `Uniform`, leaving three visible meshes.

The default check loads both cars, sweeps the ±0.825 rad steering range, verifies that a slow return from full lock retraces the hand positions, simulates rapid reversals and casts 120 central sightline rays per car. Keep eye positions aligned with the cabin camera. The optional `--clearance` pass writes poses into the ignored `.qa` folder, then uses Blender in the background to intersect the deformed glove meshes with each steering wheel, including the trim and spokes. The rolled glove edges intentionally cover the sleeve ends.
