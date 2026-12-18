import {Combustion,readKit,type MotorControl} from './combustion.js'
import source from './combustion.js?raw'
import {asset} from '../assets'

export interface MotorVoice {
  update(control:MotorControl):void
  stop():void
}

export class MotorBank {
  private constructor(private ctx:AudioContext,private data:ArrayBuffer,readonly worklet:boolean){}
  static async load(ctx:AudioContext,file:string){
    const response=await fetch(asset('audio/'+file))
    if(!response.ok)throw Error('Could not read the Earshot ignition kit')
    const data=await response.arrayBuffer()
    if(ctx.audioWorklet&&typeof AudioWorkletNode!=='undefined'){
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
      try{
        await ctx.audioWorklet.addModule(url)
        return new MotorBank(ctx,data,true)
      }catch(error){
        console.warn('Using the compatible motor player',error)
      }finally{URL.revokeObjectURL(url)}
    }
    return new MotorBank(ctx,data,false)
  }
  attach(to:AudioNode,seed:number):MotorVoice{
    const ctx=this.ctx
    if(this.worklet){
      const node=new AudioWorkletNode(ctx,'kirimine-crank',{
        numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{data:this.data,seed},
      })
      node.connect(to)
      return {update:c=>node.port.postMessage(c),stop:()=>{node.disconnect();node.port.close()}}
    }
    // Some browsers disable audio worklets on file URLs. Keep the same
    // ignition timing and sound even when audio must run on the main thread.
    const voice=new Combustion(readKit(this.data,ctx.sampleRate),ctx.sampleRate,seed)
    const node=ctx.createScriptProcessor(2048,0,2)
    node.onaudioprocess=({outputBuffer})=>voice.render(outputBuffer.getChannelData(0),outputBuffer.getChannelData(1))
    node.connect(to)
    return {update:c=>voice.setControl(c),stop:()=>{node.onaudioprocess=null;node.disconnect()}}
  }
}
