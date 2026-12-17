import * as THREE from 'three';

// An original chunky bean bot: tinted chrome shell, big oval dark-glass
// face screen with LED eyes, a glowing bezel, an antenna, mitten fists and short legs.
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

    // Chunky bean shell.
    const shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.7, 12, 32), this.mat);
    shell.position.y = 1.05;
    shell.scale.set(1, 1, 0.9);
    shell.castShadow = true;
    body.add(shell);

    // Big oval face opening: a glowing bezel in the agent's color around a
    // dark glass screen. Both are ellipsoids pushed through the shell, so the
    // part that pokes out reads as a soft oval.
    const bezel = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.glowMat);
    bezel.scale.set(0.47, 0.43, 0.47);
    bezel.position.set(0, 1.32, 0.07);
    body.add(bezel);
    const face = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), glass);
    face.scale.set(0.42, 0.38, 0.5);
    face.position.set(0, 1.32, 0.07);
    body.add(face);

    this.eyes = [];
    for (const x of [-0.11, 0.11]) {
      const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.08, 4, 10), eyeMat);
      eye.position.set(x, 1.36, 0.555);
      body.add(eye);
      this.eyes.push(eye);
    }

    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 8), this.mat);
    stalk.position.set(0.1, 2.06, -0.05);
    stalk.rotation.z = -0.25;
    body.add(stalk);
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), this.glowMat);
    this.bulb.position.set(0.14, 2.2, -0.05);
    body.add(this.bulb);

    // Stubby arms ending in round mitten fists.
    const armGeo = new THREE.CapsuleGeometry(0.12, 0.22, 6, 14);
    const fistGeo = new THREE.SphereGeometry(0.17, 20, 14);
    this.arms = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.52 * s, 1.2, 0);
      const arm = new THREE.Mesh(armGeo, this.mat);
      arm.position.y = -0.2;
      arm.castShadow = true;
      const fist = new THREE.Mesh(fistGeo, this.mat);
      fist.position.y = -0.42;
      fist.scale.set(1, 1.05, 0.9);
      fist.castShadow = true;
      pivot.add(arm, fist);
      pivot.rotation.z = 0.3 * s;
      body.add(pivot);
      return pivot;
    });

    // Short legs with rounded feet, hinged at the hip so they can step.
    const legGeo = new THREE.CapsuleGeometry(0.13, 0.12, 6, 12);
    const footGeo = new THREE.SphereGeometry(0.17, 16, 10);
    this.legs = [-1, 1].map((s) => {
      const hip = new THREE.Group();
      hip.position.set(0.22 * s, 0.38, 0);
      const leg = new THREE.Mesh(legGeo, this.mat);
      leg.position.y = -0.16;
      const foot = new THREE.Mesh(footGeo, this.mat);
      foot.scale.set(1, 0.62, 1.3);
      foot.position.set(0, -0.3, 0.06);
      leg.castShadow = foot.castShadow = true;
      hip.add(leg, foot);
      g.add(hip);
      return hip;
    });
    this.wave = 4 + Math.random() * 8;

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
    const [L, R] = this.arms;
    const legsTo = (x0, x1) => { this.legs[0].rotation.x = x0; this.legs[1].rotation.x = x1; };
    if (moving) {
      b.position.y = Math.abs(Math.sin(p)) * 0.12;
      b.rotation.z = Math.sin(p) * 0.09;
      b.rotation.x = 0.08;
      L.rotation.set(Math.sin(p) * 0.9, 0, -0.3);
      R.rotation.set(-Math.sin(p) * 0.9, 0, 0.3);
      legsTo(-Math.sin(p) * 0.7, Math.sin(p) * 0.7);
    } else if (this.mode === 'work') {
      b.position.y = Math.abs(Math.sin(p * 0.5)) * 0.03;
      b.rotation.z = 0;
      b.rotation.x = 0.12;
      L.rotation.set(-1.1 + Math.sin(p) * 0.25, 0, -0.2);
      R.rotation.set(-1.1 + Math.sin(p + 1.7) * 0.25, 0, 0.2);
      legsTo(0, 0);
    } else {
      // Idle: gentle bob, and now and then a playful fist pump.
      b.position.y = Math.sin(p) * 0.04;
      b.rotation.z = Math.sin(p * 0.5) * 0.03;
      b.rotation.x = 0;
      this.wave -= dt;
      if (this.wave < -1.6) this.wave = 5 + Math.random() * 9;
      const up = this.wave < 0 ? Math.sin(Math.min(1, -this.wave / 0.3) * Math.PI / 2) : 0;
      L.rotation.set(Math.sin(p) * 0.08, 0, -0.3);
      R.rotation.set(0, 0, 0.3 + up * (2.5 + Math.sin(t * 9) * 0.15));
      b.rotation.z += up * 0.08;
      legsTo(0, 0);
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
