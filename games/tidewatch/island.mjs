import * as THREE from '../3d-park/vendor/three/three.module.js';

export const spawn = [0, 41];
export const stations = [
  { id: 'harbor', name: '旧渔港', x: 0, z: 27, log: '风暴掀开了潮位箱，浮标的最后一笔读数仍留在纸带上。' },
  { id: 'pines', name: '松林', x: -24, z: 1, log: '林下井壁留着一道盐痕。暴潮越过了平时的最高刻度。' },
  { id: 'shore', name: '岩岸', x: 25, z: 2, log: '浪花已经退到黑色岩层下。备用记录器还在低声计时。' },
];
export const tower = { id: 'tower', name: '灯塔', x: 1, z: -26 };
export const paths = [
  [spawn, [0, 27], [-8, 18], [-17, 11], [-24, 1], [-22, -10], [-12, -21], [1, -26]],
  [[0, 27], [12, 20], [20, 12], [25, 2], [21, -9], [12, -20], [1, -26]],
  [[-24, 1], [-11, 3], [0, 0], [11, -3], [25, 2]],
  [[0, 0], [-2, -12], [1, -26]],
];
const TAU = 2 * Math.PI;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function coast(angle) {
  return 1 + 0.097 * Math.cos(angle * 3 + 1.2) + 0.05 * Math.sin(angle * 5 - .4) + 0.022 * Math.cos(angle * 9);
}
function inland(x, z) {
  return coast(Math.atan2(z / 54, x / 43)) - Math.hypot(x / 43, z / 54);
}
function pathDistance(x, z) {
  let nearest = Infinity;
  for (const path of paths) {
    for (let index = 1; index < path.length; index++) {
      const [ax, az] = path[index - 1];
      const [bx, bz] = path[index];
      const dx = bx - ax, dz = bz - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  }
  return nearest;
}
export function height(x, z) {
  const edge = inland(x, z);
  const hill = (cx, cz, rx, rz) => Math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));
  const ground = 1 + 9.4 * hill(1, -27, 23, 18) + 2.5 * hill(-24, 0, 12, 19) + 2.7 * hill(29, -3, 10, 20);
  const texture = .44 * Math.sin(x * .38 + z * .19) * Math.cos(z * .29) + .26 * Math.sin(x * .73 - z * .57);
  return lerp(-2.7, ground + texture * smooth(1.2, 5.2, pathDistance(x, z)), smooth(-.07, .21, edge));
}

function random(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const sun = new THREE.Vector3(-.66, .23, -.73).normalize();
const skyColor = new THREE.Color(0x557b82);
const horizonColor = new THREE.Color(0xd3bea0);
const dune = new THREE.Color(0xa79773);
const grasses = new THREE.Color(0x65754a);
const shale = new THREE.Color(0x67706a);
const trail = new THREE.Color(0xb6a381);

function terrain() {
  const geometry = new THREE.PlaneGeometry(124, 138, 124, 138);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i), h = height(x, z);
    position.setY(i, h);
    const path = 1 - smooth(1.15, 2.65, pathDistance(x, z) + .38 * Math.sin(x * 1.7 + z * 1.1));
    const stone = smooth(18, 36, x) * (.38 + .45 * Math.sin(z * .18 + x * .29) ** 2);
    color.copy(dune).lerp(grasses, smooth(.1, 2.3, h)).lerp(shale, stone)
      .lerp(trail, path * smooth(.2, 1, h))
      .multiplyScalar(.83 + .11 * Math.sin(x * 1.81 + z * .91) + .13 * Math.cos(z * .41 - x * .59));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const worldVertex = `
  varying vec3 world;
  void main() {
    vec4 point = modelMatrix * vec4(position, 1.0);
    world = point.xyz;
    gl_Position = projectionMatrix * viewMatrix * point;
  }`;

function sky() {
  return new THREE.Mesh(new THREE.SphereGeometry(275, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, vertexShader: worldVertex,
    uniforms: { sun: { value: sun }, blue: { value: skyColor }, haze: { value: horizonColor } },
    fragmentShader: `
      varying vec3 world;
      uniform vec3 sun, blue, haze;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
      }
      void main() {
        vec3 d = normalize(world - cameraPosition);
        float ray = max(dot(d, sun), 0.0);
        vec3 c = mix(haze, blue, smoothstep(-.08,.68,d.y));
        c += vec3(.38,.16,.05)*pow(ray,8.0);
        c += vec3(1.2,.65,.27)*pow(ray,85.0);
        c += vec3(4.0,2.25,.9)*smoothstep(.99945,.99972,ray);
        vec2 p = d.xz / max(d.y + .18, .09) * vec2(4.0,9.0);
        float clouds = smoothstep(.47,.8,noise(p)*.64+noise(p*2.07)*.26+noise(p*4.3)*.1);
        c = mix(c, mix(blue*.85,haze*1.22,ray*ray), clouds * smoothstep(.02,.13,d.y)*.52);
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

function ocean() {
  const material = new THREE.ShaderMaterial({
    vertexShader: worldVertex,
    uniforms: { time: { value: 0 }, sun: { value: sun }, haze: { value: horizonColor } },
    fragmentShader: `
      varying vec3 world;
      uniform float time; uniform vec3 sun, haze;
      void main() {
        vec2 p = world.xz;
        float a = dot(p,vec2(.57,.93))-1.5*time;
        float b = dot(p,vec2(-1.28,1.06))+.94*time;
        float c = dot(p,vec2(1.94,2.46))-1.72*time;
        float wave = sin(a)*.53+sin(b)*.33+sin(c)*.14;
        vec2 slope = cos(a)*vec2(.057,.093)+cos(b)*vec2(-.07,.055)+cos(c)*vec2(.037,.042);
        vec3 n = normalize(vec3(-slope.x,1.0,-slope.y));
        vec3 view = normalize(cameraPosition-world);
        float fresnel = pow(1.0-max(dot(n,view),0.0),3.1);
        float sheen = max(dot(reflect(-sun,n),view),0.0);
        vec3 base = mix(vec3(.025,.109,.119), vec3(.095,.29,.28), .50+.45*wave);
        vec3 color = mix(base, vec3(.245,.402,.407), fresnel);
        color += vec3(.92,.58,.27)*pow(sheen,58.0)*1.4;
        color += vec3(.19,.26,.25)*smoothstep(.8,.97,wave)*.29;
        float angle = atan(p.y/54.0,p.x/43.0);
        float r = 1.0+.097*cos(angle*3.0+1.2)+.05*sin(angle*5.0-.4)+.022*cos(angle*9.0);
        float coast = length(p/vec2(43,54))-r;
        float foam = 1.0-smoothstep(.013,.041,abs(coast+.025+sin(a*.71)*.016));
        color = mix(color,vec3(.31,.54,.49),foam*(.22+.24*wave));
        color = mix(color,haze, smoothstep(47.0,245.0,distance(world,cameraPosition))*.78);
        gl_FragColor = vec4(color,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(530, 530), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// A ring mesh keeps the tower's silhouette, windows and stone bands editable in source.
function rockGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const wobble = 1 + .17 * Math.sin(12 * x + 7 * z) * Math.cos(9 * y - 6 * z);
    vertices.setXYZ(i, x * wobble + y * .24, y * wobble, z * wobble);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function buildIsland(scene, touch) {
  const obstacles = [];
  const randomValue = random(2481);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const rock = rockGeometry();
  const materials = new Map();
  function surface(color, roughness = .88, metalness = 0) {
    const key = `${color}:${roughness}:${metalness}`;
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    return materials.get(key);
  }
  function mesh(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
    const model = new THREE.Mesh(geometry, material);
    model.position.set(x, y, z);
    model.scale.set(sx, sy, sz);
    model.castShadow = model.receiveShadow = true;
    parent.add(model);
    return model;
  }
  function plank(parent, color, x, y, z, w, h, d) {
    return mesh(parent, box, surface(color), x, y, z, w, h, d);
  }
  function ring(parent, material, x, y, z, top, bottom, length, sides = 16) {
    return mesh(parent, new THREE.CylinderGeometry(top, bottom, length, sides), material, x, y, z);
  }
  function props(geometry, regular, variants) {
    if (!variants.length) return;
    const batch = new THREE.InstancedMesh(geometry, regular, variants.length);
    const dummy = new THREE.Object3D();
    variants.forEach(({ x, y, z, sx, sy, sz, yaw, color }, i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(sx, sy, sz);
      dummy.rotation.y = yaw;
      dummy.updateMatrix();
      batch.setMatrixAt(i, dummy.matrix);
      batch.setColorAt(i, new THREE.Color(color));
    });
    batch.instanceMatrix.needsUpdate = true;
    batch.instanceColor.needsUpdate = true;
    batch.castShadow = batch.receiveShadow = true;
    scene.add(batch);
  }
  const ground = mesh(scene, terrain(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .99 }), 0, 0, 0);
  ground.castShadow = false;
  const skyMesh = sky();
  skyMesh.renderOrder = -1;
  scene.add(skyMesh);
  const sea = ocean();
  scene.add(sea);
  scene.fog = new THREE.FogExp2(0xc5bca6, .0082);
  scene.add(new THREE.HemisphereLight(0xc0d9e3, 0x827455, 1.72));
  const sunlight = new THREE.DirectionalLight(0xffdab3, 2.35);
  sunlight.position.copy(sun).multiplyScalar(105);
  sunlight.castShadow = true;
  const shadowSize = touch ? 1024 : 2048;
  sunlight.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sunlight.shadow.camera, { left: -58, right: 58, top: 62, bottom: -62, near: 10, far: 187 });
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.normalBias = .09;
  sunlight.shadow.autoUpdate = false;
  sunlight.shadow.needsUpdate = true;
  scene.add(sunlight);

  const rockColors = [0x5d645f, 0x737b72, 0x85877b, 0x656c67, 0x9b9585];
  const stones = [], trunks = [], needles = [], brush = [];
  const rockAt = (x, z, sx, sy, sz, y = height(x, z)) => stones.push({ x, y, z, sx, sy, sz,
    yaw: randomValue() * TAU, color: rockColors[Math.floor(randomValue() * rockColors.length)] });
  for (let i = 0; i < 210; i++) {
    const angle = randomValue() * TAU;
    const r = coast(angle) - .07 + randomValue() * .17;
    const x = 43 * r * Math.cos(angle), z = 54 * r * Math.sin(angle);
    if (z > 34 && Math.abs(x) < 9) continue;
    const scale = .46 + randomValue() ** 2 * 3;
    const y = height(x, z);
    rockAt(x, z, scale, scale * (.25 + randomValue() * .57), scale * (1 + randomValue()), y - .13);
    if (scale > 1.25 && y > .65) obstacles.push({ x, z, r: scale * .73 });
  }
  for (const [x, z, width, depth, peak] of [[-92,-101,26,14,8],[72,-137,33,17,11],[120,-72,23,14,6],[-123,28,32,14,8],[113,65,24,12,5]]) {
    for (let i = 0; i < 8; i++) {
      const shift = i / 7 - .5;
      rockAt(x + shift * width, z + 5 * randomValue(), width * .25, peak * (1 - Math.abs(shift)), depth * .7, -1.5);
    }
  }
  for (let i = 0; i < 110; i++) {
    const x = -35 + randomValue() * 43, z = -23 + randomValue() * 51;
    if (height(x,z)<1 || pathDistance(x,z)<3 || (z > 19 && x > -14) || Math.hypot(x + 24,z - 1)<3.7) continue;
    const scale = .62 + randomValue() * .74, y = height(x,z);
    const yaw = randomValue() * TAU;
    trunks.push({ x, y: y + scale * 1.7, z, sx: .26*scale, sy: 3.55*scale, sz: .29*scale, yaw, color: 0x655947 });
    for (let j = 0; j < 4; j++) {
      const width = (1.8 - j * .34) * scale;
      needles.push({ x: x + Math.sin(yaw) * j * .12, z, y: y + (2.25 + j * .87) * scale,
        sx: width, sy: (2.45 - j * .26) * scale, sz: width * .83, yaw: yaw + j * .31,
        color: [0x3d594a,0x405e4c,0x49634c,0x566f52][j] });
    }
    obstacles.push({ x, z, r: .34 * scale });
  }
  for (let i = 0; i < (touch ? 600 : 1150); i++) {
    const x = randomValue() * 86 - 43, z = randomValue() * 108 - 54;
    const y = height(x,z);
    if (y < .75 || pathDistance(x,z) < 1.75) continue;
    const size = .15 + randomValue() ** 3 * .57;
    brush.push({ x, y: y + size*.15, z, sx: size*.78, sy: size, sz: size*.58, yaw: randomValue()*TAU,
      color: [0x69724b,0x7d8055,0x858450,0x777555][i%4] });
  }
  props(rock, surface(0xffffff), stones);
  props(new THREE.CylinderGeometry(.49, 1, 1, 7), surface(0xffffff), trunks);
  props(new THREE.CylinderGeometry(.09, 1, 1, 11), surface(0xffffff), needles);
  props(new THREE.ConeGeometry(1, 1, 3), surface(0xffffff), brush);

  const concrete = 0xa9a69a, timber = 0x7b6650, darkWood = 0x4d5148, zinc = 0x466363, iron = 0x333d3b;
  const harborX = 7.3, harborZ = 29.2, dockY = height(harborX, harborZ);
  const shed = new THREE.Group();
  shed.position.set(harborX, dockY + .1, harborZ);
  scene.add(shed);
  plank(shed, concrete, 0, .24, 0, 8.4, .65, 5.8);
  for (let i = 0; i < 23; i++) {
    const color = [0x657871, 0x74857a, 0x78857f, 0x59716b][i%4];
    const x = -3.78 + i * .343;
    plank(shed, color, x, 1.85, -2.66, .332, 2.7, .16);
    plank(shed, color, x, 1.85, 2.66, .332, 2.7, .16);
  }
  plank(shed, darkWood, -3.94, 1.8, 0, .19, 2.62, 5.4);
  plank(shed, zinc, 3.94, 1.85, 0, .19, 2.7, 5.4);
  plank(shed, timber, -3.82, 1.68, .5, .12, 2.24, 1.38);
  plank(shed, 0x9b825d, -3.74, 1.67, .93, .08, .10, .18);
  for (const z of [-1.4, 1.3]) {
    plank(shed, 0xc9bf9d, z * 1.6, 2.02, 2.76, 1.34, .93, .09);
    plank(shed, 0x334e54, z * 1.6, 2.02, 2.82, 1.13, .72, .05);
    plank(shed, 0xb0ab92, z * 1.6, 2.02, 2.86, .07, .74, .04);
  }
  for (const side of [-1, 1]) {
    const roof = plank(shed, 0x514e44, 0, 3.77, side * 1.43, 8.9, .16, 3.3);
    roof.rotation.x = side * .37;
    for (let i = 0; i < 16; i++) {
      plank(shed, i % 3 ? 0x686459 : 0x787064, -4.16 + .55 * i, 3.86, side * 1.43,
        .065, .075, 3.3).rotation.x = side * .37;
    }
  }
  obstacles.push({ x: harborX, z: harborZ, halfX: 4.2, halfZ: 2.9 });
  for (let i = 0; i < 29; i++) {
    const z = 38 + i * .58;
    plank(scene, i%3 ? 0x6d6553 : 0x817462, -5.3, .7, z, 3.3, .17, .56);
  }
  for (const x of [-6.95, -3.65]) {
    for (let z = 38; z < 55; z += 3.9) plank(scene, darkWood, x, .3, z, .26, 2.2, .26);
  }
  // Ribs, tapered hull and bench on the grounded skiff.
  const skiff = new THREE.Group();
  skiff.position.set(-9.3, height(-9.3, 35.2) + .22, 35.2);
  skiff.rotation.y = -.53;
  scene.add(skiff);
  const hull = new THREE.Shape();
  hull.moveTo(0, -2.45); hull.quadraticCurveTo(1.42, -1.3, 1.05, 1.7);
  hull.lineTo(-1.05, 1.7); hull.quadraticCurveTo(-1.42, -1.3, 0, -2.45);
  const hullMesh = mesh(skiff, new THREE.ExtrudeGeometry(hull, { depth: .22, bevelThickness: .13, bevelSize: .15, bevelSegments: 2 }), surface(0x366669), 0, .28, 0);
  hullMesh.rotation.x = Math.PI / 2;
  for (let i = 0; i < 8; i++) {
    const z = -1.53 + .42*i;
    const width = .65 + i*.072;
    plank(skiff, timber, 0, .42, z, width*2, .12, .12);
    for (const side of [-1,1]) plank(skiff, 0xb0a38a, side*width, .55, z, .14, .25, .5);
  }
  plank(skiff, 0x998369, 0, .66, .72, 1.89, .12, .43);
  obstacles.push({ x: -9.3, z: 35.2, r: 1.55 });

  const stationLights = new Map();
  const lamp = () => new THREE.MeshStandardMaterial({ color: 0xa78554, roughness: .24, emissive: 0xf09042, emissiveIntensity: .26 });
  for (const { id, x, z } of stations) {
    const station = new THREE.Group();
    station.position.set(x, height(x, z), z - .64);
    scene.add(station);
    const light = lamp();
    stationLights.set(id, light);
    plank(station, concrete, 0, .09, 0, 1.64, .30, 1.16);
    obstacles.push({ x, z: station.position.z, halfX: .82, halfZ: .58 });
    ring(station, surface(iron, .43, .6), 0, .63, 0, .12, .15, 1.14);
    plank(station, zinc, 0, 1.26, 0, .9, .71, .38);
    plank(station, 0xb1a487, 0, 1.29, .201, .74, .53, .045);
    mesh(station, new THREE.CircleGeometry(.185, 22), surface(0x2c403d), -.11, 1.35, .238);
    plank(station, 0xe5b86b, -.11, 1.355, .245, .23, .025, .017).rotation.z = .61;
    mesh(station, new THREE.SphereGeometry(.094, 12, 8), light, .235, 1.46, .239);
    ring(station, surface(0x3d4f46), .29, 1.83, -.08, .027, .04, .44);
    plank(station, 0x8e8067, .23, 1.06, .24, .22, .07, .03);
  }

  const baseX = 1, baseZ = -30, baseY = height(baseX, baseZ);
  const lighthouse = new THREE.Group();
  lighthouse.position.set(baseX, baseY, baseZ);
  scene.add(lighthouse);
  ring(lighthouse, surface(concrete), 0, .17, 0, 3.25, 3.56, .62, 24);
  ring(lighthouse, surface(0xb6ad97), 0, .48, 0, 2.67, 2.86, .48, 24);
  for (const [y, w1, w2, h, color] of [
    [2.69,2.09,2.57,4.06,0xd3c8ad],[5.52,1.92,2.09,1.60,0xa44d37],
    [8.30,1.58,1.92,3.96,0xd6cbb1],[10.4,1.86,1.59,.26,0x77766b],
    [10.67,2.12,1.86,.29,0xaa9b81],[10.91,2.11,2.12,.21,0x525348],
  ]) ring(lighthouse,surface(color),0,y,0,w1,w2,h,24);
  for (let i = 0; i < 12; i++) {
    const angle = i * TAU / 12;
    const x = Math.sin(angle), z = Math.cos(angle);
    ring(lighthouse,surface(iron,.44,.55),x*1.99,11.42,z*1.99,.035,.038,.94,7);
    ring(lighthouse,surface(iron,.44,.55),x*1.21,11.96,z*1.21,.05,.05,1.98,7);
    const fence = plank(lighthouse, iron, Math.sin(angle+.26)*1.92, 11.87, Math.cos(angle+.26)*1.92, 1.03, .055, .08);
    fence.rotation.y = angle + .26;
  }
  const glass = new THREE.MeshStandardMaterial({ color: 0x779693, metalness: .2, roughness: .22, transparent: true, opacity: .4, depthWrite: false });
  ring(lighthouse,glass,0,11.96,0,1.18,1.21,1.9,24).castShadow = false;
  const beacon = lamp();
  beacon.emissiveIntensity = .06;
  ring(lighthouse,beacon,0,11.99,0,.47,.47,.69,20);
  ring(lighthouse,surface(0x4a645e,.58,.52),0,13.39,0,.16,1.54,.97,24);
  ring(lighthouse,surface(iron,.5,.55),0,14.20,0,.027,.049,1.32,8);
  for (const [y, z] of [[3.4,2.4],[7.6,1.8]]) {
    plank(lighthouse,0xa29b86,0,y,z,.64,.92,.12);
    plank(lighthouse,0x3c5d5e,0,y,z+.071,.44,.66,.06);
    plank(lighthouse,0xc4bca6,0,y,z+.108,.045,.66,.035);
  }
  plank(lighthouse,darkWood,0,1.47,2.54,1.26,1.99,.15);
  plank(lighthouse,0x9b8a64,.38,1.45,2.63,.08,.09,.08);
  obstacles.push({ x: baseX, z: baseZ, r: 3.32 });
  const beam = mesh(lighthouse, new THREE.ConeGeometry(6, 39, 30, 1, true),
    new THREE.ShaderMaterial({ transparent:true, depthWrite:false, side:THREE.DoubleSide,
      blending:THREE.AdditiveBlending,
      vertexShader:`varying float along; void main(){along=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`varying float along; void main(){gl_FragColor=vec4(1.0,.72,.32, .16*smoothstep(-19.5,19.5,along));}` }), 0, 11.99, 0);
  beam.castShadow = beam.receiveShadow = beam.visible = false;

  // Weathered route posts, with a crossbar oriented toward each fork.
  for (const [x,z,direction] of [[-4,22,-.72],[8,23,.88],[-18,9,-.5],[20,11,.6],[-7,-15,.9],[10,-18,-.64]]) {
    const y = height(x,z);
    plank(scene, darkWood,x,y+.64,z,.14,1.48,.14);
    plank(scene, timber,x,y+1.16,z,.73,.22,.09).rotation.y = direction;
    plank(scene, 0xd3b477,x,y+1.16,z+.055,.36,.066,.036).rotation.y = direction;
  }

  return {
    canWalk(x, z) {
      return height(x, z) > .51 && !obstacles.some(obj => obj.r
        ? Math.hypot(x - obj.x, z - obj.z) < obj.r + .28
        : Math.abs(x - obj.x) < obj.halfX + .28 && Math.abs(z - obj.z) < obj.halfZ + .28);
    },
    setSignals(found, complete) {
      for (const [id, light] of stationLights) {
        const ready = found.has(id);
        light.emissive.setHex(ready ? 0x6cd6b1 : 0xff9947);
        light.emissiveIntensity = ready ? 1.7 : .45;
      }
      beacon.emissiveIntensity = complete ? 3.6 : .06;
      beam.visible = complete;
    },
    animate(elapsed, reduceMotion) {
      sea.material.uniforms.time.value = reduceMotion ? elapsed * .25 : elapsed;
      if (!beam.visible) return;
      const a = reduceMotion ? 1.78 : elapsed * .56;
      beam.position.x = 19.7 * Math.sin(a);
      beam.position.z = 19.7 * Math.cos(a);
      beam.rotation.set(-Math.PI / 2, 0, a, 'YXZ');
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)));
    },
  };
}
