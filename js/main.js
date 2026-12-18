import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LEADER, SECTORS, MODELS, CHARACTER, loadPrefs, savePrefs } from './config.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { buildWorld } from './world.js';
import { Agent } from './agent.js';
import { Graph } from './graph.js';
import { startSim, STAGES } from './sim.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const timeStr = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });

// ---------- Renderer, camera, controls ----------
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
stage.prepend(renderer.domElement);

const world = buildWorld(renderer);
world.V3 = THREE.Vector3;
const { scene } = world;

const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 300);
camera.layers.enable(1); // floating emblems live on layer 1
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minPolarAngle = 0.15;
controls.maxPolarAngle = 1.05;
controls.minDistance = 8;
controls.maxDistance = 75;
controls.screenSpacePanning = false;

const VIEWS = {
  hub: { target: [7, 0, 0], pos: [7, 34, 32] },
  video: { target: [17, 0, 0.3], pos: [17, 19, 16.5] },
  leader: { target: [-2.5, 2, 0], pos: [-2.5, 14, 17] },
};
let camAnim = null;
function goView(name) {
  const v = VIEWS[name];
  camAnim = { t: 0, fromT: controls.target.clone(), fromP: camera.position.clone(), toT: new THREE.Vector3(...v.target), toP: new THREE.Vector3(...v.pos) };
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === name));
}
camera.position.set(...VIEWS.hub.pos);
controls.target.set(...VIEWS.hub.target);

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
const ro = new ResizeObserver(resize);
ro.observe(stage);

// ---------- Agents ----------
const prefs = loadPrefs();
const agents = new Map();
const labelsEl = $('#labels');

function addAgent(def, sector, scale, home) {
  const p = prefs.agents[def.id] || {};
  const d = { ...def, model: p.model || def.model, color: p.color || def.color };
  const a = new Agent(d, sector, scale);
  a.home = home;
  for (const m of [a.mat, a.trimMat, a.eyeMat]) m.envMap = world.liquid;
  a.group.position.copy(home.stand);
  a.faceTo(home.face);
  scene.add(a.group);
  const el = document.createElement('button');
  el.className = 'tag';
  el.innerHTML = `<b></b><span></span>`;
  el.addEventListener('click', () => select(a.id));
  labelsEl.append(el);
  a.tag = el;
  agents.set(a.id, a);
  return a;
}

const leader = addAgent(LEADER, null, 2.25, {
  stand: world.leaderPos.clone(),
  face: new THREE.Vector3(LEADER.pos[0], 0, 20), // faces the viewer
});
for (const s of SECTORS) {
  s.agents.forEach((def, i) => {
    const a = addAgent(def, s, 1, world.stations[def.id]);
    // Each agent gets its own lane in the aisle so walkers don't stack up.
    a.laneOff = (i - (s.agents.length - 1) / 2) * 0.27;
  });
}

if (CHARACTER.url) {
  new GLTFLoader().load(CHARACTER.url, (gltf) => {
    for (const a of agents.values()) a.useModel(cloneSkinned(gltf.scene), gltf.animations, CHARACTER);
  }, undefined, (err) => console.warn('Could not load character model', err));
}

// ---------- Graph ----------
const graph = new Graph($('#graph'), { onPickAgent: (id) => select(id) });
for (const a of agents.values()) graph.addNode(a.id, a.def.name, a.id === 'leader' ? 'leader' : 'agent', a.def.color);
for (const a of agents.values()) if (a.id !== 'leader') graph.addEdge('leader', a.id, 'team');

// ---------- Sim clock ----------
const clock = { t: 0, speed: 1, paused: false };
const timers = [];
const wait = (sec) => new Promise((r) => timers.push({ at: clock.t + sec, r }));

// Handoff effects: a glowing packet arcs from one agent to another.
const fx = [];
const packetGeo = new THREE.SphereGeometry(0.14, 16, 12);
function handoffFx(a, b) {
  const m = new THREE.Mesh(packetGeo, new THREE.MeshBasicMaterial({ color: a.def.color }));
  const lineMat = new THREE.LineBasicMaterial({ color: a.def.color, transparent: true, opacity: 0.8 });
  const line = new THREE.Line(new THREE.BufferGeometry(), lineMat);
  scene.add(m, line);
  fx.push({ m, line, a, b, t: 0 });
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t += dt;
    const k = Math.min(1, f.t / 0.9);
    const p0 = f.a.pos.clone().setY(1.7), p1 = f.b.pos.clone().setY(1.7);
    const p = p0.clone().lerp(p1, k);
    p.y += Math.sin(k * Math.PI) * 1.2;
    f.m.position.copy(p);
    f.m.material.color.set(k < 0.5 ? f.a.def.color : f.b.def.color);
    f.line.geometry.setFromPoints([p0, p1]);
    f.line.material.opacity = Math.max(0, 0.8 - Math.max(0, f.t - 0.9) * 0.6);
    f.m.visible = k < 1;
    if (f.t > 2.3) {
      scene.remove(f.m, f.line);
      f.line.geometry.dispose(); f.line.material.dispose(); f.m.material.dispose();
      fx.splice(i, 1);
    }
  }
}

// ---------- Feed, jobs, pipeline ----------
const feed = [];
const jobs = [];
let curStage = -1;
function pushFeed(agent, text) {
  feed.unshift({ t: new Date(), who: agent, text });
  feed.length = Math.min(feed.length, 60);
  if (!selected) renderPanel();
}
function renderStages() {
  $('#stages').innerHTML = STAGES.map((s, i) => `<li class="${i < curStage ? 'done' : i === curStage ? 'now' : ''}">${s}</li>`).join('');
}

const ctx = {
  agents, world, clock, wait,
  newJob(slug, title) {
    const j = { id: slug, title, start: new Date(), done: false };
    jobs.unshift(j);
    graph.addNode(slug, title.replace(/^Test \d+: /, ''), 'job');
    graph.addEdge('leader', slug, 'authored');
    $('#job').textContent = title;
    return slug;
  },
  finishJob(id) {
    const j = jobs.find((x) => x.id === id);
    if (j) j.done = true;
    curStage = STAGES.length;
    renderStages();
    $('#done').textContent = jobs.filter((x) => x.done).length;
  },
  stage(i) { curStage = i; renderStages(); },
  note(agent, name, from = [], also = []) {
    graph.addNode(name, name.split('/').pop(), 'note', agent.def.color);
    graph.addEdge(agent.id, name, 'authored');
    for (const f of from) graph.addEdge(f, name, 'derived');
    for (const id of also) if (id !== agent.id) { graph.addEdge(id, name, 'authored'); agents.get(id).notes.unshift(name); }
    agent.notes.unshift(name);
    agent.log(`Wrote ${name}`);
    $('#notes').textContent = [...graph.nodes.values()].filter((n) => n.type === 'note').length;
    if (selected === agent.id) renderPanel();
    return name;
  },
  commit(agent, msg, from = []) {
    const hash = Math.random().toString(16).slice(2, 9);
    graph.addNode(hash, hash, 'commit', '#e8ecf4');
    graph.addEdge(agent.id, hash, 'authored');
    for (const f of from) graph.addEdge(f, hash, 'derived');
    agent.commits.unshift({ hash, msg, t: new Date() });
    pushFeed(agent, `Simulated commit ${hash}: ${msg}`);
  },
  handoff(a, b, what) {
    handoffFx(a, b);
    graph.addEdge(a.id, b.id, 'handoff');
    a.log(`Handed ${what} to ${b.def.name}`);
    b.log(`Got ${what} from ${a.def.name}`);
  },
  feed(agent, text) { agent.log(text); pushFeed(agent, text); },
};

// ---------- Panel ----------
let selected = null;
function select(id) {
  selected = id;
  for (const a of agents.values()) a.ring.visible = a.id === id;
  renderPanel();
  $('#panel').classList.add('open');
}
function renderPanel() {
  const p = $('#panelBody');
  if (!selected) {
    $('#panelTitle').textContent = 'Activity';
    p.innerHTML = `
      <p class="hint">Click any agent, in the room or on the graph, to see its work and pick its model.</p>
      <ol class="feed">${feed.map((f) => `
        <li><i style="background:${esc(f.who.def.color)}"></i><div><b>${esc(f.who.def.name)}</b> ${esc(f.text)}<time>${timeStr(f.t)}</time></div></li>`).join('') || '<li class="empty">Waiting for the first test job…</li>'}
      </ol>`;
    return;
  }
  const a = agents.get(selected);
  const d = a.def;
  const model = MODELS.find((m) => m.id === d.model) || MODELS[1];
  $('#panelTitle').textContent = d.name;
  p.innerHTML = `
    <div class="who">
      <span class="swatch" style="background:${esc(d.color)}"></span>
      <div><b>${esc(d.role)}</b><small>${esc(a.sector ? a.sector.name : 'Hub center')}</small></div>
      <button class="ghost" id="back">All activity</button>
    </div>
    <p>${esc(d.desc)}</p>
    <div class="now"><small>Right now</small><span id="liveStatus">${esc(a.status)}</span></div>
    <label for="model">Model</label>
    <select id="model">${MODELS.map((m) => `<option value="${m.id}" ${m.id === d.model ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
    <p class="hint" id="modelNote">${esc(model.note)}</p>
    <label for="color">Color</label>
    <div class="colorrow"><input type="color" id="color" value="${esc(d.color)}"><button class="ghost" id="resetColor">Reset</button></div>
    <h3>Recent activity</h3>
    <ol class="mini">${a.activity.slice(0, 8).map((x) => `<li>${esc(x.text)}<time>${timeStr(x.t)}</time></li>`).join('') || '<li class="empty">Nothing yet</li>'}</ol>
    <h3>Notes</h3>
    <ul class="chips">${[...new Set(a.notes)].slice(0, 12).map((n) => `<li>${esc(n)}</li>`).join('') || '<li class="empty">None yet</li>'}</ul>
    <h3>Commits</h3>
    <ol class="mini">${a.commits.slice(0, 6).map((c) => `<li><code>${esc(c.hash)}</code> ${esc(c.msg)}</li>`).join('') || '<li class="empty">None yet</li>'}</ol>
    <p class="hint">Notes and commits are simulated in test mode.</p>`;
  $('#back').onclick = () => { selected = null; for (const x of agents.values()) x.ring.visible = false; renderPanel(); };
  $('#model').onchange = (e) => {
    d.model = e.target.value;
    (prefs.agents[d.id] ||= {}).model = d.model;
    savePrefs(prefs);
    $('#modelNote').textContent = MODELS.find((m) => m.id === d.model).note;
    a.log(`Model set to ${MODELS.find((m) => m.id === d.model).label}`);
    renderTags();
  };
  $('#color').oninput = (e) => applyColor(a, e.target.value);
  $('#resetColor').onclick = () => {
    const orig = [LEADER, ...SECTORS.flatMap((s) => s.agents)].find((x) => x.id === d.id).color;
    delete (prefs.agents[d.id] ||= {}).color;
    savePrefs(prefs);
    applyColor(a, orig, false);
    $('#color').value = orig;
  };
}
function applyColor(a, c, save = true) {
  a.setColor(c);
  graph.setColor(a.id, c);
  if (save) { (prefs.agents[a.id] ||= {}).color = c; savePrefs(prefs); }
  document.querySelector('.who .swatch').style.background = c;
  renderTags();
}
function renderTags() {
  for (const a of agents.values()) {
    a.tag.style.setProperty('--c', a.def.color);
    a.tag.querySelector('b').textContent = a.def.name;
    a.tag.title = `${a.def.role} · ${MODELS.find((m) => m.id === a.def.model)?.label || ''}`;
  }
}
renderTags();
renderPanel();
renderStages();

$('#closePanel').onclick = () => $('#panel').classList.toggle('open');

// Click agents in 3D.
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects([...agents.values()].map((a) => a.group), true)[0];
  if (!hit) return;
  let o = hit.object;
  while (o && !o.userData.agentId) o = o.parent;
  if (o) select(o.userData.agentId);
});

// ---------- Controls ----------
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  setMode('office');
  goView(b.dataset.view);
}));
function setMode(m) {
  document.body.dataset.mode = m;
  graph.visible = m === 'graph';
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m));
}
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => {
  clock.speed = +b.dataset.speed;
  document.querySelectorAll('[data-speed]').forEach((x) => x.setAttribute('aria-pressed', x === b));
}));
$('#pause').addEventListener('click', () => {
  clock.paused = !clock.paused;
  $('#pause').textContent = clock.paused ? 'Play' : 'Pause';
});
document.querySelectorAll('[data-filter]').forEach((c) => c.addEventListener('change', () => { graph.filter[c.dataset.filter] = c.checked; }));
addEventListener('keydown', (e) => {
  if (e.target.closest('input,select,textarea')) return;
  if (e.key === 'g') setMode(document.body.dataset.mode === 'graph' ? 'office' : 'graph');
  if (e.key === ' ') { e.preventDefault(); $('#pause').click(); }
  if (e.key === 'Escape') $('#back')?.click();
});

// Keep agents from walking through each other: anyone closer than a body
// width gets nudged apart. Agents working at their desks hold their spot.
const all = [...agents.values()];
function separate(dt) {
  if (!dt) return;
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if (a.ghost > 0 || b.ghost > 0) continue;
      const r = ((a.id === 'leader' || b.id === 'leader') ? 2.7 : 1.45);
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0;
      const push = (r - d) * Math.min(1, dt * 10);
      // Agents seated at their desks (working or idle) never get shoved; walkers go around them.
      const pinned = (x) => x.id === 'leader' || x.mode === 'work' || (x.mode === 'idle' && x.home && x.pos.distanceTo(x.home.stand) < 0.4);
      const fa = pinned(a) ? 0 : 1, fb = pinned(b) ? 0 : 1;
      const tot = fa + fb || 1;
      a.pos.x -= nx * push * fa / tot; a.pos.z -= nz * push * fa / tot;
      b.pos.x += nx * push * fb / tot; b.pos.z += nz * push * fb / tot;
    }
  }
}

// ---------- Loop ----------
const v = new THREE.Vector3();
let last = performance.now();
function frame(now) {
  const real = Math.min(0.05, (now - last) / 1000);
  last = now;
  const dt = clock.paused ? 0 : real * clock.speed;
  clock.t += dt;

  for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= clock.t) { timers[i].r(); timers.splice(i, 1); }
  for (const a of agents.values()) a.update(dt, clock);
  separate(dt);
  updateFx(dt);
  for (const e of world.emblems) e.update(now / 1000);
  world.glowRing.material.opacity = 0.4 + Math.sin(now / 600) * 0.15;

  if (camAnim) {
    camAnim.t = Math.min(1, camAnim.t + real / 0.9);
    const k = 1 - (1 - camAnim.t) ** 3;
    controls.target.lerpVectors(camAnim.fromT, camAnim.toT, k);
    camera.position.lerpVectors(camAnim.fromP, camAnim.toP, k);
    if (camAnim.t >= 1) camAnim = null;
  }
  controls.update();

  if (document.body.dataset.mode !== 'graph') {
    renderer.render(scene, camera);
    const w = stage.clientWidth, h = stage.clientHeight;
    for (const a of agents.values()) {
      v.copy(a.pos); v.y += a.id === 'leader' ? 5.6 : 2.6;
      v.project(camera);
      const vis = v.z < 1;
      a.tag.style.display = vis ? '' : 'none';
      a.tag.style.transform = `translate(-50%,-100%) translate(${(v.x * 0.5 + 0.5) * w}px,${(-v.y * 0.5 + 0.5) * h}px)`;
      a.tag.classList.toggle('busy', a.mode !== 'idle');
      a.tag.classList.toggle('sel', a.id === selected);
      const span = a.tag.querySelector('span');
      if (span.textContent !== a.status) span.textContent = a.status;
    }
  }
  graph.tick();
  if (selected) {
    const ls = $('#liveStatus');
    const st = agents.get(selected).status;
    if (ls && ls.textContent !== st) ls.textContent = st;
  }
  requestAnimationFrame(frame);
}
setMode('office');
resize();
requestAnimationFrame(frame);
$('#loading')?.remove();
startSim(ctx);
