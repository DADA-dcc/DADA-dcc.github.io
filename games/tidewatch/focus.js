import * as T from '../3d-park/vendor/three/three.module.js'

// Allocate the colour and depth buffers only while the photographer uses focus.
export function focusPass(renderer,scene,camera){
 const target=new T.WebGLRenderTarget(1,1,{
   type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
   depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)
 })
 const inv=new T.Vector2(),quadScene=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const uniforms={
   frame:{value:target.texture},depth:{value:target.depthTexture},pixel:{value:inv},
   range:{value:new T.Vector2(camera.near,camera.far)},aperture:{value:0}
 }
 const material=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
   vertexShader:`varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
     varying vec2 tex;
     uniform sampler2D frame,depth;
     uniform vec2 range,pixel;
     uniform float aperture;
     float distanceAt(vec2 q){
       float z=texture2D(depth,q).x;
       return range.x*range.y/(range.y-z*(range.y-range.x));
     }
     void main(){
       float focus=distanceAt(vec2(.5));
       float z=distanceAt(tex);
       float blur=aperture*smoothstep(.12,1.3,abs(z-focus)/min(z,focus));
       vec3 sum=texture2D(frame,tex).rgb;
       float weight=1.;
       if(blur>.2){
         vec2 offset=vec2(1.,0.);
         for(int i=0;i<16;i++){
           offset=mat2(-.73737,.67549,-.67549,-.73737)*offset;
           vec2 q=tex+offset*pixel*blur*sqrt((float(i)+.5)/16.);
           float w=smoothstep(.4,.95,distanceAt(q)/z);
           sum+=texture2D(frame,q).rgb*w;weight+=w;
         }
       }
       gl_FragColor=vec4(sum/weight,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`
 })
 quadScene.add(new T.Mesh(new T.PlaneGeometry(2,2),material))
 return {
   draw(amount){
     const {width,height}=renderer.domElement
     target.setSize(width,height)
     inv.set(1/width,1/height);uniforms.aperture.value=amount*height/880
     const old=renderer.getRenderTarget()
     try{
       renderer.setRenderTarget(target);renderer.render(scene,camera)
     }finally{renderer.setRenderTarget(old)}
     renderer.render(quadScene,flat)
   },
   dispose(){target.dispose();material.dispose();quadScene.children[0].geometry.dispose()}
 }
}
