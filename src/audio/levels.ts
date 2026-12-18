export const channels={
  engine:'Engine',
  tyres:'Tyres',
  road:'Road & wind',
  rival:'Rival',
  impacts:'Impacts',
  weather:'Rain',
  ui:'Interface',
}
export type Channel=keyof typeof channels
export type Levels=Record<Channel,number>
export const channelKeys=Object.keys(channels) as Channel[]
export const defaults:Levels={engine:1,tyres:.87,road:.42,rival:.79,impacts:.82,weather:.5,ui:.58}
export function mixLevels(stored?:Partial<Levels>) {
  const levels={...defaults}
  for(const key of channelKeys){
    const v=stored?.[key]
    if(typeof v==='number'&&Number.isFinite(v))levels[key]=Math.min(1,Math.max(0,v))
  }
  return levels
}
