export interface MotorControl {
  rpm:number
  load:number
  gain:number
  cut:number
  rate:number
  six:boolean
}
export function readKit(data:ArrayBuffer,rate:number):Float32Array[]
export class Combustion {
  constructor(kit:Float32Array[],rate:number,seed?:number)
  setControl(c:MotorControl):void
  render(left:Float32Array,right:Float32Array):void
  readonly pitch:number
  readonly ticks:number
}
