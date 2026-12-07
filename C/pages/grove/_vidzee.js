/* VidZee is the default player for the Scholar Grove Movies module.
   Grove builds its player URL from the title it opened; this file swaps that
   URL for VidZee's, so no extra source is added to Grove's menu and nothing in
   Grove's markup, styles or player is touched.

   PLAYER_PAGE is the page that actually plays: pages/grove/_player.html. It is
   a page of its own because the module bundles its own Scramjet engine, which
   rewrites any "~/sj/" address on a frame inside the module document to its own
   relay host - sky-ndedu.cfd, which answers 404, leaving a black frame. That
   rewrite cannot reach another document, so the address is handed to our page,
   which loads it through the same engine the browser tab uses (window.GP2).

   The frame is pinned: the first address a title gets is the one it keeps.
   Grove re-sets the player frame whenever it retries a dead source, and each
   of those re-sets reloaded the player and silently moved to another provider.
   A different title still plays; the same title, or the same address again,
   is ignored. */
(function () {
  var PLAYER = "https://player.vidzee.wtf/embed/";
  var PLAYER_PAGE = new URL("../../_player.html", location.href).href;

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

  function target(item) {
    var url = PLAYER + item.type + "/" + item.id;
    if (item.type === "tv" && item.s) url += "/" + item.s + "/" + (item.e || 1);
    return PLAYER_PAGE + "?url=" + encodeURIComponent(url);
  }

  var desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "src");
  var livePer = "";   /* "movie:603" - the title the frame is pinned to */
  var liveSrc = "";   /* the exact address the frame was last given */

  /* A new title is allowed; a repeat of the same one is not. */
  function key(item) {
    return item.type + ":" + item.id + (item.s ? "/" + item.s + "/" + (item.e || 1) : "");
  }

  Object.defineProperty(HTMLIFrameElement.prototype, "src", {
    configurable: true,
    enumerable: desc.enumerable,
    get: desc.get,
    set: function (value) {
      if (this.id !== "pl-iframe" || typeof value !== "string") {
        return desc.set.call(this, value);
      }
      if (value.indexOf(PLAYER_PAGE) === 0) {
        if (value === liveSrc) return; /* never reload the same page */
        liveSrc = value;
        return desc.set.call(this, value);
      }
      var found = parse(value);
      if (!found) return desc.set.call(this, value);
      var next = key(found);
      if (next === livePer) return; /* same title: keep the source, no reload */
      livePer = next;
      liveSrc = target(found);
      desc.set.call(this, liveSrc);
    }
  });

  /* Grove names its first source itself. That first source is the one this
     file redirects, so its label is corrected to say what is playing. */
  function relabel() {
    var menu = document.getElementById("src-menu");
    if (!menu) return;
    var first = menu.querySelector(".src-opt .nm");
    if (first && first.textContent !== "VidZee") first.textContent = "VidZee";
    var current = document.getElementById("src-cur");
    if (current && current.textContent !== "VidZee") current.textContent = "VidZee";
  }

  function watch() {
    var menu = document.getElementById("src-menu");
    if (!menu) return;
    new MutationObserver(relabel).observe(menu, { childList: true, subtree: true });
    relabel();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", watch, { once: true });
  } else {
    watch();
  }
})();
