/* ============================================================================
 * outer.js — 3D 游乐园外围扩展区
 * ----------------------------------------------------------------------------
 * 园区半径从 34 扩到 52，在过山车环线之外新增：
 *   1. 云霄塔 · 跳楼机   (-40, -16)  可乘坐，32 米，含自由落体与回弹
 *   2. 星光市集          r≈39 的东侧弧线，14 个摊位
 *   3. 镜面迷宫          (38, -20)   螺旋墙体 + 霓虹描边
 *   4. 外围氛围          边界灯柱 / 长椅 / 花坛
 *
 * 性能策略：重复道具一律 InstancedMesh，整个扩展区固定约 11 次 draw call，
 * 不随数量增长；只有跳楼塔本体是独立网格。
 * ==========================================================================*/

import * as THREE from 'three';

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler();
const _col = new THREE.Color();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export function createOuterDistrict(ctx) {
  const { scene, neon, gold, goldDark, addMarker, registerRide } = ctx;

  const group = new THREE.Group();
  group.name = 'outer-district';
  scene.add(group);

  const UP = new THREE.Vector3(0, 1, 0);
  function beam(a, b, r, mat, seg) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 8), mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(UP, dir.normalize());
    return m;
  }

  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2340, metalness: 0.78, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1428, metalness: 0.5, roughness: 0.55 });

  /* ========================================================================
   * 1. 云霄塔 · 跳楼机
   * ======================================================================*/
  const TOW_X = -40, TOW_Z = -16, TOW_H = 32;
  const tower = new THREE.Group();
  tower.position.set(TOW_X, 0, TOW_Z);
  group.add(tower);

  const towBase = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.0, 0.55, 8), steel);
  towBase.position.y = 0.27; towBase.receiveShadow = true; tower.add(towBase);
  const towBaseN = new THREE.Mesh(new THREE.TorusGeometry(3.62, 0.06, 8, 64), neon(0xffb03a));
  towBaseN.rotation.x = Math.PI / 2; towBaseN.position.y = 0.58; tower.add(towBaseN);

  const legR = 1.9;
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    tower.add(beam(
      new THREE.Vector3(Math.cos(a) * legR, 0.5, Math.sin(a) * legR),
      new THREE.Vector3(Math.cos(a) * 0.7, TOW_H, Math.sin(a) * 0.7),
      0.2, steel, 8
    ));
    // 竖向灯带：让 32 米的塔在远景里也立得住
    tower.add(beam(
      new THREE.Vector3(Math.cos(a) * legR * 1.06, 0.6, Math.sin(a) * legR * 1.06),
      new THREE.Vector3(Math.cos(a) * 0.74, TOW_H - 0.4, Math.sin(a) * 0.74),
      0.06, neon(0xffd27a), 6
    ));
  }
  for (let i = 1; i <= 5; i++) {
    const y = 0.5 + (TOW_H - 0.5) * i / 5;
    const r = legR + (0.7 - legR) * (i / 5);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.055, 6, 32), neon(i % 2 ? 0xffb03a : 0xff5bb0));
    ring.rotation.x = Math.PI / 2; ring.position.y = y; tower.add(ring);
  }
  const towCap = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.2, 8), gold);
  towCap.position.y = TOW_H + 1.1; tower.add(towCap);
  const towBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), neon(0xff5bb0));
  towBeacon.position.y = TOW_H + 2.5; tower.add(towBeacon);
  const towBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.05, TOW_H, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  towBeam.position.y = TOW_H / 2; tower.add(towBeam);

  // 轿厢（座位用实例化，8 座 + 8 靠背 = 2 次调用）
  const carr = new THREE.Group();
  tower.add(carr);
  const carrRing = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.1, 8, 36), gold);
  carrRing.rotation.x = Math.PI / 2; carr.add(carrRing);
  const carrRingN = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.05, 8, 40), neon(0xffb03a));
  carrRingN.rotation.x = Math.PI / 2; carrRingN.position.y = 0.16; carr.add(carrRingN);
  const carrFloor = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.12, 28), steel);
  carr.add(carrFloor);

  const seatMat = new THREE.MeshStandardMaterial({ color: 0xff3fa4, metalness: 0.5, roughness: 0.35, emissive: 0x551133, emissiveIntensity: 0.55 });
  const tSeats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.44, 0.1, 0.44), seatMat, 8);
  const tBacks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.44, 0.55, 0.08), seatMat, 8);
  tSeats.frustumCulled = false; tBacks.frustumCulled = false;
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    _e.set(0, -a, 0); _q.setFromEuler(_e);
    _p.set(Math.cos(a) * 1.8, 0.14, Math.sin(a) * 1.8); _m4.compose(_p, _q, _s); tSeats.setMatrixAt(i, _m4);
    _p.set(Math.cos(a) * 2.0, 0.4, Math.sin(a) * 2.0); _m4.compose(_p, _q, _s); tBacks.setMatrixAt(i, _m4);
  }
  tSeats.instanceMatrix.needsUpdate = true; tBacks.instanceMatrix.needsUpdate = true;
  carr.add(tSeats, tBacks);

  // 升降曲线：4.5s 爬升 → 2s 悬停 → 0.8s 自由落体 → 1.5s 回弹 → 收尾
  const CYCLE = 12;
  function smooth(x) { return x * x * (3 - 2 * x); }
  function dropY(t) {
    const p = t % CYCLE;
    if (p < 4.5) return 2 + 26 * smooth(p / 4.5);
    if (p < 6.5) return 28;
    if (p < 7.3) { const k = (p - 6.5) / 0.8; return 28 - 24.5 * k * k; }
    if (p < 8.8) { const k = (p - 7.3) / 1.5; return 3.5 + 5.5 * Math.sin(k * Math.PI) * Math.exp(-k * 1.8); }
    return 3.5;
  }

  /* ========================================================================
   * 2. 星光市集：东侧弧线摊位
   * ======================================================================*/
  const STALL_N = 24;
  const stallBaseGeo = new THREE.BoxGeometry(1.6, 0.95, 1.6);
  const stallRoofGeo = new THREE.ConeGeometry(1.7, 0.9, 4);
  // 柜体提亮：夜场里纯深色会让顶棚看起来悬空
  const stalls = new THREE.InstancedMesh(stallBaseGeo,
    new THREE.MeshStandardMaterial({ color: 0x4a3d6e, metalness: 0.3, roughness: 0.6, emissive: 0x2a1e4a, emissiveIntensity: 1.25 }), STALL_N);
  // 顶棚用 Basic + 双面，避免从下往上看时被背面剔除成"空心三角"
  const stallRoofs = new THREE.InstancedMesh(stallRoofGeo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), STALL_N);
  stalls.frustumCulled = false; stallRoofs.frustumCulled = false;

  const stallCols = [0xff5bb0, 0x66e6ff, 0xffd27a, 0x9a7bff, 0x7cffb2, 0xff8a3d];
  const stallPos = [];
  for (let i = 0; i < STALL_N; i++) {
    const a = THREE.MathUtils.degToRad(10 + i * (86 / (STALL_N - 1)));
    const r = 39 + Math.sin(i * 1.7) * 1.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    stallPos.push([x, z, a]);

    _p.set(x, 0.48, z); _e.set(0, -a + Math.PI / 2, 0); _q.setFromEuler(_e);
    _m4.compose(_p, _q, _s); stalls.setMatrixAt(i, _m4);

    _p.set(x, 1.36, z); _e.set(0, -a + Math.PI / 4, 0); _q.setFromEuler(_e);
    _m4.compose(_p, _q, _s); stallRoofs.setMatrixAt(i, _m4);
    _col.setHex(stallCols[i % stallCols.length]);
    stallRoofs.setColorAt(i, _col);
  }
  stalls.instanceMatrix.needsUpdate = true;
  stallRoofs.instanceMatrix.needsUpdate = true;
  if (stallRoofs.instanceColor) stallRoofs.instanceColor.needsUpdate = true;
  stalls.receiveShadow = true;
  group.add(stalls, stallRoofs);

  // 摊位顶灯：14 盏实例化，逐帧按相位呼吸
  const mLampGeo = new THREE.SphereGeometry(0.1, 8, 8);
  const marketLamps = new THREE.InstancedMesh(mLampGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), STALL_N);
  marketLamps.frustumCulled = false;
  for (let i = 0; i < STALL_N; i++) {
    const sp = stallPos[i];
    _p.set(sp[0], 1.95, sp[1]); _q.identity(); _s.set(1, 1, 1);
    _m4.compose(_p, _q, _s); marketLamps.setMatrixAt(i, _m4);
    _col.setHex(stallCols[i % stallCols.length]);
    marketLamps.setColorAt(i, _col);
  }
  marketLamps.instanceMatrix.needsUpdate = true;
  if (marketLamps.instanceColor) marketLamps.instanceColor.needsUpdate = true;
  group.add(marketLamps);

  /* ========================================================================
   * 3. 镜面迷宫：螺旋墙段（横竖混排）+ 霓虹描边
   * ======================================================================*/
  const MAZE_X = 38, MAZE_Z = -20, WALL_H = 2.4;
  const maze = new THREE.Group();
  maze.position.set(MAZE_X, 0, MAZE_Z);
  group.add(maze);

  // [x1, z1, x2, z2] —— 螺旋，入口留在 (-6,-6) → (-6,-3) 这一段
  const SEGS = [
    [-6, -6, 6, -6],
    [6, -6, 6, 6],
    [6, 6, -6, 6],
    [-6, 6, -6, -3],
    [-6, -3, 3, -3],
    [3, -3, 3, 3],
    [3, 3, -3, 3],
    [-3, 3, -3, 0],
    [-3, 0, 0, 0]
  ];

  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x9fd0ea, metalness: 0.55, roughness: 0.12,
    transparent: true, opacity: 0.34, side: THREE.DoubleSide,
    emissive: 0x0d2b3d, emissiveIntensity: 0.8, depthWrite: false
  });
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1, WALL_H, 0.12), panelMat, SEGS.length);
  panels.frustumCulled = false;
  panels.renderOrder = 1;

  // 所有墙段共用一组描边线段 → 1 次 draw call
  const edgePts = [];
  SEGS.forEach(function (sg, i) {
    const dx = sg[2] - sg[0], dz = sg[3] - sg[1];
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dz, dx);

    _p.set((sg[0] + sg[2]) / 2, WALL_H / 2, (sg[1] + sg[3]) / 2);
    _e.set(0, -ang, 0); _q.setFromEuler(_e);
    _s.set(len, 1, 1);
    _m4.compose(_p, _q, _s); panels.setMatrixAt(i, _m4);

    // 上下两条横线
    const nx = Math.cos(ang), nz = Math.sin(ang);
    [0.02, WALL_H].forEach(function (y) {
      edgePts.push(sg[0], y, sg[1], sg[2], y, sg[3]);
    });
    // 两端竖线
    edgePts.push(sg[0], 0.02, sg[1], sg[0], WALL_H, sg[1]);
    edgePts.push(sg[2], 0.02, sg[3], sg[2], WALL_H, sg[3]);
    void nx; void nz;
  });
  panels.instanceMatrix.needsUpdate = true;
  _s.set(1, 1, 1);
  maze.add(panels);

  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePts, 3));
  const edgeLines = new THREE.LineSegments(edgeGeo,
    new THREE.LineBasicMaterial({ color: 0x9df2ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
  maze.add(edgeLines);

  const mazeFloor = new THREE.Mesh(new THREE.CylinderGeometry(8.0, 8.2, 0.16, 32), dark);
  mazeFloor.position.y = 0.08; mazeFloor.receiveShadow = true; maze.add(mazeFloor);
  const mazeRing = new THREE.Mesh(new THREE.TorusGeometry(8.1, 0.05, 8, 64), neon(0x66e6ff));
  mazeRing.rotation.x = Math.PI / 2; mazeRing.position.y = 0.18; maze.add(mazeRing);

  /* ========================================================================
   * 4. 外围氛围：灯柱 / 长椅 / 花坛（全部实例化）
   * ======================================================================*/
  const PERIM_R = 50;
  const LAMP_N = 20;
  const lampPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 3.2, 8), dark, LAMP_N);
  const lampBulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }), LAMP_N);
  lampPoles.frustumCulled = false; lampBulbs.frustumCulled = false;
  const lampCols = [0xff5bb0, 0x33e0ff, 0xffd27a, 0x9a7bff];
  for (let i = 0; i < LAMP_N; i++) {
    const a = i / LAMP_N * Math.PI * 2;
    const x = Math.cos(a) * PERIM_R, z = Math.sin(a) * PERIM_R;
    _q.identity(); _s.set(1, 1, 1);
    _p.set(x, 1.6, z); _m4.compose(_p, _q, _s); lampPoles.setMatrixAt(i, _m4);
    _p.set(x, 3.3, z); _m4.compose(_p, _q, _s); lampBulbs.setMatrixAt(i, _m4);
    _col.setHex(lampCols[i % lampCols.length]);
    lampBulbs.setColorAt(i, _col);
  }
  lampPoles.instanceMatrix.needsUpdate = true;
  lampBulbs.instanceMatrix.needsUpdate = true;
  if (lampBulbs.instanceColor) lampBulbs.instanceColor.needsUpdate = true;
  group.add(lampPoles, lampBulbs);

  // 灯笼串：相邻灯柱之间拉悬链线，把 50 米外环在视觉上串成一条街
  const STRING_N = LAMP_N, PER_STRING = 7;
  const lanterns = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff }), STRING_N * PER_STRING);
  lanterns.frustumCulled = false;
  let li = 0;
  for (let i = 0; i < STRING_N; i++) {
    const a0 = i / STRING_N * Math.PI * 2, a1 = (i + 1) / STRING_N * Math.PI * 2;
    const p0 = new THREE.Vector3(Math.cos(a0) * PERIM_R, 3.3, Math.sin(a0) * PERIM_R);
    const p1 = new THREE.Vector3(Math.cos(a1) * PERIM_R, 3.3, Math.sin(a1) * PERIM_R);
    for (let k = 0; k < PER_STRING; k++) {
      const s01 = (k + 1) / (PER_STRING + 1);
      _p.lerpVectors(p0, p1, s01);
      _p.y -= Math.sin(s01 * Math.PI) * 1.15;     // 下垂
      _q.identity(); _s.set(1, 1, 1);
      _m4.compose(_p, _q, _s); lanterns.setMatrixAt(li, _m4);
      _col.setHex(lampCols[(i + k) % lampCols.length]);
      lanterns.setColorAt(li, _col);
      li++;
    }
  }
  lanterns.instanceMatrix.needsUpdate = true;
  if (lanterns.instanceColor) lanterns.instanceColor.needsUpdate = true;
  group.add(lanterns);

  const BENCH_N = 16;
  const benchSeats = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.1, 0.5), dark, BENCH_N);
  const benchBacks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.45, 0.08), dark, BENCH_N);
  benchSeats.frustumCulled = false; benchBacks.frustumCulled = false;
  for (let i = 0; i < BENCH_N; i++) {
    const a = (i + 0.5) / BENCH_N * Math.PI * 2;
    const r = 45.5;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    _e.set(0, -a + Math.PI / 2, 0); _q.setFromEuler(_e); _s.set(1, 1, 1);
    _p.set(x, 0.55, z); _m4.compose(_p, _q, _s); benchSeats.setMatrixAt(i, _m4);
    _p.set(x - Math.cos(a) * 0.22, 0.82, z - Math.sin(a) * 0.22);
    _m4.compose(_p, _q, _s); benchBacks.setMatrixAt(i, _m4);
  }
  benchSeats.instanceMatrix.needsUpdate = true;
  benchBacks.instanceMatrix.needsUpdate = true;
  group.add(benchSeats, benchBacks);

  const BED_N = 12;
  const bedBases = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 1.0, 0.4, 12), steel, BED_N);
  const bedTops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.85, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x7cffb2, emissive: 0x1a4a2a, emissiveIntensity: 0.6, roughness: 0.6 }), BED_N);
  bedBases.frustumCulled = false; bedTops.frustumCulled = false;
  for (let i = 0; i < BED_N; i++) {
    const a = (i + 0.5) / BED_N * Math.PI * 2 + 0.26;
    const r = 43;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    _q.identity();
    _p.set(x, 0.2, z); _s.set(1, 1, 1); _m4.compose(_p, _q, _s); bedBases.setMatrixAt(i, _m4);
    _p.set(x, 0.5, z); _s.set(1, 0.55, 1); _m4.compose(_p, _q, _s); bedTops.setMatrixAt(i, _m4);
  }
  _s.set(1, 1, 1);
  bedBases.instanceMatrix.needsUpdate = true;
  bedTops.instanceMatrix.needsUpdate = true;
  group.add(bedBases, bedTops);

  /* ========================================================================
   * 注册项目
   * ======================================================================*/
  const rTower = {
    key: 'tower', name: '云霄塔', emoji: '🗼',
    pos: new THREE.Vector3(TOW_X, 0, TOW_Z), zone: 7.0,
    cam: function (t) {
      const y = dropY(t);
      const a = t * 0.25;
      // 坐在座位上、略高于靠背：不能放在轿厢中心，否则被自己的座椅和立柱挡住
      _v1.set(TOW_X + Math.cos(a) * 2.45, y + 0.85, TOW_Z + Math.sin(a) * 2.45);
      // 高处俯视园区，落地后视线放平
      _v2.set(0, y > 12 ? 3 : y * 0.5, -6);
      return { pos: _v1, target: _v2 };
    }
  };
  registerRide(rTower);
  addMarker(TOW_X, TOW_Z, 0xffb03a);

  /* ========================================================================
   * 每帧
   * ======================================================================*/
  function update(t, dt) {
    carr.position.y = dropY(t);
    towBeacon.scale.setScalar(0.85 + (0.5 + 0.5 * Math.sin(t * 3.2)) * 0.35);

    // 市集顶灯呼吸（14 个实例，改矩阵开销可忽略）
    for (let i = 0; i < STALL_N; i++) {
      const sp = stallPos[i];
      const k = 0.8 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.4 + i * 0.7));
      _p.set(sp[0], 1.95, sp[1]); _q.identity(); _s.set(k, k, k);
      _m4.compose(_p, _q, _s); marketLamps.setMatrixAt(i, _m4);
    }
    marketLamps.instanceMatrix.needsUpdate = true;
    _s.set(1, 1, 1);

    panelMat.emissiveIntensity = 0.65 + 0.2 * Math.sin(t * 0.9);
  }

  return { update, rides: [rTower], group, dropY };
}
