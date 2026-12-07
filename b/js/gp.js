/* Game Paradise v2 — engine bridge
 *
 * The whole interface is v1's (app.html). This file does one job: replace
 * the transport underneath it. v1's tabbed browser calls
 * GPProxy.loadPage(frameEl, url); we answer that with Scramjet + Wisp
 * instead of the relay gateway.
 */
(function () {
  "use strict";

  var CFG = self.GP_CONFIG || {};
  var frames = new WeakMap();
  var controller = null;
  var booting = null;
  var worker = null;

  /* ---------------- blocked list (silent) ---------------- */

  function hostBlocked(host, list) {
    host = String(host || "").toLowerCase();
    if (!host) return false;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (host === b || host.slice(-(b.length + 1)) === "." + b) return true;
    }
    return false;
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
  }

  function phraseBlocked(text) {
    text = String(text || "").toLowerCase();
    var list = CFG.blockPhrases || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && text.indexOf(list[i]) !== -1) return true;
    }
    return false;
  }

  function isBlocked(url) {
    if (hostBlocked(hostOf(url), CFG.blockHosts || [])) return true;
    try {
      var q = new URL(url).searchParams.get("q");
      if (q && phraseBlocked(q)) return true;
    } catch (e) { /* not a search */ }
    return false;
  }

  /* ---------------- wisp ---------------- */

  function absoluteWs(url) {
    if (/^wss?:\/\//i.test(url)) return url;
    var scheme = location.protocol === "https:" ? "wss://" : "ws://";
    return scheme + location.host + (url.charAt(0) === "/" ? url : "/" + url);
  }

  function probe(url, timeout) {
    return new Promise(function (resolve) {
      var settled = false;
      var socket = null;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { if (socket) socket.close(); } catch (e) { /* ignore */ }
        resolve(null);
      }, timeout);

      function finish(value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { if (socket) socket.close(); } catch (e) { /* ignore */ }
        resolve(value);
      }

      try {
        socket = new WebSocket(url);
        socket.onopen = function () { finish(url); };
        socket.onerror = function () { finish(null); };
      } catch (e) {
        clearTimeout(timer);
        resolve(null);
      }
    });
  }

  async function chooseWisp() {
    var list = (CFG.wispServers && CFG.wispServers.length ? CFG.wispServers : ["/wisp/"]).map(absoluteWs);
    for (var i = 0; i < list.length; i++) {
      var ok = await probe(list[i], 2500);
      if (ok) return ok;
    }
    return list[0];
  }

  /* ---------------- engine ---------------- */

  function say(text) {
    ["wb-status", "proxy-status"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = text;
    });
  }

  function waitForControl() {
    if (navigator.serviceWorker.controller) return Promise.resolve(navigator.serviceWorker.controller);
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(done, 10000);
      function done() {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(navigator.serviceWorker.controller || null);
      }
      navigator.serviceWorker.addEventListener("controllerchange", done);
    });
  }

  function seekWorker() {
    if (!worker) {
      worker = navigator.serviceWorker.register("sw.js", { scope: "/" }).catch(function (err) {
        worker = null;
        throw err;
      });
    }
    return worker;
  }

  function boot() {
    if (booting) return booting;
    booting = (async function () {
      say("Connecting");
      await seekWorker();
      await navigator.serviceWorker.ready;
      var sw = await waitForControl();
      if (!sw) throw new Error("service worker is not active");

      var Transport = self.LibcurlTransport && self.LibcurlTransport.LibcurlClient;
      var Controller = self.$scramjetController && self.$scramjetController.Controller;
      if (!Transport || !Controller) throw new Error("engine files are missing");

      var wisp = await chooseWisp();
      controller = new Controller({ serviceworker: sw, transport: new Transport({ wisp: wisp }) });
      await controller.wait();
      say("Ready");
      return controller;
    })().catch(function (err) {
      booting = null;
      say("No connection");
      throw err;
    });
    return booting;
  }

  /* ---------------- the seam ---------------- */

  /* Settings (js/shell.js) writes the chosen engine here; DuckDuckGo is the
     default when nothing has been picked yet. */
  function searchTemplate() {
    var engines = {
      duckduckgo: "https://duckduckgo.com/?q={q}",
      google: "https://www.google.com/search?q={q}",
      brave: "https://search.brave.com/search?q={q}"
    };
    try {
      var picked = localStorage.getItem("gp-search-engine");
      if (picked && engines[picked]) return engines[picked];
    } catch (e) { /* private mode */ }
    return CFG.search || engines.duckduckgo;
  }

  function normalize(input) {
    var raw = String(input || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^\/\//.test(raw)) return "https:" + raw;
    if (/\s/.test(raw) || !/\./.test(raw)) {
      return searchTemplate().replace("{q}", encodeURIComponent(raw));
    }
    return "https://" + raw;
  }

  function loadPage(frameEl, url) {
    var target = normalize(url);
    if (!target || isBlocked(target)) return Promise.resolve(false);

    /* Whitelisted hosts load straight into the frame: same behaviour as
       v1's passthrough, and what keeps the Roblox shortcut off the proxy. */
    var proxied = true;
    try { proxied = self.GPProxy.shouldProxy(target); } catch (e) { proxied = true; }
    if (!proxied) {
      try {
        frameEl.removeAttribute("srcdoc");
        frameEl.removeAttribute("src");
        /* Credentialless so a direct site is never rejected by the page's own
           CORP header, which would otherwise fight our cross-origin isolation. */
        frameEl.setAttribute("credentialless", "");
        frameEl.src = target;
      } catch (e) { return Promise.resolve(false); }
      return Promise.resolve(true);
    }

    return boot().then(function (ctl) {
      var frame = frames.get(frameEl);
      if (!frame) {
        frame = ctl.createFrame(frameEl);
        frames.set(frameEl, frame);
      }
      frame.go(target);
      return true;
    }).catch(function (err) {
      console.warn("[engine]", err && err.message ? err.message : err);
      return false;
    });
  }

  function install() {
    if (!self.GPProxy || self.GPProxy.__engine) return false;
    self.GPProxy.__engine = true;
    self.GPProxy.loadPage = loadPage;
    /* Everything else on GPProxy stays v1's. In particular shouldProxy() must
       keep answering false for CDN hosts: the g4mes viewer uses that answer to
       fetch a jsdelivr page and inject its HTML into the frame, and claiming
       those URLs here sends them to the old relay instead, which is dead. */
    return true;
  }

  if (!install()) {
    var tries = 0;
    var tick = setInterval(function () {
      if (install() || ++tries > 100) clearInterval(tick);
    }, 50);
  }

  seekWorker().catch(function () { /* boot retries on first navigation */ });

  self.GP2 = {
    boot: boot,
    loadPage: loadPage,
    get controller() { return controller; }
  };
})();
