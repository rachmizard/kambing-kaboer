// Connects the game to server.js. It gives the game the few calls it needs: presence, peers and onPeers.
{
  const bytes = crypto.getRandomValues(new Uint8Array(24)), key = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  const others = new Map(), listeners = [];
  let ws = null, me = '', mine = {}, timer = 0, firing = false, tries = 0, ready = null, wanted = false, retry = 0, asked = 0, away = 0;
  const peers = () => [...(me ? [{ peer: me, sameTab: true, kind: 'viewer', presence: mine }] : []), ...[...others].map(([peer, presence]) => ({ peer, sameTab: false, kind: 'viewer', presence }))];
  const fire = () => { if (firing) return; firing = true; setTimeout(() => { firing = false; const p = peers(); for (const f of listeners) f({ peers: p }); }, 0); };
  const flush = () => { timer = 0; if (ws && ws.readyState === 1 && me) ws.send(JSON.stringify({ t: 'state', p: mine })); };
  const push = () => { if (!timer) timer = setTimeout(flush, 30); };
  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + location.pathname.replace(/[^/]*$/, '') + 'live'); const s = ws;
    s.onopen = () => s.send(JSON.stringify({ t: 'hello', key }));
    s.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; } asked = 0;
      if (m.t === 'you') { me = m.id; tries = 0; if (Object.keys(mine).length) push(); if (ready) { ready(true); ready = null; } }
      else if (m.t === 'beat') { if (s === ws) s.send('{"t":"ping"}'); return; } // the Cloudflare server asks if this page is still there
      else if (m.t === 'here') { others.clear(); for (const [id, p] of m.peers) others.set(id, p); }
      else if (m.t === 'peer') others.set(m.id, m.p); else if (m.t === 'left') others.delete(m.id); else return;
      fire();
    };
    s.onclose = () => { if (s !== ws) return; ws = null; if (wanted) retry = setTimeout(connect, Math.min(8000, 400 * 2 ** tries++)); };
  }
  // A phone can lose the network without closing the socket. Ask the server for an answer, and open a new socket if none comes. The key keeps the player id.
  const renew = () => { const s = ws; ws = null; clearTimeout(retry); tries = asked = 0; connect(); if (s) s.close(); };
  const probe = () => { if (!wanted || document.hidden || !ws || ws.readyState !== 1 || !me) return; if (!asked) { asked = Date.now(); ws.send('{"t":"ping"}'); } else if (Date.now() - asked > 6000) renew(); };
  setInterval(probe, 3000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { away = Date.now(); return; } if (!wanted) return; if (!ws || ws.readyState > 1 || Date.now() - away > 15000) renew(); else { asked = 0; probe(); } });
  const room = { peers, onPeers: f => { listeners.push(f); fire(); return () => {}; },
    presence: async patch => { const next = { ...mine }; for (const k in patch) if (patch[k] === null) delete next[k]; else next[k] = patch[k]; mine = next; push(); fire(); } };
  window.claude = { use: async name => { if (name !== 'room') return null; if (me && ws) return room; wanted = true; const ok = new Promise(r => { ready = r; setTimeout(r, 12000, false); }); if (!ws) connect(); return await ok ? room : null; } };
}
