
const xsMark=(n,d)=>{try{performance.mark(n,d?{detail:d}:undefined)}catch(e){}};xsMark('xs:park:boot');
const xsMeasure=(n,a,b)=>{try{performance.measure(n,a,b)}catch(e){}};
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createAttractions } from './ext/attractions.js';
import { createOuterDistrict } from './ext/outer.js';
import { createLife } from './ext/life.js';
import { createCableCar } from './ext/cablecar.js';

const errBox=document.getElementById('err');
function fatal(m){ errBox.style.display='grid'; errBox.textContent='加载出错：'+m+'\n（请确认 vendor/three/ 下的本地模块可正常访问）'; }
window.addEventListener('error',e=>fatal(e.message||e.error));
window.addEventListener('unhandledrejection',e=>fatal((e.reason&&e.reason.message)||e.reason));

// ---------- 基础 ----------
const app=document.getElementById('app');
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x06010f);
scene.fog=new THREE.FogExp2(0x0a0620,0.008);

const camera=new THREE.PerspectiveCamera(70, innerWidth/innerHeight, 0.05, 400);

/* 触屏设备（手机/平板）：关闭 MSAA、像素比上限降到 1.25、阴影贴图减半。
   手机屏幕小，这些差异肉眼几乎不可见，但像素填充量可降约 30%，避免中低端机掉帧。 */
const isTouch = matchMedia('(pointer:coarse)').matches || ('ontouchstart' in window);

const renderer=new THREE.WebGLRenderer({antialias:!isTouch, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch?1.25:1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=0.95;
renderer.outputColorSpace=THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);
// HDR 环境反射（金属/玻璃核心质感）
const pmrem=new THREE.PMREMGenerator(renderer);
scene.environment=pmrem.fromScene(new RoomEnvironment(),0.06).texture;
scene.environmentIntensity=0.78;

// ---------- 灯光 ----------
const hemi=new THREE.HemisphereLight(0x6a3cff,0x140020,0.7); scene.add(hemi);
const ambient=new THREE.AmbientLight(0x40306a,0.7); scene.add(ambient);
const key=new THREE.DirectionalLight(0xffe9c0,1.0); key.position.set(10,20,10); key.castShadow=true;
const SHADOW_SIZE=isTouch?512:1024;
key.shadow.mapSize.set(SHADOW_SIZE,SHADOW_SIZE); key.shadow.camera.near=1; key.shadow.camera.far=80;
key.shadow.camera.left=-36; key.shadow.camera.right=36; key.shadow.camera.top=36; key.shadow.camera.bottom=-36;
key.shadow.bias=-0.0004; scene.add(key);

// ---------- 材质 ----------
const gold=new THREE.MeshStandardMaterial({color:0xffd27a,metalness:1,roughness:0.16,emissive:0x2a1a00,emissiveIntensity:0.35,envMapIntensity:1.35});
const goldDark=new THREE.MeshStandardMaterial({color:0xd7a94a,metalness:1,roughness:0.22,envMapIntensity:1.2});
const neon=(hex)=>new THREE.MeshBasicMaterial({color:hex});
const glass=new THREE.MeshPhysicalMaterial({color:0xcfeeff,metalness:0.05,roughness:0.05,transmission:0.92,thickness:0.6,ior:1.45,clearcoat:1,clearcoatRoughness:0.06,emissive:0x2aa7ff,emissiveIntensity:0.24,transparent:true,side:THREE.DoubleSide,envMapIntensity:1.2});

// ---------- 地面 + 围栏 ----------
const mirror=new Reflector(new THREE.CircleGeometry(60,96),{clipBias:0.003,textureWidth:512,textureHeight:512,color:0x04020e});
mirror.rotateX(-Math.PI/2); mirror.position.y=0.002; scene.add(mirror);
// 镜面节流：每 2 帧更新一次；抬头到地面离开视锥（pitch 大于垂直半视角）时整帧跳过。
// 反射内容与分辨率不变，仅降低更新频率；Reflector 内部已自动避免阴影重算。
// 另外：反射里几乎看不见小装饰件，却要各付一次绘制——mirrorDetail 里的物件在镜面 pass 中临时隐藏。
const mirrorRender=mirror.onBeforeRender, mirrorDir=new THREE.Vector3();
const mirrorDetail=[];   // 由下方"镜面细节裁剪"填充
let mirrorTick=0;
mirror.onBeforeRender=function(renderer,scene,camera){
  camera.getWorldDirection(mirrorDir);
  if(mirrorDir.y>Math.sin(camera.fov*Math.PI/360)) return;
  if((mirrorTick++&1)===1) return;
  const n=mirrorDetail.length;
  for(let i=0;i<n;i++) mirrorDetail[i].visible=false;
  try{ mirrorRender.call(mirror,renderer,scene,camera); }
  finally{ for(let i=0;i<n;i++) mirrorDetail[i].visible=true; }
};
const aoTex=(()=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
  const gr=g.createRadialGradient(128,128,8,128,128,128);gr.addColorStop(0,'rgba(0,0,0,0.66)');gr.addColorStop(0.5,'rgba(0,0,0,0.3)');gr.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=gr;g.fillRect(0,0,256,256);return new THREE.CanvasTexture(c);})();
const aoPlane=new THREE.Mesh(new THREE.PlaneGeometry(26,26),new THREE.MeshBasicMaterial({map:aoTex,transparent:true,depthWrite:false,opacity:0.65}));
aoPlane.rotation.x=-Math.PI/2; aoPlane.position.y=0.01; scene.add(aoPlane);
// 地面霓虹网格（放射感）
const grid=new THREE.PolarGridHelper(56,20,10,72,0x3a2a6a,0x24184a); grid.position.y=0.01; scene.add(grid);

// ---------- 天空：星星 + 月亮 ----------
const starGeo=new THREE.BufferGeometry(); const SN=1400; const sp=new Float32Array(SN*3);
for(let i=0;i<SN;i++){ const r=70+Math.random()*50, th=Math.random()*Math.PI*2, ph=Math.random()*Math.PI*0.5;
  sp[i*3]=Math.cos(th)*Math.cos(ph)*r; sp[i*3+1]=Math.sin(ph)*r+10; sp[i*3+2]=Math.sin(th)*Math.cos(ph)*r; }
starGeo.setAttribute('position',new THREE.BufferAttribute(sp,3));
const starsPts=new THREE.Points(starGeo,new THREE.PointsMaterial({size:0.5,color:0xbfd0ff,transparent:true,opacity:0.8,depthWrite:false})); scene.add(starsPts);
const moon=new THREE.Mesh(new THREE.SphereGeometry(4,32,32),new THREE.MeshBasicMaterial({color:0xfff2cf})); moon.position.set(-22,30,-46); scene.add(moon);
const moonGlow=new THREE.Mesh(new THREE.SphereGeometry(7,32,32),new THREE.MeshBasicMaterial({color:0xffe6a8,transparent:true,opacity:0.12,blending:THREE.AdditiveBlending,depthWrite:false})); moonGlow.position.copy(moon.position); scene.add(moonGlow);
// 太阳 + 昼夜切换
const sun=new THREE.Mesh(new THREE.SphereGeometry(5,24,24), new THREE.MeshBasicMaterial({color:0xfff2c0}));
sun.position.set(22,36,-42); sun.visible=false; scene.add(sun);
const sunGlow=new THREE.Mesh(new THREE.SphereGeometry(8,24,24), new THREE.MeshBasicMaterial({color:0xffe6a8,transparent:true,opacity:0.18,blending:THREE.AdditiveBlending,depthWrite:false}));
sunGlow.position.copy(sun.position); sunGlow.visible=false; scene.add(sunGlow);
let dayMode=false;
function setDay(on){ dayMode=on;
  starsPts.visible=!on; moon.visible=!on; moonGlow.visible=!on; sun.visible=on; sunGlow.visible=on;
  if(on){ scene.background.set(0x9ec6e8); scene.fog.color.set(0xcfe2ef); scene.fog.density=0.0045; key.intensity=2.0; key.color.set(0xfff4e0); hemi.intensity=1.05; ambient.intensity=1.0;
    if(mirror&&mirror.material&&mirror.material.uniforms&&mirror.material.uniforms.color) mirror.material.uniforms.color.value.setHex(0x33465a); }
  else { scene.background.set(THEMES[currentTheme].bg); scene.fog.color.set(THEMES[currentTheme].fog); scene.fog.density=0.008; key.intensity=1.0; key.color.set(THEMES[currentTheme].key); hemi.intensity=0.7; ambient.intensity=0.7;
    if(mirror&&mirror.material&&mirror.material.uniforms&&mirror.material.uniforms.color) mirror.material.uniforms.color.value.setHex(0x04020e); }
  const db=document.getElementById('dayBtn'); if(db) db.textContent=on?'☀️':'🌙';
}

// ---------- 光点贴图 ----------
const dotTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
  const gr=g.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,240,190,1)');gr.addColorStop(0.3,'rgba(255,215,120,0.9)');gr.addColorStop(1,'rgba(255,180,60,0)');
  g.fillStyle=gr;g.beginPath();g.arc(32,32,32,0,7);g.fill();return new THREE.CanvasTexture(c);})();

// ---------- 萤火虫 ----------
const FN=1200; const fGeo=new THREE.BufferGeometry(); const fPos=new Float32Array(FN*3); const fSeed=new Float32Array(FN);
for(let i=0;i<FN;i++){ const r=Math.sqrt(Math.random())*36, a=Math.random()*Math.PI*2;
  fPos[i*3]=Math.cos(a)*r; fPos[i*3+1]=Math.random()*10; fPos[i*3+2]=Math.sin(a)*r-4; fSeed[i]=Math.random(); }
fGeo.setAttribute('position',new THREE.BufferAttribute(fPos,3));
const fMat=new THREE.PointsMaterial({size:0.14,map:dotTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,color:0xffd98a});
scene.add(new THREE.Points(fGeo,fMat));

// ---------- 升空气球 ----------
const balloons=[]; const balCols=[0xff5bb0,0x66e6ff,0xffd27a,0x9a7bff,0x7cffb2];
for(let i=0;i<12;i++){ const g=new THREE.Group(); const col=balCols[i%balCols.length];
  const b=new THREE.Mesh(new THREE.SphereGeometry(0.4,16,16),new THREE.MeshStandardMaterial({color:col,emissive:col,emissiveIntensity:0.5,roughness:0.3})); b.scale.y=1.2; g.add(b);
  const str=new THREE.Mesh(new THREE.CylinderGeometry(0.01,0.01,0.9,4),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.35})); str.position.y=-0.6; g.add(str);
  const ang=Math.random()*Math.PI*2, rad=6+Math.random()*26; g.position.set(Math.cos(ang)*rad,2+Math.random()*7,Math.sin(ang)*rad-4); scene.add(g);
  balloons.push({mesh:g,speed:0.25+Math.random()*0.3,sway:Math.random()*6.28,baseX:g.position.x,baseZ:g.position.z});
}

// ================= 游乐设施 =================
// --- 旋转木马 ---
const carousel=new THREE.Group(); carousel.position.set(0,0,-9); scene.add(carousel);
const R=4.2, platY=0.9;
const cBase=new THREE.Mesh(new THREE.CylinderGeometry(R*1.02,R*1.12,0.7,64),goldDark); cBase.position.y=0.3; cBase.castShadow=cBase.receiveShadow=true; carousel.add(cBase);
const cBaseNeon=new THREE.Mesh(new THREE.TorusGeometry(R*1.02,0.05,10,80),neon(0xff2fa0)); cBaseNeon.rotation.x=Math.PI/2; cBaseNeon.position.y=platY; carousel.add(cBaseNeon);
const cPlat=new THREE.Mesh(new THREE.CylinderGeometry(R*0.98,R*0.98,0.16,64),new THREE.MeshStandardMaterial({color:0x1a1140,metalness:0.6,roughness:0.3})); cPlat.position.y=platY; carousel.add(cPlat);
const colH=5.0;
const cCol=new THREE.Mesh(new THREE.CylinderGeometry(R*0.085,R*0.11,colH,24),goldDark); cCol.position.y=platY+colH/2; cCol.castShadow=true; carousel.add(cCol);
// 螺旋霓虹
function helix(rad,h,turns,tube,color){ const pts=[];for(let i=0;i<=160;i++){const tt=i/160,a=tt*Math.PI*2*turns;pts.push(new THREE.Vector3(Math.cos(a)*rad,platY+0.2+tt*h,Math.sin(a)*rad));}
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),200,tube,8,false),neon(color)); }
carousel.add(helix(R*0.24,colH*0.94,5,0.03,0xff2fd0)); carousel.add(helix(R*0.3,colH*0.9,4,0.022,0x33e0ff));
const canopyY=platY+colH;
const canopy=new THREE.Mesh(new THREE.ConeGeometry(R*1.18,1.7,40,1,true),gold); canopy.position.y=canopyY+0.85; carousel.add(canopy);
const canNeon=new THREE.Mesh(new THREE.TorusGeometry(R*1.16,0.05,10,100),neon(0xff37c2)); canNeon.rotation.x=Math.PI/2; canNeon.position.y=canopyY; carousel.add(canNeon);
const finial=new THREE.Mesh(new THREE.SphereGeometry(0.26,18,18),gold); finial.position.y=canopyY+1.75; carousel.add(finial);
const finialN=new THREE.Mesh(new THREE.SphereGeometry(0.15,14,14),neon(0xfff1a8)); finialN.position.y=canopyY+1.75; carousel.add(finialN);
// 木马
function makeHorse(){ const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.SphereGeometry(0.5,16,14),glass); body.scale.set(1.5,1,0.8); g.add(body);
  const neck=new THREE.Mesh(new THREE.CylinderGeometry(0.15,0.24,0.65,12),glass); neck.position.set(0.5,0.32,0); neck.rotation.z=-0.7; g.add(neck);
  const head=new THREE.Mesh(new THREE.SphereGeometry(0.24,14,14),glass); head.scale.set(1.3,1,0.8); head.position.set(0.9,0.66,0); g.add(head);
  const legs=new THREE.CylinderGeometry(0.06,0.045,0.8,8);
  [[-0.42,0.26],[-0.42,-0.26],[0.42,0.26],[0.42,-0.26]].forEach(p=>{const l=new THREE.Mesh(legs,glass);l.position.set(p[0],-0.55,p[1]);g.add(l);});
  const mane=new THREE.Mesh(new THREE.ConeGeometry(0.14,0.45,8),gold); mane.position.set(0.5,0.66,0); mane.rotation.z=-0.8; g.add(mane);
  g.traverse(o=>{if(o.isMesh)o.castShadow=true;}); return g;
}
const horses=[]; const HN=8, HR=R*0.72;
// 木马立杆：8 根合并为 1 次 draw call
const poleMesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035,0.035,colH*0.9,8),gold,HN);
(function(){ const m=new THREE.Matrix4(), q=new THREE.Quaternion(), p=new THREE.Vector3(), s=new THREE.Vector3(1,1,1);
  for(let i=0;i<HN;i++){ const a=i/HN*Math.PI*2;
    p.set(Math.cos(a)*HR,platY+colH*0.45,Math.sin(a)*HR); m.compose(p,q,s); poleMesh.setMatrixAt(i,m); }
  poleMesh.instanceMatrix.needsUpdate=true; poleMesh.frustumCulled=false; carousel.add(poleMesh); })();
for(let i=0;i<HN;i++){ const a=i/HN*Math.PI*2;
  const h=makeHorse(); h.position.set(Math.cos(a)*HR,platY+1.7,Math.sin(a)*HR); h.rotation.y=-a+Math.PI/2; carousel.add(h);
  horses.push({mesh:h,phase:a,baseY:platY+1.7});
}
let carAngle=0;

// --- 摩天轮 ---
const ferris=new THREE.Group(); ferris.position.set(-22,0,-3); scene.add(ferris);
const Rw=4.2, cyF=5.6;
const fWheel=new THREE.Group(); fWheel.position.y=cyF; ferris.add(fWheel);
const fr1=new THREE.Mesh(new THREE.TorusGeometry(Rw,0.08,10,72),gold); fWheel.add(fr1);
const fr2=new THREE.Mesh(new THREE.TorusGeometry(Rw,0.08,10,72),gold); fr2.position.z=0.7; fWheel.add(fr2);
const frN=new THREE.Mesh(new THREE.TorusGeometry(Rw,0.05,10,80),neon(0x33e0ff)); frN.position.z=0.35; fWheel.add(frN);
for(let i=0;i<12;i++){ const a=i/12*Math.PI*2; const s=new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,Rw,6),gold); s.position.set(Math.cos(a)*Rw/2,Math.sin(a)*Rw/2,0.35); s.rotation.z=a-Math.PI/2; fWheel.add(s); }
const fCabins=[];
for(let i=0;i<12;i++){ const a=i/12*Math.PI*2; const cab=new THREE.Group(); cab.position.set(Math.cos(a)*Rw,Math.sin(a)*Rw,0.35);
  const box=new THREE.Mesh(new THREE.BoxGeometry(0.55,0.55,0.55),new THREE.MeshStandardMaterial({color:i%2?0xff5bb0:0x66e6ff,metalness:0.5,roughness:0.3,emissive:i%2?0x551133:0x113355,emissiveIntensity:0.6})); box.position.y=-0.35; cab.add(box); fWheel.add(cab); fCabins.push(cab);
}
[-1,1].forEach(s=>{ const leg=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.14,cyF,10),gold); leg.position.set(0,cyF/2,s*1.0); leg.rotation.x=s*0.26; ferris.add(leg); });
const fHub=new THREE.Mesh(new THREE.CylinderGeometry(0.32,0.32,1.7,16),gold); fHub.rotation.x=Math.PI/2; fHub.position.y=cyF; ferris.add(fHub);

// 摩天轮座舱灯串
// 摩天轮座舱灯串：48 盏合并为 1 次 draw call（逐实例颜色，仍可逐灯变色）
const _flCol=new THREE.Color();
const ferrisLights=new THREE.InstancedMesh(new THREE.SphereGeometry(0.06,8,8), new THREE.MeshBasicMaterial({color:0xffffff}), 48);
ferrisLights.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(48*3).fill(1),3);
(function(){ const m=new THREE.Matrix4(), q=new THREE.Quaternion(), p=new THREE.Vector3(), s=new THREE.Vector3(1,1,1);
  for(let i=0;i<48;i++){ const a=i/48*Math.PI*2; p.set(Math.cos(a)*Rw, Math.sin(a)*Rw, 0.35);
    m.compose(p,q,s); ferrisLights.setMatrixAt(i,m); }
  ferrisLights.instanceMatrix.needsUpdate=true; ferrisLights.frustumCulled=false; fWheel.add(ferrisLights); })();
fCabins.forEach(function(cab){ const b=new THREE.Mesh(new THREE.SphereGeometry(0.1,10,10), new THREE.MeshBasicMaterial({color:0x33e0ff})); b.position.set(0,-0.7,0.3); cab.add(b); });
let ferrisAngle=0;

// --- 旋转茶杯 ---
const tea=new THREE.Group(); tea.position.set(21,0,-3); scene.add(tea);
const tBase=new THREE.Mesh(new THREE.CylinderGeometry(3.3,3.5,0.35,40),goldDark); tBase.position.y=0.175; tBase.receiveShadow=true; tea.add(tBase);
const tBaseN=new THREE.Mesh(new THREE.TorusGeometry(3.35,0.05,8,64),neon(0xff5bb0)); tBaseN.rotation.x=Math.PI/2; tBaseN.position.y=0.36; tea.add(tBaseN);
const tSpin=new THREE.Group(); tSpin.position.y=0.35; tea.add(tSpin);
const tCups=[]; const tCols=[0xff7fb0,0x66e6ff,0xffd27a,0x9a7bff,0x7cffb2];
for(let i=0;i<5;i++){ const a=i/5*Math.PI*2; const cg=new THREE.Group(); cg.position.set(Math.cos(a)*2.1,0,Math.sin(a)*2.1);
  const col=tCols[i]; const cm=new THREE.MeshStandardMaterial({color:col,metalness:0.3,roughness:0.35,emissive:col,emissiveIntensity:0.18,side:THREE.DoubleSide});
  const saucer=new THREE.Mesh(new THREE.CylinderGeometry(0.66,0.66,0.08,18),cm); saucer.position.y=0.05; cg.add(saucer);
  const body=new THREE.Mesh(new THREE.CylinderGeometry(0.54,0.4,0.6,18,1,true),cm); body.position.y=0.4; cg.add(body);
  const handle=new THREE.Mesh(new THREE.TorusGeometry(0.17,0.05,8,14),cm); handle.position.set(0.6,0.4,0); cg.add(handle);
  cg.traverse(o=>{if(o.isMesh)o.castShadow=true;}); tSpin.add(cg); tCups.push({g:cg,spin:0});
}
let teaAngle=0;

// --- 碰碰车 ---
const bumper=new THREE.Group(); bumper.position.set(0,0,15); scene.add(bumper);
const bFloor=new THREE.Mesh(new THREE.CylinderGeometry(3.4,3.4,0.15,40),new THREE.MeshStandardMaterial({color:0x101828,metalness:0.5,roughness:0.4})); bFloor.position.y=0.1; bFloor.receiveShadow=true; bumper.add(bFloor);
const bWall=new THREE.Mesh(new THREE.CylinderGeometry(3.5,3.5,0.6,40,1,true),new THREE.MeshStandardMaterial({color:0x1a1030,metalness:0.4,roughness:0.5,side:THREE.DoubleSide})); bWall.position.y=0.35; bumper.add(bWall);
const bNeon=new THREE.Mesh(new THREE.TorusGeometry(3.5,0.05,8,64),neon(0x33e0ff)); bNeon.rotation.x=Math.PI/2; bNeon.position.y=0.66; bumper.add(bNeon);
function makeCar(col){ const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.BoxGeometry(0.72,0.4,0.5),new THREE.MeshStandardMaterial({color:col,metalness:0.5,roughness:0.3,emissive:col,emissiveIntensity:0.22})); body.position.y=0.34; g.add(body);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(0.36,0.05,8,18),gold); ring.rotation.x=Math.PI/2; ring.position.y=0.2; g.add(ring);
  const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.08,8,8),neon(0xfff1a8)); lamp.position.set(0.34,0.4,0); g.add(lamp);
  g.traverse(o=>{if(o.isMesh)o.castShadow=true;}); return g; }
const bCars=[]; const bCols=[0xff5bb0,0x66e6ff,0xffd27a,0x9a7bff,0x7cffb2,0xff8a3d];
for(let i=0;i<6;i++){ const car=makeCar(bCols[i]); const a=Math.random()*Math.PI*2,r=Math.random()*2.2; car.position.set(Math.cos(a)*r,0.15,Math.sin(a)*r);
  const spd=1.1+Math.random()*0.8, dir=Math.random()*Math.PI*2; bCars.push({m:car,vx:Math.cos(dir)*spd,vz:Math.sin(dir)*spd}); bumper.add(car); }
// 玩家驾驶的车（乘坐碰碰车时显示）
const myCar=makeCar(0xffd34d); myCar.visible=false; scene.add(myCar);
const bump={x:0,z:0,h:0,v:0};

// --- 小火车轨道 ---
const trackR=22, trackY=0.25;
const railO=new THREE.Mesh(new THREE.TorusGeometry(trackR+0.13,0.045,8,180),gold); railO.rotation.x=Math.PI/2; railO.position.y=trackY; scene.add(railO);
const railI=new THREE.Mesh(new THREE.TorusGeometry(trackR-0.13,0.045,8,180),gold); railI.rotation.x=Math.PI/2; railI.position.y=trackY; scene.add(railI);
const railN=new THREE.Mesh(new THREE.TorusGeometry(trackR,0.03,8,200),neon(0x33e0ff)); railN.rotation.x=Math.PI/2; railN.position.y=trackY-0.02; scene.add(railN);
// 枕木：80 个实例合并为 1 次 draw call（原来 80 个独立网格 ×3 遍场景遍历）
const sleeperGeo=new THREE.BoxGeometry(0.5,0.05,0.16);
const sleepers=new THREE.InstancedMesh(sleeperGeo,goldDark,80);
(function(){ const m=new THREE.Matrix4(), q=new THREE.Quaternion(), p=new THREE.Vector3(), s=new THREE.Vector3(1,1,1), e=new THREE.Euler();
  for(let i=0;i<80;i++){ const a=i/80*Math.PI*2;
    p.set(Math.cos(a)*trackR,trackY-0.04,Math.sin(a)*trackR); e.set(0,-a,0); q.setFromEuler(e);
    m.compose(p,q,s); sleepers.setMatrixAt(i,m); }
  sleepers.instanceMatrix.needsUpdate=true; sleepers.receiveShadow=true; sleepers.frustumCulled=false; scene.add(sleepers); })();
function makeCarTrain(color,len){ const g=new THREE.Group(); const body=new THREE.Mesh(new THREE.BoxGeometry(len,0.5,0.6),new THREE.MeshStandardMaterial({color,metalness:0.6,roughness:0.3,emissive:color,emissiveIntensity:0.18})); body.position.y=0.35; g.add(body);
  [[-len*0.3,0.2],[len*0.3,0.2]].forEach(p=>{[-0.32,0.32].forEach(z=>{const w=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.14,0.08,12),goldDark);w.rotation.x=Math.PI/2;w.position.set(p[0],p[1],z);g.add(w);});}); g.traverse(o=>{if(o.isMesh)o.castShadow=true;}); return g; }
const train=new THREE.Group(); scene.add(train);
const loco=makeCarTrain(0xff3fa4,0.9); const chim=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.13,0.35,10),gold); chim.position.set(0.28,0.75,0); loco.add(chim); train.add(loco);
for(let i=0;i<3;i++){ const c=makeCarTrain([0x33e0ff,0xffd27a,0x9a7bff][i],0.8); c.position.z=-(i+1)*1.05; train.add(c); }
let trainAngle=0;

// --- 马戏团帐篷 ---
const tent=new THREE.Group(); tent.position.set(-25,0,-21); scene.add(tent);
const tWall=new THREE.Mesh(new THREE.CylinderGeometry(3,3,3,32,1,true),new THREE.MeshStandardMaterial({color:0x2a0f3a,metalness:0.3,roughness:0.7,side:THREE.DoubleSide})); tWall.position.y=1.5; tent.add(tWall);
const stripes=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=128;const g=cv.getContext('2d');for(let i=0;i<8;i++){g.fillStyle=i%2?'#ff3f8f':'#ffe6a8';g.fillRect(i*16,0,16,128);}return new THREE.CanvasTexture(cv);})();
const tRoof=new THREE.Mesh(new THREE.ConeGeometry(3.4,2.4,32,1,true),new THREE.MeshStandardMaterial({map:stripes,metalness:0.2,roughness:0.6,emissive:0x331122,emissiveIntensity:0.3,side:THREE.DoubleSide})); tRoof.position.y=4.2; tent.add(tRoof);
const tFlagPole=new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,1.2,8),gold); tFlagPole.position.y=6.1; tent.add(tFlagPole);
const tFlag=new THREE.Mesh(new THREE.PlaneGeometry(0.9,0.5),neon(0xff3fa4)); tFlag.position.set(0.45,6.4,0); tent.add(tFlag);
const tDoor=new THREE.Mesh(new THREE.PlaneGeometry(1.2,1.8),new THREE.MeshBasicMaterial({color:0xffd27a})); tDoor.position.set(0,0.9,3.01); tent.add(tDoor);

// --- 鬼屋 ---
const haunted=new THREE.Group(); haunted.position.set(25,0,-21); scene.add(haunted);
const hBody=new THREE.Mesh(new THREE.BoxGeometry(4.2,3.6,4.2),new THREE.MeshStandardMaterial({color:0x1a0f2e,metalness:0.3,roughness:0.82})); hBody.position.y=1.8; hBody.castShadow=hBody.receiveShadow=true; haunted.add(hBody);
const hRoof=new THREE.Mesh(new THREE.ConeGeometry(3.2,2.0,4),new THREE.MeshStandardMaterial({color:0x120a20,metalness:0.3,roughness:0.82})); hRoof.position.y=4.6; hRoof.rotation.y=Math.PI/4; haunted.add(hRoof);
const hWins=[]; [[-1.2,2.4,2.12],[1.2,2.4,2.12],[-1.2,1.1,2.12],[1.2,1.1,2.12]].forEach(p=>{const w=new THREE.Mesh(new THREE.PlaneGeometry(0.7,0.9),new THREE.MeshBasicMaterial({color:0x8affc0}));w.position.set(p[0],p[1],p[2]);haunted.add(w);hWins.push(w);});
const hDoor=new THREE.Mesh(new THREE.PlaneGeometry(1.0,1.8),new THREE.MeshBasicMaterial({color:0x2a0f3a})); hDoor.position.set(0,0.9,2.12); haunted.add(hDoor);

// --- 远景城堡 ---
const castle=new THREE.Group(); castle.position.z=-18; scene.add(castle);  // 外推为远景天际线，避免扩圈后被走到脚下
const stone=new THREE.MeshStandardMaterial({color:0x140b2e,metalness:0.35,roughness:0.82});
function tower(x,z,w,h,rh){ const b=new THREE.Mesh(new THREE.CylinderGeometry(w,w*1.05,h,14),stone); b.position.set(x,h/2,z); castle.add(b);
  const r=new THREE.Mesh(new THREE.ConeGeometry(w*1.25,rh,14),stone); r.position.set(x,h+rh/2,z); castle.add(r); }
tower(-12,-38,1.8,12,3.5); tower(12,-38,1.8,13,3.6); tower(-4,-40,1.3,8,2.4); tower(5,-39,1.3,9,2.6); tower(0,-41,2.1,17,4.5);

// ---------- 赛博霓虹轮廓 / 灯带 ----------
const neonLines=[];
function addEdges(mesh, color, opacity){
  const eg=new THREE.EdgesGeometry(mesh.geometry, 20);
  const mat=new THREE.LineBasicMaterial({color:color, transparent:true, opacity:(opacity||0.9)});
  const ls=new THREE.LineSegments(eg, mat); mesh.add(ls);
  neonLines.push({mat:mat, base:(opacity||0.9), phase:Math.random()*6.28}); return ls;
}
function neonBand(radius, y, tube, color, parent){
  const m=new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 72), neon(color));
  m.rotation.x=Math.PI/2; m.position.y=y; parent.add(m); return m;
}
// 鬼屋：紫主体棱 + 绿屋顶棱 + 顶底座环 + 地脚环 + 窗辉
addEdges(hBody,0x9a7bff,0.95); addEdges(hRoof,0x8affc0,0.9);
neonBand(3.05,3.61,0.045,0x8affc0,haunted);
neonBand(3.2,0.06,0.05,0x9a7bff,haunted);
hWins.forEach(function(w){ const f2=new THREE.Mesh(new THREE.PlaneGeometry(0.82,1.02), new THREE.MeshBasicMaterial({color:0x33ff9a,transparent:true,opacity:0.13,blending:THREE.AdditiveBlending,depthWrite:false})); f2.position.copy(w.position); f2.position.z+=0.006; haunted.add(f2); });
// 帐篷：墙/顶棱 + 墙角环 + 地脚环
addEdges(tWall,0xff3fa4,0.9); addEdges(tRoof,0xffd27a,0.9);
neonBand(3.02,3.0,0.05,0xff3fa4,tent);
neonBand(3.05,0.08,0.045,0xffd27a,tent);
// 城堡：逐塔轮廓 + 塔尖灯
const castleMeshes=castle.children.slice();
castleMeshes.forEach(function(o){ if(o.isMesh) addEdges(o,0x6b4bff,0.8); });
castleMeshes.forEach(function(o){ if(o.isMesh && o.geometry && o.geometry.type==='ConeGeometry'){
  const tip=new THREE.Mesh(new THREE.SphereGeometry(0.17,10,10), neon(0xffd27a));
  tip.position.copy(o.position); tip.position.y += (o.geometry.parameters.height/2); castle.add(tip); } });
// 园区赛博地灯边界
const parkRing=new THREE.Mesh(new THREE.TorusGeometry(52,0.06,8,220), neon(0x33e0ff)); parkRing.rotation.x=Math.PI/2; parkRing.position.y=0.03; scene.add(parkRing);
const parkRing2=new THREE.Mesh(new THREE.TorusGeometry(51.4,0.035,8,220), neon(0xff3fa4)); parkRing2.rotation.x=Math.PI/2; parkRing2.position.y=0.03; scene.add(parkRing2);
// --- 糖果棒 / 路灯（点缀 & 指引）---
function lamp(x,z,col){ const g=new THREE.Group(); const p=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,2.4,8),goldDark); p.position.y=1.2; g.add(p);
  const bulb=new THREE.Mesh(new THREE.SphereGeometry(0.16,12,12),neon(col)); bulb.position.y=2.5; g.add(bulb);
  const pl=new THREE.PointLight(col,8,10,2); pl.position.y=2.5; g.add(pl); g.position.set(x,0,z); scene.add(g); }
[[8,3,0xff5bb0],[-8,3,0x33e0ff],[8,12,0xffd27a],[-8,12,0x9a7bff]].forEach(function(p){lamp(p[0],p[1],p[2]);});

// 每个设施的"乘坐提示光圈"
function markerRing(x,z,col){ const m=new THREE.Mesh(new THREE.TorusGeometry(2.2,0.05,8,48),neon(col)); m.rotation.x=Math.PI/2; m.position.set(x,0.05,z); m.userData={base:0}; scene.add(m); markers.push({mesh:m,phase:Math.random()*6}); }
const markers=[];
markerRing(0,-9,0xff2fa0);       // 木马
markerRing(-22,-3,0x33e0ff);     // 摩天轮
markerRing(21,-3,0xff5bb0);      // 茶杯
markerRing(0,15,0xffd27a);       // 碰碰车
markerRing(0,trackR,0x33e0ff);   // 小火车站(在轨道前)
markerRing(28,0,0x66e6ff);   // 过山车上车点

// ---------- 地面雾气（体积感）----------
const mistTex=(()=>{const s=256,cv=document.createElement('canvas');cv.width=cv.height=s;const g=cv.getContext('2d');
  for(let i=0;i<52;i++){const x=Math.random()*s,y=Math.random()*s,r=18+Math.random()*70;const gr=g.createRadialGradient(x,y,0,x,y,r);
    gr.addColorStop(0,'rgba(255,255,255,'+(0.05+Math.random()*0.06).toFixed(3)+')');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill();}
  return new THREE.CanvasTexture(cv);})();
const mists=[];
for(let i=0;i<12;i++){
  const size=26+Math.random()*18;
  const m=new THREE.Mesh(new THREE.PlaneGeometry(size,size), new THREE.MeshBasicMaterial({map:mistTex,transparent:true,opacity:0.09+Math.random()*0.06,depthWrite:false,blending:THREE.AdditiveBlending,color:(i%3===0?0x9a7bff:(i%3===1?0x66e6ff:0xffd27a))}));
  m.rotation.x=-Math.PI/2; const ang=Math.random()*6.28, rad=Math.random()*44;
  m.position.set(Math.cos(ang)*rad, 0.5+Math.random()*1.6, Math.sin(ang)*rad-2); m.rotation.z=Math.random()*6.28; scene.add(m);
  mists.push({mesh:m, vx:(Math.random()-0.5)*0.35, vz:(Math.random()-0.5)*0.35, spin:(Math.random()-0.5)*0.08, base:0.09+Math.random()*0.06});
}

// ---------- 过山车轨道穿场 ----------
const cpts=[];
for(let k=0;k<16;k++){ const a=k/16*Math.PI*2; const rad=30+(k%2?2:-2); const h=5.5+5.2*Math.sin(k*0.92)+3.2*Math.cos(k*1.7); cpts.push(new THREE.Vector3(Math.cos(a)*rad, Math.max(1.2,h), Math.sin(a)*rad)); }
const coasterCurve=new THREE.CatmullRomCurve3(cpts,true,'catmullrom',0.5);
const coasterTrack=new THREE.Mesh(new THREE.TubeGeometry(coasterCurve,420,0.16,10,true), gold); coasterTrack.castShadow=true; scene.add(coasterTrack);
const coasterNeon=new THREE.Mesh(new THREE.TubeGeometry(coasterCurve,420,0.055,8,true), neon(0x33e0ff));
coasterNeon.material.transparent=true; coasterNeon.material.opacity=0.95; coasterNeon.material.blending=THREE.AdditiveBlending; scene.add(coasterNeon);
for(let k=0;k<16;k++){ const p=cpts[k]; if(p.y>2.4){ const col=new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.1,p.y,8), goldDark); col.position.set(p.x,p.y/2,p.z); col.castShadow=true; scene.add(col); } }
function makeCoasterCar(){ const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.5,1.3), new THREE.MeshStandardMaterial({color:0xff3fa4,metalness:0.7,roughness:0.3,emissive:0x551133,emissiveIntensity:0.4})); body.position.y=0.4; g.add(body);
  const seat=new THREE.Mesh(new THREE.BoxGeometry(0.6,0.35,0.5), new THREE.MeshStandardMaterial({color:0x33e0ff,metalness:0.5,roughness:0.3,emissive:0x113355,emissiveIntensity:0.4})); seat.position.set(0,0.72,-0.1); g.add(seat);
  const nose=new THREE.Mesh(new THREE.SphereGeometry(0.2,12,12), neon(0xfff1a8)); nose.position.set(0,0.45,0.7); g.add(nose);
  g.traverse(o=>{if(o.isMesh)o.castShadow=true;}); return g; }
const coasterCar=makeCoasterCar(); scene.add(coasterCar);
let coasterU=0;
// ---------- 节日限定粒子（圣诞雪 / 万圣南瓜 / 情人节爱心 / 春节灯笼） ----------
const snowN=900; const snowPos=new Float32Array(snowN*3); const snowSeed=new Float32Array(snowN);
for(let i=0;i<snowN;i++){ snowPos[i*3]=(Math.random()-0.5)*60; snowPos[i*3+1]=Math.random()*40; snowPos[i*3+2]=(Math.random()-0.5)*60; snowSeed[i]=Math.random(); }
const snowGeo=new THREE.BufferGeometry(); snowGeo.setAttribute('position',new THREE.BufferAttribute(snowPos,3));
const snowPts=new THREE.Points(snowGeo,new THREE.PointsMaterial({size:0.42,color:0xffffff,map:dotTex,transparent:true,opacity:0.95,depthWrite:false}));
snowPts.visible=false; scene.add(snowPts);

const pumpkinGroup=new THREE.Group(); pumpkinGroup.visible=false; scene.add(pumpkinGroup);
function makePumpkin(){ const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.SphereGeometry(0.5,16,12), new THREE.MeshStandardMaterial({color:0xff7a1a,emissive:0xff5500,emissiveIntensity:0.6,roughness:0.5,metalness:0.1})); body.scale.set(1,0.82,1); g.add(body);
  for(let k=0;k<6;k++){ const rib=new THREE.Mesh(new THREE.TorusGeometry(0.5,0.028,6,16,Math.PI), new THREE.MeshStandardMaterial({color:0xcc5500,roughness:0.6})); rib.rotation.y=k/6*Math.PI; rib.scale.set(1,0.82,1); g.add(rib); }
  const stem=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.08,0.22,8), new THREE.MeshStandardMaterial({color:0x3a7a2a,roughness:0.7})); stem.position.y=0.5; g.add(stem);
  const eyeMat=new THREE.MeshBasicMaterial({color:0xffe066});
  const e1=new THREE.Mesh(new THREE.SphereGeometry(0.07,8,8),eyeMat); e1.position.set(-0.15,0.05,0.44);
  const e2=e1.clone(); e2.position.set(0.15,0.05,0.44); g.add(e1); g.add(e2);
  g.traverse(function(o){ if(o.isMesh) o.castShadow=true; }); return g; }
const pumpkins=[];
for(let i=0;i<8;i++){ const p=makePumpkin(); const a=Math.random()*Math.PI*2, r=6+Math.random()*14;
  p.position.set(Math.cos(a)*r, 1.4+Math.random()*2.5, Math.sin(a)*r-2); p.scale.setScalar(0.8+Math.random()*0.6); pumpkinGroup.add(p);
  pumpkins.push({m:p, baseY:p.position.y, phase:Math.random()*6.28, orb:Math.random()*6.28, r:r}); }

const riseN=280; const risePos=new Float32Array(riseN*3); const riseSeed=new Float32Array(riseN);
for(let i=0;i<riseN;i++){ risePos[i*3]=(Math.random()-0.5)*44; risePos[i*3+1]=Math.random()*16; risePos[i*3+2]=(Math.random()-0.5)*44; riseSeed[i]=Math.random(); }
const riseGeo=new THREE.BufferGeometry(); riseGeo.setAttribute('position',new THREE.BufferAttribute(risePos,3));
const riseMat=new THREE.PointsMaterial({size:0.34,color:0xff5bb0,map:dotTex,transparent:true,opacity:0.9,depthWrite:false,blending:THREE.AdditiveBlending});
const risePts=new THREE.Points(riseGeo,riseMat); risePts.visible=false; scene.add(risePts);

function applyFestival(k){
  snowPts.visible=(k==='xmas');
  pumpkinGroup.visible=(k==='halloween');
  const riseOn=(k==='valentine'||k==='spring');
  risePts.visible=riseOn;
  if(k==='valentine') riseMat.color.setHex(0xff5bb0);
  else if(k==='spring') riseMat.color.setHex(0xff5a2a);
}
window.__fest=function(){ return {snow:snowPts.visible, pump:pumpkinGroup.visible, rise:risePts.visible}; };
// ---------- 节日主题配色 ----------
const THEMES={
 cyber:{name:'赛博紫',bg:0x06010f,fog:0x0a0620,key:0xffe9c0,outline:0x6b4bff,ring1:0x33e0ff,ring2:0xff3fa4,mist:[0x9a7bff,0x66e6ff,0xffd27a],fw:0.0},
 xmas:{name:'圣诞',bg:0x03110a,fog:0x06180f,key:0xeaf6ff,outline:0x33ff88,ring1:0xff3344,ring2:0x33ff88,mist:[0x66e6ff,0x7cffb2,0xffffff],fw:0.36},
 spring:{name:'春节',bg:0x180300,fog:0x2a0800,key:0xffd9a0,outline:0xffaa22,ring1:0xffdd33,ring2:0xff2a2a,mist:[0xffaa33,0xff5533,0xffdd88],fw:0.06},
 halloween:{name:'万圣',bg:0x0a0510,fog:0x140a1e,key:0xffb060,outline:0xff7a1a,ring1:0xff7a1a,ring2:0x9a7bff,mist:[0xff8a3d,0x9a7bff,0x7cffb2],fw:0.09},
 valentine:{name:'情人节',bg:0x150310,fog:0x22061a,key:0xffd0e0,outline:0xff5bb0,ring1:0xff5bb0,ring2:0xff9ecb,mist:[0xff8ad0,0xffd27a,0x9a7bff],fw:0.93},
 secret:{name:'隐藏·极光',bg:0x00101f,fog:0x001a2e,key:0xbfffe0,outline:0x00ffd0,ring1:0x00ffd0,ring2:0xb06bff,mist:[0x00ffd0,0x66e6ff,0xb06bff],fw:0.45}
};
let currentTheme='cyber';
function applyTheme(k){ const Th=THEMES[k]; if(!Th) return; currentTheme=k;
  scene.background.set(dayMode?0x9ec6e8:Th.bg); scene.fog.color.set(dayMode?0xcfe2ef:Th.fog); if(!dayMode) key.color.set(Th.key);
  parkRing.material.color.set(Th.ring1); parkRing2.material.color.set(Th.ring2);
  neonLines.forEach(function(n){ n.mat.color.set(Th.outline); });
  mists.forEach(function(m,i){ m.mesh.material.color.set(Th.mist[i%Th.mist.length]); });
  document.querySelectorAll('.theme-chip').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-t')===k); });
  applyFestival(k);
}
document.querySelectorAll('.theme-chip').forEach(function(b){ b.addEventListener('click',function(){ applyTheme(b.getAttribute('data-t')); }); });
applyTheme('cyber');

// ---------- 集章打卡 ----------
/* 核心 6 项在此声明，其余项目由 registerRide() 自动登记（key / emoji / 中文名一并补齐）。
   原实现只自动补 emoji、不补名称，导致成绩卡上云霄塔等 5 项显示成英文 key；
   同时 RIDE_KEYS.push 无去重，若手工预置 key 会重复计数。两处一并修正。 */
const RIDE_KEYS=['carousel','ferris','tea','bumper','train','coaster'];
const RIDE_EMOJI={carousel:'🎠',ferris:'🎡',tea:'🍵',bumper:'🚗',train:'🚂',coaster:'🎢'};
const RIDE_NAME={carousel:'旋转木马',ferris:'摩天轮',tea:'旋转茶杯',bumper:'碰碰车',train:'小火车',coaster:'过山车'};
const stamped=new Set(); let eggOn=false;
function updateStampUI(){ const el=document.getElementById('stampSlots'); if(!el) return;
  el.innerHTML=RIDE_KEYS.map(function(k){ return '<span class="slot'+(stamped.has(k)?' done':'')+'">'+RIDE_EMOJI[k]+'</span>'; }).join('');
  const cEl=document.getElementById('stampCount'); if(cEl) cEl.textContent=stamped.size+'/'+RIDE_KEYS.length; }
function toast(msg){ const el=document.getElementById('toast'); if(!el) return; el.textContent=msg; el.classList.add('show');
  clearTimeout(el._h); el._h=setTimeout(function(){ el.classList.remove('show'); },1900); }
function recordStamp(r){ if(eggOn) return; if(!r||!RIDE_EMOJI[r.key]) return; if(stamped.has(r.key)) return;
  stamped.add(r.key); updateStampUI(); toast('🎫 打卡 +1：'+r.name+'（'+stamped.size+'/'+RIDE_KEYS.length+'）');
  if(stamped.size===RIDE_KEYS.length) unlockEgg(); }
function unlockEgg(){ eggOn=true; const ov=document.getElementById('egg'); if(ov) ov.classList.add('show');
  for(let i=0;i<16;i++){ setTimeout(function(){ spawnFirework((Math.random()-0.5)*40,16+Math.random()*12,-12-Math.random()*24, Math.random()<0.5?180:120); }, i*220); }
  setTimeout(function(){ if(ov) ov.classList.remove('show'); }, 8500);
  toast('🏆 集齐 '+RIDE_KEYS.length+' 枚印章！彩蛋解锁 🎉');
  const sc=document.querySelector('.theme-chip[data-t="secret"]'); if(sc){ sc.classList.remove('hidden'); setTimeout(function(){ applyTheme('secret'); toast('🎁 解锁隐藏皮肤：极光！'); }, 600); } }
updateStampUI();
// ---------- NPC 小丑 ----------
const clown=new THREE.Group(); clown.position.set(10,0,21); scene.add(clown);
(function buildClown(){
  const red=new THREE.MeshStandardMaterial({color:0xff2a3a,roughness:0.5,emissive:0x330008,emissiveIntensity:0.28});
  const blue=new THREE.MeshStandardMaterial({color:0x2a7bff,roughness:0.5,emissive:0x001433,emissiveIntensity:0.22});
  const yellow=new THREE.MeshStandardMaterial({color:0xffd23a,roughness:0.5,emissive:0x332200,emissiveIntensity:0.22});
  const white=new THREE.MeshStandardMaterial({color:0xfff2e6,roughness:0.5});
  [-0.28,0.28].forEach(function(x){ const leg=new THREE.Mesh(new THREE.CylinderGeometry(0.13,0.13,0.9,10), blue); leg.position.set(x,0.55,0); clown.add(leg);
    const shoe=new THREE.Mesh(new THREE.SphereGeometry(0.24,12,10), yellow); shoe.scale.set(1.2,0.6,1.6); shoe.position.set(x,0.14,0.12); clown.add(shoe); });
  const body=new THREE.Mesh(new THREE.SphereGeometry(0.55,18,16), red); body.scale.set(1,1.1,0.9); body.position.y=1.5; clown.add(body);
  for(let i=0;i<10;i++){ const a=Math.random()*Math.PI*2, ph=Math.acos(2*Math.random()-1); const dot=new THREE.Mesh(new THREE.SphereGeometry(0.07,8,8), white); dot.position.set(Math.cos(a)*Math.sin(ph)*0.55, 1.5+Math.cos(ph)*0.6, Math.sin(a)*Math.sin(ph)*0.5); clown.add(dot); }
  [-1,1].forEach(function(s){ const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.09,0.7,8), red); arm.position.set(s*0.62,1.55,0); arm.rotation.z=s*0.5; clown.add(arm);
    const hand=new THREE.Mesh(new THREE.SphereGeometry(0.15,10,10), white); hand.position.set(s*0.9,1.28,0); clown.add(hand); });
  const head=new THREE.Mesh(new THREE.SphereGeometry(0.42,20,18), white); head.position.y=2.35; clown.add(head);
  const nose=new THREE.Mesh(new THREE.SphereGeometry(0.12,12,12), red); nose.position.set(0,2.33,0.4); clown.add(nose);
  [-0.15,0.15].forEach(function(x){ const eye=new THREE.Mesh(new THREE.SphereGeometry(0.06,10,10), new THREE.MeshBasicMaterial({color:0x111111})); eye.position.set(x,2.45,0.37); clown.add(eye); });
  const mouth=new THREE.Mesh(new THREE.TorusGeometry(0.16,0.035,8,16,Math.PI), new THREE.MeshBasicMaterial({color:0xcc1133})); mouth.position.set(0,2.22,0.38); mouth.rotation.z=Math.PI; clown.add(mouth);
  [0xff2a3a,0x2a7bff,0xffd23a,0x9a3aff,0x2aff9a].forEach(function(col,i){ const a=i/5*Math.PI*2; const h=new THREE.Mesh(new THREE.SphereGeometry(0.16,10,10), new THREE.MeshStandardMaterial({color:col,roughness:0.5,emissive:col,emissiveIntensity:0.22})); h.position.set(Math.cos(a)*0.32,2.72,Math.sin(a)*0.32); clown.add(h); });
  const hat=new THREE.Mesh(new THREE.ConeGeometry(0.2,0.6,16), new THREE.MeshStandardMaterial({color:0x9a3aff,roughness:0.5,emissive:0x220044,emissiveIntensity:0.3})); hat.position.y=3.02; clown.add(hat);
  const pom=new THREE.Mesh(new THREE.SphereGeometry(0.09,10,10), yellow); pom.position.y=3.34; clown.add(pom);
  clown.traverse(function(o){ if(o.isMesh) o.castShadow=true; });
})();
let clownJump=0;
const CLOWN_LINES=['欢迎来到梦幻游乐园！想坐摩天轮还是过山车呀？','嘿嘿，我刚刚差点把魔术帽吃掉了～','悄悄告诉你：坐遍 6 个项目会有惊喜哦！','看我的红鼻子，晚上会发光！','祝你今天笑得像气球一样圆～','嘘——生日那天记得回来看看我。'];
function clownInteract(){
  const msg=CLOWN_LINES[Math.floor(Math.random()*CLOWN_LINES.length)]; clownJump=1.0;
  try{ sfxTone(880,0.12,'square',0.12); setTimeout(function(){sfxTone(660,0.12,'square',0.12);},120); setTimeout(function(){sfxTone(990,0.18,'square',0.12);},240); }catch(e){}
  for(let i=0;i<3;i++){ (function(k){ setTimeout(function(){ spawnFirework(clown.position.x+(Math.random()-0.5)*3, 1.8+Math.random()*2, clown.position.z+(Math.random()-0.5)*3, 55); }, k*130); })(i); }
  const bubble=document.getElementById('clownMsg'); if(bubble){ bubble.textContent='🤡 小丑：'+msg; bubble.classList.add('show'); clearTimeout(bubble._h); bubble._h=setTimeout(function(){ bubble.classList.remove('show'); },4500); }
  if(Math.random()<0.35){ toast('🎈 小丑送了你一只彩色气球！'); }
}
window.__clown=clownInteract;
// ---------- 观景缆车（高空穿场） ----------
const towerTopY=15;
function skyTower(x,z){ const g=new THREE.Group(); g.position.set(x,0,z);
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.5,0.85,towerTopY,12), gold); pole.position.y=towerTopY/2; pole.castShadow=true; g.add(pole);
  const cap=new THREE.Mesh(new THREE.CylinderGeometry(1.6,1.6,0.5,16), goldDark); cap.position.y=towerTopY; g.add(cap);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(1.7,0.08,8,32), neon(0xff3fa4)); ring.rotation.x=Math.PI/2; ring.position.y=towerTopY+0.45; g.add(ring);
  const ring2=new THREE.Mesh(new THREE.TorusGeometry(1.3,0.05,8,28), neon(0x33e0ff)); ring2.rotation.x=Math.PI/2; ring2.position.y=towerTopY+0.45; g.add(ring2);
  scene.add(g); return new THREE.Vector3(x,towerTopY+0.3,z); }
const skyA=skyTower(-30,26), skyB=skyTower(30,-26);
const skyMid=new THREE.Vector3((skyA.x+skyB.x)/2, (skyA.y+skyB.y)/2 - 5, (skyA.z+skyB.z)/2);
const skyCurve=new THREE.CatmullRomCurve3([skyA, skyMid, skyB]);
const skyCable=new THREE.Mesh(new THREE.TubeGeometry(skyCurve,120,0.09,6,false), goldDark); scene.add(skyCable);
const skyNeon=new THREE.Mesh(new THREE.TubeGeometry(skyCurve,120,0.03,6,false), neon(0x33e0ff)); skyNeon.material.transparent=true; skyNeon.material.opacity=0.85; skyNeon.material.blending=THREE.AdditiveBlending; scene.add(skyNeon);
function makeGondola(col){ const g=new THREE.Group();
  const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.15,1.0,1.15), new THREE.MeshStandardMaterial({color:col,metalness:0.4,roughness:0.4,emissive:col,emissiveIntensity:0.22})); cabin.position.y=-1.25; g.add(cabin);
  const win=new THREE.Mesh(new THREE.BoxGeometry(1.18,0.45,0.5), new THREE.MeshBasicMaterial({color:0xbfe9ff,transparent:true,opacity:0.5})); win.position.y=-1.15; g.add(win);
  const roof=new THREE.Mesh(new THREE.ConeGeometry(0.95,0.5,4), gold); roof.position.y=-0.62; roof.rotation.y=Math.PI/4; g.add(roof);
  const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.85,6), goldDark); arm.position.y=-0.42; g.add(arm);
  g.traverse(function(o){if(o.isMesh)o.castShadow=true;}); return g; }
const gondolas=[]; [0xff5bb0,0x66e6ff,0xffd27a].forEach(function(col,i){ const gd=makeGondola(col); scene.add(gd);
  gondolas.push({m:gd, u:0.12+i*0.3, dir:(i%2?-1:1), speed:0.045+i*0.006, sway:Math.random()*6.28}); });
// ================= 第一人称控制 =================
const EYE=1.65;
const player={pos:new THREE.Vector3(0,0,30), yaw:0, pitch:0};
const keys={};
const joy={x:0,y:0,active:false};
if(isTouch) document.body.classList.add('touch');
let riding=null, returnPos=new THREE.Vector3();

// 乘坐设施定义
const rideDefs=[
  {key:'carousel', name:'旋转木马', pos:new THREE.Vector3(0,0,-9), zone:8.0, cam:carouselCam},
  {key:'ferris',   name:'摩天轮',   pos:new THREE.Vector3(-22,0,-3), zone:6.5, cam:ferrisCam},
  {key:'tea',      name:'旋转茶杯', pos:new THREE.Vector3(21,0,-3), zone:6.0, cam:teaCam},
  {key:'bumper',   name:'碰碰车',   pos:new THREE.Vector3(0,0,15), zone:6.5, cam:bumperCam, drive:true},
  {key:'train',    name:'小火车',   pos:new THREE.Vector3(0,0,trackR), zone:4.0, cam:trainCam},
  {key:'coaster',  name:'过山车',   pos:new THREE.Vector3(28,0,0), zone:5.5, cam:coasterCam},
];
let nearRide=null;
let nearClown=false;

// ---------- 扩建项目：风暴之锤 / 星环秋千 / 极光穹顶 ----------
function registerRide(def){
  rideDefs.push(def);
  if(RIDE_KEYS.indexOf(def.key)<0) RIDE_KEYS.push(def.key);   // 去重，避免重复计数
  RIDE_EMOJI[def.key]=def.emoji||'🎫';
  if(!RIDE_NAME[def.key]) RIDE_NAME[def.key]=def.name||def.key;  // 名称一并登记，成绩卡不再显示英文 key
  updateStampUI();
}
const outerDistrict=createOuterDistrict({
  scene:scene, neon:neon, gold:gold, goldDark:goldDark,
  addMarker:markerRing,
  registerRide:registerRide
});
const attractions=createAttractions({
  scene:scene, renderer:renderer, camera:camera,
  neon:neon, gold:gold, goldDark:goldDark,
  addMarker:markerRing,
  registerRide:registerRide
});
const life=createLife({
  scene:scene, neon:neon, gold:gold, goldDark:goldDark,
  addMarker:markerRing,
  registerRide:registerRide
});
const cableCar=createCableCar({
  scene:scene, gold:gold, goldDark:goldDark,
  addMarker:markerRing,
  registerRide:registerRide
});

// ---------- 阴影裁剪：小装饰件不参与阴影贴图 ----------
// 267 个投影体里有 231 个包围球半径 < 0.7，在 1024 的阴影图上不足 20px，
// 关掉它们的 castShadow 可把阴影 pass 的绘制量压到原来的 1/7，视觉几乎无差。
scene.traverse(function(o){
  if(!o.isMesh || !o.geometry) return;
  if(!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  const bs=o.geometry.boundingSphere;
  if(!bs) return;
  const sc=Math.max(o.scale.x,o.scale.y,o.scale.z);
  const rad=bs.radius*sc;
  if(o.castShadow && rad<0.7) o.castShadow=false;
  // 镜面 pass 只画"大件"：小装饰在反射里不足几个像素，却各付一次绘制
  if(!o.isInstancedMesh && rad<1.3 && o.material && o.material.blending!==THREE.AdditiveBlending) mirrorDetail.push(o);
});

function updateNearRide(){
  nearRide=null; let best=1e9;
  for(const r of rideDefs){ const dx=player.pos.x-r.pos.x, dz=player.pos.z-r.pos.z; const d2=dx*dx+dz*dz;
    if(d2<r.zone*r.zone && d2<best){ best=d2; nearRide=r; } }
}

function enterRide(r){
  riding=r; returnPos.copy(player.pos);
  if(r.key==='coaster'){ try{ startBGM(); }catch(e){} }
  if(r.key==='bumper'){ bump.x=0; bump.z=0; bump.v=0; bump.h=0; myCar.visible=true; myCar.position.set(0,0.15,10); }
  recordStamp(r); try{ playRideSfx(r.key); }catch(e){}
}
function exitRide(){
  if(riding && riding.key==='bumper'){ myCar.visible=false; }
  if(riding && riding.key==='cablecar'){ try{ cableCar.restore(); }catch(e){} }
  riding=null; player.pos.copy(returnPos);
  camera.fov=70; camera.updateProjectionMatrix();
  if(windGain && audioCtx){ try{ windGain.gain.setTargetAtTime(0.0, audioCtx.currentTime, 0.2); }catch(e){} }
}

// --- 鼠标/指针锁 ---
let locked=false;
/* 指针锁定的“回中位移”问题（本次修复）：
 * 浏览器在 requestPointerLock 成功时会把光标从点击处搬到视口中心，这段位移不会
 * 单独派发，而是并进用户之后第一个 mousemove 的 movementX/Y 里。
 * 旧方案按“点击点距中心”去猜测并做 ±6px 容差抵消——一旦用户锁定的同时正好在移动
 * 鼠标，合成位移与猜测值对不上就无法抵消，pitch 被一次性甩高（实测单帧可达 +24°），
 * 连续几次就钉死在上限，表现为“向前走一段，视角被拉到天上 / 画面猛地闪现”。
 * 新方案：① 锁定成功后的第一个 mousemove 整帧丢弃；② 关键——部分浏览器会把这段
 * 回中位移拆成连续多帧、每帧位移仍很大，只丢首帧会漏掉第 2、3 帧并逐帧把视角抬到天上，
 * 故在锁定后 1.2s 内凡单帧位移超过阈值(140px)的一律丢弃。这样无论点击在哪里、哪种浏览器、
 * 回中是单帧还是一串，都不会被回中位移带偏。 */
let lockClick=null, firstMoveAfterLock=false, lockAt=0;
const MAX_DELTA=120;   // 单帧位移上限（px）：防御异常跳变（旧值 200 过大，单帧即可甩 25°）

const startEl=document.getElementById('start');
const crossEl=document.getElementById('cross');
const promptEl=document.getElementById('prompt');

function requestLock(e){
  lockClick = e && typeof e.clientX==='number' ? {x:e.clientX, y:e.clientY} : {x:innerWidth/2, y:innerHeight/2};
  renderer.domElement.requestPointerLock();
}
renderer.domElement.addEventListener('click',function(e){ if(!locked) requestLock(e); });
startEl.addEventListener('click',function(e){ if(isTouch){ locked=true; startEl.style.display='none'; crossEl.style.display='block'; } else { requestLock(e); } });
document.addEventListener('pointerlockchange',function(){
  const was=locked;
  locked=(document.pointerLockElement===renderer.domElement);
  if(locked && !was){
    lockAt=performance.now();
    firstMoveAfterLock=true;   // 锁定后首个 mousemove 携带着“光标回中”位移，整帧丢弃
  }
  startEl.style.display=locked?'none':'grid';
  crossEl.style.display=locked?'block':'none';
});
document.addEventListener('mousemove',function(e){
  if(!locked) return;
  // 锁定后第一个事件：浏览器把“光标回中”的位移并进了这里，整帧丢弃，避免视角被甩飞
  if(firstMoveAfterLock){ firstMoveAfterLock=false; return; }
  const now=performance.now();
  let mx=e.movementX||0, my=e.movementY||0;
  // 关键加固：部分浏览器会把“光标回中”拆成连续多帧，且每帧仍是很大的位移（旧逻辑只丢首帧，
  // 第 2、3 帧的大位移仍会漏进来，逐帧把视角抬到天上）。锁定后 1.2 秒内，只要单帧位移超过
  // 阈值（正常环视远达不到），一律判为回中余波直接丢弃，这样即便回中被拆成几帧也不会甩飞视角。
  if(now-lockAt<1200 && (Math.abs(mx)>140 || Math.abs(my)>140)) return;
  if(mx>MAX_DELTA) mx=MAX_DELTA; else if(mx<-MAX_DELTA) mx=-MAX_DELTA;
  if(my>MAX_DELTA) my=MAX_DELTA; else if(my<-MAX_DELTA) my=-MAX_DELTA;
  player.yaw   -= mx*0.0022;
  player.pitch -= my*0.0022;
  player.pitch=Math.max(-1.2,Math.min(1.2,player.pitch));
});
addEventListener('keydown',function(e){
  keys[e.code]=true;
  if(e.code==='KeyE'){
    if(riding){ exitRide(); }
    else if(nearRide){ enterRide(nearRide); }
    else if(nearClown){ clownInteract(); }
  }
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup',function(e){ keys[e.code]=false; });
// ---------- 移动端触屏操作 ----------
const joyEl=document.getElementById('joy'), knobEl=document.getElementById('joyKnob'), rideBtn=document.getElementById('rideBtn');
function setJoy(dx,dy){ const R=46; const d=Math.hypot(dx,dy); const k=d>R?R/d:1; dx*=k; dy*=k;
  if(knobEl) knobEl.style.transform='translate('+dx+'px,'+dy+'px)';
  joy.x=dx/R; joy.y=-dy/R; joy.active=true; }
if(joyEl){
  let jId=null, base={x:0,y:0};
  joyEl.addEventListener('touchstart',function(e){ e.preventDefault(); const t=e.changedTouches[0]; jId=t.identifier;
    const r=joyEl.getBoundingClientRect(); base={x:r.left+r.width/2,y:r.top+r.height/2}; setJoy(t.clientX-base.x,t.clientY-base.y); },{passive:false});
  joyEl.addEventListener('touchmove',function(e){ e.preventDefault(); for(const t of e.changedTouches){ if(t.identifier===jId) setJoy(t.clientX-base.x,t.clientY-base.y); } },{passive:false});
  const endJ=function(e){ for(const t of e.changedTouches){ if(t.identifier===jId){ jId=null; joy.x=0;joy.y=0;joy.active=false; if(knobEl)knobEl.style.transform='translate(0,0)'; } } };
  joyEl.addEventListener('touchend',endJ); joyEl.addEventListener('touchcancel',endJ);
}
// 右侧滑动看四周
let lookId=null, lastL={x:0,y:0};
renderer.domElement.addEventListener('touchstart',function(e){ if(e.changedTouches.length){ const t=e.changedTouches[0]; lookId=t.identifier; lastL={x:t.clientX,y:t.clientY}; } },{passive:true});
renderer.domElement.addEventListener('touchmove',function(e){ for(const t of e.changedTouches){ if(t.identifier===lookId){ player.yaw-=(t.clientX-lastL.x)*0.005; player.pitch-=(t.clientY-lastL.y)*0.005; player.pitch=Math.max(-1.2,Math.min(1.2,player.pitch)); lastL={x:t.clientX,y:t.clientY}; } } e.preventDefault(); },{passive:false});
const endL=function(e){ for(const t of e.changedTouches){ if(t.identifier===lookId) lookId=null; } };
renderer.domElement.addEventListener('touchend',endL); renderer.domElement.addEventListener('touchcancel',endL);
// 乘坐/离开按钮
if(rideBtn){ rideBtn.addEventListener('touchstart',function(e){ e.preventDefault(); e.stopPropagation(); if(riding) exitRide(); else if(nearRide) enterRide(nearRide); else if(nearClown) clownInteract(); },{passive:false}); rideBtn.addEventListener('click',function(e){ e.preventDefault(); if(riding) exitRide(); else if(nearRide) enterRide(nearRide); else if(nearClown) clownInteract(); }); }
function updateMobileUI(){
  if(!rideBtn) return;
  let disp='none', txt='';
  if(document.body.classList.contains('touch')){
    if(riding){ disp='block'; txt='⬇ 离开'; }
    else if(nearRide){ disp='block'; txt='🔼 乘坐 '+nearRide.name; }
    else if(nearClown){ disp='block'; txt='🤡 和小丑互动'; }
  }
  if(rideBtn.style.display!==disp) rideBtn.style.display=disp;
  if(txt && rideBtn.textContent!==txt) rideBtn.textContent=txt;
}
window.__joy=function(x,y){ joy.x=x; joy.y=y; };
window.__pos=function(){ return {x:player.pos.x, z:player.pos.z}; };
window.__touchUI=function(){ document.body.classList.add('touch'); };
window.__barrage=function(){ for(let i=0;i<12;i++){ spawnFirework((Math.random()-0.5)*46,16+Math.random()*12,-12-Math.random()*26, Math.random()<0.5?170:110); } };

// ---------- 背景音乐（WebAudio 程序生成，无需外部文件） ----------
let audioCtx=null, bgmMaster=null, bgmOn=true, windGain=null;
function startBGM(){
  try{
    if(audioCtx){ if(audioCtx.state==='suspended') audioCtx.resume(); return; }
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return;
    audioCtx=new AC();
    const master=audioCtx.createGain(); master.gain.value=0.22; master.connect(audioCtx.destination); bgmMaster=master;
    // 风噪（过山车速度感）
    const wbuf=audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate*2), audioCtx.sampleRate); const wd=wbuf.getChannelData(0);
    for(let i=0;i<wd.length;i++) wd[i]=Math.random()*2-1;
    const wsrc=audioCtx.createBufferSource(); wsrc.buffer=wbuf; wsrc.loop=true;
    const wbp=audioCtx.createBiquadFilter(); wbp.type='bandpass'; wbp.frequency.value=1100; wbp.Q.value=0.7;
    const wg=audioCtx.createGain(); wg.gain.value=0.0; wsrc.connect(wbp); wbp.connect(wg); wg.connect(master); wsrc.start();
    windGain=wg;
    const delay=audioCtx.createDelay(); delay.delayTime.value=0.34; const fb=audioCtx.createGain(); fb.gain.value=0.32; const wet=audioCtx.createGain(); wet.gain.value=0.55;
    delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(master);
    const chords=[[220.00,261.63,329.63],[174.61,220.00,261.63],[196.00,246.94,293.66],[164.81,196.00,246.94]];
    let ci=0;
    function padStep(){ const now=audioCtx.currentTime; const chord=chords[ci%chords.length]; ci++;
      chord.forEach(function(freq){ const o=audioCtx.createOscillator(); o.type='sine'; o.frequency.value=freq; const g=audioCtx.createGain();
        g.gain.setValueAtTime(0.0001,now); g.gain.exponentialRampToValueAtTime(0.075,now+1.4); g.gain.exponentialRampToValueAtTime(0.0001,now+3.9);
        o.connect(g); g.connect(master); g.connect(delay); o.start(now); o.stop(now+4.1); }); }
    padStep(); setInterval(padStep,4000);
    const notes=[523.25,587.33,659.25,783.99,880.00,987.77,783.99,659.25]; let ni=0;
    setInterval(function(){ if(!bgmOn||!audioCtx) return; const now=audioCtx.currentTime; const f=notes[ni%notes.length]; ni++;
      const o=audioCtx.createOscillator(); o.type='triangle'; o.frequency.value=f; const g=audioCtx.createGain();
      g.gain.setValueAtTime(0.0001,now); g.gain.exponentialRampToValueAtTime(0.05,now+0.02); g.gain.exponentialRampToValueAtTime(0.0001,now+1.1);
      o.connect(g); g.connect(master); g.connect(delay); o.start(now); o.stop(now+1.2); }, 780);
  }catch(e){}
}
function setBgm(on){ bgmOn=on; try{ if(bgmMaster&&audioCtx) bgmMaster.gain.setTargetAtTime(on?0.22:0.0, audioCtx.currentTime, 0.1); }catch(e){} const b=document.getElementById('muteBtn'); if(b) b.textContent=on?'🔊':'🔇'; }
const muteBtn=document.getElementById('muteBtn');
if(muteBtn){ muteBtn.addEventListener('click',function(e){ e.stopPropagation(); startBGM(); setTimeout(function(){ setBgm(!bgmOn); },0); }); }
['pointerdown','touchstart'].forEach(function(ev){ window.addEventListener(ev, function once(){ startBGM(); window.removeEventListener(ev, once); }, {once:true, passive:true}); });
window.__bgm=startBGM; window.__mute=function(v){ setBgm(v); };
window.__fov=function(){return camera.fov;};
window.__theme=applyTheme;
window.__stamp=function(){return Array.from(stamped);};

// ---------- 每个项目独立音效 ----------
function sfxTone(freq,dur,type,vol,slideTo,delay){ if(!audioCtx) return; try{ const now=audioCtx.currentTime+(delay||0);
  const o=audioCtx.createOscillator(); o.type=type||'sine'; o.frequency.setValueAtTime(freq,now); if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, now+dur);
  const g=audioCtx.createGain(); g.gain.setValueAtTime(0.0001,now); g.gain.exponentialRampToValueAtTime(vol||0.15, now+0.02); g.gain.exponentialRampToValueAtTime(0.0001, now+dur);
  o.connect(g); g.connect(bgmMaster||audioCtx.destination); o.start(now); o.stop(now+dur+0.05); }catch(e){} }
function sfxNoise(dur,vol,freq,delay){ if(!audioCtx) return; try{ const now=audioCtx.currentTime+(delay||0);
  const n=Math.max(1,Math.floor(audioCtx.sampleRate*dur)); const buf=audioCtx.createBuffer(1,n,audioCtx.sampleRate); const d=buf.getChannelData(0); for(let i=0;i<n;i++) d[i]=(Math.random()*2-1)*(1-i/n);
  const s=audioCtx.createBufferSource(); s.buffer=buf; const f=audioCtx.createBiquadFilter(); f.type='bandpass'; f.frequency.value=freq||1200;
  const g=audioCtx.createGain(); g.gain.setValueAtTime(vol||0.15,now); g.gain.exponentialRampToValueAtTime(0.0001, now+dur);
  s.connect(f); f.connect(g); g.connect(bgmMaster||audioCtx.destination); s.start(now); s.stop(now+dur+0.02); }catch(e){} }
function playRideSfx(key){ if(!audioCtx){ try{ startBGM(); }catch(e){} } if(!audioCtx) return;
  if(key==='carousel'){ [523.25,659.25,783.99,1046.5].forEach(function(f,i){ sfxTone(f,0.5,'sine',0.12,null,i*0.12); }); }
  else if(key==='ferris'){ sfxTone(330,1.4,'sine',0.12,660); }
  else if(key==='tea'){ sfxTone(440,0.9,'triangle',0.1,520); setTimeout(function(){ sfxTone(520,0.9,'triangle',0.1,440); },300); }
  else if(key==='bumper'){ sfxNoise(0.18,0.22,900); sfxTone(120,0.22,'square',0.1); }
  else if(key==='train'){ sfxTone(200,0.85,'sawtooth',0.1,130); sfxNoise(0.5,0.07,600,0.1); }
  else if(key==='coaster'){ sfxNoise(1.3,0.16,1400); sfxTone(300,1.3,'sawtooth',0.08,900); }
}

// ---------- 拍照模式（隐藏 UI + 一键存图） ----------
let photoMode=false;
function togglePhoto(){ photoMode=!photoMode; document.body.classList.toggle('photo',photoMode);
  const tip=document.getElementById('photoTip'), sb=document.getElementById('shotBtn');
  if(tip) tip.style.display=photoMode?'block':'none'; if(sb) sb.style.display=photoMode?'block':'none'; }
function savePhoto(){ try{ renderFrame(); const url=renderer.domElement.toDataURL('image/png');
  const a=document.createElement('a'); a.href=url; a.download='游乐园_'+new Date().toISOString().replace(/[:.]/g,'-')+'.png';
  document.body.appendChild(a); a.click(); a.remove(); toast('📸 照片已保存'); }catch(e){ toast('截图失败'); } }
const photoBtn=document.getElementById('photoBtn'); if(photoBtn) photoBtn.addEventListener('click',function(e){ e.stopPropagation(); togglePhoto(); });
const photoExit=document.getElementById('photoExit'); if(photoExit) photoExit.addEventListener('click',function(e){ e.stopPropagation(); togglePhoto(); });
const shotBtn=document.getElementById('shotBtn'); if(shotBtn) shotBtn.addEventListener('click',function(e){ e.stopPropagation(); savePhoto(); });
addEventListener('keydown',function(e){ if(e.code==='KeyP'){ togglePhoto(); } else if(e.code==='KeyO' && photoMode){ savePhoto(); } });
window.__photo=togglePhoto; window.__savePhoto=savePhoto; window.__sfx=playRideSfx;

// ---------- 分享成绩卡 ----------
function makeShareCard(){
  try{
    renderFrame();
    const W=1080,H=1350; const cv=document.createElement('canvas'); cv.width=W; cv.height=H; const g=cv.getContext('2d');
    const src=renderer.domElement, sw=src.width, sh=src.height; const sc=Math.max(W/sw,H/sh), dw=sw*sc, dh=sh*sc;
    g.drawImage(src,(W-dw)/2,(H-dh)/2,dw,dh);
    const grd=g.createLinearGradient(0,0,0,H); grd.addColorStop(0,'rgba(10,4,25,.30)'); grd.addColorStop(0.5,'rgba(10,4,25,.55)'); grd.addColorStop(1,'rgba(10,4,25,.94)');
    g.fillStyle=grd; g.fillRect(0,0,W,H);
    g.strokeStyle='rgba(255,210,120,.9)'; g.lineWidth=6; g.strokeRect(26,26,W-52,H-52);
    g.textAlign='center';
    g.fillStyle='#ffd27a'; g.shadowColor='rgba(255,150,220,.9)'; g.shadowBlur=34;
    g.font='800 70px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif'; g.fillText('🎡 3D 游乐园', W/2, 190);
    g.shadowBlur=0; g.fillStyle='#ffffff'; g.font='700 42px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('我玩遍了全园 '+stamped.size+'/'+RIDE_KEYS.length+' 个项目！', W/2, 270);
    g.font='64px sans-serif'; g.fillText(RIDE_KEYS.map(function(k){return RIDE_EMOJI[k];}).join('  '), W/2, 400);
    /* 11 个项目，行距与字号相应收紧，避免超出卡片下边界 */
    g.font='600 26px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif'; let y=470;
    RIDE_KEYS.forEach(function(k){ const done=stamped.has(k); g.textAlign='left'; g.fillStyle=done?'#8affc0':'#8a80b0';
      g.fillText((done?'✅ ':'⬜ ')+RIDE_EMOJI[k]+' '+(RIDE_NAME[k]||k), 210, y); y+=42; });
    g.textAlign='center'; g.fillStyle='#ffe9b0'; g.font='600 32px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('主题：'+THEMES[currentTheme].name+'　·　'+new Date().toLocaleDateString('zh-CN'), W/2, H-150);
    g.fillStyle='#9a8fd0'; g.font='500 26px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('xs06.is-a.dev/games/3d-park', W/2, H-100);
    const a=document.createElement('a'); a.href=cv.toDataURL('image/png'); a.download='游乐园成绩卡_'+Date.now()+'.png'; document.body.appendChild(a); a.click(); a.remove();
    toast('🏅 成绩卡已生成并下载');
  }catch(e){ toast('成绩卡生成失败'); }
}

// ---------- 电影巡游模式 ----------
let cineMode=false, cineT=0;
function toggleCine(){ cineMode=!cineMode; document.body.classList.toggle('cine',cineMode);
  const ce=document.getElementById('cineExit'); if(ce) ce.style.display=cineMode?'block':'none';
  if(cineMode){ cineT=0; if(riding){ try{exitRide();}catch(e){} } }
  else { camera.fov=70; camera.updateProjectionMatrix(); }
}
const shareBtn=document.getElementById('shareBtn'); if(shareBtn) shareBtn.addEventListener('click',function(e){ e.stopPropagation(); makeShareCard(); });
const dayBtn=document.getElementById('dayBtn'); if(dayBtn) dayBtn.addEventListener('click',function(e){ e.stopPropagation(); setDay(!dayMode); });
const cineBtn=document.getElementById('cineBtn'); if(cineBtn) cineBtn.addEventListener('click',function(e){ e.stopPropagation(); toggleCine(); });
const cineExit=document.getElementById('cineExit'); if(cineExit) cineExit.addEventListener('click',function(e){ e.stopPropagation(); toggleCine(); });
addEventListener('keydown',function(e){ if(e.code==='KeyC'){ toggleCine(); } else if(e.code==='KeyG'){ makeShareCard(); } else if(e.code==='KeyN'){ setDay(!dayMode); } });
window.__share=makeShareCard; window.__cine=toggleCine; window.__day=setDay;
// ---------- 生日彩蛋（支持农历，默认农历四月初一） ----------
const cakeGroup=new THREE.Group(); cakeGroup.visible=false; cakeGroup.position.set(0,0,3); scene.add(cakeGroup);
(function buildCake(){
  const plate=new THREE.Mesh(new THREE.CylinderGeometry(1.7,1.8,0.1,32), new THREE.MeshStandardMaterial({color:0xf2f2ff,metalness:0.3,roughness:0.4})); plate.position.y=0.05; cakeGroup.add(plate);
  const tiers=[[1.5,0.9,0xffd1e6],[1.05,0.8,0xffe6a8],[0.62,0.62,0xb6e0ff]]; let y=0.1;
  tiers.forEach(function(t){ const mat=new THREE.MeshStandardMaterial({color:t[2],metalness:0.2,roughness:0.5,emissive:t[2],emissiveIntensity:0.06});
    const m=new THREE.Mesh(new THREE.CylinderGeometry(t[0],t[0]*1.02,t[1],32),mat); m.position.y=y+t[1]/2; m.castShadow=true; cakeGroup.add(m);
    const cream=new THREE.Mesh(new THREE.TorusGeometry(t[0]*0.98,0.06,8,32), new THREE.MeshStandardMaterial({color:0xfff6e0,roughness:0.6})); cream.rotation.x=Math.PI/2; cream.position.y=y+t[1]; cakeGroup.add(cream); y+=t[1]; });
  for(let i=0;i<5;i++){ const a=i/5*Math.PI*2, cr=0.5, cx=Math.cos(a)*cr, cz=Math.sin(a)*cr;
    const candle=new THREE.Mesh(new THREE.CylinderGeometry(0.04,0.04,0.4,8), new THREE.MeshStandardMaterial({color:0xff5bb0,emissive:0xff3377,emissiveIntensity:0.5})); candle.position.set(cx,y+0.2,cz); cakeGroup.add(candle);
    const flame=new THREE.Mesh(new THREE.ConeGeometry(0.06,0.16,8), new THREE.MeshBasicMaterial({color:0xffd27a})); flame.position.set(cx,y+0.48,cz); cakeGroup.add(flame); }
  const cherryMat=new THREE.MeshStandardMaterial({color:0xff2a2a,emissive:0x660000,emissiveIntensity:0.5,roughness:0.3});
  for(let i=0;i<8;i++){ const a=i/8*Math.PI*2; const ch=new THREE.Mesh(new THREE.SphereGeometry(0.09,10,10),cherryMat); ch.position.set(Math.cos(a)*0.8,y+0.02,Math.sin(a)*0.8); cakeGroup.add(ch); }
})();
function cnToNum(s){ s=(s||'').replace(/[月日号]/g,''); if(/^\d+$/.test(s)) return parseInt(s,10);
  const d={'零':0,'〇':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
  if(s.indexOf('十')>=0){ const p=s.split('十'); const ten=p[0]?d[p[0]]:1; const one=p[1]?d[p[1]]:0; return ten*10+one; }
  if(s==='正') return 1; if(s==='冬') return 11; if(s==='腊') return 12;
  let n=0; for(const ch of s){ if(d[ch]!==undefined) n=n*10+d[ch]; } return n||0; }
function lunarMD(date){ try{ const fmt=new Intl.DateTimeFormat('zh-u-ca-chinese',{month:'long',day:'numeric'}); const parts=fmt.formatToParts(date);
  let ms='',ds=''; parts.forEach(function(p){ if(p.type==='month') ms=p.value; if(p.type==='day') ds=p.value; });
  const leap=(ms.indexOf('闰')>=0); ms=ms.replace('闰',''); return {m:cnToNum(ms), d:cnToNum(ds), leap:leap}; }catch(e){ return null; } }
let bday={type:'lunar',m:4,d:1,leap:false,solar:''};
try{ const s=localStorage.getItem('bday'); if(s) bday=JSON.parse(s); }catch(e){}
function playBirthdaySong(){ if(!audioCtx){ try{startBGM();}catch(e){} } if(!audioCtx) return;
  const N={G4:392,A4:440,B4:493.88,C5:523.25,D5:587.33,E5:659.25,F5:698.46,G5:783.99};
  const seq=[['G4',.35],['G4',.25],['A4',.5],['G4',.5],['C5',.5],['B4',.9],['G4',.35],['G4',.25],['A4',.5],['G4',.5],['D5',.5],['C5',.9],['G4',.35],['G4',.25],['G5',.5],['E5',.5],['C5',.5],['B4',.5],['A4',.9],['F5',.35],['F5',.25],['E5',.5],['C5',.5],['D5',.5],['C5',.9]];
  let d=0; seq.forEach(function(s){ sfxTone(N[s[0]], s[1], 'triangle', 0.13, null, d); d+=s[1]; }); }
function showBirthdayEgg(sub){ cakeGroup.visible=true;
  const ov=document.getElementById('bday'); if(ov) ov.classList.add('show'); const sEl=document.getElementById('bdaySub'); if(sEl) sEl.textContent=sub||('农历'+bday.m+'月'+bday.d+'日 · 祝你生日快乐！');
  playBirthdaySong();
  for(let i=0;i<10;i++){ setTimeout(function(){ spawnFirework((Math.random()-0.5)*40,14+Math.random()*10,-8-Math.random()*18, Math.random()<0.5?170:110); }, i*260); }
  toast('🎂 生日快乐！');
  setTimeout(function(){ if(ov) ov.classList.remove('show'); }, 9000);
  setTimeout(function(){ cakeGroup.visible=false; }, 32000); }
function checkBirthday(){ try{ const now=new Date();
  if(bday.type==='lunar'){ const L=lunarMD(now); if(L && L.m===bday.m && L.d===bday.d && (!!L.leap===!!bday.leap)) showBirthdayEgg(); }
  else { if(bday.solar){ const t=new Date(bday.solar); if(t.getMonth()===now.getMonth() && t.getDate()===now.getDate()) showBirthdayEgg(); } } }catch(e){} }
const bdayBtn=document.getElementById('bdayBtn'), bdayPanel=document.getElementById('bdayPanel');
if(bdayBtn&&bdayPanel){ bdayBtn.addEventListener('click',function(e){ e.stopPropagation(); bdayPanel.style.display=(bdayPanel.style.display==='block')?'none':'block';
  document.getElementById('bMonth').value=bday.m; document.getElementById('bDay').value=bday.d; document.getElementById('bLeap').checked=!!bday.leap; if(bday.solar) document.getElementById('bSolar').value=bday.solar;
  document.querySelectorAll('input[name=btype]').forEach(function(r){ r.checked=(r.value===bday.type); }); }); }
document.querySelectorAll('input[name=btype]').forEach(function(r){ r.addEventListener('change',function(){ const lunar=(document.querySelector('input[name=btype]:checked')||{}).value!=='solar';
  document.getElementById('btypeLunar').style.display=lunar?'block':'none'; document.getElementById('btypeSolar').style.display=lunar?'none':'block'; }); });
const bSave=document.getElementById('bSave'); if(bSave) bSave.addEventListener('click',function(e){ e.stopPropagation(); const type=(document.querySelector('input[name=btype]:checked')||{}).value||'lunar';
  bday={type:type, m:parseInt(document.getElementById('bMonth').value,10)||1, d:parseInt(document.getElementById('bDay').value,10)||1, leap:document.getElementById('bLeap').checked, solar:document.getElementById('bSolar').value};
  try{ localStorage.setItem('bday', JSON.stringify(bday)); }catch(e){}
  document.getElementById('bHint').textContent='已保存：'+(type==='lunar'?('农历'+bday.m+'月'+bday.d+'日'+(bday.leap?'(闰)':'')):('公历 '+bday.solar)); toast('🎂 生日已保存'); });
const bPreview=document.getElementById('bPreview'); if(bPreview) bPreview.addEventListener('click',function(e){ e.stopPropagation(); showBirthdayEgg('预览模式 · 生日快乐！'); });
const bClose=document.getElementById('bClose'); if(bClose) bClose.addEventListener('click',function(e){ e.stopPropagation(); bdayPanel.style.display='none'; });
window.__bday=showBirthdayEgg; window.__lunar=function(){return lunarMD(new Date());}; window.__setBday=function(o){ bday=o; };
checkBirthday();

function updateWalk(dt){
  const speed=(keys['ShiftLeft']||keys['ShiftRight'])?10:6;
  const fx=-Math.sin(player.yaw), fz=-Math.cos(player.yaw);
  const rx=Math.cos(player.yaw), rz=-Math.sin(player.yaw);
  let fk=0, sk=0;
  if(keys['KeyW'])fk+=1; if(keys['KeyS'])fk-=1;
  if(keys['KeyD'])sk+=1; if(keys['KeyA'])sk-=1;
  fk+=joy.y; sk+=joy.x;
  const mx=fx*fk+rx*sk, mz=fz*fk+rz*sk;
  const len=Math.hypot(mx,mz);
  if(len>0.02){ const k=len>1?1/len:1; player.pos.x+=mx*k*speed*dt; player.pos.z+=mz*k*speed*dt; }
  const Rlimit=52; const d=Math.hypot(player.pos.x,player.pos.z);
  if(d>Rlimit){ player.pos.x*=Rlimit/d; player.pos.z*=Rlimit/d; }
}

function updateBumper(dt){
  const acc=6, turn=2.2, maxv=7;
  let thr=0, tin=0;
  if(keys['KeyW'])thr+=1; if(keys['KeyS'])thr-=1;
  if(keys['KeyA'])tin+=1; if(keys['KeyD'])tin-=1;
  thr+=joy.y; tin+=joy.x;
  if(Math.abs(thr)>0.02) bump.v+=thr*acc*dt; else bump.v*=0.96;
  bump.v=Math.max(-3,Math.min(maxv,bump.v));
  bump.h+=tin*turn*dt;
  const fx=Math.sin(bump.h), fz=Math.cos(bump.h);
  bump.x+=fx*bump.v*dt; bump.z+=fz*bump.v*dt;
  const d=Math.hypot(bump.x,bump.z);
  if(d>2.7){ const nx=bump.x/d,nz=bump.z/d; const dot=bump.v; bump.x=nx*2.7; bump.z=nz*2.7; bump.v=-dot*0.4; }
  myCar.position.set(bump.x,0.15,10+bump.z); myCar.rotation.y=bump.h;
}

// --- 各设施乘坐视角 ---
const _v=new THREE.Vector3(), _t=new THREE.Vector3(), _cp=new THREE.Vector3(), _ctan=new THREE.Vector3();
function carouselCam(t){
  const a=carAngle+0.6, seatR=3.7;
  _v.set(Math.cos(a)*seatR, platY+2.2, -6+Math.sin(a)*seatR);
  _t.set(_v.x+Math.cos(a)*4, _v.y-0.7, _v.z+Math.sin(a)*4);
  return {pos:_v, target:_t};
}
function ferrisCam(t){
  const a=ferrisAngle;
  _v.set(-15+Math.cos(a)*Rw, cyF+Math.sin(a)*Rw, -1.0);
  _t.set(_v.x, _v.y-0.2, _v.z+8);
  return {pos:_v, target:_t};
}
function teaCam(t){
  const a=teaAngle+2.1;
  _v.set(14+Math.cos(a)*2.1, 1.25, -2+Math.sin(a)*2.1);
  _t.set(_v.x+Math.cos(a)*3, _v.y-0.2, _v.z+Math.sin(a)*3);
  return {pos:_v, target:_t};
}
function bumperCam(t){
  _v.set(bump.x, 0.95, 10+bump.z);
  const fx=Math.sin(bump.h), fz=Math.cos(bump.h);
  _t.set(_v.x+fx*3, _v.y-0.2, _v.z+fz*3);
  return {pos:_v, target:_t};
}
function trainCam(t){
  const a=trainAngle;
  _v.set(Math.cos(a)*trackR, 1.7, Math.sin(a)*trackR);
  _t.set(_v.x-Math.sin(a)*3, _v.y-0.1, _v.z+Math.cos(a)*3);
  return {pos:_v, target:_t};
}

function coasterCam(t){
  _v.set(_cp.x, _cp.y+1.5, _cp.z);
  _t.set(_cp.x+_ctan.x*9, _cp.y+_ctan.y*9+1.2, _cp.z+_ctan.z*9);
  return {pos:_v, target:_t};
}
// ---------- 烟花（自动 + 太浪漫） ----------
const fireworks=[]; let fwNext=0, showEnd=0, showSpawn=0, nextShow=14;
function spawnFirework(ox,oy,oz,cnt){
  const n=cnt||120, pos=new Float32Array(n*3), vel=[], col=new Float32Array(n*3); const hue=(THEMES[currentTheme].fw+(Math.random()-0.5)*0.16+1)%1, cc=new THREE.Color();
  for(let i=0;i<n;i++){ const th=Math.random()*Math.PI*2, ph=Math.acos(2*Math.random()-1), spd=3+Math.random()*3.4;
    vel.push(Math.sin(ph)*Math.cos(th)*spd, Math.cos(ph)*spd, Math.sin(ph)*Math.sin(th)*spd);
    cc.setHSL((hue+Math.random()*0.12)%1,1,0.6); col[i*3]=cc.r; col[i*3+1]=cc.g; col[i*3+2]=cc.b; }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('color',new THREE.BufferAttribute(col,3));
  const m=new THREE.PointsMaterial({size:0.24,vertexColors:true,transparent:true,opacity:1,depthWrite:false,blending:THREE.AdditiveBlending,map:dotTex});
  const pts=new THREE.Points(g,m);
  if(ox===undefined){ ox=(Math.random()-0.5)*44; oy=15+Math.random()*10; oz=-14-Math.random()*24; }
  pts.position.set(ox,oy,oz); scene.add(pts);
  fireworks.push({pts:pts,vel:vel,life:0,max:(cnt?2.3:1.8)+Math.random()*0.8});
}
function updateFireworks(dt,t){
  if(t>nextShow){ showEnd=t+6.5; showSpawn=0; nextShow=t+40+Math.random()*20; }
  if(t<showEnd){
    if(t>showSpawn){ const big=Math.random()<0.42; spawnFirework((Math.random()-0.5)*46,16+Math.random()*12,-12-Math.random()*26,big?170:110); showSpawn=t+0.2+Math.random()*0.26; }
  } else if(t>fwNext){ spawnFirework(); fwNext=t+1.6+Math.random()*2.0; }
  for(let i=fireworks.length-1;i>=0;i--){ const fw=fireworks[i]; fw.life+=dt; const arr=fw.pts.geometry.attributes.position.array;
    for(let k=0;k<arr.length/3;k++){ fw.vel[k*3+1]-=4.2*dt; arr[k*3]+=fw.vel[k*3]*dt; arr[k*3+1]+=fw.vel[k*3+1]*dt; arr[k*3+2]+=fw.vel[k*3+2]*dt; }
    fw.pts.geometry.attributes.position.needsUpdate=true; fw.pts.material.opacity=Math.max(0,1-fw.life/fw.max);
    if(fw.life>=fw.max){ scene.remove(fw.pts); fw.pts.geometry.dispose(); fw.pts.material.dispose(); fireworks.splice(i,1); } }
}

// ---------- 后期（后处理模块异步加载：首帧直接渲染，加载完成后挂回色调映射链） ----------
/* 这里刻意不使用 UnrealBloomPass：
   1) 它的 5 级 mip 链在 render target 变小（自适应分辨率 / 极端暗场）时会输出黑帧，
      表现为特定视角整屏发黑或出现大块黑斑，且 strength=0 / threshold 调高都无法规避；
   2) 它每帧要多做高亮提取 + 10 次模糊 + 合成，是本页最大的 draw call 来源。
   场景里的霓虹本体已是 MeshBasicMaterial 高亮色 + Additive 极光/喷泉，去掉 Bloom
   后观感几乎不变，却同时消除了黑屏与一大笔渲染开销。 */
let composer=null;
function renderFrame(){ if(composer && !window.__noPost) composer.render(); else renderer.render(scene,camera); }
Promise.all([
  import('three/addons/postprocessing/EffectComposer.js'),
  import('three/addons/postprocessing/RenderPass.js'),
  import('three/addons/postprocessing/OutputPass.js')
]).then(function(mods){
  const c=new mods[0].EffectComposer(renderer);
  c.addPass(new mods[1].RenderPass(scene,camera));
  c.addPass(new mods[2].OutputPass());
  composer=c; window.__postReady=true;
  window.__composer=c; window.__renderer=renderer;
}).catch(function(e){ console.warn('后处理模块加载失败，保持直接渲染',e); });

addEventListener('resize',function(){ camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth,innerHeight); if(composer) composer.setSize(innerWidth,innerHeight); });
xsMark('xs:park:interactive');

// ---------- 主循环 ----------
camera.rotation.order='YXZ';
const clock=new THREE.Clock(); let _p=0, frameIndex=0, particleDt=0;
let firstFrameMarked=false;
let _ftAcc=0, _ftN=0;   // 自适应分辨率用的帧时间累加器
// DOM 写入缓存：内容未变时不重复写 innerHTML/display，避免每帧解析 HTML
let _promptHtml=null;
function setPrompt(html){ if(_promptHtml!==html){ _promptHtml=html; promptEl.innerHTML=html; } if(promptEl.style.display!=='block') promptEl.style.display='block'; }
function hidePrompt(){ if(promptEl.style.display!=='none') promptEl.style.display='none'; }
function animate(){
  const t=clock.getElapsedTime(); const dt=Math.min(0.05,t-_p); _p=t;
  const frame=frameIndex++; const updateParticles=(frame&1)===1, updateDistant=frame%3===0; particleDt+=dt;

  // 自适应分辨率：按滚动平均帧时间调 pixelRatio（卡顿降、流畅回升）
  _ftAcc+=dt; _ftN++;
  if(_ftN>=24){ const avg=_ftAcc/_ftN; _ftAcc=0; _ftN=0;
    const cur=renderer.getPixelRatio(); let next=cur;
    // 下限 1.0：再降会让 UnrealBloomPass 的最小 mip 缩到 30x18 以下，
    // 高斯模糊在极小 render target 上会输出黑帧（表现为特定视角整屏发黑）。
    if(avg>0.024) next=Math.max(1.0,cur-0.15);
    else if(avg<0.0135) next=Math.min(1.5,cur+0.1);
    if(Math.abs(next-cur)>0.01){ renderer.setPixelRatio(next); renderer.setSize(innerWidth,innerHeight);
      // setPixelRatio 内部已按新比例重设所有 pass 尺寸，不要再单独改 bloomPass
      if(composer){ composer.setPixelRatio(next); composer.setSize(innerWidth,innerHeight); } }
  }

  // 设施动画
  carAngle+=dt*0.5; carousel.rotation.y=carAngle;
  horses.forEach(function(h){ h.mesh.position.y=h.baseY+Math.sin(t*2.2+h.phase)*0.22; });
  ferrisAngle+=dt*0.17; fWheel.rotation.z=ferrisAngle; fCabins.forEach(function(c){c.rotation.z=-ferrisAngle;});
  if(updateDistant){ for(let i=0;i<48;i++){ _flCol.setHSL((((i/48*2)+t*0.12)%1+1)%1,1,0.62); ferrisLights.setColorAt(i,_flCol); } ferrisLights.instanceColor.needsUpdate=true; }
  teaAngle+=dt*0.6; tSpin.rotation.y=teaAngle; tCups.forEach(function(c){c.spin+=dt*1.4; c.g.rotation.y=c.spin;});
  trainAngle+=dt*0.32; train.position.set(Math.cos(trainAngle)*trackR,trackY+0.4,Math.sin(trainAngle)*trackR); train.rotation.y=-trainAngle-Math.PI/2;
  // 环境碰碰车乱撞
  bCars.forEach(function(cc){ const p=cc.m.position; p.x+=cc.vx*dt; p.z+=cc.vz*dt; const d2=p.x*p.x+p.z*p.z;
    if(d2>7.0225){ const d=Math.sqrt(d2), nx=p.x/d,nz=p.z/d,dot=cc.vx*nx+cc.vz*nz; cc.vx-=2*dot*nx; cc.vz-=2*dot*nz; p.x=nx*2.65; p.z=nz*2.65; }
    cc.m.rotation.y=Math.atan2(cc.vx,cc.vz); });
  // 鬼屋窗闪
  if(updateDistant) hWins.forEach(function(w,i){ w.material.color.setHSL(0.34+0.12*Math.sin(t*3+i*1.7),0.85,0.45+0.2*Math.sin(t*5+i)); });
  // 霓虹轮廓呼吸
  if(updateDistant) neonLines.forEach(function(n){ n.mat.opacity=n.base*(0.55+0.45*(0.5+0.5*Math.sin(t*2+n.phase))); });
  // 萤火虫
  if(updateParticles){
    const fa=fGeo.attributes.position.array;
    for(let i=0;i<FN;i++){ let y=fa[i*3+1]+0.024*(0.5+fSeed[i]); if(y>11)y=0.2; fa[i*3+1]=y;
      fa[i*3]=fa[i*3]+Math.sin(t*0.6+fSeed[i]*6.28)*0.01; fa[i*3+2]=fa[i*3+2]+Math.cos(t*0.5+fSeed[i]*6.28)*0.01; }
    fGeo.attributes.position.needsUpdate=true; fMat.size=0.11+0.05*Math.sin(t*3);
  }
  // 气球
  balloons.forEach(function(bl){ bl.mesh.position.y+=dt*bl.speed; if(bl.mesh.position.y>13)bl.mesh.position.y=1.5;
    bl.mesh.position.x=bl.baseX+Math.sin(t*0.8+bl.sway)*0.6; bl.mesh.position.z=bl.baseZ+Math.cos(t*0.7+bl.sway)*0.6; });
  // 提示光圈呼吸
  markers.forEach(function(m){ const s=1+0.08*Math.sin(t*3+m.phase); m.mesh.scale.set(s,s,1); m.mesh.material.opacity=1; });
  // 烟花
  // 雾气漂移
  mists.forEach(function(m){ m.mesh.position.x+=m.vx*dt; m.mesh.position.z+=m.vz*dt; m.mesh.rotation.z+=m.spin*dt;
    if(m.mesh.position.x*m.mesh.position.x+m.mesh.position.z*m.mesh.position.z>1444){ m.vx*=-1; m.vz*=-1; }
    m.mesh.material.opacity=m.base*(0.7+0.3*Math.sin(t*0.7+m.spin*10)); });
  // 过山车行驶
  coasterU=(coasterU+dt*0.045)%1;
  coasterCurve.getPointAt(coasterU,_cp); coasterCurve.getTangentAt(coasterU,_ctan);
  coasterCar.position.set(_cp.x, _cp.y+0.35, _cp.z); coasterCar.rotation.y=Math.atan2(_ctan.x,_ctan.z);
  // 节日粒子
  if(snowPts.visible&&updateParticles){ const a=snowGeo.attributes.position.array; for(let i=0;i<snowN;i++){ a[i*3+1]-=(1.2+snowSeed[i]*2.2)*particleDt; a[i*3]+=Math.sin(t*0.8+snowSeed[i]*6.28)*0.02; if(a[i*3+1]<0){ a[i*3+1]=38+Math.random()*4; a[i*3]=(Math.random()-0.5)*60; a[i*3+2]=(Math.random()-0.5)*60; } } snowGeo.attributes.position.needsUpdate=true; }
  if(pumpkinGroup.visible){ pumpkins.forEach(function(p){ p.orb+=dt*0.3; p.m.position.x=Math.cos(p.orb+p.phase)*p.r; p.m.position.z=Math.sin(p.orb+p.phase)*p.r-2; p.m.position.y=p.baseY+Math.sin(t*1.5+p.phase)*0.4; p.m.rotation.y=t*0.6+p.phase; }); }
  if(risePts.visible&&updateParticles){ const a=riseGeo.attributes.position.array; for(let i=0;i<riseN;i++){ a[i*3+1]+=(0.8+riseSeed[i]*1.2)*particleDt; if(a[i*3+1]>17){ a[i*3+1]=-1; a[i*3]=(Math.random()-0.5)*44; a[i*3+2]=(Math.random()-0.5)*44; } } riseGeo.attributes.position.needsUpdate=true; riseMat.size=0.28+0.08*Math.sin(t*4); }
  // 小丑朝向镜头 + 跳跃
  if(clown){ clown.rotation.y=Math.atan2(camera.position.x-clown.position.x, camera.position.z-clown.position.z);
    if(clownJump>0){ clownJump-=dt; clown.position.y=Math.abs(Math.sin((1-clownJump)*12))*0.5*Math.max(0,clownJump); }
    else { clown.position.y=Math.sin(t*2)*0.05; } }  // 观景缆车吊厢往复
  gondolas.forEach(function(gd){
    gd.u += gd.speed*gd.dir*dt;
    if(gd.u>0.94){ gd.u=0.94; gd.dir=-1; } else if(gd.u<0.06){ gd.u=0.06; gd.dir=1; }
    const p=skyCurve.getPointAt(gd.u); gd.m.position.set(p.x, p.y-0.2, p.z);
    gd.m.rotation.z=Math.sin(t*1.2+gd.sway)*0.06;
  }); if(updateParticles){ updateFireworks(particleDt,t); particleDt=0; }
  // 扩建项目（大摆锤 / 飞椅 / 泼溅穹顶 / 外围区）
  attractions.update(t, dt, frame);
  outerDistrict.update(t, dt);
  life.update(t, dt);
  cableCar.update(t, dt);
  // 相机
  if(cineMode){ cineT+=dt; const ca=cineT*0.12, cR=23; camera.position.set(Math.cos(ca)*cR, 8+3*Math.sin(ca*0.7), Math.sin(ca)*cR-4); camera.lookAt(0,3.2,-4); if(camera.fov!==66){ camera.fov=66; camera.updateProjectionMatrix(); } hidePrompt(); } else if(riding){
    if(riding.key==='bumper'){ updateBumper(dt); }
    const c=riding.cam(t); camera.position.copy(c.pos); camera.lookAt(c.target);
    if(riding.key==='coaster'){
      const feel=Math.min(1,0.35+Math.abs(_ctan.y)*1.1+0.15*Math.sin(t*3));
      const tf=70+22*feel; camera.fov+=(tf-camera.fov)*Math.min(1,dt*6); camera.updateProjectionMatrix();
      camera.position.x+=(Math.random()-0.5)*0.06*feel; camera.position.y+=(Math.random()-0.5)*0.06*feel;
      if(windGain&&audioCtx) windGain.gain.setTargetAtTime(0.02+0.10*feel, audioCtx.currentTime, 0.12);
    }
    setPrompt('🎠 正在体验 <b>'+riding.name+'</b>　·　按 <b>E</b> 离开');
  } else {
    updateWalk(dt);
    updateNearRide();
    const cdx=player.pos.x-clown.position.x, cdz=player.pos.z-clown.position.z; nearClown=(cdx*cdx+cdz*cdz<16.0);
    camera.position.set(player.pos.x, EYE, player.pos.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    if(locked && nearRide){ setPrompt('走近了！按 <b>E</b> 乘坐 <b>'+nearRide.name+'</b>'); }
    else if(locked && nearClown){ setPrompt('按 <b>E</b> 和 <b>🤡 小丑</b> 互动'); }
    else { hidePrompt(); }
  }
  updateMobileUI();
  renderFrame();
  if(!firstFrameMarked){ firstFrameMarked=true; requestAnimationFrame(()=>xsMark('xs:park:first-frame')); }
  requestAnimationFrame(animate);
}
animate();

/* ---------- 静态几何自动合批（降低 draw call） ----------
 * 依据：CPU 4x 节流下帧率 179→28，说明提交绘制命令（draw call）才是主要瓶颈，
 * GPU 填充不是。合批是唯一能同时减少主 pass 与 transmission pass 的手段。
 * 做法：只合并「连续 3 帧世界矩阵不变」的不透明静态 mesh，按材质参数分组。
 * 关键：缺法线的几何体必须先克隆再 computeVertexNormals —— 直接合并会让整组
 * 光照失效，这正是第一次尝试出现大片黑区的根因。透明/加法混合、以及镜面裁剪
 * 列表中的对象一律跳过，保证反射 pass 的裁剪仍然有效。 */
(function staticMerge(){
  scene.updateMatrixWorld(true);
  const snap=new Map();
  scene.traverse(function(o){ if(o.isMesh&&!o.isInstancedMesh) snap.set(o,o.matrixWorld.clone()); });

  let f=0;
  (function wait(){
    if(++f<3){ requestAnimationFrame(wait); return; }
    try{
      scene.updateMatrixWorld(true);
      const eq=function(a,b){ for(let i=0;i<16;i++) if(Math.abs(a.elements[i]-b.elements[i])>1e-6) return false; return true; };
      const mirrorSet=new Set(mirrorDetail||[]);
      const sig=function(m){ return [m.type,m.color?m.color.getHexString():'-',m.blending,m.side,m.opacity,m.map?m.map.uuid:'no',m.metalness,m.roughness,m.emissive?m.emissive.getHexString():'-',m.emissiveIntensity].join('|'); };
      const groups=new Map();
      scene.traverse(function(o){
        if(!o.isMesh||o.isInstancedMesh) return;
        const m=o.material; if(!m||Array.isArray(m)) return;
        if(m.transparent||m.blending!==1) return;      // 只处理不透明
        if(mirrorSet.has(o)) return;                   // 保留镜面裁剪
        const p=snap.get(o); if(!p||!eq(p,o.matrixWorld)) return;  // 动态对象跳过
        const k=sig(m); if(!groups.has(k)) groups.set(k,{mat:m,list:[]});
        groups.get(k).list.push(o);
      });

      let mergedCount=0, groupsMerged=0;
      const removedGeos=[];
      groups.forEach(function(g){
        if(g.list.length<2) return;
        const geos=g.list.map(function(o){
          let geo=o.geometry;
          if(!geo.attributes.normal){ geo=geo.clone(); geo.computeVertexNormals(); }
          return {geo:geo, mat4:o.matrixWorld};
        });
        let total=0, hasU=true;
        geos.forEach(function(x){ total+=x.geo.attributes.position.count; if(!x.geo.attributes.uv) hasU=false; });
        const pos=new Float32Array(total*3), nor=new Float32Array(total*3);
        const uv=hasU?new Float32Array(total*2):null;
        const idx=[]; let vo=0;
        const v3=new THREE.Vector3(), nm=new THREE.Matrix3();
        geos.forEach(function(x){
          const p=x.geo.attributes.position, n=x.geo.attributes.normal, u=x.geo.attributes.uv;
          nm.getNormalMatrix(x.mat4);
          for(let i=0;i<p.count;i++){ v3.set(p.getX(i),p.getY(i),p.getZ(i)).applyMatrix4(x.mat4); const b=(vo+i)*3; pos[b]=v3.x; pos[b+1]=v3.y; pos[b+2]=v3.z; }
          for(let i=0;i<n.count;i++){ v3.set(n.getX(i),n.getY(i),n.getZ(i)).applyMatrix3(nm).normalize(); const b=(vo+i)*3; nor[b]=v3.x; nor[b+1]=v3.y; nor[b+2]=v3.z; }
          if(hasU) for(let i=0;i<u.count;i++){ const b=(vo+i)*2; uv[b]=u.getX(i); uv[b+1]=u.getY(i); }
          if(x.geo.index){ for(let i=0;i<x.geo.index.count;i++) idx.push(x.geo.index.getX(i)+vo); }
          else { for(let i=0;i<p.count;i++) idx.push(vo+i); }
          vo+=p.count;
        });
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor,3));
        if(uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv,2));
        geo.setIndex(idx); geo.computeBoundingSphere(); geo.computeBoundingBox();
        const mesh=new THREE.Mesh(geo, g.mat);
        mesh.name='merged-static';
        mesh.castShadow=g.list.some(function(o){return o.castShadow;});
        mesh.receiveShadow=g.list.some(function(o){return o.receiveShadow;});
        mesh.matrixAutoUpdate=false;
        scene.add(mesh);
        g.list.forEach(function(o){ if(o.parent) o.parent.remove(o); removedGeos.push(o.geometry); });
        mergedCount+=g.list.length; groupsMerged++;
      });

      /* 释放被移除的旧几何体：先确认场景里已无任何对象引用它，
         避免误删仍被共享的几何体（例如未被合并的同批对象）。 */
      try{
        const stillUsed=new Set();
        scene.traverse(function(o){ if(o.geometry) stillUsed.add(o.geometry); });
        removedGeos.forEach(function(geo){ if(geo && !stillUsed.has(geo)) geo.dispose(); });
      }catch(e){}

      window.__mergeInfo={merged:mergedCount, groups:groupsMerged};
    }catch(e){ console.warn('静态合批跳过', e); }

    xsMark('xs:park:scene-ready');
    window.__ready=true; window.__build='v16-20261209'; console.info('[3d-park] build v16-20261209 cablecar');
    /* 场景已就绪：把「正在构建」换成可点击的入口 */
    const g=document.getElementById('goBtn'); if(g) g.textContent='点击进入游乐园';
    const s=document.getElementById('start'); if(s) s.classList.add('ready');
  })();
})();

// 调试钩子（便于自动化验证乘坐视角）
window.__tp=function(x,z){ player.pos.set(x,0,z); };
window.__rideDefs=rideDefs; window.__ride=function(i){ enterRide(rideDefs[i]); };
window.__exit=function(){ exitRide(); };
window.__lock=function(){ locked=true; firstMoveAfterLock=true; lockAt=performance.now(); startEl.style.display='none'; crossEl.style.display='block'; };
/* 自动化验证钩子：暴露场景/相机，并允许精确设定视角 (x,z,y) */
window.__scene=scene; window.__cam=camera;
window.__info=renderer.info.render; window.__mirrorDetail=mirrorDetail;
window.__lookAt=function(x,z,y){
  const ty=(typeof y==='number')?y:EYE;
  const dx=x-player.pos.x, dz=z-player.pos.z, dy=ty-EYE;
  const h=Math.hypot(dx,dz);
  player.yaw=Math.atan2(-dx,-dz);
  player.pitch=Math.atan2(dy,h);
};
/* 自动化验证：同步读取/重置视线状态（不改变任何逻辑） */
window.__state=function(){ return JSON.stringify({pitch:+player.pitch.toFixed(4), yaw:+player.yaw.toFixed(4), x:+player.pos.x.toFixed(3), z:+player.pos.z.toFixed(3), locked:!!locked}); };
window.__reset=function(){ player.pitch=0; player.yaw=0; player.pos.set(0,0,30); };
