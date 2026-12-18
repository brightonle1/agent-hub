# Agent Hub

A 3D overhead office where AI agents work together. The **Leader** (orchestrator)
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

## Use it

- Drag to orbit, right-drag to pan, scroll to zoom. Camera buttons jump to the hub, the room or the leader.
- To use your own character, export a `.glb`, put it in `models/` and set `CHARACTER.url` in `js/config.js`. Every agent uses it in its own chrome color.
- Click an agent (or its name tag) to see what it is doing, its recent activity, notes and commits, and to change its **model** and **color**. Choices are saved in your browser.
- **Graph** (or press `g`) shows an Obsidian-style link graph: agents, the leader, jobs, notes and commits, with dashed lines for handoffs between agents. Drag nodes, scroll to zoom, double-click to re-fit.
- Space pauses; 1× / 2× / 4× sets the sim speed.

## Run locally

It is a static site with no build step. Serve the folder with any static server:

```
python3 -m http.server 8000
```

then open http://localhost:8000. three.js loads from jsDelivr.

## Layout

```
index.html        page shell
css/hub.css       styles
js/config.js      sectors, agents, models, colors  <- add sectors and agents here
js/world.js       3D room, desks, hub, routing between areas
js/agent.js       the chrome bean bot and its walk / work animations
js/sim.js         test-mode pipeline (swap steps for real agent calls later)
js/graph.js       link graph view
js/main.js        wiring: renderer, camera, panel, clicks, loop
```

## Adding a sector

Add an entry to `SECTORS` in `js/config.js` with a `center`, `size`, `door` and its
agents, then add a pipeline for it in `js/sim.js`. The empty "Next sector" pads
mark where new rooms can go.

## Hooking up real agents later

Each sim step is an async function (`walk`, `work`, `handoff`, `note`, `commit`).
To make an agent real, replace its `work(...)` call with a call to your agent and
write its output to notes (for example an Obsidian vault) and commits to this
repo; the graph and panels will show them the same way.
