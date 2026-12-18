// Some Safari versions expose only the prefixed document API. Never use
// video fullscreen here, since the canvas and controls need to stay together.
type WebKitDocument=Document & {
  webkitFullscreenEnabled?:boolean
  webkitFullscreenElement?:Element
  webkitExitFullscreen?:()=>void
}
type WebKitRoot=HTMLElement & {webkitRequestFullscreen?:()=>void}

export function screenMode(doc:WebKitDocument=document){
  const root:WebKitRoot=doc.documentElement
  const active=!!(doc.fullscreenElement||doc.webkitFullscreenElement)
  const native=doc.fullscreenEnabled&&typeof root.requestFullscreen==='function'
  const webkit=doc.webkitFullscreenEnabled&&typeof root.webkitRequestFullscreen==='function'
  const installed=!!(navigator as Navigator & {standalone?:boolean}).standalone||
    matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
  const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  const help=apple&&!installed&&!native&&!webkit&&!active
  return {
    active,help,visible:active||(!installed&&(!!native||!!webkit||help)),
    async toggle(){
      if(doc.fullscreenElement)await doc.exitFullscreen()
      else if(doc.webkitFullscreenElement)await doc.webkitExitFullscreen?.()
      else if(native)await root.requestFullscreen({navigationUI:'hide'})
      else if(webkit)await root.webkitRequestFullscreen!()
      else throw new Error('No document fullscreen')
    }
  }
}
