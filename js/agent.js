import * as THREE from 'three';

// An original chunky bean bot: tinted chrome shell, dark glass visor band
// with glowing eyes, a little antenna, stubby arms and feet.
function chrome(color) {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08,
  });
}

export class Agent {
  constructor(def, sector, scale = 1) {
    this.def = def;
    this.id = def.id;
    this.sector = sector;
    this.status = 'Idle';
    this.task = null;
    this.mode = 'idle';
    this.path = [];
    this.speed = 2.8;
    this.phase = Math.random() * 6;
    this.activity = [];
    this.notes = [];
    this.commits = [];
    this.home = null; // set by world: { stand:Vector3, face:Vector3, monitor }

    const g = new THREE.Group();
    g.scale.setScalar(scale);
    this.group = g;
    g.userData.agentId = def.id;

    this.mat = chrome(def.color);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b0f18, metalness: 0.2, roughness: 0.05, clearcoat: 1 });
    this.glowMat = new THREE.MeshBasicMaterial({ color: def.color });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const body = new THREE.Group();
    this.body = body;
    g.add(body);

    const shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.55, 10, 28), this.mat);
    shell.position.y = 1.0;
    shell.scale.set(1, 1, 0.92);
    shell.castShadow = true;
    body.add(shell);

    // Visor band: a slice of a slightly larger sphere wrapped around the front of the head.
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 32, 16, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.34, Math.PI * 0.2),
      glass,
    );
    visor.position.set(0, 1.275, 0);
    visor.scale.set(1.03, 1, 0.97);
    body.add(visor);

    this.eyes = [];
    for (const x of [-0.13, 0.13]) {
      const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.07, 4, 8), eyeMat);
      eye.position.set(x, 1.36, 0.49);
      body.add(eye);
      this.eyes.push(eye);
    }

    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8), this.mat);
    stalk.position.set(0.12, 1.92, 0);
    stalk.rotation.z = -0.25;
    body.add(stalk);
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), this.glowMat);
    this.bulb.position.set(0.16, 2.07, 0);
    body.add(this.bulb);

    const armGeo = new THREE.CapsuleGeometry(0.11, 0.3, 6, 12);
    this.arms = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.5 * s, 1.08, 0);
      const arm = new THREE.Mesh(armGeo, this.mat);
      arm.position.y = -0.18;
      arm.castShadow = true;
      pivot.add(arm);
      pivot.rotation.z = 0.35 * s;
      body.add(pivot);
      return pivot;
    });

    const footGeo = new THREE.SphereGeometry(0.17, 16, 10);
    this.feet = [-1, 1].map((s) => {
      const f = new THREE.Mesh(footGeo, this.mat);
      f.scale.set(1, 0.6, 1.35);
      f.position.set(0.2 * s, 0.1, 0.04);
      f.castShadow = true;
      g.add(f);
      return f;
    });

    // Ground ring shown when selected.
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 0.82, 40),
      new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.9 }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    g.add(this.ring);

    this._resolve = null;
    this._workEnd = 0;
    this._faceTarget = null;
  }

  setColor(c) {
    this.def.color = c;
    this.mat.color.set(c);
    this.glowMat.color.set(c);
    this.ring.material.color.set(c);
    if (this.home?.trim) this.home.trim.color.set(c);
  }

  get pos() { return this.group.position; }

  log(text) {
    this.activity.unshift({ t: new Date(), text });
    this.activity.length = Math.min(this.activity.length, 30);
  }

  // Walk through a list of Vector3 waypoints. Resolves on arrival.
  walk(points, status) {
    if (status) this.status = status;
    this.path = points.map((p) => p.clone());
    this.mode = 'walk';
    return new Promise((r) => { this._resolve = r; });
  }

  // Work in place for `sec` simulated seconds.
  work(sec, status, clock) {
    this.status = status;
    this.mode = 'work';
    this._workEnd = clock.t + sec;
    return new Promise((r) => { this._resolve = r; });
  }

  faceTo(v) { this._faceTarget = v.clone(); }

  idle(status = 'Idle') {
    this.mode = 'idle';
    this.status = status;
  }

  update(dt, clock) {
    const g = this.group;
    const t = clock.t;
    let moving = false;

    if (this.mode === 'walk' && this.path.length) {
      const target = this.path[0];
      const d = target.clone().sub(g.position);
      d.y = 0;
      const dist = d.length();
      const step = this.speed * dt;
      if (dist <= step) {
        g.position.x = target.x; g.position.z = target.z;
        this.path.shift();
        if (!this.path.length) {
          this.mode = 'idle';
          const r = this._resolve; this._resolve = null; r?.();
        }
      } else {
        d.normalize();
        g.position.addScaledVector(d, step);
        this._faceTarget = g.position.clone().add(d);
        moving = true;
      }
    }
    if (this.mode === 'work' && t >= this._workEnd) {
      this.mode = 'idle';
      const r = this._resolve; this._resolve = null; r?.();
    }

    // Turn smoothly toward whatever we face.
    if (this._faceTarget) {
      const want = Math.atan2(this._faceTarget.x - g.position.x, this._faceTarget.z - g.position.z);
      let diff = want - g.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      g.rotation.y += diff * Math.min(1, dt * 10);
    }

    // Animation.
    this.phase += dt * (moving ? 11 : this.mode === 'work' ? 14 : 2.2);
    const p = this.phase;
    const b = this.body;
    if (moving) {
      b.position.y = Math.abs(Math.sin(p)) * 0.12;
      b.rotation.z = Math.sin(p) * 0.09;
      b.rotation.x = 0.08;
      this.arms[0].rotation.x = Math.sin(p) * 0.9;
      this.arms[1].rotation.x = -Math.sin(p) * 0.9;
      this.feet[0].position.z = 0.04 + Math.sin(p) * 0.22;
      this.feet[1].position.z = 0.04 - Math.sin(p) * 0.22;
      this.feet[0].position.y = 0.1 + Math.max(0, Math.sin(p)) * 0.1;
      this.feet[1].position.y = 0.1 + Math.max(0, -Math.sin(p)) * 0.1;
    } else if (this.mode === 'work') {
      b.position.y = Math.abs(Math.sin(p * 0.5)) * 0.03;
      b.rotation.z = 0;
      b.rotation.x = 0.12;
      this.arms[0].rotation.x = -1.1 + Math.sin(p) * 0.25;
      this.arms[1].rotation.x = -1.1 + Math.sin(p + 1.7) * 0.25;
      this.feet.forEach((f) => { f.position.z = 0.04; f.position.y = 0.1; });
    } else {
      b.position.y = Math.sin(p) * 0.04;
      b.rotation.z = Math.sin(p * 0.5) * 0.03;
      b.rotation.x = 0;
      this.arms.forEach((a, i) => { a.rotation.x = Math.sin(p + i) * 0.08; });
      this.feet.forEach((f) => { f.position.z = 0.04; f.position.y = 0.1; });
    }
    // Blink.
    const blink = (Math.sin(t * 0.7 + this.phase * 0.01) > 0.995) ? 0.15 : 1;
    this.eyes.forEach((e) => { e.scale.y = blink; });

    // Desk monitor brightens while working.
    if (this.home?.monitorMat) {
      const m = this.home.monitorMat;
      const want = this.mode === 'work' ? 1.6 + Math.sin(t * 6) * 0.2 : 0.45;
      m.emissiveIntensity += (want - m.emissiveIntensity) * Math.min(1, dt * 4);
    }
    this.ring.rotation.z += dt;
  }
}
