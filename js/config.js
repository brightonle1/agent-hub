// Hub configuration. Add sectors and agents here; the world, simulation,
// graph and panels all read from this file.

export const MODELS = [
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', note: 'Fast and light. Good for scanning, checks and analysis.' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', note: 'Balanced. Good for most editing passes.' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5', note: 'Strongest reasoning. Good for creative calls and orchestration.' },
  { id: 'claude-fable-5-2', label: 'Fable 5.2', note: 'Largest model. Use where quality matters most.' },
];

// Use your own character: export a .glb from Blender (or any 3D tool), put it
// in the models folder and set url to its path, e.g. 'models/character.glb'.
// Every agent then uses it, tinted in its own chrome color. Name animation
// clips Idle, Walk and Work to have them play automatically.
export const CHARACTER = {
  url: null,
  scale: 1,           // make the model about 2.2 units tall
  yOffset: 0,         // lift it if its feet sink into the floor
  rotateY: 0,         // turn it if it faces the wrong way (radians)
  keepMaterials: false, // true keeps the model's own colors instead of chrome
};

// The orchestrator in the middle of the hub.
export const LEADER = {
  id: 'leader',
  name: 'Leader',
  role: 'Orchestrator',
  color: '#e6eaf0',
  model: 'claude-opus-5-5',
  pos: [0, 0],
  desc: 'Takes in jobs, splits them into tasks, hands work to each sector and signs off on the result.',
};

// Each sector branches off the hub. `center` and `size` are in world units (x, z).
// Desks sit in two rows, 'back' and 'front', all facing the viewer (+z).
// The x value is the desk's position along the row.
export const SECTORS = [
  {
    id: 'video',
    name: 'Video editing room',
    color: '#9fb4ff',
    center: [19, 0],
    size: [20, 12],
    door: [9, 0],
    agents: [
      { id: 'analyzer', name: 'Scout', role: 'Analyzer', color: '#7fd1ff', model: 'claude-haiku-5-5', desk: [12.5, 'back'],
        desc: 'Watches the raw footage, logs scenes, speakers and best moments, and runs the final QC pass.' },
      { id: 'clipping', name: 'Snip', role: 'Clipping', color: '#ff6b6b', model: 'claude-sonnet-5-5', desk: [17, 'back'],
        desc: 'Cuts the raw footage down to selects and builds the rough cut.' },
      { id: 'transitions', name: 'Fade', role: 'Transitions', color: '#b388ff', model: 'claude-opus-5-5', desk: [21.5, 'back'],
        desc: 'Chooses and times transitions between cuts so the edit flows.' },
      { id: 'color', name: 'Hue', role: 'Color grading', color: '#ff8fd8', model: 'claude-sonnet-5-5', desk: [26, 'back'],
        desc: 'Matches shots and applies the grade and look.' },
      { id: 'titles', name: 'Marquee', role: 'Titles', color: '#ffd166', model: 'claude-sonnet-5-5', desk: [14.75, 'front'],
        desc: 'Writes and places titles and lower thirds.' },
      { id: 'captions', name: 'Echo', role: 'Captions', color: '#5eead4', model: 'claude-haiku-5-5', desk: [19.25, 'front'],
        desc: 'Transcribes the dialogue and times on-screen captions to every line.' },
      { id: 'tiktok', name: 'Drop', role: 'TikTok posting', color: '#ff9f43', model: 'claude-sonnet-5-5', desk: [23.75, 'front'],
        desc: 'Cuts the vertical version, writes the post caption and hashtags, and posts to TikTok. Simulated in test mode.' },
    ],
  },
];

// Empty pads showing where future sectors can plug in.
export const FUTURE_PADS = [
  { pos: [-11, 0], label: 'Next sector' },
  { pos: [0, -11], label: 'Next sector' },
  { pos: [0, 11], label: 'Next sector' },
];

export const TEST_JOBS = [
  'Vlog episode 12 rough cut',
  'Three shorts from the podcast',
  'Tutorial intro sequence',
  'Product teaser, 30 seconds',
  'Highlight reel from the stream',
  'Travel montage with music',
];

// Per-agent overrides (model, color) are saved in this browser.
const KEY = 'agenthub.v1';
export function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(KEY)) || { agents: {} }; } catch { return { agents: {} }; }
}
export function savePrefs(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
}
