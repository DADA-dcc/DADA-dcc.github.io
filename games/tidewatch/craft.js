import * as T from '../3d-park/vendor/three/three.module.js'
import {homes,rand,water} from './land.js'
const {sin,cos,PI}=Math
// All fixed timbers and fittings use the island's existing instance batches.
export function furnish({box,post,batch,stone,wood,iron,red,cream,floor,scene,add,cinema}){
 const rng=rand(955)
 const windows=new T.MeshBasicMaterial({color:0xffc470}),ports=[],warm=new T.Color(0xffb359)
 for(const [x,z,y] of homes){
   // Windowlights, wall boards, stools, charts and chart table.
   for(const k of [-1,1])for(const j of [-1,1]){
     ports.push([x+k*3.52+j*.56,y+2.22,z+5.27])
     box(wood,x+k*3.52,y+1.24,z+5.28,2.95,.14,.5)
   }
   for(let j=0;j<5;j++){
     box(cream,x-4.9+.2*j,y+1.02,z-3,.16,.55,.57,0,0,j*.03)
     box(j%2?iron:wood,x+4.95,y+.15+j*.18,z-2,1.1,.14,2.7)
   }
   for(let j=0;j<11;j++)box(wood,x,y+.101,z-4.7+j*.92,11.8,.018,.026)
   box(cream,x+3,y+1.55,z+4.74,1.83,1.45,.12)
   for(let k=0;k<6;k++)box(0x715832,x+3,y+1.08+.17*k,z+4.65,1.31-k*.06,.036,.06)
   box(wood,x-2,y+.5,z-1.6,.41,.96,.41);box(wood,x-2,y+1,z-1.6,.95,.1,.95)
   box(wood,x,y+4.6,z,12.9,1.27,5.6)
   box(iron,x,y+5.91,z,13.2,.17,.25)
   if(cinema){
     for(let i=0;i<20;i++){
       box(i%2?0x617c72:0x5c726a,x+5.99,y+2,z-4.75+i*.5,.06,3.99,.46)
       box(wood,x-5.99,y+2,z-4.75+i*.5,.06,3.99,.46)
     }
   }
 }
 const glass=new T.InstancedMesh(new T.BoxGeometry(.95,1.28,.025),windows,ports.length)
 ports.forEach(([x,y,z],i)=>glass.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z)))
 scene.add(glass)
 // The tide cavern has a lateral chamber. Leave its mouth and path open.
 for(let i=0;i<8;i++){
   for(let k of [-1,1])batch(stone,0x394347,154+k*4,2,7+i,3.8,10+rng()*3,4,rng())
   batch(stone,0x465354,154,7,7+i,10,3,4,rng())
 }
 for(let i=0;i<8;i++)box(cream,155.2,2.4+i*.34,11,.15,.08,1.6)
 // Tilt the cliff telescope toward the channel.
 post(iron,-64,22.82,-91,.14,1.6)
 box(iron,-64,23.63,-91,.38,.37,1.72,.52,-.12)
 box(0xb49253,-64.37,23.56,-91.66,.51,.48,.4,.52,-.12)
 box(0x306270,-64.48,23.54,-91.86,.4,.4,.04,.52,-.12)
 box(wood,64,16.35,-86,1.43,1.21,.49)
 const face=add(new T.CircleGeometry(.48,32),new T.MeshStandardMaterial({color:cream}),64,16.35,-85.74)
 for(let i=0;i<18;i++){let a=i*Math.PI/9;box(iron,64+.39*sin(a),16.35+.39*cos(a),-85.71,.022,.093,.035,0,0,-a)}
 const needle=add(new T.BoxGeometry(.61,.046,.04),new T.MeshBasicMaterial({color:red}),64,16.35,-85.66)
 box(wood,-8,4.48,-166.1,1.32,.8,.14)
 for(let i=0;i<3;i++)box(red,-8.39+i*.4,4.48,-166,.17,.72,.05,0,0,.4)
 const lens=new T.Mesh(new T.SphereGeometry(1.5,14,10),new T.MeshStandardMaterial({color:0x63818e,roughness:.27}))
 lens.position.set(67,21,-89);scene.add(lens)
 for(let j=0;j<12;j++)post(cream,67+sin(j*PI/6)*1.82,20.33,-89+cos(j*PI/6)*1.82,.1,1.3)
 for(let k of [-1,1]){
   box(iron,64+k*.68,16.04,-86,.09,1.8,1.16)
   post(wood,-101+1.7*k,floor(-101, -21)+1.65,-21,.24,3.3)
 }
 box(wood,-101,floor(-101,-21)+3.26,-21,4,.24,.32)
 for(let i=0;i<5;i++)post(0xd6ac61,-102.2+i*.59,floor(-101,-21)+2.63,-21,.13,.67+i*.11)
 for(let j=0;j<12;j++){
   const z=-95+j*.68
   box(j%3?0x895d3d:0x987859,-64,22.04,z,9,.14,.64)
   if(j%3===0)for(const k of [-1,1])post(wood,-64+k*4.4,22.48,z,.17,1.1)
 }
 for(let k of [-1,1])box(wood,-64+k*4.4,23,-91,.17,.12,8)
 for(let i=0;i<8;i++){
   let x=-3-i
   box(wood,x,4.02,-165,.9,.11,3.25,0,0,i===7?.25:0)
   if(i%2)post(wood,x,2.12,-166.56,.32,6)
 }
 for(let i=0;i<6;i++)post(wood,-17-i*2,-1,-165+(i%2)*2,.4,5.7+rng()*3)
 // North refuge and signal mast.
 post(cream,6,8,-205,.16,9)
 const flag=add(new T.BoxGeometry(2.3,1.18,.08),new T.MeshBasicMaterial({color:0xdd5938}),7.18,8,-205)
 for(let k of [-1,1]){
   box(red,-4+k*1.38,6,-205,.16,4.95,4,0,0,k*.66)
   post(iron,-4,5.8,-205+1.78*k,.11,3.7)
 }
 for(let j=0;j<18;j++){
   const a=j*PI/9
   post(iron,3.4*sin(a),24.95,-110+3.4*cos(a),.135,3.8)
 }
 // Fresnel rings and warm guide lamps run across the repaired bridge.
 const bridgeLights=new T.InstancedMesh(new T.SphereGeometry(.16,8,6),new T.MeshBasicMaterial({color:0xffc06b}),26)
 for(let i=0;i<26;i++){
   const z=-144-4*Math.floor(i/2)
   bridgeLights.setMatrixAt(i,new T.Matrix4().makeTranslation(i%2?2.34:-2.34,z<=-153?5.26:5.26+19*((153+z)/31)**2*(3-2*(153+z)/31),z))
 }
 scene.add(bridgeLights)
 let halo
 if(cinema){
   // Cove silhouettes, mooring details, driftwood and grass clumps.
   for(let i=0;i<47;i++){
     let z=148+i,side=i%2?1:-1
     for(let j=0;j<3;j++)box(0x402d21,(rng()-.5)*3.8,2.214,z+rng(),.21+rng()*.82,.007,.014,rng()*.04)
     post(iron,side*2.08,2.22,z,.055,.018)
   }
   for(let j=0;j<26;j++){
     let x=-121-6*sin(j*1.4),z=-65-j*2.8
     batch(stone,0x4b585b,x,-2,z,12+rng()*9,18+rng()*26,9,rng())
   }
   for(let j=0;j<230;j++){
     const a=rng()*6.28,x=136*cos(a),z=172*sin(a),y=floor(x,z)
     if(y>-.38&&y<2&&Math.abs(x)>5)batch(stone,0x91785f,x,y,z,.35+rng()*1.4,.16,.26,rng()*6.28)
   }
   let c=document.createElement('canvas');c.width=c.height=128
   let ctx=c.getContext('2d'),grad=ctx.createRadialGradient(64,64,0,64,64,64)
   grad.addColorStop(0,'#fff');grad.addColorStop(.09,'#ffe7a9ce');grad.addColorStop(.36,'#ffbf6644');grad.addColorStop(1,'#ff9a3900')
   ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
   halo=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),depthWrite:false,blending:T.AdditiveBlending}))
   halo.position.set(0,46.1,-110);halo.scale.setScalar(20);scene.add(halo)
 }
 return (s,t,day,power)=>{
   needle.rotation.z=s.flags.barometer?Math.PI*.5:.3+.09*sin(t);flag.position.y=s.flags.beacon?11.65:7.5;flag.rotation.y=sin(t*2)*.18
   bridgeLights.visible=!!s.flags.complete
   windows.color.copy(warm).multiplyScalar(.46+1.8*(1-day))
   if(halo){halo.visible=power>.05;halo.material.opacity=power*(.57+.12*sin(t))}
 }
}