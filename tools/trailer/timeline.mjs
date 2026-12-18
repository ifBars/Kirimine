// ONE MORE / 24 Hz negative. The time arguments are frames on the edit,
// the run arguments are seconds (or course metres) in the game simulation.
// Axes for all mounts are right, up, forward in metres. All FOVs are vertical.
export const edit=[]
let at=0
const insert=(type,id,n,values={})=>{edit.push({type,id,at,n,...values});at+=n}
const black=(id,n)=>insert('black',id,n)
const plate=(id,n,values)=>insert('plate',id,n,values)
const wet={sky:'rain',night:true},sun={sky:'shower'}
const coupe={model:'tsuru',paint:1}
const beam={space:'fixed',eye:[-3.92,5.8,2876],target:'fixed',aim:[.08,.24,2874.68],fov:57,bank:0,roll:-4,shake:.5,focus:6.3,stop:3,samples:22,shutter:137}
const hairpin={run:'duel',...sun,clock:16}
const inside={view:'driver',fov:54,tilt:0,shake:.84,stop:0}
black('question',48)
plate('defeat',24,{...beam,...wet,run:'miss',time:2.235,speedMap:[[0,1.16],[.24,.84],[.44,.48],[.59,.52],[.81,.985],[1,1.27]]})
black('distance',45)
plate('needle',11,{...inside,...wet,run:'sprint',time:.9,tilt:-24.6,pan:7.5,fov:15,shake:1,focus:.695,stop:4})
plate('cutback',16,{...sun,run:'slide0',time:4.13,eye:[-1.88,.36,-2.22],aim:[-.84,.32,-1.17],fov:32,roll:-6,bank:.8,stop:5,shake:.95,samples:18})
black('loss',42)
plate('spray',15,{...wet,station:461,lead:.47,eye:[-.27,.69,-6.85],aim:[-.22,.76,-.8],fov:20,roll:2,stop:4,shake:.98})
plate('noise',19,{...wet,station:694,lead:.39,space:'fixed',eye:[3.99,.32,709],target:'fixed',aim:[.2,.61,703],fov:37,stop:5,bank:0,roll:-2,shake:.84,samples:24,shutter:123})
black('hairpin',38)
plate('ember',66,{...wet,run:'hold0',time:2.75,eye:[-1.38,.76,-2.94],eye2:[-.66,.77,-3.11],aim:[-.66,.675,-2.13],aim2:[-.55,.668,-2.15],focus:1.21,focus2:.955,fov:22,brake:.47,bank:1,shake:.09,samples:20,stop:6,light:.8,ease:true})
black('starter',12)
// Road and opponents. No demonstration UI or text interrupts the descent.
plate('ridge',72,{station:1120,space:'fixed',eye:[-5.8,15.6,1114],eye2:[4.2,26.1,1128],target:'horizon',aim:[65,8.1,-80],aim2:[52,9,-82],fov:23.5,fov2:21,focus:105,unseen:true,shake:0,bank:0,speed:.74,stop:2,light:.88})
plate('release',24,{...sun,run:'launch',time:.34,eye:[-1.65,.272,-2.97],eye2:[-1.93,.305,-3.66],aim:[-.794,.398,-1],aim2:[-.56,.46,-.64],fov:26,focus:2.01,focus2:2.96,stop:4,shake:.85,samples:20})
plate('grid',48,{...sun,run:'launch',time:1.34,space:'road',eye:[-.04,1.4,-7.4],eye2:[-1.7,1.6,-7.49],aim:[1.35,.635,1.2],aim2:[.69,.81,2],fov:26.4,fov2:30,stop:3,bank:.5,shake:.66})
plate('redline',36,{...coupe,station:363,lead:-.55,eye:[-3.31,.63,3.55],eye2:[-2.57,.48,4.79],aim:[0,.58,.3],aim2:[.01,.53,.17],fov:27.4,fov2:22.9,speed:.77,roll:1.2,stop:4,focus:3.1,focus2:3.3,mic:'nose'})
plate('whistle',48,{...sun,station:715.4,lead:.57,space:'fixed',eye:[3.96,.51,754],target:'fixed',aim:[-.72,.58,738],aim2:[1.3,.54,749.3],fov:21,fov2:48,bank:0,shake:.42,samples:22})
plate('valley',48,{...sun,station:1148.1,lead:.58,space:'fixed',eye:[-7,42,1159],eye2:[-4,35,1167],target:'fixed',aim:[1,.2,1164],aim2:[-.21,.2,1171],up:[.86,0,-.4],focus:38,fov:48,bank:0,shake:.04,stop:2,speed:.87})
plate('glove',12,{...inside,station:516,pan:19,tilt:-23,tilt2:-23,fov:21,focus:.56,stop:3,speed:.72})
plate('spear',48,{station:468,lead:.66,eye:[1.91,.56,5.05],eye2:[-.75,.4,5.23],aim:[0,.67,.55],aim2:[0,.62,.39],fov:22.5,focus:4.16,stop:5,speed:.82,shake:.4,roll:-1,roll2:1.5,mic:'nose'})
plate('lids',48,{...coupe,...sun,station:2017,eye:[1.35,.79,3.49],eye2:[2.24,.587,5.74],aim:[.27,.61,1.79],aim2:[0,.59,.56],speed:.65,fov:21.8,shake:.25,stop:4,focus:1.9,focus2:5.5,samples:18,mic:'nose'})
plate('fog',24,{...coupe,sky:'fog',station:318,eye:[-1.44,.64,-3.89],eye2:[-1.74,.64,-4.3],aim:[-.5,.59,-1.72],fov:24,roll:-3,focus:2.6,stop:4})
plate('precipitation',36,{sky:'rain',station:324,lead:.48,space:'line',eye:[-.37,2.69,-7.41],aim:[.08,.67,1.84],fov:32,fov2:30,shake:.72,stop:1})
plate('wipers',24,{...wet,...inside,station:475,lead:.49,tilt:-1.2,shake:1.15})
plate('ruby',12,{...coupe,...wet,station:2041,eye:[1.87,.53,-3.14],aim:[.34,.589,-2.1],fov:23,focus:1.57,stop:4,roll:-4,samples:18})
// A single race clock through the gallery. Light from the far portal replaces
// the black flash. The stop lights and moving painted bands carry the cut.
let clock=0
function follow(id,n,until,mount){
  plate(id,n,{...hairpin,...mount,time:clock,speed:(until-clock)*24/n})
  clock=until
}
follow('gallery',36,1.5,{...wet,space:'road',eye:[-.63,.74,-7.57],eye2:[.71,.65,-7.24],target:'road',aim:[1,.79,1.9],aim2:[.68,.87,2.2],fov:30,bank:.55,roll:1,shake:.84,shutter:194,samples:18})
follow('bands',12,1.96,{...wet,eye:[-1.46,.61,-3.71],eye2:[-1.74,.53,-3.23],aim:[-.775,.654,-1.807],aim2:[-.784,.6,-1.675],fov:23.7,focus:1.79,roll:-3.4,bank:.76,shake:.83,stop:4,samples:22})
follow('brake',36,2.90,{space:'road',eye:[-.95,.429,9.27],eye2:[-.68,.356,5.22],aim:[.14,.595,.57],fov:17.65,fov2:23.6,roll:1.75,roll2:-1.9,focus:8.3,focus2:5.02,bank:.14,stop:4,mic:'nose',shutter:198})
follow('flick',12,3.30,{...inside,pan:1,tilt:-21.5,fov:22,roll:2.5,focus:.68,stop:4})
follow('commit',36,4.66,{space:'line',eye:[-.49,1.21,-6.69],eye2:[.8,1.13,-6.38],aim:[-.3,.91,.4],target:'line',fov:26.5,roll:0,roll2:-2.6,shake:.7,samples:16})
// Look out of the right window as the inside line opens up. Both cars
// stay in frame as they draw level. The red left lamp and white rear corner
// are closest at t=6.18. The close-up stays on this side of the pair.
follow('opposite',24,5.36,{...inside,eye:[.37,1.014,-.163],target:'other',aim:[0,.671,.11],tilt:-5,pan:-2.5,fov:43,bank:.64,shake:.67})
follow('hold',48,5.99,{space:'pair',eye:[-3.15,.847,9.12],eye2:[.24,.45,7.39],target:'pair',aim:[-.2,.63,.05],aim2:[-.63,.585,.71],fov:23.13,fov2:25.4,stop:4,focus:8.65,focus2:6.55,roll:-2,roll2:1.8,shake:.24,samples:18})
follow('skim',16,6.32,{space:'other',eye:[-.554,.888,2.9],eye2:[-.804,.823,3.428],target:'other',aim:[-1.27,.59,1.13],aim2:[-.962,.506,2.14],fov:43,fov2:34.8,roll:2.2,stop:4,shake:.61,samples:24,shutter:132})
follow('arc',24,6.98,{space:'pair',eye:[-.41,12.11,2.24],eye2:[-.1,15.79,2.7],up:[-.88,0,-.46],aim:[-.15,.22,.05],target:'pair',bank:0,fov:28.6,fov2:33,shake:.12,stop:2})
follow('exit',44,8.43,{space:'other',eye:[-1.25,.872,.626],eye2:[-1.37,.561,-.654],aim:[.09,.712,.26],fov:25.7,fov2:19.4,roll:-2.6,roll2:-1,shake:.53})
// White stays in front from the hairpin all the way through the beam.
plate('chase',48,{...sun,station:2503,lead:-.308,space:'other',eye:[.521,2.21,-7.323],eye2:[1.58,1.32,-4.98],aim:[.35,.732,3.15],target:'other',fov:31.5,fov2:34.66,shake:.62,samples:16})
plate('gain',24,{...sun,run:'sprint',time:.06,space:'line',eye:[1.439,.314,.946],aim:[2.288,.62,-5.82],target:'line',fov:24.7,roll:1.4,shake:1,stop:2,samples:20})
plate('beside',36,{...sun,run:'sprint',time:1.06,speed:.62,space:'pair',eye:[-2.32,.543,13.221],eye2:[-.87,.492,12.01],target:'pair',aim:[-.05,.51,.24],fov:16.45,stop:3,focus:10.85,focus2:9.93,shake:.42,mic:'nose'})
plate('limiter',12,{...sun,run:'sprint',time:1.99,speed:.53,...inside,tilt:-16.4,pan:4,roll:-1,shake:1.2,fov:29})
plate('win',30,{...sun,...beam,run:'sprint',time:2.255,speedMap:[[0,.87],[.24,.28],[.445,.225],[.65,.93],[1,1]]})
// Stay with the winning run. Cut on the four tail lamps, compensating for
// the Kaido's forward pitch under braking and the different camber at rest.
const lamps=[0,.759,-6.44]
plate('runout',51,{...sun,run:'sprint',time:3.062375,speedMap:[[0,1],[.3,.49],[.777,.391],[1,.39]],
  eye:[-2.119,.565,-11.418],eye2:lamps,aim:[1.12,.852,-.86],aim2:[0,.815,-.3],fov:18.4,fov2:19.74,
  focus:9.29,focus2:4.19,stop:4,bank:.05,roll2:-.34,shake:.04,light:1.076,light2:.312,ease:true,samples:18})
plate('idle',75,{...wet,run:'reprise',time:2.5,eye:lamps,eye2:[3.095,.705,-5.77],aim:[0,.7654,-.3],aim2:[.07,.831,-.265],
  fov:19.74,fov2:19.61,focus:4.19,focus2:4.81,stop:6,bank:.3,roll:-.13,roll2:0,shake:.05,light:.868,light2:1.058,ease:true,samples:16})
plate('again',24,{...wet,station:456.38,space:'fixed',eye:[-4.19,.31,469],target:'car',aim:[0,.684,2.01],aim2:[0,.617,-2.22],bank:0,fov:30,fov2:26,roll:1,roll2:-1,shake:.78,stop:3,focus:6.2,focus2:5.05,speed:1.18,samples:36,shutter:136,light:1.07})
insert('mark','title',156)
export const total=at
