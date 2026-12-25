# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Berik (formerly Kambing Kabur; the old name stays in the deploy URL, service names, save key, `window.kambing` and mod format): a 3D lane runner (three.js) with a solo mode and a two-player "goat vs farmer" chase over WebSocket. README is in Indonesian; code comments are in English; in-game text is in English and Indonesian (casual Betawi, lo/gue).

## Commands

```sh
npm install
npm start                      # http://localhost:3000 (PORT overrides)
docker compose up -d --build   # game + Caddy HTTPS; needs DOMAIN=... in .env
npx wrangler@4 dev             # Cloudflare version, locally
npm run deploy                 # publishes to https://kambing-kabur.rachmizard-dev.workers.dev; drops live matches
```

No build step, linter or tests. `server.js` reads and gzips `public/` once at startup, so restart it after every edit, including client files.

To check a change by hand, open `/?debug`: it exposes `window.kambing` (`mod(json)` to try a character mod, `start`, `move`, `jump`, `slide`, `vsBot`, `get()`, `set({speed,power,runs})`, and `stop()` + `tick(dt)` + `render()` to step frames manually). For multiplayer, open two tabs; an invite link is `#play-CODE`.

Env vars: `PORT`, `PUBLIC_URL` (base URL for the link preview image), `MAX_PLAYERS`.

## Architecture

- `relay.js`: the match relay (groups, visibility, limits, reconnect grace) and the number of players online (`{t:'count', n}`: every open socket, sent on connect and at most once a second after a change). No game logic, no persistence. Shared by both servers.
- `server.js`: Node server: static files plus the relay at `/live`.
- `worker.js` + `wrangler.jsonc`: the live Cloudflare version. One Durable Object (`all`) runs the relay in memory with plain `accept()`; do not switch to hibernation without persisting relay state. Workers cannot send WebSocket pings, so it sends `{t:'beat'}` and `live.js` answers with `ping`.
- `public/live.js`: client transport. Exposes `window.claude.use('room')`, returning `{ peers, onPeers, presence }`, and `use('online')`, returning `{ onCount }`. The game only talks to this interface. Every page connects at load for the count. An idle page (no `k` in its state) pings rarely and disconnects after 30 s in the background, to save the Cloudflare daily limit; keep it that way. Going from idle to looking for a match reopens a quiet or missing socket at once (`fresh()`).
- `public/index.html`: the whole game (CSS, markup, script), split by `/* ---------- Section ---------- */` comments. Gameplay constants are under **Tuning**.

### Server constraints

- Static files are an explicit allowlist: a new file in `public/` returns 404 until its name is added to the `files` loop (and its extension to `TYPES`). Exception: `public/mods/*.json` is read from the folder at startup.
- On Cloudflare everything in `public/` is public. Headers for files other than `index.html` come from `public/_headers`.
- `CSP` blocks new external origins; only Google Fonts is allowed. It is defined in both `server.js` and `worker.js`: change both.
- `__ORIGIN__` in `index.html` is replaced per request.
- Matches live in one process's memory: run a single instance only. A restart drops live matches.

### Multiplayer

- There are no events, only presence: each client publishes its latest state object, merged by patch (`null` deletes a key), and the server forwards it to others in the same match code (`''` = Quick match). Messages over 4096 bytes close the socket; more than 60 per second are dropped.
- The server reads only `code`, `k` and `opp` from the state. `view()` hides a playing client's full state from everyone but its opponent.
- Pairing is a handshake in `netPeers()`: `k:'wait'` -> `inv` -> `acc` -> `k:'play'`. `k:'away'` means waiting but in another app: nobody may invite that player. The lower peer id invites and becomes host; the host picks the seed, first role and round number (`rd`; `rdy` means ready for that round).
- Authority is split: each client decides hits on its own player; the farmer's client decides the catch and result (`res`).
- `m` (movement) and `s` (last 3 shots, numbered) are positional arrays. Change `netSend`/`useItem` and `netRead` together. `netRead` treats peer data as untrusted: keep passing values through `num()`.
- New presence keys must be added to `CLEAR`, or they leak into the next match.

### Game loop and course

- `tick()` -> `step()` in substeps of at most 9 ms for physics, then `build()` extends the course to `dist+VIEW`, then `pose()` draws. `state` (`menu`, `vsmenu`, `count`, `run`, `pause`, `dead`, `over`) gates everything; `vs` is `null` in solo mode.
- Course generation (`row()`, `truckLine()`) must use the seeded `R()`, never `Math.random()`, and must not depend on per-player state. Otherwise the two players get different courses. Scenery and particles use `Math.random()`.
- `row()` always keeps one `safe` lane passable and records it in `path`, which the bot, hints and crash recovery rely on.
- Coordinates: `d` is metres along the course. Objects sit at `z = -d` inside the `world` group, which scrolls (`world.position.z = dist`). The player and camera stay near z=0 outside it; the opponent is drawn at `z = -(opp.d - dist)`. Lanes 0-2 map to `x = (lane-1)*LANE`.
- Models are built in code: parts from the **Model kit** helpers (`rbox`, `lathe`, `tube`, `slab`, `fade`, ...) merged into one vertex-coloured mesh per `MODELS` entry, pooled with `take()`/`give()`. No textures or model files. `mat` is for scenery, `heroMat` (adds an outline light) for characters, corn and pickups; any new material needs the `BEND` define and `onBeforeCompile` hook to follow the curved horizon.
- Hitboxes are the numbers passed to `put()` in `row()`, not the mesh. Changing a model's size does not change what the player hits, so keep the two in line.
- `poseGoat()` and `poseMan()` draw both the local player and the opponent, and get partial state objects from the menu and the network: treat every `S` field except `x` and `y` as optional, and do not allocate there. `putOn()` rebuilds a character for a look and disposes the old geometry.
- Character mods (**Character mods** section, `public/mods/*.json`, format in README) follow the open/closed principle: a new farmer or goat is a new file plus its id in `mods/index.json`. Never special-case a mod id in code. Extend the tables instead: `SHAPES` (shape types), `KINDS` (characters: colour groups, hideable pieces, own `options`, slots, `pick`/`choose`; a new kind also needs its looks in `CAST` and a picker in the menu), `manPieces` and `goatPieces` (what they are made of), `manBodies`, `goatHorns`, `goatFurs`.
- `readMod()` treats a mod as untrusted: strict checks, triangle count before building, then bounds per slot. The stock farmer and the five `SKINS` goats go through the same `putOn()` as mods. In `CAST.goat` stock goats have number ids (saved in `save.skin` and `save.own`), mods have string ids and are free. The scarf ends move every frame, so they are one lasting mesh (`goatEnds`) in its own group, which `goatTie()` only recolours. `putOn()` swaps only the mesh directly on each joint, because the next joint hangs on the same group. `wear()` runs in `fresh()`, never during a run.
- Colour group, piece, slot and shape names are a public format (`"kambing": 1`): do not rename them.
- All on-screen text goes through the **Language** section: the English string is the key, `ID` holds the Indonesian one. Use `txt(id,key,values)` for text that stays on screen, `T()` or `say()` for the rest, and add every new string to `ID`. Never build sentences by joining pieces; use `{x}` values.
- Sound effects are synthesised. Music is two files in `public/sounds`; `dj()` picks the track from `state` every frame and fades between them. The `loop` seconds in `TRACKS` match how each file was cut, so a new file needs its own values.
- Progress is saved in `localStorage` under `kambing-kabur-1`.
