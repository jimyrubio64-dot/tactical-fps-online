# Tactical FPS — ONLINE TEST (step-1 prototype)

A tiny, free, friends-only online test for Jimy's tactical FPS. This is **not** the real
game and not its online mode — it's a small prototype that proves the basic idea works:
a server, private rooms with join codes, and players seeing and shooting each other.

- **Private rooms:** one player creates a room and gets a 4-letter code; friends join with the code.
- **Up to 4 players** per room (prototype limit).
- **The server is the referee:** it holds positions, health, hits, deaths and respawns,
  and sends everyone a snapshot ~20 times a second.
- **No accounts, no signups, no cost.** Everything runs from this one folder.

## How it works (the 30-second version)

- Your browser moves your own character instantly, and tells the server where you are
  ~20 times a second.
- The server keeps the true state of the room (positions, health, who's alive) and
  broadcasts a **snapshot** of everyone ~20 times a second.
- **Smoothness trick:** your screen redraws ~60 times a second, but snapshots only arrive
  ~20 times a second. So instead of drawing other players at their newest snapshot
  (which would look like teleporting in little jumps), the client renders them about
  **100 ms in the past**, easing (interpolating) between the last two snapshots —
  including turning, which takes the short way around. The tiny delay is the price of
  smooth movement; your own character is never delayed.

## What's in the folder

| File | What it is |
|---|---|
| `server.js` | The game server (Node.js + the `ws` package). Also serves the game page. |
| `layout.js` | The shared arena layout — every wall, crate and prop, used by BOTH the client (drawing + collision) and the server (line-of-sight checks). |
| `public/index.html` | The join screen + HUD you see in the browser. |
| `public/client.js` | The browser game: the arena, WASD + mouse, click to shoot. |
| `public/assets/` | Photo textures for the ground, crates and walls (CC0, from Poly Haven). If one fails to load, the client draws a stand-in texture instead. |
| `verify.js` | An automated check with two fake players (see "Check it works" below). |
| `package.json` | Lists the two packages this needs: `ws` and `three`. |

## Run it

You need Node.js installed (it is, on Jimy's laptop). Open a terminal in this folder and run:

```
npm install
```

Then start the server:

```
npm start
```

You'll see `ONLINE TEST server running on port 3000`. The port is **3000**.

Open the game in a browser on the same computer:

```
http://localhost:3000
```

Type your name, click **Create a room**, and you'll get a 4-letter room code.
To test alone, open a second browser tab/window, type a different name, and join with the code.

**Controls:** click the game to lock the mouse · WASD move · mouse look · Shift run · click to shoot.

## Let a friend join on the same network (same house / same Wi-Fi)

1. Keep the server running on your laptop (`npm start`).
2. Find your laptop's local IP address. On Windows, run this in a terminal:

```
ipconfig
```

Look for the `IPv4 Address` line — it looks like `192.168.1.42`.

3. Your friend, on the same Wi-Fi, opens this in their browser (use YOUR laptop's address):

```
http://192.168.1.42:3000
```

4. They type their name and join with your room code.

If it doesn't load for them, Windows Firewall may ask whether to allow Node.js — click **Allow**.

## Check it works (automated test)

This starts a throwaway server and connects two fake players to prove positions sync
and the server applies damage correctly:

```
npm run verify
```

Every line should say `PASS`, ending with `ALL CHECKS PASSED`.

## To let friends join from their homes

Right now the server only runs on your own computer/network. For friends to join from
their homes, this **same folder** needs to live on a free hosting service on the internet.
That step has **not** been done yet, on purpose — it needs an account in **Jimy's own name**:

1. Jimy creates a free account on a host that runs Node.js apps
   (examples people use for this: Render, Railway, Fly.io, or Glitch — free tiers change,
   so check what each offers when the time comes).
2. Upload/connect this folder (`tactical-fps-online`) to that account.
3. Set the start command to:

```
npm start
```

4. The host gives you a public web address (like `https://your-game.onrender.com`).
   Friends open that address, type a name, and join with the room code — no install needed.

Notes for that future step:

- The server already reads its port from the `PORT` environment variable, which is what
  those hosts set — no code change needed.
- Free tiers often "sleep" when nobody is playing, so the first load can take ~30 seconds.
- Nobody else should sign up on Jimy's behalf; the account, like the game, is his.

## Honest limits of this prototype

- Shooting is checked by the server for range AND line of sight: the shot has to
  travel from the shooter's eyes to the target's chest without crossing any cover
  box in the shared layout (`layout.js`), so crates, barriers and walls really do
  block shots now. The client checks cover before sending a claim, too.
- No voice chat, no co-op mode, no matchmaking, no accounts — those are later steps.
- If the laptop running the server sleeps or closes, the room ends.
