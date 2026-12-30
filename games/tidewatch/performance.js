// Advance the deadline, not the last RAF timestamp. No burst of overdue frames.
export function cadence(){
 let next=0,period=0
 return (now,hz)=>{
   const step=1000/hz
   if(step!==period||now-next>step){next=now;period=step}
   if(now+.45<next)return false
   next+=step
   return true
 }
}
export function classify(gl){
 const ext=gl.getExtension('WEBGL_debug_renderer_info')
 const gpu=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)||''
 return {gpu,software:/swiftshader|llvm(?:pipe)?|softpipe|swrast|software (?:renderer|rasterizer)|basic render|lavapipe|warp\b/i.test(gpu)}
}
export function meter(){
 const intervals=new Float64Array(600)
 let index=0,filled=0,prev=0,reportAt=0,frame=0
 return {
  resume(){prev=0},
  reset(){index=filled=prev=reportAt=0;delete window.__tidewatchPerf},
  record(now,config){
   frame++
   if(prev&&now>prev){
    intervals[index]=now-prev
    index=(index+1)%intervals.length
    filled=Math.min(filled+1,intervals.length)
   }
   prev=now
   if(now<reportAt||!filled)return
   reportAt=now+500
   const data=intervals.slice(0,filled).sort(),sum=data.reduce((a,b)=>a+b,0)
   window.__tidewatchPerf={...config(),browser:navigator.userAgent,devicePixelRatio,frame,intervals:filled,seconds:+(sum/1000).toFixed(2),
     fps:+(1000*filled/sum).toFixed(2),p95Ms:+data[Math.ceil(filled*.95)-1].toFixed(2),frameMs:+intervals[(index+599)%600].toFixed(2)}
  }
 }
}
export function download(blob,name){
 const link=document.createElement('a'),url=URL.createObjectURL(blob)
 link.href=url;link.download=name
 try{link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),30000)}
}
export function controls(){
 const label=document.createElement('label'),select=document.createElement('select')
 label.textContent='帧率上限';select.id='pacing'
 for(const [value,text] of [['auto','自动 · 移动端 30 FPS'],['30','固定 30 FPS'],['60','最高 60 FPS']])select.add(new Option(text,value))
 label.append(select)
 const quality=document.getElementById('quality')
 quality.querySelector('[value="low"]').textContent='低 · 节能'
 quality.parentNode.after(label)
 const output=document.createElement('button')
 output.type='button';output.id='statsOutput';output.textContent='导出本机帧率记录'
 output.onclick=()=>{
  const data=window.__tidewatchPerf
  if(!data){output.textContent='先开启性能统计，保存设置后游玩 10 秒';return}
  output.textContent='导出本机帧率记录'
  download(new Blob([JSON.stringify({...data,at:new Date().toISOString()},null,2)],{type:'application/json'}),'tidewatch-fps.json')
 }
 document.getElementById('stats').parentNode.after(output)
}
