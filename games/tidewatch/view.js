import {focusPass} from './focus.js'
import {furnish} from './craft.js'
import {coastRocks} from './coast-rocks.js'
import {openProps} from './open-props.js'
import {planar,surface,follow} from './water.js'
import * as T from '../3d-park/vendor/three/three.module.js'
import {sin,cos,abs,PI,tau,clamp,smooth,rand,mix,hypot,H,N,trail,bridge,gate,onDeck,sample,homes,items,water,open} from './land.js'
const vec=(...a)=>new T.Vector3(...a),col=c=>new T.Color(c)
const vtx=`varying vec3 w;
void main(){w=position;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`
const end=`
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`
const gl=`
varying vec3 w;
uniform vec3 sun,haze,zenith,ray;
uniform float t,light,day,storm,tide;
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float n(vec2 p){vec2 q=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(q),hash(q+vec2(1,0)),f.x),mix(hash(q+vec2(0,1)),hash(q+1.),f.x),f.y);}
`
const skyFrag=gl+`
void main(){
 vec3 d=normalize(w-cameraPosition);
 float r=max(dot(d,sun),0.),m=max(dot(d,-sun),0.);
 vec3 c=mix(haze,zenith,smoothstep(-.05,.63,d.y));
 vec2 p=d.xz/max(.08,d.y+.15)*vec2(2.7,6.7)+t*vec2(.012,.008);
 #ifdef LIGHT_SKY
 float cloud=smoothstep(.41-storm*.16,.8,n(p)*.68+n(2.31*p)*.32);
 #else
 float soft=n(p)*.5+n(2.31*p)*.26+n(p*4.9)*.13+n(10.1*p)*.07+n(21.*p)*.04;
 float cloud=smoothstep(.4-storm*.18,.74,soft);
 c+=pow(r,4.)*vec3(1.,.56,.32)*day*3.*cloud*(1.-cloud)*(1.-storm);
 #endif
 c+=vec3(1.,.33,.065)*pow(r,8.)*.66*day;
 c+=vec3(1.2,.54,.16)*pow(r,80.)*day;
 c=mix(c,mix(zenith*.76,haze*1.25,.35+.65*r*r),cloud*smoothstep(.01,.16,d.y)*.86);
 c+=vec3(9.,4.,1.8)*smoothstep(.99939,.99958,r)*(1.-storm*.9);
 vec2 star=d.xz/(d.y+.99)*285.;
 c+=(1.-day)*vec3(.7,.9,1.)*(pow(m,160.)*.6+smoothstep(.9995,.9998,m)*3.+smoothstep(.995,1.,hash(floor(star)))*(1.-smoothstep(.05,.3,length(fract(star)-.5)))*smoothstep(.04,.3,d.y));
 float belt=pow(max(0.,1.-abs(d.y-.23)*2.7),3.);
 c+=vec3(.026,.038,.077)*(1.-day)*belt*(.4+n(d.xz*8.));
 gl_FragColor=vec4(c,1.);
`+end
const seaVert=`varying vec3 w;uniform float t,tide,storm;
uniform vec4 waves[8];uniform int layers;
uniform sampler2D field;
varying vec2 slope;
void main(){
 vec2 p=position.xz;vec2 q=p;float y=0.;slope=vec2(0.);
 float depth=tide+6.-texture2D(field,(p+240.5)/481.).r*32.;
 float amp=smoothstep(-.15,3.,depth)*(.86+.45*storm);
 y+=.14*sin(t*1.35+depth*3.2+p.x*.15)*(1.-smoothstep(0.,1.8,abs(depth)));
 for(int i=0;i<8;i++){
 if(i>=layers)break;
 vec4 a=waves[i];float b=dot(a.xy,p)-t*a.z;float k=a.w*amp;
 y+=sin(b)*k; q+=normalize(a.xy)*cos(b)*k*.42;slope+=cos(b)*k*a.xy;
 }
 w=vec3(q.x,y+tide,q.y);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`
const seaFrag=gl+`
uniform vec3 lampTint;
uniform sampler2D field;
varying vec2 slope;
void main(){
 vec2 p=w.xz; vec2 uv=(p+240.5)/481.;
 vec2 ground=texture2D(field,uv).rg;
 float depth=w.y+6.-ground.r*32.;
 vec3 v=normalize(cameraPosition-w);float dist=length(cameraPosition-w);
 float a=n(p*1.2+t*.63),b=n(p*3.6-t*.74);
 vec3 norm=normalize(vec3(-slope.x+(a-.5)*.21,1.,-slope.y+(b-.5)*.16));
 float f=pow(1.-clamp(dot(norm,v),0.,1.),3.);
 float s=max(dot(reflect(-sun,norm),v),0.);
 vec3 c=mix(vec3(.062,.39,.3),vec3(.005,.076,.098),smoothstep(.03,4.5,depth))*(day*.92+.08);
 c=mix(c,mix(haze,zenith,clamp(reflect(-v,norm).y,0.,1.)),.12+f*.8);
 c+=vec3(1.,.54,.22)*(pow(s,92.)*.83+pow(s,580.)*3.)*day*(1.-storm*.85);
 float foam=(1.-smoothstep(.08,.92,abs(depth-.14+.19*sin(t*2.+p.x*.62))))+ground.g;
 c=mix(c,vec3(.82,.95,.87)*(.12+.88*day),smoothstep(.54,1.23,foam*(.32+a+b))*.94);
 vec3 dl=w-vec3(0.,47.,-110.);
 c+=lampTint*1.8*light*smoothstep(.992,.9996,dot(normalize(dl),ray))*(.28+a*b);
 c=mix(c,haze,smoothstep(68.,430.-storm*180.,dist));
 gl_FragColor=vec4(c,1.);
`+end
// Retain the original transforms for collisions and split visible instances only
// after the viewer moves. Near and far lists never contain the same instance.
function sceneryLOD(scene,geometry,entries,type,level,uniforms,mat){
 const isGrass=type==='grass',tree=type==='pine'||type==='trunk'
 const n=entries.length,near=new T.InstancedMesh(geometry,mat,n)
 const cards=new T.InstancedMesh(new T.PlaneGeometry(),new T.ShaderMaterial({
   uniforms,defines:isGrass?{TUFT:1}:tree?{[type==='pine'?'BRANCH':'BARK']:1}:{},
   vertexShader:`
    uniform float t;
    varying vec2 q;varying vec3 tint;varying float distanceFog;
    void main(){
      vec3 center=instanceMatrix[3].xyz;
      vec3 scale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec4 p=viewMatrix*vec4(center,1.);
      q=position.xy*2.;
      tint=instanceColor;
      #ifdef TUFT
        p.x+=sin(t*1.65+center.x*.22+center.z*.12)*uv.y*.24*scale.x;
      #endif
      #if defined(BRANCH) || defined(BARK)
        vec3 right=normalize(vec3(viewMatrix[0].x,0.,viewMatrix[2].x));
        p=viewMatrix*vec4(center+right*position.x*scale.x+vec3(0.,position.y*scale.y,0.),1.);
      #else
        p.xy+=position.xy*vec2(max(scale.x,scale.z),scale.y);
      #endif
      distanceFog=length(p.xyz);
      gl_Position=projectionMatrix*p;
    }`,
   fragmentShader:`
    uniform vec3 haze;uniform float day,storm,mist;
    varying vec2 q;varying vec3 tint;varying float distanceFog;
    void main(){
      #ifdef TUFT
        if(abs(q.x+.12*q.y)>.38-.28*q.y||fract(3.7*q.x+.12*q.y)<.25+.2*q.y)discard;
        float shade=.55+.14*q.y;
      #elif defined(BRANCH)
        if(abs(q.x)>(.5-.5*q.y)*(.78+.22*fract(q.y*3.5)))discard;
        float shade=.58+.14*q.y-.13*q.x;
      #elif defined(BARK)
        float shade=.72;
      #else
        vec2 p=abs(q);
        if(max(p.x*.91+p.y*.28,p.y+.47*p.x)>1.)discard;
        float shade=.74+step(.1,q.y-q.x*.35)*.34;
      #endif
      vec3 base=tint*shade*(.22+.78*day)*(1.-.31*storm);
      gl_FragColor=vec4(mix(haze,base,exp(-pow(distanceFog*mist,2.))),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
 }),n)
 near.castShadow=false;near.receiveShadow=level>0
 const origin=vec(Infinity,Infinity,Infinity),eye=vec(),frustum=new T.Frustum(),projection=new T.Matrix4()
 for(const b of [near,cards]){
   b.instanceMatrix.setUsage(T.DynamicDrawUsage)
   b.setColorAt(0,entries[0][1]);b.instanceColor.setUsage(T.DynamicDrawUsage)
   b.frustumCulled=false;scene.add(b)
 }
 const cut=tree?(level===3?73:45):(isGrass?[16,24,35,51]:[40,58,84,115])[level]
 const endDistance=tree?410:(isGrass?[66,92,139,188]:[245,290,385,460])[level]
 let prevFov=0,prevAspect=0,previousDirection=vec()
 return camera=>{
   camera.getWorldDirection(eye)
   if(origin.distanceToSquared(camera.position)<2.25&&eye.dot(previousDirection)>.9975&&prevFov===camera.fov&&prevAspect===camera.aspect)return
   previousDirection.copy(eye);prevFov=camera.fov;prevAspect=camera.aspect
   origin.copy(camera.position)
   // Margin around the frustum avoids clipping between list refreshes.
   frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
   near.count=cards.count=0
   for(const entry of entries){
     const [matrix,color]=entry
     eye.setFromMatrixPosition(matrix)
     const d2=origin.distanceToSquared(eye)
     if(d2>endDistance**2)continue
     const pad=entry[2]+2+.08*Math.sqrt(d2)
     let clipped=false
     for(const plane of frustum.planes)if(plane.distanceToPoint(eye)<-pad){clipped=true;break}
     if(clipped)continue
     const threshold=cut+(entry[3]?3:-3)
     const mesh=entry[3]=d2<threshold*threshold
     const b=mesh?near:cards
     b.setMatrixAt(b.count,matrix);b.setColorAt(b.count++,color)
   }
   for(const b of [near,cards]){
     b.visible=b.count>0
     if(!b.visible)continue
     b.instanceMatrix.clearUpdateRanges();b.instanceMatrix.addUpdateRange(0,b.count*16)
     b.instanceColor.clearUpdateRanges();b.instanceColor.addUpdateRange(0,b.count*3)
     b.instanceMatrix.needsUpdate=b.instanceColor.needsUpdate=true
   }
 }
}
export function build(canvas,grid,level,{software=false,mobile=false,cinema=false}={}){
 let R=rand(463),scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.07,1250)
 const renderer=new T.WebGLRenderer({canvas,antialias:level>=2,powerPreference:'high-performance'})
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08
 renderer.shadowMap.enabled=!software&&level>0;renderer.shadowMap.type=T.PCFSoftShadowMap
 scene.fog=new T.FogExp2(0xeed1a4,.004)
 const hemi=new T.HemisphereLight(0xdceeff,0x987656,1.6),sunlight=new T.DirectionalLight(0xffdfab,2)
 scene.add(hemi,sunlight);sunlight.castShadow=renderer.shadowMap.enabled
 const sh=sunlight.shadow
 sh.autoUpdate=false;sh.mapSize.setScalar([512,1024,2048,4096][level]);sh.normalBias=cinema?.066:.12;sh.bias=cinema?-.00009:0
 Object.assign(sh.camera,{left:-180,right:180,top:210,bottom:-210,near:1,far:850});sh.camera.updateProjectionMatrix()
 const V=(v)=>({value:v}), sun=vec(),ray=vec(),haze=col(0xffd599),zenith=col(0x5284a2)
 const field=new Uint8Array(N*N*4),tex=new T.DataTexture(field,N,N)
 tex.magFilter=tex.minFilter=T.LinearFilter
 let waves=Array.from({length:8},(_,i)=>{let k=.23+i*.115,b=.9+sin(i*7)*1.17;return new T.Vector4(k*sin(b),k*cos(b),Math.sqrt(k*5),.31/(1+i))})
 const U={lampTint:V(col(0xffdfb1)),mist:V(.004),t:V(0),day:V(1),tide:V(0),storm:V(0),sun:V(sun),haze:V(haze),zenith:V(zenith),field:V(tex),light:V(0),ray:V(ray),waves:V(waves),layers:V(2+2*level)}
 const add=(g,m,x=0,y=0,z=0)=>{let a=new T.Mesh(g,m);scene.add(a);a.position.set(x,y,z);return a}
 const shader=(vertexShader,fragmentShader,extra={})=>new T.ShaderMaterial({uniforms:U,vertexShader,fragmentShader,...extra})
 add(new T.SphereGeometry(790,48,24),shader(vtx,skyFrag,{defines:software?{LIGHT_SKY:1}:{},side:T.BackSide,depthWrite:false})).renderOrder=5
 const plane=(d,n)=>new T.PlaneGeometry(d,d,n,n).rotateX(-PI/2)
 const size=cinema?216:software?40:mobile?[48,80,128,160][level]:[64,96,160,280][level],sea=plane(1640,size)
 let pos=sea.attributes.position
 for(let i=0;i<pos.count;i++){
 let x=pos.getX(i),z=pos.getZ(i),q=Math.max(abs(x),abs(z))/820
 let k=q<.72?.39:.39+.61*((q-.72)/.28)**2
 pos.setXYZ(i,x*k,0,z*k)
 }
 const ocean=add(sea,shader(seaVert,cinema?gl+surface+end:seaFrag,cinema?{transparent:true,depthWrite:true}:{}))
 const reflect=cinema?planar(renderer,scene,ocean,U):null
 ocean.frustumCulled=false
 ocean.renderOrder=cinema?-5:4 // opaque land first, then sea, then sky
 const floor=(x,z)=>sample(grid,x,z)
 const heroRocks=coastRocks(scene,{renderer,cinema,mobile,software,ground:floor})
 const harborProps=openProps(scene,{cinema,mobile,software})
 const bounds=[],batches=new Map(),rockList=[],grassList=[],trees=[],trunks=[],boxes=new T.BoxGeometry(),stem=new T.CylinderGeometry(.5,.5,1,9),pine=new T.ConeGeometry(.5,1,7),stone=new T.IcosahedronGeometry(.5),grass=new T.ConeGeometry(.5,1,3),dummy=new T.Object3D()
 function batch(g,c,x,y,z,a,b,d,r=0,rx=0,rz=0,wind=0){
 const proxy=(level===0||cinema)&&wind===1?trees:level===0&&wind===4?trunks:g===grass?grassList:g===stone&&Math.max(a,b,d)<10&&c!==0xf3b747?rockList:null
 if(proxy){
   dummy.position.set(x,y,z);dummy.rotation.set(rx,r,rz,'YXZ');dummy.scale.set(a,b,d);dummy.updateMatrix()
   proxy.push([dummy.matrix.clone(),col(c),Math.max(a,b,d),false]);return
 }
 let width=wind===2?48:level===0?112:80
 let key=g.id+'_'+Math.floor(x/width)+'_'+Math.floor(z/width)+'_'+wind
 if(!batches.has(key))batches.set(key,{g,wind,data:[]})
 dummy.position.set(x,y,z);dummy.rotation.set(rx,r,rz,'YXZ');dummy.scale.set(a,b,d);dummy.updateMatrix()
 batches.get(key).data.push([dummy.matrix.clone(),col(c)])
 }
 const box=(...p)=>batch(boxes,...p), post=(c,x,y,z,d,h)=>batch(stem,c,x,y,z,d,h,d)
 const block=(x,z,a,d)=>bounds.push([x,z,a/2+.32,d/2+.32])
 let greens=[0x203f36,0x2a493f,0x385c47,0x496a4b],rocks=[0x605d59,0x555e5b,0x727575,0x89857a],wood=0x795343,iron=0x283d40,cream=0xf3dfb6,red=0xb54327
 if(cinema){
   // Irregular whorls instead of perfect cones.
   const boughs=[],pr=rand(663)
   for(let band=0;band<4;band++){
     const y=.39-band*.21,r=.142+band*.11
     for(let l=0;l<10;l++){
       const a=.628319*l+band*.34,c=cos(a),s=sin(a),k=r*(.82+.31*pr()),tip=y-.164-pr()*.11
       const left=[k*c*.64-s*r*.26,y-.15,k*s*.64+c*r*.26]
       const right=[k*c*.64+s*r*.26,y-.15,k*s*.64-c*r*.26]
       const top=[.025*c,y+.12,.025*s],end=[k*c,tip,k*s],ridge=[k*c*.54,y-.01,k*s*.54]
       boughs.push(...top,...left,...ridge,...top,...ridge,...right,...ridge,...left,...end,...ridge,...end,...right)
     }
   }
   const branch=new T.BufferGeometry()
   branch.setAttribute('position',new T.Float32BufferAttribute(boughs,3))
   branch.computeVertexNormals();pine.copy(branch)
   const blades=[],r=rand(719)
   for(let i=0;i<9;i++){
     const x=r()-.5,z=r()-.5,a=r()*6.28,h=.42+r()*.71
     blades.push(x-.062,-.45,z,x+.062,-.45,z,x+.33*sin(a),h-.45,z+.31*cos(a))
   }
   const tuft=new T.BufferGeometry();tuft.setAttribute('position',new T.Float32BufferAttribute(blades,3));tuft.computeVertexNormals();grass.copy(tuft)
 }
 const clear=(x,z)=>items.some(i=>hypot(i.x-x,i.z-z)<4)||homes.some(([u,v])=>abs(u-x)<10&&abs(v-z)<9)||hypot(x,z+110)<12||gate(x,z)||onDeck(x,z)||bridge(x,z)||hypot(x+23,z-4)<16||abs(x)<16&&z>110
 for(let i=0;i<3800;i++){
 let x=R()*310-155,z=R()*400-200,y=floor(x,z)
 if(y< -3||trail(x,z)<4||clear(x,z))continue
 if(y<1.45||x>80||z< -70&&i%3===0){
 let a=.4+R()**2*(y<1?6:3)
 batch(stone,rocks[i%4],x,y,z,a,a*(.38+R()),a*1.23,R()*6,R()*.36)
 if(a>1.35){block(x,z,a*.71,a*.71);for(let u=-4;u<=4;u++)for(let v=-4;v<=4;v++)field[(Math.round(z+v+H)*N+Math.round(x+u+H))*4+1]=220*clamp(1-hypot(u,v)/a)}
 }else if(y>2&&z<116&&x<65&&R()<(x< -35?.88:.26)){
 let a=.53+R()*.93,lean=(R()-.6)*.14
 batch(stem,wood,x,y+2.4*a,z,.45*a,5.6*a,.45*a,0,0,0,level===0?4:0);block(x,z,.42*a,.42*a)
 for(let j=0;j<4;j++){let w=(4.55-.85*j)*a;batch(pine,greens[j],x-lean*(j+2),y+(3.4+j*1.42)*a,z,w,a*(4.6-j*.36),w*.92,R(),0,lean,1)}
 }
 }
 for(let i=0;i<(cinema?14500:[3200,8000,13500,19500][level]);i++){
 let x=R()*286-143,z=R()*330-165,y=floor(x,z),d=trail(x,z)
 if(y<1.2||clear(x,z))continue
 let a=.24+R()**3*1.26
 if(d<2.1){if(i%3===0)batch(stone,0xc1aa88,x,y+.03,z,.2,.09,.3,R());continue}
 batch(grass,[0x84944c,0xb09a50,0xcab976,0x829556][i%4],x,y+a*.27,z,a*.85,a,a*.7,R()*6,0,.29,2)
 if(i%6===0)batch(stone,i%12?0xffdb80:0xf8ecd2,x,y+a*.76,z,.19,.14,.2)
 }
 for(let i=0;i<100;i++){
 let a=i*2.4,r=330+R()*150
 batch(stone,0x758792,sin(a)*r,-12,cos(a)*r,42+R()*126,18+R()*52,68,R()*5)
 }
 let terrainMat=level===0?new T.MeshLambertMaterial({vertexColors:true}):new T.MeshStandardMaterial({vertexColors:true,flatShading:true})
 if(cinema)terrainMat.defines={CINEMA:1}
 terrainMat.onBeforeCompile=p=>{
 Object.assign(p.uniforms,U)
 p.vertexShader='varying vec2 shoreCoord;varying float altitude;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n altitude=position.y;shoreCoord=position.xz;')
 p.fragmentShader='varying vec2 shoreCoord;varying float altitude;uniform float tide,t;\n'+p.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 float wet=1.-smoothstep(.04,1.18,altitude-tide+.10*sin(t*1.35));diffuseColor.rgb*=1.-wet*.48;
 #ifdef CINEMA
 vec2 coord=shoreCoord;
 float grain=fract(sin(dot(floor(coord*29.),vec2(17.17,8.31)))*2378.);
 float stonePatch=sin(coord.x*.97+sin(coord.y*1.2))*cos(coord.y*1.97+sin(coord.x));
 diffuseColor.rgb*=.945+.093*stonePatch+.15*grain;
 float bed=1.-smoothstep(.1,1.8,tide-altitude);
 float rays=sin(coord.x*5.+sin(coord.y*4.+t)+t*1.1)+sin(coord.y*4.+sin(coord.x*4.-t*.6));
 diffuseColor.rgb+=vec3(.33,.52,.41)*step(altitude,tide)*bed*pow(max(0.,1.-abs(rays)*.63),6.);
 #endif`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor-=wet*.64;')
 }
 for(let i=0;i<grid.length;i++)field[i*4]=clamp((grid[i]+6)/32)*255
 tex.needsUpdate=true
 for(let u=-H;u<H;u+=60)for(let v=-H;v<H;v+=60){
 let g=plane(60,level===0?30:60).translate(u+30,0,v+30),p=g.attributes.position,c=[],peak=-9
 for(let i=0;i<p.count;i++){
 let x=Math.round(p.getX(i)),z=Math.round(p.getZ(i)),y=grid[(z+H)*N+x+H];peak=Math.max(peak,y)
 p.setY(i,y)
 let k=col(0xb8a178).lerp(col(x>90?0x6b7769:0x677d48),smooth(.6,2.9,y)).lerp(col(0x72796c),smooth(8,22,y)*.54)
 k.lerp(col(0xc3ae8e),1-smooth(1.3,2.55,trail(x,z)+.48*sin(x*1.3+z*.75))).multiplyScalar(.86+.13*sin(z*.52+x*.33)+R()*.23)
 c.push(k.r,k.g,k.b)
 }
 if(peak< -1.6)continue
 g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.computeVertexNormals();add(g,terrainMat).receiveShadow=true
 }

 // Buildings have open doors, raised floors and wall segments shared with collision.
 for(let [x,z,y] of homes){
 let c=x===12?0x347572:x<0?0x96523a:0x8e9792
 box(wood,x,y-.16,z,12,.52,10)
 function wall(u,v,a,d){box(c,x+u,y+2,z+v,a,4,d);block(x+u,z+v,a,d)}
 wall(-5.9,0,.22,10);wall(5.9,0,.22,10);wall(0,-4.9,12,.22)
 for(let k of [-1,1]){
 wall(k*3.55,4.9,4.9,.22)
 box(iron,x,y+5.12,z+k*2.68,13,.28,6.25,0,k*.38)
 for(let j=-6;j<=6;j++)box(0x546564,x+j,y+5.27,z+k*2.68,.07,.13,6.24,0,k*.38)
 box(cream,x+k*3.52,y+2.22,z+5.06,2.5,1.76,.16)
 box(iron,x+k*3.52,y+2.22,z+5.17,2.25,1.52,.12)
 for(let j of [-1,1])box(0xffcb76,x+k*3.52+j*.56,y+2.22,z+5.24,.96,1.31,.04)
 for(let j=0;j<=11;j++)box(wood,x+k*(1.17+j*.43),y+2,z+5.05,.045,4,.1)
 box(cream,x+k*1.08,y+1.82,z+5.06,.13,3.65,.36)
 }
 box(wood,x,y+4,z,12,.3,10);box(cream,x,y+3.73,z+5.03,12.2,.55,.22)
 post(iron,x+3,y+5.7,z-2,.61,4)
 box(wood,x,y+.57,z-2,3,1,1.4);block(x,z-2,3,1.4)
 box(cream,x-1,y+1.23,z-1.75,.24,.31,.25)
 for(let j=0;j<4;j++)box(wood,x-4,y+.72+j*.72,z-3,2.7,.13,1)
 box(cream,x+2.5,y+2.1,z-4.73,2.1,1.6,.1)
 for(let j=0;j<4;j++)box(wood,x+2.5,y+1.67+j*.25,z-4.66,1.6,.04,.06)
 }
 post(iron,71,25,-89,.25,20)
 for(let j=0;j<5;j++)box(cream,71,34-j,-89,4-j*.52,.1,.16)
 for(let j=0;j<87;j++){
 let z=147.3+j*.6
 box(j%4?0x986d4a:0x795544,0,2.05,z,4.8,.31,.575)
 if(j%7===0)for(let k of [-2.35,2.35]){
 post(wood,k,-.56,z,.38,7.5);post(cream,k,3.08,z,.4,.23)
 if(j<84)box(wood,k,2.91,z+2.1,.16,.16,4.2)
 }
 }
 for(let i=0;i<11;i++){let w=1.9*(1-(i/6-.8)**2*.82)
 box(red,-9,3.46,129+i*.6,2*w,.8,.63);box(wood,-9,3.92,129+i*.6,w*1.76,.18,.62)
 }
 block(-9,132,3.3,6)
 for(let i=0;i<14;i++){
 let x=119+i*1.87;box(rocks[i%4],x,.01,4,1.82,.22,5.8)
 if(i%3===0)for(let z of [1,7]){post(cream,x,.85,z,.19,2.2);post(red,x,1.64,z,.21,.41)}
 }
 for(let j=-6;j<=6;j++)for(let k of [-1,1]){
 if(k===1&&j>=0&&j<=5)continue
 let x=151+j*1.36,z=4+k*6.7;batch(stone,rocks[abs(j)%4],x,2,z,6,13+R()*4,5,.2)
 block(x,z,2,4);batch(stone,rocks[abs(j)%4],x,8,4+k*2,6,5,11,.3)
 }
 batch(stone,rocks[1],161,2,4,5,14,16);block(161,4,4,14)
 for(let z=-139;z>=-196;z--){
 let y=mix(23,4,smooth(122,153,-z))
 box(wood,0,y-.18,z,4.9,.32,.98)
 if(z%4===0)for(let x of [-2.35,2.35])post(iron,x,y-3,z,.26,8.4)
 }
 add(plane(18,4),new T.MeshStandardMaterial({color:0x348381,roughness:.13}),-23,2.03,4)
 for(let k of [-1,1])box(0xa86534,-66+k*1.3,floor(-66,88)+1.5,84,.22,4.5,6,0,0,k*.66)
 for(let x of [-1,1]){box(wood,110,2.94,8,3,.21,1);box(wood,110+x,2.53,8,.28,.9,.4)}
 // Lantern gallery and open spiral
 const z=-110
 for(let j=0;j<36;j++){
 let a=j*tau/36,x=sin(a)*4.3,v=z+cos(a)*4.3
 for(let [h,b,c] of [[2,4,cream],[6,4,cream],[10,4,red],[14,4,cream],[18,4,cream]]){
 if(h===2&&abs(x)<1.4&&v>z)continue
 if((h===6||h===14)&&j%6===0)continue
 box(c,x,23+h,v,.81,b,.46,a)
 }
 if(j%3===0){post(iron,x,44,v,.13,2.1);post(iron,x*.84,45,z+(v-z)*.84,.13,4.5)}
 box(iron,x,44.91,v,.8,.13,.13,a)
 }
 for(let i=0;i<100;i++){
 let a=i*tau*3/100
 box(0x87634b,2.46*sin(a),23+i*.2,z+2.46*cos(a),.72,.21,3.3,a)
 if(i%3===0)post(iron,sin(a),23.54+i*.2,z+cos(a),.09,1.3)
 }
 post(iron,0,33,z,1.55,20);post(iron,0,42.85,z,10,.3);post(red,0,47.85,z,8.9,.42)
 batch(new T.ConeGeometry(.5,1,20),0x304e50,0,49.39,z,9.5,3,9.5);post(iron,0,51,z,.11,3)
 const bulb=add(new T.CylinderGeometry(.76,.76,1.95,24),new T.MeshStandardMaterial({color:0xffde97,emissive:0xffb655}),0,46.1,z)
 for(let i=0;i<10;i++)post(cream,0,45.2+i*.2,z,1.65,.04)
 const detail=furnish({box,post,batch,stone,wood,iron,red,cream,floor,scene,add,cinema})
 const lamps=[]
 for(let i of items){
 let {id,x,z,kind}=i,y=onDeck(x,z)?2.21:floor(x,z)
 i.y=y+(kind?.64:1.42)
 if(['lens','stair','wait'].includes(id))continue
 if(i.story){lamps.push(i);continue}
 if(kind){
 post(wood,x,y+.26,z,.095,.61)
 batch(kind==='贝壳'?stone:boxes,0xf3b747,x,i.y,z,.46,.43,.34,.35,0,.22)
 post(cream,x,y+.93,z,.13,.18)
 }else{
 if(id==='fuse')i.y+=1.18
 if(id==='note'){box(0xf2b126,x,y+1.2,z,1.1,1.65,.49);for(let k of [-1,1])box(0xf2b126,x+.63*k,y+1.31,z,.29,1.24,.31,0,0,k*.3)}
 else{
 post(iron,x,i.y-.64,z,.2,1.43)
 box(0xd98937,x,i.y,z,1.14,.85,.69)
 box(iron,x,i.y,z+.36,.88,.52,.06)
 for(let k=0;k<5;k++)box(cream,x-.31+k*.1,i.y,z+.404,.03,.11+(.09*k% .18),.05)
 post(iron,x+.46,i.y+.64,z,.054,1.3)
 block(x,z,.95,.58)
 }}
 lamps.push(i)
 }
 const dots=new T.InstancedMesh(new T.SphereGeometry(1,6,4),new T.MeshBasicMaterial(),lamps.length)
 dots.frustumCulled=false
 scene.add(dots)
 function material(wind){
 let mat=level===0?new T.MeshLambertMaterial({flatShading:true}):new T.MeshStandardMaterial({flatShading:true})
 if(cinema&&!wind){
   mat.onBeforeCompile=p=>{
     p.vertexShader='varying vec3 vCape;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCape=(instanceMatrix*vec4(position,1.)).xyz;')
     p.fragmentShader='varying vec3 vCape;\n'+p.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
       vec3 p=vCape;
       float plank=sin(45.*p.z+19.*p.y+sin(1.7*p.x+2.*p.z)*1.6);
       float grain=fract(sin(dot(floor(p*34.),vec3(.25,7.33,4.49)))*1327.);
       float ridge=sin(4.*p.y+1.3*sin(.8*p.x+1.3*p.z));
       float tim=step(.03,diffuseColor.r-diffuseColor.b);
       float blend=1.-smoothstep(28.,105.,length(cameraPosition-p));
       diffuseColor.rgb*=1.+blend*(.123*(grain-.5)+mix(.076*ridge,.062*plank,tim));
     `)
   }
 }
 if(cinema&&wind)mat.side=T.DoubleSide
 mat.customProgramCacheKey=()=>String(wind)
 if(wind)mat.onBeforeCompile=p=>{p.uniforms.t=U.t;p.vertexShader='uniform float t;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.x+=sin(t*1.65+instanceMatrix[3].x*.22+instanceMatrix[3].z*.12)*(position.y+.5)*'+(wind===1?'.052':'.28')+';')}
 return mat
 }
 for(const {g,wind,data} of batches.values()){
 let b=new T.InstancedMesh(g,material(wind),data.length)
 data.forEach(([m,c],i)=>{b.setMatrixAt(i,m);b.setColorAt(i,c)})
 b.castShadow=renderer.shadowMap.enabled;b.receiveShadow=renderer.shadowMap.enabled;b.computeBoundingSphere()
 scene.add(b)
 }
 if(cinema){
   const shadow=new T.InstancedMesh(new T.ConeGeometry(.5,1,6),new T.MeshBasicMaterial({colorWrite:false,depthWrite:false}),trees.length)
   trees.forEach(([m],i)=>shadow.setMatrixAt(i,m))
   shadow.castShadow=true
   shadow.frustumCulled=false
   scene.add(shadow)
 }
 const refreshRocks=sceneryLOD(scene,stone,rockList,'rock',level,U,material(0))
 const refreshGrass=sceneryLOD(scene,grass,grassList,'grass',level,U,material(2))
 const refreshTrees=(level===0||cinema)?sceneryLOD(scene,pine,trees,'pine',level,U,material(1)):null
 const refreshTrunks=level===0?sceneryLOD(scene,stem,trunks,'trunk',level,U,material(0)):null
 function refreshLOD(c){
   refreshRocks(c);refreshGrass(c);refreshTrees?.(c);refreshTrunks?.(c)
 }
 batches.clear()
 // Camera-facing tapered ribbon. Both endpoints stay on the lighthouse ray.
 const beam=add(new T.PlaneGeometry(1,1),shader(`
 uniform vec3 ray;
 varying vec2 beamUv;
 void main(){
   vec3 source=modelMatrix[3].xyz;
   vec3 side=cross(ray,normalize(cameraPosition-source));
   if(dot(side,side)<.00001)side=cross(ray,vec3(0.,1.,0.));
   beamUv=uv;
   vec3 p=source+330.*uv.y*ray+normalize(side)*position.x*mix(1.3,44.,uv.y);
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`,`
 varying vec2 beamUv;
 uniform float light;uniform vec3 lampTint;
 void main(){
   float edge=1.-smoothstep(.06,.5,abs(beamUv.x-.5));
   gl_FragColor=vec4(lampTint,.38*light*edge*(1.-beamUv.y));
 }`,{side:T.DoubleSide,transparent:true,blending:T.AdditiveBlending,depthWrite:false}),0,46.1,z)
 beam.frustumCulled=false
 beam.material.forceSinglePass=true
 const spot=new T.SpotLight(0xffce88,0,350,.08,.62,1),torch=new T.SpotLight(0xffefa6,0,55,.44,.63,1.3)
 scene.add(spot,spot.target,torch,torch.target);spot.position.copy(beam.position)
 function object(x,y,z,parts){
 let g=new T.Group();g.position.set(x,y,z);scene.add(g)
 for(let [c,u,v,w,a,b,d,r=0] of parts){let o=new T.Mesh(boxes,new T.MeshStandardMaterial({color:c}));g.add(o);o.position.set(u,v,w);o.rotation.z=r;o.scale.set(a,b,d)}
 return g
 }
 const ferryParts=[[iron,0,.95,0,23,3,8],[red,0,2.57,0,23.6,.33,8.2],[cream,0,4.23,0,11,3.2,6],[iron,0,5.96,0,11.8,.28,6.54],[red,2,7,0,2,2.4,2],[iron,2,8.36,0,2.13,.41,2.1],[iron,-4,8,0,.18,6,.18],[cream,-4,10,0,3,.12,.15]]
 for(let k of [-1,1]){
   for(let i=0;i<5;i++)ferryParts.push([iron,k*(11.7+i*.51),1.3+i*.16,0,.56,2.6,8-i*1.42])
   for(let i=-5;i<=5;i++)ferryParts.push([cream,i*2,3.21,k*3.9,.12,1,.12])
   ferryParts.push([cream,0,3.68,k*3.9,21,.13,.13])
 }
 let ship=object(92,0,-315,ferryParts)
 // Merge static fittings on the ferry into one vertex-coloured geometry.
 const hull=[],paint=[],nrm=[]
 for(const child of [...ship.children]){
   child.updateMatrix()
   const g=child.geometry.toNonIndexed().applyMatrix4(child.matrix)
   hull.push(...g.attributes.position.array);nrm.push(...g.attributes.normal.array)
   for(let i=0;i<g.attributes.position.count;i++)paint.push(...child.material.color.toArray())
   ship.remove(child);g.dispose();child.material.dispose()
 }
 const ferry=new T.BufferGeometry()
 for(const [key,a] of [['position',hull],['color',paint],['normal',nrm]])ferry.setAttribute(key,new T.Float32BufferAttribute(a,3))
 ship.add(new T.Mesh(ferry,new T.MeshStandardMaterial({vertexColors:true})))
 for(let j=-3;j<=3;j++){
   const port=new T.Mesh(new T.BoxGeometry(.62,.72,.12),new T.MeshBasicMaterial({color:0xffca70}))
   port.position.set(j*1.22,5,3.01);ship.add(port)
 }
 let reply=add(new T.SphereGeometry(1.5),new T.MeshBasicMaterial({color:0xffeda3}),92,9,-309)
 let floats=Array.from({length:7},(_,i)=>object(i*11-29,0,202+R()*10,[[red,0,.4,0,1.24,1.26,1.24],[cream,0,1.2,0,.48,.62,.48]]))
 const timber=Array.from({length:cinema?7:2},(_,i)=>{
   let x=-16+i*6
   const log=object(x,0,194+i*2,[[wood,0,.05,0,1.86,.18,.23],[cream,.56,.09,0,.14,.17,.22]])
   log.userData={home:x,drift:true};log.rotation.y=i*1.7;return log
 })
 const wingMat=new T.MeshStandardMaterial({color:0xe7e4db,side:T.DoubleSide,flatShading:true})
 const wings=[-1,1].map(k=>{
   let g=new T.BufferGeometry()
   g.setAttribute('position',new T.Float32BufferAttribute([0,0,-.14, k*.55,.23,-.08,k*1.22,.04,.25, k*.56,.13,.17, 0,0,.16],3))
   g.setIndex([0,1,3,1,2,3,0,3,4]);g.computeVertexNormals();return g
 })
 let birds=Array.from({length:12},()=>{let g=new T.Group();for(const wing of wings)g.add(new T.Mesh(wing,wingMat));scene.add(g);return g})
 let crab=object(0,0,0,[[red,0,.12,0,.58,.3,.49],[red,.39,.14,0,.18,.18,.6],[red,-.39,.14,0,.18,.18,.6]])
 let whale=add(new T.SphereGeometry(1,10,6),new T.MeshStandardMaterial({color:0x304652}));whale.scale.set(7,2.3,2.6)
 let drops=new T.BufferGeometry(),buf=new Float32Array(1800)
 for(let i=0;i<buf.length;i++)buf[i]=R()*50-25
 drops.setAttribute('position',new T.BufferAttribute(buf,3))
 let rain=new T.Points(drops,new T.PointsMaterial({color:0xd1e4ec,size:.11,transparent:true,opacity:.62}));scene.add(rain)
 const insects=[]
 for(let [c,n,x,y,z,r] of [[0xffec78,90,-87,10,6,20],[0xfcb060,36,-30,4,133,11],[0xb1dcba,30,-24,1.94,4,6]]){
 let a=new T.BufferGeometry(),b=new Float32Array(n*3)
 for(let i=0;i<b.length;i++)b[i]=(R()-.5)*(i%3===1?(z===4?.03:2):r*2)
 a.setAttribute('position',new T.BufferAttribute(b,3))
 let o=new T.Points(a,new T.PointsMaterial({size:z===4?.22:.14,color:c}));scene.add(o);o.position.set(x,y,z);insects.push([o,x,y,z])
 }
 const wash=cinema?new T.Points(new T.BufferGeometry(),new T.PointsMaterial({size:.115,color:0xe2fbff,transparent:true,depthWrite:false,opacity:.67})):null
 const spray=[]
 if(wash){
   for(const [m,,scale] of rockList){
     let e=m.elements
     if(e[13]>1.7||e[13]<-1.75||scale<2)continue
     for(let j=0;j<10;j++)spray.push([e[12],e[14],scale*.46,R()*tau,R(),j*.016])
   }
   wash.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(spray.length*3),3))
   wash.frustumCulled=false;scene.add(wash)
 }
 const spatial=new Map()
 for(let b of bounds){
 let [x,z,a,d]=b
 for(let i=Math.floor((x-a)/8);i<=Math.floor((x+a)/8);i++)for(let j=Math.floor((z-d)/8);j<=Math.floor((z+d)/8);j++){
 let key=i*100+j;if(!spatial.has(key))spatial.set(key,[]);spatial.get(key).push(b)
 }}
 function blocked(x,z,target){
 return hypot(x,z+110)<4.65||(spatial.get(Math.floor(x/8)*100+Math.floor(z/8))||[]).some(([u,v,a,b])=>abs(x-u)<a&&abs(z-v)<b&&!(target&&target.x===u&&target.z===v))
 }
 function ground(x,z){
 if(onDeck(x,z))return 2.21
 if(bridge(x,z))return mix(23,4,smooth(122,153,-z))
 return floor(x,z)
 }
 function safe(x,z,s){
 if(blocked(x,z)||abs(x)>225||abs(z)>230)return false
 if(gate(x,z)&&!open(s.time))return false
 if(z< -151&&!s.flags.complete)return false
 if(bridge(x,z)||onDeck(x,z))return true
 return floor(x,z)>water(s.time)-.16
 }
 function sight(a,b){
 let d=hypot(b.x-a.x,b.z-a.z)
 for(let l=.1;l<d-.92;l+=.16){
 let x=mix(a.x,b.x,l/d),z=mix(a.z,b.z,l/d)
 if(blocked(x,z,b)||ground(x,z)>ground(a.x,a.z)+1.5)return false
 }
 return true
 }
 let focus=null,aperture=0
 function renderFrame(){
   if(cinema&&aperture>0){focus??=focusPass(renderer,scene,camera);focus.draw(aperture)}
   else{if(focus){focus.dispose();focus=null}renderer.render(scene,camera)}
 }
 let last=-1,clock=0,front=0,fog=.0031
 function draw(s,t,hour,weather,flash,strength,angle,dt,ev=0,respond=false,immediate=false,blur=0){
 aperture=blur
 const transition=immediate||!clock?1:1-Math.exp(-dt/5)
 front=mix(front,[0,0,.62,1][weather],transition)
 fog=mix(fog,(cinema?[.0023,.0062,.007,.01]:[.0031,.007,.0094,.011])[weather],transition)
 renderer.toneMappingExposure=(cinema?1.12:1.08)*2**ev
 let day=clamp((sin((hour-6)*PI/12)+.14)*3,.08,1),storm=front,a=(hour-6)*PI/12
 let dusk=clamp(1-abs(sin(a))*2.2)*day
 sun.set(.95*cos(a),sin(a),-1.19).normalize()
 haze.set(0xb5dbe5).lerp(col(hour<12?0xffc99d:0xff8852),Math.sqrt(dusk)).lerp(col(0x294261),1-day).lerp(col(0x6c828c),storm*.62)
 zenith.set(0x25648d).lerp(col(0x354371),dusk).lerp(col(0x071329),1-day).lerp(col(0x485561),storm*.77)
 U.t.value=t;U.tide.value=water(s.time);U.storm.value=storm;U.light.value=strength;U.day.value=day
 scene.fog.color.copy(haze);scene.fog.density=fog
 hemi.intensity=.44+day*1.23;hemi.color.set(0xfff2e4).lerp(col(0x8bb1f0),1-day)
 sunlight.position.copy(sun).multiplyScalar(day<.34?-350:350);sunlight.position.y=Math.max(65,sunlight.position.y)
 sunlight.intensity=(.45+day*2.1)*(1-storm*.73);sunlight.color.set(0xfff3da).lerp(col(0xffbe81),dusk).lerp(col(0x89afff),1-day)
 if(renderer.shadowMap.enabled&&(last<0||abs(hour-last)>(cinema?.045:.17))){sh.needsUpdate=true;last=hour}
 detail(s,t,day,strength)
 if(wash){
   const p=wash.geometry.attributes.position
   wash.material.opacity=.17+.58*day
   for(let i=0;i<spray.length;i++){
     const [x,z,r,a,scale,lag]=spray[i],u=((t*.39+x*.12+z*.073+lag)%1+1)%1
     const progress=u*(1.4-.38*storm)
     const high=progress<1?4*progress*(1-progress)*scale*(.56+1.7*storm):0
     const width=r*(.7+.75*progress)
     p.setXYZ(i,x+cos(a)*width,U.tide.value+high-.18,z+sin(a)*width)
   }
   p.needsUpdate=true
 }
 U.lampTint.value.set(s.duty.lamp==='gold'?0xffac48:0xffebce)
 bulb.material.emissive.copy(U.lampTint.value);spot.color.copy(U.lampTint.value)
 ray.set(sin(angle),-.212,cos(angle)).normalize()
 beam.visible=strength>0
 bulb.material.emissiveIntensity=.08+strength*6
 spot.intensity=strength*290;spot.target.position.copy(spot.position).addScaledVector(ray,250)
 torch.position.copy(camera.position);torch.target.position.copy(camera.position).add(camera.getWorldDirection(vec()));torch.intensity=flash?50:0
 rain.visible=storm>.05;rain.material.opacity=.62*storm
 if(rain.visible){rain.position.copy(camera.position);for(let i=1;i<buf.length;i+=3){buf[i]-=dt*25;if(buf[i]<-25)buf[i]+=50}drops.attributes.position.needsUpdate=true}
 let nLights=0
 for(let i of lamps){
   if(i.kind&&s.flags[i.id])continue
   dummy.position.set(i.x,i.y+(i.kind?.51:.62),i.z)
   const distance=camera.position.distanceTo(dummy.position)
   if(i.kind&&distance>68)continue
   dummy.scale.setScalar((i.kind?.095:.155)*(1+.15*sin(3*t)+Math.min(2.5,distance*.025)))
   dummy.updateMatrix()
   dots.setMatrixAt(nLights,dummy.matrix)
   dots.setColorAt(nLights++,col(s.flags[i.id]?0x79f8c1:0xffdb69))
 }
 dots.count=nLights;dots.instanceMatrix.needsUpdate=true
 if(dots.instanceColor)dots.instanceColor.needsUpdate=true
 U.mist.value=scene.fog.density
 refreshLOD(camera)
 heroRocks.update(camera)
 harborProps.update(camera)
 for(let o of [...floats,ship,...timber]){
 if(o.userData.drift)o.position.x=o.userData.home+3*sin(t*.17+o.userData.home)
 if(cinema){const [roll,pitch]=follow(o.position,waves,t,storm,U.tide.value);o.rotation.z=roll;o.rotation.x=pitch;continue}
 let p=o.position;p.y=U.tide.value;o.rotation.z=0
 for(let w of waves.slice(0,U.layers.value)){let a=p.x*w.x+p.z*w.y-t*w.z;p.y+=sin(a)*w.w*(.86+.45*storm);o.rotation.z+=cos(a)*w.w*w.x}
 }
 reply.visible=strength>.6&&(respond?t%1<.67:t%3<1.6);reply.position.y=ship.position.y+9
 birds.forEach((g,i)=>{let a=i*12.3+t*.19;g.position.set(36*sin(a)+i*4,12+i*1.7+2*sin(t+i),152+30*cos(a));g.rotation.y=a-PI/2;g.children[0].rotation.z=.5*sin(t*4+i);g.children[1].rotation.z=-g.children[0].rotation.z})
 let flee=clamp(1-hypot(s.x+30,s.z-145)/6);crab.position.set(-30-flee*4,floor(-30-flee*4,145),145)
 whale.position.set(41+sin(t*.08)*32,-5+6*Math.pow(.5+.5*sin(t*.26),6),218)
 for(let [o,x,y,z] of insects){o.visible=x!==-87||day<.7;o.position.set(x+sin(t)*1.3,y+(z===4?.13:.46*sin(t*1.7)),z+cos(t*.64))}
 reflect?.(camera,U.tide.value,renderer.getPixelRatio())
 renderFrame();clock+=dt
 }
 return {renderer,camera,draw,capture(){refreshLOD(camera);heroRocks.update(camera);harborProps.update(camera);reflect?.(camera,U.tide.value,1,true);renderFrame()},ground,safe,sight,grid,scene,oceanSegments:size,refreshLOD,heroRocks,harborProps}
}
