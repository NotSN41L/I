/* Game Paradise v2 — service worker
 * Controller bundle provides $scramjetController.shouldRoute / .route.
 */
importScripts("/config.js");
importScripts("/controller/controller.sw.js");

var CFG = self.GP_CONFIG || {};
var PREFIX = CFG.prefix || "/~/sj/";
var PIXEL = "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";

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

function blockedDestination(dest, mode) {
  if (!dest) return false;
  if (matches(dest.hostname, CFG.blockHosts || [])) return true;
  if (matches(dest.hostname, CFG.adHosts || [])) return true;
  if (mode === "navigate") {
    var q = (dest.searchParams.get("q") || dest.searchParams.get("query") || "").toLowerCase();
    var list = CFG.blockPhrases || [];
    for (var i = 0; i < list.length; i++) {
      if (q && q.indexOf(list[i]) !== -1) return true;
    }
  }
  return false;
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

addEventListener("fetch", function (event) {
  if (!$scramjetController.shouldRoute(event)) return;

  var dest = decodeDest(event.request.url);

  if (blockedDestination(dest, event.request.mode)) {
    if (event.request.destination === "document" || event.request.mode === "navigate") {
      var back = event.request.referrer;
      if (back && back.indexOf("/" + PREFIX.replace(/^\//, "")) !== -1) {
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
