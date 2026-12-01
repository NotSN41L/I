/* Game Paradise v2 on jsDelivr: service worker.
 *
 * sw.js (the original) cannot run from /gh/<user>/<repo>@<branch>/: it imports
 * "/config.js" and "/controller/..." from the host root and claims scope "/".
 * This file does the same job from its own folder, the way weblox's sw.js does:
 *   - registered at its own directory as scope, so jsDelivr accepts it;
 *   - routes the proxy prefix (under that directory) to the Scramjet controller;
 *   - applies the same block / ad-host rules as sw.js;
 *   - puts the isolation headers (COOP/COEP) on pages and workers, because
 *     jsDelivr ignores the _headers file;
 *   - serves .html pages with the right type (jsDelivr sends them as text/plain).
 */
importScripts("config.js");

var BASE = new URL("./", self.location.href).pathname;
self.GP_CONFIG = self.GP_CONFIG || {};
self.GP_CONFIG.prefix = BASE + "~/sj/";

importScripts("controller/controller.sw.js");

var CFG = self.GP_CONFIG;
var PREFIX = CFG.prefix;
var PIXEL = "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
var HTML = /\.html?$/i;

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
  if (destination === "script") return new Response("", { status: 200, headers: { "content-type": "text/javascript" } });
  if (destination === "style") return new Response("", { status: 200, headers: { "content-type": "text/css" } });
  if (destination === "image") {
    var bytes = Uint8Array.from(atob(PIXEL), function (c) { return c.charCodeAt(0); });
    return new Response(bytes, { status: 200, headers: { "content-type": "image/gif" } });
  }
  return new Response(null, { status: 204 });
}

/* Same headers the _headers file asks for on a normal host. */
function isolate(res) {
  if (!res || res.type === "opaque" || res.type === "opaqueredirect" || res.status === 0) return res;
  var headers = new Headers(res.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: headers });
}

function asDocument(res) {
  if (!res || !res.ok || /^text\/html\b/i.test(res.headers.get("content-type") || "")) return res;
  var headers = new Headers(res.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.delete("content-encoding");
  headers.delete("content-length");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: headers });
}

addEventListener("fetch", function (event) {
  var req = event.request;

  /* 1. Proxied pages and their sub-requests (same rules as sw.js). */
  if ($scramjetController.shouldRoute(event)) {
    var dest = decodeDest(req.url);
    if (blockedDestination(dest, req.mode)) {
      if (req.destination === "document" || req.mode === "navigate") {
        var back = req.referrer;
        if (back && back.indexOf(PREFIX) !== -1) {
          try { event.respondWith(Response.redirect(back, 302)); return; } catch (e) { /* fall through */ }
        }
        event.respondWith(new Response("", { status: 204 }));
        return;
      }
      event.respondWith(emptiness(req.destination));
      return;
    }
    event.respondWith($scramjetController.route(event));
    return;
  }

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  /* 2. This site's own pages: isolation headers, and html served as html. */
  if (req.mode === "navigate") {
    var doc = new URL(url.href);
    if (doc.pathname.endsWith("/")) doc.pathname += "index.svg";
    var fixType = HTML.test(doc.pathname);
    event.respondWith(
      (fixType && doc.href !== req.url ? fetch(doc.href, { credentials: "same-origin" }) : fetch(req))
        .then(function (res) { return isolate(fixType ? asDocument(res) : res); })
    );
    return;
  }

  /* Workers started by the page need the same embedder policy. */
  if (req.destination === "worker" || req.destination === "sharedworker") {
    event.respondWith(fetch(req).then(isolate));
  }
});
