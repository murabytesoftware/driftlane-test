/* Drift Lane - shell: save layer, menu, garage. */
(function () {
  'use strict';
  var D = window.DL;
  var run = D.run, car = D.car, input = D.input;
  var clamp = D.clamp;

  var CARS = [
    { id: 0, name: 'GT', price: 0, tag: 'BALANCED', body: '#2b2f3a', body2: '#4a5160', accent: '#ff5a3c' },
    { id: 1, name: 'NEON', price: 250, tag: 'QUICK TURN-IN', body: '#232a3d', body2: '#5d6b8c', accent: '#4de2ff' },
    { id: 2, name: 'EMBER', price: 600, tag: 'HIGH GRIP', body: '#3a2a22', body2: '#7a4f34', accent: '#ffb347' },
    { id: 3, name: 'PHANTOM', price: 1200, tag: 'TOP SPEED', body: '#2a2438', body2: '#5a4a7a', accent: '#c77dff' }
  ];

  var save = { coins: 0, best: 0, owned: [0], sel: 0 };
  var ready = false;

  function parseSave(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return null; } }
    if (typeof v === 'object') return v;
    return null;
  }
  function localFallback() {
    try {
      var raw = window.localStorage && localStorage.getItem('dl_save');
      var s2 = parseSave(raw);
      if (s2) merge(s2);
    } catch (e) {}
  }
  function loadSave() {
    var settled = false;
    try {
      if (window.Portal && Portal.storageGet) {
        Portal.storageGet(['dl_save'], function (obj) {
          if (settled) return;
          settled = true;
          var s = parseSave(obj && obj.dl_save);
          if (s) merge(s); else localFallback();
          ready = true;
          dbg();
        });
        // if the bridge never answers, do not leave the save dead
        setTimeout(function () {
          if (settled) return;
          settled = true;
          localFallback();
          ready = true;
          dbg();
        }, 900);
        return;
      }
    } catch (e) {}
    localFallback();
    ready = true;
    dbg();
  }
  function dbg() {
    var q = location.search || '';
    var dev = q.indexOf('dev=1') >= 0;
    var m = dev ? q.match(/give=([0-9]+)/) : null;
    if (m) { save.coins += parseInt(m[1], 10); writeSave(); }
    if (q.indexOf('dbg=1') >= 0) {
      document.title = 'SAVE coins=' + save.coins + ' best=' + save.best + ' owned=' + save.owned.join('-') + ' sel=' + save.sel;
    }
  }
  function merge(s) {
    if (!s) return;
    if (typeof s.coins === 'number') save.coins = s.coins;
    if (typeof s.best === 'number') save.best = s.best;
    if (s.owned && s.owned.length) save.owned = s.owned;
    if (typeof s.sel === 'number') save.sel = s.sel;
  }
  var saveTimer = 0;
  function writeSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      var payload = JSON.stringify({ coins: save.coins, best: save.best, owned: save.owned, sel: save.sel });
      try {
        if (window.Portal && Portal.storageSet) { var o = {}; o.dl_save = payload; Portal.storageSet(o); return; }
      } catch (e) {}
      try { localStorage.setItem('dl_save', payload); } catch (e) {}
    }, 250);
  }

  function applyCar() {
    var c = CARS[save.sel] || CARS[0];
    var th = D.THEMES[run.theme % D.THEMES.length];
    th.car.body = c.body; th.car.body2 = c.body2; th.car.accent = c.accent;
    if (D.rebuildCar) D.rebuildCar();
  }

  function owns(id) { return save.owned.indexOf(id) >= 0; }

  /* ------------------------------------------------------------- drawing */
  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function pill(g, x, y, w, h, fill, stroke) {
    roundRectPath(g, x, y, w, h, h / 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
  }

  function button(g, x, y, w, h, label, primary, W2) {
    g.save();
    if (primary) {
      var gr = g.createLinearGradient(x, y, x + w, y + h);
      gr.addColorStop(0, '#ff7a4a');
      gr.addColorStop(1, '#ff3d5a');
      roundRectPath(g, x, y, w, h, h * 0.28);
      g.fillStyle = gr; g.fill();
      g.shadowColor = 'rgba(255,80,70,0.55)'; g.shadowBlur = h * 0.6;
      g.fill();
      g.shadowBlur = 0;
      g.fillStyle = '#fff';
    } else {
      roundRectPath(g, x, y, w, h, h * 0.28);
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.88)';
    }
    g.font = '800 ' + Math.round(h * 0.40) + 'px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, x + w / 2, y + h / 2 + h * 0.02);
    g.restore();
  }

  D.shell = {
    cars: CARS,
    save: function () { return save; },
    load: loadSave,
    write: writeSave,
    applyCar: applyCar,
    owns: owns,
    buy: function (id) {
      var c = CARS[id];
      if (!c || owns(id)) return false;
      if (save.coins < c.price) return false;
      save.coins -= c.price;
      save.owned.push(id);
      save.sel = id;
      applyCar();
      writeSave();
      return true;
    },
    select: function (id) {
      if (!owns(id)) return false;
      save.sel = id;
      applyCar();
      writeSave();
      return true;
    },
    addCoins: function (n) { save.coins += n; writeSave(); },
    setBest: function (d) { if (d > save.best) { save.best = Math.floor(d); writeSave(); } }
  };

  /* --------------------------------------------------------------- menu UI */
  D.drawMenu = function (g, W, H, t) {
    if (W > H * 1.12) { drawMenuLandscape(g, W, H, t); return; }
    var pad = Math.round(Math.min(W, H) * 0.07);
    // bottom scrim for legibility
    var sc = g.createLinearGradient(0, H * 0.32, 0, H);
    sc.addColorStop(0, 'rgba(6,4,12,0)');
    sc.addColorStop(0.45, 'rgba(6,4,12,0.55)');
    sc.addColorStop(1, 'rgba(6,4,12,0.92)');
    g.fillStyle = sc;
    g.fillRect(0, H * 0.32, W, H * 0.68);

    // title
    g.save();
    g.textAlign = 'left'; g.textBaseline = 'top';
    var ts = Math.round(W * 0.155);
    g.font = '900 ' + ts + 'px system-ui, -apple-system, sans-serif';
    var tg = g.createLinearGradient(0, H * 0.10, 0, H * 0.10 + ts * 1.05);
    tg.addColorStop(0, '#fff6ec');
    tg.addColorStop(0.55, '#ffd7a8');
    tg.addColorStop(1, '#ff7a4a');
    g.fillStyle = tg;
    g.shadowColor = 'rgba(255,120,70,0.45)'; g.shadowBlur = ts * 0.5;
    g.fillText('DRIFT', pad, H * 0.10);
    g.fillText('LANE', pad, H * 0.10 + ts * 0.92);
    g.restore();

    g.save();
    var hint = 'hold to drift  \u00b7  release to straighten';
    var hfs = Math.round(W * 0.038);
    g.font = '600 ' + hfs + 'px system-ui, -apple-system, sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    var hw = g.measureText(hint).width, hh2 = hfs * 1.9, hy = H * 0.10 + ts * 1.95 + hh2 * 0.5;
    roundRectPath(g, pad - hfs * 0.55, hy - hh2 * 0.5, hw + hfs * 1.1, hh2, hh2 * 0.5);
    g.fillStyle = 'rgba(8,6,14,0.62)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.86)';
    g.fillText(hint, pad, hy);
    g.restore();

    // Murabyte mark, top left
    g.save();
    var mfs = Math.round(W * 0.030);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    var my = pad * 0.55 + W * 0.0425;
    g.fillStyle = '#ff7a4a';
    g.beginPath();
    g.moveTo(pad + mfs * 0.42, my - mfs * 0.62);
    g.lineTo(pad + mfs * 0.84, my);
    g.lineTo(pad + mfs * 0.42, my + mfs * 0.62);
    g.lineTo(pad, my);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.font = '800 ' + mfs + 'px system-ui, -apple-system, sans-serif';
    g.fillText('MURABYTE', pad + mfs * 1.5, my);
    g.restore();

    // coin balance, top right
    var cw = W * 0.30, chh = W * 0.085;
    pill(g, W - pad - cw, pad * 0.55, cw, chh, 'rgba(255,255,255,0.09)', 'rgba(255,255,255,0.18)');
    g.save();
    g.font = '800 ' + Math.round(chh * 0.52) + 'px system-ui, -apple-system, sans-serif';
    var numW = g.measureText(String(save.coins)).width;
    var cr = chh * 0.19;
    var midY = pad * 0.55 + chh * 0.54;
    var numX = W - pad - chh * 0.34;
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#ffd98a';
    g.fillText(String(save.coins), numX - numW, midY);
    var cxp = numX - numW - cr * 2.0;
    var cgr = g.createRadialGradient(cxp - cr * 0.35, midY - cr * 0.4, cr * 0.1, cxp, midY, cr);
    cgr.addColorStop(0, '#ffe9a8');
    cgr.addColorStop(0.55, '#ffc24d');
    cgr.addColorStop(1, '#e09a1c');
    g.fillStyle = cgr;
    g.beginPath(); g.arc(cxp, midY, cr, 0, 6.2832); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath(); g.ellipse(cxp - cr * 0.30, midY - cr * 0.38, cr * 0.26, cr * 0.17, -0.6, 0, 6.2832); g.fill();
    g.restore();

    // sound toggle
    var mw = W * 0.26, mhh = chh * 0.72;
    var mx = W - pad - mw, my2 = pad * 0.55 + chh * 1.22;
    pill(g, mx, my2, mw, mhh, 'rgba(255,255,255,0.07)', 'rgba(255,255,255,0.14)');
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = (window.DLA && DLA.muted) ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.78)';
    g.font = '800 ' + Math.round(mhh * 0.46) + 'px system-ui, -apple-system, sans-serif';
    g.fillText((window.DLA && DLA.muted) ? 'SOUND OFF' : 'SOUND ON', mx + mw / 2, my2 + mhh * 0.54);
    g.restore();
    D._menuMute = [mx, my2, mw, mhh];

    // best distance
    if (save.best > 0) {
      g.save();
      g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.font = '600 ' + Math.round(W * 0.032) + 'px system-ui, -apple-system, sans-serif';
      g.fillText('BEST', pad, H * 0.10 + ts * 2.5);
      g.fillStyle = '#ffe9cf';
      g.font = '800 ' + Math.round(W * 0.058) + 'px system-ui, -apple-system, sans-serif';
      g.fillText(save.best.toLocaleString('en-US').replace(/,/g, ' ') + ' m', pad, H * 0.10 + ts * 2.5 + W * 0.042);
      g.restore();
    }

    // buttons
    var bw = W - pad * 2, bh = Math.min(H * 0.085, W * 0.15);
    var by = H - pad - bh * 2.55;
    button(g, pad, by, bw, bh, 'PLAY', true, W);
    button(g, pad, by + bh * 1.28, bw, bh * 0.86, 'GARAGE', false, W);
    D._menuHit = { play: [pad, by, bw, bh], garage: [pad, by + bh * 1.28, bw, bh * 0.86], mute: D._menuMute };

    // copyright line
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.34)';
    g.font = '600 ' + Math.round(W * 0.026) + 'px system-ui, -apple-system, sans-serif';
    g.fillText('\u00a9 2026 Murabyte', W / 2, H - pad * 1.15);
    g.restore();
  };

  /* landscape menu: a left column of title and buttons, status pills top right.
     Everything is sized from the viewport height, and the title shrinks until
     it clears the buttons, so short windows cannot collide. */
  function drawMenuLandscape(g, W, H, t) {
    var pad = Math.round(Math.min(W, H) * 0.055);

    // scrim: dark behind the left column, clear over the car
    var sc = g.createLinearGradient(0, 0, Math.min(W * 0.58, W * 0.30 + H * 0.55), 0);
    sc.addColorStop(0, 'rgba(6,4,12,0.88)');
    sc.addColorStop(0.55, 'rgba(6,4,12,0.52)');
    sc.addColorStop(1, 'rgba(6,4,12,0)');
    g.fillStyle = sc;
    g.fillRect(0, 0, W, H);

    // bottom-up: footer, garage, play, then whatever is left goes to the title
    var footerY = H - pad * 0.85;
    var bh = Math.max(36, Math.min(H * 0.088, 92));
    var bw = Math.min(W * 0.46, H * 0.70);
    var gh = bh * 0.86;
    var gapBtn = Math.max(H * 0.028, bh * 0.28);
    var garageBottom = footerY - Math.max(H * 0.035, bh * 0.35);
    var garageTop = garageBottom - gh;
    var playTop = garageTop - gapBtn - bh;

    var mfs = Math.max(11, Math.min(H * 0.030, 30));
    var logoY = pad * 0.55 + mfs * 0.85;
    var hfs = Math.max(11, Math.min(H * 0.026, 28));
    var hh2 = hfs * 1.9;
    var titleTop = Math.max(logoY + mfs * 0.95, H * 0.115);
    var avail = playTop - titleTop - hh2 - H * 0.055;
    var ts = Math.round(Math.max(40, Math.min(H * 0.19, avail / 2.15)));

    // title, shrunk further if a line would run past the column
    g.save();
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.font = '900 ' + ts + 'px system-ui, -apple-system, sans-serif';
    var tw = Math.max(g.measureText('DRIFT').width, g.measureText('LANE').width);
    if (tw > bw) {
      ts = Math.max(28, Math.floor(ts * bw / tw));
      g.font = '900 ' + ts + 'px system-ui, -apple-system, sans-serif';
    }
    var tg = g.createLinearGradient(0, titleTop, 0, titleTop + ts * 1.05);
    tg.addColorStop(0, '#fff6ec');
    tg.addColorStop(0.55, '#ffd7a8');
    tg.addColorStop(1, '#ff7a4a');
    g.fillStyle = tg;
    g.shadowColor = 'rgba(255,120,70,0.45)'; g.shadowBlur = ts * 0.5;
    g.fillText('DRIFT', pad, titleTop);
    g.fillText('LANE', pad, titleTop + ts * 0.92);
    g.restore();

    // hint pill under the title
    var titleBottom = titleTop + ts * 0.92 + ts * 0.98;
    var hy = Math.min(titleBottom + H * 0.045 + hh2 * 0.5, playTop - hh2 * 0.5 - H * 0.02);
    g.save();
    var hint = 'hold to drift  \u00b7  release to straighten';
    g.font = '600 ' + hfs + 'px system-ui, -apple-system, sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    var hw = g.measureText(hint).width;
    roundRectPath(g, pad - hfs * 0.55, hy - hh2 * 0.5, hw + hfs * 1.1, hh2, hh2 * 0.5);
    g.fillStyle = 'rgba(8,6,14,0.62)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.86)';
    g.fillText(hint, pad, hy);
    g.restore();

    // Murabyte mark, top left
    g.save();
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#ff7a4a';
    g.beginPath();
    g.moveTo(pad + mfs * 0.42, logoY - mfs * 0.62);
    g.lineTo(pad + mfs * 0.84, logoY);
    g.lineTo(pad + mfs * 0.42, logoY + mfs * 0.62);
    g.lineTo(pad, logoY);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.font = '800 ' + mfs + 'px system-ui, -apple-system, sans-serif';
    g.fillText('MURABYTE', pad + mfs * 1.5, logoY);
    g.restore();

    // coin balance, top right
    var cw = Math.max(140, Math.min(W * 0.155, 300));
    var chh = cw * 0.28;
    var coinX = W - pad - cw, coinY = pad * 0.55;
    pill(g, coinX, coinY, cw, chh, 'rgba(255,255,255,0.09)', 'rgba(255,255,255,0.18)');
    g.save();
    g.font = '800 ' + Math.round(chh * 0.52) + 'px system-ui, -apple-system, sans-serif';
    var numW = g.measureText(String(save.coins)).width;
    var cr = chh * 0.19;
    var midY = coinY + chh * 0.54;
    var numX = coinX + cw - chh * 0.34;
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#ffd98a';
    g.fillText(String(save.coins), numX - numW, midY);
    var cxp = numX - numW - cr * 2.0;
    var cgr = g.createRadialGradient(cxp - cr * 0.35, midY - cr * 0.4, cr * 0.1, cxp, midY, cr);
    cgr.addColorStop(0, '#ffe9a8');
    cgr.addColorStop(0.55, '#ffc24d');
    cgr.addColorStop(1, '#e09a1c');
    g.fillStyle = cgr;
    g.beginPath(); g.arc(cxp, midY, cr, 0, 6.2832); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath(); g.ellipse(cxp - cr * 0.30, midY - cr * 0.38, cr * 0.26, cr * 0.17, -0.6, 0, 6.2832); g.fill();
    g.restore();

    // sound toggle, under the coin pill
    var mw2 = cw, mhh2 = chh * 0.72;
    var sx = coinX, sy = coinY + chh * 1.22;
    pill(g, sx, sy, mw2, mhh2, 'rgba(255,255,255,0.07)', 'rgba(255,255,255,0.14)');
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = (window.DLA && DLA.muted) ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.78)';
    g.font = '800 ' + Math.round(mhh2 * 0.46) + 'px system-ui, -apple-system, sans-serif';
    g.fillText((window.DLA && DLA.muted) ? 'SOUND OFF' : 'SOUND ON', sx + mw2 / 2, sy + mhh2 * 0.54);
    g.restore();
    D._menuMute = [sx, sy, mw2, mhh2];

    // best distance, right aligned under the pills
    if (save.best > 0) {
      g.save();
      g.textAlign = 'right'; g.textBaseline = 'top';
      var bx = W - pad, by2 = sy + mhh2 + H * 0.05;
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.font = '600 ' + Math.round(Math.min(H * 0.024, 26)) + 'px system-ui, -apple-system, sans-serif';
      g.fillText('BEST', bx, by2);
      g.fillStyle = '#ffe9cf';
      g.font = '800 ' + Math.round(Math.min(H * 0.042, 44)) + 'px system-ui, -apple-system, sans-serif';
      g.fillText(save.best.toLocaleString('en-US').replace(/,/g, ' ') + ' m', bx, by2 + Math.min(H * 0.032, 34));
      g.restore();
    }

    button(g, pad, playTop, bw, bh, 'PLAY', true, W);
    button(g, pad, garageTop, bw, gh, 'GARAGE', false, W);
    D._menuHit = { play: [pad, playTop, bw, bh], garage: [pad, garageTop, bw, gh], mute: D._menuMute };

    // copyright line
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.34)';
    g.font = '600 ' + Math.round(Math.min(H * 0.026, 26)) + 'px system-ui, -apple-system, sans-serif';
    g.fillText('\u00a9 2026 Murabyte', pad + bw / 2, footerY);
    g.restore();
  }

  D.drawGarage = function (g, W, H) {
    if (W > H * 1.12) { drawGarageLandscape(g, W, H); return; }
    var pad = Math.round(Math.min(W, H) * 0.06);
    g.fillStyle = 'rgba(5,4,10,0.72)';
    g.fillRect(0, 0, W, H);
    var cw = W - pad * 2;
    var rowHt = Math.min(H * 0.105, cw * 0.168);
    var gapT = rowHt * 0.16;
    var chh = Math.round(H * 0.52);
    var cx = pad, cy = (H - chh) / 2;
    roundRectPath(g, cx, cy, cw, chh, 28);
    g.fillStyle = 'rgba(16,13,22,0.96)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2; g.stroke();

    g.save();
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillStyle = '#fff2e2';
    g.font = '800 ' + Math.round(W * 0.072) + 'px system-ui, -apple-system, sans-serif';
    g.fillText('GARAGE', cx + pad * 0.7, cy + pad * 0.55);
    g.textAlign = 'right';
    g.fillStyle = '#ffd98a';
    g.font = '800 ' + Math.round(W * 0.05) + 'px system-ui, -apple-system, sans-serif';
    g.fillText(String(save.coins), cx + cw - pad * 0.7, cy + pad * 0.62);
    g.restore();

    var rowH = rowHt, gap = gapT;
    var top = cy + pad * 2.55;
    var rows = [];
    for (var i = 0; i < CARS.length; i++) {
      var c = CARS[i];
      var ry = top + i * (rowH + gap);
      var sel = save.sel === i, own = owns(i);
      var rx = cx + pad * 0.6, rw = cw - pad * 1.2;
      roundRectPath(g, rx, ry, rw, rowH, 20);
      g.fillStyle = sel ? 'rgba(255,122,74,0.16)' : 'rgba(255,255,255,0.05)';
      g.fill();
      g.strokeStyle = sel ? 'rgba(255,140,90,0.7)' : 'rgba(255,255,255,0.09)';
      g.lineWidth = 2; g.stroke();

      // side-view silhouette in the car's own colour
      var sw = rowH * 0.62, sh = rowH * 0.46;
      var sx = rx + rowH * 0.20, sy = ry + (rowH - sh) * 0.5;
      g.save();
      g.globalAlpha = own || sel ? 1 : 0.55;
      roundRectPath(g, sx, sy + sh * 0.34, sw, sh * 0.40, sh * 0.16);
      g.fillStyle = c.body2; g.fill();
      roundRectPath(g, sx + sw * 0.20, sy, sw * 0.56, sh * 0.50, sh * 0.20);
      g.fillStyle = c.body; g.fill();
      g.fillStyle = 'rgba(255,255,255,0.14)';
      roundRectPath(g, sx + sw * 0.25, sy + sh * 0.07, sw * 0.44, sh * 0.22, sh * 0.10); g.fill();
      g.fillStyle = '#0a0810';
      g.beginPath(); g.arc(sx + sw * 0.22, sy + sh * 0.74, sh * 0.20, 0, 6.2832); g.fill();
      g.beginPath(); g.arc(sx + sw * 0.78, sy + sh * 0.74, sh * 0.20, 0, 6.2832); g.fill();
      g.fillStyle = c.accent;
      g.beginPath(); g.arc(sx + sw * 0.22, sy + sh * 0.74, sh * 0.085, 0, 6.2832); g.fill();
      g.beginPath(); g.arc(sx + sw * 0.78, sy + sh * 0.74, sh * 0.085, 0, 6.2832); g.fill();
      g.restore();

      var tx = sx + sw + rowH * 0.24;
      g.save();
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillStyle = '#f6ecdf';
      g.font = '800 ' + Math.round(rowH * 0.235) + 'px system-ui, -apple-system, sans-serif';
      g.fillText(c.name, tx, ry + rowH * 0.50);
      g.fillStyle = 'rgba(255,255,255,0.42)';
      g.font = '700 ' + Math.round(rowH * 0.135) + 'px system-ui, -apple-system, sans-serif';
      g.fillText(c.tag || '', tx, ry + rowH * 0.74);
      g.textAlign = 'right';
      g.font = '700 ' + Math.round(rowH * 0.185) + 'px system-ui, -apple-system, sans-serif';
      g.fillStyle = own ? (sel ? '#ffb08a' : 'rgba(255,255,255,0.45)') : (save.coins >= c.price ? '#ffd98a' : 'rgba(255,217,138,0.45)');
      g.fillText(own ? (sel ? 'SELECTED' : 'OWNED') : String(c.price), rx + rw - pad * 0.55, ry + rowH * 0.56);
      if (!own) {
        g.fillStyle = 'rgba(255,217,138,0.35)';
        g.font = '700 ' + Math.round(rowH * 0.115) + 'px system-ui, -apple-system, sans-serif';
        g.fillText('COINS', rx + rw - pad * 0.55, ry + rowH * 0.75);
      }
      g.restore();
      rows.push([rx, ry, rw, rowH]);
    }
    var bh = Math.min(H * 0.07, W * 0.13);
    var byy = cy + chh - bh - pad * 1.05;
    button(g, cx + pad * 0.6, byy, cw - pad * 1.2, bh, 'BACK', false, W);
    D._garageHit = { rows: rows, back: [cx + pad * 0.6, byy, cw - pad * 1.2, bh] };
  };

  /* landscape garage: the card is wider than tall, BACK is anchored to the
     bottom of the card, and the four rows take whatever height is left. */
  function drawGarageLandscape(g, W, H) {
    var pad = Math.round(Math.min(W, H) * 0.055);
    g.fillStyle = 'rgba(5,4,10,0.72)';
    g.fillRect(0, 0, W, H);

    var cw = Math.min(W - pad * 2, H * 1.60);
    var chh = H - pad * 2;
    var cx = Math.round((W - cw) / 2), cy = pad;
    roundRectPath(g, cx, cy, cw, chh, Math.round(Math.min(cw, chh) * 0.045));
    g.fillStyle = 'rgba(16,13,22,0.96)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2; g.stroke();

    var inner = pad * 0.7;
    var hh = Math.round(chh * 0.155);

    // header: title and coins, both sized from the card
    g.save();
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#fff2e2';
    g.font = '800 ' + Math.round(hh * 0.62) + 'px system-ui, -apple-system, sans-serif';
    g.fillText('GARAGE', cx + inner, cy + hh * 0.56);
    g.textAlign = 'right';
    g.fillStyle = '#ffd98a';
    g.font = '800 ' + Math.round(hh * 0.50) + 'px system-ui, -apple-system, sans-serif';
    g.fillText(String(save.coins), cx + cw - inner, cy + hh * 0.58);
    g.restore();

    // BACK first, pinned to the bottom of the card
    var bh = Math.max(34, Math.min(chh * 0.105, 62));
    var byy = cy + chh - Math.round(pad * 0.7) - bh;
    var bw = cw - inner * 2;
    button(g, cx + inner, byy, bw, bh, 'BACK', false, W);

    // rows take the height between the header and BACK
    var top = cy + hh + Math.round(chh * 0.012);
    var rowsAvail = byy - Math.round(chh * 0.030) - top;
    var gap = Math.max(6, Math.round(rowsAvail * 0.030));
    var rowH = (rowsAvail - gap * (CARS.length - 1)) / CARS.length;
    var rx = cx + inner, rw = bw;
    var rows = [];
    for (var i = 0; i < CARS.length; i++) {
      var c = CARS[i];
      var ry = top + i * (rowH + gap);
      var sel = save.sel === i, own = owns(i);
      roundRectPath(g, rx, ry, rw, rowH, Math.round(rowH * 0.22));
      g.fillStyle = sel ? 'rgba(255,122,74,0.16)' : 'rgba(255,255,255,0.05)';
      g.fill();
      g.strokeStyle = sel ? 'rgba(255,140,90,0.7)' : 'rgba(255,255,255,0.09)';
      g.lineWidth = 2; g.stroke();

      var sw = rowH * 0.62, sh = rowH * 0.46;
      var sx = rx + rowH * 0.20, sy = ry + (rowH - sh) * 0.5;
      g.save();
      g.globalAlpha = own || sel ? 1 : 0.55;
      roundRectPath(g, sx, sy + sh * 0.34, sw, sh * 0.40, sh * 0.16);
      g.fillStyle = c.body2; g.fill();
      roundRectPath(g, sx + sw * 0.20, sy, sw * 0.56, sh * 0.50, sh * 0.20);
      g.fillStyle = c.body; g.fill();
      g.fillStyle = 'rgba(255,255,255,0.14)';
      roundRectPath(g, sx + sw * 0.25, sy + sh * 0.07, sw * 0.44, sh * 0.22, sh * 0.10); g.fill();
      g.fillStyle = '#0a0810';
      g.beginPath(); g.arc(sx + sw * 0.22, sy + sh * 0.74, sh * 0.20, 0, 6.2832); g.fill();
      g.beginPath(); g.arc(sx + sw * 0.78, sy + sh * 0.74, sh * 0.20, 0, 6.2832); g.fill();
      g.fillStyle = c.accent;
      g.beginPath(); g.arc(sx + sw * 0.22, sy + sh * 0.74, sh * 0.085, 0, 6.2832); g.fill();
      g.beginPath(); g.arc(sx + sw * 0.78, sy + sh * 0.74, sh * 0.085, 0, 6.2832); g.fill();
      g.restore();

      var tx = sx + sw + rowH * 0.24;
      g.save();
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillStyle = '#f6ecdf';
      g.font = '800 ' + Math.round(rowH * 0.235) + 'px system-ui, -apple-system, sans-serif';
      g.fillText(c.name, tx, ry + rowH * 0.50);
      g.fillStyle = 'rgba(255,255,255,0.42)';
      g.font = '700 ' + Math.round(rowH * 0.135) + 'px system-ui, -apple-system, sans-serif';
      g.fillText(c.tag || '', tx, ry + rowH * 0.74);
      g.textAlign = 'right';
      g.font = '700 ' + Math.round(rowH * 0.185) + 'px system-ui, -apple-system, sans-serif';
      g.fillStyle = own ? (sel ? '#ffb08a' : 'rgba(255,255,255,0.45)') : (save.coins >= c.price ? '#ffd98a' : 'rgba(255,217,138,0.45)');
      g.fillText(own ? (sel ? 'SELECTED' : 'OWNED') : String(c.price), rx + rw - rowH * 0.30, ry + rowH * 0.56);
      if (!own) {
        g.fillStyle = 'rgba(255,217,138,0.35)';
        g.font = '700 ' + Math.round(rowH * 0.115) + 'px system-ui, -apple-system, sans-serif';
        g.fillText('COINS', rx + rw - rowH * 0.30, ry + rowH * 0.75);
      }
      g.restore();
      rows.push([rx, ry, rw, rowH]);
    }
    D._garageHit = { rows: rows, back: [cx + inner, byy, bw, bh] };
  }

  D.hit = function (rect, x, y) {
    return rect && x >= rect[0] && x <= rect[0] + rect[2] && y >= rect[1] && y <= rect[1] + rect[3];
  };
})();
