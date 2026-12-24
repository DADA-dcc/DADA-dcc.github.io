import * as THREE from '../3d-park/vendor/three/three.module.js';
import { buildIsland, coast, height, paths, spawn, stations, tower } from './island.mjs';

const byId = id => document.getElementById(id);
const stage = byId('world');
const start = byId('start');
const landing = byId('landing');
const hud = byId('hud');
const interactButton = byId('interact');
const joystick = byId('joystick');
const soundButton = byId('sound');
const map = byId('map');
const help = byId('help');
const touch = matchMedia('(pointer: coarse)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const saveKey = 'xs-tidewatch-v1';
const allSites = [...stations, tower];
const clamp = (number, min, max) => Math.min(max, Math.max(min, number));
const wrapYaw = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fresh = () => ({ x: spawn[0], z: spawn[1], yaw: 0, pitch: -.045 });

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: !touch, powerPreference: 'high-performance' });
} catch {
  start.textContent = '暂时无法上岛';
  byId('startup-note').textContent = '当前浏览器无法启动 WebGL。可尝试启用图形加速后重新打开。';
}
if (renderer) run(renderer);

function run(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, .07, 410);
  camera.rotation.order = 'YXZ';
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.append(renderer.domElement);
  const island = buildIsland(scene, touch);
  const objectiveElements = new Map();
  for (const station of stations) {
    const item = document.createElement('span');
    item.className = 'objective';
    byId('objectives').append(item);
    objectiveElements.set(station.id, item);
  }
  let storageAvailable = true;
  const saved = readSave();
  const found = new Set(saved?.found);
  let complete = Boolean(saved?.complete);
  let player = saved?.player ?? fresh();
  let active = false;
  let paused = null;
  let contextLost = false;
  let near = null;
  let noticeUntil = 0;
  let nextSave = 0;
  let dirty = false;
  let last = performance.now();
  let elapsed = 0;
  let sinceStep = 0;
  const keys = new Set();
  const stick = { id: null, x: 0, y: 0 };
  let lookPointer = null;
  let audio = null;
  let audioOn = false;

  function readSave() {
    let raw;
    try { raw = localStorage.getItem(saveKey); }
    catch { storageAvailable = false; return null; }
    if (!raw) return null;
    let data;
    try { data = JSON.parse(raw); } catch { return null; }
    if (data?.version !== 1 || !Array.isArray(data.found)) return null;
    const visited = stations.filter(site => data.found.includes(site.id)).map(site => site.id);
    let place = data.player;
    if (!place || ![place.x, place.z, place.yaw, place.pitch].every(Number.isFinite) || !island.canWalk(place.x, place.z)) place = fresh();
    return { found: visited, complete: data.complete === true && visited.length === stations.length,
      player: { x: place.x, z: place.z, yaw: wrapYaw(place.yaw), pitch: clamp(place.pitch, -1.15, 1.08) } };
  }
  function syncProgress() {
    if (!storageAvailable) return;
    const latest = readSave();
    if (!latest) return;
    const count = found.size;
    const wasComplete = complete;
    for (const id of latest.found) found.add(id);
    complete ||= latest.complete;
    if (count !== found.size || wasComplete !== complete) journal();
  }
  window.addEventListener('storage', event => {
    if (event.key === saveKey) syncProgress();
  });
  function save() {
    if (!active || contextLost || !storageAvailable || !dirty) return;
    syncProgress();
    if (!storageAvailable) {
      notify('浏览器无法读取存档。');
      return;
    }
    try {
      localStorage.setItem(saveKey, JSON.stringify({ version: 1, found: [...found], complete, player }));
      dirty = false;
    } catch {
      storageAvailable = false;
      notify('浏览器无法写入存档。');
    }
  }
  function notify(text, duration = 6200) {
    byId('notice').textContent = storageAvailable ? text : `${text} 浏览器存档不可用，刷新可能丢失本次进度。`;
    noticeUntil = performance.now() + duration;
  }
  function journal() {
    byId('count').textContent = `${found.size} / ${stations.length}`;
    for (const site of stations) {
      const item = objectiveElements.get(site.id);
      const visited = found.has(site.id);
      item.classList.toggle('done', visited);
      item.textContent = `${visited ? '✓' : '○'} ${site.name}`;
    }
    island.setSignals(found, complete);
  }
  function region() {
    if (player.z > 20) return '旧渔港';
    if (player.z < -16) return '灯塔山脊';
    if (player.x < -10) return '松林';
    if (player.x > 12) return '岩岸';
    return '岛心岔路';
  }
  function vicinity() {
    const target = allSites.find(site => distance(site, player) < (site.id === tower.id ? 3.1 : 3.05));
    const label = complete ? '信号已恢复' : (found.size === stations.length ? '回灯塔提交' : region());
    if (byId('location').textContent !== label) byId('location').textContent = label;
    if (target === near) return;
    near = target;
    interactButton.disabled = !near;
    interactButton.firstChild.textContent = near ? `${near.name} · 交互 ` : '交互 ';
  }
  function interact() {
    if (!active || contextLost || paused || !near) return;
    syncProgress();
    if (near.id === tower.id) {
      if (complete) {
        notify('灯塔正在值守。你可以继续沿海岸巡查。');
      } else if (found.size < stations.length) {
        const missing = stations.filter(site => !found.has(site.id)).map(site => site.name);
        notify(`灯塔等待 ${missing.length} 笔潮位记录：${missing.join('、')}。`, 7200);
      } else {
        complete = true;
        dirty = true;
        save();
        journal();
        notify('巡潮完成 · 灯塔信号已恢复。第一道光扫过海面，你可以继续探索。', 12000);
        chime([523, 659, 784, 1047]);
      }
    } else if (found.has(near.id)) {
      notify(`${near.name}的读数已在记录簿中。`);
    } else {
      found.add(near.id);
      dirty = true;
      save();
      journal();
      const next = found.size === stations.length ? '沿山脊去灯塔提交。' : '可以前往任意未记录的地点。';
      notify(`${near.name}已记录。${near.log} ${next}`, 8800);
      chime([440, 660, 880]);
    }
  }
  interactButton.addEventListener('click', interact);

  function resetStick() {
    stick.id = null;
    stick.x = stick.y = 0;
    joystick.style.removeProperty('--stick-x');
    joystick.style.removeProperty('--stick-y');
  }
  function stopInput() {
    keys.clear();
    resetStick();
    lookPointer = null;
  }
  function open(dialog) {
    if (!active || paused) return;
    stopInput();
    if (dialog === map) drawMap();
    paused = dialog;
    dialog.showModal();
  }
  for (const dialog of [map, help]) {
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { paused = null; });
  }
  byId('open-map').addEventListener('click', () => open(map));
  byId('open-help').addEventListener('click', () => open(help));
  byId('return-harbor').addEventListener('click', () => {
    player = fresh();
    dirty = true;
    save();
    help.close();
    notify('已回到旧渔港。');
  });

  function drawMap() {
    const chart = byId('chart');
    const ctx = chart.getContext('2d');
    const scale = 3.38;
    const point = (x, z) => [240 + x * scale, 208 + z * scale];
    ctx.fillStyle = '#18383d';
    ctx.fillRect(0, 0, chart.width, chart.height);
    for (let ring = 1; ring >= 0; ring--) {
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const angle = i / 120 * Math.PI * 2;
        const r = coast(angle) + (ring ? .06 : -.045);
        ctx.lineTo(...point(Math.cos(angle) * r * 43, Math.sin(angle) * r * 54));
      }
      ctx.closePath();
      ctx.fillStyle = ring ? '#47716c' : '#62735b';
      ctx.fill();
      ctx.strokeStyle = '#a6aa90';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    for (const path of paths) {
      ctx.beginPath();
      path.forEach(([x, z]) => ctx.lineTo(...point(x, z)));
      ctx.strokeStyle = '#dfc798';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.font = '15px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f5e7bd';
    ctx.fillText('▲ 北', 24, 29);
    for (const site of allSites) {
      const [x, y] = point(site.x, site.z);
      const flag = site.id === tower.id;
      ctx.fillStyle = found.has(site.id) || flag && complete ? '#baf2cd' : '#f4c487';
      if (flag) ctx.fillRect(x - 6, y - 6, 12, 12);
      else {
        ctx.beginPath();
        ctx.arc(x, y, 5.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#223537';
      ctx.lineWidth = 4;
      ctx.strokeText(site.name, x + 10, y - 10);
      ctx.fillText(site.name, x + 10, y - 10);
    }
    ctx.save();
    ctx.translate(...point(player.x, player.z));
    ctx.rotate(-player.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.strokeStyle = '#142e32';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#e5fff6';
    ctx.fill();
    ctx.restore();
    const bearing = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
    const index = (Math.round(-player.yaw / (Math.PI / 4)) + 8) % 8;
    byId('chart-readout').textContent = `当前位置 · ${region()} · 面向${bearing[index]}（${Math.round(player.x)}, ${Math.round(player.z)}）`;
    const key = byId('chart-stations');
    key.replaceChildren(...allSites.map(site => {
      const li = document.createElement('li');
      const state = site.id === tower.id ? (complete ? '信号已恢复' : '等待交付') : (found.has(site.id) ? '已记录' : '待记录');
      li.textContent = `${site.name} · ${state}`;
      return li;
    }));
  }

  const motionKeys = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'];
  window.addEventListener('keydown', event => {
    if (!active || contextLost || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.code === 'KeyM' || event.code === 'KeyH') {
      if (event.repeat) return;
      const dialog = event.code === 'KeyM' ? map : help;
      if (paused === dialog) dialog.close();
      else open(dialog);
      return;
    }
    if (paused) return;
    if (motionKeys.includes(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    }
    if (event.code === 'KeyE' && !event.repeat) interact();
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', stopInput);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopInput(); save(); }
  });

  function look(dx, dy) {
    player.yaw = wrapYaw(player.yaw - dx);
    player.pitch = clamp(player.pitch - dy, -1.15, 1.08);
    dirty = true;
  }
  stage.addEventListener('pointerdown', event => {
    if (!active || contextLost || paused || lookPointer || event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    lookPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  stage.addEventListener('pointermove', event => {
    if (lookPointer?.id !== event.pointerId) return;
    const sensitivity = event.pointerType === 'touch' ? .006 : .004;
    look((event.clientX - lookPointer.x) * sensitivity, (event.clientY - lookPointer.y) * sensitivity);
    lookPointer.x = event.clientX;
    lookPointer.y = event.clientY;
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(eventName, event => {
      if (lookPointer?.id === event.pointerId) lookPointer = null;
    });
    joystick.addEventListener(eventName, event => {
      if (stick.id === event.pointerId) resetStick();
    });
  }
  function steer(event) {
    const rect = joystick.getBoundingClientRect();
    const radius = rect.width * .36;
    const x = (event.clientX - rect.left - rect.width / 2) / radius;
    const y = (event.clientY - rect.top - rect.height / 2) / radius;
    const limit = Math.max(1, Math.hypot(x,y));
    stick.x = x / limit;
    stick.y = y / limit;
    joystick.style.setProperty('--stick-x', `${stick.x * radius}px`);
    joystick.style.setProperty('--stick-y', `${stick.y * radius}px`);
  }
  joystick.addEventListener('pointerdown', event => {
    if (!active || contextLost || paused || stick.id !== null || event.button !== 0) return;
    stick.id = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    steer(event);
  });
  joystick.addEventListener('pointermove', event => {
    if (stick.id === event.pointerId) steer(event);
  });

  function chime(notes, strength = .09) {
    if (!audioOn || !audio) return;
    for (const [i, note] of notes.entries()) {
      const time = audio.context.currentTime + i * .105;
      const osc = audio.context.createOscillator();
      const gain = audio.context.createGain();
      osc.type = 'sine';
      osc.frequency.value = note;
      gain.gain.setValueAtTime(.001, time);
      gain.gain.exponentialRampToValueAtTime(strength, time + .035);
      gain.gain.exponentialRampToValueAtTime(.001, time + .4);
      osc.connect(gain).connect(audio.context.destination);
      osc.start(time);
      osc.stop(time + .42);
    }
  }
  soundButton.addEventListener('click', async () => {
    if (!audio) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) { notify('当前浏览器不支持环境音。'); return; }
      try {
        const context = new Audio();
        const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
        const samples = buffer.getChannelData(0);
        let noise = 0;
        for (let i = 0; i < samples.length; i++) {
          noise = .78 * noise + .22 * (Math.random() * 2 - 1);
          samples[i] = noise * Math.sin(Math.PI * i / samples.length) ** .14;
        }
        const surf = context.createBufferSource();
        surf.buffer = buffer;
        surf.loop = true;
        const wet = context.createBiquadFilter();
        wet.type = 'lowpass';
        wet.frequency.value = 375;
        const gain = context.createGain();
        gain.gain.value = 0;
        surf.connect(wet).connect(gain).connect(context.destination);
        surf.start();
        audio = { context, gain };
      } catch { notify('环境音暂时无法启动。'); return; }
    }
    try { await audio.context.resume(); }
    catch { notify('环境音暂时无法启动。'); return; }
    audioOn = !audioOn;
    soundButton.setAttribute('aria-pressed', String(audioOn));
    soundButton.textContent = audioOn ? '声音开' : '声音关';
    audio.gain.gain.setTargetAtTime(audioOn ? .18 : 0, audio.context.currentTime, .17);
  });

  function move(dt) {
    const turn = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    if (turn) look(turn * dt * 1.75, 0);
    const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown')) - stick.y;
    const side = Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + stick.x;
    if (Math.abs(forward) + Math.abs(side) < .035) return;
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 8.1 : 5.6;
    const step = dt * speed / Math.max(1, Math.hypot(forward, side));
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const dx = (side * cos - forward * sin) * step;
    const dz = (-forward * cos - side * sin) * step;
    const { x, z } = player;
    if (island.canWalk(player.x + dx, player.z)) player.x += dx;
    if (island.canWalk(player.x, player.z + dz)) player.z += dz;
    if (x !== player.x || z !== player.z) {
      dirty = true;
      sinceStep += dt * speed;
    }
  }
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.20 : 1.55));
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.fov = active ? (camera.aspect < .8 ? 69 : 58) : (camera.aspect < .8 ? 63 : 47);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  function overview() {
    if (camera.aspect < .8) {
      camera.position.set(47, 33, 78);
      camera.lookAt(0, 6, -8);
    } else {
      camera.position.set(59, 31, 74);
      camera.lookAt(-9, 6, -9);
    }
  }
  start.addEventListener('click', () => {
    active = true;
    landing.hidden = true;
    hud.hidden = false;
    journal();
    vicinity();
    resize();
    if (!storageAvailable) notify('存档不可用，仍可在当前页面完成巡潮。');
    else if (complete) notify('灯塔信号仍亮着。欢迎回来。');
    else if (saved) notify('已恢复上次巡潮的进度与位置。');
    else notify('沿浅色步道探索。用地图查找三台记录器与灯塔。');
  });
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    stopInput();
    start.disabled = true;
    if (active) notify('图形连接已中断，正在等待恢复。', 15000);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    start.disabled = false;
    last = performance.now();
    for (const light of scene.children) if (light.isDirectionalLight) light.shadow.needsUpdate = true;
    if (active) notify('图形已恢复，可以继续巡潮。');
  });
  function frame(now) {
    if (contextLost) {
      requestAnimationFrame(frame);
      return;
    }
    const dt = Math.max(0, Math.min((now - last) / 1000, .055));
    last = now;
    elapsed += dt;
    if (active) {
      if (!paused && !document.hidden) move(dt);
      const bob = reduced.matches ? 0 : .04 * Math.sin(sinceStep * 5);
      camera.position.set(player.x, height(player.x, player.z) + 1.66 + bob, player.z);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      vicinity();
      if (noticeUntil && now > noticeUntil) {
        byId('notice').textContent = '';
        noticeUntil = 0;
      }
      if (now > nextSave) { save(); nextSave = now + 900; }
      if (audioOn) audio.gain.gain.setTargetAtTime(.09 + .06 * Math.sin(elapsed * .75) + .08 * clamp((Math.hypot(player.x, player.z) - 24) / 27, 0, 1), audio.context.currentTime, .3);
    } else overview();
    island.animate(elapsed, reduced.matches);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  resize();
  island.setSignals(found, complete);
  overview();
  renderer.render(scene, camera);
  start.textContent = saved ? '继续巡潮' : '走进海岛';
  start.disabled = false;
  requestAnimationFrame(frame);
}
