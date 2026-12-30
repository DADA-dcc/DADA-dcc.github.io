// Reflection is sampled in world space. Reuse the last matrix between updates.
import * as T from '../3d-park/vendor/three/three.module.js'
export function planar(renderer,scene,ocean,U){
 const mirror=new T.PerspectiveCamera(),plane=new T.Plane(new T.Vector3(0,1,0),0)
 const target=new T.WebGLRenderTarget(800,450,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType})
 const project=new T.Matrix4(),dir=new T.Vector3(),prev=new T.Vector3()
 let last=-Infinity,prevAspect=0
 U.mirrorMap={value:target.texture};U.projectSea={value:project};U.reflectMix={value:0}
 return (camera,tide,detail,force=false)=>{
   if(camera.position.y<=tide+.035||detail<.71&&!force){U.reflectMix.value=0;return}
   const now=performance.now()
   camera.getWorldDirection(dir)
   if(now-last<(detail<.86?500:320)&&!force&&prev.dot(dir)>.99&&prevAspect===camera.aspect)return
   const width=Math.round(Math.min(320,renderer.domElement.width*.18))
   const height=Math.max(1,Math.min(790,Math.round(width/camera.aspect)))
   target.setSize(Math.max(1,width),height)
   plane.constant=-tide+.024
   prev.copy(dir);prevAspect=camera.aspect
   mirror.position.copy(camera.position);mirror.position.y=2*tide-camera.position.y
   dir.y*=-1;mirror.lookAt(dir.add(mirror.position))
   mirror.projectionMatrix.copy(camera.projectionMatrix)
   mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
   mirror.updateMatrixWorld()
   project.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
   const shadow=renderer.shadowMap.autoUpdate,planes=renderer.clippingPlanes,rt=renderer.getRenderTarget()
   try{
     ocean.visible=false
     renderer.shadowMap.autoUpdate=false
     renderer.clippingPlanes=[plane]
     renderer.setRenderTarget(target)
     renderer.render(scene,mirror)
     U.reflectMix.value=1;last=now
   }finally{
     renderer.setRenderTarget(rt);renderer.clippingPlanes=planes
     renderer.shadowMap.autoUpdate=shadow;ocean.visible=true
   }
 }
}

export const surface=`
uniform sampler2D field,mirrorMap;
uniform mat4 projectSea;
uniform float reflectMix;
uniform vec3 lampTint;
varying vec2 slope;
void main(){
 vec2 p=w.xz;
 vec2 ground=texture2D(field,(p+240.5)/481.).rg;
 float depth=max(0.,w.y+6.-ground.r*32.);
 vec3 v=normalize(cameraPosition-w);
 float dist=length(cameraPosition-w),fine=1.-smoothstep(20.,140.,dist);
 vec2 s=p*vec2(.85,1.35)+slope*1.6;
 float a=n(s+vec2(-.42,.38)*t),b=n(s*2.51+vec2(.72,-.22)*t);
 float ripple=(n(s*6.4-t*1.26)-.5)*fine;
 vec3 norm=normalize(vec3(-slope.x+(a-.5)*.24+.087*ripple,1.,-slope.y+(b-.5)*.15+.12*ripple));
 float nv=clamp(dot(norm,v),0.,1.);
 float fres=.025+.975*pow(1.-nv,5.);
 vec3 refl=reflect(-v,norm);
 vec3 sky=mix(haze,zenith,smoothstep(.0,.65,refl.y));
 vec4 clip=projectSea*vec4(p.x,tide,p.y,1.);
 vec2 uv=clip.xy/max(.01,clip.w)*.5+.5+norm.xz*vec2(.033,.076);
 vec2 edge=min(uv,1.-uv);
 float mask=reflectMix*smoothstep(0.,.085,min(edge.x,edge.y))*step(.01,clip.w);
 vec3 env=mix(sky,texture2D(mirrorMap,clamp(uv,0.,1.)).rgb,mask);
 vec3 sunColor=mix(vec3(1.,.42,.16),vec3(1.,.94,.76),smoothstep(.0,.68,sun.y));
 float shine=max(dot(refl,sun),0.),moon=max(dot(refl,-sun),0.);
 float shallow=exp(-depth*.72);
 float caustic=pow(max(0.,1.-abs(a-b)*6.),3.);
 vec3 c=mix(vec3(.006,.066,.098),vec3(.065,.51,.39),shallow);
 c+=vec3(.037,.18,.13)*shallow*caustic+vec3(.012,.075,.054)*smoothstep(.10,.62,w.y-tide);
 c*=.08+.92*day;
 c=mix(c,env,clamp(.12+fres*.85,0.,1.));
 c+=day*sunColor*(.35*pow(shine,30.)+1.5*pow(shine,210.)+5.*pow(shine,900.))*(1.-.71*storm);
 c+=vec3(.32,.61,1.)*(1.-day)*(pow(moon,80.)+.9*pow(moon,448.));
 float surf=1.-smoothstep(.02,1.14,depth);
 float lace=n(p*3.7+t*.46+a*1.4)+.38*n(p*8.8-t*.66);
 float roll=.5+.5*cos(depth*8.-t*2.3+sin(.47*p.x)+a*2.);
 float crest=smoothstep(.34,.85,w.y-tide)*(.28+.75*storm);
 float foam=smoothstep(.59,1.31,(surf*(.52+roll)+ground.g+crest)*(.34+lace));
 c=mix(c,vec3(.87,.98,.94)*(.23+.77*day),foam);
 vec3 dl=w-vec3(0.,46.1,-110.);
 float beam=light*smoothstep(.991,.9995,dot(normalize(dl),ray));
 c+=lampTint*beam*(.32+1.5*a*b);
 c=mix(c,haze,smoothstep(84.,440.-storm*180.,dist));
 float opacity=clamp(.21+.78*(1.-exp(-depth*1.22))+foam+fres+beam+.3*shine,.24,1.);
 gl_FragColor=vec4(c,opacity);
`
export function follow(pos,waves,t,storm,tide){
 let x=pos.x,z=pos.z,y=0,dx=0,dz=0
 for(let j=0;j<3;j++){
   let ox=0,oz=0;y=dx=dz=0
   for(const w of waves){
    const a=x*w.x+z*w.y-t*w.z,amp=(.86+.45*storm)*w.w
    const k=Math.cos(a)*amp
    y+=Math.sin(a)*amp;dx+=k*w.x;dz+=k*w.y
    const m=.42*k/Math.hypot(w.x,w.y)
    ox+=m*w.x;oz+=m*w.y
   }
   x=pos.x-ox;z=pos.z-oz
 }
 pos.y=tide+y
 return [Math.atan(dx),-Math.atan(dz)]
}