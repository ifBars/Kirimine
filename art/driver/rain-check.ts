/** CPU checks for both original glass meshes. Run with bun art/driver/rain-check.ts */
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {DoubleSide, Mesh, PerspectiveCamera, Raycaster, Scene, Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {LightRig} from '../../src/render/light'
import {limit, rest} from '../../src/render/car/wipers'
import {prepareWindscreen, Windscreen, windscreenUniforms} from '../../src/render/car/windscreen'

const rig = new LightRig(new Scene(), 16)
const lens = windscreenUniforms(rig)
const camera = new PerspectiveCamera(68, 16 / 9, .072, 4700)
const loader = new GLTFLoader()
const ray = new Raycaster()
for (const name of ['kaido', 'tsuru'] as const) {
  const data = await readFile(new URL('../../public/models/' + name + '.glb', import.meta.url))
  const {scene} = await loader.parseAsync(new Uint8Array(data).buffer, '')
  const shell = scene.getObjectByName('Body')!
  const glass = shell.getObjectByName('Body_Glass') as Mesh
  const trim = shell.getObjectByName('Body_Satin') as Mesh
  const original = trim.geometry
  assert.ok(!Array.isArray(glass.material))
  glass.material.side = DoubleSide
  const screen = new Windscreen(shell, name, rig, {value: 1})
  const arms = shell.getObjectByName('Wiper linkage') as Mesh
  assert.ok(arms && trim.geometry !== original)
  shell.updateMatrixWorld(true)
  const {pane} = screen.wipers
  const {x: y0, y: z0, z: dy, w: dz} = pane.axis
  const {x: pivot, y: bottom, z: inner, w: outer} = pane.sweep
  const direction = new Vector3(0, -dz, dy)
  let maxError = 0, minGap = Infinity
  for (let frame = 0; frame <= 80; frame++) {
    const a = rest + (limit - rest) * frame / 80
    screen.wipers.setAngle(a)
    const vertices = arms.geometry.attributes.position
    for (let i = 0; i < vertices.count; i++) {
      minGap = Math.min(minGap, 2 * Math.abs(vertices.getX(i)))
      assert.ok(Number.isFinite(vertices.getY(i) + vertices.getZ(i)))
    }
    if (frame % 4) continue
    // Compare interpolated blade contact with a ray against the original
    // triangular surface, independently of the generated height texture.
    for (const side of [-1, 1]) for (let i = 0; i <= 12; i++) {
      const r = inner + (outer - inner) * i / 12
      const x = side * (pivot - r * Math.cos(a)), h = bottom + r * Math.sin(a)
      const origin = new Vector3(x, y0 + dy * h + .25 * dz, z0 + dz * h - .25 * dy)
      ray.set(origin, direction)
      const hit = ray.intersectObject(glass)[0]
      assert.ok(hit, 'Blade left the glazing')
      maxError = Math.max(maxError, Math.abs(.25 - hit.distance - pane.heightAt(x, h)))
    }
  }
  assert.ok(minGap > .03)
  assert.ok(maxError < .0015)
  const eye = name === 'kaido' ? new Vector3(.36, 1.072, .272) : new Vector3(.36, 1.092, .239)
  camera.position.copy(eye)
  camera.updateMatrixWorld()
  const step = (inside = true) => {
    screen.update(1 / 120, 26, inside)
    prepareWindscreen(rig, camera)
  }
  rig.uniforms.uRain.value = 1
  rig.uniforms.uOutside.value = 1
  for (let i = 0; i < 45; i++) step()
  assert.equal(lens.uCrown.value, pane.texture)
  assert.equal(lens.uDoorPane.value, pane.side)
  assert.ok(lens.uPane.value.x > .99 && lens.uStroke.value.w > 1.2)
  assert.ok(lens.uPaneEye.value.distanceTo(eye) < 1e-6)
  step(false)
  assert.equal(lens.uPane.value.x, 0)
  step()
  rig.uniforms.uOutside.value = 0
  step()
  assert.ok(lens.uPane.value.x > .9)
  for (let i = 0; i < 1200; i++) step()
  assert.equal(lens.uPane.value.x, 0)
  assert.ok(Math.abs(screen.stroke.w - rest) < 1e-6)
  rig.uniforms.uOutside.value = 1
  for (let i = 0; i < 60; i++) step()
  assert.ok(lens.uPane.value.x > .8)
  rig.uniforms.uRain.value = 0
  step()
  assert.equal(lens.uPane.value.x, 0)
  assert.equal(screen.stroke.w, rest)
  screen.dispose()
  assert.equal(shell.getObjectByName('Wiper linkage'), undefined)
  assert.equal(trim.geometry, original)
  assert.equal(lens.uCrown.value, null)
  console.log(name, 'maximum glass fit error', (1000 * maxError).toFixed(3), 'mm, minimum blade gap', (1000 * minGap).toFixed(1), 'mm')
}
