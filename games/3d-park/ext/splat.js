/* ============================================================================
 * splat.js — 高斯泼溅（Gaussian Splatting）渲染器 · three.js r161 / WebGL2
 * ----------------------------------------------------------------------------
 * 每个泼溅点携带：中心位置、3×3 协方差、颜色、不透明度。
 * 顶点着色器把三维协方差经视空间雅可比投影成二维椭圆，用特征分解得到长短轴，
 * 再把单位四边形沿椭圆轴拉伸成屏幕空间的高斯斑点；片元着色器按 exp(-4r²) 衰减。
 *
 * 排序策略：
 *   - additive（默认）：加法混合与绘制顺序无关，因此**不需要排序**，省掉每帧 CPU 排序。
 *   - normal：半透明遮挡需要由远及近排序，本模块提供可选的定时 CPU 排序。
 *
 * 支持 LOD：直接改 geometry.instanceCount 截断实例数量（泼溅点生成时已随机打散，
 * 截断等价于均匀降采样），远处可降到 25% 而几乎看不出差别。
 * ==========================================================================*/

import * as THREE from 'three';

/* ---------- 由三条主轴构造 3×3 协方差（Σ = a·aᵀ + b·bᵀ + c·cᵀ），
   拆成两个 vec3 属性写入：covA=(xx,xy,xz)、covB=(yy,yz,zz) ---------- */
function writeCov2(covA, covB, i, ax, ay, az) {
  const s00 = ax[0] * ax[0] + ay[0] * ay[0] + az[0] * az[0];
  const s01 = ax[0] * ax[1] + ay[0] * ay[1] + az[0] * az[1];
  const s02 = ax[0] * ax[2] + ay[0] * ay[2] + az[0] * az[2];
  const s11 = ax[1] * ax[1] + ay[1] * ay[1] + az[1] * az[1];
  const s12 = ax[1] * ax[2] + ay[1] * ay[2] + az[1] * az[2];
  const s22 = ax[2] * ax[2] + ay[2] * ay[2] + az[2] * az[2];
  covA[i * 3] = s00; covA[i * 3 + 1] = s01; covA[i * 3 + 2] = s02;
  covB[i * 3] = s11; covB[i * 3 + 1] = s12; covB[i * 3 + 2] = s22;
}

const VERT = /* glsl */`
precision highp float;

attribute vec3 aCenter;
attribute vec3 aCovA;   // xx, xy, xz
attribute vec3 aCovB;   // yy, yz, zz
attribute vec3 aColor;
attribute float aOpacity;

uniform vec2  uResolution;
uniform vec2  uFocal;
uniform float uRadiusScale;
uniform float uMaxPixel;

varying vec2  vLocal;
varying vec3  vColor;
varying float vAlpha;

void main() {
  vLocal = position.xy;
  vColor = aColor;
  vAlpha = 0.0;

  vec4 t = modelViewMatrix * vec4(aCenter, 1.0);
  float z = -t.z;
  if (z < 0.25) {                       // 相机背后/过近：丢到裁剪空间外
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  // 视空间协方差 Σ_view = W · Σ · Wᵀ
  mat3 S = mat3(aCovA.x, aCovA.y, aCovA.z,
                aCovA.y, aCovB.x, aCovB.y,
                aCovA.z, aCovB.y, aCovB.z);
  mat3 W = mat3(modelViewMatrix);
  mat3 Sig = W * S * transpose(W);

  vec3 S0 = vec3(Sig[0][0], Sig[1][0], Sig[2][0]);
  vec3 S1 = vec3(Sig[0][1], Sig[1][1], Sig[2][1]);
  vec3 S2 = vec3(Sig[0][2], Sig[1][2], Sig[2][2]);

  // 透视投影的雅可比（像素单位）
  vec3 J0 = vec3(uFocal.x / z, 0.0, -uFocal.x * t.x / (z * z));
  vec3 J1 = vec3(0.0, uFocal.y / z, -uFocal.y * t.y / (z * z));

  vec3 SJ0 = vec3(dot(S0, J0), dot(S1, J0), dot(S2, J0));
  vec3 SJ1 = vec3(dot(S0, J1), dot(S1, J1), dot(S2, J1));
  float a = dot(J0, SJ0) + 0.3;         // 加一点各向同性底噪，避免退化
  float b = dot(J0, SJ1);
  float d = dot(J1, SJ1) + 0.3;

  // 2×2 对称阵特征分解
  float mid = 0.5 * (a + d);
  float det = max(a * d - b * b, 0.0);
  float rad = sqrt(max(mid * mid - det, 0.0));
  float l1 = mid + rad;
  float l2 = max(mid - rad, 0.05);
  vec2 v1 = (abs(b) > 1e-5) ? normalize(vec2(l1 - d, b)) : vec2(1.0, 0.0);
  vec2 v2 = vec2(-v1.y, v1.x);

  float r1 = min(sqrt(l1) * uRadiusScale, uMaxPixel);
  float r2 = min(sqrt(l2) * uRadiusScale, uMaxPixel);
  vec2 offsetPx = (v1 * r1 * position.x + v2 * r2 * position.y);

  vec4 clip = projectionMatrix * t;
  vec2 offsetNdc = offsetPx * 2.0 / uResolution;
  gl_Position = clip + vec4(offsetNdc * clip.w, 0.0, 0.0);

  vAlpha = aOpacity;
}
`;

const FRAG = /* glsl */`
precision highp float;

varying vec2  vLocal;
varying vec3  vColor;
varying float vAlpha;

uniform float uCutoff;

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 > 4.0) discard;                       // 四边形角落裁掉，省填充率
  float g = exp(-4.0 * r2);
  float a = g * vAlpha;
  if (a < uCutoff) discard;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSplatCloud(splats, opts = {}) {
  const {
    additive = true,
    cutoff = 0.003,
    radiusScale = 1.0,
    maxPixel = 420
  } = opts;

  const n = splats.count;
  const base = new THREE.PlaneGeometry(2, 2);      // 单位四边形，[-1,1]
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.attributes.position);

  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(splats.center, 3));
  geo.setAttribute('aCovA', new THREE.InstancedBufferAttribute(splats.covA, 3));
  geo.setAttribute('aCovB', new THREE.InstancedBufferAttribute(splats.covB, 3));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(splats.color, 3));
  geo.setAttribute('aOpacity', new THREE.InstancedBufferAttribute(splats.opacity, 1));
  geo.instanceCount = n;

  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uResolution: { value: new THREE.Vector2(1280, 800) },
      uFocal: { value: new THREE.Vector2(1000, 1000) },
      uRadiusScale: { value: radiusScale },
      uMaxPixel: { value: maxPixel },
      uCutoff: { value: cutoff }
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: true
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = additive ? 2 : 1;
  mesh.userData.splatCount = n;

  /* 每帧同步焦距与分辨率（视口变化 / FOV 变化都能跟上） */
  const _size = new THREE.Vector2();
  mesh.userData.sync = function (camera, renderer) {
    const size = renderer.getDrawingBufferSize(_size);
    mat.uniforms.uResolution.value.copy(size);
    const h = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    mat.uniforms.uFocal.value.set(h, h);
  };

  /* LOD：截断实例数量。泼溅点生成顺序已打散，截断≈均匀降采样 */
  mesh.userData.setLOD = function (ratio) {
    const c = Math.max(1, Math.min(1, ratio));
    geo.instanceCount = Math.max(1, Math.floor(n * c));
  };

  return mesh;
}

/* ============================================================================
 * 程序化泼溅点生成
 * ==========================================================================*/

const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color();

/**
 * 极光穹顶：在半球壳上铺一层竖向拉长的薄片状泼溅点。
 * 用多频正弦叠出「帘幕」的疏密（只与方位角有关），因此近地平线是垂直帘幕，
 * 越往天顶越收拢成一顶皇冠——抬头也能看到东西，而不是只有四周一圈。
 */
export function generateAurora(opts = {}) {
  const {
    count = 11000,
    radius = 86,
    maxElevation = 86,          // 穹顶覆盖到多高（度）
    baseY = 4,
    colors = [0x49e6ff, 0xa06bff, 0xff5bb0],
    seed = 20261205
  } = opts;

  // 轻量确定性随机，保证每次刷新图案一致
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

  const center = new Float32Array(count * 3);
  const covA = new Float32Array(count * 3);
  const covB = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const opacity = new Float32Array(count);

  _c1.setHex(colors[0]); _c2.setHex(colors[1]); _c3.setHex(colors[2]);

  const tmp = new THREE.Color();
  const cosMax = Math.cos(THREE.MathUtils.degToRad(maxElevation));

  let i = 0, guard = 0;
  while (i < count && guard++ < count * 40) {
    const a = rnd() * Math.PI * 2;
    // 帘幕疏密：三个不同频率的正弦叠加，取正值作为密度
    const band = Math.sin(a * 3.0 + 1.2) * 0.5 + Math.sin(a * 7.3 + 0.6) * 0.32 + Math.sin(a * 13.1 + 2.1) * 0.18;
    const density = Math.max(0, band);
    if (rnd() > 0.18 + density * 0.82) continue;      // 稀疏处大量跳过，形成缝隙

    // 半球壳均匀采样：cos(e) 在 [cosMax, 1] 上均匀
    const ce = cosMax + (1 - cosMax) * rnd();
    const se = Math.sqrt(Math.max(0, 1 - ce * ce));
    const e = Math.acos(ce);

    const rr = radius + Math.sin(a * 5.0 + 0.4) * 5 + (rnd() - 0.5) * 9;
    const ca = Math.cos(a), sa = Math.sin(a);

    const nx = ce * ca, ny = se, nz = ce * sa;
    const px = nx * rr, py = Math.max(baseY, ny * rr), pz = nz * rr;
    center[i * 3] = px; center[i * 3 + 1] = py; center[i * 3 + 2] = pz;

    // 沿"仰角增大"方向是帘幕的长轴：d/de = (-sin e cos a, cos e, -sin e sin a)
    const vx = -se * ca, vy = ce, vz = -se * sa;
    // 切向（方位角方向）：(-sin a, 0, cos a)
    const tx = -sa, tz = ca;

    const w = 0.35 + rnd() * 1.5;                          // 切向宽度
    const hgt = 1.4 + rnd() * 5.0 * (0.5 + density * 0.7); // 帘幕长度
    const dep = 0.08 + rnd() * 0.18;                       // 径向厚度

    writeCov2(covA, covB, i,
      [tx * w, 0, tz * w],
      [vx * hgt, vy * hgt, vz * hgt],
      [nx * dep, ny * dep, nz * dep]);

    // 颜色：低处偏青，高处偏紫粉
    const t = Math.min(1, (1 - ce) * 1.35 + rnd() * 0.18);
    if (t < 0.55) tmp.copy(_c1).lerp(_c2, t / 0.55);
    else tmp.copy(_c2).lerp(_c3, (t - 0.55) / 0.45);
    color[i * 3] = tmp.r; color[i * 3 + 1] = tmp.g; color[i * 3 + 2] = tmp.b;

    opacity[i] = 0.06 + rnd() * 0.13;
    i++;
  }

  return {
    count: i,
    center: center.subarray(0, i * 3),
    covA: covA.subarray(0, i * 3),
    covB: covB.subarray(0, i * 3),
    color: color.subarray(0, i * 3),
    opacity: opacity.subarray(0, i)
  };
}

