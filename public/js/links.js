// Handoff links: when one agent passes work to another, a chrome glass tube
// arcs between them and a glowing light runs through it from the sender to
// the receiver, with a tag saying what was passed. Links stay up, following
// the agents as they move, until the crew heads out to the Group Leader;
// then they fade and the next round starts fresh. A repeat handoff between
// the same pair reuses its tube and sends another light.
import * as THREE from 'three';

const SEG = 40;          // tube segments along the arc
const RADIUS = 0.14;
const PULSE_SEC = 1.1;   // time for a light to travel the tube
const TRAIL = 7;         // glow beads behind the light

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

export class Links {
  constructor(scene, { envMap, labels, onChange } = {}) {
    this.scene = scene;
    this.envMap = envMap;
    this.labels = labels;     // HTML container for the "what" tags
    this.onChange = onChange; // (from, to, live) for the graph view
    this.links = new Map();   // "a|b" (sorted) -> link
  }

  key(a, b) { return [a.id, b.id].sort().join('|'); }

  // a hands `what` to b.
  send(a, b, what) {
    const k = this.key(a, b);
    let l = this.links.get(k);
    if (!l || l.fading) {
      if (l) this._dispose(l);
      l = this._make(a, b);
      this.links.set(k, l);
    }
    l.from = a; l.to = b;
    l.what = what;
    l.pulses.push({ t: 0 });
    l.tag.querySelector('b').textContent = what;
    l.tag.querySelector('span').textContent = `${a.def.name} → ${b.def.name}`;
    l.tag.style.setProperty('--a', a.def.color);
    l.tag.style.setProperty('--b', b.def.color);
    l.tag.classList.add('fresh');
    l.fresh = 2.5;
    this.onChange?.(a.id, b.id, true, what);
  }

  // Everyone is heading to the leader: let the links go.
  clear() {
    for (const l of this.links.values()) if (!l.fading) { l.fading = 0.0001; this.onChange?.(l.from.id, l.to.id, false); }
  }

  _make(a, b) {
    const group = new THREE.Group();
    // Outer chrome glass tube: polished, mostly clear so the light shows through.
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: '#c9d1de', metalness: 1, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02,
      transparent: true, opacity: 0.55, envMap: this.envMap, envMapIntensity: 1.8, depthWrite: false,
    });
    // Inner core: a thin glowing line in the sender's color.
    const coreMat = new THREE.MeshBasicMaterial({ color: a.def.color, transparent: true, opacity: 0.9, depthWrite: false });
    const shell = new THREE.Mesh(new THREE.BufferGeometry(), shellMat);
    const core = new THREE.Mesh(new THREE.BufferGeometry(), coreMat);
    shell.renderOrder = 2; core.renderOrder = 3;
    group.add(core, shell);
    // Chrome collars where the tube meets each agent.
    const collarGeo = new THREE.TorusGeometry(RADIUS * 1.7, RADIUS * 0.45, 10, 24);
    const collarMat = new THREE.MeshPhysicalMaterial({ color: '#f4f6fa', metalness: 1, roughness: 0.03, clearcoat: 1, envMap: this.envMap, envMapIntensity: 1.8 });
    const collars = [new THREE.Mesh(collarGeo, collarMat), new THREE.Mesh(collarGeo, collarMat)];
    group.add(...collars);
    // The travelling light: a bright head and fading beads behind it.
    const tex = glowTexture();
    const beads = [];
    for (let i = 0; i <= TRAIL; i++) {
      // Normal blending: additive light vanishes on the bright chrome floor.
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: a.def.color, transparent: true, depthWrite: false, depthTest: false }));
      s.renderOrder = 4;
      s.visible = false;
      beads.push(s);
      group.add(s);
    }
    this.scene.add(group);

    const tag = document.createElement('div');
    tag.className = 'linktag';
    tag.innerHTML = '<b></b><span></span>';
    this.labels?.append(tag);

    return {
      group, shell, core, collars, beads, tag, shellMat, coreMat, collarGeo, collarMat,
      from: a, to: b, pulses: [], curve: null, last: null, fading: 0, fresh: 0, glow: 0,
    };
  }

  _curve(l) {
    const p0 = l.from.pos.clone().setY(l.from.id === 'leader' ? 2.6 : 1.35);
    const p2 = l.to.pos.clone().setY(l.to.id === 'leader' ? 2.6 : 1.35);
    const d = p0.distanceTo(p2);
    const mid = p0.clone().lerp(p2, 0.5);
    mid.y += 0.8 + d * 0.22;
    return new THREE.QuadraticBezierCurve3(p0, mid, p2);
  }

  update(dt, camera, w, h, show) {
    const v = new THREE.Vector3();
    for (const [k, l] of this.links) {
      // Rebuild the tube only when an end has moved.
      const sig = `${l.from.pos.x.toFixed(2)},${l.from.pos.z.toFixed(2)},${l.to.pos.x.toFixed(2)},${l.to.pos.z.toFixed(2)}`;
      if (sig !== l.last) {
        l.last = sig;
        l.curve = this._curve(l);
        l.shell.geometry.dispose();
        l.core.geometry.dispose();
        l.shell.geometry = new THREE.TubeGeometry(l.curve, SEG, RADIUS, 12, false);
        l.core.geometry = new THREE.TubeGeometry(l.curve, SEG, RADIUS * 0.45, 8, false);
        for (const [i, t] of [[0, 0.02], [1, 0.98]]) {
          const c = l.collars[i];
          c.position.copy(l.curve.getPointAt(t));
          c.lookAt(c.position.clone().add(l.curve.getTangentAt(t)));
        }
      }

      // Lights travelling from sender to receiver.
      l.glow = Math.max(0, l.glow - dt * 1.2);
      const head = l.pulses[0];
      for (const b of l.beads) b.visible = false;
      if (head) {
        head.t += dt / PULSE_SEC;
        const ca = new THREE.Color(l.from.def.color), cb = new THREE.Color(l.to.def.color);
        l.beads.forEach((b, i) => {
          const t = head.t - i * 0.035;
          if (t < 0 || t > 1) return;
          b.visible = true;
          b.position.copy(l.curve.getPointAt(t));
          const s = (i === 0 ? 1.1 : 0.7 * (1 - i / (TRAIL + 1))) * (1 + Math.sin(t * Math.PI) * 0.25);
          b.scale.setScalar(s);
          b.material.color.copy(ca).lerp(cb, t).lerp(new THREE.Color('#ffffff'), i === 0 ? 0.35 : 0);
          b.material.opacity = i === 0 ? 1 : 0.8 * (1 - i / (TRAIL + 1));
        });
        if (head.t - TRAIL * 0.035 > 1) { l.pulses.shift(); l.glow = 1; }
      }
      // The core brightens as a light arrives, then settles to a steady glow.
      l.coreMat.color.set(l.pulses.length ? l.from.def.color : l.to.def.color);
      const fade = l.fading ? 1 - l.fading : 1;
      l.coreMat.opacity = (0.75 + l.glow * 0.25) * fade;
      l.coreMat.color.lerp(new THREE.Color('#ffffff'), l.glow * 0.5);
      l.shellMat.opacity = 0.55 * fade;

      // Tag at the top of the arc.
      l.fresh = Math.max(0, l.fresh - dt);
      if (l.fresh === 0) l.tag.classList.remove('fresh');
      if (show && l.curve) {
        v.copy(l.curve.getPointAt(0.5)).project(camera);
        const vis = v.z < 1;
        l.tag.style.display = vis ? '' : 'none';
        l.tag.style.opacity = l.fading ? String(1 - l.fading) : '';
        l.tag.style.transform = `translate(-50%,-120%) translate(${(v.x * 0.5 + 0.5) * w}px,${(-v.y * 0.5 + 0.5) * h}px)`;
      } else l.tag.style.display = 'none';

      if (l.fading) {
        l.fading += dt / 0.7;
        if (l.fading >= 1) { this._dispose(l); this.links.delete(k); }
      }
    }
  }

  _dispose(l) {
    this.scene.remove(l.group);
    l.shell.geometry.dispose(); l.core.geometry.dispose(); l.collarGeo.dispose();
    l.shellMat.dispose(); l.coreMat.dispose(); l.collarMat.dispose();
    for (const b of l.beads) b.material.dispose();
    l.tag.remove();
  }
}
