/** Run with bun art/driver/check.ts. No WebGL or browser globals needed. */
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {Box3, Mesh, Object3D, Raycaster, SkinnedMesh, Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Driver} from '../../src/render/car/driver'
import type {LightRig} from '../../src/render/light'

const loader = new GLTFLoader()
const inspect = process.argv.includes('--clearance')
const qa = new URL('./.qa/', import.meta.url)
const lock = .825
async function model(name: string) {
  const bytes = await readFile(new URL('../../public/models/' + name + '.glb', import.meta.url))
  return (await loader.parseAsync(new Uint8Array(bytes).buffer, '')).scene
}
function part(group: Object3D, name: string) {
  const node = group.getObjectByName(name)
  assert.ok(node, 'Missing ' + name)
  return node
}

const source = await model('driver')
const mesh = part(source, 'Arms_Textile')
assert.ok(mesh instanceof SkinnedMesh)
assert.equal(mesh.skeleton.bones.length, 22)
const {skinWeight, skinIndex} = mesh.geometry.attributes
for (let i = 0; i < skinWeight.count; i++) {
  let sum = 0
  for (let j = 0; j < 4; j++) {
    sum += skinWeight.getComponent(i, j)
    assert.ok(skinIndex.getComponent(i, j) < mesh.skeleton.bones.length)
  }
  assert.ok(Math.abs(sum - 1) < 1e-5)
}

// Match the cabin eye positions in pass.ts. The lighting shader doesn't affect the mesh checks.
const light = {shadeCar: material => material} as LightRig
for (const name of ['kaido', 'tsuru'] as const) {
  const coupe = name === 'kaido'
  const eye = coupe ? new Vector3(.36, 1.072, .272) : new Vector3(.36, 1.092, .239)
  const slope = coupe ? -.156 : -.129
  const radius = coupe ? .162 : .153
  const car = await model(name)
  const body = part(car, 'Body'), wheel = part(car, 'Steering')
  const driver = new Driver(source, body, wheel, name, light)
  const pilot = part(body, 'Pilot')
  const gloves = [part(pilot, 'Grip_L'), part(pilot, 'Grip_R')]
  const hands = ['L', 'R'].map(side => {
    const mesh = part(pilot, 'Grip_' + side + '_GloveLeather')
    assert.ok(mesh instanceof Mesh)
    assert.deepEqual(mesh.morphTargetDictionary, {Release: 0, Little: 1, Ring: 2, Middle: 3, Index: 4})
    return mesh
  })
  const harness = part(pilot, 'Uniform_Textile')
  assert.ok(harness instanceof Mesh)
  assert.deepEqual(harness.morphTargetInfluences, [Number(coupe)])
  const arms = part(pilot, 'Arms_Textile')
  assert.ok(arms instanceof SkinnedMesh)
  assert.notEqual(arms.skeleton, mesh.skeleton)
  let separation = Infinity, rays = 0
  const sweep: {hand: string, steer: number, transform: number[], weights: number[]}[] = []
  const released = [0, 0]
  const previous = gloves.map(g => g.position.clone())
  let peakSpeed = 0

  function pose(angle: number, dt: number, inside = false) {
    wheel.rotation.z = -angle * 9.7
    driver.pose(angle, inside, dt)
    car.updateMatrixWorld(true)
    const gap = gloves[0].position.distanceTo(gloves[1].position)
    separation = Math.min(separation, gap)
    assert.ok(gap > .2)
    assert.ok(hands[0].morphTargetInfluences![0] * hands[1].morphTargetInfluences![0] < 1e-6)
    for (const [i, glove] of gloves.entries()) {
      const wrist = new Vector3(i ? .027 : -.027, -.013, .076).applyMatrix4(glove.matrixWorld)
      const side = i ? 'R' : 'L'
      const joint = (n: number) => part(pilot, 'Bend_' + side + '_' + n).position
      assert.ok(wrist.distanceTo(joint(10)) < .00001)
      assert.ok(wrist.distanceTo(joint(0)) < .507)
      assert.ok(Math.abs(glove.position.distanceTo(wheel.position) - radius) < .004)
      const hand = hands[i]
      const weights = hand.morphTargetInfluences!
      assert.ok(weights.every(w => w >= 0 && w <= 1))
      released[i] = Math.max(released[i], weights[0])
      if (dt > 0) peakSpeed = Math.max(peakSpeed, previous[i].distanceTo(glove.position) / dt)
      previous[i].copy(glove.position)
      if (inspect && !inside) {
        const transform = wheel.matrixWorld.clone().invert().multiply(hand.matrixWorld)
        sweep.push({hand: side, steer: angle, transform: transform.toArray(), weights: [...weights]})
      }
    }
  }

  for (const angle of [0, lock, -lock, .0605, .097, -.097, .145, -.289]) {
    pose(angle, 0)
    const boxes = gloves.map(glove => new Box3().setFromObject(glove, true))
    assert.ok(boxes[0].max.x < boxes[1].min.x)
    assert.ok(new Box3().setFromObject(part(pilot, 'Helmet'), true).max.y < (coupe ? 1.26 : 1.225))
    pose(angle, 0, true)
    const visible: Mesh[] = []
    pilot.traverseVisible(obj => { if (obj instanceof Mesh) visible.push(obj) })
    assert.equal(visible.length, 3)
    for (const x of [-.18, -.09, 0, .09, .18]) for (const dy of [-.05, 0, .05]) {
      const ray = new Raycaster(eye, new Vector3(x, slope + dy, -1).normalize())
      assert.equal(ray.intersectObjects(visible, false).length, 0)
      rays++
    }
  }
  for (let i = 0; i <= 350; i++) pose(-lock + 2 * lock * i / 350, 0)
  // At a gentle, fixed steering rate a full turn back to centre must
  // retrace the same grip poses. Look for hidden phase jumps after lock.
  const slow = Array.from({length: 121}, (_, i) => {
    pose(lock * i / 120, i ? 1 / 60 : 0)
    return gloves.map(g => g.position.clone())
  })
  for (let i = 119; i >= 0; i--) {
    pose(lock * i / 120, 1 / 60)
    assert.ok(gloves.every((g, j) => g.position.distanceTo(slow[i][j]) < 1e-5))
  }
  pose(lock, 0)
  for (let i = 0; i <= 240; i++) pose(lock * Math.cos(i * .073), 1 / 60)
  for (let i = 0; i <= 72; i++) pose(0, 1 / 60)
  assert.ok(peakSpeed < 3.15, 'Unexpected hand jump at ' + peakSpeed.toFixed(2) + ' m/s')
  assert.ok(released.every(peak => peak > .98))
  assert.ok(hands.every(hand => hand.morphTargetInfluences![0] < .00001))
  assert.ok(gloves.every(g => Math.abs(Math.abs(g.rotation.z) - .22) < .00001))
  if (inspect) {
    await mkdir(qa, {recursive: true})
    await writeFile(new URL(name + '-poses.json', qa), JSON.stringify(sweep))
  }
  driver.fade(0)
  assert.equal(body.children.find(child => child.getObjectByName('Pilot'))?.visible, false)
  driver.fade(1)
  driver.dispose()
  assert.equal(body.getObjectByName('Pilot'), undefined)
  console.log(name, rays, 'central rays clear, minimum grip spacing', Math.round(1000 * separation),
    'mm, peak hand velocity', peakSpeed.toFixed(2), 'm/s')
}
if (inspect) {
  const script = fileURLToPath(new URL('clearance.py', import.meta.url))
  const process = Bun.spawn(['blender', '--background', '--factory-startup', '--threads', '3',
    '--python-exit-code', '1', '--python', script], {stdout: 'inherit', stderr: 'inherit'})
  assert.equal(await process.exited, 0)
}
