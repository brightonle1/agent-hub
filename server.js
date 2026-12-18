#!/usr/bin/env node
// Agent Hub local server. No dependencies: Node 18 or newer.
//
// Serves the app in ./public and keeps your data on this computer in ./data
// (or the folder in AGENT_HUB_DATA):
//   data/state.json   hub state: agent models and colors, jobs, activity, graph
//   data/vault/       every note the agents write, as Markdown you can open in Obsidian
//
// It also reads, and never changes, your clips in ~/Movies/Vlogs (or the folder
// in AGENT_HUB_MEDIA), for previews. The style vault in ./vault (LUTs, the
// style profile) is read, and approved grades are written to vault/style/color/approved.
//
// Listens on 127.0.0.1 only, so nothing outside this computer can reach it.
//
//   node server.js            start on http://127.0.0.1:4321
//   node server.js --open     start and open it in your browser
//   PORT=5000 node server.js  pick another port

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import os from 'node:os';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.resolve(process.env.AGENT_HUB_DATA || path.join(ROOT, 'data'));
const VAULT = path.join(DATA, 'vault');
const STATE = path.join(DATA, 'state.json');
const MEDIA = path.resolve(process.env.AGENT_HUB_MEDIA || path.join(os.homedir(), 'Movies', 'Vlogs'));
const STYLE = path.join(ROOT, 'vault', 'style');
const VIDEO_EXT = new Set(['.mp4', '.mov', '.m4v']);
const HOST = '127.0.0.1';
const FIRST_PORT = Number(process.env.PORT) || 4321;
const MAX_BODY = 8 * 1024 * 1024;
const VERSION = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8')).version;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.md': 'text/markdown; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.cube': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

let port = FIRST_PORT;

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  const buf = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(buf);
}

// Only this computer's browser, on this server's own page, may use the API.
// Checking Host stops other sites reaching it through DNS tricks; checking
// Origin and the JSON content type stops other pages from writing to it.
function allowed(req) {
  const host = (req.headers.host || '').toLowerCase();
  const okHosts = [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`];
  if (!okHosts.includes(host)) return false;
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origin = req.headers.origin;
  if (origin && !okHosts.map((h) => `http://${h}`).includes(origin.toLowerCase())) return false;
  return (req.headers['content-type'] || '').startsWith('application/json');
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Too large'), { status: 413 });
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}

async function writeAtomic(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, text);
  await fs.rename(tmp, file);
}

// Vault paths look like "job-03/analysis.md": letters, digits, space, dot, dash,
// underscore and slashes, ending in .md, and never leaving the vault.
function vaultPath(rel) {
  if (!/^[\w .-]+(\/[\w .-]+)*\.md$/.test(rel) || rel.split('/').some((p) => p === '..' || p === '.')) return null;
  const full = path.resolve(VAULT, rel);
  return full.startsWith(VAULT + path.sep) ? full : null;
}

// Resolve a relative path inside a base folder, or null if it would leave it.
function inside(base, rel) {
  if (rel.split(/[\\/]/).some((p) => p === '..')) return null;
  const full = path.resolve(base, rel);
  return full === base || full.startsWith(base + path.sep) ? full : null;
}

// Stream a file with Range support, so videos can seek.
async function streamFile(req, res, file) {
  const st = await fs.stat(file);
  if (!st.isFile()) return send(res, 404, { error: 'Not a file' });
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = st.size - 1, status = 200;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    if (start > end || start >= st.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      return res.end();
    }
    status = 206;
  }
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' };
  if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  res.writeHead(status, headers);
  if (req.method === 'HEAD') return res.end();
  createReadStream(file, { start, end }).pipe(res);
}

async function api(req, res, url) {
  if (!allowed(req)) return send(res, 403, { error: 'Forbidden' });
  const route = url.pathname.slice('/api/'.length);

  if (route === 'health' && req.method === 'GET') {
    return send(res, 200, { ok: true, app: 'agent-hub', version: VERSION, dataDir: DATA, vaultDir: VAULT, mediaDir: MEDIA, styleDir: STYLE });
  }

  if (route === 'state') {
    if (req.method === 'GET') {
      try { return send(res, 200, await fs.readFile(STATE, 'utf8')); }
      catch (e) { if (e.code === 'ENOENT') return send(res, 200, 'null'); throw e; }
    }
    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (!body || typeof body !== 'object') return send(res, 400, { error: 'Expected a JSON object' });
      await writeAtomic(STATE, JSON.stringify(body, null, 1));
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') {
      await fs.rm(STATE, { force: true });
      return send(res, 200, { ok: true });
    }
  }

  // Your clips, read only. ?dir= is relative to the media folder.
  if (route === 'media/list' && req.method === 'GET') {
    const rel = url.searchParams.get('dir') || '';
    const dir = inside(MEDIA, rel);
    if (!dir) return send(res, 400, { error: 'Bad folder' });
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); }
    catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return send(res, 200, { root: MEDIA, dir: rel, missing: true, dirs: [], files: [] }); throw e; }
    const dirs = [], files = [];
    for (const d of entries) {
      if (d.name.startsWith('.')) continue;
      if (d.isDirectory()) dirs.push(d.name);
      else if (VIDEO_EXT.has(path.extname(d.name).toLowerCase())) {
        const st = await fs.stat(path.join(dir, d.name));
        files.push({ name: d.name, path: path.posix.join(rel, d.name), size: st.size });
      }
    }
    dirs.sort(); files.sort((a, b) => a.name.localeCompare(b.name));
    return send(res, 200, { root: MEDIA, dir: rel, dirs, files });
  }
  if (route.startsWith('media/file/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const file = inside(MEDIA, decodeURIComponent(route.slice('media/file/'.length)));
    if (!file || !VIDEO_EXT.has(path.extname(file).toLowerCase())) return send(res, 400, { error: 'Bad clip path' });
    try { return await streamFile(req, res, file); }
    catch (e) { if (e.code === 'ENOENT') return send(res, 404, { error: 'No such clip' }); throw e; }
  }

  // The style vault: read anything in it; write only approved grades.
  if (route.startsWith('style/')) {
    const rel = decodeURIComponent(route.slice('style/'.length));
    const file = inside(STYLE, rel);
    if (!file || file === STYLE) return send(res, 400, { error: 'Bad style path' });
    if (req.method === 'GET') {
      try { return await streamFile(req, res, file); }
      catch (e) { if (e.code === 'ENOENT') return send(res, 404, { error: 'Not found' }); throw e; }
    }
    if (req.method === 'PUT') {
      if (!/^color\/approved\/[\w.-]+\.(cube|md)$/.test(rel)) return send(res, 400, { error: 'Only approved grades can be saved here' });
      const body = await readBody(req);
      if (typeof body?.text !== 'string') return send(res, 400, { error: 'Expected { text }' });
      await writeAtomic(file, body.text);
      return send(res, 200, { ok: true, path: path.relative(ROOT, file) });
    }
  }

  if (route.startsWith('vault/')) {
    const file = vaultPath(decodeURIComponent(route.slice('vault/'.length)));
    if (!file) return send(res, 400, { error: 'Bad note path' });
    if (req.method === 'GET') {
      try { return send(res, 200, await fs.readFile(file, 'utf8'), TYPES['.md']); }
      catch (e) { if (e.code === 'ENOENT') return send(res, 404, { error: 'No such note' }); throw e; }
    }
    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (typeof body?.text !== 'string') return send(res, 400, { error: 'Expected { text }' });
      await writeAtomic(file, body.text);
      return send(res, 200, { ok: true });
    }
  }

  return send(res, 404, { error: 'Not found' });
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', TYPES['.txt']);
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(PUBLIC, '.' + rel);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden', TYPES['.txt']);
  try {
    const data = await fs.readFile(file);
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    // Vendored libraries and fonts never change; the app's own files are
    // revalidated each load so edits show up on refresh.
    const cache = rel.startsWith('/vendor/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'EISDIR') return send(res, 404, 'Not found', TYPES['.txt']);
    throw e;
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else await serveStatic(req, res, url);
  } catch (e) {
    if (e instanceof SyntaxError) return send(res, 400, { error: 'Bad JSON' });
    console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Server error' });
  }
});

function openBrowser(u) {
  const cmd = process.platform === 'darwin' ? ['open', [u]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', u]] : ['xdg-open', [u]];
  execFile(cmd[0], cmd[1], () => {});
}

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && port < FIRST_PORT + 10) {
    port += 1;
    server.listen(port, HOST);
  } else {
    console.error(e.message);
    process.exit(1);
  }
});

server.on('listening', async () => {
  await fs.mkdir(VAULT, { recursive: true });
  const u = `http://127.0.0.1:${port}`;
  console.log(`\n  Agent Hub is running at ${u}`);
  console.log(`  Your data is saved in ${DATA}`);
  console.log(`  Clips for previews are read from ${MEDIA}`);
  console.log('  Press Ctrl+C to stop.\n');
  if (process.argv.includes('--open')) openBrowser(u);
});

server.listen(port, HOST);
