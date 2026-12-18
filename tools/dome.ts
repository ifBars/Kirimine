/** Crop a permitted HDR to the upper hemisphere, keeping highlights in log light. */
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {FloatType} from 'three'
import {get} from './haven'

const source=await get('kloppenheim_06_puresky','hdri','4k','hdr')
const hdr=new HDRLoader().setDataType(FloatType).parse(await Bun.file(source).arrayBuffer())
const w=hdr.width,h=hdr.height/2
const out=new Uint8Array(w*h*3)
for(let p=0;p<w*h;p++){
  for(let i=0;i<3;i++)out[p*3+i]=Math.min(255,Math.round(255*Math.log2(1+4*hdr.data[p*4+i])/6))
}
const process=Bun.spawn(['magick','-size',w+'x'+h,'-depth','8','rgb:-','-quality','94','-define','webp:method=5','public/textures/sky.webp'],{stdin:'pipe',stderr:'inherit'})
process.stdin.write(out)
await process.stdin.end()
if(await process.exited!==0)throw new Error('Sky encoding failed')
console.log('Sky',w,h,Bun.file('public/textures/sky.webp').size)
