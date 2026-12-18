// Saving and restoring the hub: a debounced snapshot of everything you'd
// want back after a reload, plus the Markdown notes the agents write.
import { MODELS } from './config.js';

const MAX_FEED = 60;
const MAX_AGENT_NOTES = 40;
const MAX_AGENT_COMMITS = 20;
export const MAX_JOBS_IN_GRAPH = 12; // older jobs leave the graph; their notes stay in the vault

const iso = (d) => (d instanceof Date ? d.toISOString() : d);
const date = (s) => (s ? new Date(s) : new Date());

export function createPersistence({ store, getState, onChange }) {
  let timer = null;
  let saving = null;
  let frozen = false; // set while replacing everything, so nothing old gets saved back
  const status = { lastSaved: null, error: null, kind: store.kind, where: store.where };

  async function flush() {
    clearTimeout(timer);
    timer = null;
    if (frozen) return;
    if (saving) await saving;
    saving = (async () => {
      try {
        const s = getState();
        s.savedAt = new Date().toISOString();
        await store.saveState(s);
        status.lastSaved = new Date();
        status.error = null;
      } catch (e) {
        status.error = e.message || String(e);
      }
      saving = null;
      onChange?.(status);
    })();
    return saving;
  }
  function schedule() {
    if (!timer && !frozen) timer = setTimeout(flush, 800);
  }
  // Swap in a whole new state (import, clear) and reload the app onto it.
  async function replace(next) {
    frozen = true;
    clearTimeout(timer);
    if (saving) await saving;
    await store.saveState(next);
    location.reload();
  }
  // Save right away when the tab is hidden or closed.
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  addEventListener('pagehide', () => flush());

  async function note(path, text) {
    try { await store.writeNote(path, text); } catch (e) { status.error = e.message; onChange?.(status); }
  }

  return { status, schedule, flush, note, replace, snapshot: getState };
}

// ---- Snapshot <-> live objects ----

export function serializeAgents(agents) {
  const out = {};
  for (const a of agents.values()) {
    out[a.id] = {
      activity: a.activity.map((x) => ({ t: iso(x.t), text: x.text })),
      notes: [...new Set(a.notes)].slice(0, MAX_AGENT_NOTES),
      commits: a.commits.slice(0, MAX_AGENT_COMMITS).map((c) => ({ ...c, t: iso(c.t) })),
    };
  }
  return out;
}
export function restoreAgents(agents, data) {
  for (const [id, d] of Object.entries(data || {})) {
    const a = agents.get(id);
    if (!a) continue;
    a.activity = (d.activity || []).map((x) => ({ t: date(x.t), text: x.text }));
    a.notes = d.notes || [];
    a.commits = (d.commits || []).map((c) => ({ ...c, t: date(c.t) }));
  }
}
export const serializeFeed = (feed) => feed.slice(0, MAX_FEED).map((f) => ({ t: iso(f.t), who: f.who.id, text: f.text }));
export const restoreFeed = (agents, data) =>
  (data || []).filter((f) => agents.has(f.who)).map((f) => ({ t: date(f.t), who: agents.get(f.who), text: f.text }));
export const serializeJobs = (jobs) => jobs.map((j) => ({ ...j, start: iso(j.start) }));
export const restoreJobs = (data) => (data || []).map((j) => ({ ...j, start: date(j.start), stopped: j.stopped || !j.done }));

// ---- Markdown notes (Obsidian friendly: front matter and [[wiki links]]) ----

const link = (p) => `[[${p.replace(/\.md$/, '')}]]`;
const modelLabel = (id) => MODELS.find((m) => m.id === id)?.label || id;
const yaml = (o) => '---\n' + Object.entries(o).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n') + '\n---\n';

export function jobNote(job) {
  return yaml({ type: 'job', job: job.id, title: job.title, created: iso(job.start), simulated: true }) +
    `\n# ${job.title}\n\nA test job taken in by [[Group Leader]]. Everything about it is simulated in test mode.\n`;
}

export function agentNote(def, sectorName) {
  return yaml({ type: 'agent', name: def.name, role: def.role, model: def.model, color: def.color, sector: sectorName }) +
    `\n# ${def.name}\n\n**${def.role}** in ${sectorName}. Model: ${modelLabel(def.model)}.\n\n${def.desc}\n`;
}

export function workNote({ path, agent, job, from, also, agents }) {
  const file = path.split('/').pop();
  const links = from.map((f) => (f.includes('/') ? link(f) : link(`${f}/job`)));
  const with_ = also.filter((id) => id !== agent.id).map((id) => `[[${agents.get(id).def.name}]]`);
  return yaml({
    type: 'note', job: job?.id, by: agent.def.name, role: agent.def.role, model: agent.def.model,
    created: new Date().toISOString(), simulated: true,
  }) +
    `\n# ${file}\n\nWritten by [[${agent.def.name}]] (${agent.def.role}, ${modelLabel(agent.def.model)})` +
    (job ? ` for ${link(`${job.id}/job`)}, "${job.title}".` : '.') +
    (links.length ? `\n\nBuilt from: ${links.join(', ')}` : '') +
    (with_.length ? `\n\nWith: ${with_.join(', ')}` : '') +
    `\n\n_Simulated in test mode. A real agent will write its output here._\n`;
}
