import {clamp,sin,hypot} from './land.js'
// All sounds are generated locally. The only loops are filtered noise.
export function audio(){
 const ctx=new AudioContext(),master=ctx.createGain(),buf=ctx.createBuffer(1,ctx.sampleRate*5,ctx.sampleRate)
 master.gain.value=0;master.connect(ctx.destination)
 let a=buf.getChannelData(0)
 for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
 function voice(freq,vol,duration,noise=false,x=0,z=0){
 let o=noise?ctx.createBufferSource():ctx.createOscillator(),filter=ctx.createBiquadFilter(),g=ctx.createGain(),p=ctx.createPanner()
 if(noise){o.buffer=buf;o.loop=true;filter.frequency.value=freq}
 else{o.frequency.value=freq;filter.frequency.value=5000}
 p.refDistance=6;p.setPosition(x,1,z);o.connect(filter).connect(g).connect(p).connect(master)
 const now=ctx.currentTime;g.gain.value=vol
 o.start();if(duration){g.gain.setValueAtTime(.0001,now);g.gain.linearRampToValueAtTime(vol,now+.016);g.gain.exponentialRampToValueAtTime(.0001,now+duration);o.stop(now+duration+.05)}
 return {g,p,filter}
 }
 let surf=voice(630,0,0,true),wind=voice(390,0,0,true),radio=voice(3300,0,0,true,-87,4),motor=voice(66,0,0,false,0,-110),rain=voice(4700,0,0,true)
 let foot=0,call=0
 const sound=(hz=540,v=.1,d=.24,noise=false)=>voice(hz,v,d,noise,0,0)
 function update(s,t,d,weather,volume){
 let {x,z}=s,L=ctx.listener
 L.setPosition(x,1,z);L.setOrientation(-sin(s.yaw),0,-Math.cos(s.yaw),0,1,0)
 const set=(v,n)=>v.g.gain.setTargetAtTime(n,ctx.currentTime,.15)
 master.gain.setTargetAtTime(volume,ctx.currentTime,.15)
 let r=hypot(x/139,z/178)||.01
 surf.p.setPosition(x/r,0,z/r);surf.p.refDistance=24
 set(surf,.43+.23*sin(t*1.28));set(wind,.12+.13*clamp(-z/95)+.04*sin(t));set(radio,.13*(.5+.4*sin(t*6)));set(rain,weather===2?.16:0);set(motor,s.flags.power?.12:0)
 foot+=d
 if(foot>1.78){
 foot=0
 let metal=s.stair>0,wood=absDeck(x,z),cave=x>120,forest=x< -47
 voice(metal?1800:wood?540:cave?2800:forest?1920:920,.39,.16,true,x,z)
 if(metal||wood)voice(metal?380:137,.076,.19,false,x,z)
 if(cave)voice(1440,.14,.47,true,x+1,z)
 }
 if(t>call){call=t+5+Math.random()*7
 if(x>120)voice(860,.042,.25,false,151,4)
 else if(x< -45)voice(1690,.04,.21,false,x+7,z-6)
 else if(z>100)voice(102,.03,1.5,false,0,158)
 }
 }
 return {ctx,update,fx:(s,hz,d=.28,v=.11)=>voice(hz,v,d,false,s.x,s.z)}
}
function absDeck(x,z){return Math.abs(x)<2.4&&(z>146||z< -138)}
