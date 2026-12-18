import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { SECTORS, FUTURE_PADS, LEADER } from './config.js';

const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);

export function textPlane(text, { w = 4, h = 0.8, color = '#cfd6e2', size = 64, weight = 600 } = {}) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = Math.round(1024 * h / w);
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.font = `${weight} ${size}px "Space Grotesk", Inter, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, c.width / 2, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

// Little screens on each desk, drawn once per role.
function monitorTexture(role, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 150;
  const x = c.getContext('2d');
  x.fillStyle = '#05070c'; x.fillRect(0, 0, 256, 150);
  x.strokeStyle = color; x.fillStyle = color; x.lineWidth = 3;
  const r = (a, b, w, h) => x.fillRect(a, b, w, h);
  switch (role) {
    case 'Analyzer':
      for (let i = 0; i < 12; i++) { const h = 20 + ((i * 37) % 80); r(18 + i * 19, 130 - h, 12, h); }
      break;
    case 'Clipping':
      x.globalAlpha = 0.9;
      [[10, 50], [70, 30], [110, 70], [190, 50]].forEach(([a, w], i) => r(a, 40 + (i % 2) * 40, w - 6, 30));
      x.globalAlpha = 1; x.fillStyle = '#fff'; r(150, 20, 3, 115);
      break;
    case 'Titles':
      x.font = '700 64px "Space Grotesk", sans-serif'; x.textAlign = 'center'; x.fillText('Aa', 128, 80);
      r(50, 110, 156, 8);
      break;
    case 'Transitions': {
      const gr = x.createLinearGradient(40, 0, 216, 0);
      gr.addColorStop(0, color); gr.addColorStop(1, '#ffffff');
      x.fillStyle = gr; r(40, 45, 176, 60);
      x.strokeStyle = '#05070c'; x.beginPath(); x.moveTo(40, 105); x.lineTo(216, 45); x.stroke();
      break;
    }
    case 'Audio':
      x.beginPath();
      for (let i = 0; i < 256; i += 3) { const a = Math.sin(i * 0.21) * Math.sin(i * 0.033) * 50; x.moveTo(i, 75 - a); x.lineTo(i, 75 + a); }
      x.stroke();
      break;
    case 'Captions':
      x.globalAlpha = 0.35; r(20, 20, 216, 80); x.globalAlpha = 1;
      x.fillStyle = '#fff'; r(50, 112, 156, 10); r(80, 128, 96, 10);
      break;
    case 'TikTok posting':
      x.strokeRect(100, 12, 56, 126);
      x.beginPath(); x.moveTo(120, 55); x.lineTo(142, 75); x.lineTo(120, 95); x.closePath(); x.fill();
      r(106, 128, 30, 4);
      break;
    default:
      [[70, 75], [128, 75], [186, 75]].forEach(([a, b], i) => {
        x.beginPath(); x.arc(a, b, 26, 0, Math.PI * 2); x.stroke();
        x.beginPath(); x.arc(a + (i - 1) * 6, b - 6, 6, 0, Math.PI * 2); x.fill();
      });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// A smooth photo-studio sky for chrome to reflect: bright top, soft grey
// horizon, dark floor, and a few long softbox strips for crisp highlights.
function studioEnv() {
  const env = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 64, 32);
  const col = [];
  const pos = geo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    // Bright sky, a dark band at the horizon and a dim floor give chrome its contrast.
    if (y > 0.12) { const k = Math.pow((y - 0.12) / 0.88, 0.6); c.setRGB(0.25 + k * 0.75, 0.27 + k * 0.73, 0.32 + k * 0.68); }
    else if (y > -0.05) c.setRGB(0.06, 0.07, 0.09);
    else c.setRGB(0.18 + y * 0.1, 0.19 + y * 0.1, 0.22 + y * 0.1);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const strip = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  strip.color.multiplyScalar(5);
  for (const [x, y, z, ry, w, h] of [
    [-30, 18, 0, Math.PI / 2, 40, 4], [30, 10, -10, -Math.PI / 2, 40, 3], [0, 14, 32, Math.PI, 30, 3],
    [0, 24, -32, 0, 44, 2], [-24, 6, 24, Math.PI * 0.75, 16, 1.5], [24, 28, 20, -Math.PI * 0.75, 12, 6],
  ]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), strip);
    m.position.set(x, y, z); m.rotation.y = ry;
    env.add(m);
  }
  // Overhead light bars, so floors and walls seen from above catch streaks of light.
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(70, 1.6), strip);
    bar.position.set(0, 34, i * 9);
    bar.rotation.x = Math.PI / 2;
    env.add(bar);
  }
  const top = new THREE.Mesh(new THREE.CircleGeometry(12, 48), strip);
  top.position.y = 40; top.rotation.x = Math.PI / 2;
  env.add(top);
  return env;
}

// A true mirror floor that reflects the agents, desks and walls, tinted silver.
function mirror(w, d, x, y, z) {
  const px = Math.min(devicePixelRatio, 2);
  const m = new Reflector(new THREE.PlaneGeometry(w, d), {
    textureWidth: Math.round(1024 * px * (w / Math.max(w, d))),
    textureHeight: Math.round(1024 * px * (d / Math.max(w, d))),
    color: '#c3c8d0',
  });
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  // A thin polished-silver glaze over the mirror so it also catches the
  // studio light instead of only the dark night sky.
  const glaze = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshPhysicalMaterial({
    color: '#d9dde3', metalness: 1, roughness: 0.06, clearcoat: 1, envMapIntensity: 1.6,
    transparent: true, opacity: 0.55, depthWrite: false,
  }));
  glaze.position.z = 0.004;
  glaze.receiveShadow = true;
  m.add(glaze);
  return m;
}

// Clean emblem for the back of each screen: a simple line icon in the
// agent's color over a small, quiet role name.
function emblemTexture(role, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 226;
  const x = c.getContext('2d');
  x.fillStyle = '#0d1016';
  x.beginPath(); x.roundRect(6, 6, 500, 214, 34); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.14)'; x.lineWidth = 3; x.stroke();
  x.save();
  x.translate(256, 96);
  x.strokeStyle = color; x.fillStyle = color; x.lineWidth = 9; x.lineCap = 'round'; x.lineJoin = 'round';
  x.shadowColor = color; x.shadowBlur = 18;
  const circ = (cx, cy, r, fill) => { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); fill ? x.fill() : x.stroke(); };
  const line = (...p) => { x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke(); };
  switch (role) {
    case 'Analyzer': circ(-10, -8, 34); line(16, 18, 44, 46); break;
    case 'Clipping': circ(-28, 30, 16); circ(28, 30, 16); line(-18, 18, 30, -50); line(18, 18, -30, -50); break;
    case 'Titles': line(-44, -40, 44, -40); line(0, -40, 0, 46); line(-22, 46, 22, 46); break;
    case 'Transitions': x.strokeRect(-56, -36, 64, 64); x.globalAlpha = 0.55; x.fillRect(-8, -12, 64, 64); break;
    case 'Captions': x.beginPath(); x.roundRect(-58, -42, 116, 74, 16); x.stroke(); line(-34, -14, 34, -14); line(-22, 8, 22, 8); line(-10, 32, -24, 50); break;
    case 'TikTok posting': x.beginPath(); x.roundRect(-30, -50, 60, 100, 12); x.stroke(); line(0, 22, 0, -24); line(-16, -8, 0, -24, 16, -8); break;
    default: x.globalAlpha = 0.85; circ(-20, -12, 28); circ(20, -12, 28); circ(0, 22, 28);
  }
  x.restore();
  x.fillStyle = '#b9c1cf';
  x.font = '500 30px Inter, sans-serif';
  x.textAlign = 'center';
  x.fillText(role, 256, 192);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Film strip texture: silver base, sprocket holes along both edges, and
// darker frames in the middle. The alpha map cuts the holes out.
function filmTextures() {
  const make = (alpha) => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = alpha ? '#fff' : '#d9dde4';
    x.fillRect(0, 0, 512, 128);
    x.fillStyle = alpha ? '#000' : '#1a1e26';
    for (let i = 0; i < 16; i++) {
      x.beginPath(); x.roundRect(i * 32 + 9, 8, 14, 16, 3); x.fill();
      x.beginPath(); x.roundRect(i * 32 + 9, 104, 14, 16, 3); x.fill();
    }
    if (!alpha) {
      x.fillStyle = '#5d6676';
      for (let i = 0; i < 4; i++) { x.beginPath(); x.roundRect(i * 128 + 8, 34, 112, 60, 6); x.fill(); }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    if (!alpha) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: make(false), alpha: make(true) };
}

// A flat ribbon following a curve, width measured along world Y.
function ribbon(curve, width, segs = 120) {
  const pos = [], uv = [], idx = [];
  const pts = curve.getSpacedPoints(segs);
  const up = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const p = pts[i];
    const t = curve.getTangentAt(i / segs);
    // Edge direction: perpendicular to the tangent, within the reel plane.
    up.set(-t.y, t.x, 0).normalize().multiplyScalar(width / 2);
    pos.push(p.x - up.x, p.y - up.y, p.z, p.x + up.x, p.y + up.y, p.z);
    uv.push(i / segs, 0, i / segs, 1);
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Two chrome film reels joined by a looping strip of film, with a loose tail
// curling off one side. The reels spin, the film runs and the whole thing bobs.
function filmEmblem(chromeMat) {
  const group = new THREE.Group();
  group.scale.setScalar(0.85);
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.55; // lean back so it faces the overhead camera
  group.add(tilt);

  const R = 1.15;
  const reelShape = new THREE.Shape();
  reelShape.absarc(0, 0, R, 0, Math.PI * 2, false);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55, R * 0.26, 0, Math.PI * 2, true);
    reelShape.holes.push(h);
  }
  const hub = new THREE.Path();
  hub.absarc(0, 0, R * 0.1, 0, Math.PI * 2, true);
  reelShape.holes.push(hub);
  const reelGeo = new THREE.ExtrudeGeometry(reelShape, { depth: 0.14, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3, curveSegments: 48 });
  reelGeo.translate(0, 0, -0.07);
  const rimGeo = new THREE.TorusGeometry(R * 0.98, 0.07, 14, 64);
  const capGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.34, 32);
  capGeo.rotateX(Math.PI / 2);

  const reels = [-1.45, 1.45].map((x) => {
    const r = new THREE.Group();
    r.position.x = x;
    const disc = new THREE.Mesh(reelGeo, chromeMat);
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    const cap = new THREE.Mesh(capGeo, chromeMat);
    disc.castShadow = true;
    r.add(disc, rim, cap);
    tilt.add(r);
    return r;
  });

  const { map, alpha } = filmTextures();
  const filmMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', map, alphaMap: alpha, alphaTest: 0.5, metalness: 1, roughness: 0.12,
    clearcoat: 1, envMapIntensity: 1.6, side: THREE.DoubleSide,
  });
  map.repeat.set(7, 1); alpha.repeat.set(7, 1);

  // Loop wrapping round both reels (a stadium shape) plus a curling tail.
  const ry = R + 0.12, rx = 1.45;
  const loopPts = [];
  for (let i = 0; i <= 24; i++) { const a = Math.PI / 2 - (i / 24) * Math.PI; loopPts.push(new THREE.Vector3(rx + Math.cos(a) * ry, Math.sin(a) * ry, 0.02)); }
  for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 - (i / 24) * Math.PI; loopPts.push(new THREE.Vector3(-rx + Math.cos(a) * ry, Math.sin(a) * ry, 0.02)); }
  const loop = new THREE.CatmullRomCurve3(loopPts, true);
  const loopMesh = new THREE.Mesh(ribbon(loop, 0.5, 200), filmMat);
  tilt.add(loopMesh);

  const tailMat = filmMat.clone();
  tailMat.map = map.clone(); tailMat.alphaMap = alpha.clone();
  tailMat.map.repeat.set(2.5, 1); tailMat.alphaMap.repeat.set(2.5, 1);
  tailMat.map.needsUpdate = tailMat.alphaMap.needsUpdate = true;
  const tail = new THREE.CatmullRomCurve3([
    new THREE.Vector3(rx + ry, 0, 0.02),
    new THREE.Vector3(rx + ry + 0.5, -0.6, 0.3),
    new THREE.Vector3(rx + ry + 0.2, -1.4, 0.5),
    new THREE.Vector3(rx + ry + 0.8, -1.8, 0.4),
  ]);
  tilt.add(new THREE.Mesh(ribbon(tail, 0.5, 80), tailMat));

  return {
    group,
    update(t) {
      reels.forEach((r) => { r.rotation.z = -t * 1.4; });
      map.offset.x = -t * 0.35; alpha.offset.x = map.offset.x;
      tailMat.map.offset.x = -t * 0.35; tailMat.alphaMap.offset.x = tailMat.map.offset.x;
      group.position.y = 4.4 + Math.sin(t * 1.2) * 0.18;
      group.rotation.y = Math.sin(t * 0.5) * 0.12;
      tilt.rotation.z = Math.sin(t * 0.8) * 0.03;
    },
  };
}

// High-contrast "liquid metal" surroundings used only for the agents' chrome:
// a near-black sky cut by bright white bands at many angles, so every curve
// of a bot shows sharp black-and-white reflections like poured mercury.
function liquidEnv() {
  const env = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 64, 32);
  const col = [];
  const pos = geo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    const k = y > 0 ? 0.08 + Math.pow(y, 3) * 0.9 : 0.35 + y * 0.3;
    c.setRGB(k, k * 1.02, k * 1.06);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const white = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(6), side: THREE.DoubleSide });
  const bands = [
    [0, 8, -40, 0, 0, 80, 3], [0, 3, 40, 0, 0, 80, 2], [-40, 12, 0, 0.3, Math.PI / 2, 70, 2.5],
    [40, 18, 5, -0.4, -Math.PI / 2, 70, 1.5], [20, 30, 25, 0.9, -0.8, 50, 2], [-25, 24, -20, -0.7, 0.6, 45, 1.2],
    [0, 38, 0, Math.PI / 2, 0, 30, 6], [-30, -6, 30, 0.2, 2.3, 60, 1.5],
  ];
  for (const [x, y, z, rz, ry, w, h] of bands) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), white);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    m.rotateZ(rz + ry * 0.3);
    env.add(m);
  }
  return env;
}

export function buildWorld(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#d7dbe2');
  scene.fog = new THREE.Fog('#d7dbe2', 50, 110);

  // Reflection maps need a live renderer; without one the world is still
  // built so routes and desks exist for the sim and graph.
  let liquid = null;
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(studioEnv(), 0.02).texture;
    liquid = pmrem.fromScene(liquidEnv(), 0).texture;
  }

  scene.add(new THREE.HemisphereLight('#b8c6ff', '#1a1420', 0.6));
  const sun = new THREE.DirectionalLight('#ffffff', 1.6);
  sun.position.set(12, 30, 14);
  sun.target.position.set(8, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 20, bottom: -20, near: 1, far: 80 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  const steel = new THREE.MeshStandardMaterial({ color: '#2a2f3a', metalness: 0.85, roughness: 0.35 });
  const polished = new THREE.MeshStandardMaterial({ color: '#c9ced8', metalness: 1, roughness: 0.12 });
  // Silver chrome for the video wing: mirror-polished trim and walls, a
  // slightly softer polish on the floor so it doesn't blind the view.
  const silver = new THREE.MeshPhysicalMaterial({ color: '#f2f4f7', metalness: 1, roughness: 0.015, clearcoat: 1, clearcoatRoughness: 0.01, envMapIntensity: 2 });
  const silverFloor = new THREE.MeshPhysicalMaterial({ color: '#b4bac4', metalness: 1, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 });
  // White chrome ground: bright, polished, with soft streaks from the studio lights.
  const darkChrome = new THREE.MeshPhysicalMaterial({ color: '#2b3038', metalness: 1, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8 });
  const darkFloor = new THREE.MeshPhysicalMaterial({ color: '#f6f7fa', metalness: 1, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.3 });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), darkFloor);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const grid = new THREE.GridHelper(120, 120, '#c2c8d2', '#cdd2da');
  grid.position.y = 0.005;
  scene.add(grid);

  // Central hub dais, sized for the giant Group Leader.
  const [hx, hz] = LEADER.pos;
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.1, 0.3, 96), steel);
  dais.position.set(hx, 0.15, hz); dais.receiveShadow = true;
  scene.add(dais);
  const daisTop = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.02, 96), new THREE.MeshStandardMaterial({ color: '#1b2030', metalness: 0.6, roughness: 0.4 }));
  daisTop.position.set(hx, 0.31, hz); daisTop.receiveShadow = true;
  scene.add(daisTop);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(5.95, 0.08, 10, 140), polished);
  rim.rotation.x = Math.PI / 2; rim.position.set(hx, 0.31, hz);
  scene.add(rim);
  const glowRing = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.82, 80), new THREE.MeshBasicMaterial({ color: '#cfe0ff', transparent: true, opacity: 0.55 }));
  glowRing.rotation.x = -Math.PI / 2; glowRing.position.set(hx, 0.33, hz);
  scene.add(glowRing);


  // Future sector pads, linked to the hub by faint dashed stubs.
  for (const f of FUTURE_PADS) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.06, 48), new THREE.MeshStandardMaterial({ color: '#e4e7ec', metalness: 0.9, roughness: 0.2 }));
    pad.position.set(f.pos[0], 0.03, f.pos[1]);
    scene.add(pad);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.2, 48), new THREE.MeshBasicMaterial({ color: '#9aa3b2' }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(f.pos[0], 0.07, f.pos[1]);
    scene.add(ring);
    const lbl = textPlane('+ ' + f.label, { w: 3.6, h: 0.7, size: 150, color: '#6c7587' });
    lbl.position.set(f.pos[0], 0.08, f.pos[1]);
    scene.add(lbl);
    const pts = [V(hx, hz, 0.04), V(f.pos[0], f.pos[1], 0.04)];
    const dir = pts[1].clone().sub(pts[0]).normalize();
    pts[0].addScaledVector(dir, 6.3); pts[1].addScaledVector(dir, -2.2);
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: '#9aa3b2', dashSize: 0.4, gapSize: 0.3 }));
    ln.computeLineDistances();
    scene.add(ln);
  }

  const stations = {};
  const sectors = [];
  const emblems = [];

  for (const s of SECTORS) {
    const [cx, cz] = s.center, [w, d] = s.size;
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const accent = silver;

    // Corridor from hub to door.
    const corLen = s.door[0] - 3.2;
    const cor = new THREE.Mesh(new THREE.BoxGeometry(corLen, 0.12, 3), silverFloor);
    cor.position.set(3.2 + corLen / 2, 0.06, s.door[1]);
    cor.receiveShadow = true;
    scene.add(cor);
    scene.add(mirror(corLen, 3, 3.2 + corLen / 2, 0.121, s.door[1]));
    for (const side of [-1.45, 1.45]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(corLen, 0.03, 0.07), accent);
      strip.position.set(3.2 + corLen / 2, 0.13, s.door[1] + side);
      scene.add(strip);
    }

    // Room floor.
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), silverFloor);
    floor.position.set(cx, 0.07, cz); floor.receiveShadow = true;
    scene.add(floor);
    scene.add(mirror(w, d, cx, 0.141, cz));

    // Low chrome walls with a lit top edge; a gap on the hub side for the door.
    const wallH = 1.1, wallT = 0.25;
    const walls = [
      [cx, z0, w, wallT], [cx, z1, w, wallT], [x1, cz, wallT, d],
      [x0, z0 + (d / 2 - 1.6) / 2, wallT, d / 2 - 1.6], [x0, z1 - (d / 2 - 1.6) / 2, wallT, d / 2 - 1.6],
    ];
    // Dark mirror-chrome walls with a bright rounded chrome rail on top and a
    // thin glowing baseline, so the room edge pops against the white floor.
    for (const [wx, wz, ww, wd] of walls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, wallH, wd), darkChrome);
      wall.position.set(wx, wallH / 2 + 0.14, wz); wall.castShadow = true; wall.receiveShadow = true;
      scene.add(wall);
      const len = Math.max(ww, wd);
      const rail = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, len, 8, 20), silver);
      rail.rotation.set(ww > wd ? 0 : Math.PI / 2, 0, ww > wd ? Math.PI / 2 : 0);
      rail.position.set(wx, wallH + 0.2, wz);
      rail.castShadow = true;
      scene.add(rail);
      const base = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.12, 0.08, wd + 0.12), silver);
      base.position.set(wx, 0.18, wz);
      scene.add(base);
    }

    // Floating chrome film-reel emblem above the back wall, in place of a text label.
    const emblem = filmEmblem(silver);
    emblem.group.position.set(cx, 4.4, z0 - 1.2);
    // Layer 1 is seen by the main camera only: no mirror reflection, no shadow.
    emblem.group.traverse((o) => { o.layers.set(1); o.castShadow = false; });
    scene.add(emblem.group);
    emblems.push(emblem);

    // Two rows of desks. Each agent stands behind its desk facing the viewer,
    // with its screen turned toward it and a clean emblem on the screen's back.
    const ROW_Z = { back: cz - 1.7, front: cz + 3.6 };
    const aisleZ = cz + 0.25;
    for (const a of s.agents) {
      const [dx, row] = a.desk;
      const deskZ = ROW_Z[row];
      const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 1.0), silver);
      desk.position.set(dx, 0.95, deskZ); desk.castShadow = true; desk.receiveShadow = true;
      scene.add(desk);
      for (const lx of [-0.9, 0.9]) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.8), silver);
        l.position.set(dx + lx, 0.55, deskZ);
        scene.add(l);
      }
      const monZ = deskZ + 0.3;
      // Screen assembly, leaned back so its emblem faces up toward the camera.
      const screen = new THREE.Group();
      screen.position.set(dx, 1.0, monZ);
      screen.rotation.x = -0.5;
      scene.add(screen);
      const monitorMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: monitorTexture(a.role, a.color), emissiveIntensity: 0.45 });
      const mon = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.72), monitorMat);
      mon.position.set(0, 0.44, -0.035);
      mon.rotation.y = Math.PI; // screen faces the agent
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.82, 0.06), silver);
      back.position.set(0, 0.44, 0);
      back.castShadow = true;
      const plateMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: emblemTexture(a.role, a.color), emissiveIntensity: 0.9, transparent: true });
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.69), plateMat);
      plate.position.set(0, 0.44, 0.032);
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 12), silver);
      hinge.rotation.z = Math.PI / 2;
      hinge.position.y = 0.03;
      screen.add(mon, back, plate, hinge);

      const standZ = deskZ - 1.1;
      stations[a.id] = {
        stand: V(dx, standZ),
        gapX: row === 'back' ? dx - 1.8 : null,
        face: V(dx, deskZ + 3),
        monitorMat,
        plateMat,
      };
    }

    sectors.push({
      def: s,
      doorIn: V(s.door[0] + 1.2, aisleZ),
      aisleZ,
      backZone: ROW_Z.back + 0.6,
      doorOut: V(s.door[0] - 1.0, s.door[1]),
      hubEdge: V(2.4, s.door[1]),
    });
  }

  // Spots around the leader where visiting agents stand.
  const leaderSpot = (i, n) => {
    // Evenly spaced in a full circle around the Group Leader; spot 0 faces the corridor.
    const a = (i / n) * Math.PI * 2;
    return V(hx + Math.cos(a) * LEADER_RING, hz + Math.sin(a) * LEADER_RING);
  };

  return { scene, liquid, stations, sectors, leaderSpot, glowRing, emblems, leaderPos: V(LEADER.pos[0], LEADER.pos[1]) };
}

// Waypoints between two points. Inside the room, agents use the aisle
// between the two rows of desks (back-row agents step through the gap beside
// their desk); between the room and the hub they go through the door and corridor.
const LEADER_RING = 3.6;

export function route(world, sector, from, to, off = 0) {
  const inRoom = (p) => p.x > sector.def.door[0];
  const az = sector.aisleZ + off;
  const V3 = (x, z) => new THREE.Vector3(x, 0, z);
  const lane = (p) => {
    for (const st of Object.values(world.stations)) {
      if (st.stand.distanceTo(p) < 0.3) return st.gapX != null ? [V3(st.gapX, p.z), V3(st.gapX, az)] : [V3(p.x, az)];
    }
    if (p.z < sector.backZone) {
      // Somewhere in the back row: step to the nearest gap, then the aisle.
      const gaps = Object.values(world.stations).filter((st) => st.gapX != null).map((st) => st.gapX);
      const gx = gaps.reduce((b, g) => (Math.abs(g - p.x) < Math.abs(b - p.x) ? g : b), gaps[0]);
      return [V3(gx, p.z), V3(gx, az)];
    }
    return [V3(p.x, az)];
  };
  // Each agent keeps its own lane through the door and corridor too.
  const doorIn = V3(sector.doorIn.x, az), doorOut = V3(sector.doorOut.x, sector.doorOut.z + off * 0.8);
  const hubEdge = V3(sector.hubEdge.x, sector.hubEdge.z + off * 0.8);
  // On the hub, walk around the Group Leader instead of through it.
  const C = world.leaderPos;
  const hubArc = (a, b) => {
    const ab = b.clone().sub(a); ab.y = 0;
    const k = Math.max(0, Math.min(1, C.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
    if (a.clone().addScaledVector(ab, k).distanceTo(C) > LEADER_RING - 0.4) return [];
    const ta = Math.atan2(a.z - C.z, a.x - C.x), tb = Math.atan2(b.z - C.z, b.x - C.x);
    let dt = Math.atan2(Math.sin(tb - ta), Math.cos(tb - ta));
    const steps = Math.max(1, Math.ceil(Math.abs(dt) / 0.45));
    const out = [];
    for (let i = 1; i < steps; i++) {
      const t = ta + (dt * i) / steps;
      out.push(V3(C.x + Math.cos(t) * (LEADER_RING + 0.2), C.z + Math.sin(t) * (LEADER_RING + 0.2)));
    }
    return out;
  };
  const pts = [];
  if (inRoom(from) && inRoom(to)) {
    pts.push(...lane(from), ...lane(to).reverse(), to);
  } else if (inRoom(from)) {
    pts.push(...lane(from), doorIn, doorOut, hubEdge, ...hubArc(hubEdge, to), to);
  } else if (inRoom(to)) {
    pts.push(...hubArc(from, hubEdge), hubEdge, doorOut, doorIn, ...lane(to).reverse(), to);
  } else {
    pts.push(...hubArc(from, to), to);
  }
  return pts;
}
