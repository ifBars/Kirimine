import {workshopLayout} from './workshop'
import {logo,svg,type Icon} from './icons'
import {channelKeys,channels} from '../audio/levels'
import {features,featureNames} from '../render/quality'
import {Course,courses,type CourseId} from '../sim/course'

export const get=<T extends HTMLElement=HTMLElement>(name:string)=>document.getElementById(name)! as T
export type Page='home'|'race'|'controls'|'settings'|'pause'|'result'|'garage'|'photo'|'replay'|'maps'|'online'
export const settingTabs=['driving','cameraView','graphics','sound'] as const
export type SettingTab=typeof settingTabs[number]
const tabNames:Record<SettingTab,string>={driving:'Driving',cameraView:'Camera',graphics:'Graphics',sound:'Sound'}
const adjust=(id:string,label:string,min:number,max:number,step=1)=>
  `<div><label for="${id}">${label}</label><strong id="label-${id}"></strong>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}"></div>`
const tool=(id:string,icon:Icon,label:string,copy='')=>
  `<button type="button" class="tool ${id}-tool" data-do="${id}" title="${label}" aria-label="${label}">${svg(icon)}${copy}</button>`
const pair=(id:string,label:string)=>`<div class="pair">${tool(id+'-','left','Previous '+label)}${tool(id+'+','right','Next '+label)}</div>`
const back=()=>`<button class="back" data-do="back">${svg('left')}Back</button>`
const submit=(id:string,label:string,shortcut=true)=>`<button class="cta" data-do="${id}"><span>${label}</span>${shortcut?' <kbd class="enter">Enter '+svg('enter')+'</kbd>':svg('right')}</button>`
const menu=(id:string,label:string,icon:Icon,key='')=>`<button class="row" data-do="${id}">${svg(icon)}<b>${label}</b>${key?' <kbd>'+key+'</kbd>':''}</button>`
const stat=(label:string,id:string)=>`<div class="figure"><small>${label}</small><strong id="${id}"></strong></div>`
const toggle=(id:string,label:string)=>`<button class="toggle" role="switch" data-do="${id}" aria-checked="true"><span>${label}</span><i></i></button>`
const guide=[
  ['Accelerate','W','↑','RT','Gas'],
  ['Brake / reverse','S','↓','LT','Brake'],
  ['Steer','A D','← →','Left stick','Arrows'],
  ['Handbrake','Space','','A / X','Drift'],
  ['Change camera','C','','Y','Camera'],
  ['Recover · +3 s','R','','LB','Reset'],
  ['Photo mode','P','','RB','Pause menu'],
  ['Pause','Esc','','Menu','Pause'],
]
const help=guide.map(([description,one,two,pad,touch])=>`<div><span>${description}</span>
  <span class="key-guide">${one.split(' ').map(k=>'<kbd>'+k+'</kbd>').join('')}${two?' <i>or</i> '+two.split(' ').map(k=>'<kbd>'+k+'</kbd>').join(''):''}</span>
  <b class="pad-guide">${pad}</b><b class="touch-guide">${touch}</b></div>`).join('')
function mapChoice(track:Course,selected:CourseId){
  const easy=track.id==='aoba'
  const trace=[]
  for(let s=0;s<=track.length;s+=5){
    const p=track.sample(s)
    trace.push(Math.round(-p.z)+','+Math.round(-p.x))
  }
  return `<button class="mapChoice" data-do="${track.id}" aria-pressed="${selected===track.id}">
    <svg aria-hidden="true" viewBox="-50 -610 1070 760">
      <polyline points="${trace.join(' ')}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="21"/>
      <circle r="40" fill="var(--red)"/><circle cx="${-track.sample(track.length).z}" cy="${-track.sample(track.length).x}" r="36" fill="white"/>
    </svg>
    <span><small>${easy?'Beginner':'Expert'}　·　${track.bends.length} bends</small>
      <strong>${courses[track.id]}</strong>
      ${easy?'Long sweepers and gentle slopes':'Steep descent with four hairpins'}
      <small>${(track.length/1000).toFixed(2)} km　/　${Math.round(track.drop)} m drop</small>
    </span>${svg(selected===track.id?'check':'right')}</button>`
}
export function layout(course:Course){
  get('screen').innerHTML=`
    <section id="home" class="page" hidden>
      <div class="shade"></div>
      <div class="tools">
        ${tool('sun','sun','Change time of day','<span>Late afternoon</span>')}
        ${tool('weather','cloud','Change weather','<span>Clear</span>')}
        <span class="divider"></span>
        ${tool('audio','sound','Mute sound') }
        ${tool('controls','gamepad','Controls (C)')}
        ${tool('settings','settings','Settings') }
        ${tool('fullscreen','screen','Fullscreen') }
      </div>
      <div class="brand">
        <h1>${logo}</h1>
        <div class="subtitle"><i></i><span>${courses[course.id]}</span><i></i></div>
      </div>
      <div class="start">
        <div id="descent" class="info">${svg('route')}<strong>${course.id==='aoba'?'Beginner':'Downhill'}</strong><i></i><span id="length"></span><i></i>${svg('drop')}<span id="drop"></span></div>
        <div id="practiceSelect" class="info" hidden>${svg('drift')}<strong id="turnName"></strong>${pair('turn','hairpin')}</div>
        <div class="picker"><button id="event" data-do="event+"></button>${pair('event','event')}</div>
        ${submit('drive','Start run')}
        <div class="subnav">
          <button data-do="maps">${svg('map')}Maps</button>
          <button data-do="garage">${svg('car')}Garage</button>
          <button data-do="online">${svg('drivers')}Multiplayer</button>
        </div>
      </div>
      <button class="signature" data-do="garage"><span id="modelSwatch"></span><strong id="model"></strong>${svg('right')}</button>
    </section>
    <section id="maps" class="page panel" hidden>
      ${back()}
      <div class="sheet"><h2>Choose a route</h2>
        ${(['aoba','kirimine'] as const).map(id=>mapChoice(course.id===id?course:new Course(id),course.id)).join('')}
      </div>
    </section>
    <section id="online" class="page panel" hidden>
      ${back()}
      <div class="sheet">
        <small>${courses[course.id]}　/　2 drivers</small>
        <h2>Private duel</h2>
        <div id="roomSetup">
          ${submit('create','Create room',false)}
          <div class="join">
            <input type="text" id="roomCode" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="6" placeholder="Room code" aria-label="Room code">
            <button data-do="join">Join ${svg('right')}</button>
          </div>
          <details id="serverDetails"><summary>Race server</summary>
            <input id="serverURL" type="url" aria-label="Race server" placeholder="wss://your-host/race" autocapitalize="none" spellcheck="false">
            <p>Use the same server as your friend. Hosting locally? Run <code>bun run multiplayer</code> on the host PC.</p>
          </details>
        </div>
        <div id="roomWaiting" hidden><small>Room code</small><strong id="invite"></strong></div>
        <p id="roomStatus" role="status"></p>
        <p>Stock cars, no contact. The host drives the Kaido and sets the weather. The guest drives the Tsuru. The countdown starts when both drivers join.</p>
      </div>
    </section>
    <section id="race" class="page" hidden>
      <div id="telemetry">
        <div id="timing" class="corner">
          <div id="timingType"><span id="raceEvent"></span><b id="progress"></b></div>
          <div id="timer"></div><div id="split"></div>
          <div id="raceScore"></div>
        </div>
        <div id="flow">
          <div id="chain"></div>
          <div id="slide"></div>
          <i><b id="grace"></b></i>
        </div>
        <canvas id="navigator" width="460" height="466" aria-label="Upcoming road and turn distance"></canvas>
        <canvas id="tach" width="616" height="438" aria-label="Speedometer and tachometer"></canvas>
        <div id="coach" hidden><strong id="instruction"></strong><i id="turnMeter"></i></div>
      </div>
      <div class="tools" id="raceTools">
        ${tool('recover','restart','Return to road (+3 s)')}
        ${tool('camera','camera','Change camera (C)')}
        ${tool('fullscreen','screen','Fullscreen')}
        ${tool('pause','pause','Pause (Esc)')}
      </div>
      <div id="grid"></div>
      <div id="lights"></div>
      <div id="touch">
        <div><button data-control="left" aria-label="Steer left">${svg('left')}</button><button data-control="right" aria-label="Steer right">${svg('right')}</button></div>
        <div><button data-control="handbrake">Drift</button><button data-control="brake">Brake</button><button data-control="throttle">Gas</button></div>
      </div>
    </section>
    <section id="garage" class="page" hidden>
      ${back()}
      <div class="tools">${tool('sun','sun','Change time of day')}${tool('weather','cloud','Change weather')}${tool('photo','camera','Photo mode')}</div>
      ${workshopLayout(pair,submit)}
    </section>
    <section id="settings" class="page panel" hidden>
      ${back()}
      <div class="sheet">
        <h2>Settings</h2>
        <nav class="categories" role="tablist" aria-label="Settings">
          ${settingTabs.map((tab,i)=>`<button role="tab" id="tab-${tab}" aria-controls="${tab}"
            aria-selected="${i===0}" tabindex="${i===0?0:-1}" data-do="${tab}">${tabNames[tab]}</button>`).join('')}
        </nav>
        <div id="driving" role="tabpanel" aria-labelledby="tab-driving">
        <div class="setting-list">
          <div>Steering <strong id="response"></strong>${pair('response','steering response')}</div>
          <div>Speed unit <strong id="speedUnit"></strong>${pair('unit','speed unit')}</div>
          <div>Weather <strong id="conditions"></strong>${pair('weather','weather')}</div>
          <div>Time of day <strong id="daytime"></strong>${pair('sun','time of day')}</div>
          ${toggle('ghost','Personal best ghost')}
          ${toggle('touch','Touch controls')}
          ${toggle('rumble','Controller vibration')}
        </div>
        <p class="credits">Driving and photo mode inspired by <a href="https://github.com/Leonxlnx/Strada" target="_blank" rel="noopener noreferrer">Strada by Leonxlnx</a>.<br>
          Textures and forest HDR from <a href="https://polyhaven.com/" target="_blank" rel="noopener noreferrer">Poly Haven</a>. Sound made with Earshot.</p>
        </div>
        <div id="cameraView" role="tabpanel" aria-labelledby="tab-cameraView" hidden>
        <div class="setting-list">
          <div>View <strong id="view"></strong>${pair('view','camera')}</div>
          ${adjust('lensOffset','Field of view',-8,12)}
          ${adjust('speedZoom','Widen at speed',0,125,5)}
          ${adjust('seatHeight','Seat height',-3,3)}
          ${adjust('seatForward','Move seat forward',0,8)}
          ${adjust('headMotion','Driver head motion',0,100,5)}
          ${toggle('blur','Motion blur')}
          ${toggle('hud','Driving instruments')}
          <button data-do="resetCamera">Restore camera${svg('restart')}</button>
        </div>
        <p class="credits" id="cameraNote"></p>
        </div>
        <div id="sound" role="tabpanel" aria-labelledby="tab-sound" hidden>
        <div class="setting-list">
          <div><label for="volume">Master <b id="level"></b></label>
            ${tool('audio','sound','Mute sound')}<input type="range" id="volume" min="0" max="100" step="1"></div>
          ${channelKeys.map(k=>`<div><label for="mix-${k}">${channels[k]}</label><strong id="gain-${k}"></strong>
            <input type="range" id="mix-${k}" min="0" max="100" step="1"></div>`).join('')}
          <button data-do="resetMix">Restore mix${svg('restart')}</button>
        </div>
        </div>
        <div id="graphics" role="tabpanel" aria-labelledby="tab-graphics" hidden>
        <div class="setting-list">
          <button data-do="mobile">Use Mobile preset<strong>Auto scale</strong>${svg('right')}</button>
          <button data-do="lite">Use Lite preset<strong>Low power</strong>${svg('right')}</button>
          <div>Preset<strong id="preset"></strong>${pair('quality','preset')}</div>
          <div>Render scale<strong id="scale"></strong>${pair('scale','render scale')}</div>
          ${toggle('cap30','Limit to 30 FPS')}
          ${features.map(k=>toggle(k,featureNames[k])).join('')}
          ${toggle('blur','Motion blur')}
          <div>Anti-aliasing<strong id="aa"></strong>${pair('aa','anti-aliasing mode')}</div>
          <div>Reflections<strong id="reflections"></strong>${pair('reflections','reflection level')}</div>
          <div>Lighting &amp; shadows<strong id="light"></strong>${pair('light','lighting level')}</div>
          <div>Clouds<strong id="clouds"></strong>${pair('clouds','cloud quality')}</div>
          <div>Parallax mapping<strong id="relief"></strong>${pair('relief','parallax detail')}</div>
          <div>Ambient occlusion<strong id="ambient"></strong>${pair('ambient','occlusion level')}</div>
          <div>Vegetation<strong id="vegetation"></strong>${pair('vegetation','vegetation detail')}</div>
        </div>
        <p class="credits"><span id="pixels"></span><br>Choosing a preset replaces your custom graphics settings.</p>
        </div>
      </div>
    </section>
    <section id="controls" class="page panel" hidden>
      ${back()}
      <div class="sheet">
        <h2>Controls</h2>
        <div class="guides"><button data-do="guide0">Keyboard</button><button data-do="guide1">Gamepad</button><button data-do="guide2">Touch</button></div>
        <div id="guide">${help}</div>
        <p class="tip"><b>Drift entry</b> Brake before the bend, turn in and tap the handbrake. Add throttle to deepen the slide. Centre the steering to exit, or hold opposite lock to link turns.</p>
        <p class="tip"><b>Corner practice</b> Choose it in the event list or press T from the main menu. R restarts the turn. N selects the next one. U switches mph and km/h.</p>
        <p class="tip">Link opposite slides for a multiplier. Drive straight for 1.25 s to bank your chain. A hard hit loses it.</p>
      </div>
    </section>
    <section id="pause" class="page panel" hidden>
      <div class="sheet compact">
        <small id="pauseRoute">${courses[course.id]}</small>
        <h2 id="pauseTitle">Paused</h2>
        ${submit('resume','Resume')}
        ${menu('restart','Restart run','restart')}
        ${menu('nextTurn',course.id==='aoba'?'Next bend':'Next hairpin','right','N')}
        ${menu('photo','Photo mode','camera','P')}
        ${menu('fullscreen','Fullscreen','screen','F')}
        ${menu('controls','Controls','key')}
        ${menu('settings','Settings','settings')}
        ${menu('home','Main menu','left')}
      </div>
    </section>
    <section id="result" class="page panel" hidden>
      <div class="sheet compact">
        <small id="resultEvent"></small>
        <h2 id="verdict"></h2>
        <div id="times">${stat('Time','finalTime')}${stat('Drift points','finalPoints')}</div>
        <div id="summary"></div>
        ${submit('restart','Run again')}
        ${menu('nextTurn',course.id==='aoba'?'Next bend':'Next hairpin','right','N')}
        ${menu('replay','Replay','play')}
        ${menu('home','Main menu','left')}
      </div>
    </section>
    <section id="photo" class="page" hidden>
      <div id="photoControls">
        ${back()}
        <div class="tools">
          ${tool('sun','sun','Change lighting')}
          ${tool('weather','cloud','Change weather')}
          ${tool('hide','eye','Hide controls (H)')}
          ${tool('snap','save','Save photograph (Enter)','<span>Save photo</span>')}
        </div>
        <div class="photo-bottom">
          <label>Zoom<input id="zoom" type="range" min="0" max="100" step=".5"></label>
          <label>Aperture <output for="aperture" id="fStop">ƒ/2</output><input id="aperture" type="range" min="0" max="9" step="1"></label>
          <label>Exposure<input id="exposure" type="range" min="-20" max="20" step="1"></label>
          <button data-do="reframe">${svg('restart')}Reset</button>
        </div>
        <div id="photoHint">Drag to orbit　·　Tap to focus</div>
        <i id="focusMark"></i>
        <i id="developing"></i>
      </div>
    </section>
    <section id="replay" class="page" hidden>
      ${back()}
      <div class="tools">${tool('photo','camera','Photo mode (P)')}${tool('hide','eye','Hide controls (H)')}</div>
      <div class="scrub">
        ${tool('playback','pause','Play or pause')}<span id="replayClock"></span>
        <input id="playhead" type="range" min="0" value="0" max="1000">
        <button data-do="rate" id="rate">1×</button><button data-do="shot" id="angle">Trackside</button>
      </div>
    </section>
    <div id="toast" role="status"></div>
  `
}
