// Run with Node 22+ from the repository root.
import assert from 'node:assert/strict'
import {cadence,classify,meter} from '../../games/tidewatch/performance.js'
for(const hz of [30,59.94,60,90,100,120,144,165,240]){
 const accept=cadence()
 let frames=0
 for(let i=0;i<60*hz;i++)if(accept(1000*i/hz,30))frames++
 assert(Math.abs(frames-1800)<=1, hz+' Hz produced '+frames+' frames')
 assert(accept(90000,30))
 assert(!accept(90004,30))
 assert(accept(90010,60))
}
for(const gpu of ['ANGLE SwiftShader','llvmpipe','Microsoft Basic Render Driver','Apple GPU','Intel UHD','NVIDIA GeForce RTX 4060 Laptop']){
 const device=classify({getExtension:()=>null,getParameter:()=>gpu})
 assert.equal(device.software,/Swift|llvmpipe|Microsoft/.test(gpu))
}
globalThis.window={}
globalThis.devicePixelRatio=1
const m=meter()
for(let i=1;i<=630;i++)m.record(i*20,()=>({cap:60}))
assert.equal(window.__tidewatchPerf.fps,50)
assert.equal(window.__tidewatchPerf.p95Ms,20)
assert.equal(window.__tidewatchPerf.intervals,600)
m.resume()
m.record(92000,()=>({cap:60}))
assert.equal(window.__tidewatchPerf.fps,50)
m.reset()
assert.equal(window.__tidewatchPerf,undefined)
console.log('Cadence, renderer detection, rolling timings and pause handling passed')
