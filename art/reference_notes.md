# Kirimine project reference notes

## Vehicle brief

Design a fictional, compact Japanese rear-drive turbo coupe with period proportions. The projected dimensions are 4.5 m long, about 1.86 m wide at the arches, 1.30 m high and 2.585 m between the axles. Use an original lamp design, body surfacing and badges. The car has to read from chase, both three-quarter views, driver height and an orbiting photo camera. Check the reveal around each tyre, height of both sills, windscreen rake, sill-to-roof ratio, and joins between wing feet and deck. Inspect the paint under moving outdoor reflections. Aim for smooth shading within a single foreground car budget. Wheel and steering pivots, calipers, lamp materials and cabin surfaces stay separately addressable in the web export.

## Visual sources

These are observations from the supplied public videos and their preview sheets. None of the images or audio is shipped. The clips feature different cars and lenses. They inform broad proportions and materials, not exact measurements or a replica.

- [Zsemba, Gunsai 2025](https://www.youtube.com/watch?v=S0vJpM4ncCg) shows short wheel gaps, a horizontal shoulder, a shallow cabin and a broad lip at the nose in profile and front three-quarter views. The close tracking shots show very dark side glass and highlights travelling quickly over the front wings. The tall trunks make strong vertical reflections.
- [Zsemba, Gunsai 2026](https://www.youtube.com/watch?v=W_iUNsFNJcQ) shows a white coupe from the side, front and rear. The roof peak sits well behind the front axle. The rear window rolls into a short flat deck. The guardrail sits close to lamp level.
- [JDMism, Osaka Touge](https://www.youtube.com/watch?v=-mqXXqB7SBQ) shows low forward views down the bonnet, warm pools of light and cool intervals between them. The bright centre markings, barrier and mirrors stay legible.
- [Zsemba, Gunsai at night](https://www.youtube.com/watch?v=Fpn2ON7DQXg) shows tyres catching headlight beams as they cross the sightline. Rear lamps should remain separate red shapes under bloom.
- [eletor, downhill compilation](https://www.youtube.com/watch?v=RHQMl7SLp8s) shows the rear three-quarter, a low chase view and wheel-level cameras. Dark tyre arcs and white edge lines help define the radius. Leaves gather near the asphalt edge.

The roof plan, underbody, internal structure, instruments, and wheel offsets are design choices. The route and its place names are fictional.

## Driving and sound

For steering feel, the useful distinction was between how fast the front wheels respond and how far the driver can turn them. The [VDrift control map](https://github.com/VDrift/vdrift/blob/master/src/carcontrolmap.cpp#L808-L848), [SuperTuxKart player controller](https://github.com/supertuxkart/stk-code/blob/master/src/karts/controller/player_controller.cpp#L281-L308) and [Arcade Car Physics wheel vehicle](https://github.com/Saarg/Arcade_Car_Physics/blob/master/Scripts/WheelVehicle.cs#L274-L290) were reference points for input shaping, steering limits with speed and the return to centre. Here the slow-speed steering check is a three-point turn on the actual course. At speed the test includes a handbrake tap, a sustained bend, and release with the accelerator held down.

The audio comparisons included the supplied downhill clips, an [R33](https://www.youtube.com/watch?v=K8QvfSMctOc), an [SR20DET](https://www.youtube.com/watch?v=A-4HzxPkUfQ) and an [S15 from inside the car](https://www.youtube.com/watch?v=rN9f7mcSfCE). The Earshot Forge recipes model short cylinder impulses, overrun, intake and road noise. Changing RPM alters the spacing of ignition events. The cabin and external cameras apply different filters and reflections. All sound shipped in the game originates in those synthesis recipes.

## Camera and forest

[Strada by Leonxlnx](https://github.com/Leonxlnx/Strada) was an inspiration for the presentation and photo mode. The player can change the aperture, drag to orbit and choose a focal point on the actual scene. The camera samples the entrance pupil against scene geometry to preserve foreground occlusion.

The forest investigation included [three-impostor](https://github.com/richardmonette/three-impostor). This game bakes views of its own tree meshes in WebGL 2. Each form is viewed at twelve azimuths and three elevations. Nearby trees retain individual branch and leaf geometry. No assets or implementation from another game are included.
