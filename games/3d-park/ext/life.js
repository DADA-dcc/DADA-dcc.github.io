/* ============================================================================
 * life.js — 湖畔剧场 + 游客人群
 * ----------------------------------------------------------------------------
 * 1. 湖畔剧场 (-40, 16)：半圆看台 + 镜面水池 + 24 束程序化喷泉，可乘坐观演
 * 2. 游客人群：36 名游客沿环形步道行走，2 个 InstancedMesh 承载全部人形
 *
 * 设计取舍：水池不铺水面网格，直接让园区的镜面地板充当水面——
 * 倒影本来就是现成的，加一层不透明水面反而会把倒影盖掉。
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

export function createLife(ctx) {
  const { scene, neon, gold, goldDark, addMarker, registerRide } = ctx;

  const group = new THREE.Group();
  group.name = 'lakeside';
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2340, metalness: 0.78, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x100c1c, metalness: 0.5, roughness: 0.62 });

  /* ========================================================================
   * 1. 湖畔剧场
   * ======================================================================*/
  const TH_X = -30, TH_Z = 13;
  const theater = new THREE.Group();
  theater.position.set(TH_X, 0, TH_Z);
  // 局部 +Z 朝园区外侧：舞台在外、看台朝内，从园区看过去是先看台后舞台
  theater.rotation.y = Math.atan2(-TH_X, -TH_Z);
  group.add(theater);

  // 水池：只用两道霓虹环标记水面，靠镜面地板反射
  const POOL_R = 8;
  const poolRing = new THREE.Mesh(new THREE.TorusGeometry(POOL_R, 0.09, 8, 96), neon(0x49e6ff));
  poolRing.rotation.x = Math.PI / 2; poolRing.position.y = 0.05; theater.add(poolRing);
  const poolRing2 = new THREE.Mesh(new THREE.TorusGeometry(POOL_R * 0.62, 0.045, 8, 72), neon(0xa06bff));
  poolRing2.rotation.x = Math.PI / 2; poolRing2.position.y = 0.05; theater.add(poolRing2);
  const poolRing3 = new THREE.Mesh(new THREE.TorusGeometry(POOL_R + 0.55, 0.03, 8, 96), neon(0x7cffb2));
  poolRing3.rotation.x = Math.PI / 2; poolRing3.position.y = 0.04; theater.add(poolRing3);

  // 舞台
  const stage = new THREE.Group();
  stage.position.set(0, 0, POOL_R + 2.2);
  theater.add(stage);
  const stageBase = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.0, 0.7, 28, 1, false, -Math.PI / 2, Math.PI), dark);
  stageBase.position.y = 0.35; stageBase.receiveShadow = true; stage.add(stageBase);
  const stageRing = new THREE.Mesh(new THREE.TorusGeometry(5.65, 0.06, 8, 64, Math.PI), neon(0xff5bb0));
  stageRing.rotation.x = Math.PI / 2; stageRing.rotation.z = Math.PI; stageRing.position.y = 0.72; stage.add(stageRing);

  // 舞台拱架
  const archR = 5.2;
  const sArch = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.14, 8, 48, Math.PI), steel);
  sArch.position.set(0, 0.7, 0); stage.add(sArch);
  const sArchN = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.045, 8, 56, Math.PI), neon(0x49e6ff));
  sArchN.position.set(0, 0.7, 0); stage.add(sArchN);
  [-1, 1].forEach(function (s) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 4.2, 10), steel);
    p.position.set(s * archR, 2.1, 0); stage.add(p);
  });
  // 舞台背景屏
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2),
    new THREE.MeshBasicMaterial({ color: 0x0b1a2e }));
  screen.position.set(0, 2.6, -0.3); stage.add(screen);
  const screenGlow = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 2.9),
    new THREE.MeshBasicMaterial({ color: 0x1a6fa8, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  screenGlow.position.set(0, 2.6, -0.25); stage.add(screenGlow);

  // 看台：三级弧形台阶
  // 看台：三排实例化座椅（实心圆盘会变成一大片灰面，压死整个画面）
  const ROWS = 3, PER_ROW = 12;
  const seatGeo = new THREE.BoxGeometry(0.62, 0.46, 0.52);
  const seatMesh = new THREE.InstancedMesh(seatGeo,
    new THREE.MeshStandardMaterial({ color: 0x2a2145, metalness: 0.35, roughness: 0.55, emissive: 0x120a26, emissiveIntensity: 0.6 }),
    ROWS * PER_ROW);
  seatMesh.frustumCulled = false;
  let si = 0;
  for (let r = 0; r < ROWS; r++) {
    const rad = 9.5 + r * 1.5;
    const h = 0.23 + r * 0.34;
    for (let k = 0; k < PER_ROW; k++) {
      // 以 -Z 为中心展开 ±62°
      const a = Math.PI + (k / (PER_ROW - 1) - 0.5) * 2.16;
      _p.set(Math.sin(a) * rad, h, Math.cos(a) * rad);
      _e.set(0, -a + Math.PI, 0); _q.setFromEuler(_e);
      _s.set(1, 1, 1);
      _m4.compose(_p, _q, _s); seatMesh.setMatrixAt(si++, _m4);
    }
  }
  seatMesh.instanceMatrix.needsUpdate = true;
  theater.add(seatMesh);
  const tiers = [seatMesh];

  // 喷泉：24 束，逐帧改实例矩阵（高度 + 半径随相位变化）
  const JET_N = 24;
  const jetGeo = new THREE.CylinderGeometry(0.07, 0.11, 1, 6, 1, true);
  const jetMat = new THREE.MeshBasicMaterial({
    color: 0xbfe9ff, transparent: true, opacity: 0.26,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  const jets = new THREE.InstancedMesh(jetGeo, jetMat, JET_N);
  jets.frustumCulled = false;
  theater.add(jets);

  const jetPhase = new Float32Array(JET_N);
  const jetAngle = new Float32Array(JET_N);
  for (let i = 0; i < JET_N; i++) {
    jetAngle[i] = i / JET_N * Math.PI * 2;
    jetPhase[i] = i * 0.37;
  }

  /* ========================================================================
   * 2. 游客人群
   * ======================================================================*/
  const CROWD_N = 36;
  const bodyGeo = new THREE.CylinderGeometry(0.22, 0.28, 1.05, 8);
  const headGeo = new THREE.SphereGeometry(0.17, 8, 6);
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ metalness: 0.2, roughness: 0.6, emissiveIntensity: 0.3 }), CROWD_N);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ color: 0xe8c9a8, roughness: 0.7 }), CROWD_N);
  bodies.frustumCulled = false; heads.frustumCulled = false;

  const crowdCols = [0xff5bb0, 0x66e6ff, 0xffd27a, 0x9a7bff, 0x7cffb2, 0xff8a3d, 0xdfe6f0];
  const walkers = [];
  for (let i = 0; i < CROWD_N; i++) {
    // 半径限制在过山车环线内，避免走进外围区的建筑
    const r = 13 + Math.random() * 23;
    walkers.push({
      r: r,
      a: Math.random() * Math.PI * 2,
      speed: (0.055 + Math.random() * 0.075) * (Math.random() < 0.5 ? -1 : 1),
      bob: Math.random() * Math.PI * 2,
      scale: 0.92 + Math.random() * 0.2
    });
    _col.setHex(crowdCols[i % crowdCols.length]);
    bodies.setColorAt(i, _col);
  }
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  group.add(bodies, heads);

  /* ========================================================================
   * 注册项目
   * ======================================================================*/
  const rTheater = {
    key: 'theater', name: '湖畔剧场', emoji: '⛲',
    pos: new THREE.Vector3(TH_X, 0, TH_Z), zone: 8.0,
    cam: function (t) {
      // 坐在中排看台，正对水池与舞台。局部 -Z 是看台方向，+Z 是舞台方向
      const sy = Math.sin(theater.rotation.y), cy = Math.cos(theater.rotation.y);
      _v1.set(TH_X - sy * 11.0, 2.6, TH_Z - cy * 11.0);
      _v2.set(TH_X + sy * 8.0, 1.1, TH_Z + cy * 8.0);
      return { pos: _v1, target: _v2 };
    }
  };
  registerRide(rTheater);
  addMarker(TH_X, TH_Z, 0x49e6ff);

  /* ========================================================================
   * 每帧
   * ======================================================================*/
  function update(t, dt) {
    // 喷泉：正弦高度 + 轻微径向摆动，中心三束更高
    for (let i = 0; i < JET_N; i++) {
      const center = i < 3;
      const base = center ? 1.5 : 0.72;
      const h = base * (1.6 + 1.9 * Math.abs(Math.sin(t * 1.25 + jetPhase[i])));
      const rad = center ? 1.2 : 6.4;
      const a = jetAngle[i] + (center ? 0 : 0);
      _p.set(Math.cos(a) * rad, h / 2 + 0.05, Math.sin(a) * rad);
      _q.identity();
      _s.set(center ? 1.5 : 1, h, center ? 1.5 : 1);
      _m4.compose(_p, _q, _s); jets.setMatrixAt(i, _m4);
    }
    jets.instanceMatrix.needsUpdate = true;
    _s.set(1, 1, 1);

    // 舞台屏色相缓慢流转
    screenGlow.material.color.setHSL(0.55 + 0.09 * Math.sin(t * 0.22), 0.78, 0.42);

    // 游客行走
    for (let i = 0; i < CROWD_N; i++) {
      const w = walkers[i];
      w.a += w.speed * dt;
      const bobY = Math.abs(Math.sin(t * 3.2 + w.bob)) * 0.05;
      const x = Math.cos(w.a) * w.r, z = Math.sin(w.a) * w.r;
      _q.identity();          // 人形为旋转对称体，无需逐帧算朝向
      _s.setScalar(w.scale);
      _p.set(x, 0.52 * w.scale + bobY, z); _m4.compose(_p, _q, _s); bodies.setMatrixAt(i, _m4);
      _p.set(x, 1.22 * w.scale + bobY, z); _m4.compose(_p, _q, _s); heads.setMatrixAt(i, _m4);
    }
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    _s.set(1, 1, 1);
  }

  return { update, rides: [rTheater], group, theater };
}
