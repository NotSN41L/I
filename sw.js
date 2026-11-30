/* Game Paradise v2 — service worker
 * Controller bundle provides $scramjetController.shouldRoute / .route.
 *
 * Everything is resolved from this worker's own scope, so the same file works
 * at "/" and under a CDN subpath such as /gh/user/game.paradise@latest/.
 */
var SCOPE = self.registration.scope;
importScripts(new URL("config.js", SCOPE).href);
importScripts(new URL("controller/controller.sw.js", SCOPE).href);

var CFG = self.GP_CONFIG || {};
var PREFIX = CFG.prefix || "/~/sj/";
var PIXEL = "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";

/* The launch screen is inline in index.svg, and these files are cached so a
 * repeat visit paints it from disk instead of waiting on the network (and so
 * the interface comes back with it). The build stamps BUILD, which renames
 * the cache, so a new upload can never be served a previous version's files. */
var BUILD = "202611301316";
var SHELL_CACHE = "gp-shell-" + BUILD;
var SHELL_FILES = [
  "index.svg", "index.html", "app.svg", "app.html", "config.js",
  "links.json", "js/shell.js", "js/gp.js", "js/engine.js"
];

/* The launch video is the first thing on screen, so it is cached on first
 * view as well: the next visit starts it from disk. */
var MEDIA_CACHE = "gp-media-1";
var MEDIA_FILES = [
  "https://cdn.jsdelivr.net/gh/Zalecishavocwasmttaken/newtestingstuff@main/gpv2startupanim.mp4"
];

function mediaResponse(request) {
  /* Range requests are left to the network: a partial response cannot be
     stored, and the browser only asks for ranges once it has the whole file. */
  if (request.headers.has("range")) return fetch(request);
  return caches.open(MEDIA_CACHE).then(function (cache) {
    return cache.match(request).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (res) {
        if (res && res.status === 200) cache.put(request, res.clone());
        return res;
      });
    });
  });
}

addEventListener("install", function (event) {
  event.waitUntil((async function () {
    var cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL_FILES.map(function (name) {
      var url = new URL(name, SCOPE).href;
      return fetch(url, { cache: "reload" }).then(function (res) {
        if (res && res.ok) return cache.put(url, res.clone());
      }).catch(function () { /* a missing optional file is not fatal */ });
    }));
    await self.skipWaiting();
  })());
});

addEventListener("activate", function (event) {
  event.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (key) {
      if (key.indexOf("gp-shell-") === 0 && key !== SHELL_CACHE) return caches.delete(key);
    }));
    await self.clients.claim();
  })());
});

/* Serve a cached shell file immediately and refresh it in the background: the
 * page and its loading screen appear at once, and the next load gets whatever
 * changed. */
function shellResponse(event, request) {
  return caches.open(SHELL_CACHE).then(function (cache) {
    return cache.match(request).then(function (hit) {
      if (!hit) return fetch(request);
      var refresh = fetch(new Request(request.url, { credentials: "same-origin" }))
        .then(function (res) {
          if (res && res.ok) cache.put(request, res.clone());
        }).catch(function () { /* offline: keep the cached copy */ });
      event.waitUntil(refresh);
      return hit;
    });
  });
}

function matches(host, list) {
  host = String(host || "").toLowerCase();
  if (!host) return false;
  for (var i = 0; i < list.length; i++) {
    var b = list[i];
    if (host === b || host.slice(-(b.length + 1)) === "." + b) return true;
  }
  return false;
}

function decodeDest(raw) {
  try {
    var path = new URL(raw).pathname;
    var at = path.indexOf(PREFIX);
    if (at === -1) return null;
    var parts = path.slice(at + PREFIX.length).split("/");
    var enc = parts.slice(2).join("/");
    for (var n = 0; n < 2 && enc; n++) {
      try { enc = decodeURIComponent(enc); } catch (e) { break; }
    }
    if (!/^https?:\/\//i.test(enc)) return null;
    return new URL(enc);
  } catch (e) {
    return null;
  }
}

/* Words in the path, so "porn" in /porn/ or /best-porn-site is caught while
   "sussex" is not. */
function pathWords(dest) {
  try {
    return decodeURIComponent(dest.pathname).toLowerCase().split(/[^a-z0-9]+/);
  } catch (e) {
    return dest.pathname.toLowerCase().split(/[^a-z0-9]+/);
  }
}

function phraseHit(text, words) {
  var list = CFG.blockPhrases || [];
  for (var i = 0; i < list.length; i++) {
    var phrase = list[i];
    if (!phrase) continue;
    if (phrase.indexOf(" ") !== -1) {
      if (text && text.indexOf(phrase) !== -1) return true;
    } else if (words && words.indexOf(phrase) !== -1) {
      return true;
    }
  }
  return false;
}

function blockedDestination(dest, mode) {
  if (!dest) return false;
  if (matches(dest.hostname, CFG.blockHosts || [])) return true;
  if (matches(dest.hostname, CFG.adHosts || [])) return true;
  if (mode === "navigate") {
    var q = "";
    try {
      q = (dest.searchParams.get("q") || dest.searchParams.get("query") || "").toLowerCase();
    } catch (e) { /* ignore */ }
    if (phraseHit(q, pathWords(dest))) return true;
  }
  return false;
}

/* Sites that are never proxied. roblox.com is the bundled WebBlox build, so a
   link to it from inside a proxied page lands on the same local app. */
function isDirectHost(host) {
  return matches(host, CFG.directHosts || []);
}

function localApp() {
  try {
    return new URL(CFG.robloxApp || "roblox/index.html", SCOPE).href;
  } catch (e) {
    return new URL("roblox/index.html", SCOPE).href;
  }
}

function emptiness(destination) {
  if (destination === "script") {
    return new Response("", { status: 200, headers: { "content-type": "text/javascript" } });
  }
  if (destination === "style") {
    return new Response("", { status: 200, headers: { "content-type": "text/css" } });
  }
  if (destination === "image") {
    var bytes = Uint8Array.from(atob(PIXEL), function (c) { return c.charCodeAt(0); });
    return new Response(bytes, { status: 200, headers: { "content-type": "image/gif" } });
  }
  return new Response(null, { status: 204 });
}

function adHost(dest) {
  return !!dest && matches(dest.hostname, CFG.adHosts || []);
}

/* A page that has just registered this worker is not controlled by it until
 * the next navigation, which leaves the engine unable to intercept the very
 * first navigation. The page asks for a claim when it sees no controller. */
addEventListener("message", function (event) {
  if (event.data && event.data.__gpClaim) {
    event.waitUntil(self.clients.claim());
  }
});

addEventListener("fetch", function (event) {
  var request = event.request;

  if (request.method === "GET" && MEDIA_FILES.indexOf(request.url) !== -1) {
    event.respondWith(mediaResponse(request));
    return;
  }

  if (request.method === "GET" && request.url.indexOf(SCOPE) === 0) {
    var rel = request.url.slice(SCOPE.length).split("?")[0].split("#")[0];
    if (SHELL_FILES.indexOf(rel) !== -1) {
      event.respondWith(shellResponse(event, request));
      return;
    }
  }

  if (!$scramjetController.shouldRoute(event)) return;

  var dest = decodeDest(event.request.url);
  var navigate = event.request.mode === "navigate" || event.request.destination === "document";

  if (dest && navigate && isDirectHost(dest.hostname)) {
    event.respondWith(Response.redirect(localApp(), 302));
    return;
  }

  if (blockedDestination(dest, event.request.mode)) {
    if (navigate) {
      var back = event.request.referrer;
      if (back && back.indexOf(PREFIX) !== -1) {
        try {
          event.respondWith(Response.redirect(back, 302));
          return;
        } catch (e) { /* fall through */ }
      }
      event.respondWith(new Response("", { status: 204 }));
      return;
    }
    event.respondWith(emptiness(event.request.destination));
    return;
  }

  if (adHost(dest)) {
    event.respondWith(emptiness(event.request.destination));
    return;
  }

  event.respondWith($scramjetController.route(event));
});
