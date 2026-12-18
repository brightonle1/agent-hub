# Agent Hub

A 3D overhead office where AI agents work together. The **Group Leader**
stands on the hub in the middle, and sectors branch off it. The first sector is the
**Video editing room**, with seven agents:

| Agent | Role | Default model |
|---|---|---|
| Scout | Analyzer (scene log, final QC) | Haiku 5.5 |
| Snip | Clipping (selects, rough cut) | Sonnet 5.5 |
| Marquee | Titles, lower thirds, captions | Sonnet 5.5 |
| Fade | Transitions | Opus 5.5 |
| Echo | Captions | Haiku 5.5 |
| Drop | TikTok posting (simulated) | Sonnet 5.5 |
| Hue | Color grading | Sonnet 5.5 |

Everything runs in **test mode**: a simulated pipeline (Brief → Analyze → Clip →
Swarm → Polish → QC → Sign-off → Post) drives the agents so you can see how they hand
work to each other. No footage is edited yet.

## Run it on your Mac

Agent Hub is a local-first web app: it runs on your computer, in your browser,
and your data stays on your computer.

1. Install [Node.js](https://nodejs.org) 18 or newer (LTS is fine), or run `brew install node`.
2. Double-click **`start.command`** in this folder. It starts the app and opens
   it in your browser at http://127.0.0.1:4321. Keep the Terminal window open
   while you use it; close it to stop the app.

From a terminal instead: `npm start` (or `node server.js --open`). There is
nothing to install with npm: the app has no dependencies, and three.js and the
fonts ship in `public/vendor`, so it works offline.

To keep it in your Dock, open it in Chrome and choose **Install Agent Hub**
(the icon at the right of the address bar), or in Safari choose
**File → Add to Dock**. The app server still has to be running.

If macOS says `start.command` can't be opened, right-click it, choose **Open**,
then **Open** again. If port 4321 is busy it uses the next free one; set
`PORT=5000` to choose your own.

## Use it

- Drag to orbit, right-drag to pan, scroll to zoom. Camera buttons jump to the hub, the room or the leader.
- To use your own character, export a `.glb`, put it in `public/models/` and set `CHARACTER.url` in `public/js/config.js`. Every agent uses it in its own chrome color.
- Click an agent (or its name tag) to see what it is doing, its recent activity, notes and commits, and to change its **model** and **color**. Choices are saved with the rest of your data.
- **Graph** (or press `g`) shows an Obsidian-style link graph: agents, the leader, jobs, notes and commits, with dashed lines for handoffs between agents. Drag nodes, scroll to zoom, double-click to re-fit.
- Click a note in an agent's panel to read it.
- Handoffs show as chrome glass tubes between agents. A light runs from the sender to the receiver, and a tag says what was passed. Links stay up until the crew heads out to the Group Leader for the swarm, then clear for the next round. The Graph view shows the same links as glowing tubes.
- **Grade preview:** once Hue finishes a grade, click Hue. You get a before/after of a frame from your clips with the base LUT (`vault/style/color/grade-0348.cube`, D-Log M to Rec.709) applied live, plus sliders for warmth, saturation, contrast, exposure and LUT strength (up to 200%), and a notes box. Drag on the picture to move the divider. **Approve** bakes it all into a new `.cube` in `vault/style/color/approved/` with a Markdown note. Clips are read from `~/Movies/Vlogs/cooking/cooking_06` (set `AGENT_HUB_MEDIA` for another folder) and never changed, or use **Open clip…** for any file. Chrome needs hardware HEVC decoding for D-Log M clips; Safari plays them.
- Space pauses; 1× / 2× / 4× sets the sim speed.
- Reloading or restarting picks up where you left off: settings, history and the graph are restored, and job numbering continues.

## Your data

Everything is saved in the `data` folder next to `server.js` (git ignores it):

```
data/state.json     agent models and colors, jobs, activity, the graph, view settings
data/vault/         every note the agents write, as Markdown
  agents/Scout.md     one page per agent
  job-01/job.md       one folder per job, with each agent's notes
```

The vault is plain Markdown with front matter and `[[wiki links]]`, so you can
open `data/vault` as a vault in Obsidian and see the same links as the Graph tab.
Set `AGENT_HUB_DATA=/path/to/folder` to keep data somewhere else, such as
inside your Obsidian folder.

The **Data** button shows where things are saved, and lets you export a backup
(one JSON file), import one, or clear the history. Clearing keeps agent models
and colors, and leaves notes already written in the vault on disk.

The server listens on 127.0.0.1 only, so nothing outside your computer can
reach it, and it rejects requests from other websites.

## Hosting it as a site later

Everything the browser needs is in `public/`, with no build step, so any static
host (GitHub Pages, Netlify, Cloudflare Pages, S3) can serve that folder as is.
When there is no local server, the app saves to the browser's IndexedDB
instead of the `data` folder, with the same export and import. `public/js/store.js`
is the one place that decides where data goes, so a synced backend can be added
there as a third store when the site needs accounts.

## Layout

```
start.command          double-click launcher for macOS
server.js              local server: serves public/, saves to data/ (no dependencies)
public/index.html      page shell
public/manifest.webmanifest, sw.js, icons/   installable app and offline support
public/css/            styles and fonts
public/js/config.js    sectors, agents, models, colors  <- add sectors and agents here
public/js/store.js     where data is saved: local folder or browser
public/js/persist.js   saving and restoring state, Markdown notes
public/js/world.js     3D room, desks, hub, routing between areas
public/js/agent.js     the chrome bean bot and its walk / work animations
public/js/sim.js       test-mode pipeline (swap steps for real agent calls later)
public/js/graph.js     link graph view
public/js/main.js      wiring: renderer, camera, panel, clicks, loop
public/vendor/         three.js r170 and fonts, kept local for offline use
```

## Adding a sector

Add an entry to `SECTORS` in `public/js/config.js` with a `center`, `size`, `door` and its
agents, then add a pipeline for it in `public/js/sim.js`. The empty "Next sector" pads
mark where new rooms can go.

## Hooking up real agents later

Each sim step is an async function (`walk`, `work`, `handoff`, `note`, `commit`).
To make an agent real, replace its `work(...)` call with a call to your agent and
write its output with `ctx.note(...)`: it lands in the vault as Markdown and
shows in the graph and panels the same way. Calls to model APIs belong in
`server.js` (or a new module it loads), so API keys stay on your computer and
never reach the browser.
