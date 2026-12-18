/** Shapes of the generated sound bank (src/audio/bank.ts, written by tools/audio/forge_touge.py). */

/** A seamless loop: play [loopStart, loopEnd) of the decoded file. The file carries wrapped padding on both sides,
 * so any codec delay shifts the window without putting a seam inside it. */
export interface LoopAsset {
  file: string
  loopStart: number
  loopEnd: number
}

export interface ShotAsset {
  file: string
  dur: number
}

export type LoopId =
  | 'turbo'
  | 'tyre_scrub'
  | 'tyre_light'
  | 'tyre_mid'
  | 'tyre_hard'
  | 'rolling'
  | 'wind'
  | 'rain'
  | 'scrape'

export type ShotId =
  | 'hit_light'
  | 'hit_medium'
  | 'hit_heavy'
  | 'shift'
  | 'bov'
  | 'pop'
  | 'ui_select'
  | 'ui_go'
  | 'ui_finish'
  | 'ui_reset'

export interface Bank {
  version: number
  sampleRate: number
  engine: { file:string }
  loops: Record<LoopId, LoopAsset>
  shots: Record<ShotId, ShotAsset[]>
}

export type AudioMode = 'menu' | 'drive' | 'pause' | 'finish'
export type AudioCue = 'select' | 'go' | 'finish' | 'reset'
