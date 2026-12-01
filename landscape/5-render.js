/* Drift Lane - renderer, HUD, loop.  (c) 2026 Murabyte */
(function () {
'use strict';
var D = window.DL;
var car = D.car, run = D.run, input = D.input, road = D.road, THEMES = D.THEMES;
var clamp = D.clamp, lerp = D.lerp, hash1 = D.hash1, roadIdx = D.roadIdx, angDiff = D.angDiff;

var canvas = document.getElementById('game');
var ctx = canvas.getContext('2d', { alpha: false });
var DPRCAP = 2;
var W = 0, H = 0, DPR = 1, SAFE = { t: 0, r: 0, b: 0, l: 0 };
var theme = THEMES[0];
var QS = (function () {
  var o = {}, q = (location.search || '').replace(/^\?/, '').split('&');
  for (var i = 0; i < q.length; i++) { if (!q[i]) continue; var kv = q[i].split('='); o[kv[0]] = decodeURIComponent(kv[1] || ''); }
  return o;
})();
var CAP = QS.cap === '1';
var SIM = QS.sim === '1' || QS.sim === '2';
var NOOBS = QS.noobs === '1';

/* ------------------------------------------------------------------ camera */
var cam = { x: 0, y: 0, z: 0, h: 0, focal: 900, cx: 0, cy: 0 };
var camS = 0, camH = 0, camInit = false;
var CAM_BACK = 9.2, CAM_H = 3.35;

var A = {};  // cached art

/* --------------------------------------------------------------- helpers */
var P0 = { x: 0, y: 0, z: 0, s: 1, ok: false };
var P1 = { x: 0, y: 0, z: 0, s: 1, ok: false };
var P2 = { x: 0, y: 0, z: 0, s: 1, ok: false };
var P3 = { x: 0, y: 0, z: 0, s: 1, ok: false };

function proj(wx, wy, wz, o) {
  var dx = wx - cam.x, dz = wz - cam.z;
  var sh = Math.sin(cam.h), ch = Math.cos(cam.h);
  var cx = dx * ch - dz * sh;
  var cz = dx * sh + dz * ch;
  if (cz < 0.9) { o.ok = false; return o; }
  var inv = cam.focal / cz;
  o.x = cam.cx + cx * inv;
  o.y = cam.cy - (wy - cam.y) * inv;
  o.z = cz; o.s = inv; o.ok = true;
  return o;
}

function parseCol(c) {
  if (c.charAt(0) === '#') {
    return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)];
  }
  var m = c.match(/[\d.]+/g);
  return [parseFloat(m[0]), parseFloat(m[1]), parseFloat(m[2])];
}
function mix(c1, c2, t) {
  var a = parseCol(c1), b = parseCol(c2);
  return 'rgb(' + Math.round(lerp(a[0], b[0], t)) + ',' + Math.round(lerp(a[1], b[1], t)) + ',' + Math.round(lerp(a[2], b[2], t)) + ')';
}
function rgba(hex, a) {
  var r = parseInt(hex.substr(1, 2), 16), g = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
}

/* ------------------------------------------------------------- build art */
function newCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function buildSky() {
  var g = ctx.createLinearGradient(0, 0, 0, H * 0.56);
  var sk = theme.sky;
  g.addColorStop(0, sk[0]);
  g.addColorStop(0.42, sk[1]);
  g.addColorStop(0.72, sk[2]);
  g.addColorStop(0.90, sk[3]);
  g.addColorStop(1, sk[4]);
  A.sky = g;
}

function buildClouds() {
  var c = newCanvas(1024, 340), g = c.getContext('2d');
  var rnd = mulberry32(7);
  for (var i = 0; i < 34; i++) {
    var x = rnd() * 1024, y = 40 + rnd() * 240, rx = 60 + rnd() * 190, ry = 12 + rnd() * 34;
    var grad = g.createRadialGradient(x, y, 0, x, y, rx);
    var a = 0.05 + rnd() * 0.12;
    grad.addColorStop(0, 'rgba(255,225,220,' + a + ')');
    grad.addColorStop(0.55, 'rgba(255,190,200,' + a * 0.5 + ')');
    grad.addColorStop(1, 'rgba(255,180,200,0)');
    g.fillStyle = grad;
    g.save(); g.translate(x, y); g.scale(1, ry / rx); g.beginPath();
    g.arc(0, 0, rx, 0, 6.2832); g.fill(); g.restore();
  }
  A.clouds = c;
}

function buildSkyline() {
  var c = newCanvas(1600, 300), g = c.getContext('2d');
  var rnd = mulberry32(23);
  var x = 0;
  while (x < 1600) {
    var w = 16 + rnd() * 54;
    var h = 30 + rnd() * 210;
    var y = 300 - h;
    g.fillStyle = theme.city[0];
    g.fillRect(x, y, w, h);
    // windows
    var cols = Math.max(1, Math.floor(w / 9));
    var rows = Math.max(1, Math.floor(h / 12));
    for (var i = 0; i < cols; i++) for (var j = 0; j < rows; j++) {
      if (rnd() > 0.42) continue;
      g.fillStyle = theme.win[(rnd() * 3) | 0];
      g.globalAlpha = 0.25 + rnd() * 0.55;
      g.fillRect(x + 3 + i * 9, y + 5 + j * 12, 3, 4);
    }
    g.globalAlpha = 1;
    // antenna
    if (rnd() > 0.8) { g.fillStyle = theme.city[0]; g.fillRect(x + w / 2, y - 16 - rnd() * 20, 2, 20); }
    x += w + 2 + rnd() * 12;
  }
  A.skyline = c;
}

function buildSmoke() {
  var c = newCanvas(96, 96), g = c.getContext('2d');
  var grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.35, 'rgba(240,225,235,0.42)');
  grad.addColorStop(0.72, 'rgba(210,195,215,0.12)');
  grad.addColorStop(1, 'rgba(200,190,210,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 96, 96);
  A.smoke = c;
}

function buildVignette() {
  var c = newCanvas(256, 256), g = c.getContext('2d');
  var grad = g.createRadialGradient(128, 128, 60, 128, 128, 160);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0.62)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  A.vig = c;
}

function buildGrain() {
  var c = newCanvas(128, 128), g = c.getContext('2d');
  var img = g.createImageData(128, 128), d = img.data;
  var rnd = mulberry32(99);
  for (var i = 0; i < d.length; i += 4) {
    var v = 128 + (rnd() - 0.5) * 90;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 26;
  }
  g.putImageData(img, 0, 0);
  A.grain = c;
}

/* --------------------------------------------------------------- the car */
function buildCarSprite() {
  var CW = 560, CH = 380, S = 2;
  var c = newCanvas(CW * S, CH * S), g = c.getContext('2d');
  g.scale(S, S);
  var th = theme.car;
  var body = th.body, body2 = th.body2, accent = th.accent;

  // ---- ground shadow
  var sh = g.createRadialGradient(280, 320, 10, 280, 320, 230);
  sh.addColorStop(0, 'rgba(0,0,0,0.60)');
  sh.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh;
  g.save(); g.translate(280, 320); g.scale(1, 0.14); g.beginPath(); g.arc(0, 0, 230, 0, 6.2832); g.fill(); g.restore();

  // ---- rear wheels (sticking out past the haunches)
  function wheel(cx) {
    g.fillStyle = '#06060b';
    roundRect(g, cx - 46, 190, 92, 136, 20); g.fill();
    var wg = g.createLinearGradient(cx - 46, 0, cx + 46, 0);
    wg.addColorStop(0, 'rgba(255,255,255,0.04)');
    wg.addColorStop(0.45, 'rgba(255,255,255,0.10)');
    wg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = wg; roundRect(g, cx - 46, 190, 92, 136, 20); g.fill();
    // rim
    g.fillStyle = '#171b23';
    circle(g, cx, 256, 31); g.fill();
    g.strokeStyle = 'rgba(196,212,240,0.62)'; g.lineWidth = 5;
    g.beginPath(); g.arc(cx, 256, 27, Math.PI * 0.12, Math.PI * 0.88); g.stroke();
    g.fillStyle = '#0a0c11';
    circle(g, cx, 256, 12); g.fill();
    // tyre contact darkening
    var cg = g.createLinearGradient(0, 292, 0, 326);
    cg.addColorStop(0, 'rgba(0,0,0,0)');
    cg.addColorStop(1, 'rgba(0,0,0,0.80)');
    g.fillStyle = cg; roundRect(g, cx - 46, 292, 92, 34, 12); g.fill();
  }
  wheel(74); wheel(486);

  // ---- body
  var bg = g.createLinearGradient(0, 120, 0, 300);
  bg.addColorStop(0, body2);
  bg.addColorStop(0.38, body);
  bg.addColorStop(0.82, '#101218');
  bg.addColorStop(1, '#07080c');
  g.fillStyle = bg;
  g.beginPath();
  g.moveTo(62, 296);
  g.bezierCurveTo(44, 250, 52, 206, 86, 182);
  g.bezierCurveTo(120, 158, 142, 146, 168, 138);
  g.lineTo(392, 138);
  g.bezierCurveTo(418, 146, 440, 158, 474, 182);
  g.bezierCurveTo(508, 206, 516, 250, 498, 296);
  g.bezierCurveTo(420, 312, 140, 312, 62, 296);
  g.closePath(); g.fill();

  // haunch light
  var hg = g.createLinearGradient(0, 170, 0, 300);
  hg.addColorStop(0, 'rgba(255,255,255,0.24)');
  hg.addColorStop(0.35, 'rgba(255,255,255,0.02)');
  hg.addColorStop(1, 'rgba(0,0,0,0.30)');
  g.fillStyle = hg;
  g.beginPath();
  g.moveTo(70, 292); g.bezierCurveTo(54, 248, 62, 208, 92, 186);
  g.lineTo(128, 220); g.lineTo(112, 296); g.closePath(); g.fill();

  // ---- greenhouse: roof plane + rear glass
  g.fillStyle = '#0a0c12';
  g.beginPath();
  g.moveTo(160, 140);
  g.bezierCurveTo(176, 108, 206, 92, 280, 92);
  g.bezierCurveTo(354, 92, 384, 108, 400, 140);
  g.closePath(); g.fill();
  var wg2 = g.createLinearGradient(0, 92, 0, 150);
  wg2.addColorStop(0, 'rgba(150,185,230,0.50)');
  wg2.addColorStop(0.45, 'rgba(70,92,135,0.34)');
  wg2.addColorStop(1, 'rgba(10,12,20,0.62)');
  g.fillStyle = wg2;
  g.beginPath();
  g.moveTo(172, 136);
  g.bezierCurveTo(188, 110, 212, 100, 280, 100);
  g.bezierCurveTo(348, 100, 372, 110, 388, 136);
  g.closePath(); g.fill();
  // roof edge highlight
  g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 3.5;
  g.beginPath(); g.moveTo(164, 138); g.bezierCurveTo(180, 104, 208, 88, 280, 88);
  g.bezierCurveTo(352, 88, 380, 104, 396, 138); g.stroke();

  // ---- wing
  g.fillStyle = '#0d0f15';
  roundRect(g, 118, 128, 324, 11, 5); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.13)';
  roundRect(g, 118, 128, 324, 3.5, 2); g.fill();
  g.fillStyle = '#0a0b10';
  g.fillRect(158, 138, 9, 24); g.fillRect(393, 138, 9, 24);
  // endplates
  g.fillStyle = '#14161d';
  roundRect(g, 108, 122, 16, 34, 4); g.fill();
  roundRect(g, 436, 122, 16, 34, 4); g.fill();

  // ---- tail light bar
  g.save();
  g.shadowColor = accent; g.shadowBlur = 52;
  var lg = g.createLinearGradient(130, 0, 430, 0);
  lg.addColorStop(0, accent);
  lg.addColorStop(0.5, '#fff4ea');
  lg.addColorStop(1, accent);
  g.fillStyle = lg;
  roundRect(g, 126, 214, 308, 24, 12); g.fill();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.92)';
  roundRect(g, 140, 219, 280, 6, 3); g.fill();

  // ---- bumper + diffuser
  g.fillStyle = '#06070b';
  roundRect(g, 112, 262, 336, 40, 12); g.fill();
  g.fillStyle = 'rgba(125,135,155,0.18)';
  for (var i = 0; i < 7; i++) g.fillRect(140 + i * 42, 266, 7, 32);
  g.fillStyle = '#1a1c22';
  circle(g, 210, 284, 13); g.fill();
  circle(g, 350, 284, 13); g.fill();
  g.strokeStyle = 'rgba(210,222,245,0.55)'; g.lineWidth = 3;
  circle(g, 210, 284, 13); g.stroke();
  circle(g, 350, 284, 13); g.stroke();
  g.fillStyle = 'rgba(255,170,110,0.75)';
  circle(g, 210, 284, 5.5); g.fill();
  circle(g, 350, 284, 5.5); g.fill();
  // bumper seam
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(96, 300, 368, 5);
  g.fillStyle = 'rgba(255,255,255,0.10)';
  g.fillRect(96, 305, 368, 3);

  // ---- top specular along the shoulders
  var sg = g.createLinearGradient(0, 140, 0, 190);
  sg.addColorStop(0, 'rgba(255,255,255,0.26)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sg;
  g.beginPath();
  g.moveTo(90, 184); g.bezierCurveTo(124, 160, 146, 148, 170, 141);
  g.lineTo(392, 141); g.bezierCurveTo(416, 148, 438, 160, 472, 184);
  g.lineTo(466, 174); g.bezierCurveTo(432, 152, 410, 141, 390, 134);
  g.lineTo(172, 134); g.bezierCurveTo(152, 141, 130, 152, 96, 174);
  g.closePath(); g.fill();

  // ---- environment rim light: warm backlight on the silhouette
  g.save();
  g.globalCompositeOperation = 'lighter';
  var rim = g.createLinearGradient(0, 120, 0, 320);
  rim.addColorStop(0, 'rgba(255,196,140,0.15)');
  rim.addColorStop(0.45, 'rgba(255,150,100,0.07)');
  rim.addColorStop(1, 'rgba(255,120,80,0)');
  g.strokeStyle = rim; g.lineWidth = 5;
  g.beginPath();
  g.moveTo(62, 296); g.bezierCurveTo(44, 250, 52, 206, 86, 182);
  g.bezierCurveTo(120, 158, 142, 146, 168, 138);
  g.lineTo(392, 138);
  g.bezierCurveTo(418, 146, 440, 158, 474, 182);
  g.bezierCurveTo(508, 206, 516, 250, 498, 296);
  g.stroke();
  // wing highlight
  g.strokeStyle = 'rgba(255,205,170,0.22)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(118, 130); g.lineTo(442, 130); g.stroke();
  g.restore();

  A.car = c;
  A.carW = CW; A.carH = CH;
}

/* Car art seam: drop in a real sprite sheet without touching physics.
   D.loadCarSheet("cars/gt.png") replaces the drawn car. The renderer only
   ever reads A.car, A.carW and A.carH, so a hand-drawn car slots in here. */
D.loadCarSheet = function (url) {
  var img = new Image();
  img.onload = function () {
    var c2 = newCanvas(img.width, img.height), g2 = c2.getContext('2d');
    g2.drawImage(img, 0, 0);
    A.car = c2; A.carW = img.width; A.carH = img.height;
  };
  img.src = url;
};

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}
function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 6.2832); }

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------- skids */
var skid = [];
function recordSkid() {
  if (Math.abs(car.psi) > 0.09 && car.vx > 5) {
    var last = skid[skid.length - 1];
    if (!last || Math.abs(car.s - last.s) > 0.6) {
      skid.push({ s: car.s, x: car.x, a: clamp(Math.abs(car.psi) * 2.0, 0, 1) });
      if (skid.length > 110) skid.shift();
    }
  }
}
function drawSkids() {
  if (skid.length < 2) return;
  var tmp = { x: 0, z: 0, y: 0, h: 0, hw: 0 };
  for (var side = -1; side <= 1; side += 2) {
    ctx.beginPath();
    var started = false;
    for (var i = 0; i < skid.length; i++) {
      var p = skid[i];
      var d = p.s - camS;
      if (d < 1 || d > 90) { started = false; continue; }
      D.roadPos(p.s, p.x + side * 0.78, tmp);
      proj(tmp.x, tmp.y + 0.015, tmp.z, P0);
      if (!P0.ok) { started = false; continue; }
      if (!started) { ctx.moveTo(P0.x, P0.y); started = true; }
      else ctx.lineTo(P0.x, P0.y);
    }
    ctx.strokeStyle = 'rgba(8,6,10,0.34)';
    ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.stroke();
  }
}

/* ------------------------------------------------------------- particles */
var parts = [];
function spawnSmoke(s, x, power) {
  if (parts.length > 190) return;
  parts.push({
    s: s, x: x, y: 0.15 + Math.random() * 0.3,
    vx: (Math.random() - 0.5) * 3.2,
    vy: 0.5 + Math.random() * 1.6,
    vs: -Math.random() * 3,
    life: 0, max: 0.75 + Math.random() * 0.75,
    r: 0.22 + Math.random() * 0.30, pow: power
  });
}
function spawnSpark(s, x) {
  for (var i = 0; i < 5; i++) {
    parts.push({
      s: s, x: x, y: 0.3, spark: 1,
      vx: (Math.random() - 0.5) * 9, vy: 1 + Math.random() * 5, vs: (Math.random() - 0.3) * 12,
      life: 0, max: 0.28 + Math.random() * 0.3, r: 0.06, pow: 1
    });
  }
}
function stepParts(dt) {
  for (var i = parts.length - 1; i >= 0; i--) {
    var p = parts[i];
    p.life += dt;
    if (p.life >= p.max) { parts.splice(i, 1); continue; }
    p.s += p.vs * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy -= (p.spark ? 16 : 1.2) * dt;
    p.vx *= (1 - 1.4 * dt);
    if (p.y < 0.02 && !p.spark) { p.y = 0.02; p.vy *= -0.2; }
  }
}

/* ---------------------------------------------------------------- camera */
function updateCamera(dt) {
  camS = car.s - CAM_BACK;
  var i0 = roadIdx(camS) | 0;
  var hd = road.hd[i0];
  var nx = Math.cos(hd), nz = -Math.sin(hd);
  var cx = car.x * 0.72;
  cam.x = road.px[i0] + nx * cx;
  cam.z = road.pz[i0] + nz * cx;
  cam.y = road.el[i0] + CAM_H;
  var target = hd + car.psi * 0.20;
  if (!camInit) { cam.h = target; camInit = true; }
  cam.h += angDiff(target, cam.h) * (1 - Math.exp(-dt * 6.5));
  cam.cx = W * 0.5;
  cam.cy = H * (W > H ? 0.44 : 0.345);
  cam.focal = Math.max(Math.min(W, H) * 0.95, H * 0.50);
}

/* --------------------------------------------------------------- drawing */
function drawSky(t) {
  ctx.fillStyle = A.sky;
  ctx.fillRect(0, 0, W, H);

  // stars
  if (theme.id !== 'dawn') {
    var rnd = mulberry32(5);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (var i = 0; i < 90; i++) {
      var x = rnd() * W, y = rnd() * H * 0.34, r = rnd() * 1.6 + 0.4;
      ctx.globalAlpha = 0.12 + rnd() * 0.5;
      ctx.fillRect(x, y, r, r);
    }
    ctx.globalAlpha = 1;
  }

  // sun / moon
  var sx = theme.sun.x * W, sy = cam.cy - H * 0.062;
  var R = theme.sun.r * Math.min(W, H) * 1.6;
  var gl = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 4.2);
  gl.addColorStop(0, rgba(theme.sun.glow, 0.55));
  gl.addColorStop(0.28, rgba(theme.sun.glow, 0.20));
  gl.addColorStop(1, rgba(theme.sun.glow, 0));
  ctx.fillStyle = gl;
  ctx.fillRect(sx - R * 4.2, sy - R * 4.2, R * 8.4, R * 8.4);
  var sd = ctx.createRadialGradient(sx, sy - R * 0.15, 0, sx, sy, R);
  sd.addColorStop(0, theme.sun.col);
  sd.addColorStop(0.75, theme.sun.col);
  sd.addColorStop(1, rgba(theme.sun.glow, 0.0));
  ctx.fillStyle = sd;
  circle(ctx, sx, sy, R); ctx.fill();

  // clouds
  var co = (camS * 0.55 + cam.h * 260) % 1024;
  ctx.globalAlpha = 0.85;
  ctx.drawImage(A.clouds, -co, cam.cy - 300, 1024, 340);
  ctx.drawImage(A.clouds, 1024 - co, cam.cy - 300, 1024, 340);
  ctx.globalAlpha = 1;

  // skyline
  var so = (camS * 2.1 + cam.h * 900) % 1600;
  ctx.globalAlpha = 0.98;
  var sh2 = H * 0.135;
  ctx.drawImage(A.skyline, -so, cam.cy - sh2, 1600, sh2);
  ctx.drawImage(A.skyline, 1600 - so, cam.cy - sh2, 1600, sh2);
  ctx.globalAlpha = 1;

  // haze band on the horizon
  var hz = ctx.createLinearGradient(0, cam.cy - H * 0.11, 0, cam.cy + H * 0.05);
  hz.addColorStop(0, rgba(theme.fog, 0));
  hz.addColorStop(0.62, rgba(theme.fog, 0.55));
  hz.addColorStop(1, rgba(theme.fog, 0.92));
  ctx.fillStyle = hz;
  ctx.fillRect(0, cam.cy - H * 0.11, W, H * 0.16);
}

function drawVoid() {
  var g = ctx.createLinearGradient(0, cam.cy, 0, H);
  g.addColorStop(0, rgba(theme.fog, 0.92));
  g.addColorStop(0.10, mix(theme.fog, '#07060e', 0.72));
  g.addColorStop(0.35, mix('#0a0813', theme.fog, 0.10));
  g.addColorStop(0.72, mix('#0a0813', theme.fog, 0.30));
  g.addColorStop(1, mix('#0d0a16', theme.fog, 0.46));
  ctx.fillStyle = g;
  ctx.fillRect(0, cam.cy - 1, W, H - cam.cy + 1);

  // city lights far below
  var base = Math.floor(camS / 26) * 26;
  for (var i = 0; i < 260; i++) {
    var s = base + i * 9 + hash1(i * 1.7) * 6;
    var d = s - camS;
    if (d < 6) continue;
    var side = hash1(i * 3.1) > 0.5 ? 1 : -1;
    var x = side * (30 + hash1(i * 5.3) * 320);
    var y = -34 - hash1(i * 7.7) * 26;
    var i2 = roadIdx(s) | 0;
    var hd = road.hd[i2];
    var wx = road.px[i2] + Math.cos(hd) * x, wz = road.pz[i2] - Math.sin(hd) * x;
    proj(wx, road.el[i2] + y, wz, P0);
    if (!P0.ok) continue;
    var a = clamp(1 - d / 420, 0, 1) * 0.75;
    if (a <= 0.02) continue;
    var sz = clamp(P0.s * 0.22, 0.6, 2.4);
    ctx.fillStyle = rgba(theme.win[(hash1(i * 11.1) * 3) | 0], a * (0.4 + hash1(i) * 0.6));
    ctx.fillRect(P0.x, P0.y, sz, sz);
  }
}

function drawRoad() {
  var N = 118, ST = 2.3;
  var LX = [], LY = [], RX = [], RY = [], ZZ = [], OK = [];
  var tmp = { x: 0, z: 0, y: 0, h: 0, hw: 0 };
  var i, s;
  for (i = 0; i < N; i++) {
    s = camS + i * ST;
    D.roadPos(s, 0, tmp);
    var nx = Math.cos(tmp.h), nz = -Math.sin(tmp.h);
    var hw = tmp.hw;
    proj(tmp.x - nx * hw, tmp.y, tmp.z + nz * hw, P0);
    proj(tmp.x + nx * hw, tmp.y, tmp.z - nz * hw, P1);
    proj(tmp.x, tmp.y, tmp.z, P2);
    OK.push(P0.ok && P1.ok && P2.ok);
    LX.push(P0.x); LY.push(P0.y);
    RX.push(P1.x); RY.push(P1.y);
    ZZ.push(P2.ok ? P2.z : -1);
  }

  var f0 = 0;
  while (f0 < N && !OK[f0]) f0++;

  // --- near extension so there is no gap under the bumper
  var EXT = null;
  if (f0 < N - 2 && LY[f0] < H) {
    var dxl = LX[f0 + 1] - LX[f0], dyl = LY[f0 + 1] - LY[f0];
    var dxr = RX[f0 + 1] - RX[f0], dyr = RY[f0 + 1] - RY[f0];
    var kl = dyl !== 0 ? (H + 4 - LY[f0]) / dyl : 0, kr = dyr !== 0 ? (H + 4 - RY[f0]) / dyr : 0;
    EXT = [LX[f0] + dxl * kl, H + 4, RX[f0] + dxr * kr, H + 4];
  }

  if (QS.road === '1') {
    document.title = 'ROAD f0=' + f0 + ' LY0=' + (LY[f0] || 0).toFixed(0) + ' RY0=' + (RY[f0] || 0).toFixed(0) +
      ' H=' + H + ' ext=' + (EXT ? 'yes' : 'no') + ' ok=' + OK.slice(0, 6).join(',');
  }

  // --- surface: one polygon with a continuous gradient.
  // Per-slice flat fills used to leave a hard edge at every slice boundary.
  var yNear = EXT ? EXT[1] : (LY[f0] || H), yFar = LY[N - 1] || 0;
  var span = yNear - yFar;
  function roadTone(fogv) {
    return mix(mix(theme.road[0], theme.road[1], 0.44), theme.fog, Math.pow(fogv, 1.7) * 0.94);
  }
  function fogToT(fogv) {
    if (!(span > 0)) return clamp(fogv, 0, 1);
    var target = 60 + fogv * 230, q, hi = -1;
    for (q = f0; q < N; q++) { if (ZZ[q] >= target) { hi = q; break; } }
    if (hi < 0) return 1;
    var lo = Math.max(f0, hi - 1);
    var za = ZZ[lo], zb = ZZ[hi], f = 0;
    if (zb > za) f = clamp((target - za) / (zb - za), 0, 1);
    var yy = LY[lo] + (LY[hi] - LY[lo]) * f;
    return clamp((yNear - yy) / span, 0, 1);
  }
  var surf = ctx.createLinearGradient(0, yNear, 0, yFar);
  var sStops = [0, 0.30, 0.62, 1], prevT = -1;
  for (var si = 0; si < sStops.length; si++) {
    var tv = si === 0 ? 0 : (si === sStops.length - 1 ? 1 : fogToT(sStops[si]));
    if (tv <= prevT) tv = Math.min(0.999, prevT + 0.01);
    prevT = tv;
    surf.addColorStop(tv, roadTone(sStops[si]));
  }
  ctx.fillStyle = (QS.road === '1') ? '#ff00aa' : surf;
  ctx.beginPath();
  if (EXT) ctx.moveTo(EXT[0], EXT[1]); else ctx.moveTo(LX[f0], LY[f0]);
  for (i = f0; i < N; i++) if (OK[i]) ctx.lineTo(LX[i], LY[i]);
  for (i = N - 1; i >= f0; i--) if (OK[i]) ctx.lineTo(RX[i], RY[i]);
  if (EXT) ctx.lineTo(EXT[2], EXT[3]);
  ctx.closePath();
  ctx.fill();
  if (EXT && QS.road === '1') {
    ctx.fillStyle = '#00ff00';
    ctx.fillRect(0, H - 4, W, 4);
  }
  for (i = f0; i < N - 1; i++) {
    if (!OK[i] || !OK[i + 1]) continue;
    var z = ZZ[i];
    var fog = clamp((z - 60) / 230, 0, 1);
    // tyre wear bands
    if (z < 150) {
      ctx.fillStyle = 'rgba(0,0,0,' + (0.13 * (1 - fog)) + ')';
      for (var bd = 0; bd < 2; bd++) {
        var u0 = bd ? 0.60 : 0.28, u1 = bd ? 0.71 : 0.39;
        var ax = LX[i] + (RX[i] - LX[i]) * u0, bx2 = LX[i] + (RX[i] - LX[i]) * u1;
        var cx2 = LX[i + 1] + (RX[i + 1] - LX[i + 1]) * u1, dx2 = LX[i + 1] + (RX[i + 1] - LX[i + 1]) * u0;
        ctx.beginPath();
        ctx.moveTo(ax, LY[i]); ctx.lineTo(bx2, LY[i]);
        ctx.lineTo(cx2, LY[i + 1]); ctx.lineTo(dx2, LY[i + 1]);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  // --- lane dashes
  var dashBase = Math.floor(camS / 13) * 13;
  for (var k = 0; k < 20; k++) {
    var ds = dashBase + k * 13;
    var d0 = ds - camS;
    if (d0 < 11) continue;
    var fz = clamp((d0 - 40) / 210, 0, 1);
    if (fz >= 0.98) continue;
    var w = 0.13;
    var ta = { x: 0, z: 0, y: 0, h: 0, hw: 0 }, tb = { x: 0, z: 0, y: 0, h: 0, hw: 0 };
    D.roadPos(ds, 0, ta); D.roadPos(ds + 5.5, 0, tb);
    proj(ta.x - Math.cos(ta.h) * w, ta.y + 0.012, ta.z + Math.sin(ta.h) * w, P0);
    proj(ta.x + Math.cos(ta.h) * w, ta.y + 0.012, ta.z - Math.sin(ta.h) * w, P1);
    proj(tb.x + Math.cos(tb.h) * w, tb.y + 0.012, tb.z - Math.sin(tb.h) * w, P2);
    proj(tb.x - Math.cos(tb.h) * w, tb.y + 0.012, tb.z + Math.sin(tb.h) * w, P3);
    if (!(P0.ok && P1.ok && P2.ok && P3.ok)) continue;
    ctx.fillStyle = rgba(theme.line, 0.70 * (1 - fz));
    ctx.beginPath();
    ctx.moveTo(P0.x, P0.y); ctx.lineTo(P1.x, P1.y); ctx.lineTo(P2.x, P2.y); ctx.lineTo(P3.x, P3.y);
    ctx.closePath(); ctx.fill();
  }

  // --- rails
  for (var sideI = 0; sideI < 2; sideI++) {
    var sgn = sideI === 0 ? -1 : 1;
    for (i = 0; i < N - 1; i++) {
      if (!OK[i] || !OK[i + 1]) continue;
      var sa = camS + i * ST, sb = camS + (i + 1) * ST;
      var ra = { x: 0, z: 0, y: 0, h: 0, hw: 0 }, rb = { x: 0, z: 0, y: 0, h: 0, hw: 0 };
      D.roadPos(sa, 0, ra); D.roadPos(sb, 0, rb);
      var xa = ra.x + Math.cos(ra.h) * sgn * ra.hw, za = ra.z - Math.sin(ra.h) * sgn * ra.hw;
      var xb = rb.x + Math.cos(rb.h) * sgn * rb.hw, zb = rb.z - Math.sin(rb.h) * sgn * rb.hw;
      proj(xa, ra.y, za, P0); proj(xa, ra.y + 1.18, za, P1);
      proj(xb, rb.y + 1.18, zb, P2); proj(xb, rb.y, zb, P3);
      if (!(P0.ok && P1.ok && P2.ok && P3.ok)) continue;
      var zr = ZZ[i];
      var fog = clamp((zr - 60) / 230, 0, 1);
      ctx.fillStyle = mix('#191622', theme.fog, Math.pow(fog, 1.5) * 0.92);
      ctx.beginPath();
      ctx.moveTo(P0.x, P0.y); ctx.lineTo(P1.x, P1.y); ctx.lineTo(P2.x, P2.y); ctx.lineTo(P3.x, P3.y);
      ctx.closePath(); ctx.fill();
      var gc = sideI === 0 ? theme.rail : theme.rail2;
      var th = Math.max(1.4, P1.s * 0.055);
      ctx.fillStyle = rgba(gc, (0.9 - fog * 0.85));
      ctx.beginPath();
      ctx.moveTo(P1.x, P1.y); ctx.lineTo(P2.x, P2.y);
      ctx.lineTo(P2.x, P2.y + th); ctx.lineTo(P1.x, P1.y + th);
      ctx.closePath(); ctx.fill();
    }
  }

  // --- painted edge lines
  for (var e = 0; e < 2; e++) {
    var sg = e === 0 ? -1 : 1;
    for (i = 0; i < N - 1; i++) {
      if (!OK[i] || !OK[i + 1]) continue;
      var sA = camS + i * ST, sB = camS + (i + 1) * ST;
      var pa = { x: 0, z: 0, y: 0, h: 0, hw: 0 }, pb = { x: 0, z: 0, y: 0, h: 0, hw: 0 };
      D.roadPos(sA, 0, pa); D.roadPos(sB, 0, pb);
      var wa = pa.hw - 0.42, wb = pb.hw - 0.42;
      var x1 = pa.x + Math.cos(pa.h) * sg * (wa - 0.10), z1 = pa.z - Math.sin(pa.h) * sg * (wa - 0.10);
      var x2 = pa.x + Math.cos(pa.h) * sg * (wa + 0.10), z2 = pa.z - Math.sin(pa.h) * sg * (wa + 0.10);
      var x3 = pb.x + Math.cos(pb.h) * sg * (wb + 0.10), z3 = pb.z - Math.sin(pb.h) * sg * (wb + 0.10);
      var x4 = pb.x + Math.cos(pb.h) * sg * (wb - 0.10), z4 = pb.z - Math.sin(pb.h) * sg * (wb - 0.10);
      proj(x1, pa.y + 0.012, z1, P0); proj(x2, pa.y + 0.012, z2, P1);
      proj(x3, pb.y + 0.012, z3, P2); proj(x4, pb.y + 0.012, z4, P3);
      if (!(P0.ok && P1.ok && P2.ok && P3.ok)) continue;
      var fz2 = clamp((ZZ[i] - 50) / 220, 0, 1);
      ctx.fillStyle = rgba(theme.line, 0.55 * (1 - fz2));
      ctx.beginPath();
      ctx.moveTo(P0.x, P0.y); ctx.lineTo(P1.x, P1.y); ctx.lineTo(P2.x, P2.y); ctx.lineTo(P3.x, P3.y);
      ctx.closePath(); ctx.fill();
    }
  }

  // --- wet sheen: sky light pooling on the asphalt
  var ws = ctx.createLinearGradient(0, cam.cy, 0, H);
  ws.addColorStop(0, rgba(theme.sun.glow, 0.20));
  ws.addColorStop(0.25, rgba(theme.sun.glow, 0.055));
  ws.addColorStop(0.62, rgba(theme.rail, 0.02));
  ws.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = ws;
  ctx.beginPath();
  /* the sheen must cover the near extension too, otherwise its bottom edge
     cuts a visible horizontal step across the road just under the car */
  if (EXT) ctx.moveTo(EXT[0], EXT[1]); else ctx.moveTo(LX[f0], LY[f0]);
  for (i = f0; i < N; i++) if (OK[i]) ctx.lineTo(LX[i], LY[i]);
  for (i = N - 1; i >= f0; i--) if (OK[i]) ctx.lineTo(RX[i], RY[i]);
  if (EXT) ctx.lineTo(EXT[2], EXT[3]);
  ctx.closePath();
  ctx.fill();
}

function drawPillars() {
  var SP = 48;
  var pBase = Math.floor(camS / SP) * SP;
  for (var p = 0; p < 7; p++) {
    var ps = pBase + p * SP;
    var pd = ps - camS;
    if (pd < 3) continue;
    var ip = roadIdx(ps) | 0;
    var hwp = road.hw[ip], hdp = road.hd[ip];
    var nx = Math.cos(hdp), nz = -Math.sin(hdp);
    var fogp = clamp((pd - 25) / 180, 0, 1);
    var topY = road.el[ip];

    // deck underside beam spanning the road
    proj(road.px[ip] - nx * (hwp - 0.30), topY - 0.55, road.pz[ip] + nz * (hwp - 0.30), P2);
    proj(road.px[ip] + nx * (hwp - 0.30), topY - 0.55, road.pz[ip] - nz * (hwp - 0.30), P3);
    if (P2.ok && P3.ok) {
      var bh = Math.max(2, P2.s * 0.75);
      ctx.fillStyle = mix('#0a0812', theme.fog, fogp * 0.92);
      ctx.beginPath();
      ctx.moveTo(P2.x, P2.y); ctx.lineTo(P3.x, P3.y);
      ctx.lineTo(P3.x, P3.y + bh); ctx.lineTo(P2.x, P2.y + bh);
      ctx.closePath(); ctx.fill();
    }

    // single tapered pier under the centreline
    proj(road.px[ip], topY - 0.85, road.pz[ip], P0);
    proj(road.px[ip], topY - 60, road.pz[ip], P1);
    if (!P0.ok) continue;
    var wTop = Math.max(2.2, P0.s * 1.9);
    var wBot = wTop * 1.6;
    var yb = P1.ok ? Math.min(P1.y, H * 1.2) : H * 1.2;
    var hgt = yb - P0.y;
    if (hgt < 3) continue;
    var pg = ctx.createLinearGradient(0, P0.y, 0, P0.y + hgt * 0.85);
    pg.addColorStop(0, mix('#08060e', theme.fog, fogp * 0.55));
    pg.addColorStop(0.45, rgba(theme.fog, 0.55 * (1 - fogp * 0.6)));
    pg.addColorStop(1, rgba(theme.fog, 0));
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.moveTo(P0.x - wTop / 2, P0.y); ctx.lineTo(P0.x + wTop / 2, P0.y);
    ctx.lineTo(P0.x + wBot / 2, P0.y + hgt); ctx.lineTo(P0.x - wBot / 2, P0.y + hgt);
    ctx.closePath(); ctx.fill();
  }
}

function drawLamps() {
  var base = Math.floor(camS / 34) * 34;
  for (var k = 0; k < 9; k++) {
    var s = base + k * 34;
    var d = s - camS;
    if (d < 13) continue;
    var i0 = roadIdx(s) | 0;
    var hd = road.hd[i0], hw = road.hw[i0], el = road.el[i0];
    var side = (k % 2 === 0) ? 1 : -1;
    var px = road.px[i0] + Math.cos(hd) * side * (hw + 0.55);
    var pz = road.pz[i0] - Math.sin(hd) * side * (hw + 0.55);
    proj(px, el, pz, P0); proj(px, el + 5.7, pz, P1);
    if (!P0.ok || !P1.ok) continue;
    var fog = clamp((d - 50) / 220, 0, 1);
    var wpx = Math.max(1.5, P0.s * 0.15);
    ctx.fillStyle = mix('#100e18', theme.fog, fog * 0.92);
    ctx.fillRect(P0.x - wpx / 2, P1.y, wpx, P0.y - P1.y);
    var ax = px - Math.cos(hd) * side * 2.3, az = pz + Math.sin(hd) * side * 2.3;
    proj(ax, el + 5.55, az, P2);
    if (P2.ok) {
      ctx.strokeStyle = mix('#100e18', theme.fog, fog * 0.92);
      ctx.lineWidth = Math.max(1.2, P1.s * 0.09);
      ctx.beginPath(); ctx.moveTo(P1.x, P1.y); ctx.lineTo(P2.x, P2.y); ctx.stroke();
    }
    var gr = (P2.ok ? P2 : P1);
    var R = Math.max(3, gr.s * 1.3);
    var g2 = ctx.createRadialGradient(gr.x, gr.y, 0, gr.x, gr.y, R * 2.6);
    g2.addColorStop(0, rgba(theme.lamp, 0.9 * (1 - fog)));
    g2.addColorStop(0.3, rgba(theme.lamp, 0.28 * (1 - fog)));
    g2.addColorStop(1, rgba(theme.lamp, 0));
    ctx.fillStyle = g2;
    ctx.fillRect(gr.x - R * 2.6, gr.y - R * 2.6, R * 5.2, R * 5.2);
    if (P2.ok) {
      var pr = P2.s * 3.6;
      var g3 = ctx.createRadialGradient(P2.x, P2.y, 0, P2.x, P2.y, pr);
      g3.addColorStop(0, rgba(theme.lamp, 0.16 * (1 - fog)));
      g3.addColorStop(1, rgba(theme.lamp, 0));
      ctx.save();
      ctx.translate(P2.x, P2.y); ctx.scale(1, 0.32); ctx.translate(-P2.x, -P2.y);
      ctx.fillStyle = g3; ctx.fillRect(P2.x - pr, P2.y - pr, pr * 2, pr * 2);
      ctx.restore();
    }
  }
}

var O0={x:0,y:0,s:1,ok:false},O1={x:0,y:0,s:1,ok:false},O2={x:0,y:0,s:1,ok:false},O3={x:0,y:0,s:1,ok:false},
    O4={x:0,y:0,s:1,ok:false},O5={x:0,y:0,s:1,ok:false},O6={x:0,y:0,s:1,ok:false},O7={x:0,y:0,s:1,ok:false};
var _rpA={}, _rpB={};

function fillQuad(a,b,c,d,col){
  if(!a.ok||!b.ok||!c.ok||!d.ok) return;
  ctx.fillStyle=col;
  ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.lineTo(c.x,c.y); ctx.lineTo(d.x,d.y); ctx.closePath(); ctx.fill();
}

function drawObstacles(){
  var list=D.obstacles;
  if(!list||!list.length) return;
  for(var i=0;i<list.length;i++){
    var ob=list[i];
    var d=ob.s-camS;
    if(d<0.5||d>195) continue;
    D.roadPos(ob.s-D.OB_D*0.5, ob.x, _rpA);
    D.roadPos(ob.s+D.OB_D*0.5, ob.x, _rpB);
    var hw2=D.OB_W*0.5;
    var nAx=Math.cos(_rpA.h)*hw2, nAz=-Math.sin(_rpA.h)*hw2;
    var nBx=Math.cos(_rpB.h)*hw2, nBz=-Math.sin(_rpB.h)*hw2;
    var HH=D.OB_H;
    proj(_rpA.x-nAx,_rpA.y,_rpA.z-nAz,O0);
    proj(_rpA.x+nAx,_rpA.y,_rpA.z+nAz,O1);
    proj(_rpA.x+nAx,_rpA.y+HH,_rpA.z+nAz,O2);
    proj(_rpA.x-nAx,_rpA.y+HH,_rpA.z-nAz,O3);
    proj(_rpB.x-nBx,_rpB.y,_rpB.z-nBz,O4);
    proj(_rpB.x+nBx,_rpB.y,_rpB.z+nBz,O5);
    proj(_rpB.x+nBx,_rpB.y+HH,_rpB.z+nBz,O6);
    proj(_rpB.x-nBx,_rpB.y+HH,_rpB.z-nBz,O7);
    if(!O0.ok||!O1.ok||!O3.ok) continue;
    var fog=clamp((d-60)/210,0,1);
    var body=mix('#e2622c', theme.fog, fog*0.85);
    var dark=mix('#7a2f13', theme.fog, fog*0.85);
    var pale=mix('#f2ece2', theme.fog, fog*0.85);
    var a=clamp(1-(d-150)/45,0,1);
    if (O0.ok && O1.ok && O4.ok && O5.ok) {
      ctx.globalAlpha = 0.42 * a;
      ctx.fillStyle = 'rgba(6,4,10,0.9)';
      ctx.beginPath();
      ctx.moveTo(O0.x, O0.y); ctx.lineTo(O1.x, O1.y); ctx.lineTo(O5.x, O5.y); ctx.lineTo(O4.x, O4.y);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha=a;
    fillQuad(O4,O5,O6,O7,dark);
    fillQuad(O3,O2,O6,O7,dark);
    fillQuad(O0,O4,O7,O3,dark);
    fillQuad(O1,O2,O6,O5,dark);
    fillQuad(O0,O1,O2,O3,body);
    var bands=[[0.14,0.28],[0.40,0.54],[0.66,0.80]];
    for(var b=0;b<bands.length;b++){
      var u0=bands[b][0], u1=bands[b][1];
      var bx0=O0.x+(O1.x-O0.x)*u0, by0=O0.y+(O1.y-O0.y)*u0;
      var bx1=O0.x+(O1.x-O0.x)*u1, by1=O0.y+(O1.y-O0.y)*u1;
      var tx0=O3.x+(O2.x-O3.x)*u0, ty0=O3.y+(O2.y-O3.y)*u0;
      var tx1=O3.x+(O2.x-O3.x)*u1, ty1=O3.y+(O2.y-O3.y)*u1;
      ctx.fillStyle=pale;
      ctx.beginPath(); ctx.moveTo(bx0,by0); ctx.lineTo(bx1,by1); ctx.lineTo(tx1,ty1); ctx.lineTo(tx0,ty0); ctx.closePath(); ctx.fill();
    }
    var mx=(O3.x+O2.x+O6.x+O7.x)/4, my=(O3.y+O2.y+O6.y+O7.y)/4;
    var rr=Math.max(1.2,O0.s*0.045);
    ctx.fillStyle=rgba(theme.lamp,0.95*(1-fog));
    ctx.beginPath(); ctx.arc(mx,my-rr*0.8,rr,0,6.2832); ctx.fill();
    ctx.globalAlpha=1;
  }
}

function drawCoins(t) {
  var list = D.coins;
  for (var i = 0; i < list.length; i++) {
    var c = list[i];
    if (c.got) continue;
    var d = c.s - camS;
    if (d < 7 || d > 150) continue;
    var i0 = roadIdx(c.s) | 0;
    var hd = road.hd[i0];
    var wx = road.px[i0] + Math.cos(hd) * c.x, wz = road.pz[i0] - Math.sin(hd) * c.x;
    proj(wx, road.el[i0] + 1.1 + Math.sin(t * 3 + c.i) * 0.12, wz, P0);
    if (!P0.ok) continue;
    var r = Math.min(P0.s * 0.62, 46);
    if (r < 1) continue;
    var a = clamp(1 - (d - 90) / 60, 0, 1);
    var spin = Math.abs(Math.cos(t * 2.6 + c.i * 0.7));
    var g = ctx.createRadialGradient(P0.x, P0.y, 0, P0.x, P0.y, r * 2.6);
    g.addColorStop(0, 'rgba(255,225,150,' + 0.55 * a + ')');
    g.addColorStop(0.5, 'rgba(255,190,80,' + 0.18 * a + ')');
    g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g;
    circle(ctx, P0.x, P0.y, r * 2.6); ctx.fill();
    ctx.fillStyle = 'rgba(255,235,170,' + a + ')';
    ctx.beginPath(); ctx.ellipse(P0.x, P0.y, Math.max(1, r * (0.25 + spin * 0.75)), r, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,235,' + a * 0.9 + ')';
    ctx.beginPath(); ctx.ellipse(P0.x - r * 0.2, P0.y - r * 0.2, Math.max(0.6, r * 0.18 * spin), r * 0.42, 0, 0, 6.2832); ctx.fill();
  }
}


/* ------------------------------------------------------- 3D car (mesh) */
var C3 = { fx: 1, fz: 0, lx0: 0, lz0: 1, ox: 0, oz: 0, oy: 0 };
var V0 = { x: 0, y: 0, z: 0, s: 1, ok: false };
var V1 = { x: 0, y: 0, z: 0, s: 1, ok: false };
var V2 = { x: 0, y: 0, z: 0, s: 1, ok: false };
var V3 = { x: 0, y: 0, z: 0, s: 1, ok: false };

function c3setup() {
  var i0 = roadIdx(car.s) | 0;
  var hd = road.hd[i0];
  var nx = Math.cos(hd), nz = -Math.sin(hd);
  C3.ox = road.px[i0] + nx * car.x;
  C3.oz = road.pz[i0] - nz * car.x;
  C3.oy = road.el[i0];
  var i1 = Math.min(road.n - 2, i0 + 1);
  var fx = road.px[i1 + 1] - road.px[i1], fz = road.pz[i1 + 1] - road.pz[i1];
  var fl = Math.sqrt(fx * fx + fz * fz) || 1;
  fx /= fl; fz /= fl;
  var cf = Math.cos(car.psi), sf = Math.sin(car.psi);
  var rfx = fx * cf - fz * sf, rfz = fx * sf + fz * cf;
  C3.fx = rfx; C3.fz = rfz;
  C3.lx0 = -rfz; C3.lz0 = rfx;
}
function c3p(lx, ly, lz, o) {
  return proj(C3.ox + C3.lx0 * lx + C3.fx * lz, C3.oy + ly, C3.oz + C3.lz0 * lx + C3.fz * lz, o);
}
function c3quad(a, b, c, d, col) {
  if (!(c3p(a[0], a[1], a[2], V0).ok && c3p(b[0], b[1], b[2], V1).ok && c3p(c[0], c[1], c[2], V2).ok && c3p(d[0], d[1], d[2], V3).ok)) return;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(V0.x, V0.y); ctx.lineTo(V1.x, V1.y); ctx.lineTo(V2.x, V2.y); ctx.lineTo(V3.x, V3.y);
  ctx.closePath(); ctx.fill();
}
function drawCar3D() {
  c3setup();
  var th = theme.car;
  var TOP = '#39404f', SIDE = '#232833', REAR = '#282d38', DARK = '#0e1118', GLASS = '#141f2e';
  var W = 1.05, Y0 = 0.30, YD = 0.76, ZR = -2.20, ZF = 2.15;
  var CW = 0.72, YT = 1.06, ZC = -1.05, ZCF = 0.55;

  // ground shadow
  c3p(0, 0.02, -0.2, V0);
  if (V0.ok) {
    var sw = V0.s * 2.5;
    var sg = ctx.createRadialGradient(V0.x, V0.y, 0, V0.x, V0.y, sw);
    sg.addColorStop(0, 'rgba(0,0,0,0.80)');
    sg.addColorStop(0.55, 'rgba(0,0,0,0.40)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.save(); ctx.translate(V0.x, V0.y); ctx.scale(1, 0.32);
    ctx.beginPath(); ctx.arc(0, 0, sw, 0, 6.2832); ctx.fill(); ctx.restore();
  }

  // rear wheels, just proud of the flanks
  for (var sg2 = -1; sg2 <= 1; sg2 += 2) {
    c3quad([sg2 * 1.09, 0.02, -1.98], [sg2 * 1.09, 0.64, -1.98], [sg2 * 1.09, 0.64, -1.22], [sg2 * 1.09, 0.02, -1.22], '#08090d');
    c3p(sg2 * 1.02, 0.33, -1.60, V0);
    if (V0.ok) {
      var rr0 = V0.s * 0.27;
      ctx.fillStyle = '#12151c';
      ctx.beginPath(); ctx.arc(V0.x, V0.y, rr0, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(180,196,225,0.42)'; ctx.lineWidth = Math.max(1, rr0 * 0.18);
      ctx.beginPath(); ctx.arc(V0.x, V0.y, rr0 * 0.86, 0, 6.2832); ctx.stroke();
    }
  }

  // flanks
  c3quad([-W, Y0, ZF], [-W, Y0, ZR], [-W, YD, ZR], [-W, YD, ZF], SIDE);
  c3quad([W, Y0, ZR], [W, Y0, ZF], [W, YD, ZF], [W, YD, ZR], SIDE);
  // shoulder highlight along the top of each flank


  // deck
  c3quad([-W, YD, ZR], [W, YD, ZR], [W, YD, -1.62], [-W, YD, -1.62], TOP);
  // cabin sides
  c3quad([-CW, YT, ZC], [-CW, YT, ZCF], [-W, YD, ZCF + 0.15], [-W, YD, ZC], DARK);
  c3quad([CW, YT, ZC], [W, YD, ZC], [W, YD, ZCF + 0.15], [CW, YT, ZCF], DARK);
  // roof
  c3quad([-CW, YT, ZC], [CW, YT, ZC], [CW, YT, ZCF], [-CW, YT, ZCF], '#232833');
  // rear glass
  c3quad([-CW, YT, ZC], [CW, YT, ZC], [0.95, YD, -1.62], [-0.95, YD, -1.62], GLASS);

  // rear fascia
  c3quad([-W, Y0, ZR], [-W, YD, ZR], [W, YD, ZR], [W, Y0, ZR], REAR);
  // bumper
  c3quad([-0.99, 0.14, ZR - 0.03], [-0.99, 0.48, ZR - 0.03], [0.99, 0.48, ZR - 0.03], [0.99, 0.14, ZR - 0.03], DARK);
  // diffuser fins
  for (var f = -3; f <= 3; f++) {
    c3quad([f * 0.22 - 0.03, 0.14, ZR - 0.05], [f * 0.22 - 0.03, 0.34, ZR - 0.05], [f * 0.22 + 0.03, 0.34, ZR - 0.05], [f * 0.22 + 0.03, 0.14, ZR - 0.05], '#1a1e26');
  }

  // wing
  c3quad([-0.98, 0.94, -2.02], [0.98, 0.94, -2.02], [0.98, 0.94, -1.82], [-0.98, 0.94, -1.82], '#20252f');
  c3quad([-0.98, 0.86, -2.02], [-0.98, 0.94, -2.02], [0.98, 0.94, -2.02], [0.98, 0.86, -2.02], '#2d333f');

  // tail light bar
  if (c3p(-0.80, 0.56, ZR - 0.06, V0).ok && c3p(0.80, 0.56, ZR - 0.06, V1).ok && c3p(0.80, 0.68, ZR - 0.06, V2).ok && c3p(-0.80, 0.68, ZR - 0.06, V3).ok) {
    ctx.save();
    ctx.shadowColor = th.accent; ctx.shadowBlur = Math.max(8, V0.s * 0.55);
    var lg = ctx.createLinearGradient(V0.x, 0, V1.x, 0);
    lg.addColorStop(0, th.accent); lg.addColorStop(0.5, '#fff2e8'); lg.addColorStop(1, th.accent);
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(V0.x, V0.y); ctx.lineTo(V1.x, V1.y); ctx.lineTo(V2.x, V2.y); ctx.lineTo(V3.x, V3.y);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // exhausts
  for (var e = -1; e <= 1; e += 2) {
    c3p(e * 0.44, 0.30, ZR - 0.07, V0);
    if (V0.ok) {
      var rr = Math.max(2, V0.s * 0.075);
      ctx.fillStyle = '#0a0c11';
      ctx.beginPath(); ctx.arc(V0.x, V0.y, rr, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(205,218,240,0.55)'; ctx.lineWidth = Math.max(1, rr * 0.28);
      ctx.beginPath(); ctx.arc(V0.x, V0.y, rr * 0.92, 0, 6.2832); ctx.stroke();
    }
  }
}

function drawCar() {
  if (QS.car3d === '1') { drawCar3D(); return; }
  var i0 = roadIdx(car.s) | 0;
  var hd = road.hd[i0];
  var nx = Math.cos(hd), nz = -Math.sin(hd);
  var wx = road.px[i0] + nx * car.x, wz = road.pz[i0] - nz * car.x;
  var wy = road.el[i0];
  proj(wx, wy + 0.55, wz, P0);
  if (!P0.ok) return;
  var scale = P0.s;   // px per metre at the car
  var carW = 2.05 * scale;
  var spriteW = carW * 1.45;   // sprite canvas includes body margins
  var rot = -car.psi * 0.92;
  var tilt = car.roll * 0.55;

  // shadow
  ctx.save();
  ctx.translate(P0.x, P0.y + 0.26 * scale);
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(0, 0, carW * 0.62, carW * 0.16, 0, 0, 6.2832); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.72)';
  ctx.beginPath(); ctx.ellipse(0, 0, carW * 0.47, carW * 0.062, 0, 0, 6.2832); ctx.fill();
  ctx.restore();

  // wet reflection
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.translate(P0.x, P0.y + 0.6 * scale);
  ctx.rotate(rot);
  ctx.scale(0.86, -0.40);
  ctx.drawImage(A.car, -spriteW / 2, -spriteW * (A.carH / A.carW) + 0, spriteW, spriteW * (A.carH / A.carW));
  ctx.restore();

  // body
  ctx.save();
  ctx.translate(P0.x, P0.y + 0.35 * scale);
  ctx.rotate(rot);
  ctx.transform(1, tilt, 0, 1, 0, 0);
  var dw = spriteW, dh = spriteW * (A.carH / A.carW);
  ctx.drawImage(A.car, -dw / 2, -dh + dw * 0.06, dw, dh);
  ctx.restore();

  // tail glow
  var gg = ctx.createRadialGradient(P0.x, P0.y + 0.5 * scale, 0, P0.x, P0.y + 0.5 * scale, carW * 1.5);
  gg.addColorStop(0, rgba(theme.car.accent, 0.20));
  gg.addColorStop(1, rgba(theme.car.accent, 0));
  ctx.fillStyle = gg;
  ctx.fillRect(P0.x - carW * 1.5, P0.y - carW, carW * 3, carW * 3);
}

function drawParts() {
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i];
    var i0 = roadIdx(p.s) | 0;
    var hd = road.hd[i0];
    var wx = road.px[i0] + Math.cos(hd) * p.x, wz = road.pz[i0] - Math.sin(hd) * p.x;
    proj(wx, road.el[i0] + p.y, wz, P0);
    if (!P0.ok) continue;
    var k = p.life / p.max;
    if (p.spark) {
      ctx.fillStyle = 'rgba(255,220,160,' + (1 - k) + ')';
      var sz = Math.max(1, P0.s * 0.05);
      ctx.fillRect(P0.x, P0.y, sz * 2.4, sz * 2.4);
    } else {
      var r = P0.s * p.r * (0.7 + k * 2.4);
      ctx.globalAlpha = (1 - k) * 0.30 * p.pow;
      ctx.drawImage(A.smoke, P0.x - r, P0.y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    }
  }
}

function drawSpeedLines(t) {
  var v = car.vx;
  var k = clamp((v - 18) / 26, 0, 1);
  if (k <= 0.02) return;
  var cxp = cam.cx, cyp = cam.cy + H * 0.1;
  ctx.strokeStyle = 'rgba(255,255,255,' + (0.20 * k) + ')';
  ctx.lineWidth = 2.2;
  for (var i = 0; i < 26; i++) {
    var a = hash1(i * 2.3) * 6.2832 + t * 0.6;
    var r0 = (0.30 + hash1(i * 5.1) * 0.55) * Math.max(W, H) * 0.55;
    var len = 60 + hash1(i * 7.7) * 160 * k;
    var x0 = cxp + Math.cos(a) * r0, y0 = cyp + Math.sin(a) * r0 * 1.4;
    var x1 = cxp + Math.cos(a) * (r0 + len), y1 = cyp + Math.sin(a) * (r0 + len) * 1.4;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
}

/* ------------------------------------------------------------------- HUD */
function drawHUD() {
  if (!run.alive) { drawCrash(); return; }
  var S = Math.min(W, H);
  var pad = Math.round(S * 0.055);
  var padL = pad + SAFE.l, padR = pad + SAFE.r;
  var topY = pad + SAFE.t + Math.round(S * 0.012);
  ctx.save();
  ctx.textBaseline = 'top';

  // distance
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.font = '600 ' + Math.round(S * 0.026) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText('DISTANCE', padL, topY);
  ctx.fillStyle = theme.hud;
  ctx.font = '700 ' + Math.round(S * 0.062) + 'px system-ui, -apple-system, sans-serif';
  var dist = Math.floor(car.dist);
  ctx.fillText(dist.toLocaleString('en-US').replace(/,/g, ' ') + ' m', padL, topY + S * 0.032);

  // coins
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.font = '600 ' + Math.round(S * 0.026) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText('COINS', W - padR, topY);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 ' + Math.round(S * 0.062) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(run.coins), W - padR, topY + S * 0.032);

  // speed
  ctx.textAlign = 'left';
  var spY = H - pad - SAFE.b - S * 0.112;
  ctx.fillStyle = theme.hud;
  ctx.font = '800 ' + Math.round(S * 0.115) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(Math.round(car.speedKmh)), padL, spY);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '600 ' + Math.round(S * 0.026) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText('KM/H', padL, spY - S * 0.030);

  // drift meter
  if (run.combo > 1.02) {
    var mw = Math.min(W * 0.36, S * 0.62), mh = Math.max(4, S * 0.012);
    var mx = W * 0.5 - mw / 2, my = H - pad - SAFE.b - mh - W * 0.02;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(ctx, mx, my, mw, mh, mh / 2); ctx.fill();
    var f = clamp((run.combo - 1) / 8.9, 0, 1);
    var g = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    g.addColorStop(0, theme.rail);
    g.addColorStop(1, theme.rail2);
    ctx.fillStyle = g;
    roundRect(ctx, mx, my, mw * f, mh, mh / 2); ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '800 ' + Math.round(S * 0.05) + 'px system-ui, -apple-system, sans-serif';
    ctx.fillText('x' + run.combo.toFixed(1), W * 0.5, my - S * 0.062);
  }
  ctx.restore();
}

function drawCrash() {
  var k = clamp(run.crashT / 0.3, 0, 1);
  ctx.save();
  ctx.fillStyle = 'rgba(6,4,10,' + (0.55 * k) + ')';
  ctx.fillRect(0, 0, W, H);
  var cw = Math.min(W * 0.78, 620), ch = cw * 0.88;
  var cx0 = (W - cw) / 2, cy0 = H * 0.33;
  ctx.globalAlpha = k;
  ctx.fillStyle = 'rgba(18,14,26,0.93)';
  roundRect(ctx, cx0, cy0, cw, ch, 26); ctx.fill();
  ctx.strokeStyle = rgba(theme.rail, 0.45); ctx.lineWidth = 2;
  roundRect(ctx, cx0, cy0, cw, ch, 26); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillStyle = '#ff8a6a';
  ctx.font = '800 ' + Math.round(cw * 0.105) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText('RUN OVER', W / 2, cy0 + cw * 0.08);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = '600 ' + Math.round(cw * 0.042) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText(run.crashKind === 'obstacle' ? 'you hit a barrier' : 'you hit the rail', W / 2, cy0 + cw * 0.225);
  ctx.fillStyle = theme.hud;
  ctx.font = '800 ' + Math.round(cw * 0.145) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText(Math.floor(car.dist).toLocaleString('en-US').replace(/,/g, ' ') + ' m', W / 2, cy0 + cw * 0.32);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 ' + Math.round(cw * 0.068) + 'px system-ui, -apple-system, sans-serif';
  ctx.fillText(run.coins + ' coins', W / 2, cy0 + cw * 0.53);
  if (run.crashT > 0.45) {
    var pulse = 0.5 + 0.5 * Math.sin(tGlobal * 4.2);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.42 + 0.4 * pulse) + ')';
    ctx.font = '700 ' + Math.round(cw * 0.05) + 'px system-ui, -apple-system, sans-serif';
    ctx.fillText('tap to run again', W / 2, cy0 + ch - cw * 0.14);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ loop */
var last = 0, acc = 0, FIXED = 1 / 120, tGlobal = 0, FROZEN = false;

var perf = { t: 0, n: 0, avg: 16.7, drops: 0 };
/* dev: pin the render scale and skip the adaptive step (capture on slow hosts) */
var DPRLOCK = QS.dpr ? Math.max(0.5, Math.min(parseFloat(QS.dpr) || 0, 3)) : 0;
if (DPRLOCK) DPRCAP = DPRLOCK;
function frame(now) {
  if (!last) last = now;
  var raw = (now - last) / 1000;
  var dt = Math.min(0.05, raw);
  last = now;
  // adaptive resolution: if the handset cannot hold the frame, render fewer pixels
  perf.t += raw; perf.n++;
  if (!DPRLOCK && perf.n >= 45) {
    perf.avg = perf.t / perf.n * 1000; perf.t = 0; perf.n = 0;
    if (perf.avg > 23 && DPRCAP > 1.25) { DPRCAP = Math.max(1.25, DPRCAP - 0.35); perf.drops++; resize(); }
    else if (perf.avg < 13 && perf.drops > 0 && DPRCAP < 2) { DPRCAP = Math.min(2, DPRCAP + 0.25); perf.drops--; resize(); }
  }
  if (!CAP && !SIM && !FROZEN) {
    if (!run.alive) {
      run.crashT += dt; acc = 0;
      if (!run.banked && D.shell) { run.banked = true; D.shell.addCoins(run.coins); D.shell.setBest(car.dist); }
    }
    else {
      acc += dt;
      while (acc >= FIXED) {
        if (run.state === 'menu') {
          input.held = false;
          if (car.vx < 22) car.vx = 22;
          car.x += (0 - car.x) * Math.min(1, FIXED * 3.0);
        }
        simStep(FIXED);
        acc -= FIXED;
      }
    }
  }
  render(tGlobal);
  tGlobal += dt;
  requestAnimationFrame(frame);
}

function simStep(dt) {
  D.stepPhysics(dt);
  if (!run.alive && !run.crashSfx) { run.crashSfx = 1; if (window.DLA) DLA.crash(true); }
  if (window.DLA && DLA.ready) DLA.update(dt, car.speedKmh, car.slip, input.held, run.alive);
  recordSkid();
  stepParts(dt);
  // effects
  if (car.slip > 0.14 && car.vx > 10) {
    var rate = (car.slip - 0.14) * 26 * dt * 60;
    if (Math.random() < rate * 0.5) spawnSmoke(car.s - 1.4, car.x + (Math.random() - 0.5) * 1.2, 0.9);
  }
  if (car.scrape > 0.4 && Math.random() < 0.5) spawnSpark(car.s + 0.5, car.x + Math.sign(car.x) * 0.9);
  // coins
  for (var i = 0; i < D.coins.length; i++) {
    var c = D.coins[i];
    if (c.got) continue;
    if (Math.abs(c.s - car.s) < 2.2 && Math.abs(c.x - car.x) < 1.5) {
      c.got = true; run.coins++; run.combo = Math.min(9.9, run.combo + 0.15);
      if (window.DLA) DLA.coin();
    }
  }
}

function render(t) {
  updateCamera(CAP ? 1 : 1 / 60);
  drawSky(t);
  drawVoid();
  if (QS.nopil !== '1') drawPillars();
  drawRoad();
  drawSkids();
  drawLamps();
  if (!NOOBS) drawObstacles();
  drawCoins(t);
  drawCar();
  drawParts();
  drawSpeedLines(t);
  // grade
  ctx.globalAlpha = 0.55;
  ctx.drawImage(A.vig, 0, 0, W, H);
  ctx.globalAlpha = 0.5;
  var gx = (t * 37) % 128, gy = (t * 61) % 128;
  ctx.drawImage(A.grain, -gx, -gy, W + 128, H + 128);
  ctx.globalAlpha = 1;
  if (run.state === 'menu') D.drawMenu(ctx, W, H, t);
  else if (run.state === 'garage') D.drawGarage(ctx, W, H);
  else drawHUD();

  if (QS.fps === '1') {
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(8, H * 0.52, 190, 34);
    ctx.fillStyle = '#9fe8a0';
    ctx.font = '700 17px ui-monospace, Menlo, monospace';
    ctx.fillText((1000 / Math.max(1, perf.avg)).toFixed(0) + ' fps  dpr ' + DPR.toFixed(2), 14, H * 0.52 + 8);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ init */
function readSafe() {
  try {
    var cs = getComputedStyle(document.documentElement);
    SAFE.t = parseFloat(cs.getPropertyValue('--sat')) || 0;
    SAFE.b = parseFloat(cs.getPropertyValue('--sab')) || 0;
    SAFE.l = parseFloat(cs.getPropertyValue('--sal')) || 0;
    SAFE.r = parseFloat(cs.getPropertyValue('--sar')) || 0;
  } catch (e) {}
}
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, DPRCAP);
  readSafe();
  W = window.innerWidth || canvas.clientWidth;
  H = window.innerHeight || canvas.clientHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  buildSky();
  if (FROZEN) render(tGlobal);
}

function applyTheme(i) {
  theme = THEMES[i % THEMES.length];
  run.theme = i % THEMES.length;
  buildSky(); buildClouds(); buildSkyline(); buildCarSprite();
}

function startRun() {
  restartRun();
  run.state = 'play';
}

function restartRun() {
  skid.length = 0; parts.length = 0; camInit = false;
  D.resetRun(1); D.resetCoins(); D.resetObstacles();
  run.crashSfx = 0;
  if (window.DLA) DLA.ui();
}

D.rebuildCar = buildCarSprite;

function boot() {
  resize();
  applyTheme(parseInt(QS.theme || '0', 10) || 0);
  buildSmoke(); buildVignette(); buildGrain();
  D.resetRun(1); D.resetCoins(); D.resetObstacles();
  if (D.shell) { D.shell.load(); run.state = 'menu'; }
  if (QS.state) run.state = QS.state;
  window.addEventListener('resize', function () { resize(); });
  window.addEventListener('orientationchange', function () { setTimeout(resize, 220); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { resize(); });
  setTimeout(resize, 240);
  setTimeout(resize, 900);
  var down = function (e) {
    if (e && e.cancelable) e.preventDefault();
    var px = (e && e.clientX) || 0, py = (e && e.clientY) || 0;
    if (window.DLA) DLA.init();
    if (run.state === 'menu' && D._menuHit) {
      if (D._menuHit.mute && D.hit(D._menuHit.mute, px, py)) { if (window.DLA) DLA.toggle(); return; }
      if (D.hit(D._menuHit.play, px, py)) { startRun(); return; }
      if (D.hit(D._menuHit.garage, px, py)) { if (window.DLA) DLA.ui(); run.state = 'garage'; return; }
      return;
    }
    if (run.state === 'garage' && D._garageHit) {
      for (var i = 0; i < D._garageHit.rows.length; i++) {
        if (D.hit(D._garageHit.rows[i], px, py)) {
          if (!D.shell.owns(i)) D.shell.buy(i); else D.shell.select(i);
          return;
        }
      }
      if (D.hit(D._garageHit.back, px, py)) { if (window.DLA) DLA.ui(); run.state = 'menu'; return; }
      return;
    }
    if (!run.alive) { if (run.crashT > 0.45) restartRun(); return; }
    input.held = true;
  };
  var up = function (e) {
    if (e && e.cancelable) e.preventDefault();
    input.held = false;
  };
  canvas.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  window.addEventListener('keydown', function (e) { if (e.code === 'Space' || e.code === 'ArrowRight' || e.code === 'ArrowUp') { input.held = true; e.preventDefault(); } });
  window.addEventListener('keyup', function (e) { if (e.code === 'Space' || e.code === 'ArrowRight' || e.code === 'ArrowUp') { input.held = false; } });

  var bootEl = document.getElementById('boot');
  if (bootEl) setTimeout(function () { bootEl.className = 'gone'; }, 120);

  if (CAP) { capture(); return; }
  if (SIM) { sim(); return; }
  if (QS.feas === '1') { feas(); return; }
  if (QS.tst === 'obs') { tstObs(); return; }
  if (QS.audio === '1') {
    if (window.DLA) DLA.init();
    document.title = 'AUD ready=' + (window.DLA && DLA.ready) + ' ctx=' + (window.DLA && DLA.ctx && DLA.ctx.state) + ' muted=' + (window.DLA && DLA.muted);
    return;
  }
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------- collision test */
function tstObs() {
  var out = [];
  [0, 1].forEach(function (which) {
    D.resetRun(1); D.resetCoins(); D.resetObstacles();
    var ob = D.obstacles[which === 0 ? 0 : 1];
    car.s = ob.s - 8; car.x = ob.x; car.vx = 32; car.dist = 0;
    var i0 = roadIdx(car.s) | 0;
    car.th = road.hd[i0]; car.thv = road.hd[i0]; car.omega = 0;
    run.t = 5;
    for (var i = 0; i < 240 && run.alive; i++) { input.held = false; simStep(1 / 120); }
    out.push('ob' + which + ' s=' + ob.s.toFixed(0) + ' x=' + ob.x.toFixed(1) + ' alive=' + run.alive + ' kind=' + run.crashKind + ' v=' + (car.vx * 3.6).toFixed(0));
  });
  // and a clean pass down the centre line
  D.resetRun(1); D.resetCoins(); D.resetObstacles();
  car.vx = 32; run.t = 5;
  var hit = 0;
  for (var k = 0; k < 120 * 20 && run.alive; k++) { input.held = false; simStep(1 / 120); if (run.hits) hit++; }
  out.push('centre alive=' + run.alive + ' dist=' + car.dist.toFixed(0) + ' hits=' + run.hits);
  document.title = 'TST ' + out.join(' | ');
}

/* ------------------------------------------------------------ feasibility */
function feas() {
  // 1. smallest free gap across the first 60 clusters
  var minGap = 99, atS = 0;
  var groups = {};
  for (var i = 0; i < D.obstacles.length; i++) {
    var ob = D.obstacles[i];
    if (ob.s > 6000) break;
    var key = Math.round(ob.s);
    (groups[key] = groups[key] || []).push(ob);
  }
  for (var k in groups) {
    var g = groups[k], s0 = parseFloat(k);
    var hw = D.halfWidthAt(s0);
    var lo = -hw + 0.95, hi = hw - 0.95;
    var iv = g.map(function (o) { return [o.x - D.OB_W * 0.5, o.x + D.OB_W * 0.5]; });
    iv.sort(function (a, b) { return a[0] - b[0]; });
    var cur = lo, best = -1;
    for (var j = 0; j < iv.length; j++) {
      best = Math.max(best, Math.min(iv[j][0], hi) - cur);
      cur = Math.max(cur, iv[j][1]);
    }
    best = Math.max(best, hi - cur);
    if (best < minGap) { minGap = best; atS = s0; }
  }
  // 2. can the car move laterally both ways from the centre line?
  var probe = [];
  [true, false].forEach(function (held) {
    D.resetRun(1); D.resetCoins(); D.resetObstacles();
    var xs = [];
    for (var i = 0; i < 120 * 6; i++) { input.held = held; simStep(1 / 120); if (i % 240 === 0) xs.push(+car.x.toFixed(2)); }
    probe.push((held ? 'H' : 'R') + ':' + xs.join('/'));
  });
  document.title = 'FEAS minGap=' + minGap.toFixed(2) + 'm at=' + atS + ' | ' + probe.join(' | ');
}

/* --------------------------------------------------------------- capture */
function capture() {
  var want = parseFloat(QS.t || '0');
  var need = QS.cond || 'drift';
  var dt = 1 / 120, t = 0, found = false;
  var startT = parseFloat(QS.start || '0');
  D.resetRun(1); D.resetCoins(); D.resetObstacles();
  var jump = parseFloat(QS.jump || '0');
  if (jump > 0) {
    for (var j = 0; j < 120 * 300 && car.s < jump; j++) {
      var jt = obsTargetX(car.s);
      if ((car.x - jt) * input.dir < -1.0) input.held = true;
      else if ((car.x - jt) * input.dir > 1.0) input.held = false;
      simStep(1 / 120);
    }
  }
  for (var i = 0; i < 120 * 400 && QS.freeze !== '1'; i++) {
    // simple driver: hold when the car is outside the line on the curve side
    var band = parseFloat(QS.band || '1.0');
    var tg2 = obsTargetX(car.s);
    if ((car.x - tg2) * input.dir < -band) input.held = true;
    else if ((car.x - tg2) * input.dir > band) input.held = false;
    simStep(dt);
    t += dt;
    if (t < startT) continue;
    if (need === 'drift' && car.slip > 0.34 && car.vx > 26 && Math.abs(car.x) < 1.1 && Math.abs(D.kappaAt(car.s + 16)) > 0.0058) { found = true; }
    if (need === 'straight' && car.slip < 0.05 && car.vx > 30) { found = true; }
    if (found) break;
  }
  input.held = true;
  if (QS.crash === '1') { run.alive = false; run.crashT = 1.0; } else { run.alive = true; run.crashT = 0; }
  render(t);
  FROZEN = true;
  tGlobal = t;
  var dbg = [];
  for (var q = 0; q < 8; q++) {
    var qs = camS + q * 2.4, qi = roadIdx(qs) | 0;
    proj(road.px[qi], road.el[qi], road.pz[qi], P0);
    dbg.push(q + ':' + (P0.ok ? (P0.z.toFixed(1) + '/' + P0.y.toFixed(0)) : 'x'));
  }
  document.title = dbg.join(' ') + ' camS=' + camS.toFixed(1) + ' carS=' + car.s.toFixed(1) + ' camh=' + cam.h.toFixed(2) + ' cy=' + cam.cy.toFixed(0) + ' f=' + cam.focal.toFixed(0);
  requestAnimationFrame(frame);
  document.title = 'CAP ' + (found ? 'ok' : 'miss') + ' | ' + (window.__rd||'') + ' | ZZ ' + window.__zz + ' | camS=' + camS.toFixed(1) + ' carS=' + car.s.toFixed(1) + ' camh=' + cam.h.toFixed(2) + ' cy=' + cam.cy.toFixed(0) + ' f=' + cam.focal.toFixed(0);
}


/* ------------------------------------------------------- sim gap seeking */
function obsTargetX(s) {
  var hw = D.halfWidthAt(s + 24);
  var lo = -hw + 1.10, hi = hw - 1.10;
  var blocks = [];
  for (var i = 0; i < D.obstacles.length; i++) {
    var ob = D.obstacles[i];
    if (ob.s < s + 4 || ob.s > s + 52) continue;
    blocks.push([ob.x - D.OB_W * 0.5 - 1.18, ob.x + D.OB_W * 0.5 + 1.18]);
  }
  if (!blocks.length) return 0;
  blocks.sort(function (a, b) { return a[0] - b[0]; });
  var bestC = 0, bestW = -1, cur = lo;
  for (var b = 0; b < blocks.length; b++) {
    var gs = cur, ge = Math.min(blocks[b][0], hi);
    if (ge - gs > bestW) { bestW = ge - gs; bestC = (gs + ge) / 2; }
    cur = Math.max(cur, blocks[b][1]);
  }
  if (hi - cur > bestW) { bestW = hi - cur; bestC = (cur + hi) / 2; }
  return clamp(bestC, lo, hi);
}

function coinTargetX(s) {
  for (var i = 0; i < D.coins.length; i++) {
    var c = D.coins[i];
    if (c.got || c.s < s + 6) continue;
    if (c.s > s + 40) break;
    return c.x;
  }
  return 0;
}
function nearObstacle(s) {
  for (var i = 0; i < D.obstacles.length; i++) {
    var ob = D.obstacles[i];
    if (ob.s < s + 4) continue;
    return ob.s - s < 55;
  }
  return false;
}

/* ------------------------------------------------------------------- sim */
function sim() {
  var dt = 1 / 120, secs = parseFloat(QS.secs || '60'), hits0 = 0, maxSlip = 0, sum = 0, n = 0;
  var band = parseFloat(QS.band || '1.0');
  D.resetRun(1); D.resetCoins(); D.resetObstacles();
  var drift = QS.sim === '2';
  for (var i = 0; i < secs * 120; i++) {
    var tg = drift ? (nearObstacle(car.s) ? obsTargetX(car.s) : coinTargetX(car.s)) : obsTargetX(car.s);
    var u = (car.x - tg) * input.dir;
    if (u < -band) input.held = true;
    else if (u > band * 0.25) input.held = false;
    simStep(dt);
    if (!run.alive) break;
    maxSlip = Math.max(maxSlip, car.slip);
    sum += car.slip; n++;
  }
  document.title = 'SIM dist=' + car.dist.toFixed(0) + ' hits=' + run.hits + ' v=' + (car.vx * 3.6).toFixed(0) +
    ' avgSlip=' + (sum / n * 180 / Math.PI).toFixed(1) + ' maxSlip=' + (maxSlip * 180 / Math.PI).toFixed(0) + ' obs=' + D.obstacles.length + ' coins=' + run.coins + ' kind=' + run.crashKind + ' cpm=' + (run.coins / Math.max(1, car.dist) * 1000).toFixed(1) + ' drift=' + run.driftTime.toFixed(1);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
})();
