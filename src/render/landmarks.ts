import { Group, Mesh, MeshStandardMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from '../assets'
import type { LightRig } from './light'
import { landmarkFinish } from './landmark-finish'
import { FabricSite, norenFinish } from './fabric'

/** The inspection layout in the GLB separates the three sites. In the game
 * each root is based at the centre of its street edge, facing local +Z. */
export async function loadLandmarks(rig: LightRig): Promise<{kiosk: Group, shrine: Group, shelter: Group}> {
  const { scene } = await new GLTFLoader().loadAsync(asset('models/landmarks.glb'))
  const materials = new Set<MeshStandardMaterial>()

  function site(name: string) {
    const source = scene.getObjectByName(name)
    if (!source) throw new Error('Missing landmark ' + name)
    const root = new FabricSite()
    root.name = name
    // Each surface batch already uses local coordinates. The translation of
    // its parent is the only difference between studio and in-game layouts.
    root.add(...source.children.slice())
    root.traverse(node => {
      if (!(node instanceof Mesh)) return
      const list = Array.isArray(node.material) ? node.material : [node.material]
      if (list.every(mat => !mat.transparent)) node.layers.enable(1)
      for (const mat of list) {
        if (!(mat instanceof MeshStandardMaterial) || materials.has(mat)) continue
        materials.add(mat)
        if (mat.map) mat.map.anisotropy = 4
        if (mat.emissiveMap) mat.emissiveMap.anisotropy = 4
        landmarkFinish(rig,mat)
        if (mat.name === 'Pass Print') norenFinish(mat)
      }
    })
    return root.rigFabric(rig)
  }

  return { kiosk: site('Kiosk'), shrine: site('Shrine'), shelter: site('Shelter') }
}
