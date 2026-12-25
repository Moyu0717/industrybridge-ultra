// cafe-scene.js · the room behind agent-cafe.js, painted by code: a café, a river, and a bridge to another website.
// One art pixel is `px` CSS pixels. Everything is placed from the size of the window, so nothing here is a picture that
// can go out of step with the page: the lamp and the bridge change when the trust check has answered, not before.
// desk-room.js borrows the walls, the floor and the shelf.
const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const K = { ink: "#2a1d18", wood: "#8a5a36", woodD: "#5f3b26", woodL: "#b37a49", plas: "#f1dfb9", plasD: "#dfc896", green: "#5c7a3c", greenD: "#43602b", greenL: "#7a9a52", lime: "#a6e86b" };

function pen(c) {
  const g = {
    r: (f, x, y, w = 1, h = 1) => { c.fillStyle = f; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); },
    e: (f, cx, cy, rx, ry) => { c.fillStyle = f; for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(1 - (y * y) / (ry * ry || 1))); if (w) c.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1); } },
    box: (o, f, x, y, w, h) => { g.r(o, x + 1, y, w - 2, h); g.r(o, x, y + 1, w, h - 2); g.r(f, x + 1, y + 1, w - 2, h - 2); },
  };
  return g;
}

/** Where everything stands, in art pixels, for a window of this size. */
export function plan(width, height) {
  const px = Math.max(1.5, Math.floor(Math.min(height / 290, width / 436) * 4) / 4);
  const W = Math.ceil(width / px), H = Math.ceil(height / px);
  const out = Math.min(236, Math.max(168, Math.round(W * 0.36))), RX = W - out;   // RX: where the café ends
  const WL = 128 + Math.round(Math.max(0, H - 290) * 0.35);                        // foot of the back wall
  const low = H - Math.round(88 / px);                                             // the input bar begins here
  const cx = Math.round((64 + RX - 62) / 2), oy = WL - 98;                         // middle of the counter; the bridge's height
  const desk = { x: cx - 70, y: WL - 20 }, row = Math.min(low - 36, WL + 116);
  const guest = { x: RX - 97, y: row }, paper = { x: 12, y: row };
  const seat = (t) => [t.x + 27, t.y + 25];
  return {
    px, W, H, out, RX, WL, low, cx, oy, desk, guest, paper,
    shelf: { x: 6, y: WL - 44 }, board: { x: RX - 64, y: WL - 36 },
    house: { x: RX + 107 + Math.round((out - 171) * 0.55), y: 64 + oy }, lamp: { x: RX + 65, y: 101 + oy },
    // feet positions
    homes: [[cx - 14, WL + 26], seat(paper), [Math.round((paper.x + 40 + cx) / 2) + 2, WL + 92], [Math.round((cx + guest.x + 27) / 2) + 2, WL + 90], [cx - 60, WL + 112], [cx + 60, WL + 112]],
    you: [cx, WL + 98], host: [RX - 19, WL + 104], inside: seat(guest),
    shelfSpot: [44, WL + 60], boardSpot: [RX - 52, WL + 58],
    far: [Math.min(RX + 156, W - 32), WL + 92], mid: [RX + 74, WL + 82], door: [RX + 30, WL + 92],
  };
}

function outside(g, p) {
  const { W, H, RX } = p, R = rnd(7);
  g.r("#86b45c", RX, 0, W - RX, H);
  for (let i = 0; i < 1.5 * (W - RX); i++) { const x = RX + R() * (W - RX), y = R() * H; g.r(R() > 0.5 ? "#78a650" : "#98c56c", x, y, 2 + R() * 4, 1); }
  for (let i = 0; i < 0.27 * (W - RX); i++) { const x = RX + 6 + R() * (W - RX), y = R() * H, f = ["#fff3d6", "#ffd36b", "#f39a9a"][(R() * 3) | 0]; g.r(f, x, y); g.r(f, x + 2, y); g.r(f, x + 1, y - 1); g.r(f, x + 1, y + 1); g.r("#4f7a34", x + 1, y + 1, 1, 2); }
  for (let y = 0; y < H; y++) { // the river
    const w = Math.round(3 * Math.sin(y / 23) + 2 * Math.sin(y / 9)), a = RX + 35 + w, b = RX + 115 + Math.round(3 * Math.sin(y / 19 + 2));
    g.r("#6d8a45", a - 5, y, 2); g.r("#a98b5d", a - 3, y, 3); g.r("#7f6540", a, y, 2); g.r("#3f93a8", a + 2, y, b - a - 2); g.r("#58aebd", a + 9, y, b - a - 20); g.r("#2f7c92", a + 2, y, 3);
    g.r("#a98b5d", b, y, 3); g.r("#6d8a45", b + 3, y, 2);
  }
  for (let i = 0; i < 0.29 * H; i++) { const x = RX + 46 + R() * 58, y = R() * H; g.r(R() > 0.4 ? "#7cc6cf" : "#c9ecea", x, y, 3 + R() * 8); }
  for (const [x, y] of [[50, 36], [96, 92], [54, 262 + p.oy], [92, 300 + p.oy]]) { g.e("#2f7c92", RX + x, y + 2, 6, 2); g.e("#4c8a45", RX + x, y, 5, 2); g.e("#6cab55", RX + x - 1, y, 3, 1); g.r("#f7b6c8", RX + x, y - 1, 2); }
  // the path from the other website to the bridge
  const door = p.house.x + 41;
  for (let x = RX + 128; x < W; x++) g.r("#c7ae7c", x, 156 + p.oy + Math.round(2 * Math.sin(x / 5)), 1, 46);
  g.r("#c7ae7c", door - 8, p.house.y + 54, 16, 42);
  for (let i = 0; i < 40; i++) g.r(R() > 0.5 ? "#b2976a" : "#dcc697", RX + 128 + R() * (W - RX - 128), 158 + p.oy + R() * 40, 4, 2);
}

function tree(g, x, y, s = 1) {
  const r = Math.round(15 * s);
  g.e("rgba(40,60,20,.28)", x, y + 1, r, 4); g.r("#5f3b26", x - 2, y - 10, 5, 11); g.r("#7a5030", x - 2, y - 10, 2, 11);
  g.e("#35582a", x, y - 7 - r, r, r - 1); g.e("#4a7535", x - 1, y - 10 - r, r - 2, r - 3); g.e("#639246", x - 3, y - 13 - r, r - 7, r - 7); g.e("#82b058", x - 5, y - 15 - r, Math.max(2, r - 11), Math.max(2, r - 11));
  const R = rnd(x * 31 + y); for (let i = 0; i < 16; i++) g.r(R() > 0.5 ? "#35582a" : "#9cc96a", x - r + 4 + R() * (2 * r - 8), y - 8 - r * 1.6 + R() * r * 1.5, 2);
}

// --- the bridge, drawn at x = 0 (its left end in the art is 286) ---------------------------------
const bend = (x) => -Math.round(9 * Math.sin(Math.PI * Math.min(1, Math.max(0, (x - 292) / 112))));
function bridgeBack(g, up) {
  const gap = (x) => up && x > 329 && x < 367;
  for (let x = 292; x < 404; x++) { // stone front with an arch and posts, like the logo; the water stays visible under it
    if (gap(x)) continue;
    const o = bend(x), t = (x - 348) / 40, top = 200 + o, bottom = 236, arch = Math.abs(t) < 1 ? 238 - Math.round(27 * Math.sqrt(1 - t * t)) : 999, lim = Math.min(bottom, arch);
    g.r(x % 9 === 0 ? "#8f8a7d" : "#b5af9f", x, top, 1, Math.max(0, lim - top)); g.r("#d7d1c0", x, top, 1, 2);
    if (arch < bottom) { g.r("#77705f", x, arch - 2, 1, 2); g.r("#1f5a6e", x, arch, 1, bottom - arch); g.r("#2b6e83", x, arch + 7, 1, 4); } else g.r("#6f8f45", x, 236, 1, 2);
    for (let k = 0; k < 4; k++) if ((x + k * 5) % 10 !== 0 && top + 8 * k + 9 < lim) g.r("#a29c8b", x, top + 8 * k + 9);
  }
  const plank = (x, y, h) => { const k = Math.floor((x - 286) / 6), j = (x - 286) % 6; g.r(j === 0 ? "#80522f" : ["#c08a57", "#cb9561", "#b77f4d"][k % 3], x, y, 1, h); if (j === 1) g.r("#dba974", x, y, 1, h); };
  for (let x = 286; x < 408; x++) { if (gap(x)) continue; const o = bend(x); plank(x, 158 + o, 42); g.r("#5f3b26", x, 199 + o, 1, 2); g.r("rgba(42,29,24,.16)", x, 158 + o, 1, 5); }
  for (let x = 292; x < 404; x++) { if (gap(x)) continue; const o = bend(x), n = (x - 292) % 14; g.r("#6b4329", x, 145 + o, 1, 3); g.r("#a87247", x, 145 + o); g.r("#6b4329", x, 152 + o, 1, 2); if (n < 3) g.r(n === 0 ? "#a87247" : "#6b4329", x, 143 + o, 1, 17); }
  if (up) { // the lifted half stands on the café's side
    const o = bend(330);
    for (let i = 0; i < 38; i++) g.r(K.ink, 328 - Math.round(i * 0.3), 156 + o - i, 6, 44);
    for (let i = 0; i < 36; i++) { const j = i % 6; g.r(j === 0 ? "#80522f" : ["#c08a57", "#cb9561", "#b77f4d"][((i / 6) | 0) % 3], 329 - Math.round(i * 0.3), 157 + o - i, 4, 42); }
  }
}
function bridgeFront(g, up) {
  for (let x = 292; x < 404; x++) { if (up && x > 329 && x < 367) continue; const o = bend(x), n = (x - 292) % 14; g.r("#6b4329", x, 189 + o, 1, 3); g.r("#b57d4f", x, 189 + o); g.r("#6b4329", x, 196 + o, 1, 2); if (n < 3) g.r(n === 0 ? "#b57d4f" : "#5f3b26", x, 187 + o, 1, 17); }
}

function room(g, p) {
  const { RX, H, WL, cx } = p, R = rnd(11), tones = ["#d9a868", "#d2a05f", "#deb074", "#cc9958"], wood = WL - 37;
  for (let r = 0, y = WL; y < H; r++, y += 11) { // floor boards
    let x = -((r * 37) % 50);
    while (x < RX) { const w = Math.min(46 + ((r * 13 + x) & 15), RX - x), t = tones[((r * 5 + x * 3) & 0xffff) % 4]; g.r(t, x, y, w, 11); g.r("#b98246", x, y + 10, w, 1); g.r("#a87340", x + w - 1, y, 1, 11); for (let i = 0; i < 4; i++) g.r("rgba(150,95,45,.35)", x + 4 + R() * (w - 14), y + 2 + R() * 7, 4 + R() * 7, 1); x += w; }
  }
  g.r(K.plas, 0, 0, RX, wood); for (let i = 0; i < 0.45 * RX; i++) g.r(K.plasD, R() * RX, 8 + R() * (wood - 10), 2);
  g.r(K.woodD, 0, 0, RX, 5); g.r(K.woodL, 0, 5, RX, 1); g.r("rgba(90,55,30,.18)", 0, 6, RX, 2);
  g.r(K.greenD, 0, wood, RX, 37); g.r(K.greenL, 0, wood - 1, RX, 2); g.r("#2f461e", 0, WL - 4, RX, 4);
  for (let x = 2; x < RX; x += 21) { g.r(K.green, x, wood + 5, 17, 25); g.r(K.greenL, x, wood + 5, 17, 1); g.r(K.greenL, x, wood + 5, 1, 25); g.r("#36501f", x + 16, wood + 5, 1, 25); }
  g.r("rgba(60,35,15,.28)", 0, WL, RX, 4); g.r("rgba(60,35,15,.14)", 0, WL + 4, RX, 4);
  const sag = (x) => Math.round(4 * Math.sin(((x % 34) / 34) * Math.PI)); // string of bulbs
  for (let x = 4; x < RX - 4; x++) g.r("#4a3022", x, 9 + sag(x));
  for (let x = 12; x < RX - 6; x += 11) { const y = 10 + sag(x); g.r("rgba(255,214,120,.35)", x - 2, y, 5, 5); g.r("#ffd980", x - 1, y + 1, 3, 3); g.r("#fff6d2", x, y + 1); }
  for (const [x, y, rx, ry] of [[cx, WL + 72, 84, 40], [p.paper.x + 30, p.row, 48, 24], [p.guest.x + 14, p.guest.y + 24, 52, 24]]) if (y) { g.e("rgba(255,226,150,.13)", x, y, rx, ry); g.e("rgba(255,232,170,.13)", x, y, Math.round(rx * 0.7), Math.round(ry * 0.7)); }
  // rug with the bridge of the logo
  const rx = cx - 34, ry = WL + 72, cream = "#e9d9ab";
  g.box("#38531f", K.green, rx, ry, 68, 34); g.r(cream, rx + 3, ry + 3, 62); g.r(cream, rx + 3, ry + 30, 62); g.r(cream, rx + 3, ry + 3, 1, 28); g.r(cream, rx + 64, ry + 3, 1, 28);
  for (let x = -16; x < 16; x++) { const a = Math.sqrt(1 - (x / 16) ** 2); g.r(cream, cx + x, ry + 24 - Math.round(12 * a), 1, 2); if ((x + 15) % 6 === 0) g.r(cream, cx + x, ry + 25 - Math.round(12 * a), 1, Math.round(12 * a)); } g.r(cream, cx - 19, ry + 24, 38, 2);
  // window
  g.box(K.ink, K.woodL, 8, 17, 46, 38); g.r("#a9d8e4", 11, 20, 40, 32); g.r("#cdeaf0", 11, 20, 40, 10); g.e("#6c9c4c", 20, 52, 12, 11); g.e("#84b35d", 38, 53, 13, 9); g.r(K.woodL, 30, 20, 2, 32); g.r(K.woodL, 11, 34, 40, 2); g.r(K.woodD, 6, 54, 50, 3); g.r("#fff", 14, 22, 5); g.r("#fff", 13, 24, 3);
}
function wall(g, p) { // side wall; the doorway stays open
  const seg = (y0, y1) => { g.r(K.ink, 0, y0, 14, y1 - y0); g.r(K.wood, 1, y0, 12, y1 - y0); g.r(K.woodL, 1, y0, 2, y1 - y0); g.r(K.woodD, 11, y0, 2, y1 - y0); }, o = p.oy;
  seg(0, 118 + o); g.r(K.ink, 0, 118 + o, 14, 29); g.r(K.plas, 1, 118 + o, 12, 16); g.r(K.greenL, 1, 133 + o, 12); g.r(K.green, 1, 134 + o, 12, 11); g.r(K.greenD, 1, 143 + o, 12, 3); g.r("rgba(42,29,24,.3)", 0, 147 + o, 14, 5);
  seg(204 + o, p.H); g.r(K.woodL, 0, 204 + o, 14, 2);
}
function doorway(g) { g.box("#38531f", "#6f8a3a", 0, 14, 24, 34); g.r("#c9e39a", 3, 17, 18); g.r("#c9e39a", 3, 44, 18); g.r("#a87340", 26, 0, 18, 58); for (let y = 0; y < 58; y += 8) g.r("#8a5a36", 26, y, 18); g.r("rgba(42,29,24,.25)", 26, 0, 18, 5); }
function awning(g) { g.r(K.ink, 0, 3, 34, 24); for (let i = 0; i < 6; i++) { const f = i % 2 ? "#f4ead0" : K.green, s = i % 2 ? "#d9caa2" : K.greenD; g.r(f, 1 + i * 5.4, 4, 6, 17); g.r(s, 1 + i * 5.4, 17, 6, 4); g.e(f, 4 + Math.round(i * 5.4), 22, 3, 3); } g.r(K.woodD, 0, 1, 34, 4); g.r(K.woodL, 0, 1, 34); }
function counter(g) {
  g.r("rgba(60,35,15,.28)", 2, 58, 138, 4); g.r(K.ink, 0, 19, 140, 40); g.r("#e6c08a", 1, 20, 138, 10); g.r("#f3d6a4", 1, 20, 138, 2); g.r("#b98a55", 1, 29, 138, 2); g.r("#744a2e", 1, 31, 138, 26);
  for (let x = 4; x < 136; x += 19) { g.r("#8a5a38", x, 34, 16, 19); g.r("#a26d45", x, 34, 16); g.r("#a26d45", x, 34, 1, 19); g.r("#5b3822", x + 15, 34, 1, 19); } g.r("#c9a24f", 1, 55, 138); g.r("#4a2c1b", 1, 56, 138, 2);
  g.box(K.ink, "#c7cdc9", 6, 2, 33, 22); g.r("#eef2ef", 7, 3, 31, 3); g.r("#8e9793", 7, 13, 31, 2); g.r("#3a4240", 9, 15, 27, 7); g.r("#d6503f", 10, 8, 3, 3); g.r(K.lime, 15, 8, 3, 3); g.r("#2a2f2d", 21, 7, 13, 4); g.r("#6f7a75", 14, 14, 3, 4); g.r("#6f7a75", 27, 14, 3, 4); g.r("#fff", 13, 19, 5, 3); g.r("#fff", 26, 19, 5, 3);
  g.box(K.ink, "#d7ecec", 96, 2, 38, 22); g.r("#fff", 98, 4, 2, 17); g.r("#a9c9c9", 97, 13, 36);
  for (const [x, y, a, b] of [[102, 9, "#c98238", "#e9ae62"], [112, 9, "#c98238", "#e9ae62"], [122, 9, "#7a4a2e", "#f3a5b6"], [103, 19, "#8b5a34", "#f6e2b0"], [113, 19, "#8b5a34", "#a6e86b"], [123, 19, "#c98238", "#e9ae62"]]) { g.r(a, x, y, 8, 3); g.r(b, x + 1, y - 1, 6, 2); }
  for (const x of [78, 85]) { g.r(K.ink, x, 15, 6, 7); g.r("#fff", x + 1, 16, 4, 5); g.r(K.green, x + 1, 18, 4); }
}
function shelf(g) {
  g.r("rgba(60,35,15,.3)", 2, 74, 56, 4); g.box(K.ink, "#7b4e2f", 0, 0, 58, 76); g.r("#a06a41", 1, 1, 56, 3);
  const R = rnd(5), F = ["#c9503f", "#5c7a3c", "#e0b04c", "#3f7f96", "#efe2c0", "#7a4b7a", "#a6e86b"];
  for (let s = 0; s < 4; s++) { const y = 6 + s * 17; g.r("#3a2418", 3, y, 52, 14); let x = 4; while (x < 51) { const w = 2 + ((R() * 3) | 0), h = 8 + ((R() * 5) | 0); if (R() > 0.13) { g.r(F[(R() * F.length) | 0], x, y + 14 - h, w, h); g.r("rgba(255,255,255,.3)", x, y + 14 - h, 1, h); g.r("rgba(0,0,0,.25)", x, y + 10, w); } x += w + (R() > 0.8 ? 2 : 0); } g.r("#a06a41", 2, y + 14, 54, 2); }
}
function board(g) {
  g.r("rgba(60,35,15,.3)", 2, 61, 46, 3); g.r(K.woodD, 5, 40, 3, 23); g.r(K.woodD, 42, 40, 3, 23); g.box(K.ink, K.woodL, 0, 0, 50, 46); g.r("#c99a5f", 3, 3, 44, 40);
  const R = rnd(3); for (let i = 0; i < 60; i++) g.r("#b58449", 3 + R() * 43, 3 + R() * 39);
  const P = (x, y, w, h, f, s) => { g.r("rgba(60,35,15,.35)", x + 1, y + 1, w, h); g.r(f, x, y, w, h); g.r(s, x + 2, y + 3, w - 4, 2); for (let k = y + 7; k < y + h - 2; k += 3) g.r("rgba(40,30,20,.45)", x + 2, k, w - 5); g.r("#d6503f", x + (w >> 1), y - 1, 2, 2); };
  P(6, 7, 12, 15, "#fff7df", "#5c7a3c"); P(21, 5, 11, 13, "#d8f0b8", "#43602b"); P(35, 8, 10, 14, "#ffe0a3", "#c9503f"); P(8, 26, 13, 13, "#cfe6ee", "#3f7f96"); P(25, 22, 17, 18, "#fff7df", "#c9503f");
}
function table(g, item) {
  g.e("rgba(60,35,15,.26)", 27, 33, 21, 4); g.r(K.woodD, 25, 14, 5, 18); g.r(K.woodD, 19, 30, 17, 3); g.e(K.ink, 27, 13, 27, 10); g.e("#8a5a36", 27, 13, 26, 9); g.e("#efd3a2", 27, 11, 26, 9); g.e("#f7e2b8", 27, 10, 23, 7);
  g.r("#fff", 36, 6, 6, 5); g.r(K.ink, 36, 11, 6); g.r("#6b4329", 37, 6, 4); g.r("#fff", 42, 7, 2, 2);
  if (item === "guest") { g.r("#43602b", 12, 4, 16, 10); g.r(K.lime, 13, 5, 14, 8); g.r("#43602b", 15, 7, 10); g.r("#43602b", 15, 10, 7); }
  else { g.r("#fffdf2", 13, 6, 13, 9); g.r("#9a9a8e", 15, 8, 8); g.r("#9a9a8e", 15, 10, 9); g.r("#9a9a8e", 15, 12, 6); }
}
function plant(g) { const L = (x, y, w, h, f) => g.e(f, x, y, w, h); g.e("rgba(60,35,15,.26)", 14, 49, 11, 3); L(14, 24, 5, 13, "#35582a"); L(6, 29, 6, 8, "#4a7535"); L(22, 29, 6, 8, "#4a7535"); L(14, 18, 4, 9, "#639246"); L(8, 21, 4, 7, "#639246"); L(21, 21, 4, 7, "#82b058"); g.r(K.ink, 6, 35, 17, 14); g.r("#c8663f", 7, 36, 15, 12); g.r("#e08657", 7, 36, 15, 3); g.r("#a04c2c", 18, 39, 4, 9); }
const LAMPS = { idle: ["rgba(0,0,0,0)", "#5b655d", "#8d978f"], amber: ["rgba(255,190,70,.45)", "#ffc24a", "#fff1c9"], green: ["rgba(166,232,107,.35)", K.lime, "#eaffd0"], red: ["rgba(233,80,70,.4)", "#e0503f", "#ffd2c8"] };
function lamp(g, colour) { const [glow, light, shine] = LAMPS[colour] || LAMPS.idle; g.r(K.ink, 5, 16, 5, 34); g.r("#6f7a75", 6, 16, 3, 33); g.r(glow, 0, 0, 15, 17); g.box(K.ink, light, 2, 2, 11, 13); g.r(shine, 4, 4, 3, 4); }
function house(g) { // another website: a little house with a browser window for a front
  g.e("rgba(40,60,20,.3)", 30, 66, 30, 4); g.r(K.ink, 4, 20, 54, 46); g.r("#f6f4ec", 5, 21, 52, 44); g.r("#cfd3cf", 5, 21, 52, 8); g.r("#e0503f", 8, 24, 3, 3); g.r("#e9b949", 13, 24, 3, 3); g.r("#5fae4c", 18, 24, 3, 3); g.r("#fff", 25, 24, 28, 3);
  for (let i = 0; i < 18; i++) { g.r(K.ink, i, 19 - i, 62 - 2 * i); g.r(i % 5 === 4 ? "#2f6275" : "#4186a0", 1 + i, 19 - i, 60 - 2 * i); }
  g.r("#3f7f96", 9, 33, 17, 2); for (const [y, w] of [[37, 14], [40, 16], [43, 12]]) g.r("#b9beb8", 9, y, w); g.box(K.ink, "#a9d8e4", 9, 47, 13, 11); g.box(K.ink, "#7b4e2f", 33, 35, 17, 31); g.r("#a06a41", 34, 36, 15, 2); g.r("#e9b949", 45, 51, 2, 2);
}

/** Paints the café into `el` and returns { plan, set({ lamp, up }) }. Call it again after a change of size. */
export function paintCafe(el, { width, height, shelves = 2, bridge = true } = {}) {
  const p = plan(width, height), doc = el.ownerDocument;
  p.row = p.paper.y;
  el.querySelectorAll("canvas.ac-px").forEach((n) => n.remove());
  const layer = (x, y, w, h, z, draw) => {
    const k = doc.createElement("canvas"); k.width = w; k.height = h; k.className = "ac-px"; k.setAttribute("aria-hidden", "true");
    k.style.cssText = `left:${x * p.px}px;top:${y * p.px}px;width:${w * p.px}px;height:${h * p.px}px;z-index:${Math.round(z)}`;
    const c = k.getContext("2d"), paint = (f) => { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); f(pen(c), c); };
    paint(draw); el.prepend(k);
    return paint;
  };
  const { RX, oy } = p;
  layer(0, 0, p.W, p.H, 0, (g) => { outside(g, p); room(g, p); });
  layer(RX, 0, 14, p.H, 2, (g) => wall(g, p));
  let set = () => {};
  if (bridge) {
    // the art of the bridge starts at x = 286, y = 120; it is painted twice over: behind and in front of who walks on it
    const at = (draw) => (g, c) => { c.translate(-286, -110); draw(g); };
    const back = layer(RX + 10, 110 + oy, 124, 130, 3, at((g) => bridgeBack(g, false)));
    const front = layer(RX + 10, 110 + oy, 124, 130, (p.WL + 100) * 3, at((g) => bridgeFront(g, false)));
    const light = layer(p.lamp.x, p.lamp.y, 15, 50, (oy + 151) * 3, (g) => lamp(g, "idle"));
    layer(RX - 26, 148 + oy, 44, 58, 4, doorway);
    layer(RX + 11, 118 + oy, 34, 28, (p.WL + 60) * 3, awning);
    layer(p.house.x, p.house.y, 62, 72, 60, house);
    set = ({ lamp: colour = "idle", up = false }) => { back(at((g) => bridgeBack(g, up))); front(at((g) => bridgeFront(g, up))); light((g) => lamp(g, colour)); };
  }
  if (shelves > 0) layer(p.shelf.x, p.shelf.y, 58, 78, (p.WL + 34) * 3, shelf);
  if (shelves > 1) layer(p.board.x, p.board.y, 50, 66, (p.WL + 30) * 3, board);
  layer(p.desk.x, p.desk.y, 140, 62, (p.desk.y + 60) * 3, counter);
  layer(p.paper.x, p.paper.y, 54, 38, (p.paper.y + 30) * 3, (g) => table(g, "paper"));
  layer(p.guest.x, p.guest.y, 54, 38, (p.guest.y + 30) * 3, (g) => table(g, "guest"));
  if (p.H - p.low > 40 || p.paper.x > 40) layer(2, p.H - 56, 30, 54, (p.H - 4) * 3, plant);
  layer(RX + 10, 0, p.W - RX - 10, p.H, 30, (g, c) => { c.translate(-10, 0); tree(g, 24, 52); tree(g, 136, 46, 0.9); if (p.out > 200) tree(g, p.out - 14, 60 + oy * 0.4, 1.05); tree(g, p.out - 7, 268 + oy, 1.1); tree(g, 24, 300 + oy, 0.8); tree(g, 128, 312 + oy, 0.8); });
  return { plan: p, set };
}
export { K, pen, plant, room, shelf };
