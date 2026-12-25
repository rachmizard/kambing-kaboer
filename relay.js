'use strict';
// Live matches: passes each player's state to the other players with the same match code ('' is Quick match).
// Shared by server.js (Node) and worker.js (Cloudflare). It keeps everything in memory.
const crypto = require('crypto');

const MAX_IN_MATCH = 8;        // people waiting under one match code
const MAX_BYTES = 4096;        // largest message a player may send
const MAX_PER_SECOND = 60;     // messages per player; more are dropped
const GRACE_MS = 5000;         // time to reconnect before the other player is told
const COUNT_MS = 1000;         // a new player count goes out at most this often

module.exports = { MAX_BYTES, createRelay };

// Call connect() for each new socket, with { send(text), close(code), kill() }. It returns { message(text), closed() }.
function createRelay(maxPlayers) {
  const players = new Map(); // id -> { id, sock, state, group, told, left }
  const groups = new Map();  // code -> Set of players
  const tell = (p, msg) => { if (p.sock) p.sock.send(JSON.stringify(msg)); };
  // Everyone connected counts, in a match or not. A player who may still reconnect does not, or a page reload would count twice.
  let counting = null;
  const online = () => { let n = 0; for (const p of players.values()) if (p.sock) n++; return { t: 'count', n }; };
  const recount = () => { counting ??= setTimeout(() => { counting = null; const msg = online(); for (const p of players.values()) tell(p, msg); }, COUNT_MS); };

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

  function connect(sock) {
    let me = null, count = 0, since = Date.now();
    const hello = setTimeout(() => { if (!me) sock.close(4000); }, 5000);
    return {
      message(text) {
        const now = Date.now(); if (now - since > 1000) { since = now; count = 0; } if (++count > MAX_PER_SECOND) return;
        let m; try { m = JSON.parse(text); } catch { return; } if (!m || typeof m !== 'object') return;
        if (!me) { // first message: a secret only this page knows. Its hash is the public id, so a reconnect keeps the id.
          if (m.t !== 'hello' || typeof m.key !== 'string' || m.key.length < 16 || m.key.length > 64) return sock.close(4001);
          const id = crypto.createHash('sha256').update(m.key).digest('hex').slice(0, 16); clearTimeout(hello);
          me = players.get(id); if (me) { clearTimeout(me.left); const old = me.sock; me.sock = sock; if (old && old !== sock) old.kill(); }
          else { if (players.size >= maxPlayers) { me = null; return sock.close(4002); } me = { id, sock, state: {}, group: null, told: null }; players.set(id, me); }
          tell(me, { t: 'you', id }); tell(me, online()); recount(); if (me.group !== null) tell(me, { t: 'here', peers: [...groups.get(me.group)].filter(o => o !== me).map(o => [o.id, view(o, me)]) }); return;
        }
        if (m.t === 'ping') return tell(me, { t: 'pong' });
        if (m.t === 'state' && m.p && typeof m.p === 'object' && !Array.isArray(m.p)) update(me, m.p);
      },
      closed() { clearTimeout(hello); if (!me || me.sock !== sock) return; const p = me; p.sock = null; recount(); p.left = setTimeout(() => { leave(p); players.delete(p.id); }, GRACE_MS); },
    };
  }
  return { connect };
}
