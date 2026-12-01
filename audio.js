/* Drift Lane - audio: engine, tyres, wind, coin, crash. WebAudio, no files. */
(function () {
  'use strict';
  var A = {
    ctx: null, ready: false, muted: false,
    master: null, engGain: null, engFilt: null, osc1: null, osc2: null, sub: null,
    tyreGain: null, tyreFilt: null, windGain: null, windFilt: null,
    noiseBuf: null, lastCoin: 0, lastCrash: 0
  };

  function now() { return A.ctx ? A.ctx.currentTime : 0; }

  function makeNoise(ctx) {
    var len = Math.floor(ctx.sampleRate * 2);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  A.init = function () {
    if (A.ready) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      A.ctx = new AC();
    } catch (e) { return; }
    var ctx = A.ctx;
    A.master = ctx.createGain();
    A.master.gain.value = A.muted ? 0 : 0.85;
    A.master.connect(ctx.destination);

    A.noiseBuf = makeNoise(ctx);

    /* engine: two saws + a sub, through a lowpass that opens with speed */
    A.engFilt = ctx.createBiquadFilter();
    A.engFilt.type = 'lowpass';
    A.engFilt.frequency.value = 900;
    A.engFilt.Q.value = 3.2;
    A.engGain = ctx.createGain();
    A.engGain.gain.value = 0.0;
    A.engFilt.connect(A.engGain);
    A.engGain.connect(A.master);

    A.osc1 = ctx.createOscillator(); A.osc1.type = 'sawtooth'; A.osc1.frequency.value = 60;
    A.osc2 = ctx.createOscillator(); A.osc2.type = 'square'; A.osc2.frequency.value = 90;
    A.sub = ctx.createOscillator(); A.sub.type = 'sine'; A.sub.frequency.value = 40;
    var g1 = ctx.createGain(); g1.gain.value = 0.5;
    var g2 = ctx.createGain(); g2.gain.value = 0.18;
    var g3 = ctx.createGain(); g3.gain.value = 0.35;
    A.osc1.connect(g1); g1.connect(A.engFilt);
    A.osc2.connect(g2); g2.connect(A.engFilt);
    A.sub.connect(g3); g3.connect(A.engGain);
    A.osc1.start(); A.osc2.start(); A.sub.start();

    /* tyres: band-passed noise */
    var tn = ctx.createBufferSource(); tn.buffer = A.noiseBuf; tn.loop = true;
    A.tyreFilt = ctx.createBiquadFilter(); A.tyreFilt.type = 'bandpass';
    A.tyreFilt.frequency.value = 1750; A.tyreFilt.Q.value = 5.5;
    A.tyreGain = ctx.createGain(); A.tyreGain.gain.value = 0;
    tn.connect(A.tyreFilt); A.tyreFilt.connect(A.tyreGain); A.tyreGain.connect(A.master);
    tn.start();

    /* wind: low-passed noise */
    var wn = ctx.createBufferSource(); wn.buffer = A.noiseBuf; wn.loop = true;
    A.windFilt = ctx.createBiquadFilter(); A.windFilt.type = 'lowpass';
    A.windFilt.frequency.value = 700;
    A.windGain = ctx.createGain(); A.windGain.gain.value = 0;
    wn.connect(A.windFilt); A.windFilt.connect(A.windGain); A.windGain.connect(A.master);
    wn.start();

    A.ready = true;
    if (ctx.state === 'suspended') ctx.resume();
  };

  A.setMuted = function (m) {
    A.muted = !!m;
    try { localStorage.setItem('dl_mute', A.muted ? '1' : '0'); } catch (e) {}
    if (A.master) A.master.gain.setTargetAtTime(A.muted ? 0 : 0.85, now(), 0.03);
  };
  A.toggle = function () { A.setMuted(!A.muted); return A.muted; };

  A.update = function (dt, speedKmh, slipRad, held, alive) {
    if (!A.ready || A.muted) return;
    var t = now();
    var v = Math.max(0, speedKmh) / 100;          // 0..~1.6
    var f = 48 + v * 108;
    A.osc1.frequency.setTargetAtTime(f, t, 0.08);
    A.osc2.frequency.setTargetAtTime(f * 1.51, t, 0.08);
    A.sub.frequency.setTargetAtTime(f * 0.5, t, 0.12);
    A.engFilt.frequency.setTargetAtTime(520 + v * 2400, t, 0.1);
    A.engGain.gain.setTargetAtTime(alive ? 0.055 + v * 0.075 + (held ? 0.02 : 0) : 0.0, t, 0.1);

    var slip = Math.abs(slipRad || 0);
    var scr = Math.max(0, (slip - 0.08) / 0.55);
    A.tyreGain.gain.setTargetAtTime(alive ? Math.min(0.22, scr * 0.26) * Math.min(1, v * 1.6) : 0, t, 0.06);
    A.tyreFilt.frequency.setTargetAtTime(1400 + scr * 1400, t, 0.1);
    A.windGain.gain.setTargetAtTime(alive ? Math.min(0.10, v * 0.075) : 0, t, 0.15);
  };

  A.coin = function () {
    if (!A.ready || A.muted) return;
    var t = now();
    if (t - A.lastCoin < 0.045) return;
    A.lastCoin = t;
    var o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(1420, t + 0.07);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + 0.18);
  };

  A.crash = function (hard) {
    if (!A.ready || A.muted) return;
    var t = now();
    if (t - A.lastCrash < 0.2) return;
    A.lastCrash = t;
    // noise burst
    var n = A.ctx.createBufferSource(); n.buffer = A.noiseBuf;
    var nf = A.ctx.createBiquadFilter(); nf.type = 'lowpass';
    nf.frequency.setValueAtTime(hard ? 2600 : 1400, t);
    nf.frequency.exponentialRampToValueAtTime(220, t + 0.45);
    var ng = A.ctx.createGain();
    ng.gain.setValueAtTime(hard ? 0.55 : 0.25, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    n.connect(nf); nf.connect(ng); ng.connect(A.master);
    n.start(t); n.stop(t + 0.65);
    // low thump
    var o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + 0.55);
    if (A.engGain) A.engGain.gain.setTargetAtTime(0, t, 0.05);
  };

  A.ui = function () {
    if (!A.ready || A.muted) return;
    var t = now();
    var o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(520, t);
    o.frequency.exponentialRampToValueAtTime(700, t + 0.05);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + 0.1);
  };

  try { A.muted = localStorage.getItem('dl_mute') === '1'; } catch (e) {}

  window.DLA = A;
})();
