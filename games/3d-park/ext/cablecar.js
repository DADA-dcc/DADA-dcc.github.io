/* ============================================================================
 * cablecar.js — 云顶缆车（园区第 12 个项目）
 * ----------------------------------------------------------------------------
 * 4 座塔沿椭圆分布（RX 42 / RZ 32），闭合缆绳串联塔顶，2 台车厢对向循环。
 * 这是全园唯一的「高空观景」项目：乘坐后从约 12 米高处俯瞰整个园区。
 *
 * 性能：
 *   - 塔身与横担为静态网格，会被 index.html 的自动合批处理（同材质同几何参数）
 *   - 缆绳 1 个 TubeGeometry
 *   - 2 台车厢各 9 个网格，因持续沿曲线移动，不参与合批
 * ==========================================================================*/

import * as THREE from 'three';

const RX = 42, RZ = 32, H = 14;
const SPEED = 0.022;                 // 每秒绕行进度，约 45 秒一圈

/* 位置计算与乘坐视角各用一组临时向量，避免互相覆盖 */
const _p1 = new THREE.Vector3(), _t1 = new THREE.Vector3();
const _p2 = new THREE.Vector3(), _t2 = new THREE.Vector3();

export function createCableCar(ctx) {
  const { scene, gold, goldDark, addMarker, registerRide } = ctx;
  const group = new THREE.Group();
  group.name = 'cablecar';
  scene.add(group);

  /* ---------- 塔 ---------- */
  const towerPts = [];
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * RX, z = Math.sin(a) * RZ;
    towerPts.push(new THREE.Vector3(x, H, z));

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, H, 8), goldDark);
    pole.position.set(x, H / 2, z);
    pole.castShadow = true;
    group.add(pole);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.36, 8), gold);
    cap.position.set(x, H + 0.1, z);
    group.add(cap);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 0.3), gold);
    arm.position.set(x, H + 0.42, z);
    arm.rotation.y = a;
    group.add(arm);
  }

  /* ---------- 缆绳（闭合） ---------- */
  const curve = new THREE.CatmullRomCurve3(towerPts, true, 'catmullrom', 0.5);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.045, 5, true), gold);
  rope.name = 'cable-rope';
  group.add(rope);

  /* ---------- 车厢 ---------- */
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9fe8ff, metalness: 0.45, roughness: 0.08,
    transparent: true, opacity: 0.42, envMapIntensity: 1.8, side: THREE.DoubleSide
  });

  function makeCabin(bodyMat) {
    const g = new THREE.Group();

    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), goldDark);
    hanger.position.y = 1.75;
    g.add(hanger);

    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.055, 6, 14), gold);
    wheel.position.y = 2.3;
    wheel.rotation.x = Math.PI / 2;
    g.add(wheel);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.5, 2.1), bodyMat);
    body.position.y = 0.55;
    body.castShadow = true;
    g.add(body);

    const winGeo = new THREE.PlaneGeometry(1.5, 0.85);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const w = new THREE.Mesh(winGeo, glassMat);
      w.position.set(Math.sin(a) * 1.06, 0.62, Math.cos(a) * 1.06);
      w.rotation.y = a;
      g.add(w);
    }

    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.62, 4), gold);
    roof.position.y = 1.6;
    roof.rotation.y = Math.PI / 4;
    g.add(roof);

    const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 2.2), goldDark);
    base.position.y = -0.24;
    g.add(base);

    group.add(g);
    return g;
  }

  const cabinA = makeCabin(gold);
  const cabinB = makeCabin(new THREE.MeshStandardMaterial({ color: 0xff8ad0, metalness: 0.55, roughness: 0.22 }));

  /* ---------- 位置更新 ---------- */
  function place(cabin, u) {
    u = ((u % 1) + 1) % 1;
    curve.getPointAt(u, _p1);
    curve.getTangentAt(u, _t1);
    cabin.position.set(_p1.x, _p1.y - 2.35, _p1.z);
    cabin.rotation.y = Math.atan2(_t1.x, _t1.z);
  }

  /* ---------- 注册为可乘坐项目 ---------- */
  /* 相机位于车厢内部，若不隐藏车厢，玻璃窗与顶盖会直接糊在镜头前
     （实测画面被一块蓝色平面和金色锥体完全遮挡）。乘坐期间隐藏两台车厢，
     退出时由 exitRide 调用 restore() 恢复。 */
  let _hidden = false;
  function hideCabins() {
    if (_hidden) return;
    cabinA.visible = false; cabinB.visible = false; _hidden = true;
  }
  function restore() {
    if (!_hidden) return;
    cabinA.visible = true; cabinB.visible = true; _hidden = false;
  }

  registerRide({
    key: 'cablecar', name: '云顶缆车', emoji: '🚡',
    pos: new THREE.Vector3(towerPts[0].x, 0, towerPts[0].z), zone: 6.5,
    cam: function (t) {
      hideCabins();
      const u = ((t * SPEED) % 1 + 1) % 1;
      curve.getPointAt(u, _p2);
      curve.getTangentAt(u, _t2);
      const px = _p2.x, py = _p2.y, pz = _p2.z;
      // 车厢内视角：略高于座椅，朝行进方向俯看
      _p2.y = py - 1.5;
      _t2.set(px + _t2.x * 12, py - 7, pz + _t2.z * 12);
      return { pos: _p2, target: _t2 };
    }
  });

  addMarker(towerPts[0].x, towerPts[0].z, 0xffd27a);

  /* ---------- 每帧 ---------- */
  function update(t) {
    const u = t * SPEED;
    place(cabinA, u);
    place(cabinB, u + 0.5);
  }

  return { update, restore };
}
