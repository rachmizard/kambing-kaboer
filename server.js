'use strict';
// Berik server: serves the game and passes each player's state to the other player.
// It keeps nothing on disk. Settings: PORT, PUBLIC_URL (optional), MAX_PLAYERS (optional).
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { MAX_BYTES, createRelay } = require('./relay.js');

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || 1000;

/* ---------- Files. Only the names listed here can be fetched, and the character mods in public/mods. ---------- */
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', jpg: 'image/jpeg', mp3: 'audio/mpeg' };
const files = {};
const mods = fs.readdirSync(path.join(__dirname, 'public', 'mods')).filter(name => /^[a-z0-9-]+\.json$/.test(name)).map(name => 'mods/' + name);
for (const name of ['index.html', 'live.js', 'three.min.js', 'three.LICENSE.txt', 'cover.jpg', 'sounds/lobby.mp3', 'sounds/run.mp3', ...mods]) {
  const body = fs.readFileSync(path.join(__dirname, 'public', name)), type = TYPES[name.split('.').pop()];
  files['/' + name] = { body, type, gz: /\.(jpg|mp3)$/.test(name) ? null : zlib.gzipSync(body), tag: '"' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"' };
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

/* ---------- Live matches. The logic is in relay.js. ---------- */
const relay = createRelay(MAX_PLAYERS);
const wss = new WebSocketServer({ server, path: '/live', maxPayload: MAX_BYTES });
wss.on('connection', ws => {
  const link = relay.connect({ send: text => { if (ws.readyState === 1 && ws.bufferedAmount < 65536) ws.send(text); }, close: code => ws.close(code), kill: () => ws.terminate() });
  ws.alive = true; ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
  ws.on('message', (raw, binary) => { if (!binary) link.message(raw.toString()); });
  ws.on('close', link.closed);
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 20000).unref();

server.listen(PORT, () => console.log('Berik is running on port ' + PORT));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { for (const ws of wss.clients) ws.close(1001); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); });
