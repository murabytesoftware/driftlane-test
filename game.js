/* Drift Lane - (c) 2026 Murabyte
 * One-button endless drift. Hold to drift, release to straighten.
 * Single-file canvas engine: procedural road, single-track vehicle physics,
 * layered 3D-ish renderer. No external assets.
 */
(function () {
'use strict';

/* ------------------------------------------------------------------ utils */
var PI = Math.PI, TAU = PI * 2;
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash1(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

/* --------------------------------------------------------------- constants */
var STEP = 2.0;            // road sample spacing (m)
var S_MAX = 32000;         // precomputed road length (m)
var G = 9.81;

var CAR = {
  M: 1250, IZ: 2150,
  A: 1.26, B: 1.44,          // CG to front / rear axle (m)
  CF: 78000, CR: 74000,      // cornering stiffness (N/rad)
  MU: 1.24,                  // peak friction
  HALF: 0.95,                // car half width for wall contact (m)
  HGT: 0.55                  // CG height, for load transfer
};
CAR.L = CAR.A + CAR.B;

var THEMES = [
  { // 0 dusk
    id: 'dusk',
    sky: ['#0b0a1e', '#241543', '#6b2a5c', '#c94a54', '#ff8a4c'],
    fog: '#5b3357',
    sun: { x: 0.68, y: 0.505, r: 0.085, col: '#fff0c4', glow: '#ff9d54' },
    road: ['#171420', '#2a2434'],
    rail: '#ff7a4a', rail2: '#ffd9a0',
    lamp: '#ffd7a3',
    city: ['#1a1230', '#2a1a3f'],
    win: ['#ffcf8a', '#ffe6b8', '#9ad7ff'],
    line: '#f2e6d2',
    hud: '#ffe9cf',
    car: { body: '#454b5c', body2: '#8d94a6', accent: '#ff5a3c', glass: '#243449' }
  },
  { // 1 night neon
    id: 'night',
    sky: ['#03040c', '#080c1e', '#131a3c', '#2b2a63', '#5c3f8f'],
    fog: '#2a2450',
    sun: { x: 0.30, y: 0.49, r: 0.055, col: '#dfe9ff', glow: '#8ea8ff' },
    road: ['#0c0e16', '#181a26'],
    rail: '#3ce0ff', rail2: '#ff4fd8',
    lamp: '#bfe9ff',
    city: ['#0a0c1c', '#141830'],
    win: ['#8fe4ff', '#ff9ae8', '#ffe9a8'],
    line: '#cfd8ff',
    hud: '#dff0ff',
    car: { body: '#2c3448', body2: '#66739a', accent: '#4de2ff', glass: '#152238' }
  },
  { // 2 dawn
    id: 'dawn',
    sky: ['#101a38', '#2b2f60', '#6c4a7a', '#c2737c', '#ffb98a'],
    fog: '#7a5670',
    sun: { x: 0.34, y: 0.498, r: 0.075, col: '#fff6df', glow: '#ffb98a' },
    road: ['#1e1b26', '#302b38'],
    rail: '#ffb27a', rail2: '#fff0d8',
    lamp: '#ffe6c4',
    city: ['#1e1830', '#2f2440'],
    win: ['#ffd9a8', '#fff0cf', '#a8d8ff'],
    line: '#f6ecdf',
    hud: '#fff2e2',
    car: { body: '#4a4653', body2: '#8e8798', accent: '#ff9a5c', glass: '#26303f' }
  }
];

/* ------------------------------------------------------------- road shape */
function kappaAt(s) {
  var d = clamp(s / 7600, 0, 1.25);
  var amp = 0.0021 + 0.0042 * d;
  var v = Math.sin(s / 214 + 0.7) * 0.62
        + Math.sin(s / 96 + 2.1) * 0.30
        + Math.sin(s / 341 + 4.9) * 0.58
        + Math.sin(s / 61 + 1.1) * 0.13;
  return v * amp;
}
function halfWidthAt(s) {
  var d = clamp(s / 7600, 0, 1);
  var base = lerp(6.3, 4.3, d);
  var wob = Math.sin(s / 233 + 1.7) * 0.55 + Math.sin(s / 97 + 0.4) * 0.25;
  return Math.max(4.1, base + wob * (0.4 + 0.6 * d));
}
function elevAt(s) {
  return Math.sin(s / 430 + 0.3) * 5.2 + Math.sin(s / 173 + 2.2) * 1.35 + Math.sin(s / 61 + 1.0) * 0.22;
}
function speedTargetAt(s) {
  var d = clamp(s / 9000, 0, 1);
  return 25 + 33 * d + Math.sin(s / 520) * 1.4;
}

var road = { px: new Float64Array(S_MAX / STEP + 2), pz: new Float64Array(S_MAX / STEP + 2),
             hd: new Float64Array(S_MAX / STEP + 2), el: new Float32Array(S_MAX / STEP + 2),
             hw: new Float32Array(S_MAX / STEP + 2), n: Math.floor(S_MAX / STEP) + 1 };
(function buildRoad() {
  var px = 0, pz = 0, hd = 0;
  for (var i = 0; i < road.n; i++) {
    var s = i * STEP;
    road.px[i] = px; road.pz[i] = pz; road.hd[i] = hd;
    road.el[i] = elevAt(s); road.hw[i] = halfWidthAt(s);
    hd += kappaAt(s) * STEP;
    px += Math.sin(hd) * STEP;
    pz += Math.cos(hd) * STEP;
  }
})();
function roadIdx(s) { return clamp(s / STEP, 0, road.n - 1.001); }
function roadPos(s, x, out) {  // world position of road-local (s,x)
  var f = roadIdx(s), i = f | 0, t = f - i;
  var px = lerp(road.px[i], road.px[i + 1], t);
  var pz = lerp(road.pz[i], road.pz[i + 1], t);
  var hd = lerp(road.hd[i], road.hd[i + 1], t);
  out.x = px + Math.cos(hd) * x;
  out.z = pz - Math.sin(hd) * x;
  out.y = lerp(road.el[i], road.el[i + 1], t);
  out.h = hd;
  out.hw = lerp(road.hw[i], road.hw[i + 1], t);
  return out;
}

/* -------------------------------------------------------------- car state */
var car = {
  s: 0, x: 0, th: 0, thv: 0, omega: 0, vx: 0, psi: 0,
  drift: 0, slip: 0, wall: 0, scrape: 0, dist: 0, speedKmh: 0,
  pitch: 0, roll: 0, bounce: 0
};
var input = { held: false, dir: 1 };
var run = {
  score: 0, coins: 0, combo: 1, comboT: 0, driftScore: 0, driftTime: 0,
  best: 0, hits: 0, alive: true, t: 0, theme: 0, perfect: 0,
  crashT: 0, crashSpeed: 0, crashAngle: 0
};

/* handling: tuned so a held drift settles at ~22-30 deg and releases cleanly */
var H = {
  aMax: 12.6,        // lateral grip limit (m/s^2)
  cSin: 27.0,        // how hard the velocity direction follows the nose
  omegaBase: 1.55,   // heading rate asked for while holding
  omegaTau: 0.085,   // steering weight (s)
  psiMax: 0.66,
  scrub: 0.20,       // speed lost while sideways
  accel: 1.9,        // throttle response
  brake: 7.5,
  drag: 0.0016,
  centre: 0.30,
  steerBase: 0.24, steerMin: 0.22, steerMax: 0.80
};

function resetRun(seed) {
  car.s = 0; car.x = 0; car.th = road.hd[0]; car.thv = road.hd[0];
  car.omega = 0; car.vx = 11; car.psi = 0;
  car.drift = 0; car.slip = 0; car.wall = 0; car.scrape = 0; car.dist = 0; car.speedKmh = 0;
  car.pitch = 0; car.roll = 0; car.bounce = 0;
  input.held = false; input.dir = 1;
  run.score = 0; run.coins = 0; run.combo = 1; run.comboT = 0; run.driftScore = 0;
  run.driftTime = 0; run.hits = 0; run.alive = true; run.t = 0; run.perfect = 0;
  run.crashT = 0; run.crashSpeed = 0; run.crashAngle = 0; run.crashKind = 'rail'; car.crash = 0;
  resetObstacles();
}

function angDiff(a, b) {
  var d = a - b;
  while (d > PI) d -= TAU;
  while (d < -PI) d += TAU;
  return d;
}

/* --------------------------------------------------------------- physics */
var DBG = { kappa: null, speed: null, noWalls: false, noObs: false };
function kAt(s) { return DBG.kappa !== null ? DBG.kappa : kappaAt(s); }
function vTargetAt(s) { return DBG.speed !== null ? DBG.speed : speedTargetAt(s); }

function stepPhysics(dt) {
  var i0 = roadIdx(car.s) | 0;
  var roadH = road.hd[i0];
  var hw = road.hw[i0];
  var v = Math.max(0, car.vx);

  /* --- which way is the road bending (drives the one button) ---------- */
  var kAhead = kAt(car.s + 14) * 0.55 + kAt(car.s + 32) * 0.45;
  if (Math.abs(kAhead) > 0.0006) input.dir = kAhead > 0 ? 1 : -1;

  /* --- yaw: the nose turns, with weight ------------------------------- */
  var omegaWant = 0;
  if (input.held && v > 4) {
    // the button turns a little harder than the bend, so a held drift carves through it
    var roadRate = Math.abs(kAt(car.s + 10)) * v;
    omegaWant = input.dir * clamp(roadRate * 1.35 + H.steerBase, H.steerMin, H.steerMax);
  } else if (v > 4) {
    // released: the wheel self-centres to the road, so the car holds its line
    var hAhead = road.hd[roadIdx(car.s + 12) | 0];
    omegaWant = clamp(angDiff(hAhead, car.th) * 1.5, -H.centre, H.centre);
  }
  car.omega += (omegaWant - car.omega) * (1 - Math.exp(-dt / H.omegaTau));
  car.th += car.omega * dt;

  /* --- grip: the velocity direction follows the nose, capped by grip --- */
  var psi = angDiff(car.th, car.thv);
  var turnCap = H.aMax / Math.max(v, 6);
  var turnWant = H.cSin * Math.sin(psi) / Math.max(v, 6);
  var turn = clamp(turnWant, -turnCap, turnCap);
  car.thv += turn * dt;

  /* --- speed: throttle, slide scrub, drag ----------------------------- */
  var target = vTargetAt(car.s);
  var acc = clamp((target - v) * H.accel, -H.brake, 4.2);
  acc -= H.scrub * Math.abs(Math.sin(psi)) * Math.min(v, 30) * 0.55;
  acc -= H.drag * v * v;
  car.vx = Math.max(0, car.vx + acc * dt);

  /* --- integrate along the road --------------------------------------- */
  var VX = car.vx * Math.sin(car.thv), VZ = car.vx * Math.cos(car.thv);
  var sH = Math.sin(roadH), cH = Math.cos(roadH);
  var ds = VX * sH + VZ * cH;
  var dx = VX * cH - VZ * sH;
  car.s += ds * dt;
  car.x += dx * dt;
  car.dist += Math.max(0, ds * dt);

  /* --- barriers: bounce, never clip ----------------------------------- */
  var lim = hw - CAR.HALF;
  car.scrape = Math.max(0, car.scrape - dt * 3.5);
  var side = 0;
  if (!DBG.noWalls) {
    if (car.x > lim) { side = 1; car.x = lim; }
    else if (car.x < -lim) { side = -1; car.x = -lim; }
  }
  if (side) {
    var u = VX * cH - VZ * sH;      // lateral velocity in road frame
    var w = Math.max(1, VX * sH + VZ * cH);
    if (u * side > 0) {
      var imp = Math.abs(u);
      u = -u * 0.35;
      car.thv = roadH + Math.atan2(u, w);
      car.vx *= (1 - clamp(imp * 0.014, 0, 0.22));
      car.omega *= 0.55;
      car.x = side * (lim - 0.01);
      car.scrape = Math.min(1, 0.35 + imp * 0.05);
      car.bounce = Math.min(1, imp * 0.08);
      if (run.t - car.wall > 0.4) { run.hits++; run.combo = 1; run.comboT = 0; car.wall = run.t; }
      var angDeg = Math.atan2(imp, w) * 57.2958;
      var impKmh = car.vx * 3.6;
      if (!DBG.noWalls && run.alive && run.t > 1.2) {
        var fatal = (angDeg >= 25) || (impKmh >= 55 && angDeg >= 8);
        if (fatal) {
          run.alive = false; run.crashT = 0;
          run.crashSpeed = impKmh; run.crashAngle = angDeg; run.crashKind = 'rail';
          car.crash = 1;
          car.vx = Math.min(car.vx, 8);
        }
      }
    } else {
      // resting against the rail: nudge away so the car never sticks
      car.thv = roadH + Math.atan2(-side * 0.6, w);
    }
  }
  if (car.scrape > 0.02) car.vx *= (1 - 0.5 * dt);

  /* --- obstacles: barriers on the racing line -------------------------- */
  if (!DBG.noObs && run.alive && run.t > 1.2) {
    for (var oi = 0; oi < obstacles.length; oi++) {
      var ob = obstacles[oi];
      var dsb = car.s - ob.s;
      if (dsb < -2.4) continue;
      if (dsb > 2.4) continue;
      if (Math.abs(dsb) > OB_D * 0.5 + 1.02) continue;
      var dxo = car.x - ob.x;
      var edge = OB_W * 0.5 + CAR.HALF;
      if (Math.abs(dxo) > edge) continue;
      var depth = edge - Math.abs(dxo);
      if (depth > 0.30) {
        var latV = Math.abs(VX * cH - VZ * sH);
        var fwdV = Math.max(1, VX * sH + VZ * cH);
        run.alive = false; run.crashT = 0;
        run.crashSpeed = car.vx * 3.6;
        run.crashAngle = Math.atan2(latV, fwdV) * 57.2958;
        run.crashKind = 'obstacle';
        car.crash = 1; car.vx = Math.min(car.vx, 5); car.bounce = 1;
        ob.hit = true;
        break;
      } else {
        // clipped the corner: scrape past, lose the combo and a chunk of speed
        var away = dxo >= 0 ? 1 : -1;
        car.x = ob.x + away * (edge + 0.02);
        car.vx *= 0.70;
        car.omega *= 0.45;
        car.scrape = 1; car.bounce = 0.55;
        run.hits++; run.combo = 1; run.comboT = 0;
        ob.hit = true;
      }
    }
  }

  /* --- bookkeeping ----------------------------------------------------- */
  car.psi = angDiff(car.th, car.thv);
  car.slip = Math.abs(car.psi);
  car.drift = clamp((car.slip - 0.10) / 0.30, 0, 1) * clamp(car.vx / 12, 0, 1);
  car.speedKmh = car.vx * 3.6;
  car.roll = lerp(car.roll, clamp(-car.omega * 0.10 - Math.sin(car.psi) * 0.16, -0.18, 0.18), 1 - Math.exp(-dt * 7));
  car.pitch = lerp(car.pitch, clamp(acc * 0.006, -0.05, 0.05), 1 - Math.exp(-dt * 6));
  car.bounce = Math.max(0, car.bounce - dt * 3);

  /* --- scoring --------------------------------------------------------- */
  var slipDeg = car.slip * 180 / PI;
  var drifting = input.held && slipDeg > 8 && car.vx > 12;
  if (drifting) {
    run.driftTime += dt;
    run.comboT = Math.min(run.comboT + dt, 4);
    run.combo = Math.min(9.9, 1 + run.comboT * 1.7);
    run.driftScore += car.vx * dt * (slipDeg / 26) * run.combo * 1.4;
    if (slipDeg > 20 && slipDeg < 44) run.perfect += dt;
  } else {
    run.comboT = Math.max(0, run.comboT - dt * 0.9);
    run.combo = Math.max(1, 1 + run.comboT * 1.7);
  }
  run.score = Math.floor(car.dist * 2 + run.driftScore);
  run.t += dt;
}

/* ---------------------------------------------------------------- coins */
var COIN_GAP = 46;
function coinAt(i) {
  var s = 150 + i * COIN_GAP;
  var k = kappaAt(s);
  var side = k > 0 ? -1 : 1;             // inside of the bend
  var x = side * (0.30 + 0.18 * hash1(i * 3.7)) * halfWidthAt(s);
  return { s: s, x: x, got: false, i: i };
}
var coins = [];
function resetCoins() { coins.length = 0; for (var i = 0; i < 400; i++) coins.push(coinAt(i)); }

/* ------------------------------------------------------------- obstacles */
var OB_W = 1.5, OB_D = 0.9, OB_H = 1.02;
var obstacles = [];
function obsGapAt(s) { return Math.max(112, 230 - s * 0.055); }
function buildObstacles() {
  obstacles.length = 0;
  var s = 420, i = 0;
  while (s < 24000 && i < 500) {
    var hw = halfWidthAt(s);
    var prog = clamp(s / 1800, 0, 1);
    var two = hash1(i * 3.71 + 1.7) < 0.07 + prog * 0.23;
    if (two) {
      // a gate: both shoulders blocked, the middle stays open
      obstacles.push({ s: s, x: -hw * 0.78, hit: false, i: i * 2, side: -1 });
      obstacles.push({ s: s, x: hw * 0.78, hit: false, i: i * 2 + 1, side: 1 });
    } else {
      // sit on the outside of the bend, so the drift line through the inside stays open
      var inside = kappaAt(s + 18) > 0 ? -1 : 1;
      var lane = -inside;
      obstacles.push({ s: s, x: lane * hw * 0.55, hit: false, i: i * 2, side: lane });
    }
    s += obsGapAt(s) + hash1(i * 5.1) * 45;
    i++;
  }
}
function resetObstacles() { for (var i = 0; i < obstacles.length; i++) obstacles[i].hit = false; }
buildObstacles();

/* ------------------------------------------------------------------- api */
window.DL = {
  car: car, run: run, input: input, road: road, THEMES: THEMES, CAR: CAR,
  roadIdx: roadIdx, roadPos: roadPos, angDiff: angDiff,
  kappaAt: kappaAt, halfWidthAt: halfWidthAt, elevAt: elevAt, speedTargetAt: speedTargetAt,
  stepPhysics: stepPhysics, resetRun: resetRun, resetCoins: resetCoins, coins: coins,
  obstacles: obstacles, resetObstacles: resetObstacles, buildObstacles: buildObstacles,
  OB_W: OB_W, OB_D: OB_D, OB_H: OB_H,
  clamp: clamp, lerp: lerp, hash1: hash1, DBG: DBG, kAt: kAt, H: H, resetCoins: resetCoins
};
})();
