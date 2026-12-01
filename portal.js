/* Portal adapter: Playgama Bridge (https://wiki.playgama.com/playgama/bridge-sdk).
 * The Bridge script is the first script in <head> and bridge.initialize() settles before this file loads.
 * Storage goes through bridge.storage only: Playgama forbids writing player data to localStorage.
 * Standalone (no bridge, e.g. the desktop shell) it keeps the session in memory and leaves the
 * game's own localStorage fallback alone.
 * (c) 2026 Murabyte */
(function () {
  'use strict';
  var mem = {};

  function bridge() {
    try { return (window.bridge && window.bridge.storage && window.bridge.storage.get) ? window.bridge : null; } catch (e) { return null; }
  }
  function toStr(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'string') return v;
    if (typeof v === 'object') { try { return JSON.stringify(v); } catch (e) { return null; } }
    return String(v);
  }
  function norm(map, keys) {
    var out = {};
    if (!map || typeof map !== 'object') return out;
    if (Object.prototype.toString.call(map) === '[object Array]') {
      for (var i = 0; i < keys.length; i++) { var v = toStr(map[i]); if (v !== null) out[keys[i]] = v; }
      return out;
    }
    for (var j = 0; j < keys.length; j++) { var w = toStr(map[keys[j]]); if (w !== null) out[keys[j]] = w; }
    return out;
  }

  var P = {
    name: 'playgama',
    language: '',
    storageGet: function (keys, cb) {
      keys = keys || [];
      var done = false;
      function finish(obj) { if (done) return; done = true; try { cb(obj || {}); } catch (e) {} }
      var b = bridge();
      if (!b) { finish(norm(mem, keys)); return; }
      setTimeout(function () { finish(norm(mem, keys)); }, 2500);   // never leave the save dead
      try {
        var r = b.storage.get(keys, false);
        if (r && r.then) r.then(function (v) { finish(norm(v, keys)); }, function () { finish(norm(mem, keys)); });
        else finish(norm(null, keys));
      } catch (e) { finish(norm(mem, keys)); }
    },
    storageSet: function (obj) {
      var keys = [], vals = [];
      Object.keys(obj || {}).forEach(function (k) { keys.push(k); vals.push(String(obj[k])); mem[k] = String(obj[k]); });
      if (!keys.length) return;
      var b = bridge();
      if (!b) return;
      var flush = function () { try { if (b.storage.flush) b.storage.flush(); } catch (e) {} };
      try {
        var r = b.storage.set(keys, vals);
        if (r && r.then) r.then(flush, function () {});
        else flush();
      } catch (e) {}
    },
    gameReady: function () {
      try {
        if (window.bridge && window.bridge.platform && window.bridge.platform.sendMessage) window.bridge.platform.sendMessage('game_ready');
      } catch (e) {}
    }
  };

  try { P.language = (window.bridge && window.bridge.platform && window.bridge.platform.language) || ''; } catch (e) {}

  window.Portal = P;
})();
