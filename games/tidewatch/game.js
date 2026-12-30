import {prepare,chapter,weatherAt,hourAt,names,sites,record,round,sendReport,target,needs,forecast,advance,nextHour,lookouts,snapLog} from './watch.js'
import {cadence,classify,meter,controls,download} from './performance.js'
import {build} from './view.js'
import {audio} from './sound.js'
import {PI,tau,clamp,mix,sin,cos,hypot,abs,atan2,grid,sample,water,open,gate,bridge,onDeck,items,at,roads,places,task,route,count,startState,restore} from './land.js'
const $=id=>document.getElementById(id),on=(id,f)=>$(id).onclick=f,hide=(id,b)=>$(id).hidden=b
const canvas=document.createElement('canvas'),touch=matchMedia('(any-pointer:coarse)').matches
const mobileDevice=matchMedia('(pointer:coarse)').matches||navigator.userAgentData?.mobile===true||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
const due=cadence(),stats=meter()
let device,exporting=false
controls()
items.push(...sites)
const prefs={mode:"walk",pacing:'auto',quality:'auto',volume:.35,sensitivity:1,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,showHud:false,hard:false,lock:!touch,aim:true,north:true,invert:false,toggle:false,fov:touch?72:63,bob:50,stats:false,slot:'1'}
const prefix='xs-tidewatch-白岬-', settings={...prefs}
try{let old=JSON.parse(localStorage.getItem(prefix+'settings'));for(let k in prefs)if(typeof old?.[k]===typeof prefs[k])settings[k]=old[k]}catch{}
if(new URLSearchParams(location.search).get('cinematic')==='1')settings.quality='cinematic'
let cinema=false
let level=({low:0,medium:1,high:2,ultra:3,cinematic:3})[settings.quality]??(mobileDevice?1:2)
if(new URLSearchParams(location.search).get('stats')==='1')settings.stats=true
const limit=()=>settings.pacing==='30'?30:settings.pacing==='60'||cinema?60:mobileDevice||level===0?30:144
let game,s=startState(),active=false,pause=null,broken=false,photo=null,film=-1,sound,look=null,hidden=false,flash=false,scope=0,lost=false,run=false,region='',zoneEnd=0,until=0,near,goal,age=0,step=0,jump=0,vy=0,eye=null,vx=0,vz=0,fps=0,res=1,lastSave=0,lastUI=0,last=0,lastRender=0,weather=0,clock=17,started=0,tuning,answer=false,staticChart
let keys=new Set(),stick={x:0,y:0},view={x:0,z:0,zoom:1}
const slotKey=()=>prefix+settings.slot
function read(){
 broken=false
 try{
 let data=localStorage.getItem(slotKey())||(settings.slot==='1'&&localStorage.getItem('xs-tidewatch-v1'))
 s=restore(data?JSON.parse(data):null)
 }catch{broken=true;s=startState()}
 prepare(s)
 if(!game.safe(s.x,s.z,s)||s.stair&&!s.flags.power)home()
}
function save(){
 if(!active||broken||touring)return
 try{localStorage.setItem(slotKey(),JSON.stringify(s))}catch{broken=true;say('无法写入存档，请保持页面开启。')}
}
function home(){Object.assign(s,{x:0,z:162,yaw:0,pitch:-.04,stair:0});eye=null;stop()}
function say(msg,seconds=5){$('notice').textContent=msg;until=age+seconds}
function stop(){keys.clear();look=null;stick={x:0,y:0};vx=vz=jump=vy=0;run=false;$('joystick').style.cssText='';$('run').textContent='跑'}
function unlock(){if(document.pointerLockElement)document.exitPointerLock?.()}
function face(p,target){return atan2(p.x-target.x,p.z-target.z)}
const wrap=x=>atan2(sin(x),cos(x)), stamp=h=>[Math.floor(h)%24,Math.floor(h*60)%60].map(n=>String(n).padStart(2,'0')).join(':')
function locate(){return places.reduce((a,b)=>hypot(s.x-b[1],s.z-b[2])<hypot(s.x-a[1],s.z-a[2])?b:a)[0]}
function choose(){
 let r=route(s),idx=count(s)===3?3:[s.track,0,1,2].find(k=>k<3&&!s.flags[r[k][2]])
 s.track=idx;goal=target(s)||at(r[idx][1])
 $('objectives').textContent=target(s)?'巡查 · '+goal.name:s.flags.north?'白岬值班室 · 查看来信':r[idx][0];$('count').textContent=count(s)+' / 3'
}
function pick(){
 if(s.stair)return s.stair===1?at('lens'):null
 let best=Infinity,winner=null
 for(let i of items){
 if(i.id==='lens'||(i.kind&&s.flags[i.id]))continue
 let d=hypot(s.x-i.x,s.z-i.z)
 if(d>(i.id==='fuse'?4.3:3.65))continue
 let angle=abs(wrap(face(s,i)-s.yaw))
 if((d>.86&&angle>1.06)||!game.sight(s,i))continue
 let score=d+angle*1.6+(i===goal?-1:0)
 if(score<best){best=score;winner=i}
 }
 return winner
}
function hud(){
 let loc=locate()
 if(loc!==region){region=loc;zoneEnd=age+4;if(!s.visited.includes(loc))s.visited.push(loc)}
 choose();near=pick()
 hide('interact',!near&&!s.stair);$('interact').disabled=!near&&!s.stair
 $('interact').textContent=s.flags.complete&&s.stair===1?'灯塔值班室':s.stair&&!near?'下塔':near?(near.name+(touch?'':'　E')):''
 $('location').textContent=s.stair?'白岬灯塔 · '+Math.round(100*s.stair)+'%':loc
 hide('location',age>zoneEnd&&!s.stair)
 let b=((Math.round(-s.yaw*180/PI)%360)+360)%360
 $('compass-label').textContent=['北','东北','东','东南','南','西南','西','西北'][Math.round(b/45)%8]+' '+b+'°'+(settings.hard?'':'　◇ '+Math.round(hypot(s.x-goal.x,s.z-goal.z))+' m')
 document.querySelector('.compass').hidden=!settings.north
 $('compass-needle').style.transform='translateX('+clamp(wrap(s.yaw-face(s,goal))*65,-64,64)+'px)'
 hide('compass-needle',settings.hard)
 document.querySelector('.reticle').hidden=!settings.aim
 $('tide-status').textContent=(open(s.time)?'东礁可通行':'东礁封闭')+(sin(s.time*tau/260)>0?' ↓':' ↑')
 $('clock-status').textContent=stamp(clock);$('weather-status').textContent=names[weather]
 $('body-state').textContent=settings.mode==='hike'?'体力 '+Math.ceil(s.duty.energy)+' · 保暖 '+Math.ceil(s.duty.warm)+'　':''
 if(age>until)$('notice').textContent=settings.mode==='hike'&&s.duty.warm<25?'有点冷了。进屋避风，或去营地休息。':''
 hide('movement-hint',!settings.showHud&&age-started>8)
 $('fps').textContent=settings.stats&&!photo&&film<0?Math.round(window.__tidewatchPerf?.fps||0)+' fps · '+game.renderer.info.render.calls+' 批 · '+Math.round(game.renderer.getPixelRatio()*100)+'%':''
}
function enter(d){
 stop();unlock();pause=$(d)
 if(d==='watch'){$('watch').scrollTop=0;station()}
 if(d==='map')chart()
 if(d==='journal-dialog')logbook()
 if(d==='settings')for(let k in prefs)$(k)[typeof prefs[k]==='boolean'?'checked':'value']=settings[k]
 hide('return-harbor',!active);pause.showModal()
}
function leave(){if(!pause)return;stats.resume();lastRender=performance.now();pause.close();pause=null;last=performance.now();stop();if(active)$('world').focus()}
document.querySelectorAll('dialog').forEach(d=>{
 d.querySelector('[data-close]').onclick=leave
 d.oncancel=e=>{e.preventDefault();leave()}
})

let touring=false,autoTour=false,tourTime=0,shot=0,answeredUntil=-1
for(const [i,[name]] of lookouts.entries())$('scene-pick').add(new Option(name,i))
function frameShot(i){
 const [,x,y,z,u,v,w]=lookouts[i]
 shot=i;tourTime=0
 if(touring)$('hour').value=[17.35,7.15,17.7,11.6,21.1,6.65][i]
 Object.assign(photo,{x,y,z,yaw:Math.atan2(x-u,z-w),pitch:Math.atan2(v-y,hypot(x-u,z-w))})
 $('scene-pick').value=String(i)
 $('zoom').value=52
}
function glide(enable){
 autoTour=enable;tourTime=0
 $('drift').textContent=enable?'停止巡景':'自动巡景'
 if(enable)frameShot(shot)
}
$('scene-pick').onchange=e=>{glide(false);if(e.target.value!=='')frameShot(+e.target.value)}
on('drift',()=>glide(!autoTour))
on('tour',()=>{
 touring=true;active=true;hide('landing',true);picture()
 $('hour').value=17.35;$('sky').selectedIndex=0;glide(true)
})
function station(){
 const d=s.duty,base=s.flags.complete&&s.stair===1
 const [,person,request]=round(s)
 $('forecast').textContent='第 '+(Math.floor((s.age+17*180)/4320)+1)+' 日　'+stamp(hourAt(s.age))+'　'+forecast(s)
 $('mail').textContent=!s.flags.complete?'灯室尚未供电。先找齐三笔潮位记录，再校准透镜。':!s.flags.north?'接驳船的灯亮了。先去北屿读一读最后那页名册。':
 '第 '+(d.shift+1)+' 班　/　'+person+'　'+(d.posted?'已巡查，回塔顶发送报告。':request)
 $('track-duty').disabled=!s.flags.complete
 $('track-duty').textContent=d.tracking?'取消追踪':'追踪委托'
 $('send').disabled=!base||!d.posted
 for(const key of ['lamp-color','dawn','evening','plot'])$(key).disabled=!base
 $('lamp-color').textContent=d.lamp==='gold'?'切至月白灯':'切至琥珀灯'
 hide('retire',!s.stair)
 $('radio').textContent=base?'灯室在线 · 87.3 MHz　/　'+(d.lamp==='gold'?'琥珀灯':'月白灯'):'前往点亮后的塔顶，可使用发报台、灯色和海图标记。'
 const letters=$('letters');letters.replaceChildren()
 for(const [k,name,line] of chapter.filter(([k])=>s.flags[k]).reverse()){
   let a=document.createElement('article'),b=document.createElement('strong'),p=document.createElement('p')
   b.textContent=name;p.textContent=line;a.append(b,p);letters.append(a)
 }
}
on('track-duty',()=>{s.duty.tracking=!s.duty.tracking;choose();save();leave()})
on('plot',()=>{
 const i=target(s)||at(s.flags.north?round(s)[0]:'north')
 s.marks.push([i.x,i.z]);save();leave();view={x:0,z:0,zoom:1};enter('map')
})
on('send',()=>{
 const response=sendReport(s)
 if(!response)return
 answeredUntil=age+12;choose();save();station()
 $('radio').textContent='海上回电　/　'+response
 sound?.fx(s,116,1.6,.17)
})
on('lamp-color',()=>{
 s.duty.lamp=s.duty.lamp==='gold'?'white':'gold';save();station()
})
for(const [id,h] of [['dawn',6.2],['evening',17.65]])on(id,()=>{
 advance(s,nextHour(s,h));s.duty.warm=s.duty.energy=100;save();station()
})
on('retire',()=>{leave();descend()})
function descend(){Object.assign(s,{x:0,z:-103,stair:0,yaw:PI});eye=null;stop();save()}

function logbook(){
 const box=$('journal-content');box.replaceChildren()
 function row(a,b){let art=document.createElement('article');art.className='entry'
 let h=document.createElement('h3'),p=document.createElement('p');h.textContent=a;p.textContent=b;art.append(h,p);box.append(art)}
 row('白岬来信 · '+chapter.filter(([k])=>s.flags[k]).length+' / 9','按 L 阅读信件与当班预报。已完成 '+s.duty.shift+' 班。')
 row('风景簿 · 最近 36 种组合',s.duty.photos.slice(-6).join('　')||'按 C 保存不同地点、时刻和天气的照片。')
 route(s).forEach(([name,id,key],k)=>{
 let b=document.createElement('button');b.textContent=(s.flags[key]?'✓ ':s.track===k?'◇ ':'追踪　')+name
 b.disabled=k===3&&count(s)<3||k<3&&s.flags[key];b.onclick=()=>{s.duty.tracking=false;s.track=k;choose();leave()};box.append(b)})
 let list=items.filter(i=>i.kind&&s.flags[i.id])
 row('拾遗　'+list.length+' / 34', ['手记','相片','漂流瓶','贝壳','电讯'].map(k=>k+' '+list.filter(i=>i.kind===k).length).join('　')+'。拾齐后再去北屿。')
 if(list.length===34&&s.flags.north)row('附页 · 最后一个名字','海面响起第十五声汽笛。有人在接驳名册下补了一行小字，「白岬仍有一人值守。明早接他。」')
 for(let line of s.log.slice().reverse())if(Array.isArray(line))row(...line)
}
function use(){
 if(pause||!active||photo||film>=0||lost)return
 near=pick()
 if(s.stair===1&&s.flags.complete){enter('watch');return}
 if(s.stair&&!near){descend();return}
 if(!near)return
 let id=near.id
 if(near.story){
   const pending=s.flags.north&&round(s)[0]===id&&!s.duty.posted
   if(pending&&id==='barometer'){
     tuning=id;enter('tune')
     $('tune-title').textContent='观测站 · 气压校准'
     $('clue').textContent='海平面基准为 1013 hPa。仪器比基准低 7 hPa，请输入修正后的读数。'
     const d=$('dial');d.min=992;d.max=1024;d.value=1006
     d.oninput=()=>{$('reading').value=d.value+' hPa'};d.oninput();return
   }
   say(record(s,id),7);choose();save();sound?.fx(s,420);if(id==='cliff')binocular();return
 }
 if((id==='pines'&&s.flags.note||id==='lens')&&!s.flags[id]){
 tuning=id;enter('tune');let lens=id==='lens'
 $('tune-title').textContent=near.name;$('clue').textContent=lens?'转动方位环，校准至电闸标定的 042°。':'雨衣内衬的数字是 87.3 MHz。保持接收频率一致。'
 let d=$('dial');d.min=lens?0:860;d.max=lens?90:889;d.value=d.min;d.oninput=()=>{$('reading').value=lens?d.value+'°':(d.value/10).toFixed(1)+' MHz'};d.oninput();return
 }
 act(id)
}
on('tuned',()=>{let v=+$('dial').value
 if(tuning==='barometer'){
   if(v!==1013){$('clue').textContent='从 1006 加回 7 hPa，指针应当与基准重合。';return}
   leave();say(record(s,tuning),7);choose();save();sound?.fx(s,420);return
 }
 if(v!==(tuning==='lens'?42:873)){$('clue').textContent=tuning==='lens'?'刻度偏离 042°，再试一次。':'仍有杂音，调至 87.3 MHz。';return}leave();act(tuning,v)})
function act(id,v){
 let old=s.flags[id],text=task(s,id,v)
 if(!old&&s.flags[id]){
 s.log.push([at(id).name,text]);sound?.fx(s,670);if(id==='lens'){film=0;answer=false;stop();unlock();hide('hud',true);hide('skip',false);hide('caption',false);scope=0;hide('bin',true)}
 }
 if(id==='camp')s.duty.warm=s.duty.energy=100
 if(id==='north')s.duty.tracking=true
 if(id==='lens'&&s.flags.complete)s.duty.tracking=true
 if(id==='scope')binocular()
 if(id==='stair'&&s.stair){s.yaw=-PI/2;s.pitch=-.23}
 say(text,7);choose();save()
}
function binocular(){scope=scope?0:3;hide('bin',!scope);say(scope?'望远镜 · 滚轮缩放，再按 B 或点望远镜退出。':'已收起望远镜。')}
function chart(){
 let c=$('chart'),p=c.getContext('2d'),k=view.zoom
 if(!staticChart){
 staticChart=document.createElement('canvas');staticChart.width=staticChart.height=480
 let g=staticChart.getContext('2d')
 for(let x=-240;x<240;x++)for(let z=-240;z<240;z++){
 let y=sample(game.grid,x,z),line=y>0&&Math.floor(y/3)!==Math.floor(sample(game.grid,x+1,z+1)/3)
 g.fillStyle=line?'#99875c':y< -3?'#3e6b70':y<.1?'#69918a':y<2?'#d2bb85':y<10?'#bcb988':'#a7ab78'
 g.fillRect(x+240,z+240,1,1)
 }}
 p.fillStyle='#3e6b70';p.fillRect(0,0,640,500)
 p.save();p.translate(320+view.x,250+view.z);p.scale(k,k);p.drawImage(staticChart,-240,-240)
 p.strokeStyle='#f7e5bb40';p.lineWidth=.7
 for(let i=-300;i<=300;i+=40){p.beginPath();p.moveTo(-320,i);p.lineTo(320,i);p.moveTo(i,-250);p.lineTo(i,250);p.stroke()}
 for(let path of roads){p.beginPath();for(let [x,z] of path)p.lineTo(x,z);p.strokeStyle='#784d30';p.lineWidth=1.8;p.stroke()}
 for(let [x,z,u,v,ok] of [[118,4,145,4,open(s.time)],[0,-151,0,-193,s.flags.complete]]){
 p.beginPath();p.moveTo(x,z);p.lineTo(u,v);p.lineWidth=3;p.strokeStyle=ok?'#266850':'#b33723';p.stroke()
 }
 p.font='bold '+15/k+'px sans-serif';p.lineWidth=3/k;p.strokeStyle='#f0e0be';p.fillStyle='#162f31'
 for(let [i,[name,x,z]] of places.entries()){
 if(i>3&&!s.visited.includes(name)&&!s.flags.ruler)continue
 let txt=s.visited.includes(name)?name:'◇ '+name
 p.strokeText(txt,x+4/k,z-6/k);p.fillText(txt,x+4/k,z-6/k)
 }
 for(const i of sites){
   if((i===goal&&!settings.hard)||s.flags[i.id]){p.fillStyle='#113d39';p.fillText(s.flags[i.id]?'✓':'◇',i.x,i.z)}
 }
 for(let [x,z] of s.marks){p.fillStyle='#9a2518';p.fillText('✕',x-6/k,z+6/k)}
 if(!settings.hard){
 p.strokeStyle='#ffdf71';p.beginPath();p.arc(goal.x,goal.z,10/k,0,tau);p.stroke()
 p.translate(s.x,s.z);p.rotate(-s.yaw);p.scale(1/k,1/k);p.beginPath();p.moveTo(0,-14);p.lineTo(8,9);p.lineTo(0,6);p.lineTo(-8,9);p.closePath();p.fillStyle='#152b31';p.fill();p.stroke()
 }
 p.restore();p.fillStyle='#f4e1ab';p.font='bold 19px serif';p.fillText('↑ 北',18,29)
 $('chart-readout').textContent=region+(settings.hard?'':' · '+Math.round(s.x)+' / '+Math.round(s.z))
 $('tide-readout').textContent=water(s.time).toFixed(2)+' m · '+(open(s.time)?'东礁开放':'东礁关闭，岩岸木凳可等潮')
 $('chart-stations').textContent=route(s).map(([a])=>a.split(' · ')[0]).join('　')+(settings.hard?'':'　黄圈为追踪点')
}
let drag=null
$('chart').onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);drag={x:e.clientX,z:e.clientY,u:view.x,v:view.z}}
$('chart').onpointermove=e=>{if(!drag)return;let k=640/e.target.clientWidth;view.x=clamp(drag.u+(e.clientX-drag.x)*k,-200*view.zoom,200*view.zoom);view.z=clamp(drag.v+(e.clientY-drag.z)*k,-220*view.zoom,220*view.zoom);chart()}
$('chart').onpointerup=e=>{if(drag&&hypot(drag.x-e.clientX,drag.z-e.clientY)<5){s.marks.push([(e.offsetX*640/e.target.clientWidth-320-view.x)/view.zoom,(e.offsetY*500/e.target.clientHeight-250-view.z)/view.zoom]);chart()}drag=null}
$('chart').onpointercancel=()=>drag=null
on('plus',()=>{view.zoom=Math.min(4,view.zoom+.5);chart()});on('minus',()=>{view.zoom=Math.max(1,view.zoom-.5);if(view.zoom===1)view.x=view.z=0;chart()});on('unmark',()=>{s.marks.pop();chart()})

let repaint=false
function resize(){
 repaint=true
 const r=game.renderer
 const ratioCap=mobileDevice?[.55,.72,.9,1.05][level]:[.78,1,1.25,1.55][level]
 r.setPixelRatio(Math.min(devicePixelRatio,ratioCap)*res)
 r.setSize(innerWidth,innerHeight,false)
 game.camera.aspect=innerWidth/innerHeight;game.camera.updateProjectionMatrix()
}
function picture(){
 stop();unlock()
 if(photo){glide(false);photo=null;hide('photo-hud',true);if(touring){touring=active=false;hide('landing',false);hide('hud',true);$('tour').focus();return}$('world').focus();hide('hud',false);hidden=false;canvas.style.cssText='';return}
 $('scene-pick').value='';scope=0;hide('bin',true);photo={...s,y:game.camera.position.y,dy:0}
 hide('hud',true);hide('photo-hud',false)
 $('hour').value=clock;$('zoom').value=settings.fov;$('sky').selectedIndex=weather
}
async function capture(card){
 const r=game.renderer,c=game.camera,ratio=parseFloat($('ratio').value)||innerWidth/innerHeight
 const fromTour=touring,owner=s
 const label=$('scene-pick').selectedIndex?lookouts[shot][0]:places.reduce((a,b)=>hypot(photo.x-b[1],photo.z-b[2])<hypot(photo.x-a[1],photo.z-a[2])?b:a)[0],taken=clock,sky=weather
 let out=document.createElement('canvas'),g=out.getContext('2d')
 out.width=1920;out.height=Math.min(3200,Math.round(1920/ratio))
 try{
 r.setPixelRatio(1);r.setSize(out.width,out.height,false);c.aspect=out.width/out.height;c.updateProjectionMatrix();game.capture()
 g.drawImage(canvas,0,0)
 if(!cinema&&+$('blur').value){g.save();g.filter='blur('+2*$('blur').value+'px)';g.beginPath();g.rect(0,0,out.width,out.height);g.ellipse(960,out.height/2,730,out.height*.35,0,0,tau);g.clip('evenodd');g.drawImage(canvas,0,0);g.restore()}
 if(card){
 let h=out.height;g.strokeStyle='#efe6cb';g.lineWidth=52;g.strokeRect(0,0,1920,h);g.fillStyle='#efe6cb';g.fillRect(0,h-108,1920,108);g.fillStyle='#16373c';g.font='bold 40px serif';g.fillText('潮 痕　 /　白岬群岛　·　'+label,54,h-40);g.font='28px monospace';g.fillText('TIDEWATCH    '+stamp(clock),1510,h-40)
 }
 }finally{resize()}
 const blob=await new Promise(resolve=>out.toBlob(resolve,'image/png'))
 if(!blob)throw Error('无法编码图片')
 download(blob,'白岬-'+Date.now()+'.png')
 if(!fromTour&&owner===s){snapLog(s,label,taken,sky);save()}
}
function idleCapture(card){
 if(exporting||!photo)return
 const target=photo,btn=$(card?'postcard':'snap'),label=btn.textContent
 exporting=true;$('snap').disabled=$('postcard').disabled=true
 btn.textContent='处理中…'
 const run=async()=>{
   try{
     if(photo!==target||lost||document.hidden)return
     await capture(card)
   }catch{
     btn.textContent='导出失败'
     await new Promise(resolve=>setTimeout(resolve,1600))
   }finally{
     btn.textContent=label;exporting=false;$('snap').disabled=$('postcard').disabled=false
   }
 }
 if('requestIdleCallback' in window)requestIdleCallback(run,{timeout:1000})
 else setTimeout(run,60)
}
on('snap',()=>idleCapture(false));on('postcard',()=>idleCapture(true));on('back',picture)
on('up',()=>photo.y+=3);on('down',()=>photo.y-=3)
function finish(){film=-1;hide('skip',true);hide('caption',true);hide('hud',false);say('巡潮完成。沿北桥寻找接驳名册，或按 C 拍摄明信片。',9)}
on('skip',finish)
function runToggle(){run=!run;$('run').textContent=run?'走':'跑'}
function hop(){if(jump===0&&!s.stair){vy=5;jump=.01}}
function head(dx,dy){
 let p=photo||s,k=settings.sensitivity/(scope||1)
 p.yaw=wrap(p.yaw-dx*k);p.pitch=clamp(p.pitch-dy*k*(settings.invert?-1:1),-1.38,1.38)
}
function lookControls(){
 const w=$('world'),j=$('joystick')
 w.onpointerdown=e=>{
 if(!active||pause||film>=0||look||e.button!==0||document.pointerLockElement)return
 if(photo&&autoTour)glide(false)
 w.setPointerCapture(e.pointerId);look={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}
 }
 w.onpointermove=e=>{
 if(look?.id!==e.pointerId)return
 let k=e.pointerType==='mouse'?.004:.006
 let dx=e.clientX-look.x,dy=e.clientY-look.y
 if(dx||dy)look.moved=true
 head(dx*k,dy*k);look.x=e.clientX;look.y=e.clientY
 }
 w.onpointerup=e=>{
 if(e.pointerId!==look?.id)return
 if(!look.moved&&e.pointerType==='mouse'&&settings.lock&&!photo)try{w.requestPointerLock?.()?.catch(()=>say('按住鼠标拖动环视。'))}catch{}
 look=null
 }
 w.onpointercancel=w.onlostpointercapture=e=>{if(e.pointerId===look?.id)look=null}
 document.onmousemove=e=>{if(document.pointerLockElement===w&&!pause&&film<0)head(e.movementX*.0027,e.movementY*.0027)}
 document.onpointerlockchange=()=>{if(!document.pointerLockElement&&!pause&&!photo&&active&&film<0&&settings.lock&&!document.hidden)enter('settings')}
 w.onwheel=e=>{if(scope)scope=clamp(scope-Math.sign(e.deltaY),2,10);else if(photo)$('zoom').value=+$('zoom').value+Math.sign(e.deltaY)*4}
 j.onpointerdown=e=>{if(stick.id!=null)return;stick.id=e.pointerId;j.setPointerCapture(e.pointerId);j.onpointermove(e)}
 j.onpointermove=e=>{
 if(stick.id!==e.pointerId)return
 let r=j.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,d=Math.max(r.width*.36,hypot(x,y))
 stick.x=x/d;stick.y=y/d
 j.style.setProperty('--stick-x',stick.x*33+'px');j.style.setProperty('--stick-y',stick.y*33+'px')
 }
 j.onpointerup=j.onpointercancel=j.onlostpointercapture=e=>{if(stick.id===e.pointerId){stick={x:0,y:0};j.style.cssText=''}}
}
const dialogs={KeyL:'watch',KeyM:'map',KeyH:'help',KeyP:'settings',KeyJ:'journal-dialog'}
for(let [id,d] of Object.entries({'watch-btn':'watch','open-map':'map','open-journal':'journal-dialog','open-settings':'settings','landing-help':'help',objectives:'journal-dialog'}))on(id,()=>enter(d))
on('manual',()=>{leave();enter('help')});on('scope',()=>{leave();binocular()})
on('jump',hop);on('run',runToggle);on('lamp',()=>{flash=!flash});on('interact',use);on('photo-mode',picture)
for(let k of ['rescue','return-harbor'])on(k,()=>{home();save();leave();say('已返回港口。')})
$('settings-form').onsubmit=e=>{
 e.preventDefault();let q=settings.quality,slot=settings.slot,rate=settings.pacing,wasMeasuring=settings.stats
 save()
 for(let [k,v] of Object.entries(prefs))settings[k]=typeof v==='boolean'?$(k).checked:typeof v==='number'?+$(k).value:$(k).value
 try{localStorage.setItem(prefix+'settings',JSON.stringify(settings))}catch{say('设置仅在本页生效。')}
 leave()
 if(slot!==settings.slot){read();eye=null;region='';say(broken?'存档异常，已暂停覆盖。':'已切换至存档 '+settings.slot)}
 if(rate!==settings.pacing||wasMeasuring!==settings.stats||slot!==settings.slot)stats.reset()
 if(q!==settings.quality){const url=new URL(location.href);url.searchParams.delete('cinematic');location.replace(url)}
}
on('reset-save',()=>{
 if(!confirm('重新开始当前存档 '+settings.slot+'？此前的进度会被替换。'))return
 broken=false;s=prepare(startState());home();leave();save();say('新的巡潮已经开始。')
})
window.onkeydown=e=>{
 if(!active||lost||e.altKey||e.metaKey)return
 if(e.code==='Space'&&e.target.tagName==='BUTTON')return
 let k=e.code
 if(pause){if(pause.id===dialogs[k]&&!e.repeat){e.preventDefault();leave()}return}
 if(film>=0){if(k==='Escape'||k==='Space')finish();return}
 if(e.ctrlKey&&!k.startsWith('Control'))return
 if(touring&&k==='KeyV')return
 if(photo&&['INPUT','SELECT'].includes(e.target.tagName)&&k!=='Escape'&&k!=='KeyC')return
 if(['Space','ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(k))e.preventDefault()
 if(e.repeat)return
 if(k==='Escape'){if(photo)picture();else if(scope)binocular();else if(!document.pointerLockElement)enter('settings');return}
 if(k==='KeyC'){picture();return}
 if(!photo){
 if(dialogs[k]){enter(dialogs[k]);return}
 if(k==='KeyV'){hidden=!hidden;hide('hud',hidden)}
 if(k==='KeyE')use()
 if(k==='KeyB')binocular()
 if(k==='KeyF')flash=!flash
 if(k==='Space')hop()
 if(k.startsWith('Shift')&&settings.toggle)runToggle()
 }
 keys.add(k)
}
window.onkeyup=e=>keys.delete(e.code)
window.onblur=()=>{stop();save()}
window.onpagehide=save
document.onvisibilitychange=()=>{stats.reset();stop();if(document.hidden){save();sound?.ctx.suspend()}else{last=performance.now();sound?.ctx.resume()}}
window.onstorage=e=>{if(e.key===slotKey()&&e.newValue&&active){
 try{let data=restore(JSON.parse(e.newValue));Object.assign(s.flags,data.flags);s.visited=[...new Set([...s.visited,...data.visited])];for(let l of data.log)if(!s.log.some(a=>a[0]===l[0]))s.log.push(l)}catch{broken=true;say('另一页面的存档无法读取，已停止自动保存。')}
}}
const key=k=>+keys.has(k)
function move(dt){
 let p=photo||s,fw=key('KeyW')+key('ArrowUp')-key('KeyS')-key('ArrowDown')-stick.y,side=key('KeyD')-key('KeyA')+stick.x
 head((key('ArrowRight')-key('ArrowLeft'))*dt*1.86,(key('PageDown')-key('PageUp'))*dt*1.4)
 if(!photo&&s.stair){
 let was=s.stair
 s.stair=clamp(was+fw*dt/8)
 if(!s.stair){s.x=0;s.z=-103;s.yaw=PI;eye=null}
 else if(was!==s.stair){
 let a=s.stair*tau*3;s.yaw=wrap(-a-PI/2);s.pitch=.12
 if(s.stair===1){s.yaw=0;s.pitch=.25;say(s.flags.complete?'按 E 进入值班室。':'灯室 · 按 E 调整透镜。')}
 }
 return 20*abs(s.stair-was)
 }
 let fast=run||!settings.toggle&&(key('ShiftLeft')||key('ShiftRight')),crouch=key('ControlLeft')||key('ControlRight')||key('KeyX')
 if(settings.mode==='hike'&&!photo&&s.duty.energy<8)fast=false
 let v=(photo?16:fast?8.3:crouch?2.1:4.9)/Math.max(1,hypot(fw,side)),a=p.yaw
 if(!photo&&settings.mode==='hike'&&s.duty.warm<25)v*=.78
 let dx=(side*cos(a)-fw*sin(a))*v,dz=(-fw*cos(a)-side*sin(a))*v
 if(photo){
 p.x=clamp(p.x+dx*dt,-310,310);p.z=clamp(p.z+dz*dt,-340,340);p.y=clamp(p.y+dt*10*(key('Space')-key('KeyQ')),1,160);return 0
 }
 vy-=14*dt;jump=Math.max(0,jump+vy*dt);if(!jump)vy=0
 let h=game.ground(s.x,s.z),slope=h-game.ground(s.x+dx*.11,s.z+dz*.11),scale=clamp(1+slope*.42,.61,1.13)
 vx=mix(vx,dx*scale,1-Math.exp(-dt*12));vz=mix(vz,dz*scale,1-Math.exp(-dt*12))
 let oldX=s.x,oldZ=s.z
 for(let k of ['x','z']){
 let x=s.x+(k==='x'?vx*dt:0),z=s.z+(k==='z'?vz*dt:0)
 if(game.safe(x,z,s)&&abs(game.ground(x,z)-h)<.62+jump){s.x=x;s.z=z}
 }
 let d=hypot(oldX-s.x,oldZ-s.z);step+=d;return jump?0:d
}

function frame(now){
 requestAnimationFrame(frame)
 if(lost||document.hidden)return
 if(pause){if(repaint){game.refreshLOD(game.camera);game.renderer.render(game.scene,game.camera);repaint=false}return}
 let ms=now-lastRender
 if(!due(now,active?limit():15))return
 let dt=clamp((now-last)/1000,0,.24);lastRender=last=now
 let c=game.camera,d=0,angle=age*.39,strength=s.flags.complete?1:0
 age+=dt
 if(active&&!photo&&film<0){
 s.time+=dt;s.age+=dt
 if(!game.safe(s.x,s.z,s)){if(gate(s.x,s.z)){s.x=110;s.z=4;say('水位回升，救生索把你拉回了岸边。')}else{home();say('涨潮了，你已回到码头。')}eye=null}
 let n=Math.ceil(dt/.035)||1;for(let i=0;i<n;i++)d+=move(dt/n)
 if(settings.mode==='hike')needs(s,dt,weatherAt(s.age),d,hypot(vx,vz)>6.1)
 if(now-lastSave>2500){save();lastSave=now}
 }
 clock=photo?+$('hour').value:!active?17.42:hourAt(s.age)
 weather=photo?$('sky').selectedIndex:!active?0:weatherAt(s.age)
 let fov=settings.fov
 if(!active){
 c.position.set(-33+sin(age*.07)*3,17,217);c.lookAt(c.aspect<1?-6:-54,8,35);fov=c.aspect<1?61:40
 }else if(film>=0){
 film+=dt
 let u=clamp((film-2)/2)
 strength=u;angle=PI-.42+clamp((film-4)/7)*.67
 clock=18.58;weather=1;fov=54
 $('fps').textContent=''
 if(film<4){c.position.set(2.3,44.75,-108);c.lookAt(0,46,-110)}
 else if(film<10){c.position.set(46+(film-4)*4,59,-63);c.lookAt(0,31,-142)}
 else{c.position.set(-3,48,-116);c.lookAt(92,8,-315);fov=39}
 if(!answer&&film>=10){answer=true;sound?.fx(s,123,2,.29)}
 $('caption').textContent=film<4?'透镜归位，电机启动':film<10?'白岬灯塔 · 首次扫海':film<13?'北方传来了汽笛声':'巡潮完成　/　信号已恢复'
 if(film>=15)finish()
 }else{
 let p=photo||s
 if(photo){
   if(autoTour){
     tourTime+=dt
     if(tourTime>13)frameShot((shot+1)%lookouts.length)
     if(!settings.reducedMotion){p.x+=.24*dt;p.yaw+=.003*dt}
   }
   move(dt);c.position.set(p.x,p.y,p.z);fov=+$('zoom').value}
 else if(s.stair){
 let a=s.stair*tau*3;c.position.set(sin(a)*2.46,24.66+s.stair*20,-110+cos(a)*2.46)
 }else{
 let h=game.ground(s.x,s.z)+(key('ControlLeft')||key('ControlRight')||key('KeyX')?1.08:1.67)
 eye=mix(eye??h,h,1-Math.exp(-dt*18))
 c.position.set(s.x,eye+jump+(settings.reducedMotion?0:sin(step*3.5)*.00084*settings.bob*clamp(hypot(vx,vz)/3)),s.z)
 if(!settings.reducedMotion)fov+=clamp((hypot(vx,vz)-5)/3)*5
 }
 c.rotation.set(p.pitch,p.yaw,0,'YXZ')
 if(scope)fov/=scope
 if(photo)$('fps').textContent=''
 if(!photo&&now-lastUI>90){hud();lastUI=now}
 }
 if(abs(c.fov-fov)>.03){c.fov=fov;c.updateProjectionMatrix()}
 game.draw(s,settings.reducedMotion?age*.24:age,clock,weather,flash,strength,angle,dt,photo?+$('ev').value:0,age<answeredUntil,photo!==null||film>=0,photo?+$('blur').value:0)
 if(active&&sound)sound.update(s,age,d,weather>=2?2:weather,settings.volume)
 if(settings.stats&&active)stats.record(performance.now(),()=>({
   cinematic:cinema,gpu:device.gpu,software:device.software,viewport:[innerWidth,innerHeight],buffer:[canvas.width,canvas.height],
   renderScale:game.renderer.getPixelRatio(),quality:level,mobile:mobileDevice,cap:limit(),shadows:game.renderer.shadowMap.enabled,
   seaSegments:game.oceanSegments,triangles:game.renderer.info.render.triangles,calls:game.renderer.info.render.calls
 }))
 if(ms>0)fps=mix(fps||1000/ms,1000/ms,.06)
 if((device.software||cinema||settings.quality==='auto')&&active&&age-started>3&&Math.floor(age/3)!==Math.floor((age-dt)/3)){
 let r=clamp(res+(fps<(limit()===30?24:cinema?49:39)?-.09:fps>(limit()===30?29:56)?.04:0),.62,1)
 if(r!==res){res=r;resize()}
 }
}
on('start',()=>{
 active=true;last=lastRender=performance.now();started=age;hide('landing',true);hide('hud',false);$('world').focus()
 try{sound=audio();sound.ctx.resume().catch(()=>say('浏览器暂停了声音。'))}catch{}
 hud();say(broken?'存档异常，已禁止覆盖。可以在设置中切换存档。':'沿木栈桥向前。点左上角切换任务，黄线指向目标。')
})
async function boot(){
 $('world').append(canvas);let bar=document.querySelector('progress'),label=$('loading').querySelector('p')
 try{
 bar.value=2;label.textContent='测绘白岬海岸…'
 let heights=await new Promise(resolve=>{
 let worker,ended=false,timeout
 function finish(v){if(ended)return;ended=true;clearTimeout(timeout);worker?.terminate();resolve(v||grid())}
 try{
   worker=new Worker(new URL('./terrain-worker.js',import.meta.url),{type:'module'})
   worker.onmessage=e=>finish(e.data)
   worker.onerror=e=>{e.preventDefault();finish()}
   timeout=setTimeout(()=>finish(),6000)
 }catch{finish()}
 })
 bar.value=3;label.textContent='装配灯室与海图…'
 await new Promise(r=>setTimeout(r,15))
 const gl=canvas.getContext('webgl2',{antialias:settings.quality!=='auto'&&settings.quality!=='cinematic'&&level>=2,powerPreference:'high-performance'})
 if(!gl)throw Error('需要 WebGL 2')
 device=classify(gl)
 if(device.software){
   level=0;res=.62
   for(const panel of document.querySelectorAll('.compact-panel'))panel.style.backdropFilter='none'
 }
 else if(mobileDevice&&(settings.quality==='auto'||settings.quality==='cinematic')){level=0;res=.7}
 else if(!mobileDevice&&settings.quality==='cinematic'){level=3;cinema=true}
 game=build(canvas,heights,level,{software:device.software,mobile:mobileDevice,cinema});read();choose();resize();lookControls()
 window.onresize=resize
 canvas.onwebglcontextlost=e=>{e.preventDefault();lost=true;stop();save();label.textContent='图形连接中断，等待恢复…';hide('loading',false)}
 canvas.onwebglcontextrestored=()=>{lost=false;stats.reset();resize();if(game.renderer.shadowMap.enabled)game.scene.traverse(o=>{if(o.shadow)o.shadow.needsUpdate=true});hide('loading',true)}
 game.renderer.debug.onShaderError=(gl,p,v,f)=>{throw Error(gl.getProgramInfoLog(p)+' '+gl.getShaderInfoLog(v)+' '+gl.getShaderInfoLog(f))}
 frame(performance.now()+50)
 $('tour').disabled=false;$('start').disabled=false;$('start').textContent=s.age||count(s)?'继续巡潮　→':'走进海岛　→'
 $('startup-note').textContent=broken?'存档无法读取，原档将保留。':''
 hide('loading',true)
 }catch(e){lost=true;console.error(e);label.textContent='海岛加载失败，请检查 WebGL 图形加速后重试。'+e.message.slice(0,120)}
}
boot()
