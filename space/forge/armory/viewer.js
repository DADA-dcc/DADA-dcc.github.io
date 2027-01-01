// The original article stays mounted, so filtering, scale and scroll survive inspection.
const inspectWeapon = (() => {
  const T = window.THREE, dialog = document.querySelector('dialog');
  const studio = get('studio'), canvas = studio.querySelector('canvas');
  const pointers = new Map();
  let renderer, scene, camera, arm, texture, current, generation = 0, initialSpan;
  let magnification = 1, panX = 0, panY = 0, panning = false, width, height;
  const byId = (id, fn) => get(id).addEventListener('click', fn);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // Broad studio reflection panels, including a neutral side strip for polished edges.
  function reflection() {
    const env = document.createElement('canvas');
    env.width = 1024; env.height = 512;
    const ctx = env.getContext('2d');
    const ramp = ctx.createLinearGradient(0, 0, 0, 512);
    ['#ffefd3','#858491','#43475a','#aaa4a2','#313037','#726758','#332b29'].forEach((c,i) => ramp.addColorStop(i/6,c));
    ctx.fillStyle = ramp; ctx.fillRect(0,0,1024,512);
    ctx.filter = 'blur(15px)';
    for (const [x,y,w,h,color] of [[65,100,220,85,'#fff5d9'],[385,135,62,235,'#e1efff'],[598,93,285,74,'#fff'],[766,201,71,180,'#fff6e9'],[90,326,235,41,'#d9ebff'],[912,174,68,183,'#c8dcff']]) {
      ctx.fillStyle = color; ctx.fillRect(x,y,w,h);
    }
    const map = new T.CanvasTexture(env);
    map.colorSpace = T.SRGBColorSpace; map.mapping = T.EquirectangularReflectionMapping;
    return map;
  }
  // Use the same UVs as each reference. R carries the relief and G the local polish.
  function finishMetal(model, source, code) {
    const surfaces = new Set();
    model.traverse(node=>{
      if (!node.isMesh) return;
      for(const material of [node.material].flat())
        if(material?.isMeshStandardMaterial && material.map===source) surfaces.add(material);
    });
    if (!surfaces.size) return;
    const panel=document.createElement('canvas'), img=source.image;
    const scale=Math.min(1,1536/img.width);
    panel.width=Math.max(1,Math.round(img.width*scale));
    panel.height=Math.max(1,Math.round(img.height*scale));
    const brush=panel.getContext('2d',{willReadFrequently:true});
    brush.drawImage(img,0,0,panel.width,panel.height);
    const pixels=brush.getImageData(0,0,panel.width,panel.height), p=pixels.data;
    for(let i=0;i<p.length;i+=4){
      const light=(p[i]*.24+p[i+1]*.68+p[i+2]*.08)*p[i+3]/255;
      p[i]=light; p[i+1]=232-light*.53; p[i+2]=0; p[i+3]=255;
    }
    brush.putImageData(pixels,0,0);
    const relief=new T.CanvasTexture(panel); relief.anisotropy=source.anisotropy;
    const embossed=['02a','03a','22a','24a','27a','31a'].includes(code);
    for(const surface of surfaces){
      surface.bumpMap=surface.roughnessMap=relief;
      surface.bumpScale=embossed?.0022:.00065;
      surface.roughness=embossed?.51:.42;
      surface.metalness=code==='05a'?.19:embossed?.62:.47;
    }
  }
  function initialize() {
    if (renderer) return;
    renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    scene = new T.Scene(); scene.environment = reflection();
    camera = new T.OrthographicCamera(-1,1,1,-1,0.01,30);
    camera.position.z = 8;
    scene.add(new T.HemisphereLight(0xfff8ec,0xc0b5c8,0.61));
    for (const [x,y,z,color,power] of [[-3,6,5,0xffecd1,2.25],[5,-2,3,0xc6dfff,1.2],[1,4,-4,0xffe1b0,3.1],[-3,-6,-2,0xa3d3ff,1.4]]) {
      const light = new T.DirectionalLight(color,power);
      light.position.set(x,y,z); scene.add(light);
    }
  }
  function release() {
    pointers.clear();
    const freed = new Set();
    function dispose(resource) {
      if (resource && !freed.has(resource)) {resource.dispose(); freed.add(resource)}
    }
    if (arm) {
      scene.remove(arm);
      arm.traverse(node => {
        dispose(node.geometry);
        for (const mat of [node.material].flat()) {
          if (!mat) continue;
          for (const prop of Object.values(mat)) if (prop?.isTexture && prop !== scene.environment) dispose(prop);
          dispose(mat);
        }
      });
      arm = null;
      renderer.renderLists.dispose(); renderer.clear();
    }
    dispose(texture); texture = null;
  }
  function draw() {
    if (!arm || !dialog.open || !studio.clientWidth || !studio.clientHeight) return;
    const w = studio.clientWidth, h = studio.clientHeight;
    if (w !== width || h !== height) {
      width = w; height = h; renderer.setSize(w,h,false);
    }
    const unit = Math.max(initialSpan.x / width, initialSpan.y / height) * 1.18 / magnification;
    camera.left = -unit*width/2; camera.right = -camera.left;
    camera.top = unit*height/2; camera.bottom = -camera.top;
    camera.position.set(-panX * unit, panY * unit, 8); camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    get('ratio').textContent = Math.round(100*magnification)+'%';
  }
  function move(dx,dy) {
    panX = clamp(panX + dx, -width*magnification, width*magnification);
    panY = clamp(panY + dy, -height*magnification, height*magnification);
  }
  function zoomAt(factor,x,y,redraw=true) {
    if (!arm) return;
    const prev = magnification;
    magnification = clamp(prev * factor,0.32,16);
    const bounds = canvas.getBoundingClientRect();
    const u = x == null ? 0 : x - bounds.left - bounds.width/2;
    const v = y == null ? 0 : y - bounds.top - bounds.height/2;
    move((panX-u)*(magnification/prev-1),(panY-v)*(magnification/prev-1));
    if(redraw) draw();
  }
  function spin(dx,dy) {
    if (!arm) return;
    const k = Math.PI / Math.max(145,Math.min(width,height)*0.82);
    arm.rotateOnWorldAxis(new T.Vector3(0,1,0), dx*k);
    arm.rotateOnWorldAxis(new T.Vector3(1,0,0), dy*k);
  }
  function setPan(value) {panning=value; get('pan').setAttribute('aria-pressed',String(panning));canvas.style.cursor=value?'move':''}
  function pose(x,y,z) {
    if (!arm) return;
    setPan(false); panX = panY = 0; magnification = 1;
    arm.rotation.set(x,y,z); draw();
  }
  const reset = () => pose(-0.19,0.16,0.07);
  function compare(show) {
    get('figure').hidden = !show;
    get('reference').setAttribute('aria-pressed',String(show));
    panX=panY=0;draw();
  }
  const gearKey = 'ashline.melee.v1';
  const equip = get('equipAshline');
  function showGear() {
    const gear = get('ashlineGear');
    gear.hidden = !current || current.category === '枪械';
    if (gear.hidden) return;
    try {
      equip.textContent = localStorage.getItem(gearKey) === current.code ? '已装备 · 按 3 使用' : '装备到灰线';
    } catch { equip.textContent = '请允许本站存储'; }
  }
  equip.onclick = () => {
    if (!current || current.category === '枪械') return;
    try {
      localStorage.setItem(gearKey, current.code);
      showGear();
    } catch { equip.textContent = '保存失败 · 请检查存储权限'; }
  };
  window.addEventListener('storage', event => {
    if (event.key === gearKey || event.key === null) showGear();
  });

  async function inspect(item, push=true) {
    const token = ++generation;
    release(); current = item;
    showGear();
    dialog.dataset.code = item.code; dialog.dataset.state = 'loading';
    get('notice').textContent = '正在布展…';
    get('stamp').textContent = item.code.toUpperCase();
    get('title3d').textContent = item.name;
    dialog.querySelector('small').textContent = [item.category,item.tags,item.author+' @'+item.handle].join('　·　');
    const caption=dialog.querySelector('figcaption');
    function loadFrame(){
      const frame=new Image(); frame.alt=item.name+' · 原作采样';
      dialog.querySelector('img').replaceWith(frame);
      caption.textContent='正在载入原作…';
      frame.onload=()=>{if(token===generation) caption.textContent=item.sec==null?'原作图片':'原作采样　'+item.sec+' 秒'};
      frame.onerror=()=>{
        if(token!==generation)return;
        const again=document.createElement('button');again.textContent='重试';again.onclick=loadFrame;
        caption.textContent='原帧暂不可用 ';caption.append(again);
      };
      frame.src=item.url;
    }
    loadFrame();
    dialog.querySelector('a').href = item.source;
    if (!dialog.open) {
      dialog.showModal(); compare(false);
      if (push) history.pushState({armory3D:item.code},'', '#'+item.code);
    } else if (history.state?.armory3D !== item.code) history.replaceState({armory3D:item.code},'', '#'+item.code);
    try {
      initialize();
      let model = special(T,item.code);
      if (!model) {
        if (item.code!=='29a') {
          const loaded = await new T.TextureLoader().loadAsync(mountedImages[item.code]);
          if (token !== generation || !dialog.open) {loaded.dispose();return}
          texture = loaded; texture.colorSpace = T.SRGBColorSpace;
          texture.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
        }
        model=blades(T,item.code,texture);
      }
      if (!model?.isGroup) throw Error('缺少模型 '+item.code);
      if (texture) finishMetal(model,texture,item.code);
      const bounds = new T.Box3().setFromObject(model,true);
      const center = bounds.getCenter(new T.Vector3()), span = bounds.getSize(new T.Vector3());
      const size = Math.max(span.x,span.y,span.z);
      if (!(size>0 && isFinite(size))) throw Error('模型范围无效');
      model.position.sub(center);
      arm = new T.Group(); arm.add(model); arm.scale.setScalar(2/size); scene.add(arm);
      arm.rotation.set(-0.19,0.16,0.07);
      initialSpan = new T.Box3().setFromObject(arm,true).getSize(new T.Vector3());
      initialSpan.x = Math.max(initialSpan.x,span.x*2/size);
      initialSpan.y = Math.max(initialSpan.y,span.y*2/size,span.z*2/size,0.42);
      reset(); get('notice').textContent = ''; dialog.dataset.state='ready';
    } catch (error) {
      if (token !== generation || !dialog.open) return;
      release(); console.error(item.code,error); dialog.dataset.state='error';
      get('notice').textContent='加载失败，请检查网络或浏览器硬件加速。';
      const retry=document.createElement('button'); retry.textContent='重新加载'; retry.style.pointerEvents='auto';
      retry.addEventListener('click',()=>inspect(item,false),{once:true});
      get('notice').append(retry);
    }
  }
  function step(direction) {
    const enabled = items.filter((a,i)=>!spots[i].disabled);
    inspect(enabled[(enabled.indexOf(current)+direction+enabled.length)%enabled.length]);
  }
  function close() {
    if (!dialog.open) return;
    ++generation; dialog.close(); release(); delete dialog.dataset.state;
  }
  function back() {
    if (history.state?.armory3D) history.back();
    else close();
  }
  window.addEventListener('popstate',event=>{
    const item = items.find(i=>i.code===event.state?.armory3D);
    if (item) inspect(item,false); else close();
  });
  dialog.addEventListener('cancel',e=>{e.preventDefault();back()});
  byId('exit',back);byId('reference',()=>compare(get('figure').hidden));
  byId('next',()=>step(1));byId('previous',()=>step(-1));
  byId('pan',()=>setPan(!panning)); byId('reset',reset);
  byId('smaller',()=>zoomAt(.8));byId('larger',()=>zoomAt(1.25));
  byId('front',()=>pose(0,0,0));byId('rear',()=>pose(0,Math.PI,0));
  byId('profile',()=>pose(Math.PI/2,0,0));byId('plan',()=>pose(-Math.PI/2,0,0));
  new ResizeObserver(draw).observe(studio);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('dblclick',reset);
  canvas.addEventListener('wheel',e=>{
    e.preventDefault(); zoomAt(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-240,240)*.0018),e.clientX,e.clientY);
  },{passive:false});
  canvas.addEventListener('pointerdown',e=>{
    if (!arm || pointers.size>=2) return;
    if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  });
  canvas.addEventListener('pointermove',e=>{
    const last = pointers.get(e.pointerId);
    if (!last || !arm) return;
    const dx=e.clientX-last.clientX, dy=e.clientY-last.clientY;
    if (pointers.size===2) {
      const peer = [...pointers.values()].find(p=>p.pointerId!==e.pointerId);
      const gap = p=>Math.max(2,Math.hypot(p.clientX-peer.clientX,p.clientY-peer.clientY));
      zoomAt(gap(e)/gap(last),(last.clientX+peer.clientX)/2,(last.clientY+peer.clientY)/2,false);
      move(dx/2,dy/2);
    } else if (panning || e.shiftKey || (e.buttons&6)) move(dx,dy);
    else spin(dx,dy);
    pointers.set(e.pointerId,e); draw();
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event,e=>pointers.delete(e.pointerId));
  dialog.addEventListener('keydown',e=>{
    if (!arm) return;
    const actions={ArrowLeft:()=>spin(-25,0),ArrowRight:()=>spin(25,0),ArrowUp:()=>spin(0,-25),ArrowDown:()=>spin(0,25),'+':()=>zoomAt(1.25),'=':()=>zoomAt(1.25),'-':()=>zoomAt(.8),'0':reset};
    if(Object.hasOwn(actions,e.key)){e.preventDefault();actions[e.key]();draw()}
  });
  const deepLink = items.find(i=>location.hash==='#'+i.code);
  if (deepLink) {history.replaceState(null,'',location.pathname+location.search);inspect(deepLink)}
  return inspect;
})();
