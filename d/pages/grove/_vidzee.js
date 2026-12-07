/* Movies module glue for the Scholar Grove page.
 *
 * Two jobs, both only on this page:
 *
 * 1. ONE SOURCE, NEVER REFRESHED.
 *    Grove ships several providers and re-opens the player every 15 seconds
 *    when the frame it opened does not report back (our player is the proxied
 *    VidZee page, so it never reports). Each of those re-opens replaced the
 *    iframe and restarted the film, and moved on to another provider.
 *    So the module's own frame is never given an address at all, and the film
 *    plays in a frame this file owns. The module can keep cycling whatever it
 *    likes; nothing it does can touch the frame that is playing, and the same
 *    title is never loaded twice. The source picker is hidden: there is one
 *    source.
 *
 * 2. NO ADULT TITLES.
 *    Every tile carries data-type/data-id (TMDB). Each one is checked against
 *    TMDB; an adult title, an X / XXX / NC-17 / R18 certificate, adult
 *    keywords, or an adult word in the title takes the tile out of the
 *    catalogue. Results are cached, so the check runs once per title.
 */
(function () {
  "use strict";

  var PLAYER = "https://player.vidzee.wtf/embed/";
  var PLAYER_PAGE = new URL("../../_player.html", location.href).href;
  var TMDB_KEY = "2713804610e1e236b1cf44bfac3a7776";

  /* ---------------- styles (this page only) ---------------- */

  var style = document.createElement("style");
  style.id = "vz-style";
  style.textContent = [
    "#pl-iframe{display:none!important}",
    "#src-btn,#src-menu,#pl-next-src{display:none!important}",
    ".player-frame{position:relative!important}",
    "#vz-frame{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000;display:block;z-index:4}",
    ".tile.vz-blocked{display:none!important}"
  ].join("\n");
  (document.head || document.documentElement).appendChild(style);

  /* ---------------- address parsing ---------------- */

  function parse(url) {
    if (typeof url !== "string" || !url) return null;
    var match = url.match(/\/(movie|tv)\/(\d{1,8})(?:\/(\d{1,4})\/(\d{1,4}))?/);
    if (match) return { type: match[1], id: match[2], s: match[3], e: match[4] };
    match = url.match(/embedtv\/(\d{1,8})/);
    if (match) {
      var season = url.match(/[?&]s(?:eason)?=(\d{1,4})/);
      var episode = url.match(/[?&]e(?:pisode)?=(\d{1,4})/);
      return { type: "tv", id: match[1], s: season && season[1], e: episode && episode[1] };
    }
    match = url.match(/[?&](?:video_id|tmdb_id|id)=(\d{1,8})/);
    if (match) {
      return { type: /[?&](?:tv|t|type)=(?:1|tv)/.test(url) ? "tv" : "movie", id: match[1] };
    }
    return null;
  }

  function keyOf(item) {
    return item.type + ":" + item.id + (item.s ? "/" + item.s + "/" + (item.e || 1) : "");
  }

  function vidzeeUrl(item) {
    var url = PLAYER + item.type + "/" + item.id;
    if (item.type === "tv" && item.s) url += "/" + item.s + "/" + (item.e || 1);
    return url;
  }

  /* ---------------- the one player ---------------- */

  var live = "";    /* the title playing now */
  var want = "";    /* the address this file last gave its own frame */
  var frame = null;

  function holder() {
    return document.querySelector("#player-ov .player-frame") || document.getElementById("player-ov");
  }

  function ownFrame() {
    var host = holder();
    if (!host) return null;
    if (!frame) {
      frame = document.createElement("iframe");
      frame.id = "vz-frame";
      frame.setAttribute("allow", "autoplay; fullscreen; encrypted-media");
    }
    if (frame.parentNode !== host) host.appendChild(frame);
    return frame;
  }

  function load(item) {
    var target = PLAYER_PAGE + "?url=" + encodeURIComponent(vidzeeUrl(item));
    if (target === want) return;
    var el = ownFrame();
    if (!el) return;
    want = target;
    el.src = target;
  }

  function stop() {
    live = "";
    want = "";
    if (frame && frame.parentNode) {
      try { frame.src = "about:blank"; } catch (error) { /* ignore */ }
    }
  }

  /* Every address the module tries to give its player is swallowed: it never
     loads anything, so it cannot play a second soundtrack or force a reload.
     A title it has not opened yet starts here, in the frame this file owns. */
  function written(value) {
    var found = typeof value === "string" ? parse(value) : null;
    if (!found) {
      if (!value || /^about:blank$/i.test(String(value))) stop();
      return;
    }
    var key = keyOf(found);
    if (key === live) return;          /* same title: never reload it */
    if (adultCache[key] === 1) { stop(); return; }
    live = key;
    load(found);
  }

  var srcDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "src");
  Object.defineProperty(HTMLIFrameElement.prototype, "src", {
    configurable: true,
    enumerable: srcDesc.enumerable,
    get: srcDesc.get,
    set: function (value) {
      if (this.id === "pl-iframe") { written(value); return; }
      return srcDesc.set.call(this, value);
    }
  });

  var setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (name === "src" && this.tagName === "IFRAME" && this.id === "pl-iframe") {
      written(value);
      return;
    }
    return setAttribute.call(this, name, value);
  };

  function watchOverlay() {
    var overlay = document.getElementById("player-ov");
    if (!overlay) return;
    new MutationObserver(function () {
      if (!overlay.classList.contains("show")) stop();
    }).observe(overlay, { attributes: true, attributeFilter: ["class"] });
  }

  /* ---------------- no adult titles ---------------- */

  var ADULT_WORD = /(^|[^a-z])(porn|porno|pornography|hentai|xxx|nsfw|rule ?34|onlyfans)([^a-z]|$)/i;
  var ADULT_KEYWORD = /(porn|pornograph|hentai|explicit sex|sexploitation|adult film|nsfw)/i;
  /* 17 and up goes. The US rating decides whenever TMDB has one, because a
     country's "18+" often marks an ordinary action film (Turkey rates Blade
     Runner 2099 18+ and the US TV-14). With no US rating, a 18/18+/R18/19
     elsewhere is enough. Death Note's own level (TV-14, PG-13, 15) stays. */
  var US_ADULT = /^(r|nc-17|nc17|x|xxx|tv-ma)$/i;
  var OTHER_ADULT = /^(nc-17|nc17|x|xxx|r18|r18\+|18|18\+|19)$/i;

  var STORE = "vz-adult-v3";
  var adultCache = {};
  try { adultCache = JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch (error) { adultCache = {}; }

  function remember(key, bad) {
    adultCache[key] = bad ? 1 : 0;
    try { localStorage.setItem(STORE, JSON.stringify(adultCache)); } catch (error) { /* private mode */ }
  }

  function ratings(data, type) {
    var us = [];
    var other = [];
    function add(country, value) {
      value = value ? String(value).trim() : "";
      if (!value) return;
      (country === "US" ? us : other).push(value);
    }
    if (type === "movie") {
      ((data.release_dates && data.release_dates.results) || []).forEach(function (country) {
        (country.release_dates || []).forEach(function (entry) {
          if (entry) add(country.iso_3166_1, entry.certification);
        });
      });
    } else {
      ((data.content_ratings && data.content_ratings.results) || []).forEach(function (country) {
        add(country.iso_3166_1, country.rating);
      });
    }
    return { us: us, other: other };
  }

  function keywords(data) {
    var group = data.keywords || {};
    var list = group.keywords || group.results || [];
    return list.map(function (entry) { return entry && entry.name ? entry.name : String(entry); });
  }

  function isAdult(data, type, title) {
    if (!data) return false;
    if (data.adult === true) return true;
    var marks = ratings(data, type);
    if (marks.us.length) {
      if (marks.us.some(function (cert) { return US_ADULT.test(cert); })) return true;
    } else if (marks.other.some(function (cert) { return OTHER_ADULT.test(cert); })) {
      return true;
    }
    if (keywords(data).some(function (word) { return ADULT_KEYWORD.test(word); })) return true;
    var text = [data.title, data.name, data.original_title, data.original_name, data.overview, title]
      .filter(Boolean).join(" ");
    return ADULT_WORD.test(text);
  }

  /* ---------------- TMDB, through the app's proxy ---------------- */

  var TMDB = "https://api.themoviedb.org/3/";
  var stats = { engine: false, proxy: 0, direct: 0, failed: 0 };
  try { window.__vzStats = stats; } catch (error) { /* ignore */ }

  /* The desktop's engine (js/gp.js) owns the tab's Scramjet controller, and it
     answers for the whole tab. Three small hidden frames borrow it: each one
     is handed a TMDB address, the worker swaps it for the proxied address,
     the wisp transport brings the JSON back, and the frame's own document is
     the reply. Fetching the proxied address directly does not work (the
     worker only answers a frame's navigation), which is why the reply is read
     out of the frame instead. */
  function engine() {
    var page = null;
    try { page = window.top; } catch (error) { return null; }
    if (!page || page === window) return null;
    return page.GP2 && typeof page.GP2.boot === "function" ? page.GP2 : null;
  }

  var pool = null;
  var waiting = [];
  var proxyBoot = null;
  var proxyFails = 0;
  var proxyPaused = 0;

  /* The frames have to live in the desktop document, not in this module's
     document: Grove's own Scramjet rewrites every "~/sj/" frame inside its
     document to sky-ndedu.cfd, which answers 404. In the desktop document that
     rewrite does not exist and the address stays on our engine's proxy. */
  function slots(controller) {
    if (pool) return pool;
    var host = document;
    try { if (window.top && window.top.document) host = window.top.document; } catch (error) { host = document; }
    pool = [];
    for (var i = 0; i < 3; i++) {
      var frame = host.createElement("iframe");
      frame.className = "vz-proxy-slot";
      frame.setAttribute("aria-hidden", "true");
      frame.style.cssText = "position:fixed;left:-40px;top:-40px;width:2px;height:2px;opacity:0;pointer-events:none;border:0";
      host.body.appendChild(frame);
      pool.push({ frame: frame, worker: controller.createFrame(frame), busy: false });
    }
    return pool;
  }

  function take(controller) {
    var list = slots(controller);
    for (var i = 0; i < list.length; i++) {
      if (!list[i].busy) { list[i].busy = true; return Promise.resolve(list[i]); }
    }
    return new Promise(function (resolve) { waiting.push(resolve); });
  }

  function give(slot) {
    var next = waiting.shift();
    if (next) { next(slot); return; }
    slot.busy = false;
  }

  function throughProxy(api, url) {
    if (Date.now() - proxyPaused < 60000) return Promise.reject(new Error("proxy paused"));
    return (proxyBoot || (proxyBoot = Promise.resolve(api.boot()))).then(function (controller) {
      return take(controller).then(function (slot) {
        return new Promise(function (resolve, reject) {
          var settled = false;
          var timer = setTimeout(function () { finish(new Error("proxy timeout")); }, 20000);
          function finish(error, data) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            slot.frame.removeEventListener("load", arrived);
            give(slot);
            if (error) reject(error);
            else resolve(data);
          }
          function arrived() {
            var text = "";
            try { text = slot.frame.contentDocument ? slot.frame.contentDocument.documentElement.textContent : ""; } catch (error) { text = ""; }
            if (!text) return finish(new Error("proxy empty"));
            var data;
            try { data = JSON.parse(text); } catch (error) { return finish(new Error("proxy not json")); }
            finish(null, data);
          }
          slot.frame.addEventListener("load", arrived);
          slot.worker.go(url);
        });
      });
    }).then(function (data) {
      proxyFails = 0;
      return data;
    }, function (error) {
      if (++proxyFails >= 4) proxyPaused = Date.now();
      throw error;
    });
  }

  /* Proxied first, so a blocked api.themoviedb.org does not matter; direct
     second, for the page opened outside the desktop (no engine to borrow). */
  function tmdb(path) {
    var url = TMDB + path;
    var api = engine();
    stats.engine = !!api;
    var first = api ? throughProxy(api, url) : Promise.reject(new Error("no engine"));
    return first.then(function (data) {
      stats.proxy++;
      return data;
    }).catch(function () {
      return fetch(url, { cache: "force-cache" }).then(function (response) {
        if (!response.ok) throw new Error("direct " + response.status);
        return response.json();
      }).then(function (data) {
        stats.direct++;
        return data;
      });
    });
  }

  function hide(tile) {
    tile.classList.add("vz-blocked");
    tile.setAttribute("aria-hidden", "true");
  }

  function details(tile) {
    var type = (tile.dataset.type || "movie").toLowerCase() === "tv" ? "tv" : "movie";
    var id = tile.dataset.id || "";
    if (!/^\d{1,8}$/.test(id)) return null;
    return { type: type, id: id, key: type + ":" + id };
  }

  var queue = [];
  var running = 0;
  var LIMIT = 5;

  function start(tile) {
    var item = details(tile);
    if (!item) return;
    var name = (tile.querySelector(".nm") || {}).textContent || "";
    if (adultCache[item.key] === 1) { hide(tile); return; }
    if (ADULT_WORD.test(name)) { hide(tile); remember(item.key, true); return; }
    if (adultCache[item.key] === 0) return;

    running++;
    tmdb(
      item.type + "/" + item.id +
      "?api_key=" + TMDB_KEY +
      "&append_to_response=" + (item.type === "movie" ? "release_dates" : "content_ratings") + ",keywords"
    )
      .then(function (data) {
        var bad = isAdult(data, item.type, name);
        remember(item.key, bad);
        if (bad) hide(tile);
        else if (tile.classList.contains("vz-blocked")) tile.classList.remove("vz-blocked");
      })
      .catch(function () {
        stats.failed++;
        /* offline or blocked with no engine: leave the tile as it is */
      })
      .then(function () { running--; pump(); });
  }

  function pump() {
    while (running < LIMIT && queue.length) start(queue.shift());
  }

  function scan() {
    var tiles = document.querySelectorAll(".tile[data-id]");
    for (var i = 0; i < tiles.length; i++) {
      var tile = tiles[i];
      if (tile.dataset.vzSeen) continue;
      tile.dataset.vzSeen = "1";
      queue.push(tile);
    }
    pump();
  }

  function watchCatalogue() {
    var content = document.getElementById("content");
    if (!content) return;
    scan();
    var timer = 0;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(scan, 250);
    }).observe(content, { childList: true, subtree: true });
  }

  function init() {
    watchOverlay();
    watchCatalogue();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
