import * as T from '../3d-park/vendor/three/three.module.js'
import {GLTFLoader} from './vendor/three-addons/loaders/GLTFLoader.js'
import {KTX2Loader} from './vendor/three-addons/loaders/KTX2Loader.js'
import {MeshoptDecoder} from './vendor/three-addons/meshopt_decoder.mjs'

const rootUrl=new URL('./assets/coast-rocks-01/',import.meta.url)
const files=['coast-rocks-01-lod0.glb','coast-rocks-01-lod1.glb','coast-rocks-01-billboard.glb']
const textureFiles=['coast-rocks-01-basecolor-1k.ktx2','coast-rocks-01-normal-1k.ktx2','coast-rocks-01-orm-1k.ktx2']
const load=(loader,url)=>new Promise((resolve,reject)=>loader.load(new URL(url,rootUrl).href,resolve,undefined,reject))
const loadTexture=(loader,url)=>new Promise((resolve,reject)=>loader.load(new URL(url,rootUrl).href,resolve,undefined,reject))

function tune(object,far=false){
 object.traverse(node=>{
  if(!node.isMesh)return
  node.castShadow=!far
  node.receiveShadow=!far
  node.frustumCulled=true
  if(node.material){
   node.material.side=T.DoubleSide
   node.material.needsUpdate=true
  }
 })
}

function applyTextures(levels,[baseColor,normal,orm]){
 levels.forEach((level,index)=>level.traverse(node=>{
  if(!node.isMesh||!node.material)return
  node.material.map=baseColor
  node.material.normalMap=normal
  node.material.aoMap=orm
  node.material.roughnessMap=orm
  node.material.metalnessMap=orm
  node.material.needsUpdate=true
  if(index===2)node.material.alphaTest=.18
 }))
}

export function coastRocks(scene,{renderer,cinema=false,mobile=false,software=false,ground=()=>0}={}){
 const enabled=cinema&&!mobile&&!software
 const group=new T.Group()
 group.name='Coast Rocks 01 cinematic hero'
 group.visible=false
 scene.add(group)
 const spot=new T.Vector3(-14,ground(-14,108)+.72,108)
 const scale=.24
 const levels=[]
 let loaded=false
 const ready=enabled? (async()=>{
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  try{
   for(let i=0;i<files.length;i++){
    const result=await load(loader,files[i])
    const object=result.scene||result.scenes?.[0]
    if(!object)throw new Error(`Coast Rocks 01 ${files[i]} has no scene`)
    object.scale.setScalar(scale)
    object.position.copy(spot)
    object.rotation.y=-.22
    tune(object,i>0)
    object.visible=false
    group.add(object)
    levels.push(object)
   }
   if(renderer){
    try{
     const ktx2=new KTX2Loader().setTranscoderPath(new URL('./vendor/three-addons/libs/basis/',import.meta.url).href).detectSupport(renderer)
     const textures=await Promise.all(textureFiles.map(file=>loadTexture(ktx2,file)))
     applyTextures(levels,textures)
     ktx2.dispose()
     if(typeof window!=='undefined')window.__tidewatchCoastRocksKTX2=true
    }catch(error){
     if(typeof window!=='undefined')window.__tidewatchCoastRocksKTX2Error=String(error)
    }
   }
   loaded=levels.length===3
   group.visible=loaded
  }catch(error){
   group.visible=false
   if(typeof window!=='undefined')window.__tidewatchCoastRocksError=String(error)
  }
 })():Promise.resolve()
 const update=camera=>{
  if(!loaded)return
  const distance=camera.position.distanceTo(spot)
  let index=distance<74?0:distance<176?1:distance<356?2:-1
  levels.forEach((level,i)=>{level.visible=i===index})
  group.visible=index>=0
 }
 return {group,ready,update,position:spot}
}
