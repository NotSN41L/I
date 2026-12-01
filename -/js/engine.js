/* Game Paradise v2 — engine boot order
 *
 * The interface has to win the race. This file is the only engine file the
 * page loads up front; it installs a seam so an early click still works, and
 * it downloads Scramjet + Wisp in the background only after the interface has
 * painted, the home game data has been requested and every tab script has
 * run.
 *
 * Order: shell -> games -> tabs -> engine.
 */
(function () {
  "use strict";

  var CHAIN = [
    "config.js",
    "scramjet/scramjet.js",
    "controller/controller.api.js",
    "clients/libcurl/index.js",
    "js/gp.js"
  ];

  var chain = null;
  var started = false;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement("script");
      el.src = src;
      el.async = false;
      el.addEventListener("load", function () { resolve(src); });
      el.addEventListener("error", function () { reject(new Error("could not load " + src)); });
      (document.body || document.head || document.documentElement).appendChild(el);
    });
  }

  function ensure() {
    if (chain) return chain;
    chain = CHAIN.reduce(function (queue, src) {
      return queue.then(function () { return loadScript(src); });
    }, Promise.resolve()).catch(function (err) {
      chain = null;
      self.GP2Engine.lastError = err && err.message ? err.message : String(err);
      throw err;
    });
    return chain;
  }

  /* Every navigation goes through here until gp.js takes the seam over, so a
     click that lands while the engine is still downloading waits for it
     instead of escaping to the old relay. */
  function gated(frameEl, url) {
    return ensure().then(function () {
      var next = self.GPProxy && self.GPProxy.loadPage;
      if (!next || next === gated) return false;
      return next(frameEl, url);
    }).catch(function (err) {
      console.warn("[engine]", err && err.message ? err.message : err);
      return false;
    });
  }

  function install() {
    var api = self.GPProxy;
    if (!api || typeof api.loadPage !== "function" || api.__engineGate) return false;
    api.loadPage = gated;
    api.__engineGate = true;
    return true;
  }

  function whenIdle(fn) {
    if (typeof self.requestIdleCallback === "function") {
      self.requestIdleCallback(fn, { timeout: 2500 });
    } else {
      setTimeout(fn, 500);
    }
  }

  function start() {
    if (started) return;
    started = true;
    self.GP2Engine.started = true;
    ensure().catch(function () { /* the next navigation retries */ });
  }

  function arm() {
    /* A short grace period after load: home tiles and the tab scripts get the
       network and the main thread first. */
    window.addEventListener("load", function () {
      setTimeout(function () { whenIdle(start); }, 700);
    }, { once: true });

    /* Opening the browser tab before that is permission to start now. */
    ["pointerdown", "keydown"].forEach(function (type) {
      window.addEventListener(type, function (event) {
        var target = event.target;
        if (!target || !target.closest) return;
        if (!target.closest('[data-tab="browser"], #web-browser, #wb-form, #wb-url')) return;
        start();
      }, { capture: true, passive: true });
    });
  }

  self.GP2Engine = {
    ensure: ensure,
    start: start,
    started: false,
    lastError: null
  };

  if (!install()) {
    var tries = 0;
    var timer = setInterval(function () {
      if (install() || ++tries > 200) clearInterval(timer);
    }, 50);
  }

  arm();
})();
