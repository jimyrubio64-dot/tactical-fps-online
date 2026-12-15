// ============================================================
//  Tactical FPS — ONLINE TEST client (step-1 prototype)
//  ------------------------------------------------------------
//  Plain words: this page draws the arena with Three.js.
//  You move your own character locally (WASD + mouse), and every
//  1/20th of a second you tell the server where you are. The
//  server sends back snapshots of everyone in the room, and
//  this page draws the other players from those snapshots.
//  Shooting: click — if your crosshair is on another player
//  (and no cover is in the way), you send the server a "hit
//  claim" and the SERVER decides the damage — it checks the
//  line of sight itself against the shared layout, so cover
//  really does protect people. Your health on screen always
//  comes from the server, never from this page.
//
//  The arena layout (every crate, wall and prop) comes from
//  /layout.js — the same file the server loads — so what you
//  see is exactly what the server checks shots against.
//
//  Realism pass: photo PBR textures (CC0, from Poly Haven,
//  served locally from /assets — procedural canvas textures
//  stand in if a photo fails to load), beveled crates, warm
//  sunlight with soft shadows, a photo-style sky, and soldier
//  figures with vests, helmets and backpacks instead of plain
//  capsules.
//
//  Impact pass: a shot that lands leaves a quick burst matched
//  to the material (wood splinters, concrete dust, sparks off
//  a metal barrel, a dust kick off the ground) plus a lasting
//  indentation mark on the surface, so players can read where
//  the fight happened.
// ============================================================

(function () {
  'use strict';

  // ---------- Join screen ----------
  var menuEl = document.getElementById('menu');
  var gameEl = document.getElementById('game');
  var hudEl = document.getElementById('hud');
  var errorEl = document.getElementById('error');
  var nameInput = document.getElementById('nameInput');
  var codeInput = document.getElementById('codeInput');

  var ws = null;
  var myId = null;
  var started = false;

  function connect(onOpen) {
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host);
    ws.onopen = onOpen;
    ws.onmessage = function (ev) { onServerMessage(JSON.parse(ev.data)); };
    ws.onclose = function () { feed('Disconnected from server'); };
  }

  document.getElementById('createBtn').onclick = function () {
    connect(function () {
      ws.send(JSON.stringify({ type: 'create', name: nameInput.value.trim() || 'Player' }));
    });
  };
  document.getElementById('joinBtn').onclick = function () {
    var code = codeInput.value.trim().toUpperCase();
    if (code.length !== 4) { errorEl.textContent = 'Enter the 4-letter room code.'; return; }
    connect(function () {
      ws.send(JSON.stringify({ type: 'join', code: code, name: nameInput.value.trim() || 'Player' }));
    });
  };

  function onServerMessage(msg) {
    if (msg.type === 'error') { errorEl.textContent = msg.message; return; }
    if (msg.type === 'joined') {
      myId = msg.id;
      document.getElementById('roomCode').textContent = msg.code;
      menuEl.style.display = 'none';
      gameEl.style.display = 'block';
      hudEl.style.display = 'block';
      if (!started) { started = true; startGame(); }
      return;
    }
    if (msg.type === 'snapshot') { applySnapshot(msg.players); return; }
    if (msg.type === 'event') { feed(msg.text); return; }
    if (msg.type === 'hit') {
      if (msg.targetId === myId) flashDamage();
      return;
    }
    if (msg.type === 'death' && msg.id === myId) {
      document.getElementById('deadMsg').style.display = 'flex';
    }
    if (msg.type === 'respawn' && msg.id === myId) {
      document.getElementById('deadMsg').style.display = 'none';
    }
  }

  var feedTimer = null;
  function feed(text) {
    var el = document.getElementById('feed');
    el.textContent = text;
    clearTimeout(feedTimer);
    feedTimer = setTimeout(function () { el.textContent = ''; }, 3500);
  }
  function flashDamage() {
    document.body.style.boxShadow = 'inset 0 0 120px rgba(255,0,0,.55)';
    setTimeout(function () { document.body.style.boxShadow = ''; }, 150);
  }

  // ---------- Procedural fallback textures ----------
  // If a photo texture can't load, these canvas-drawn stand-ins
  // keep the arena looking decent instead of flat-coloured.
  function canvasTexture(size, draw) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    draw(c.getContext('2d'), size);
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function speckle(g, size, n, colors, aMin, aMax, rMin, rMax) {
    for (var i = 0; i < n; i++) {
      g.fillStyle = colors[(Math.random() * colors.length) | 0];
      g.globalAlpha = aMin + Math.random() * (aMax - aMin);
      var r = rMin + Math.random() * (rMax - rMin);
      g.beginPath(); g.arc(Math.random() * size, Math.random() * size, r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  function fallbackAsphalt() {
    return canvasTexture(512, function (g, s) {
      g.fillStyle = '#4a4a4c'; g.fillRect(0, 0, s, s);
      speckle(g, s, 2600, ['#3c3c3e', '#58585a', '#666', '#2f2f31'], .1, .3, 1, 3);
      g.strokeStyle = 'rgba(20,20,20,.5)'; g.lineWidth = 2;
      for (var i = 0; i < 7; i++) {  // cracks
        g.beginPath(); var x = Math.random() * s, y = Math.random() * s; g.moveTo(x, y);
        for (var j = 0; j < 5; j++) { x += (Math.random() - .5) * 90; y += (Math.random() - .5) * 90; g.lineTo(x, y); }
        g.stroke();
      }
    });
  }
  function fallbackWood() {
    return canvasTexture(512, function (g, s) {
      g.fillStyle = '#9a7448'; g.fillRect(0, 0, s, s);
      var rows = 4, rh = s / rows;
      for (var r = 0; r < rows; r++) {
        g.fillStyle = ['#a37c4e', '#8f6c40', '#a9835a', '#96703f'][r];
        g.fillRect(0, r * rh, s, rh - 3);
        g.strokeStyle = 'rgba(70,48,22,.35)';
        for (var i = 0; i < 26; i++) {  // grain
          g.beginPath();
          var y = r * rh + Math.random() * rh;
          g.moveTo(0, y); g.bezierCurveTo(s * .3, y + 4, s * .7, y - 4, s, y); g.stroke();
        }
      }
    });
  }
  function fallbackConcrete() {
    return canvasTexture(512, function (g, s) {
      g.fillStyle = '#9aa0a3'; g.fillRect(0, 0, s, s);
      speckle(g, s, 1500, ['#878d90', '#aeb4b7', '#7c8285'], .08, .22, 2, 9);
      speckle(g, s, 26, ['#6f7477', '#5d6163'], .05, .14, 18, 60);  // stains
    });
  }
  // Painted building front (Colombia-style colour) for the facades.
  function facadeTexture(base, trim) {
    return canvasTexture(512, function (g, s) {
      g.fillStyle = base; g.fillRect(0, 0, s, s);
      speckle(g, s, 500, ['rgba(0,0,0,.25)', 'rgba(255,255,255,.18)'], .04, .1, 2, 8);
      // grime at the bottom
      var grad = g.createLinearGradient(0, s * .8, 0, s);
      grad.addColorStop(0, 'rgba(40,30,18,0)'); grad.addColorStop(1, 'rgba(40,30,18,.45)');
      g.fillStyle = grad; g.fillRect(0, s * .8, s, s * .2);
      // windows: 3 cols x 3 rows, dark glass, trim frames, little balconies
      for (var r = 0; r < 3; r++) for (var col = 0; col < 3; col++) {
        var x = 52 + col * 150, y = 42 + r * 128, w = 76, h = 88;
        g.fillStyle = trim; g.fillRect(x - 6, y - 6, w + 12, h + 12);
        g.fillStyle = '#22303a'; g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(160,200,225,.35)'; g.fillRect(x + 6, y + 6, w - 26, 22);
        g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x - 10, y + h + 8, w + 20, 6);  // balcony rail shadow
      }
      // door
      g.fillStyle = trim; g.fillRect(216, 428, 84, 84);
      g.fillStyle = '#3a2a1c'; g.fillRect(224, 436, 68, 76);
    });
  }

  // Start a material on its procedural texture, then swap in the
  // real photo maps (diffuse + normal + roughness) when they load.
  function photoPBR(mat, base, rx, ry) {
    var loader = new THREE.TextureLoader();
    function one(file, srgb, apply) {
      loader.load('/assets/' + file, function (tex) {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(rx, ry);
        if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        apply(tex);
        mat.needsUpdate = true;
      });
    }
    one(base + '_diff.jpg', true, function (t) { mat.map = t; });
    one(base + '_nor_gl.jpg', false, function (t) { mat.normalMap = t; });
    one(base + '_rough.jpg', false, function (t) { mat.roughnessMap = t; });
  }

  // ---------- 3D world ----------
  var scene, camera, renderer;
  var myState = { x: 0, z: 0, yaw: 0, pitch: 0, health: 100, alive: true };
  var remotePlayers = {}; // id -> { group, buffer: [recent snapshots], alive }
  var INTERP_DELAY_MS = 100; // remote players render this far in the past (smoothness)

  // Turn from angle a to angle b the SHORT way round (so a player
  // spinning past 360° doesn't swing all the way back around).
  function lerpAngle(a, b, f) {
    var diff = (b - a) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * f;
  }
  var coverBoxes = [];    // {minX,maxX,minZ,maxZ} for simple collision
  var coverMeshes = [];   // drawn cover, for the shooting raycast
  var groundMesh = null;  // the arena floor, for the shooting raycast
  var keys = {};
  var PLAYER_COLORS = [0x0071e3, 0xff453a, 0x30d158, 0xffd60a];

  function makeNameSprite(name) {
    var c = document.createElement('canvas'); c.width = 256; c.height = 64;
    var g = c.getContext('2d');
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(28, 8, 200, 46);
    g.fillStyle = '#fff';
    g.fillText(name, 128, 42);
    var tex = new THREE.CanvasTexture(c);
    var spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    spr.scale.set(2.2, 0.55, 1);
    spr.position.y = 2.3;
    return spr;
  }

  // A soldier, not a capsule: legs, torso + vest, arms, helmet,
  // backpack and a simple rifle, in the player's colour.
  function makePlayerFigure(color, name) {
    var group = new THREE.Group();
    var cloth = new THREE.MeshStandardMaterial({ color: color, roughness: .85 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x2e3134, roughness: .9 });
    var vestMat = new THREE.MeshStandardMaterial({ color: 0x4a4f42, roughness: .95 });
    var skin = new THREE.MeshStandardMaterial({ color: 0xf2c89b, roughness: .7 });
    function part(geo, mat, x, y, z) {
      var m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      group.add(m);
      return m;
    }
    // legs + boots
    part(new THREE.BoxGeometry(0.17, 0.52, 0.19), dark, -0.12, 0.30, 0);
    part(new THREE.BoxGeometry(0.17, 0.52, 0.19), dark, 0.12, 0.30, 0);
    // torso in team colour, vest over the front/back
    part(new THREE.BoxGeometry(0.52, 0.62, 0.30), cloth, 0, 1.06, 0);
    part(new THREE.BoxGeometry(0.58, 0.48, 0.40), vestMat, 0, 1.08, 0);
    // arms
    part(new THREE.BoxGeometry(0.14, 0.56, 0.14), cloth, -0.37, 1.04, 0);
    part(new THREE.BoxGeometry(0.14, 0.56, 0.14), cloth, 0.37, 1.04, 0);
    // head + helmet (dome + brim)
    part(new THREE.SphereGeometry(0.21, 14, 12), skin, 0, 1.60, 0);
    part(new THREE.SphereGeometry(0.245, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), cloth, 0, 1.64, 0);
    part(new THREE.CylinderGeometry(0.27, 0.27, 0.04, 14), cloth, 0, 1.66, 0);
    // backpack (behind — the figure faces -Z when rotation.y = yaw)
    part(new THREE.BoxGeometry(0.40, 0.50, 0.20), vestMat, 0, 1.10, 0.27);
    // simple rifle, held forward
    var gun = part(new THREE.BoxGeometry(0.07, 0.16, 0.78), dark, 0.18, 1.12, -0.42);
    gun.rotation.x = 0.06;
    group.add(makeNameSprite(name));
    return group;
  }

  function roundedRectShape(w, h, r) {
    var s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }

  function shadowed(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }

  function buildCover(b) {
    var group = new THREE.Group();
    var mesh;
    if (b.kind === 'crate') {
      // Beveled crate: rounded-rectangle profile extruded, so the
      // edges catch the light instead of ending in a sharp corner.
      var bev = 0.06;
      // Shape is shrunk by the bevel size so the finished crate is
      // exactly the layout footprint the server checks against.
      var geo = new THREE.ExtrudeGeometry(roundedRectShape(b.w - bev * 2, b.h - bev * 2, 0.09), {
        depth: Math.max(0.1, b.d - bev * 2), bevelEnabled: true,
        bevelThickness: bev, bevelSize: bev, bevelSegments: 2, steps: 1
      });
      geo.translate(0, 0, -Math.max(0.1, b.d - bev * 2) / 2);
      var woodMat = new THREE.MeshStandardMaterial({ map: fallbackWood(), roughness: .9 });
      woodMat.map.repeat.set(0.35, 0.35);
      photoPBR(woodMat, 'wooden_planks', 0.35, 0.35);
      mesh = shadowed(new THREE.Mesh(geo, woodMat));
      mesh.position.set(b.x, b.h / 2, b.z);
      group.add(mesh);
    } else if (b.kind === 'wall') {
      var wallMat = new THREE.MeshStandardMaterial({ map: fallbackConcrete(), roughness: .95 });
      wallMat.map.repeat.set(Math.max(1, b.w / 3), 1);
      photoPBR(wallMat, 'concrete_wall_001', Math.max(1, (b.w > b.d ? b.w : b.d) / 3), 1);
      mesh = shadowed(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat));
      mesh.position.set(b.x, b.h / 2, b.z);
      group.add(mesh);
    } else if (b.kind === 'barrier') {
      // Concrete barrier: wide base, narrower top (extruded profile).
      var cs = Math.min(b.w, b.d), len = Math.max(b.w, b.d);
      var prof = new THREE.Shape();
      prof.moveTo(-cs / 2, 0); prof.lineTo(cs / 2, 0);
      prof.lineTo(cs * 0.28, b.h); prof.lineTo(-cs * 0.28, b.h); prof.closePath();
      var bgeo = new THREE.ExtrudeGeometry(prof, { depth: len, bevelEnabled: false });
      bgeo.translate(0, 0, -len / 2);
      var concMat = new THREE.MeshStandardMaterial({ map: fallbackConcrete(), roughness: .95 });
      concMat.map.repeat.set(0.4, 0.4);
      photoPBR(concMat, 'concrete_wall_001', 0.4, 0.4);
      mesh = shadowed(new THREE.Mesh(bgeo, concMat));
      if (b.w > b.d) mesh.rotation.y = Math.PI / 2;
      mesh.position.set(b.x, 0, b.z);
      group.add(mesh);
    } else if (b.kind === 'barrels') {
      // A cluster of three oil drums inside the layout footprint.
      var pts = [];
      [[0, 0], [0.02, 0.30], [-0.03, 0.65], [0.02, 1.02], [0, 1.28], [-0.30, 1.3]]
        .forEach(function (p) { pts.push(new THREE.Vector2(Math.max(0, p[0] + 0.30), p[1])); });
      var bGeo = new THREE.LatheGeometry(pts, 14);
      var cols = [0x9c3d2e, 0x2e5f8a, 0x707a3a];
      [[-0.42, -0.40], [0.43, -0.38], [0.0, 0.44]].forEach(function (off, i) {
        var drum = shadowed(new THREE.Mesh(bGeo,
          new THREE.MeshStandardMaterial({ color: cols[i % 3], roughness: .55, metalness: .35 })));
        drum.position.set(b.x + off[0], 0, b.z + off[1]);
        group.add(drum);
      });
    } else if (b.kind === 'facade') {
      // Painted building front (Colombia colour) facing the street.
      var variants = [['#d98e4a', '#7a4a21'], ['#3f8f86', '#274f4a'], ['#c95d63', '#6e3236']];
      var v = variants[Math.abs(((b.x * 7 + b.z * 13) | 0)) % variants.length];
      var faceMat = new THREE.MeshStandardMaterial({ map: facadeTexture(v[0], v[1]), roughness: .9 });
      var sideMat = new THREE.MeshStandardMaterial({ map: fallbackConcrete(), roughness: .95 });
      var mats = [faceMat, faceMat, sideMat, sideMat, sideMat, sideMat];
      mesh = shadowed(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mats));
      mesh.position.set(b.x, b.h / 2, b.z);
      group.add(mesh);
    }
    // Tag every mesh with what it's made of, so a bullet impact
    // can burst (and dent) like the right material.
    var impactMat = { crate: 'wood', wall: 'concrete', barrier: 'concrete', barrels: 'metal', facade: 'concrete' }[b.kind] || 'concrete';
    group.traverse(function (o) { if (o.isMesh) o.userData.impactMaterial = impactMat; });
    scene.add(group);
    coverMeshes.push(group);
    coverBoxes.push({
      minX: b.x - b.w / 2, maxX: b.x + b.w / 2,
      minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2
    });
  }

  function buildSky() {
    // Photo-style sky: a painted dome (warm horizon, sun glow)
    // plus soft billboard clouds.
    var c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#2e5a8c');
    grad.addColorStop(0.45, '#8fb8dd');
    grad.addColorStop(0.72, '#d9e4e8');
    grad.addColorStop(0.85, '#f7cf8e');
    grad.addColorStop(1, '#f2b96e');
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
    var sun = g.createRadialGradient(300, 400, 8, 300, 400, 190);
    sun.addColorStop(0, 'rgba(255,246,214,.95)');
    sun.addColorStop(0.25, 'rgba(255,224,150,.55)');
    sun.addColorStop(1, 'rgba(255,224,150,0)');
    g.fillStyle = sun; g.fillRect(0, 0, 1024, 512);
    var skyTex = new THREE.CanvasTexture(c);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    var sky = new THREE.Mesh(
      new THREE.SphereGeometry(230, 24, 14),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    scene.add(sky);

    var puff = document.createElement('canvas'); puff.width = 256; puff.height = 128;
    var pg = puff.getContext('2d');
    for (var i = 0; i < 26; i++) {
      var px = 30 + Math.random() * 196, py = 44 + Math.random() * 44, pr = 14 + Math.random() * 26;
      var rg = pg.createRadialGradient(px, py, 2, px, py, pr);
      rg.addColorStop(0, 'rgba(255,255,255,.55)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      pg.fillStyle = rg;
      pg.beginPath(); pg.arc(px, py, pr, 0, 7); pg.fill();
    }
    var cloudTex = new THREE.CanvasTexture(puff);
    for (var k = 0; k < 14; k++) {
      var spr = new THREE.Sprite(new THREE.SpriteMaterial({
        map: cloudTex, transparent: true, opacity: .8, depthWrite: false, fog: false
      }));
      var ang = Math.random() * Math.PI * 2, rad = 60 + Math.random() * 110;
      spr.position.set(Math.cos(ang) * rad, 46 + Math.random() * 30, Math.sin(ang) * rad);
      var sc = 26 + Math.random() * 30;
      spr.scale.set(sc, sc * 0.42, 1);
      scene.add(spr);
    }
  }

  function buildGround() {
    var maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    var groundMat = new THREE.MeshStandardMaterial({ map: fallbackAsphalt(), roughness: 1 });
    groundMat.map.repeat.set(10, 10);
    groundMat.map.anisotropy = maxAniso;
    photoPBR(groundMat, 'asphalt_01', 10, 10);
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.userData.impactMaterial = 'ground';
    groundMesh = ground;
    scene.add(ground);

    // Dirt/grime overlay: blotchy patches over the asphalt.
    var dirtTex = canvasTexture(512, function (g, s) {
      g.clearRect(0, 0, s, s);
      speckle(g, s, 60, ['#6b5636', '#7d6845', '#59482c'], .05, .16, 16, 70);
      speckle(g, s, 300, ['#4c3d24', '#87744f'], .06, .18, 2, 7);
    });
    dirtTex.repeat.set(3, 3);
    var dirt = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({
        map: dirtTex, transparent: true, roughness: 1,
        polygonOffset: true, polygonOffsetFactor: -1
      })
    );
    dirt.rotation.x = -Math.PI / 2;
    dirt.rotation.z = 0.7;
    dirt.position.y = 0.01;
    dirt.receiveShadow = true;
    scene.add(dirt);

    // Puddles: dark, smooth discs that catch the light.
    var puddleMat = new THREE.MeshStandardMaterial({
      color: 0x3a4a56, roughness: 0.06, metalness: 0.4
    });
    [[5, -4, 1.6], [-12, -12, 2.1], [12, 12, 1.4], [-6, 22, 1.8], [22, 2, 1.2]].forEach(function (p) {
      var m = new THREE.Mesh(new THREE.CircleGeometry(p[2], 20), puddleMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(p[0], 0.02, p[1]);
      m.receiveShadow = true;
      scene.add(m);
    });
    // Oil stains.
    var stainTex = canvasTexture(128, function (g, s) {
      var rg = g.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
      rg.addColorStop(0, 'rgba(12,12,14,.5)');
      rg.addColorStop(1, 'rgba(12,12,14,0)');
      g.fillStyle = rg; g.fillRect(0, 0, s, s);
    });
    [[-3, -9, 3.4], [15, -15, 2.6], [-19, 3, 3], [7, 24, 2.4]].forEach(function (p) {
      var m = new THREE.Mesh(
        new THREE.PlaneGeometry(p[2], p[2]),
        new THREE.MeshBasicMaterial({ map: stainTex, transparent: true, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.random() * 3;
      m.position.set(p[0], 0.015, p[1]);
      scene.add(m);
    });
  }

  // ---------- Bullet impacts: bursts + indentation marks ----------
  // When a shot lands, two things happen at the hit point:
  //  (1) a quick burst matched to the material — wood splinters,
  //      concrete dust, sparks off a metal barrel, a dust kick
  //      off the ground — drawn from pooled particle systems, and
  //  (2) a lasting INDENTATION: a small dark crater decal laid on
  //      the surface, facing out along the surface normal, so it
  //      reads as a dent rather than a sticker. Marks stay until
  //      the pool wraps round (MAX_MARKS), so after a fight you
  //      can read where the shots went. Everything is pooled and
  //      shares one geometry + one texture — no per-mark cost.
  var MAX_MARKS = 120;
  var markPool = [], markCursor = 0;
  var dustPool = null, sparkPool = null;

  // The crater: near-black centre (the hole), a faint lighter rim
  // (chipped/raised edge) and a few short cracks for irregularity.
  function craterTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var rim = g.createRadialGradient(64, 64, 20, 64, 64, 62);
    rim.addColorStop(0, 'rgba(215,205,190,0)');
    rim.addColorStop(0.55, 'rgba(215,205,190,0.30)');
    rim.addColorStop(0.78, 'rgba(215,205,190,0)');
    rim.addColorStop(1, 'rgba(215,205,190,0)');
    g.fillStyle = rim; g.fillRect(0, 0, 128, 128);
    var hole = g.createRadialGradient(64, 64, 2, 64, 64, 46);
    hole.addColorStop(0, 'rgba(8,6,5,0.95)');
    hole.addColorStop(0.45, 'rgba(15,12,10,0.85)');
    hole.addColorStop(0.8, 'rgba(25,20,16,0.35)');
    hole.addColorStop(1, 'rgba(25,20,16,0)');
    g.fillStyle = hole;
    g.beginPath(); g.arc(64, 64, 46, 0, 7); g.fill();
    g.strokeStyle = 'rgba(10,8,7,0.5)'; g.lineWidth = 2;
    for (var i = 0; i < 5; i++) {
      var a = Math.random() * Math.PI * 2, r0 = 18 + Math.random() * 8;
      var r1 = r0 + 14 + Math.random() * 14;
      g.beginPath();
      g.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
      g.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1);
      g.stroke();
    }
    return new THREE.CanvasTexture(c);
  }

  function makeParticlePool(count, size, additive) {
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) pos[i * 3 + 1] = -999;  // parked underground = dead
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.6, 'rgba(255,255,255,.55)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    var points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: size, map: new THREE.CanvasTexture(c), transparent: true,
      depthWrite: false, vertexColors: true, sizeAttenuation: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    }));
    points.frustumCulled = false;
    scene.add(points);
    return {
      points: points, pos: pos, col: col, count: count, cursor: 0,
      vel: new Float32Array(count * 3),
      life: new Float32Array(count), maxLife: new Float32Array(count)
    };
  }

  function initImpacts() {
    var geo = new THREE.PlaneGeometry(1, 1);
    var mat = new THREE.MeshBasicMaterial({
      map: craterTexture(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2
    });
    for (var i = 0; i < MAX_MARKS; i++) {
      var m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.renderOrder = 3;
      scene.add(m);
      markPool.push(m);
    }
    dustPool = makeParticlePool(480, 0.13, false);   // dust, splinters, puffs
    sparkPool = makeParticlePool(240, 0.055, true);  // metal sparks (additive)
  }

  // FIFO: the oldest visible mark is the next one recycled.
  function spawnMark(point, normal) {
    if (!markPool.length) return;
    var m = markPool[markCursor];
    markCursor = (markCursor + 1) % MAX_MARKS;
    m.position.copy(point).addScaledVector(normal, 0.02);
    m.lookAt(m.position.clone().add(normal));  // plane's face along the normal
    m.rotateZ(Math.random() * Math.PI * 2);    // random spin so marks vary
    var s = 0.14 + Math.random() * 0.16;
    m.scale.set(s, s, 1);
    m.visible = true;
  }

  function emit(pool, point, normal, cfg) {
    var color = new THREE.Color();
    for (var n = 0; n < cfg.count; n++) {
      var i = pool.cursor;
      pool.cursor = (pool.cursor + 1) % pool.count;
      // Direction: mostly back out along the surface normal, in a cone.
      var dir = normal.clone();
      dir.x += (Math.random() - 0.5) * cfg.spread;
      dir.y += (Math.random() - 0.5) * cfg.spread;
      dir.z += (Math.random() - 0.5) * cfg.spread;
      dir.normalize().multiplyScalar(cfg.speed * (0.4 + Math.random() * 0.9));
      pool.pos[i * 3] = point.x; pool.pos[i * 3 + 1] = point.y; pool.pos[i * 3 + 2] = point.z;
      pool.vel[i * 3] = dir.x; pool.vel[i * 3 + 1] = dir.y; pool.vel[i * 3 + 2] = dir.z;
      color.setHex(cfg.colors[(Math.random() * cfg.colors.length) | 0]);
      pool.col[i * 3] = color.r; pool.col[i * 3 + 1] = color.g; pool.col[i * 3 + 2] = color.b;
      pool.life[i] = pool.maxLife[i] = cfg.life * (0.6 + Math.random() * 0.7);
    }
    pool.points.geometry.attributes.position.needsUpdate = true;
    pool.points.geometry.attributes.color.needsUpdate = true;
  }

  var BURSTS = {
    wood:     { count: 15, colors: [0xb08954, 0x8a6538, 0x5f4423, 0xd8b075], speed: 3.0, spread: 1.1, life: 0.40 },
    concrete: { count: 13, colors: [0xcfc9bd, 0xa9a499, 0x7e7a72],          speed: 1.9, spread: 1.3, life: 0.45 },
    ground:   { count: 12, colors: [0xa98f63, 0x8a6f45, 0xc2ab7d],          speed: 2.2, spread: 1.0, life: 0.40 },
    player:   { count: 7,  colors: [0x9c3a34, 0x6e2a26, 0xbfc3c7],          speed: 1.6, spread: 1.2, life: 0.28 },
    metalDust:{ count: 5,  colors: [0xb9b3a8, 0x8e8a82],                    speed: 1.6, spread: 1.2, life: 0.30 }
  };

  function spawnBurst(material, point, normal) {
    if (!dustPool) return;
    if (material === 'metal') {
      // Sparks spray off the barrel, with a little dust behind them.
      emit(sparkPool, point, normal, { count: 16, colors: [0xffd76e, 0xffa63e, 0xfff3c4, 0xff8438], speed: 5.2, spread: 1.5, life: 0.30 });
      emit(dustPool, point, normal, BURSTS.metalDust);
      return;
    }
    emit(dustPool, point, normal, BURSTS[material] || BURSTS.concrete);
  }

  function updatePool(pool, dt, gravity, drag) {
    var any = false;
    for (var i = 0; i < pool.count; i++) {
      if (pool.life[i] <= 0) continue;
      any = true;
      pool.life[i] -= dt;
      if (pool.life[i] <= 0) { pool.pos[i * 3 + 1] = -999; continue; }
      pool.vel[i * 3 + 1] -= gravity * dt;
      var d = Math.max(0, 1 - drag * dt);
      pool.vel[i * 3] *= d; pool.vel[i * 3 + 1] *= d; pool.vel[i * 3 + 2] *= d;
      pool.pos[i * 3] += pool.vel[i * 3] * dt;
      pool.pos[i * 3 + 1] += pool.vel[i * 3 + 1] * dt;
      pool.pos[i * 3 + 2] += pool.vel[i * 3 + 2] * dt;
      if (pool.pos[i * 3 + 1] < 0.02) { pool.pos[i * 3 + 1] = 0.02; pool.vel[i * 3 + 1] = 0; }  // settle on the floor
    }
    if (any) pool.points.geometry.attributes.position.needsUpdate = true;
  }

  function updateImpacts(dt) {
    if (!dustPool) return;
    updatePool(dustPool, dt, 3.2, 1.6);   // dust: floaty, slows fast
    updatePool(sparkPool, dt, 7.5, 0.4);  // sparks: fast, fall hard
  }

  // World-space surface normal at a raycast hit (face normals are
  // stored in the hit object's own space, so transform them out).
  function impactNormal(hit, raycaster) {
    if (hit.face && hit.face.normal) {
      return hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    }
    return raycaster.ray.direction.clone().negate();  // fallback: straight back at the shooter
  }

  // What a hit mesh is made of — set on cover in buildCover and on
  // the floor in buildGround; walk up parents just in case.
  function impactMaterialOf(obj) {
    var o = obj;
    while (o) {
      if (o.userData && o.userData.impactMaterial) return o.userData.impactMaterial;
      o = o.parent;
    }
    return 'concrete';
  }

  function startGame() {
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xe8cf9e, 55, 165);  // warm haze

    camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 500);
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;   // filmic, warm grade
    renderer.toneMappingExposure = 1.12;
    gameEl.appendChild(renderer.domElement);

    buildSky();

    // Warm late-afternoon sun (Colombia-reference direction) + sky fill.
    var sun = new THREE.DirectionalLight(0xffdfae, 1.75);
    sun.position.set(38, 46, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -36; sun.shadow.camera.right = 36;
    sun.shadow.camera.top = 36; sun.shadow.camera.bottom = -36;
    sun.shadow.camera.near = 5; sun.shadow.camera.far = 140;
    sun.shadow.bias = -0.0006;
    scene.add(sun);
    scene.add(new THREE.HemisphereLight(0xbdd7ee, 0x8a6f4d, 0.55));

    buildGround();

    // Every solid thing in the arena comes from the shared layout —
    // the same boxes the server checks line of sight against.
    (window.ARENA_LAYOUT ? window.ARENA_LAYOUT.COVER_BOXES : []).forEach(buildCover);

    initImpacts();

    setupControls();
    requestAnimationFrame(tick);
    // Send our position to the server ~20 times a second.
    setInterval(sendUpdate, 50);
  }

  // ---------- Controls ----------
  function setupControls() {
    var canvas = renderer.domElement;
    canvas.addEventListener('click', function () {
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
    });
    document.addEventListener('pointerlockchange', function () {
      document.getElementById('clickToPlay').style.display =
        document.pointerLockElement === canvas ? 'none' : 'flex';
    });
    document.addEventListener('mousemove', function (e) {
      if (document.pointerLockElement !== canvas) return;
      myState.yaw -= e.movementX * 0.0024;
      myState.pitch -= e.movementY * 0.0024;
      myState.pitch = Math.max(-1.4, Math.min(1.4, myState.pitch));
    });
    document.addEventListener('mousedown', function (e) {
      if (document.pointerLockElement === canvas && e.button === 0) shoot();
    });
    addEventListener('keydown', function (e) { keys[e.code] = true; });
    addEventListener('keyup', function (e) { keys[e.code] = false; });
    addEventListener('resize', function () {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    });
  }

  function shoot() {
    if (!myState.alive) return;
    // One raycast from the camera centre against EVERYTHING solid:
    // other players, cover, and the ground. Whatever is closest is
    // what the bullet hits.
    //  - A player: the server gets the hit claim (it re-checks the
    //    line of sight itself) and the shooter sees a small puff on
    //    the player as hit confirmation.
    //  - Cover or ground: the bullet stops there — a material burst
    //    plus a lasting indentation mark, and NO claim is sent.
    //    That includes shots the server would reject for line of
    //    sight: the mark lands on the cover that blocked the shot,
    //    which is exactly where the bullet really went.
    //  - Nothing at all (open sky): no mark, no claim.
    var ray = new THREE.Raycaster();
    ray.setFromCamera({ x: 0, y: 0 }, camera);
    var targets = coverMeshes.slice();
    Object.keys(remotePlayers).forEach(function (id) {
      var rp = remotePlayers[id];
      if (rp.alive) rp.group.traverse(function (o) { if (o.isMesh) { o.userData.playerId = Number(id); targets.push(o); } });
    });
    if (groundMesh) targets.push(groundMesh);
    var hit = ray.intersectObjects(targets, true)[0];
    if (!hit) return;
    var normal = impactNormal(hit, ray);
    if (hit.object.userData.playerId !== undefined) {
      spawnBurst('player', hit.point, normal);
      ws.send(JSON.stringify({ type: 'shoot', targetId: hit.object.userData.playerId }));
    } else {
      var material = impactMaterialOf(hit.object);
      spawnBurst(material, hit.point, normal);
      spawnMark(hit.point, normal);
    }
  }

  function sendUpdate() {
    if (ws && ws.readyState === WebSocket.OPEN && myId !== null) {
      ws.send(JSON.stringify({
        type: 'update',
        x: myState.x, y: 0, z: myState.z,
        yaw: myState.yaw, pitch: myState.pitch
      }));
    }
  }

  // ---------- Snapshots: draw everyone else ----------
  function applySnapshot(players) {
    document.getElementById('playerCount').textContent = players.length;
    var seen = {};
    players.forEach(function (p) {
      if (p.id === myId) {
        myState.health = p.health;
        myState.alive = p.alive;
        if (!p.alive) { /* server says we're down */ }
        else if (myState.health === 100 && wasDead) { myState.x = p.x; myState.z = p.z; }
        wasDead = !p.alive;
        document.getElementById('healthBar').style.width = p.health + '%';
        document.getElementById('healthBar').style.background =
          p.health > 50 ? '#30d158' : (p.health > 25 ? '#ffd60a' : '#ff453a');
        return;
      }
      seen[p.id] = true;
      var rp = remotePlayers[p.id];
      if (!rp) {
        var group = makePlayerFigure(PLAYER_COLORS[p.id % PLAYER_COLORS.length], p.name);
        scene.add(group);
        rp = remotePlayers[p.id] = { group: group, buffer: [], alive: p.alive };
        group.position.set(p.x, 0, p.z);
      }
      // Don't draw them at this position yet — just remember it.
      // The render loop plays these snapshots back slightly behind
      // real time, easing between the last two (see tick below),
      // so other players glide instead of teleporting 20x a second.
      rp.buffer.push({ t: performance.now(), x: p.x, z: p.z, yaw: p.yaw });
      if (rp.buffer.length > 12) rp.buffer.shift();  // keep ~0.6s of history
      rp.alive = p.alive;
      rp.group.visible = p.alive;
    });
    // Remove figures for players who left the room.
    Object.keys(remotePlayers).forEach(function (id) {
      if (!seen[id]) { scene.remove(remotePlayers[id].group); delete remotePlayers[id]; }
    });
  }
  var wasDead = false;

  // ---------- Main loop ----------
  var lastTime = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    // My movement (only while alive)
    if (myState.alive) {
      var speed = (keys.ShiftLeft || keys.ShiftRight) ? 9 : 5.2;
      var fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
      var side = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
      var sin = Math.sin(myState.yaw), cos = Math.cos(myState.yaw);
      var dx = (-sin * fwd + cos * side) * speed * dt;
      var dz = (-cos * fwd - sin * side) * speed * dt;
      moveWithCollision(dx, dz);
    }

    // Camera = my eyes.
    camera.position.set(myState.x, 1.7, myState.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = myState.yaw;
    camera.rotation.x = myState.pitch;

    // Draw other players slightly in the past (INTERP_DELAY_MS
    // behind), easing between the two snapshots that surround
    // that moment. Snapshots arrive ~20x/sec but the screen
    // redraws ~60x/sec — this fills the gaps so movement and
    // turning look smooth instead of jumpy.
    Object.keys(remotePlayers).forEach(function (id) {
      var rp = remotePlayers[id];
      var buf = rp.buffer;
      if (!buf.length) return;
      var renderTime = now - INTERP_DELAY_MS;
      // Find the pair of snapshots around renderTime.
      var older = buf[0], newer = buf[0];
      for (var i = 0; i < buf.length; i++) {
        if (buf[i].t <= renderTime) older = buf[i];
        if (buf[i].t >= renderTime) { newer = buf[i]; break; }
        newer = buf[i];
      }
      if (older === newer || newer.t === older.t) {
        rp.group.position.x = newer.x;
        rp.group.position.z = newer.z;
        rp.group.rotation.y = newer.yaw;
      } else {
        var f = (renderTime - older.t) / (newer.t - older.t);
        rp.group.position.x = older.x + (newer.x - older.x) * f;
        rp.group.position.z = older.z + (newer.z - older.z) * f;
        rp.group.rotation.y = lerpAngle(older.yaw, newer.yaw, f);
      }
      // Drop history we can no longer reach back to.
      while (buf.length > 2 && buf[1].t < renderTime) buf.shift();
    });

    updateImpacts(dt);

    renderer.render(scene, camera);
  }

  function moveWithCollision(dx, dz) {
    var R = 0.45; // my radius
    var nx = Math.max(-28.5, Math.min(28.5, myState.x + dx));
    var nz = Math.max(-28.5, Math.min(28.5, myState.z + dz));
    // Simple push-out from cover boxes (good enough for a prototype).
    coverBoxes.forEach(function (b) {
      if (nx > b.minX - R && nx < b.maxX + R && nz > b.minZ - R && nz < b.maxZ + R) {
        var left = Math.abs(nx - (b.minX - R)), right = Math.abs(nx - (b.maxX + R));
        var near = Math.abs(nz - (b.minZ - R)), far = Math.abs(nz - (b.maxZ + R));
        var m = Math.min(left, right, near, far);
        if (m === left) nx = b.minX - R; else if (m === right) nx = b.maxX + R;
        else if (m === near) nz = b.minZ - R; else nz = b.maxZ + R;
      }
    });
    myState.x = nx; myState.z = nz;
  }
})();
