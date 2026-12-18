// Grade preview for Hue, the color agent. It shows a frame from one of your
// clips before and after the grade, applies the base 3D LUT live with WebGL2,
// and lets you tune it with sliders and notes. Approve bakes the LUT and the
// slider settings into one new .cube and saves it with your notes.
//
// The look is computed by one function, `grade`, written twice: once in GLSL
// for the live preview and once in JS for baking and for browsers without
// WebGL2. Keep the two in step.

const BASE_LUT = 'color/grade-0348.cube';
const SAMPLE = 'color/lut-check-006.jpg'; // left third is a raw D-Log M frame from episode 006
const DEFAULT_DIR = 'cooking/cooking_06';
const ASPECT = 4 / 3; // bin posts at 4:3 (2880x2160), a centre crop of the 16:9 frame

export const SLIDERS = [
  { id: 'warmth', label: 'Warmth', min: -1, max: 1, step: 0.01, def: 0, fmt: (v) => (v > 0 ? '+' : '') + Math.round(v * 100) },
  { id: 'saturation', label: 'Saturation', min: 0, max: 2, step: 0.01, def: 1, fmt: (v) => Math.round(v * 100) + '%' },
  { id: 'contrast', label: 'Contrast', min: 0.5, max: 1.8, step: 0.01, def: 1, fmt: (v) => Math.round(v * 100) + '%' },
  { id: 'exposure', label: 'Exposure', min: -2, max: 2, step: 0.05, def: 0, fmt: (v) => (v > 0 ? '+' : '') + v.toFixed(2) + ' EV' },
  { id: 'strength', label: 'LUT strength', min: 0, max: 2, step: 0.01, def: 1, fmt: (v) => Math.round(v * 100) + '%' },
];
export const defaultGrade = () => Object.fromEntries(SLIDERS.map((s) => [s.id, s.def]));

// ---------- .cube LUTs ----------

export function parseCube(text) {
  let size = 0;
  const data = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^LUT_3D_SIZE\s+(\d+)/i.exec(line);
    if (m) { size = +m[1]; continue; }
    if (/^[A-Z_]/i.test(line)) continue; // TITLE, DOMAIN_MIN, DOMAIN_MAX
    const p = line.split(/\s+/).map(Number);
    if (p.length >= 3 && p.every(Number.isFinite)) data.push(p[0], p[1], p[2]);
  }
  if (!size || data.length !== size ** 3 * 3) throw new Error('Not a 3D .cube LUT');
  return { size, data: new Float32Array(data) };
}

// Trilinear lookup; red changes fastest, as in .cube files.
function sampleLut(lut, r, g, b, out) {
  const n = lut.size - 1, d = lut.data;
  const x = Math.min(Math.max(r, 0), 1) * n, y = Math.min(Math.max(g, 0), 1) * n, z = Math.min(Math.max(b, 0), 1) * n;
  const x0 = Math.min(Math.floor(x), n - 1), y0 = Math.min(Math.floor(y), n - 1), z0 = Math.min(Math.floor(z), n - 1);
  const fx = x - x0, fy = y - y0, fz = z - z0;
  const N = lut.size;
  for (let c = 0; c < 3; c++) {
    const at = (i, j, k) => d[((k * N + j) * N + i) * 3 + c];
    const c00 = at(x0, y0, z0) * (1 - fx) + at(x0 + 1, y0, z0) * fx;
    const c10 = at(x0, y0 + 1, z0) * (1 - fx) + at(x0 + 1, y0 + 1, z0) * fx;
    const c01 = at(x0, y0, z0 + 1) * (1 - fx) + at(x0 + 1, y0, z0 + 1) * fx;
    const c11 = at(x0, y0 + 1, z0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1, z0 + 1) * fx;
    out[c] = (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz;
  }
  return out;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// The adjustments that go on top of the LUT. `l` is the LUT's output for `c`.
function adjust(c, l, g, out) {
  const ex = 2 ** g.exposure;
  for (let i = 0; i < 3; i++) {
    let v = c[i] + g.strength * (l[i] - c[i]); // strength 2 = raw + 2·(LUT − raw)
    v = Math.max(v, 0) ** 2.4 * ex; // exposure in linear light
    v = v ** (1 / 2.4);
    out[i] = (v - 0.5) * g.contrast + 0.5;
  }
  const y = 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2];
  const w = g.warmth;
  out[0] = clamp01((y + (out[0] - y) * g.saturation) * (1 + w * 0.08));
  out[1] = clamp01((y + (out[1] - y) * g.saturation) * (1 + w * 0.01));
  out[2] = clamp01((y + (out[2] - y) * g.saturation) * (1 - w * 0.08));
  return out;
}

// Bake the base LUT plus the sliders into a new LUT of the same size.
export function bakeCube(lut, g, title) {
  const N = lut.size, d = lut.data;
  const lines = [`TITLE "${title.replace(/"/g, "'")}"`, `LUT_3D_SIZE ${N}`, ''];
  const c = [0, 0, 0], l = [0, 0, 0], o = [0, 0, 0];
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const at = ((k * N + j) * N + i) * 3;
    c[0] = i / (N - 1); c[1] = j / (N - 1); c[2] = k / (N - 1);
    l[0] = d[at]; l[1] = d[at + 1]; l[2] = d[at + 2];
    adjust(c, l, g, o);
    lines.push(`${o[0].toFixed(6)} ${o[1].toFixed(6)} ${o[2].toFixed(6)}`);
  }
  return lines.join('\n') + '\n';
}

// ---------- Renderers ----------

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p * 0.5 + 0.5; uv.y = 1.0 - uv.y; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D img; uniform sampler3D lut; uniform float size;
uniform float warmth, saturation, contrast, exposure, strength, split;
uniform vec4 crop; // x, y, w, h of the 4:3 window in the frame, in 0..1
in vec2 uv; out vec4 o;
vec3 lutAt(vec3 c) { return texture(lut, clamp(c, 0.0, 1.0) * ((size - 1.0) / size) + 0.5 / size).rgb; }
void main() {
  vec3 c = texture(img, crop.xy + uv * crop.zw).rgb;
  if (uv.x < split) { o = vec4(c, 1.0); return; }
  vec3 v = c + strength * (lutAt(c) - c);
  v = pow(pow(max(v, 0.0), vec3(2.4)) * exp2(exposure), vec3(1.0 / 2.4));
  v = (v - 0.5) * contrast + 0.5;
  float y = dot(v, vec3(0.2126, 0.7152, 0.0722));
  v = clamp((y + (v - y) * saturation) * vec3(1.0 + warmth * 0.08, 1.0 + warmth * 0.01, 1.0 - warmth * 0.08), 0.0, 1.0);
  o = vec4(v, 1.0);
}`;

function glRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  const imgTex = gl.createTexture();
  const lutTex = gl.createTexture();
  gl.uniform1i(U('img'), 0);
  gl.uniform1i(U('lut'), 1);
  let lutSize = 0;
  return {
    kind: 'webgl',
    setLut(lut) {
      lutSize = lut.size;
      const rgba = new Float32Array(lut.size ** 3 * 4);
      for (let i = 0, j = 0; i < lut.data.length; i += 3, j += 4) { rgba[j] = lut.data[i]; rgba[j + 1] = lut.data[i + 1]; rgba[j + 2] = lut.data[i + 2]; rgba[j + 3] = 1; }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, lutTex);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, lut.size, lut.size, lut.size, 0, gl.RGBA, gl.FLOAT, rgba);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    },
    setFrame(src) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, imgTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    },
    draw(g, split, crop) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(U('size'), lutSize);
      for (const s of SLIDERS) gl.uniform1f(U(s.id), g[s.id]);
      gl.uniform1f(U('split'), split);
      gl.uniform4f(U('crop'), ...crop);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

// Same look on the CPU, for browsers without WebGL2. Slower, so the preview is smaller.
function cpuRenderer(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let lut = null, src = null;
  return {
    kind: 'cpu',
    setLut(l) { lut = l; },
    setFrame(s) { src = s; },
    draw(g, split, crop) {
      if (!src || !lut) return;
      const W = canvas.width, H = canvas.height;
      const sw = src.videoWidth || src.naturalWidth || src.width, shh = src.videoHeight || src.naturalHeight || src.height;
      ctx.drawImage(src, crop[0] * sw, crop[1] * shh, crop[2] * sw, crop[3] * shh, 0, 0, W, H);
      const im = ctx.getImageData(0, 0, W, H), px = im.data;
      const c = [0, 0, 0], l = [0, 0, 0], o = [0, 0, 0];
      const x0 = Math.round(split * W);
      for (let y = 0; y < H; y++) for (let x = x0; x < W; x++) {
        const i = (y * W + x) * 4;
        c[0] = px[i] / 255; c[1] = px[i + 1] / 255; c[2] = px[i + 2] / 255;
        sampleLut(lut, c[0], c[1], c[2], l);
        adjust(c, l, g, o);
        px[i] = o[0] * 255 + 0.5; px[i + 1] = o[1] * 255 + 0.5; px[i + 2] = o[2] * 255 + 0.5;
      }
      ctx.putImageData(im, 0, 0);
    },
  };
}

// ---------- The preview window ----------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${String(Math.floor((t % 1) * 10))}`;

/**
 * Open the grade preview.
 * opts: { local, saved, onChange(gradeState), onApprove({ cube, name, md, grade, notes, source }) }
 * `saved` is what onChange last gave back: sliders, notes, last clip and time.
 */
export function openGrade({ local, saved = {}, onChange, onApprove }) {
  document.getElementById('grade')?.remove();
  const state = {
    grade: { ...defaultGrade(), ...(saved.grade || {}) },
    notes: saved.notes || '',
    clip: saved.clip || null, // { kind: 'server' | 'file' | 'sample', path, name }
    time: saved.time || 0,
    dir: saved.dir || DEFAULT_DIR,
    split: 0.5,
  };
  const el = document.createElement('div');
  el.id = 'grade';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Grade preview');
  el.innerHTML = `
    <div class="gwin">
      <header class="ghead">
        <div><h2>Grade preview</h2><small>Hue · base LUT <code>grade-0348.cube</code>, D-Log M to Rec.709</small></div>
        <button class="ghost" data-close>Close</button>
      </header>
      <div class="gbody">
        <section class="gview">
          <div class="gstage">
            <canvas id="gcanvas" width="960" height="720" aria-label="Before and after preview. Drag to move the divider."></canvas>
            <span class="glabel l">Before · raw D-Log M</span><span class="glabel r">After</span>
            <div class="gdiv" aria-hidden="true"></div>
            <p class="gmsg" id="gmsg" hidden></p>
          </div>
          <div class="gsrc">
            <label for="gclip">Clip</label>
            <div class="gsrcrow">
              <select id="gclip"></select>
              <button class="ghost" id="gpick" title="Open clips from this computer. They are read in the browser and never uploaded.">Open clip…</button>
              <input type="file" id="gfile" accept="video/*,.mov,.mp4,.m4v,image/*" hidden>
            </div>
            <div class="gscrub"><input type="range" id="gtime" min="0" max="1" step="0.04" value="0" aria-label="Frame"><span id="gtimeLbl">0:00.0</span></div>
            <p class="hint" id="gsrcHint"></p>
          </div>
        </section>
        <aside class="gside">
          ${SLIDERS.map((s) => `
            <div class="gs">
              <label for="g-${s.id}">${s.label}<output id="o-${s.id}"></output></label>
              <input type="range" id="g-${s.id}" min="${s.min}" max="${s.max}" step="${s.step}">
            </div>`).join('')}
          <button class="ghost" id="greset">Reset sliders</button>
          <label for="gnotes">Notes for Hue</label>
          <textarea id="gnotes" rows="4" placeholder="For example: less orange in the highlights, keep the reds deep"></textarea>
          <button id="gapprove" class="gapprove">Approve grade</button>
          <p class="hint" id="gstatus">Approve saves a new .cube with the LUT and these settings baked in, plus your notes${local ? ', in the style vault' : ''}.</p>
        </aside>
      </div>
    </div>`;
  document.body.append(el);
  const $ = (s) => el.querySelector(s);
  const canvas = $('#gcanvas');

  let r = null;
  try { r = glRenderer(canvas); } catch (e) { console.warn('WebGL2 grade preview failed, using CPU', e); }
  if (!r) { canvas.width = 640; canvas.height = 480; r = cpuRenderer(canvas); }
  el.dataset.renderer = r.kind;

  let lut = null;
  let frame = null; // video or image element holding the current frame
  let crop = [0, 0, 1, 1];
  let pending = false;
  const draw = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (lut && frame) r.draw(state.grade, state.split, crop);
      $('.gdiv').style.left = `${state.split * 100}%`;
    });
  };
  const msg = (text) => { const m = $('#gmsg'); m.hidden = !text; m.textContent = text || ''; };
  const changed = () => onChange?.({ grade: state.grade, notes: state.notes, clip: state.clip, time: state.time, dir: state.dir });

  // Sliders
  const syncSliders = () => {
    for (const s of SLIDERS) {
      $(`#g-${s.id}`).value = state.grade[s.id];
      $(`#o-${s.id}`).textContent = s.fmt(state.grade[s.id]);
    }
  };
  for (const s of SLIDERS) {
    const inp = $(`#g-${s.id}`);
    inp.addEventListener('input', () => { state.grade[s.id] = +inp.value; $(`#o-${s.id}`).textContent = s.fmt(+inp.value); draw(); });
    inp.addEventListener('change', changed);
    inp.addEventListener('dblclick', () => { state.grade[s.id] = s.def; syncSliders(); draw(); changed(); });
  }
  syncSliders();
  $('#greset').onclick = () => { state.grade = defaultGrade(); syncSliders(); draw(); changed(); };
  const notes = $('#gnotes');
  notes.value = state.notes;
  notes.addEventListener('input', () => { state.notes = notes.value; });
  notes.addEventListener('change', changed);

  // Divider: drag on the picture.
  const stageEl = $('.gstage');
  const setSplit = (e) => {
    const b = canvas.getBoundingClientRect();
    state.split = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width));
    draw();
  };
  stageEl.addEventListener('pointerdown', (e) => { stageEl.setPointerCapture(e.pointerId); setSplit(e); });
  stageEl.addEventListener('pointermove', (e) => { if (stageEl.hasPointerCapture(e.pointerId)) setSplit(e); });

  // Frames
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.crossOrigin = 'anonymous';
  let objectUrl = null;
  const setCrop = (w, h) => {
    const a = w / h;
    crop = a > ASPECT ? [(1 - ASPECT / a) / 2, 0, ASPECT / a, 1] : [0, (1 - a / ASPECT) / 2, 1, a / ASPECT];
  };
  const showFrame = (src, w, h) => {
    frame = src;
    setCrop(w, h);
    r.setFrame(src);
    msg('');
    draw();
  };
  video.addEventListener('seeked', () => showFrame(video, video.videoWidth, video.videoHeight));
  video.addEventListener('loadedmetadata', () => {
    $('#gtime').max = video.duration || 1;
    const t = Math.min(state.time, Math.max(0, (video.duration || 1) - 0.05));
    $('#gtime').value = t;
    $('#gtimeLbl').textContent = fmtTime(t);
    video.currentTime = t || 0.001;
  });
  video.addEventListener('error', () => {
    msg("This browser can't decode this clip. Chrome needs hardware HEVC support for D-Log M files; Safari usually plays them. You can also export a short H.264 copy.");
  });
  const time = $('#gtime');
  time.addEventListener('input', () => {
    $('#gtimeLbl').textContent = fmtTime(+time.value);
    if (frame === video) video.currentTime = +time.value;
  });
  time.addEventListener('change', () => { state.time = +time.value; changed(); });

  async function loadSample() {
    // The raw panel of the LUT check image, so there is always something to grade.
    const img = new Image();
    img.src = 'api/style/' + SAMPLE;
    await img.decode();
    const c = document.createElement('canvas');
    const w = Math.round(img.naturalWidth / 3), h = img.naturalHeight;
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h, 0, 0, w, h);
    time.disabled = true;
    $('#gtimeLbl').textContent = 'still';
    showFrame(c, w, h);
  }
  async function loadClip(clip) {
    state.clip = clip;
    if (objectUrl && clip?.kind !== 'file') { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    if (clip.kind === 'sample') { await loadSample(); return; }
    time.disabled = false;
    msg('Loading clip…');
    if (clip.kind === 'server') video.src = 'api/media/file/' + clip.path.split('/').map(encodeURIComponent).join('/');
    else video.src = objectUrl;
  }

  // Clip list: from the local app's media folder, plus any you open yourself.
  const sel = $('#gclip');
  const options = local ? [{ kind: 'sample', name: 'Sample still: episode 006 hero shot' }] : [];
  const renderOptions = () => {
    sel.innerHTML = options.map((o, i) => `<option value="${i}">${esc(o.name)}</option>`).join('');
    const i = options.findIndex((o) => state.clip && o.kind === state.clip.kind && o.path === state.clip.path && o.name === state.clip.name);
    sel.value = String(Math.max(0, i));
  };
  sel.addEventListener('change', () => { loadClip(options[+sel.value]); changed(); });
  $('#gpick').onclick = () => $('#gfile').click();
  $('#gfile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(f);
    if (f.type.startsWith('image/')) {
      const img = new Image(); img.src = objectUrl; await img.decode();
      time.disabled = true; $('#gtimeLbl').textContent = 'still';
      state.clip = { kind: 'file', name: f.name };
      showFrame(img, img.naturalWidth, img.naturalHeight);
    } else {
      const o = { kind: 'file', name: f.name };
      options.push(o);
      state.clip = o;
      renderOptions();
      loadClip(o);
    }
  });

  (async () => {
    try {
      const res = await fetch(local ? 'api/style/' + BASE_LUT : '../vault/style/' + BASE_LUT);
      if (!res.ok) throw new Error(`Could not load ${BASE_LUT} (${res.status})`);
      lut = parseCube(await res.text());
      r.setLut(lut);
    } catch (e) {
      msg(`${e.message}. Start the local app to load the base LUT from the style vault.`);
      $('#gapprove').disabled = true;
    }
    let hint = 'Open a clip from this computer to grade it. It stays in your browser and is never uploaded.';
    if (local) {
      try {
        const list = await (await fetch('api/media/list?dir=' + encodeURIComponent(state.dir))).json();
        for (const f of list.files || []) options.push({ kind: 'server', path: f.path, name: f.name });
        hint = list.missing
          ? `No folder at ${list.root}/${state.dir}. Use Open clip…, or set AGENT_HUB_MEDIA when starting the app.`
          : `${(list.files || []).length} clips in ${list.root}/${state.dir}. They are only read, never changed.`;
      } catch {}
    }
    $('#gsrcHint').textContent = hint;
    renderOptions();
    // Start on the clip used last time, else the first clip in the folder, else the sample still.
    const start = options.find((o) => o.kind === 'server' && o.path === state.clip?.path)
      || (state.clip?.kind === 'sample' ? null : options.find((o) => o.kind === 'server'))
      || options[0];
    state.clip = start || null;
    renderOptions();
    if (start) await loadClip(start);
    else msg('Open a clip to start.');
  })();

  // Approve
  $('#gapprove').onclick = async () => {
    if (!lut) return;
    const btn = $('#gapprove');
    btn.disabled = true;
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const name = `grade-0348-hue-${stamp}`;
    const cube = bakeCube(lut, state.grade, `Agent Hub: grade-0348 + Hue adjustments, approved ${new Date().toISOString().slice(0, 10)}`);
    const md = [
      '---',
      `type: "grade"`,
      `lut: "${name}.cube"`,
      `base: "grade-0348.cube"`,
      `approved: "${new Date().toISOString()}"`,
      ...SLIDERS.map((s) => `${s.id}: ${state.grade[s.id]}`),
      `source: ${JSON.stringify(state.clip?.name || 'sample still')}`,
      `time: ${state.time}`,
      '---',
      '',
      `# ${name}`,
      '',
      `Approved grade from [[Hue]]. The base LUT \`grade-0348.cube\` (D-Log M to Rec.709) with these settings baked in:`,
      '',
      ...SLIDERS.map((s) => `- ${s.label}: ${s.fmt(state.grade[s.id])}`),
      '',
      '## Notes',
      '',
      state.notes.trim() || '_None._',
      '',
      `Checked on ${state.clip?.name || 'the sample still'}${frame === video ? ` at ${fmtTime(state.time)}` : ''}.`,
      '',
    ].join('\n');
    try {
      const where = await onApprove({ name, cube, md, grade: { ...state.grade }, notes: state.notes });
      $('#gstatus').textContent = `Approved. Saved ${where}.`;
      $('#gstatus').classList.remove('bad');
    } catch (e) {
      $('#gstatus').textContent = `Could not save: ${e.message}`;
      $('#gstatus').classList.add('bad');
    }
    btn.disabled = false;
  };

  const close = () => {
    changed();
    video.removeAttribute('src'); video.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    el.remove();
    removeEventListener('keydown', onKey, true);
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  addEventListener('keydown', onKey, true);
  el.querySelector('[data-close]').onclick = close;
  el.addEventListener('pointerdown', (e) => { if (e.target === el) close(); });
  return { close };
}
