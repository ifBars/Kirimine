import {validateTune,type Tune} from './sim/tuning'

// Stable palette indices are part of the saved game. The first six colours
// and both factory wheel finishes predate the workshop.
export const finishes=[
  {name:'Pearl',value:0xeae9e4}, {name:'Vermilion',value:0xc01d14},
  {name:'Graphite',value:0x383b42}, {name:'Indigo',value:0x213487},
  {name:'Saffron',value:0xffa923}, {name:'Celadon',value:0x7aaf9c},
  {name:'Obsidian',value:0x14151a}, {name:'Pewter',value:0x999c9f},
  {name:'Juniper',value:0x104936}, {name:'Midnight plum',value:0x542343},
  {name:'Copper',value:0xa74920}, {name:'Glacier',value:0x74a4be},
]
export const coats=['Gloss','Metallic','Satin']
export const liveries=['Plain','Heritage','Club','Hillclimb']
export const kits=['Factory','Street','Circuit']
export const rimColours=[
  {name:'Original',value:0x897866},{name:'Silver',value:0xb6bbc0},
  {name:'Gunmetal',value:0x4b4e53},{name:'Bronze',value:0xa48257},{name:'Ivory',value:0xf1ecdc},
]
export const calipers=[
  {name:'Red',value:0xad180e},{name:'Gold',value:0xffac1a},{name:'Cerulean',value:0x167ad8},
  {name:'Lime',value:0x9bce21},{name:'Black',value:0x24242c},
]
export const rims=['Factory','Kiri Step','Kumo Mesh','Shiro Six','Raika Y'] as const
export const parts={
  engine:['Factory','ECU remap','Big turbo'],
  tyres:['Road','Sport','Semi-slick'],
  brakes:['Factory','Sport','Race'],
  weight:['Standard','Lightweight','Race shell'],
}
export type PaintKey='coat'|'wheel'|'rim'|'caliper'|'kit'|'livery'
export type Setup=Record<PaintKey,number>&{tune:Tune}
export const appearance={coat:coats,wheel:rims,rim:rimColours,caliper:calipers,livery:liveries,kit:kits}

export function option(i:unknown,choices:readonly unknown[],fallback=0){
  return typeof i==='number'&&Number.isInteger(i)&&i>=0&&i<choices.length?i:fallback
}

export function readSetup(s?:Partial<Setup>|null):Setup{
  return {coat:option(s?.coat,coats),wheel:option(s?.wheel,rims),
    livery:option(s?.livery,liveries),kit:option(s?.kit,kits),
    rim:option(s?.rim,rimColours),caliper:option(s?.caliper,calipers),tune:validateTune(s?.tune)}
}
