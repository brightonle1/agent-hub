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

export function buildWorld(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a0c11');
  scene.fog = new THREE.Fog('#0a0c11', 45, 95);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnv(), 0.02).texture;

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
  const darkFloor = new THREE.MeshStandardMaterial({ color: '#12151c', metalness: 0.4, roughness: 0.75 });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), darkFloor);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const grid = new THREE.GridHelper(120, 120, '#1c2230', '#161a24');
  grid.position.y = 0.005;
  scene.add(grid);

  // Central hub dais.
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.9, 0.3, 64), steel);
  dais.position.y = 0.15; dais.receiveShadow = true;
  scene.add(dais);
  const daisTop = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 0.02, 64), new THREE.MeshStandardMaterial({ color: '#1b2030', metalness: 0.6, roughness: 0.4 }));
  daisTop.position.y = 0.31; daisTop.receiveShadow = true;
  scene.add(daisTop);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.75, 0.06, 8, 96), polished);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.31;
  scene.add(rim);
  const glowRing = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.5, 64), new THREE.MeshBasicMaterial({ color: '#cfe0ff', transparent: true, opacity: 0.55 }));
  glowRing.rotation.x = -Math.PI / 2; glowRing.position.y = 0.33;
  scene.add(glowRing);
  const hubLabel = textPlane('Orchestrator', { w: 4, h: 0.7, size: 170, color: '#8c97ab' });
  hubLabel.position.set(0, 0.34, 3.4);
  scene.add(hubLabel);


  // Future sector pads, linked to the hub by faint dashed stubs.
  for (const f of FUTURE_PADS) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.06, 48), new THREE.MeshStandardMaterial({ color: '#161b26', metalness: 0.5, roughness: 0.6, transparent: true, opacity: 0.8 }));
    pad.position.set(f.pos[0], 0.03, f.pos[1]);
    scene.add(pad);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.2, 48), new THREE.MeshBasicMaterial({ color: '#56627c' }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(f.pos[0], 0.07, f.pos[1]);
    scene.add(ring);
    const lbl = textPlane('+ ' + f.label, { w: 3.6, h: 0.7, size: 150, color: '#7d89a3' });
    lbl.position.set(f.pos[0], 0.08, f.pos[1]);
    scene.add(lbl);
    const pts = [V(0, 0, 0.04), V(f.pos[0], f.pos[1], 0.04)];
    const dir = pts[1].clone().sub(pts[0]).normalize();
    pts[0].addScaledVector(dir, 4.9); pts[1].addScaledVector(dir, -2.2);
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: '#3a4458', dashSize: 0.4, gapSize: 0.3 }));
    ln.computeLineDistances();
    scene.add(ln);
  }

  const stations = {};
  const sectors = [];

  for (const s of SECTORS) {
    const [cx, cz] = s.center, [w, d] = s.size;
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const accent = silver;

    // Corridor from hub to door.
    const corLen = s.door[0] - 4.4;
    const cor = new THREE.Mesh(new THREE.BoxGeometry(corLen, 0.12, 3), silverFloor);
    cor.position.set(4.4 + corLen / 2, 0.06, s.door[1]);
    cor.receiveShadow = true;
    scene.add(cor);
    scene.add(mirror(corLen, 3, 4.4 + corLen / 2, 0.121, s.door[1]));
    for (const side of [-1.45, 1.45]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(corLen, 0.03, 0.07), accent);
      strip.position.set(4.4 + corLen / 2, 0.13, s.door[1] + side);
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
    for (const [wx, wz, ww, wd] of walls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, wallH, wd), silver);
      wall.position.set(wx, wallH / 2 + 0.14, wz); wall.castShadow = true; wall.receiveShadow = true;
      scene.add(wall);
      const top = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.02, 0.05, wd + 0.02), accent);
      top.position.set(wx, wallH + 0.16, wz);
      scene.add(top);
    }

    const title = textPlane(s.name, { w: 7, h: 0.8, size: 76, color: '#aeb9cc' });
    title.position.set(cx, 0.02, z1 + 1.0);
    scene.add(title);

    // Huddle table in the middle where agents swarm.
    const table = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.1, 48), silver);
    table.position.set(cx, 0.9, cz); table.castShadow = true;
    scene.add(table);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 0.8, 24), silver);
    leg.position.set(cx, 0.5, cz);
    scene.add(leg);
    const holo = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.9, 40, 1, true), new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
    holo.position.set(cx, 1.4, cz);
    scene.add(holo);

    const huddle = (i, n) => {
      const a = (i / n) * Math.PI * 2;
      return V(cx + Math.cos(a) * 2.3, cz + Math.sin(a) * 2.3);
    };

    for (const a of s.agents) {
      const [dx, side] = a.desk;
      const sgn = side === 'n' ? -1 : 1;
      const deskZ = (side === 'n' ? z0 : z1) - sgn * 0.9;
      const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.0), silver);
      desk.position.set(dx, 0.95, deskZ); desk.castShadow = true; desk.receiveShadow = true;
      scene.add(desk);
      for (const lx of [-1.1, 1.1]) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.8), silver);
        l.position.set(dx + lx, 0.55, deskZ);
        scene.add(l);
      }
      const trim = new THREE.MeshBasicMaterial({ color: a.color });
      const edge = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.03, 0.04), silver);
      edge.position.set(dx, 0.95, deskZ - sgn * 0.5);
      scene.add(edge);

      const monitorMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: monitorTexture(a.role, a.color), emissiveIntensity: 0.45 });
      const mon = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.0), monitorMat);
      mon.position.set(dx, 1.65, deskZ + sgn * 0.25);
      mon.rotation.y = side === 'n' ? 0 : Math.PI;
      scene.add(mon);
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 0.06), silver);
      back.position.set(dx, 1.65, deskZ + sgn * 0.29);
      scene.add(back);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), silver);
      stand.position.set(dx, 1.12, deskZ + sgn * 0.29);
      scene.add(stand);

      const plate = textPlane(a.role, { w: 2.6, h: 0.55, size: 150, color: '#1d222c' });
      plate.position.set(dx, 0.16, deskZ - sgn * 2.7);
      scene.add(plate);

      stations[a.id] = {
        stand: V(dx, deskZ - sgn * 1.05),
        face: V(dx, deskZ + sgn * 2),
        monitorMat,
        trim,
      };
    }

    sectors.push({
      def: s,
      doorIn: V(s.door[0] + 1.2, s.door[1]),
      doorOut: V(s.door[0] - 1.0, s.door[1]),
      hubEdge: V(4.2, s.door[1]),
      table: V(cx, cz),
      huddle,
    });
  }

  // Spots around the leader where visiting agents stand.
  const leaderSpot = (i, n) => {
    const a = (i - (n - 1) / 2) * 0.42;
    return V(Math.cos(a) * 2.1, Math.sin(a) * 2.1);
  };

  return { scene, stations, sectors, leaderSpot, glowRing, leaderPos: V(LEADER.pos[0], LEADER.pos[1]) };
}

// Waypoints between two points, routed through the door and corridor when
// crossing between the hub and a room, and around the huddle table inside.
export function route(world, sector, from, to) {
  const inRoom = (p) => p.x > sector.def.door[0];
  const pts = [];
  const around = (a, b) => {
    const t = sector.table;
    const ab = b.clone().sub(a);
    const len2 = ab.lengthSq() || 1;
    const k = Math.max(0, Math.min(1, t.clone().sub(a).dot(ab) / len2));
    const near = a.clone().addScaledVector(ab, k);
    const off = near.clone().sub(t);
    if (off.length() < 2.0) {
      if (off.length() < 0.01) off.set(0, 0, 1);
      off.y = 0;
      return [t.clone().add(off.normalize().multiplyScalar(2.6))];
    }
    return [];
  };
  if (inRoom(from) && inRoom(to)) {
    pts.push(...around(from, to), to);
  } else if (inRoom(from) && !inRoom(to)) {
    pts.push(...around(from, sector.doorIn), sector.doorIn, sector.doorOut, sector.hubEdge, to);
  } else if (!inRoom(from) && inRoom(to)) {
    pts.push(sector.hubEdge, sector.doorOut, sector.doorIn, ...around(sector.doorIn, to), to);
  } else {
    pts.push(to);
  }
  return pts;
}
