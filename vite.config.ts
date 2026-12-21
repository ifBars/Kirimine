import { readFile } from 'node:fs/promises'
import { defineConfig } from 'vite'

export default defineConfig({
  base:'./',
  // A live edit must never restart someone's run. Refresh between attempts.
  server:{hmr:false,proxy:{'/race':{target:'ws://127.0.0.1:5190',ws:true}}},
  build:{
    // Both the site and portable package use the same single WebGL bundle.
    modulePreload:false,
    chunkSizeWarningLimit:1150,
  },
  plugins:[{
    name:'three-license',
    async generateBundle(){
      this.emitFile({type:'asset',fileName:'THREE-LICENSE.txt',source:await readFile('node_modules/three/LICENSE','utf8')})
    },
  }],
})
