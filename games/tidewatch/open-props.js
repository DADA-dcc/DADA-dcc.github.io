import * as T from '../3d-park/vendor/three/three.module.js'
import {GLTFLoader} from './vendor/three-addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from './vendor/three-addons/meshopt_decoder.mjs'

const rootUrl=new URL('./assets/open-props/',import.meta.url)
const assets={rock:'rock.glb',rockFlat:'rockFlat.glb',grass:'grass.glb',lantern:'lantern.glb',barrel:'barrel.glb',bridge:'bridge.glb'}
const load=(loader,file)=>new Promise((resolve,reject)=>loader.load(new URL(file,rootUrl).href,resolve,undefined,reject))
const placements=[
 ['barrel',-8,2.35,155,.85,.12],['barrel',-10.5,2.35,157,.8,-.22],
 ['lantern',4.5,2.45,157,.85,.4],
 ['rock',-10,2.2,145,1.6,.22],['rockFlat',9,2.16,151,1.5,-.35],
 ['grass',-12,2.15,160,.9,.1],['grass',12,2.15,161,.8,-.2]
]

export function openProps(scene,{cinema=false,mobile=false,software=false}={}){
 const enabled=cinema&&!mobile&&!software
 const group=new T.Group();group.name='Kenney CC0 harbor dressing';group.visible=false;scene.add(group)
 let loaded=false
 const ready=enabled?(async()=>{
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const cache=new Map()
  try{
   for(const [id,x,y,z,scale,rotation] of placements){
    let source=cache.get(id)
    if(!source){const result=await load(loader,assets[id]);source=result.scene||result.scenes?.[0];if(!source)continue;cache.set(id,source)}
    const object=source.clone(true)
    object.position.set(x,y,z);object.scale.setScalar(scale);object.rotation.y=rotation
    object.traverse(node=>{if(node.isMesh){node.castShadow=false;node.receiveShadow=false;node.frustumCulled=true}})
    group.add(object)
   }
   loaded=group.children.length>0;group.visible=loaded
  }catch(error){if(typeof window!=='undefined')window.__tidewatchOpenPropsError=String(error)}
 })():Promise.resolve()
 const update=camera=>{if(!loaded)return;group.visible=camera.position.distanceToSquared(new T.Vector3(0,2,157))<220**2}
 return {group,ready,update}
}
