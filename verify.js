// ============================================================
//  Automated check for the ONLINE TEST prototype.
//  Run it with:  npm run verify
//
//  It starts the server on a test port, connects TWO fake
//  players (plain WebSocket clients, no browser), and checks:
//   1. The game page is served (HTTP 200).
//   2. Player B can join Player A's room with the code.
//   3. Each player receives the OTHER player's position.
//   4. One player's hit claim reduces the other's health
//      on the server (100 -> 75).
//   5. Enough hits kill, and the victim respawns at full health.
// ============================================================

const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;

let failures = 0;
function check(label, ok, extra) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  (' + extra + ')' : ''}`);
  if (!ok) failures++;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// A tiny promise-based WebSocket player for the test.
function makePlayer(name) {
  const p = { name, ws: null, id: null, code: null, snapshots: [], events: [] };
  p.connect = () => new Promise((resolve, reject) => {
    p.ws = new WebSocket(`ws://localhost:${PORT}`);
    p.ws.on('open', resolve);
    p.ws.on('error', reject);
    p.ws.on('message', (raw) => {
      const msg = JSON.parse(raw);
      if (msg.type === 'joined') { p.id = msg.id; p.code = msg.code; }
      if (msg.type === 'snapshot') p.snapshots.push(msg.players);
      if (msg.type === 'death' || msg.type === 'respawn' || msg.type === 'hit') p.events.push(msg);
    });
  });
  p.send = (obj) => p.ws.send(JSON.stringify(obj));
  p.latest = () => p.snapshots[p.snapshots.length - 1] || [];
  p.findInLatest = (id) => p.latest().find(pl => pl.id === id);
  return p;
}

async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return true;
    await sleep(60);
  }
  console.log(`  (timed out waiting for: ${label})`);
  return false;
}

async function main() {
  // Start the server on the test port.
  const server = spawn('node', ['server.js'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', d => process.stderr.write('[server] ' + d));
  await new Promise((resolve) => {
    server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
    setTimeout(resolve, 3000); // don't hang forever
  });

  try {
    // 1) Page served?
    const status = await new Promise((resolve, reject) => {
      http.get(BASE + '/', (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
    });
    check('Client page served over HTTP', status === 200, 'status ' + status);

    // 2) Two players, one room.
    const a = makePlayer('Alice');
    const b = makePlayer('Bob');
    await a.connect();
    a.send({ type: 'create', name: 'Alice' });
    check('Alice created a room', await waitFor(() => a.code, 2000, 'room code'), 'code ' + a.code);

    await b.connect();
    b.send({ type: 'join', code: a.code, name: 'Bob' });
    check('Bob joined with the room code', await waitFor(() => b.id && b.code === a.code, 2000, 'join'));

    // 3) Positions: each sees the other.
    a.send({ type: 'update', x: 3, y: 0, z: 4, yaw: 0, pitch: 0 });
    b.send({ type: 'update', x: -6, y: 0, z: 7, yaw: 0, pitch: 0 });
    const bSeesA = await waitFor(() => {
      const p = b.findInLatest(a.id); return p && Math.abs(p.x - 3) < 0.01 && Math.abs(p.z - 4) < 0.01;
    }, 3000, 'Bob sees Alice position');
    check('Bob receives Alice\'s position', bSeesA);
    const aSeesB = await waitFor(() => {
      const p = a.findInLatest(b.id); return p && Math.abs(p.x - (-6)) < 0.01 && Math.abs(p.z - 7) < 0.01;
    }, 3000, 'Alice sees Bob position');
    check('Alice receives Bob\'s position', aSeesB);

    // 4) One hit = 100 -> 75 health, decided by the server.
    b.send({ type: 'shoot', targetId: a.id });
    const hurt = await waitFor(() => {
      const p = b.findInLatest(a.id); return p && p.health === 75;
    }, 3000, 'Alice health 75');
    check('Bob\'s hit reduced Alice\'s health server-side (100 -> 75)', hurt);

    // 5) Three more hits kill; then respawn at full health.
    b.send({ type: 'shoot', targetId: a.id });
    b.send({ type: 'shoot', targetId: a.id });
    b.send({ type: 'shoot', targetId: a.id });
    const died = await waitFor(() => {
      const p = b.findInLatest(a.id); return p && p.alive === false && p.health === 0;
    }, 3000, 'Alice death');
    check('Alice died after 4 total hits', died);
    const back = await waitFor(() => {
      const p = b.findInLatest(a.id); return p && p.alive === true && p.health === 100;
    }, 5000, 'Alice respawn');
    check('Alice respawned at full health', back);

    a.ws.close(); b.ws.close();
  } catch (err) {
    check('Test ran without errors', false, err.message);
  } finally {
    server.kill();
  }

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
