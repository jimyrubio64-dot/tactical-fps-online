// ============================================================
//  Tactical FPS — ONLINE TEST: shared arena layout
//  ------------------------------------------------------------
//  ONE source of truth for every solid thing in the arena.
//  The browser client uses it to DRAW the cover and to stop
//  the player walking through it; the server uses it to check
//  line of sight before it accepts a hit claim — so a shot
//  through a crate or a wall no longer counts.
//
//  Each box: { x, z } = centre on the ground, w/d = footprint
//  in metres, h = height in metres (boxes sit on the ground),
//  kind = what the client draws there.
//  Loaded by Node (require) and by the browser (script tag,
//  exposes window.ARENA_LAYOUT) — same file, no build step.
// ============================================================

(function (root, factory) {
  var data = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = data;
  }
  root.ARENA_LAYOUT = data;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var COVER_BOXES = [
    // --- Border walls (the arena edge) ---
    { x: 0, z: -30, w: 62, d: 1, h: 3, kind: 'wall' },
    { x: 0, z: 30, w: 62, d: 1, h: 3, kind: 'wall' },
    { x: -30, z: 0, w: 1, d: 62, h: 3, kind: 'wall' },
    { x: 30, z: 0, w: 1, d: 62, h: 3, kind: 'wall' },

    // --- Crates (the original cover layout, unchanged) ---
    { x: -8, z: -6, w: 3, d: 3, h: 2, kind: 'crate' },
    { x: 6, z: -12, w: 4, d: 2, h: 1.4, kind: 'crate' },
    { x: -14, z: 8, w: 2, d: 5, h: 1.4, kind: 'crate' },
    { x: 10, z: 6, w: 3, d: 3, h: 2, kind: 'crate' },
    { x: 0, z: 0, w: 4, d: 4, h: 1.2, kind: 'crate' },
    { x: -4, z: 16, w: 5, d: 2, h: 1.4, kind: 'crate' },
    { x: 16, z: -4, w: 2, d: 6, h: 1.4, kind: 'crate' },
    { x: -18, z: -16, w: 3, d: 3, h: 2, kind: 'crate' },
    { x: 18, z: 16, w: 3, d: 3, h: 2, kind: 'crate' },
    { x: 2, z: -20, w: 6, d: 2, h: 1.4, kind: 'crate' },
    { x: -10, z: -20, w: 2, d: 2, h: 2, kind: 'crate' },
    { x: 14, z: 20, w: 4, d: 2, h: 1.4, kind: 'crate' },

    // --- Extra props (added in the realism pass) ---
    { x: 20, z: -12, w: 1.7, d: 1.7, h: 1.3, kind: 'barrels' },
    { x: -20, z: 20, w: 1.7, d: 1.7, h: 1.3, kind: 'barrels' },
    { x: -2, z: -14, w: 4.4, d: 0.9, h: 1.1, kind: 'barrier' },
    { x: 8, z: 16, w: 0.9, d: 4.4, h: 1.1, kind: 'barrier' },
    { x: 26, z: 6, w: 3, d: 16, h: 7, kind: 'facade' },
    { x: -26, z: -8, w: 3, d: 14, h: 7, kind: 'facade' }
  ];

  return { COVER_BOXES: COVER_BOXES };
});
