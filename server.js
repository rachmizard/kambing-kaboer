'use strict';
// Kambing Kabur server: serves the game and passes each player's state to the other player.
// It keeps nothing on disk. Settings: PORT, PUBLIC_URL (optional), MAX_PLAYERS (optional).
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || 1000;
const MAX_IN_MATCH = 8;        // people waiting under one match code
const MAX_BYTES = 4096;        // largest message a player may send
const MAX_PER_SECOND = 60;     // messages per player; more are dropped
const GRACE_MS = 5000;         // time to reconnect before the other player is told

/* ---------- Files. Only the names listed here can be fetched. ---------- */
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', txt: 'text/plain; charset=utf-8', jpg: 'image/jpeg' };
const files = {};
for (const name of ['index.html', 'live.js', 'three.min.js', 'three.LICENSE.txt', 'cover.jpg']) {
  const body = fs.readFileSync(path.join(__dirname, 'public', name)), type = TYPES[name.split('.').pop()];
  files['/' + name] = { body, type, gz: name.endsWith('.jpg') ? null : zlib.gzipSync(body), tag: '"' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"' };
}
const page = files['/index.html'].body.toString();
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";

function origin(req) { // used for the preview picture that chat apps show with the link
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '').replace(/["<>&]/g, '');
  const host = String(req.headers.host || ''), proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  return /^[a-z0-9.:[\]-]+$/i.test(host) && /^https?$/.test(proto) ? proto + '://' + host : '';
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  const url = req.url.split('?')[0], head = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  if (url === '/healthz') { res.writeHead(200, head); return res.end('ok'); }
  const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (url === '/' || url === '/index.html') {
    const html = Buffer.from(page.replaceAll('__ORIGIN__', origin(req))), body = gzip ? zlib.gzipSync(html) : html;
    res.writeHead(200, { ...head, 'Content-Type': TYPES.html, 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding', ...(gzip ? { 'Content-Encoding': 'gzip' } : {}), 'Content-Length': body.length });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }
  const f = Object.hasOwn(files, url) && files[url];
  if (!f) { res.writeHead(404, { ...head, 'Content-Type': TYPES.txt }); return res.end('Not found'); }
  if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, { ETag: f.tag }); return res.end(); }
  const body = gzip && f.gz ? f.gz : f.body;
  res.writeHead(200, { ...head, 'Content-Type': f.type, ETag: f.tag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding', ...(gzip && f.gz ? { 'Content-Encoding': 'gzip' } : {}), 'Content-Length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
});

/* ---------- Live matches. A group is everyone with the same match code ('' is Quick match). ---------- */
const players = new Map(); // id -> { id, ws, state, group, left, seen:Set }
const groups = new Map();  // code -> Set of players
const wss = new WebSocketServer({ server, path: '/live', maxPayload: MAX_BYTES });
const tell = (p, msg) => { if (p.ws && p.ws.readyState === 1 && p.ws.bufferedAmount < 65536) p.ws.send(JSON.stringify(msg)); };

function leave(p) {
  const g = groups.get(p.group); if (!g) return;
  g.delete(p); for (const o of g) tell(o, { t: 'left', id: p.id }); if (!g.size) groups.delete(p.group); p.group = null; p.told = null;
}
// The opponent hears everything. Others in the group only need to know that this player is busy.
const view = (p, to) => p.state.k === 'play' && p.state.opp !== to.id ? { k: 'play', code: p.state.code } : p.state;
function update(p, state) {
  const code = typeof state.code === 'string' && /^[A-Z0-9]{0,5}$/.test(state.code) ? state.code : null;
  if (p.group !== code) {
    if (p.group !== null) { leave(p); }
    if (code !== null) {
      const g = groups.get(code) || new Set();
      if (code !== '' && g.size >= MAX_IN_MATCH) return tell(p, { t: 'full' });
      p.state = state; tell(p, { t: 'here', peers: [...g].map(o => [o.id, view(o, p)]) }); groups.set(code, g); g.add(p); p.group = code;
    } else tell(p, { t: 'here', peers: [] });
  }
  const busy = state.k === 'play', was = p.state.k === 'play' && p.told === 'busy'; p.state = state;
  if (p.group === null) return;
  for (const o of groups.get(p.group)) if (o !== p && !(busy && was && state.opp !== o.id)) tell(o, { t: 'peer', id: p.id, p: view(p, o) });
  p.told = busy ? 'busy' : 'free';
}

wss.on('connection', ws => {
  let me = null, count = 0, since = Date.now(); ws.alive = true;
  ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
  const hello = setTimeout(() => { if (!me) ws.close(4000); }, 5000);
  ws.on('message', (raw, binary) => {
    const now = Date.now(); if (now - since > 1000) { since = now; count = 0; } if (++count > MAX_PER_SECOND || binary) return;
    let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return;
    if (!me) { // first message: a secret only this page knows. Its hash is the public id, so a reconnect keeps the id.
      if (m.t !== 'hello' || typeof m.key !== 'string' || m.key.length < 16 || m.key.length > 64) return ws.close(4001);
      const id = crypto.createHash('sha256').update(m.key).digest('hex').slice(0, 16); clearTimeout(hello);
      me = players.get(id); if (me) { clearTimeout(me.left); const old = me.ws; me.ws = ws; if (old && old !== ws) old.terminate(); }
      else { if (players.size >= MAX_PLAYERS) { me = null; return ws.close(4002); } me = { id, ws, state: {}, group: null, told: null }; players.set(id, me); }
      tell(me, { t: 'you', id }); if (me.group !== null) tell(me, { t: 'here', peers: [...groups.get(me.group)].filter(o => o !== me).map(o => [o.id, view(o, me)]) }); return;
    }
    if (m.t === 'ping') return tell(me, { t: 'pong' });
    if (m.t === 'state' && m.p && typeof m.p === 'object' && !Array.isArray(m.p)) update(me, m.p);
  });
  ws.on('close', () => { clearTimeout(hello); if (!me || me.ws !== ws) return; const p = me; p.ws = null; p.left = setTimeout(() => { leave(p); players.delete(p.id); }, GRACE_MS); });
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 20000).unref();

server.listen(PORT, () => console.log('Kambing Kabur is running on port ' + PORT));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { for (const ws of wss.clients) ws.close(1001); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); });
