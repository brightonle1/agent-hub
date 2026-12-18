import * as THREE from 'three';

// An original chunky bean bot in liquid-metal chrome: one seamless mirror
// shell with two small black-chrome eyes, an antenna, mitten fists and short legs.
// The agent's color is only a light tint on the silver, so it still reads as metal.
const SILVER = new THREE.Color('#eef1f5');
export const tint = (c, k = 0.3) => SILVER.clone().lerp(new THREE.Color(c), k);
function chrome(color) {
  return new THREE.MeshPhysicalMaterial({
    color: tint(color), metalness: 1, roughness: 0.0, clearcoat: 1, clearcoatRoughness: 0.0, envMapIntensity: 1.6,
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
    if (def.id === 'leader') { this.mat.envMapIntensity = 1.9; }
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x11151d, metalness: 1, roughness: 0.08, clearcoat: 1 });
    this.glowMat = new THREE.MeshBasicMaterial({ color: def.color });
    // Polished, lighter chrome for the face rim and antenna tip.
    this.trimMat = new THREE.MeshPhysicalMaterial({ color: tint(def.color, 0.75), metalness: 1, roughness: 0.0, clearcoat: 1, envMapIntensity: 1.8 });
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: '#0c0d10', metalness: 1, roughness: 0.02, clearcoat: 1, envMapIntensity: 1.4 });
    this.eyeMat = eyeMat;

    const body = new THREE.Group();
    this.body = body;
    g.add(body);

    // Chunky egg-bean shell: wide at the hips, soft dome on top.
    const prof = [];
    for (let i = 0; i <= 40; i++) {
      const th = (i / 40) * Math.PI;
      const sn = Math.sin(th);
      prof.push(new THREE.Vector2(0.6 * Math.pow(sn, 0.7) * (1 + 0.12 * Math.cos(th)) + 0.0001, 1.1 - 0.95 * Math.cos(th)));
    }
    const shell = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), this.mat);
    shell.scale.set(1, 1, 0.92);
    shell.castShadow = true;
    body.add(shell);
    this.procedural = [shell];

    // Big oval face opening: a glowing bezel in the agent's color around a
    // dark glass screen. Both are ellipsoids pushed through the shell, so the
    // part that pokes out reads as a soft oval.
    const bezel = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.trimMat);
    bezel.scale.set(0.46, 0.41, 0.5);
    bezel.position.set(0, 1.42, 0.06);
    bezel.visible = false;
    body.add(bezel);
    const face = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), glass);
    face.scale.set(0.41, 0.36, 0.535);
    face.position.set(0, 1.42, 0.06);
    face.visible = false;
    body.add(face);

    this.eyes = [];
    for (const x of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.09, 4, 12), eyeMat);
      eye.position.set(x, 1.45, 0.49);
      eye.scale.z = 0.7;
      body.add(eye);
      this.eyes.push(eye);
      this.procedural.push(eye);
    }

    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 8), this.mat);
    stalk.position.set(0.1, 2.12, -0.05);
    stalk.rotation.z = -0.25;
    body.add(stalk);
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 20, 14), this.trimMat);
    this.bulb.position.set(0.14, 2.26, -0.05);
    body.add(this.bulb);
    this.procedural.push(stalk, this.bulb);

    // Stubby arms ending in round mitten fists.
    const armGeo = new THREE.CapsuleGeometry(0.19, 0.16, 8, 18);
    const fistGeo = new THREE.SphereGeometry(0.25, 24, 16);
    this.arms = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.6 * s, 1.15, 0);
      const arm = new THREE.Mesh(armGeo, this.mat);
      arm.position.y = -0.2;
      arm.castShadow = true;
      const fist = new THREE.Mesh(fistGeo, this.mat);
      fist.position.y = -0.4;
      fist.scale.set(1, 1.05, 0.9);
      fist.castShadow = true;
      pivot.add(arm, fist);
      pivot.rotation.z = 0.3 * s;
      body.add(pivot);
      this.procedural.push(pivot);
      return pivot;
    });

    // Short legs with rounded feet, hinged at the hip so they can step.
    const legGeo = new THREE.CapsuleGeometry(0.17, 0.1, 6, 14);
    const footGeo = new THREE.SphereGeometry(0.21, 20, 12);
    this.legs = [-1, 1].map((s) => {
      const hip = new THREE.Group();
      hip.position.set(0.24 * s, 0.34, 0);
      const leg = new THREE.Mesh(legGeo, this.mat);
      leg.position.y = -0.16;
      const foot = new THREE.Mesh(footGeo, this.mat);
      foot.scale.set(1, 0.62, 1.3);
      foot.position.set(0, -0.3, 0.06);
      leg.castShadow = foot.castShadow = true;
      hip.add(leg, foot);
      g.add(hip);
      this.procedural.push(hip);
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
    this.mat.color.copy(tint(c));
    this.trimMat.color.copy(tint(c, 0.75));
    this.ring.material.color.set(c);
  }

  // Swap the built-in bot for a loaded 3D model (see CHARACTER in config.js).
  // Meshes get this agent's tinted chrome unless keepMaterials is set. Clips
  // named Idle, Walk and Work play with the matching state.
  useModel(root, clips, opts) {
    this.procedural.forEach((o) => { o.visible = false; });
    root.scale.setScalar(opts.scale ?? 1);
    root.position.y = opts.yOffset ?? 0;
    root.rotation.y = opts.rotateY ?? 0;
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (!opts.keepMaterials) o.material = this.mat;
    });
    this.body.add(root);
    this.custom = root;
    if (clips?.length) {
      this.mixer = new THREE.AnimationMixer(root);
      this.actions = {};
      for (const c of clips) this.actions[c.name.toLowerCase()] = this.mixer.clipAction(c);
    }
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
    this._best = Infinity;
    this._stuck = 0;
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
      const last = this.path.length === 1;
      const d = target.clone().sub(g.position);
      d.y = 0;
      const dist = d.length();
      const step = this.speed * dt;
      // Corner waypoints only need to be passed near; the final spot is exact.
      const reach = last ? step : Math.max(step, 0.6);
      if (dist <= reach) {
        if (last) { g.position.x = target.x; g.position.z = target.z; }
        this.path.shift();
        this._best = Infinity;
        if (!this.path.length) {
          this.mode = 'idle';
          this.ghost = 0;
          const r = this._resolve; this._resolve = null; r?.();
        }
      } else {
        d.normalize();
        g.position.addScaledVector(d, step);
        this._faceTarget = g.position.clone().add(d);
        moving = true;
        // If others keep us from getting closer for a while, slip past them.
        if (dist < (this._best ?? Infinity) - 0.05) { this._best = dist; this._stuck = 0; }
        else if ((this._stuck = (this._stuck || 0) + dt) > 1.2) { this.ghost = 1.5; this._stuck = 0; this._best = dist; }
      }
    }
    if (this.ghost > 0) this.ghost -= dt;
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
    if (this.mixer) {
      const want = moving ? 'walk' : this.mode === 'work' ? 'work' : 'idle';
      const act = this.actions[want] || this.actions.idle;
      if (act && act !== this._act) { this._act?.fadeOut(0.2); act.reset().fadeIn(0.2).play(); this._act = act; }
      this.mixer.update(dt);
    }
    // Blink.
    const blink = (Math.sin(t * 0.7 + this.phase * 0.01) > 0.995) ? 0.15 : 1;
    this.eyes.forEach((e) => { e.scale.y = blink; });

    // Desk monitor brightens while working.
    if (this.home?.monitorMat) {
      const m = this.home.monitorMat;
      const want = this.mode === 'work' ? 1.6 + Math.sin(t * 6) * 0.2 : 0.45;
      m.emissiveIntensity += (want - m.emissiveIntensity) * Math.min(1, dt * 4);
      const pm = this.home.plateMat;
      if (pm) pm.emissiveIntensity += ((this.mode === 'work' ? 1.5 : 0.9) - pm.emissiveIntensity) * Math.min(1, dt * 4);
    }
    this.ring.rotation.z += dt;
  }
}
