import type {Vehicle} from './types'

export const speedUnits=['mph','km/h'] as const
export type SpeedUnit=typeof speedUnits[number]
export const speedIn=(metresPerSecond:number,unit:SpeedUnit)=>
  unit==='mph'?metresPerSecond/.44704:metresPerSecond*3.6
export const indicatedSpeed=(car:Pick<Vehicle,'forward'|'side'>,unit:SpeedUnit)=>
  speedIn(Math.hypot(car.forward,car.side),unit)
export const formatSpeed=(kmh:number,unit:SpeedUnit)=>
  Math.round(speedIn(kmh/3.6,unit))+' '+unit
export const dialMax=(unit:SpeedUnit)=>unit==='mph'?160:240
