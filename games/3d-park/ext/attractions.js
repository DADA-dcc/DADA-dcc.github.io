/* ============================================================================
 * attractions.js — 3D 游乐园扩建模块
 * ----------------------------------------------------------------------------
 * 新增三个项目：
 *   1. 风暴之锤 · 大摆锤   (-13, 8)  可乘坐
 *   2. 星环秋千 · 旋转飞椅 (13, 8)   可乘坐
 *   3. 极光穹顶 · 高斯泼溅  (0, -17) 可乘坐（升空环视泼溅星云）
 * 另加：园区入口「星门」拱架（可由 Blender 导出的 arch.json 替换）
 *
 * 所有新增几何默认走 InstancedMesh / 单网格，避免像原场景那样一个装饰一个 draw call。
 * ==========================================================================*/

import * as THREE from 'three';
import { createSplatCloud, generateAurora } from './splat.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

export function createAttractions(ctx) {
  const {
    scene, renderer, camera,
    neon, gold, goldDark,
    addMarker, registerRide
  } = ctx;

  const group = new THREE.Group();
  group.name = 'attractions';
  scene.add(group);

  /* 两点之间的圆柱（结构梁） */
  const UP = new THREE.Vector3(0, 1, 0);
  function beam(a, b, r, mat, seg) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 8), mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(UP, dir.normalize());
    m.castShadow = true;
    return m;
  }

  /* ========================================================================
   * 1. 风暴之锤 · 大摆锤
   * ======================================================================*/
  const PEN_X = -13, PEN_Z = 8, PEN_TOP = 8.4, PEN_ARM = 6.2;
  const pend = new THREE.Group();
  pend.position.set(PEN_X, 0, PEN_Z);
  group.add(pend);

  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2340, metalness: 0.75, roughness: 0.32 });
  const penNeonMat = neon(0xff6b3d);

  // 四条 A 形支腿
  const legR = 2.9;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
    pend.add(beam(
      new THREE.Vector3(s[0] * legR, 0, s[1] * legR),
      new THREE.Vector3(s[0] * 0.42, PEN_TOP, s[1] * 0.42),
      0.13, steel
    ));
  });
  // 顶部横梁
  pend.add(beam(new THREE.Vector3(-0.75, PEN_TOP, 0), new THREE.Vector3(0.75, PEN_TOP, 0), 0.16, gold));
  // 底座环
  const penBase = new THREE.Mesh(new THREE.TorusGeometry(legR + 0.35, 0.055, 8, 56), penNeonMat);
  penBase.rotation.x = Math.PI / 2; penBase.position.y = 0.04; pend.add(penBase);

  // 摆动体
  const penPivot = new THREE.Group();
  penPivot.position.y = PEN_TOP;
  pend.add(penPivot);

  const armMat = new THREE.MeshStandardMaterial({ color: 0xffb03a, metalness: 0.7, roughness: 0.28, emissive: 0x3a1c00, emissiveIntensity: 0.4 });
  // 双臂
  [-0.32, 0.32].forEach(function (z) {
    penPivot.add(beam(new THREE.Vector3(0, 0, z), new THREE.Vector3(0, -PEN_ARM, z), 0.085, armMat, 10));
  });
  const penHub = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), gold);
  penPivot.add(penHub);

  // 吊舱：环形座舱 + 8 个座位
  const gond = new THREE.Group();
  gond.position.y = -PEN_ARM;
  penPivot.add(gond);
  const gRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.09, 10, 44), gold);
  gRing.rotation.x = Math.PI / 2; gond.add(gRing);
  const gRingN = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.045, 8, 48), neon(0xff6b3d));
  gRingN.rotation.x = Math.PI / 2; gRingN.position.y = 0.12; gond.add(gRingN);
  const gFloor = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.1, 32), steel);
  gond.add(gFloor);

  const seatMat = new THREE.MeshStandardMaterial({ color: 0xff3fa4, metalness: 0.5, roughness: 0.35, emissive: 0x551133, emissiveIntensity: 0.5 });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.42), seatMat);
    seat.position.set(Math.cos(a) * 1.25, 0.12, Math.sin(a) * 1.25);
    seat.rotation.y = -a;
    gond.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.07), seatMat);
    back.position.set(Math.cos(a) * 1.45, 0.36, Math.sin(a) * 1.45);
    back.rotation.y = -a;
    gond.add(back);
  }

  const PEN_A = 1.55, PEN_W = 0.86;     // 摆幅 / 角频率
  function penTheta(t) { return PEN_A * Math.sin(PEN_W * t); }

  /* ========================================================================
   * 2. 星环秋千 · 旋转飞椅
   * ======================================================================*/
  const SW_X = 13, SW_Z = 8, SW_H = 9.0;
  const swing = new THREE.Group();
  swing.position.set(SW_X, 0, SW_Z);
  group.add(swing);

  const swCol = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, SW_H, 18), steel);
  swCol.position.y = SW_H / 2; swCol.castShadow = true; swing.add(swCol);
  const swColN = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, SW_H * 0.9, 18, 1, true), neon(0x7cffb2));
  swColN.position.y = SW_H / 2; swColN.material.transparent = true; swColN.material.opacity = 0.35; swing.add(swColN);
  const swBase = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.28, 32), steel);
  swBase.position.y = 0.14; swBase.receiveShadow = true; swing.add(swBase);
  const swBaseN = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.05, 8, 48), neon(0x7cffb2));
  swBaseN.rotation.x = Math.PI / 2; swBaseN.position.y = 0.3; swing.add(swBaseN);

  const swTop = new THREE.Group();
  swTop.position.y = SW_H;
  swing.add(swTop);
  const swDisc = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.2, 0.3, 32), goldDark);
  swDisc.castShadow = true; swTop.add(swDisc);
  const swCanopy = new THREE.Mesh(new THREE.ConeGeometry(3.35, 1.5, 32, 1, true), gold);
  swCanopy.position.y = 0.85; swTop.add(swCanopy);
  const swCanopyN = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.05, 8, 64), neon(0x7cffb2));
  swCanopyN.rotation.x = Math.PI / 2; swCanopyN.position.y = 0.12; swTop.add(swCanopyN);
  const swFinial = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 14), neon(0xfff1a8));
  swFinial.position.y = 1.72; swTop.add(swFinial);

  const CH_N = 10, CH_R = 3.0, CH_LEN = 4.3, CH_TILT = 0.52;
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x66e6ff, metalness: 0.45, roughness: 0.35, emissive: 0x0a3344, emissiveIntensity: 0.5 });
  const chainMat = new THREE.MeshStandardMaterial({ color: 0xc9b07a, metalness: 0.9, roughness: 0.35 });
  const chairs = [];
  for (let i = 0; i < CH_N; i++) {
    const a = i / CH_N * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * CH_R, 0.1, Math.sin(a) * CH_R);
    pivot.rotation.y = -a;
    swTop.add(pivot);

    // 链条：向外倾斜
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, CH_LEN, 6), chainMat);
    chain.position.set(Math.sin(CH_TILT) * CH_LEN / 2, -Math.cos(CH_TILT) * CH_LEN / 2, 0);
    chain.rotation.z = CH_TILT;
    pivot.add(chain);

    const seat = new THREE.Group();
    seat.position.set(Math.sin(CH_TILT) * CH_LEN, -Math.cos(CH_TILT) * CH_LEN, 0);
    seat.rotation.z = CH_TILT * 0.55;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.55), chairMat);
    seat.add(pad);
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 0.08), chairMat);
    bk.position.set(-0.26, 0.3, 0); bk.rotation.y = Math.PI / 2; seat.add(bk);
    pivot.add(seat);
    chairs.push({ pivot, seat, phase: a });
  }

  const SW_W = 0.55;
  function swAngle(t) { return SW_W * t; }

  /* ========================================================================
   * 3. 极光穹顶 · 高斯泼溅
   * ======================================================================*/
  const AUR_X = 0, AUR_Z = -17;

  // 泼溅星云本体（一个 draw call）
  const splatData = generateAurora({ count: 11000, radius: 86, baseY: 4 });
  const aurora = createSplatCloud(splatData, { additive: true, radiusScale: 1.0 });
  aurora.name = 'aurora-splat';
  scene.add(aurora);

  // 地面基座：低台 + 悬浮水晶 + 光环
  const ped = new THREE.Group();
  ped.position.set(AUR_X, 0, AUR_Z);
  group.add(ped);
  const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 0.3, 32), steel);
  pedBase.position.y = 0.15; pedBase.receiveShadow = true; ped.add(pedBase);
  const pedRing = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.05, 8, 56), neon(0x49e6ff));
  pedRing.rotation.x = Math.PI / 2; pedRing.position.y = 0.32; ped.add(pedRing);
  const pedRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.03, 8, 48), neon(0xa06bff));
  pedRing2.rotation.x = Math.PI / 2; pedRing2.position.y = 0.34; ped.add(pedRing2);
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55, 0),
    new THREE.MeshPhysicalMaterial({ color: 0x9fe8ff, metalness: 0.1, roughness: 0.05, transmission: 0.85, thickness: 0.5, emissive: 0x1a5f8a, emissiveIntensity: 0.9, transparent: true })
  );
  crystal.position.y = 1.5; crystal.castShadow = false; ped.add(crystal);
  const crystalGlow = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 14), new THREE.MeshBasicMaterial({ color: 0x49e6ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
  crystalGlow.position.y = 1.5; ped.add(crystalGlow);

  /* ========================================================================
   * 4. 入口星门（可用 Blender 导出的 arch.json 替换）
   * ======================================================================*/
  const gate = new THREE.Group();
  gate.position.set(0, 0, 21);
  group.add(gate);

  const gateProcedural = new THREE.Group();
  gate.add(gateProcedural);
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x241a3f, metalness: 0.72, roughness: 0.3 });
  const GATE_W = 2.8, GATE_H = 5.4;
  [-1, 1].forEach(function (s) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, GATE_H, 12), gateMat);
    p.position.set(s * GATE_W, GATE_H / 2, 0); p.castShadow = true; gateProcedural.add(p);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.0, 12), gold);
    cap.position.set(s * GATE_W, GATE_H + 0.5, 0); gateProcedural.add(cap);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.04, 8, 24), neon(0xa06bff));
    ring.rotation.x = Math.PI / 2; ring.position.set(s * GATE_W, 1.2, 0); gateProcedural.add(ring);
  });
  // 顶部拱：半圆环
  const arch = new THREE.Mesh(new THREE.TorusGeometry(GATE_W, 0.16, 10, 48, Math.PI), gateMat);
  arch.position.y = GATE_H; arch.castShadow = true; gateProcedural.add(arch);
  const archN = new THREE.Mesh(new THREE.TorusGeometry(GATE_W, 0.05, 8, 56, Math.PI), neon(0x49e6ff));
  archN.position.y = GATE_H; gateProcedural.add(archN);
  // 拱心吊灯
  const gateGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), neon(0xffd27a));
  gateGem.position.y = GATE_H - 0.9; gateProcedural.add(gateGem);

  // 若存在 Blender 导出的网格，则替换程序化拱架
  fetch('./assets/arch.json')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) {
      if (!j || !j.positions || !j.indices) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(j.positions, 3));
      if (j.normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(j.normals, 3));
      else g.computeVertexNormals();
      g.setIndex(j.indices);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2b2050, metalness: 0.8, roughness: 0.28, emissive: 0x120a2a, emissiveIntensity: 0.6 }));
      m.castShadow = true;
      gateProcedural.visible = false;
      gate.add(m);
      window.__archSource = 'blender';
    })
    .catch(function () { /* 没有资产就保持程序化版本 */ });

  /* ========================================================================
   * 注册项目（进入 rideDefs / 集章系统）
   * ======================================================================*/
  const rides = [];

  const rPend = {
    key: 'pendulum', name: '风暴之锤', emoji: '🔨',
    pos: new THREE.Vector3(PEN_X, 0, PEN_Z), zone: 7.0,
    cam: function (t) {
      const th = penTheta(t);
      const cy = PEN_TOP - Math.cos(th) * PEN_ARM;
      const cz = PEN_Z + Math.sin(th) * PEN_ARM;
      // 坐在吊舱里，视线锁定园区中心：摆动过程中全景横扫，不会对着园外空地
      _v1.set(PEN_X, cy + 0.55, cz);
      _v2.set(0, 6, -4);
      return { pos: _v1, target: _v2 };
    }
  };

  const rSwing = {
    key: 'swing', name: '星环秋千', emoji: '🎡',
    pos: new THREE.Vector3(SW_X, 0, SW_Z), zone: 6.2,
    cam: function (t) {
      const a = swAngle(t) + 0.62;
      const r = CH_R + Math.sin(CH_TILT) * CH_LEN;
      _v1.set(SW_X + Math.cos(a) * r, SW_H - Math.cos(CH_TILT) * CH_LEN + 0.5, SW_Z + Math.sin(a) * r);
      _v2.set(SW_X + Math.cos(a) * (r + 12), _v1.y - 2.2, SW_Z + Math.sin(a) * (r + 12));
      return { pos: _v1, target: _v2 };
    }
  };

  const rAurora = {
    key: 'aurora', name: '极光穹顶', emoji: '🌌',
    pos: new THREE.Vector3(AUR_X, 0, AUR_Z), zone: 5.5,
    cam: function (t) {
      const a = t * 0.16;
      _v1.set(AUR_X + Math.cos(a) * 9, 15.5, AUR_Z + Math.sin(a) * 9);
      _v2.set(0, 50, -10);
      return { pos: _v1, target: _v2 };
    }
  };

  [rPend, rSwing, rAurora].forEach(function (r) {
    rides.push(r);
    registerRide(r);
    addMarker(r.pos.x, r.pos.z, r.key === 'pendulum' ? 0xff6b3d : (r.key === 'swing' ? 0x7cffb2 : 0x49e6ff));
  });

  /* ========================================================================
   * 每帧更新
   * ======================================================================*/
  const _camPos = new THREE.Vector3();
  let auroraRot = 0;

  function update(t, dt, frame) {
    // 大摆锤
    const th = penTheta(t);
    penPivot.rotation.x = th;

    // 旋转飞椅
    const sa = swAngle(t);
    swTop.rotation.y = sa;
    // 吊椅随速度外摆（轻微呼吸，增加真实感）
    for (let i = 0; i < chairs.length; i++) {
      const c = chairs[i];
      c.seat.rotation.z = CH_TILT * 0.55 + Math.sin(t * 1.7 + c.phase) * 0.06;
    }

    // 极光穹顶：缓慢自转 + 悬浮
    auroraRot += dt * 0.006;
    aurora.rotation.y = auroraRot;
    crystal.rotation.y = t * 0.6;
    crystal.position.y = 1.5 + Math.sin(t * 1.1) * 0.12;
    crystalGlow.position.y = crystal.position.y;
    crystalGlow.scale.setScalar(1 + Math.sin(t * 1.7) * 0.08);
    gateGem.rotation.y = t * 0.9;
    gateGem.position.y = GATE_H - 0.9 + Math.sin(t * 1.3) * 0.08;

    // 泼溅渲染器每帧同步焦距/分辨率
    aurora.userData.sync(camera, renderer);

    // LOD：按相机距离截断实例数量（远处 40% 足够，肉眼几乎无差别）
    camera.getWorldPosition(_camPos);
    const d = Math.hypot(_camPos.x - AUR_X, _camPos.z - AUR_Z);
    if (d > 26) aurora.userData.setLOD(0.4);
    else if (d > 16) aurora.userData.setLOD(0.7);
    else aurora.userData.setLOD(1.0);
  }

  return { update, rides, aurora, gate, group };
}
