// Connects the game to server.js. It gives the game the few calls it needs: presence, peers and onPeers for a match, onCount for the number of players online.
{
  const bytes = crypto.getRandomValues(new Uint8Array(24)), key = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  const others = new Map(), listeners = [], counters = [];
  let ws = null, me = '', mine = {}, timer = 0, firing = false, tries = 0, ready = null, wanted = false, retry = 0, asked = 0, heard = 0, up = false, away = 0, online = null;
  const peers = () => [...(me ? [{ peer: me, sameTab: true, kind: 'viewer', presence: mine }] : []), ...[...others].map(([peer, presence]) => ({ peer, sameTab: false, kind: 'viewer', presence }))];
  const fire = () => { if (firing) return; firing = true; setTimeout(() => { firing = false; const p = peers(); for (const f of listeners) f({ peers: p }); }, 0); };
  const flush = () => { timer = 0; if (ws && ws.readyState === 1 && me) ws.send(JSON.stringify({ t: 'state', p: mine })); };
  const count = n => { online = n; for (const f of counters) f(n); };
  const idle = () => !ready && !mine.k; // connected only for the player count: not waiting for a match or in one
  const push = () => { if (!timer) timer = setTimeout(flush, 30); };
  function connect() {
    up = false; heard = Date.now();
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + location.pathname.replace(/[^/]*$/, '') + 'live'); const s = ws;
    s.onopen = () => s.send(JSON.stringify({ t: 'hello', key }));
    s.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; } asked = 0; heard = Date.now();
      if (m.t === 'you') { if (s !== ws) return; me = m.id; up = true; tries = 0; if (Object.keys(mine).length) push(); if (ready) { ready(true); ready = null; } }
      else if (m.t === 'beat') { if (s === ws) s.send('{"t":"ping"}'); return; } // the Cloudflare server asks if this page is still there
      else if (m.t === 'count') { count(m.n); return; }
      else if (m.t === 'here') { others.clear(); for (const [id, p] of m.peers) others.set(id, p); }
      else if (m.t === 'peer') others.set(m.id, m.p); else if (m.t === 'left') others.delete(m.id); else return;
      fire();
    };
    s.onclose = () => { if (s !== ws) return; ws = null; count(null); if (wanted) retry = setTimeout(connect, Math.min(idle() ? 60000 : 8000, 400 * 2 ** tries++)); };
  }
  // A phone can lose the network without closing the socket. Ask the server for an answer, and open a new socket if none comes. The key keeps the player id.
  const renew = () => { const s = ws; ws = null; clearTimeout(retry); tries = asked = 0; connect(); if (s) s.close(); };
  const lost = () => { count(null); renew(); };
  // An idle page may sit on a dead socket or a long retry. Someone who starts looking for a match cannot wait for that.
  const fresh = () => { if (!ws || Date.now() - heard > 3000) renew(); };
  // An idle page only asks after 30 quiet seconds, and hangs up after 30 seconds in the background: on Cloudflare messages and open connections use up the daily limit.
  const probe = () => {
    if (document.hidden) { if (idle() && Date.now() - away > 30000) { const s = ws; ws = null; clearTimeout(retry); count(null); if (s) s.close(); } return; }
    if (!wanted || !ws) return; if (!up) { if (Date.now() - heard > 15000) lost(); return; } // stuck while connecting
    if (ws.readyState !== 1) return; if (asked) { if (Date.now() - asked > 6000) lost(); return; }
    if (!idle() || Date.now() - heard > 30000) { asked = Date.now(); ws.send('{"t":"ping"}'); }
  };
  setInterval(probe, 3000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { away = Date.now(); return; } if (!wanted) return; if (!ws || ws.readyState > 1 || Date.now() - away > 15000) renew(); else { asked = 0; probe(); } });
  const room = { peers, onPeers: f => { listeners.push(f); fire(); return () => {}; },
    presence: async patch => { const next = { ...mine }, was = idle(); for (const k in patch) if (patch[k] === null) delete next[k]; else next[k] = patch[k]; mine = next; if (was && !idle()) fresh(); push(); fire(); } };
  const crowd = { onCount: f => { counters.push(f); f(online); } }; // f gets null while the server cannot be reached
  window.claude = { use: async name => {
    if (name === 'online') { wanted = true; if (!ws) renew(); return crowd; }
    if (name !== 'room') return null; if (up && ws?.readyState === 1 && Date.now() - heard < 3000) return room; wanted = true; tries = 0;
    const ok = new Promise(r => { ready = r; setTimeout(() => { if (ready === r) ready = null; r(false); }, 12000); }); fresh(); return await ok ? room : null; } };
}
