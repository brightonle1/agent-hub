// Obsidian-style link graph: agents, the leader, jobs, notes and commits as
// nodes; authored, derived-from and handoff links as edges. Force layout on a
// 2D canvas with pan, zoom, hover and click.

const TYPE_STYLE = {
  leader: { r: 11 },
  agent: { r: 8 },
  job: { r: 6.5 },
  note: { r: 4 },
  commit: { r: 4.5 },
};

export class Graph {
  constructor(canvas, { onPickAgent } = {}) {
    this.c = canvas;
    this.x = canvas.getContext('2d');
    this.nodes = new Map();
    this.edges = new Map();
    this.view = { x: 0, y: 0, k: 1 };
    this.hover = null;
    this.visible = false;
    this.onPickAgent = onPickAgent;
    this.filter = { note: true, commit: true, job: true };
    this._bind();
  }

  addNode(id, label, type, color) {
    if (this.nodes.has(id)) return this.nodes.get(id);
    const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 60;
    const n = { id, label, type, color, x: Math.cos(a) * d, y: Math.sin(a) * d, vx: 0, vy: 0, born: performance.now() };
    // Spawn new nodes near something they link to, once the link arrives.
    this.nodes.set(id, n);
    return n;
  }

  addEdge(a, b, kind) {
    const key = kind === 'handoff' ? [a, b].sort().join('|') + '|h' : a + '|' + b;
    const e = this.edges.get(key);
    if (e) { e.w += 1; e.pulse = performance.now(); return e; }
    const ne = { a, b, kind, w: 1, pulse: performance.now() };
    this.edges.set(key, ne);
    const na = this.nodes.get(a), nb = this.nodes.get(b);
    if (na && nb && performance.now() - nb.born < 100) { nb.x = na.x + (Math.random() - 0.5) * 30; nb.y = na.y + (Math.random() - 0.5) * 30; }
    return ne;
  }

  // A live handoff (its tube is up in the office): drawn as a glowing tube
  // here too, with a light that runs from sender to receiver on each pass.
  setLive(a, b, live, what) {
    const e = this.edges.get([a, b].sort().join('|') + '|h');
    if (!e) return;
    e.live = live;
    if (live) { e.from = a; e.to = b; e.what = what; e.sent = performance.now(); }
  }

  setColor(id, color) { const n = this.nodes.get(id); if (n) n.color = color; }

  removeNode(id) {
    this.nodes.delete(id);
    for (const [k, e] of this.edges) if (e.a === id || e.b === id) this.edges.delete(k);
  }

  // Plain data for saving; layout positions are rebuilt on load.
  toJSON() {
    return {
      nodes: [...this.nodes.values()].map((n) => [n.id, n.label, n.type, n.color]),
      edges: [...this.edges.values()].map((e) => [e.a, e.b, e.kind, e.w]),
    };
  }
  load(data) {
    for (const [id, label, type, color] of data?.nodes || []) this.addNode(id, label, type, color);
    for (const [a, b, kind, w] of data?.edges || []) {
      if (!this.nodes.has(a) || !this.nodes.has(b)) continue;
      this.addEdge(a, b, kind).w = w || 1;
    }
  }

  shown(n) { return n.type === 'agent' || n.type === 'leader' || this.filter[n.type]; }

  step() {
    const nodes = [...this.nodes.values()].filter((n) => this.shown(n));
    const edges = [...this.edges.values()];
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y;
        let d2 = dx * dx + dy * dy || 0.01;
        if (d2 > 160000) continue;
        const f = 2600 / d2;
        const d = Math.sqrt(d2);
        dx /= d; dy /= d;
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
      a.vx -= a.x * 0.0012; a.vy -= a.y * 0.0012;
    }
    for (const e of edges) {
      const a = this.nodes.get(e.a), b = this.nodes.get(e.b);
      if (!a || !b || !this.shown(a) || !this.shown(b)) continue;
      const want = e.kind === 'handoff' ? 170 : e.kind === 'team' ? 120 : e.kind === 'derived' ? 55 : 70;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - want) * (e.kind === 'handoff' ? 0.004 : 0.02);
      a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
    }
    const lead = this.nodes.get('leader');
    for (const n of nodes) {
      if (n === this.drag) continue;
      n.vx *= 0.82; n.vy *= 0.82;
      n.x += Math.max(-8, Math.min(8, n.vx)); n.y += Math.max(-8, Math.min(8, n.vy));
    }
    if (lead && lead !== this.drag) { lead.x *= 0.9; lead.y *= 0.9; }
  }

  draw() {
    const { c, x, view } = this;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (c.width !== W * dpr || c.height !== H * dpr) { c.width = W * dpr; c.height = H * dpr; }
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    x.save();
    x.translate(W / 2 + view.x, H / 2 + view.y);
    x.scale(view.k, view.k);

    const now = performance.now();
    const hov = this.hover;
    const near = new Set();
    if (hov) {
      near.add(hov.id);
      for (const e of this.edges.values()) { if (e.a === hov.id) near.add(e.b); if (e.b === hov.id) near.add(e.a); }
    }

    for (const e of this.edges.values()) {
      const a = this.nodes.get(e.a), b = this.nodes.get(e.b);
      if (!a || !b || !this.shown(a) || !this.shown(b)) continue;
      const fresh = Math.max(0, 1 - (now - e.pulse) / 2500);
      const dim = hov && !(near.has(e.a) && near.has(e.b));
      x.globalAlpha = dim ? 0.08 : 1;
      if (e.kind === 'handoff' && e.live) {
        const f = this.nodes.get(e.from) || a, t = this.nodes.get(e.to) || b;
        const g = x.createLinearGradient(f.x, f.y, t.x, t.y);
        g.addColorStop(0, f.color); g.addColorStop(1, t.color);
        x.setLineDash([]);
        // chrome tube wall, then a glowing core
        x.lineCap = 'round';
        x.strokeStyle = 'rgba(225,232,245,.32)'; x.lineWidth = 7;
        x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
        x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 1;
        x.beginPath(); x.moveTo(a.x, a.y - 2.6); x.lineTo(b.x, b.y - 2.6); x.stroke();
        x.strokeStyle = g; x.lineWidth = 2.2; x.shadowColor = f.color; x.shadowBlur = 8;
        x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
        x.shadowBlur = 0;
        const k = (now - e.sent) / 1100;
        if (k >= 0 && k <= 1) {
          const px = f.x + (t.x - f.x) * k, py = f.y + (t.y - f.y) * k;
          const glow = x.createRadialGradient(px, py, 0, px, py, 10);
          glow.addColorStop(0, 'rgba(255,255,255,1)'); glow.addColorStop(0.35, f.color); glow.addColorStop(1, 'rgba(0,0,0,0)');
          x.fillStyle = glow;
          x.beginPath(); x.arc(px, py, 10, 0, Math.PI * 2); x.fill();
        }
        if (e.what && !dim) {
          x.font = '500 10px Inter, sans-serif'; x.textAlign = 'center';
          x.fillStyle = 'rgba(232,236,244,.85)';
          x.fillText(e.what, (a.x + b.x) / 2, (a.y + b.y) / 2 - 7);
        }
        continue;
      }
      if (e.kind === 'handoff') {
        x.setLineDash([5, 5]);
        x.lineWidth = Math.min(1 + e.w * 0.5, 5) / view.k * view.k;
        const g = x.createLinearGradient(a.x, a.y, b.x, b.y);
        g.addColorStop(0, a.color); g.addColorStop(1, b.color);
        x.strokeStyle = g;
        x.globalAlpha *= 0.55 + fresh * 0.45;
      } else {
        x.setLineDash([]);
        x.lineWidth = 1 + fresh * 2;
        x.strokeStyle = fresh > 0 ? `rgba(220,230,255,${0.35 + fresh * 0.6})` : 'rgba(150,160,185,0.35)';
      }
      x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
    }
    x.setLineDash([]);

    for (const n of this.nodes.values()) {
      if (!this.shown(n)) continue;
      const st = TYPE_STYLE[n.type];
      const dim = hov && !near.has(n.id);
      x.globalAlpha = dim ? 0.15 : 1;
      const grow = Math.min(1, (now - n.born) / 400);
      const r = st.r * grow;
      if (n.type === 'agent' || n.type === 'leader') {
        x.fillStyle = n.color; x.shadowColor = n.color; x.shadowBlur = 14;
        x.beginPath(); x.arc(n.x, n.y, r, 0, Math.PI * 2); x.fill();
        x.shadowBlur = 0;
        x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 1.5; x.stroke();
      } else if (n.type === 'job') {
        x.strokeStyle = '#e8ecf4'; x.lineWidth = 2; x.fillStyle = '#0d1018';
        x.beginPath(); x.arc(n.x, n.y, r, 0, Math.PI * 2); x.fill(); x.stroke();
      } else if (n.type === 'commit') {
        x.fillStyle = n.color || '#cfd6e2';
        x.beginPath(); x.rect(n.x - r, n.y - r, r * 2, r * 2); x.fill();
      } else {
        x.fillStyle = n.color ? mix(n.color) : '#aab3c5';
        x.beginPath(); x.arc(n.x, n.y, r, 0, Math.PI * 2); x.fill();
      }
      const showLabel = n.type !== 'note' && n.type !== 'commit' || near.has(n.id) || view.k > 1.6;
      if (showLabel) {
        x.fillStyle = n.type === 'note' || n.type === 'commit' ? '#aab3c5' : '#e8ecf4';
        x.font = `${n.type === 'agent' || n.type === 'leader' ? 600 : 400} ${n.type === 'note' || n.type === 'commit' ? 10 : 12}px Inter, sans-serif`;
        x.textAlign = 'center';
        x.fillText(n.label, n.x, n.y + r + 13);
      }
    }
    x.restore();
    x.globalAlpha = 1;
  }

  fit() {
    if (this.touched) return;
    let m = 0.01;
    for (const n of this.nodes.values()) if (this.shown(n)) m = Math.max(m, Math.abs(n.x) / (this.c.clientWidth / 2 - 60), Math.abs(n.y) / (this.c.clientHeight / 2 - 60));
    const k = Math.min(2.2, 1 / m);
    this.view.k += (k - this.view.k) * 0.05;
    this.view.x *= 0.9; this.view.y *= 0.9;
  }

  tick() { if (!this.visible) return; this.step(); this.fit(); this.draw(); }

  _toWorld(ev) {
    const rect = this.c.getBoundingClientRect();
    const { view } = this;
    return {
      x: (ev.clientX - rect.left - rect.width / 2 - view.x) / view.k,
      y: (ev.clientY - rect.top - rect.height / 2 - view.y) / view.k,
    };
  }

  _hit(p) {
    let best = null, bd = 14 / this.view.k;
    for (const n of this.nodes.values()) {
      if (!this.shown(n)) continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < Math.max(bd, TYPE_STYLE[n.type].r + 3)) { best = n; bd = d; }
    }
    return best;
  }

  _bind() {
    const c = this.c;
    let pan = null, moved = false;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      moved = false;
      const n = this._hit(this._toWorld(e));
      this.touched = true;
      if (n) this.drag = n; else pan = { x: e.clientX - this.view.x, y: e.clientY - this.view.y };
    });
    c.addEventListener('pointermove', (e) => {
      const p = this._toWorld(e);
      if (this.drag) { this.drag.x = p.x; this.drag.y = p.y; this.drag.vx = this.drag.vy = 0; moved = true; }
      else if (pan) { this.view.x = e.clientX - pan.x; this.view.y = e.clientY - pan.y; moved = true; }
      else { this.hover = this._hit(p); c.style.cursor = this.hover ? 'pointer' : 'grab'; }
    });
    c.addEventListener('pointerup', () => {
      if (this.drag && !moved && (this.drag.type === 'agent' || this.drag.type === 'leader')) this.onPickAgent?.(this.drag.id);
      this.drag = null; pan = null;
    });
    c.addEventListener('dblclick', () => { this.touched = false; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.touched = true;
      const k = Math.max(0.3, Math.min(4, this.view.k * Math.exp(-e.deltaY * 0.0015)));
      const rect = c.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width / 2, my = e.clientY - rect.top - rect.height / 2;
      this.view.x = mx - (mx - this.view.x) * (k / this.view.k);
      this.view.y = my - (my - this.view.y) * (k / this.view.k);
      this.view.k = k;
    }, { passive: false });
  }
}

function mix(hex) {
  // Notes take a softened version of their author's color.
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgb(${(r + 170 * 2) / 3 | 0},${(g + 180 * 2) / 3 | 0},${(b + 200 * 2) / 3 | 0})`;
}
