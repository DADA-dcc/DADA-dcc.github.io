// The compiled input handler listens on window. Keep the browser's Tab focus
// order in the menus and forward Tab to the scoreboard during a match.
const start = document.getElementById('start');
const result = document.getElementById('result');
const maps = document.getElementById('map-pick');
const playing = () => start.style.display === 'none' && result.style.display === 'none';
document.addEventListener('keydown', event => {
  if (event.key === 'Tab' && !playing()) event.stopPropagation();
});
function syncMaps() {
  for (const button of maps.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.classList.contains('on')));
  }
}
maps.addEventListener('click', syncMaps);
syncMaps();

function syncPanels() {
  const active = playing();
  document.body.classList.toggle('arena-active', active);
  if (!active && result.style.display !== 'none') document.getElementById('btn-again').focus();
}
const panels = new MutationObserver(syncPanels);
for (const panel of [start, result]) panels.observe(panel, { attributes: true, attributeFilter: ['style'] });
syncPanels();

if (matchMedia('(pointer:coarse)').matches) installTouchControls();

function installTouchControls() {
  const canvas = document.getElementById('game');
  const stick = document.getElementById('az-joy');
  const knob = document.getElementById('az-knob');
  const fire = document.getElementById('az-shoot');
  const help = document.getElementById('az-hint');
  const keys = new Set();
  let movement = null;
  let firing = null;
  let aiming = null;
  let helpTimer;

  function setKey(code, down) {
    if (keys.has(code) === down) return;
    if (down) keys.add(code);
    else keys.delete(code);
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
  }
  function move(event) {
    if (event.pointerId !== movement) return;
    const rect = stick.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width / 2;
    const dy = event.clientY - rect.top - rect.height / 2;
    const radius = Math.max(1, rect.width / 2 - knob.offsetWidth / 2);
    const scale = Math.max(radius, Math.hypot(dx, dy));
    const x = dx / scale, y = dy / scale;
    knob.style.transform = 'translate(' + x * radius + 'px,' + y * radius + 'px)';
    setKey('KeyW', y < -0.35);
    setKey('KeyS', y > 0.35);
    setKey('KeyA', x < -0.35);
    setKey('KeyD', x > 0.35);
  }
  function releaseMovement() {
    movement = null;
    knob.style.transform = '';
    for (const code of keys) setKey(code, false);
  }
  function releaseFire() {
    if (firing === null) return;
    firing = null;
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
  }
  function reset() {
    aiming = null;
    releaseMovement();
    releaseFire();
  }
  function aim(event) {
    if (event.pointerId !== aiming) return;
    canvas.dispatchEvent(new MouseEvent('mousemove', {
      clientX: event.clientX, clientY: event.clientY, bubbles: true,
    }));
  }
  stick.addEventListener('pointerdown', event => {
    if (!playing() || movement !== null) return;
    event.preventDefault();
    movement = event.pointerId;
    stick.setPointerCapture(movement);
    move(event);
  });
  stick.addEventListener('pointermove', move);
  fire.addEventListener('pointerdown', event => {
    if (!playing() || firing !== null) return;
    event.preventDefault();
    firing = event.pointerId;
    fire.setPointerCapture(firing);
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
  });
  fire.addEventListener('keydown', event => {
    if (!playing() || firing !== null || !['Space', 'Enter'].includes(event.code)) return;
    firing = 'keyboard';
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
  });
  fire.addEventListener('keyup', event => {
    if (firing === 'keyboard' && ['Space', 'Enter'].includes(event.code)) releaseFire();
  });
  fire.addEventListener('blur', releaseFire);
  canvas.addEventListener('pointerdown', event => {
    if (!playing() || event.pointerType === 'mouse' || aiming !== null || event.clientX < innerWidth * 0.38) return;
    event.preventDefault();
    aiming = event.pointerId;
    canvas.setPointerCapture(aiming);
    aim(event);
  });
  canvas.addEventListener('pointermove', aim);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(type, event => { if (event.pointerId === movement) releaseMovement(); });
    fire.addEventListener(type, event => { if (event.pointerId === firing) releaseFire(); });
    canvas.addEventListener(type, event => { if (event.pointerId === aiming) aiming = null; });
  }
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  function onPanelChange() {
    if (!playing()) reset();
    else if (!helpTimer) helpTimer = setTimeout(() => { help.hidden = true; }, 6000);
  }
  const observer = new MutationObserver(onPanelChange);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  onPanelChange();
}
