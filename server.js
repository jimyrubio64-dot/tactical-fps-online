// ============================================================
//  Tactical FPS — ONLINE TEST server (step-1 prototype)
//  ------------------------------------------------------------
//  What this does, in plain words:
//   * Serves the game page (public/index.html) over HTTP.
//   * Runs a WebSocket server on the SAME port. Players connect,
//     create a private room (they get a short code) or join one
//     with a code. Up to 4 players per room.
//   * The server is the referee: it keeps every player's
//     position, health, deaths and respawns, and broadcasts a
//     snapshot of the whole room ~20 times a second.
//   * Shooting is "hitscan": the client says "I shot player X",
//     and the SERVER checks the claim (same room, both alive,
//     in range, and with a clear line of sight — cover blocks
//     shots) and applies the damage itself.
//
//  This is a friends-only test prototype — it is NOT the real
//  game's online mode, and there is no co-op in here.
// ============================================================

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
// Shared arena layout: the SAME list of cover boxes the client
// draws. Used here for line-of-sight checks on hit claims.
const { COVER_BOXES } = require('./layout.js');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS_PER_ROOM = 4;
const SNAPSHOTS_PER_SECOND = 20;
const SHOT_DAMAGE = 25;          // 4 clean hits = a kill
const SHOT_MAX_RANGE = 60;       // metres; claims beyond this are rejected
const RESPAWN_DELAY_MS = 2500;

// ------------------------------------------------------------
//  Line of sight: is the straight line from the shooter's eyes
//  to the target's chest clear of every cover box? If a crate,
//  barrier or wall is in the way, the hit claim is rejected —
//  cover actually protects you now. (Slab test: segment vs.
//  axis-aligned box, in 3D, against the shared layout.)
// ------------------------------------------------------------
const EYE_HEIGHT = 1.6;    // where the shot leaves the shooter
const CHEST_HEIGHT = 1.1;  // where it has to arrive on the target

function segmentHitsBox(x0, y0, z0, x1, y1, z1, b) {
  const minX = b.x - b.w / 2, maxX = b.x + b.w / 2;
  const minZ = b.z - b.d / 2, maxZ = b.z + b.d / 2;
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  // Only count intersections strictly between the two players,
  // so standing right up against a crate doesn't block yourself.
  let tLo = 0.02, tHi = 0.98;
  const axes = [
    [x0, dx, minX, maxX],
    [y0, dy, 0, b.h],
    [z0, dz, minZ, maxZ],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return false;  // parallel and outside the slab
    } else {
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tLo = Math.max(tLo, t1);
      tHi = Math.min(tHi, t2);
      if (tLo > tHi) return false;
    }
  }
  return true;
}

function hasLineOfSight(shooter, target) {
  const x0 = shooter.x, y0 = (shooter.y || 0) + EYE_HEIGHT, z0 = shooter.z;
  const x1 = target.x, y1 = (target.y || 0) + CHEST_HEIGHT, z1 = target.z;
  for (const b of COVER_BOXES) {
    if (segmentHitsBox(x0, y0, z0, x1, y1, z1, b)) return false;
  }
  return true;
}

// A few spawn points spread around the arena.
const SPAWN_POINTS = [
  { x: -18, z: -18 }, { x: 18, z: -18 },
  { x: -18, z: 18 },  { x: 18, z: 18 },
];

// ------------------------------------------------------------
//  Tiny HTTP server: just hands out the client files.
// ------------------------------------------------------------
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.jpg': 'image/jpeg', '.png': 'image/png',
};

const httpServer = http.createServer((req, res) => {
  let filePath;
  if (req.url === '/' || req.url === '/index.html') {
    filePath = path.join(__dirname, 'public', 'index.html');
  } else if (req.url === '/client.js') {
    filePath = path.join(__dirname, 'public', 'client.js');
  } else if (req.url === '/layout.js') {
    // The shared arena layout (cover boxes) the client builds from.
    filePath = path.join(__dirname, 'layout.js');
  } else if (req.url.startsWith('/assets/')) {
    // Photo textures for the arena. Basename only — no path tricks.
    const name = path.basename(req.url);
    if (!/\.(jpg|png)$/.test(name)) { res.writeHead(404); res.end('Not found'); return; }
    filePath = path.join(__dirname, 'public', 'assets', name);
  } else if (req.url === '/three.min.js') {
    // Three.js comes from node_modules so the page works fully
    // offline / on a local network — no CDN needed at runtime.
    filePath = path.join(__dirname, 'node_modules', 'three', 'build', 'three.min.js');
  } else {
    res.writeHead(404); res.end('Not found');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(500); res.end('Server error'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'text/plain' });
    res.end(data);
  });
});

// ------------------------------------------------------------
//  Game state. A "room" is one private match.
//  rooms: Map<code, { code, players: Map<playerId, player> }>
//  player: { id, name, x, y, z, yaw, pitch, health, alive, ws }
// ------------------------------------------------------------
const rooms = new Map();
let nextPlayerId = 1;

function makeRoomCode() {
  // Short, easy to read out loud — no 0/O or 1/I confusion.
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

function broadcast(room, obj) {
  for (const p of room.players.values()) send(p.ws, obj);
}

function spawnPlayer(player, room) {
  const spot = SPAWN_POINTS[room.players.size % SPAWN_POINTS.length];
  player.x = spot.x; player.y = 0; player.z = spot.z;
  player.yaw = 0; player.pitch = 0;
  player.health = 100;
  player.alive = true;
}

function killPlayer(room, victim, killer) {
  victim.alive = false;
  victim.health = 0;
  broadcast(room, { type: 'event', text: `${killer.name} took down ${victim.name}` });
  broadcast(room, { type: 'death', id: victim.id });
  setTimeout(() => {
    // Only respawn if the player is still connected and in the room.
    if (victim.ws.readyState === victim.ws.OPEN && room.players.get(victim.id) === victim) {
      spawnPlayer(victim, room);
      broadcast(room, { type: 'respawn', id: victim.id });
    }
  }, RESPAWN_DELAY_MS);
}

// ------------------------------------------------------------
//  WebSocket handling: one connection = one player.
// ------------------------------------------------------------
const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws) => {
  let me = null;      // this connection's player object
  let myRoom = null;  // this connection's room

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }  // ignore junk

    // --- Create a new private room ---
    if (msg.type === 'create') {
      const code = makeRoomCode();
      myRoom = { code, players: new Map() };
      rooms.set(code, myRoom);
      me = { id: nextPlayerId++, name: String(msg.name || 'Player').slice(0, 16), ws };
      spawnPlayer(me, myRoom);
      myRoom.players.set(me.id, me);
      send(ws, { type: 'joined', code, id: me.id });
      broadcast(myRoom, { type: 'event', text: `${me.name} created the room` });
      return;
    }

    // --- Join an existing room with a code ---
    if (msg.type === 'join') {
      const room = rooms.get(String(msg.code || '').toUpperCase());
      if (!room) { send(ws, { type: 'error', message: 'Room not found. Check the code.' }); return; }
      if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
        send(ws, { type: 'error', message: 'That room is full (4 players max in this test).' });
        return;
      }
      myRoom = room;
      me = { id: nextPlayerId++, name: String(msg.name || 'Player').slice(0, 16), ws };
      spawnPlayer(me, myRoom);
      myRoom.players.set(me.id, me);
      send(ws, { type: 'joined', code: room.code, id: me.id });
      broadcast(myRoom, { type: 'event', text: `${me.name} joined` });
      return;
    }

    // Everything below needs a player in a room.
    if (!me || !myRoom) return;

    // --- Position/look update from the client ---
    if (msg.type === 'update') {
      if (!me.alive) return;  // dead players don't move
      // Clamp to sane numbers so a buggy client can't teleport to Mars.
      const num = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
      me.x = num(msg.x, -60, 60);
      me.y = num(msg.y, 0, 30);
      me.z = num(msg.z, -60, 60);
      me.yaw = Number(msg.yaw) || 0;
      me.pitch = Number(msg.pitch) || 0;
      return;
    }

    // --- "I shot player X" — the server decides if it counts ---
    if (msg.type === 'shoot') {
      if (!me.alive) return;
      const target = myRoom.players.get(Number(msg.targetId));
      if (!target || target === me || !target.alive) return;
      const dx = target.x - me.x, dy = target.y - me.y, dz = target.z - me.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > SHOT_MAX_RANGE) return;  // too far — claim rejected
      // Line of sight: if any cover box from the shared layout is
      // between the shooter's eyes and the target's chest, the
      // claim is rejected — shots no longer pass through cover.
      if (!hasLineOfSight(me, target)) return;
      target.health -= SHOT_DAMAGE;
      broadcast(myRoom, { type: 'hit', shooterId: me.id, targetId: target.id, health: target.health });
      if (target.health <= 0) killPlayer(myRoom, target, me);
      return;
    }
  });

  ws.on('close', () => {
    if (me && myRoom) {
      myRoom.players.delete(me.id);
      broadcast(myRoom, { type: 'event', text: `${me.name} left` });
      if (myRoom.players.size === 0) rooms.delete(myRoom.code);  // close empty rooms
    }
  });
});

// ------------------------------------------------------------
//  Snapshot loop: send every room its full state ~20x/second.
//  Clients draw the other players from these snapshots.
// ------------------------------------------------------------
setInterval(() => {
  for (const room of rooms.values()) {
    const players = [...room.players.values()].map(p => ({
      id: p.id, name: p.name,
      x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch,
      health: p.health, alive: p.alive,
    }));
    broadcast(room, { type: 'snapshot', players });
  }
}, 1000 / SNAPSHOTS_PER_SECOND);

httpServer.listen(PORT, () => {
  console.log(`ONLINE TEST server running on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} in a browser to play.`);
});
