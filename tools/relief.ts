/** Pack two tangent normal components and surface height into one linear RGB tile. */
import {get} from './haven'
for (const [id,name] of [
  ['rock_wall_08','masonry'], ['metasequoia_bark','bark'], ['mossy_rock','crag'],
  ['concrete_wall_007','cast'], ['forest_leaves_03','floor'], ['asphalt_04','grain']
]) {
  if(process.argv.length>2&&!process.argv.slice(2).includes(name))continue
  const resSize=name==='grain'?'2k':'1k'
  const [normal,height]=await Promise.all([get(id,'nor_gl',resSize),get(id,'Displacement',resSize)])
  const output='public/textures/'+name+'.webp'
  const res=Bun.spawnSync(['magick',normal,'-channel','RG','-separate','+channel',
    '(',height,'-channel','R','-separate','+channel',')','-set','colorspace','sRGB',
    '-combine','-strip','-quality','94',output])
  if(!res.success)throw Error(res.stderr.toString())
  console.log(output,Bun.file(output).size)
}
