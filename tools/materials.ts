/** Optional asset rebuild. Run with Bun and ImageMagick. The game uses the committed local files. */
import {get} from './haven'
import { mkdir } from 'node:fs/promises'
const dest='public/textures'
await mkdir(dest,{recursive:true})
const surfaces = [
  ['asphalt_04','road','2k',90], ['asphalt_02','seams','1k',89],
  ['leaf_scattered_gravel','verge','1k',88], ['forest_leaves_03','litter','1k',86],
  ['metasequoia_bark','cedar','1k',86], ['mossy_rock','rock','1k',85],
  ['concrete_wall_007','concrete','1k',85], ['rock_wall_08','wall','1k',87],
] as const
for (const [id,name,size,quality,type] of surfaces) {
  const source = await get(id,type,size)
  const output = dest+'/'+name+'.webp'
  const result = Bun.spawnSync(['magick',source,'-strip','-quality',String(quality),output])
  if (!result.success) throw Error(result.stderr.toString())
  console.log(output, Bun.file(output).size)
}
const hdr=await get('sunset_forest','hdri','1k','hdr')
await Bun.write(dest+'/forest.hdr',Bun.file(hdr))
