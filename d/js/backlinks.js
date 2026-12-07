/* Game Paradise v2 — backlinks
 *
 * The mirror lists that used to hang off the old sidebar "Links" button (Fern,
 * GN-Math, DuckMath, Breeze, Xylora, DogeUb, ...) are a view of the Games app
 * now: this file fills the "Links" tab in the Steam window (Featured,
 * Library, Recent, Links) with the list, and keeps the old "Links" category
 * inside the games shelf as a fallback for an app.html without that tab.
 *
 * The list itself is data, not code. It is read from links.json next to this
 * file, or from whatever URLs config.js lists in backlinkSources - so it can
 * live on GitHub and be served by jsDelivr, and edited without touching the
 * site:
 *
 *   // config.js
 *   backlinkSources: ["https://cdn.jsdelivr.net/gh/USER/REPO@main/links.json"]
 *
 * Every link opens through the about:blank cloak used elsewhere in the shell:
 * a blank tab is written with one full-page frame and the frame is pointed at
 * the target with location.replace(), so the tab keeps about:blank as its
 * address, title and history entry instead of showing the link.
 */
(function () {
  "use strict";

  var DEFAULT_SOURCES = ["links.json"];
  var CAT_LABEL = "Links";
  var PANEL_ID = "gp-links-panel";
  var BTN_FLAG = "gpLinksCat";

  var cache = null;
  var building = false;
  var panel = null;
  var grid = null;
  /* What the list knows about itself: the key the locked file carries and
     when its reachability check last ran. */
  var meta = { checked: null, key: null };

  function cfgSources() {
    var cfg = self.GP_CONFIG || {};
    var list = cfg.backlinkSources || cfg.backlinks;
    if (typeof list === "string") list = [list];
    if (!Array.isArray(list)) return DEFAULT_SOURCES.slice();
    var out = list.filter(function (url) { return typeof url === "string" && url.trim(); });
    return out.length ? out : DEFAULT_SOURCES.slice();
  }

  /* A source is either links.json itself, or the same list encrypted the way
     this site has always carried it: base64 of newline text XOR-ed with a
     short key, so the plain URLs never sit in the repository. */
  function parsePayload(text) {
    var raw = String(text || "").trim();
    if (!raw) return null;
    if (raw.charAt(0) === "{" || raw.charAt(0) === "[") {
      try { return JSON.parse(raw); } catch (error) { /* fall through */ }
    }
    var decoded = decodeXor(raw);
    if (decoded) {
      var trimmed = decoded.trim();
      if (trimmed.charAt(0) === "{" || trimmed.charAt(0) === "[") {
        try { return JSON.parse(trimmed); } catch (error) { /* fall through */ }
      }
      return linesToSections(trimmed);
    }
    return null;
  }

  function xorKey() {
    var cfg = self.GP_CONFIG || {};
    var key = meta.key || cfg.backlinkKey;
    if (Array.isArray(key)) key = key.join("");
    if (typeof key !== "string" || !key) key = "quaix";
    return new TextEncoder().encode(key);
  }

  function decodeXor(text) {
    var clean = String(text || "").replace(/\s+/g, "");
    if (!clean || !/^[A-Za-z0-9+/=]+$/.test(clean)) return null;
    var binary;
    try { binary = atob(clean); } catch (error) { return null; }
    var key = xorKey();
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i) ^ key[i % key.length];
    try {
      return new TextDecoder().decode(bytes);
    } catch (error) {
      return null;
    }
  }

  /* The original plaintext shape: "# Section" then one url per line, with an
     optional "|N" marking a new link. */
  function linesToSections(text) {
    var sections = [];
    var current = null;
    var count = 0;
    String(text || "").split("\n").forEach(function (line) {
      line = line.trim();
      if (!line) return;
      if (line.charAt(0) === "#") {
        current = { title: line.slice(1).trim() || "Links", links: [] };
        sections.push(current);
        count = 0;
        return;
      }
      if (!current) return;
      /* url | N | Display name | ok|bad — every field after the URL is optional,
         so the older blobs and the bare line lists still work without one. */
      var parts = line.split("|");
      var url = parts[0].trim();
      if (!url) return;
      count++;
      var item = { name: (parts[2] || "").trim() || labelFor(url), url: url };
      if (parts[1] === "N") item.note = "NEW";
      if (parts[3] === "ok") item.ok = true;
      else if (parts[3] === "bad") item.ok = false;
      current.links.push(item);
    });
    return sections;
  }

  function normSections(doc) {
    var sections = [];
    if (!doc) return sections;
    if (doc.data && typeof doc.data === "string") {
      /* {"enc":"xor","key":"quaix","checked":"…","data":"<base64>"} */
      if (doc.key) meta.key = doc.key;
      if (doc.checked) meta.checked = doc.checked;
      doc = linesToSections(decodeXor(doc.data) || "");
      return normSections(doc);
    }
    var raw = Array.isArray(doc) ? doc : doc.sections || doc.links || [];
    if (!Array.isArray(raw)) return sections;
    raw.forEach(function (section) {
      if (!section) return;
      var title = String(section.title || section.name || "Links").trim();
      var items = Array.isArray(section.links) ? section.links : [];
      var links = [];
      items.forEach(function (raw2) {
        if (!raw2) return;
        var url = String(raw2.url || raw2.href || (typeof raw2 === "string" ? raw2 : "")).trim();
        if (!url || url === "#") return;
        links.push({
          name: String(raw2.name || labelFor(url)).trim(),
          url: url,
          note: raw2.note ? String(raw2.note) : "",
          ok: raw2.ok === true ? true : raw2.ok === false ? false : null
        });
      });
      if (links.length) sections.push({ title: title, links: links });
    });
    return sections;
  }

  function pretty(text) {
    try {
      return decodeURIComponent(text);
    } catch (error) {
      return text;
    }
  }

  function labelFor(url) {
    try {
      var parsed = new URL(url, location.href);
      var host = pretty(parsed.hostname.replace(/^www\./, ""));
      var tail = parsed.pathname.replace(/\/$/, "");
      tail = pretty(tail.split("/").filter(Boolean).pop() || "");
      return tail ? host + " · " + tail : host;
    } catch (error) {
      return String(url).slice(0, 48);
    }
  }

  function loadList() {
    if (cache) return Promise.resolve(cache);
    var sources = cfgSources();
    var index = 0;
    function next() {
      if (index >= sources.length) return Promise.resolve(null);
      var url = sources[index++];
      /* Default credentials: same-origin fetches keep the page's session
         (a preview proxy may require it), cross-origin jsDelivr stays
         credential-free by the browser's own same-origin default. */
      return fetch(url, { cache: "no-cache" })
        .then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.text();
        })
        .then(function (text) {
          var sections = normSections(parsePayload(text));
          if (!sections.length) throw new Error("no links in " + url);
          cache = sections;
          return sections;
        })
        .catch(function (error) {
          if (self.console && console.warn) console.warn("[links] " + url + ":", error && error.message);
          return next();
        });
    }
    return next();
  }

  /* The cloak: the tab stays on about:blank, the target never reaches the
     address bar, the title, the page text or the frame's src attribute. */
  function openCloaked(target) {
    var href = "";
    try { href = new URL(String(target || ""), location.href).href; } catch (error) { href = ""; }
    if (!href) return null;
    var win = null;
    try { win = window.open("about:blank", "_blank"); } catch (error) { win = null; }
    if (!win) {
      alert("Popup blocked — allow popups for this page, then click the link again.");
      return null;
    }
    try {
      var doc = win.document;
      doc.open();
      doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Home - Classroom</title>' +
        '<style>html,body{margin:0;height:100%;background:#0b0d12}iframe{border:0;width:100%;height:100%;display:block}</style>' +
        '</head><body><iframe id="f" credentialless allow="fullscreen; autoplay; clipboard-write; encrypted-media; gamepad"></iframe></body></html>');
      doc.close();
      var frame = doc.getElementById("f");
      try { frame.setAttribute("credentialless", ""); } catch (error) { /* ignore */ }
      try { frame.contentWindow.location.replace(href); } catch (error) { frame.src = href; }
    } catch (error) { /* the tab is open and blank; nothing else we can do */ }
    return win;
  }

  /* ---------------- UI ---------------- */

  function findSlot() {
    return document.querySelector('[data-steam-slot="links"]');
  }

  function findGrid() {
    return document.getElementById("g4mes-grid");
  }

  function buildPanel() {
    var node = document.createElement("div");
    node.id = PANEL_ID;
    node.className = "gp-links-panel";
    node.innerHTML =
      '<div class="gp-links-note" id="gp-links-note">Loading links…</div>' +
      '<div class="gp-links-sections" id="gp-links-sections"></div>';
    return node;
  }

  /* The list is a view of its own in the Steam window: Steam → Links. Where
     that slot is missing (an older app.html) it falls back to the category
     button inside the games shelf. */
  function ensurePanel() {
    var slot = findSlot();
    if (slot) {
      if (panel && panel.parentNode === slot) return panel;
      if (!panel) panel = buildPanel();
      slot.appendChild(panel);
      panel.hidden = false;
      return panel;
    }
    var host = findGrid();
    if (!host || !host.parentNode) return null;
    if (panel && panel.parentNode) return panel;
    panel = buildPanel();
    panel.hidden = true;
    host.parentNode.insertBefore(panel, host.nextSibling);
    return panel;
  }

  function searchBox() {
    return document.getElementById("gp-links-search") || document.getElementById("g4mes-search");
  }

  function currentQuery() {
    var box = searchBox();
    return box ? box.value : "";
  }

  function render(list, filter) {
    var sectionsHost = document.getElementById("gp-links-sections");
    var note = document.getElementById("gp-links-note");
    if (!sectionsHost || !note) return;
    var query = String(filter || "").trim().toLowerCase();
    var total = 0;
    var shown = 0;
    var up = 0;
    var down = 0;
    sectionsHost.textContent = "";
    (list || []).forEach(function (section) {
      var matches = section.links.filter(function (link) {
        if (!query) return true;
        return link.name.toLowerCase().indexOf(query) !== -1 || link.url.toLowerCase().indexOf(query) !== -1;
      });
      total += section.links.length;
      if (!matches.length) return;
      shown += matches.length;
      var block = document.createElement("section");
      block.className = "gp-links-section";
      var title = document.createElement("h3");
      title.className = "gp-links-title";
      title.textContent = section.title + " · " + matches.length;
      block.appendChild(title);
      var items = document.createElement("div");
      items.className = "gp-links-items";
      matches.forEach(function (link) {
        var card = document.createElement("button");
        card.type = "button";
        card.className = "gp-links-card";
        card.title = "Open in a hidden about:blank tab";
        /* Green: answered the last check. Red: it did not. Grey: never checked.
           The URL itself is never written into the page. */
        var dot = document.createElement("span");
        dot.className = "gp-links-dot " +
          (link.ok === true ? "is-up" : link.ok === false ? "is-down" : "is-unknown");
        dot.title = link.ok === true ? "Working" : link.ok === false ? "Not responding" : "Not checked yet";
        dot.setAttribute("aria-label", dot.title);
        card.appendChild(dot);
        if (link.ok === true) up += 1;
        else if (link.ok === false) down += 1;
        card.setAttribute("data-state", link.ok === true ? "up" : link.ok === false ? "down" : "unknown");
        var name = document.createElement("b");
        name.textContent = link.name;
        card.appendChild(name);
        if (link.note) {
          var note2 = document.createElement("span");
          note2.className = "gp-links-tag";
          note2.textContent = link.note;
          card.appendChild(note2);
        }
        card.addEventListener("click", function () {
          openCloaked(link.url);
        });
        items.appendChild(card);
      });
      block.appendChild(items);
      sectionsHost.appendChild(block);
    });
    var state = down ? up + " working, " + down + " not responding" : up ? up + " working" : "";
    var when = "";
    if (meta.checked) {
      try {
        when = new Date(meta.checked).toLocaleString();
      } catch (error) {
        when = "";
      }
    }
    note.textContent = query
      ? "Showing " + shown + " of " + total + " matching “" + filter.trim() + "”" + (state ? " · " + state : "")
      : (state || "Click one to open it in a hidden about:blank tab") + (when ? " · checked " + when : "");
    var countEl = document.getElementById("gp-links-count");
    if (countEl) countEl.textContent = query ? shown + " of " + total : total + " links";
  }

  function fill() {
    var host = ensurePanel();
    if (!host) return;
    var note = document.getElementById("gp-links-note");
    if (cache) {
      render(cache, currentQuery());
      return;
    }
    if (note) note.textContent = "Loading links…";
    loadList().then(function (list) {
      if (!list) {
        if (note) note.textContent = "Could not load the link list. Check backlinkSources in config.js, or put links.json next to app.html.";
        return;
      }
      render(list, currentQuery());
    });
  }

  /* Legacy category mode: the shelf is swapped out for the list. */
  function show() {
    if (findSlot()) {
      fill();
      return;
    }
    var host = ensurePanel();
    if (!host) return;
    if (!grid) grid = findGrid();
    if (grid) grid.style.display = "none";
    host.hidden = false;
    fill();
  }

  function hide() {
    if (findSlot()) return;
    if (panel) panel.hidden = true;
    if (!grid) grid = findGrid();
    if (grid) grid.style.display = "";
  }

  function bindSearch() {
    var search = searchBox();
    if (!search || search.dataset.gpLinksBound === "1") return;
    search.dataset.gpLinksBound = "1";
    search.addEventListener("input", function () {
      if (!cache) return;
      render(cache, search.value);
    });
  }

  function addCategory() {
    var row = document.querySelector(".g4mes-categories");
    if (!row) return;
    if (row.querySelector('[data-cat="links"]')) return;
    var button = document.createElement("button");
    button.className = "g4mes-cat gp-links-cat";
    button.type = "button";
    button.dataset.cat = "links";
    button.dataset[BTN_FLAG] = "1";
    button.textContent = CAT_LABEL;
    button.title = "Mirror lists, opened in a hidden about:blank tab";
    button.onclick = function (event) {
      if (event) event.stopPropagation();
      Array.prototype.forEach.call(document.querySelectorAll(".g4mes-cat"), function (other) {
        other.classList.remove("active");
      });
      button.classList.add("active");
      show();
    };
    row.appendChild(button);

    /* Any other category puts the games shelf back. */
    row.addEventListener("click", function (event) {
      var target = event.target.closest ? event.target.closest(".g4mes-cat") : null;
      if (!target || target.dataset.cat === "links") return;
      hide();
    }, true);

    bindSearch();
  }

  function boot() {
    if (building) return;
    building = true;
    try {
      if (findSlot()) {
        if (ensurePanel()) {
          bindSearch();
          fill();
        }
      } else {
        addCategory();
      }
    } finally {
      building = false;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  /* The desktop shell can build the games panel after this file runs. */
  window.addEventListener("load", boot);
  setTimeout(boot, 1200);

  window.GPBacklinks = {
    open: openCloaked,
    reload: function () { cache = null; return loadList(); },
    list: function () { return cache; }
  };
})();
