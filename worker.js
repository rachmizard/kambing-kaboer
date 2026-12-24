// Kambing Kabur on Cloudflare. Does the same job as server.js: Workers serve the files, one Durable Object holds the live matches.
import { DurableObject } from 'cloudflare:workers';
import { MAX_BYTES, createRelay } from './relay.js';

const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }; // other files get these from public/_headers
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";
const BEAT_MS = 20000;

export default {
  async fetch(req, env) { // only runs for the paths in run_worker_first (wrangler.jsonc) and for unknown paths
    const url = new URL(req.url);
    if (url.pathname === '/live') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Upgrade required', { status: 426, headers: HEAD });
      return env.MATCHES.getByName('all', { locationHint: 'apac' }).fetch(req); // one object, so that everyone can meet
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 });
    if (url.pathname === '/healthz') return new Response('ok', { headers: HEAD });
    if (url.pathname !== '/' && url.pathname !== '/index.html') return new Response('Not found', { status: 404, headers: HEAD });
    const page = await env.ASSETS.fetch(new URL('/index.html', url));
    return new Response((await page.text()).replaceAll('__ORIGIN__', url.origin), { headers: { ...HEAD, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache' } });
  },
};

// Uses plain accept(), not hibernation: the relay keeps matches and timers in memory, so it must stay awake while anyone is connected.
export class Matches extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.relay = createRelay(Number(env.MAX_PLAYERS) || 1000); this.links = new Set(); this.timer = null; }

  fetch() {
    const { 0: client, 1: ws } = new WebSocketPair(); ws.accept();
    const link = { alive: true, ask: () => send('{"t":"beat"}'), end: code => { if (!this.links.delete(link)) return; try { ws.close(code); } catch {} on.closed(); if (!this.links.size) { clearInterval(this.timer); this.timer = null; } } };
    const send = text => { try { ws.send(text); } catch {} };
    const on = this.relay.connect({ send, close: code => link.end(code), kill: () => link.end(1000) });
    ws.addEventListener('message', e => { if (!this.links.has(link)) return; link.alive = true; if (typeof e.data !== 'string') return; if (e.data.length > MAX_BYTES) return link.end(1009); on.message(e.data); });
    ws.addEventListener('close', () => link.end(1000)); ws.addEventListener('error', () => link.end(1011));
    this.links.add(link); this.timer ??= setInterval(() => this.beat(), BEAT_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  // Workers cannot send WebSocket pings, so ask the page itself and drop it if it stays silent.
  beat() { for (const link of [...this.links]) { if (!link.alive) { link.end(1001); continue; } link.alive = false; link.ask(); } }
}
