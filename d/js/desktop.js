/* ==========================================================================
   Game Paradise Desktop - window manager and shell behaviour
   --------------------------------------------------------------------------
   The markup for every piece of the desktop lives in app.html:
     #gp-os / #gp-desktop          the wallpaper surface and shortcuts
     #gp-windows                   the window layer
     #gp-window-proto              window chrome, cloned per window
     #gp-taskbar                   start button, task list, tray
     #gp-launcher                  full-screen app launcher
     #gp-steam-proto               Steam library chrome
     #gp-utility-*                 Notes, Calculator, Clock, Files, About, Settings

   This file only behaves: it reads apps.json, moves the existing .tab-content
   panels into windows, and keeps sizes, focus, the dock, the taskbar, the rail
   and the utilities working. It never builds HTML strings (the page is an
   XML document), it clones markup and sets textContent.

   Everything is namespaced under window.GPDesktop for debugging:
     GPDesktop.open("steam"), GPDesktop.settings(), GPDesktop.reset().
   ========================================================================== */
(function () {
  "use strict";

  var STORE_KEY = "gp.os.v1";
  var NOTES_KEY = "gp.os.notes";
  var RECENT_KEY = "gp.os.recent";
  var TASKBAR_H = 46;
  var BOOT_AT = Date.now();

  var manifest = null;
  var apps = {};
  var appOrder = [];
  var wins = {};
  var openIds = [];
  var focused = null;
  var zTop = 30;
  var started = false;
  var dockHover = false;
  var dockOver = false;
  var dockHideTimer = 0;
  var saveTimer = 0;
  var barHideTimer = 0;
  var barHover = false;
  var instanceSeq = 0;
  var clockTimer = 0;
  var statusTimer = 0;
  var lockTimer = 0;
  var shutDown = false;
  var stopwatch = { running: false, at: 0, base: 0, timer: 0 };
  var filesSelected = null;
  var notesState = { id: null, list: [] };
  var calcExpr = "";
  var calcShown = "0";

  var state = loadState();

  /* ---------------------------------------------------------------------
     Small helpers
     --------------------------------------------------------------------- */

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== null && text !== undefined) node.textContent = text;
    return node;
  }

  /* Repeated components (icons, tiles, chips, rail items, Steam cards) are
     written out once in app.html inside #gp-ui-stash. Cloning them here keeps
     the markup in one readable place for whoever styles the desktop. */
  function protoClone(id) {
    var proto = document.getElementById(id);
    if (!proto) {
      console.warn("[desktop] missing prototype:", id);
      return null;
    }
    var node = proto.cloneNode(true);
    node.removeAttribute("id");
    return node;
  }

  /* Swap the placeholder glyph of a cloned component for the app's real icon. */
  function protoGlyph(node, app) {
    var placeholder = node.querySelector("svg, img");
    var glyph = iconNode(app).firstChild;
    if (placeholder && glyph) placeholder.parentNode.replaceChild(glyph, placeholder);
    return node;
  }

  function clamp(value, min, max) {
    if (max < min) max = min;
    return Math.min(max, Math.max(min, Number(value) || 0));
  }

  function svgIcon(path, viewBox, stroke) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", viewBox || "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    if (stroke) {
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.7");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
    } else {
      svg.setAttribute("fill", "currentColor");
    }
    var shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
    shape.setAttribute("d", path);
    svg.appendChild(shape);
    return svg;
  }

  function iconNode(app) {
    var box = el("span");
    var icon = app && app.icon;
    if (icon && icon.type === "image" && icon.src) {
      var img = document.createElement("img");
      img.alt = "";
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
      /* A game cover can 404 or be blocked. The picture is then swapped for
         the default mark in whatever place it was put (window title, bar
         button, tile), so no broken icon is ever left behind. */
      img.addEventListener("error", function () {
        var parent = img.parentNode;
        if (!parent) return;
        var fallback = app && app.kind === "game" ? gameGlyph() : svgIcon("M4 4h16v16H4z", "0 0 24 24", true);
        parent.replaceChild(fallback, img);
      });
      img.src = icon.src;
      box.appendChild(img);
      return box;
    }
    if (icon && icon.type === "paths" && Array.isArray(icon.paths)) {
      var multi = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      multi.setAttribute("viewBox", icon.viewBox || "0 0 24 24");
      if (icon.preserveAspectRatio) multi.setAttribute("preserveAspectRatio", icon.preserveAspectRatio);
      multi.setAttribute("aria-hidden", "true");
      icon.paths.forEach(function (part) {
        var shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
        shape.setAttribute("d", part.d || "");
        shape.setAttribute("fill", part.fill || "currentColor");
        multi.appendChild(shape);
      });
      box.appendChild(multi);
      return box;
    }
    if (icon && icon.type === "path" && icon.path) {
      var color = app.accent || "";
      var svg = svgIcon(icon.path, icon.viewBox, icon.style !== "fill");
      if (color) svg.style.color = color;
      box.appendChild(svg);
      return box;
    }
    var source = null;
    if (app && app.tab) {
      source = document.querySelector('.sidebar-btn[data-tab="' + app.tab + '"] .icon svg');
    }
    if (source) {
      var copy = source.cloneNode(true);
      copy.removeAttribute("id");
      /* The brand icons carry a <title> for screen readers. In a button that
         already has a text label the title would be read twice, and it would
         show up in textContent, so drop it from the copy. */
      var titles = copy.querySelectorAll("title");
      for (var t = 0; t < titles.length; t++) {
        if (titles[t].parentNode) titles[t].parentNode.removeChild(titles[t]);
      }
      box.appendChild(copy);
      return box;
    }
    box.appendChild(svgIcon("M4 4h16v16H4z", "0 0 24 24", true));
    return box;
  }

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var value = JSON.parse(raw);
      return value === null || value === undefined ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  /* ---------------------------------------------------------------------
     Persisted state
     --------------------------------------------------------------------- */

  function loadState() {
    var saved = readJSON(STORE_KEY, {}) || {};
    /* Migration 2: 1v1.LOL is no longer shipped, so a pin left over from an
       older build is dropped once. Pinning it again later is allowed. */
    var migrated = Number(saved.migrated) || 0;
    var games = Array.isArray(saved.games) ? saved.games.slice(0) : [];
    var rewrite = false;
    if (migrated < 2) {
      games = games.filter(function (item) {
        return item && String(item.name || "").trim().toLowerCase() !== "1v1.lol";
      });
      migrated = 2;
      rewrite = true;
    }
    var next = {
      v: 2,
      migrated: migrated,
      windows: saved.windows && typeof saved.windows === "object" ? saved.windows : {},
      settings: saved.settings && typeof saved.settings === "object" ? saved.settings : {},
      open: Array.isArray(saved.open) ? saved.open : [],
      focused: saved.focused || null,
      /* The bar is the single shelf now: barPins is the list of app ids on it,
         extraDesktop holds apps pinned from the Store, games holds pinned
         Steam games and installed is the Store's on/off switch. */
      barPins: Array.isArray(saved.barPins) ? saved.barPins : null,
      extraDesktop: Array.isArray(saved.extraDesktop) ? saved.extraDesktop : [],
      games: games,
      installed: saved.installed && typeof saved.installed === "object" ? saved.installed : null,
      iconSize: saved.iconSize === "large" || saved.iconSize === "small" ? saved.iconSize : "medium",
      iconSort: saved.iconSort === "name" ? "name" : "default",
      startAll: !!saved.startAll
    };
    if (rewrite) writeJSON(STORE_KEY, next);
    return next;
  }

  function save(immediate) {
    state.open = openIds.slice(0);
    state.focused = focused;
    clearTimeout(saveTimer);
    var write = function () {
      writeJSON(STORE_KEY, state);
    };
    if (immediate) write();
    else saveTimer = setTimeout(write, 320);
  }

  function setting(name) {
    var defaults = (manifest && manifest.defaults) || {};
    var map = {
      dockAutoHide: defaults.dock && defaults.dock.autoHide,
      dockSize: defaults.dock && defaults.dock.size,
      dockPos: "bottom",
      clock: defaults.taskbar && defaults.taskbar.clock,
      seconds: defaults.taskbar && defaults.taskbar.seconds,
      barAutoHide: defaults.bar ? defaults.bar.autoHide : defaults.dock && defaults.dock.autoHide,
      motion: defaults.appearance && defaults.appearance.motion,
      accent: defaults.appearance && defaults.appearance.accent,
      wallpaper: defaults.appearance && defaults.appearance.wallpaper,
      filter: defaults.appearance && defaults.appearance.filter,
      filterAmount: defaults.appearance && defaults.appearance.filterAmount,
      dim: defaults.appearance && defaults.appearance.dim
    };
    var value = state.settings[name];
    return value === undefined || value === null ? map[name] : value;
  }

  function setSetting(name, value) {
    state.settings[name] = value;
    save();
  }

  /* ---------------------------------------------------------------------
     Manifest
     --------------------------------------------------------------------- */

  var FALLBACK = {
    product: "Game Paradise",
    version: "3.0.0",
    about: "Game Paradise Desktop",
    defaults: {
      window: { width: 980, height: 660, minWidth: 420, minHeight: 300, cascade: 28 },
      dock: { autoHide: true, size: "comfortable" },
      taskbar: { clock: true, seconds: false },
      appearance: { accent: "#ff6a00", wallpaper: "", filter: "none", filterAmount: 35, dim: 0.18, motion: true }
    },
    layout: {
      desktop: ["steam", "firefox", "discord", "netflix", "crunchyroll", "youtube", "music", "ai", "code", "terminal", "store", "taskmanager", "notes", "calculator", "clock", "files", "settings", "about"],
      dock: ["home", "steam", "firefox", "discord", "netflix", "crunchyroll", "youtube", "spotify", "ai"],
      launcherSections: []
    },
    apps: [
      { id: "home", title: "Home", subtitle: "Start page", description: "The Game Paradise start page.", kind: "tab", tab: "home", dock: true },
      { id: "steam", title: "Steam", subtitle: "Game library", description: "The game library.", kind: "tab", tab: "g4mes", dock: true, desktop: true },
      { id: "firefox", title: "Firefox", subtitle: "Browser", description: "The proxied browser.", kind: "tab", tab: "browser", dock: true, desktop: true },
      { id: "discord", title: "Discord", subtitle: "Chat", description: "The community chat.", kind: "tab", tab: "community", dock: true, desktop: true },
      { id: "tools", title: "Tools", subtitle: "Utilities", description: "Small web tools.", kind: "tab", tab: "tools", dock: true, desktop: true },
      { id: "links", title: "Links", subtitle: "Bookmarks", description: "The curated link shelf.", kind: "action", action: "links", dock: true, desktop: true },
      { id: "settings", title: "Settings", subtitle: "All settings", description: "Settings.", kind: "tab", tab: "settings", desktop: true },
      { id: "notes", title: "Notes", subtitle: "Scratchpad", description: "A notebook saved in this browser.", kind: "utility", utility: "notes", desktop: true },
      { id: "calculator", title: "Calculator", subtitle: "Quick maths", description: "A small calculator.", kind: "utility", utility: "calculator", desktop: true },
      { id: "clock", title: "Clock", subtitle: "Time and stopwatch", description: "Time and a stopwatch.", kind: "utility", utility: "clock", desktop: true },
      { id: "files", title: "Files", subtitle: "Local storage", description: "This browser's saved data.", kind: "utility", utility: "files", desktop: true },
      { id: "about", title: "System Info", subtitle: "About this build", description: "What is running.", kind: "utility", utility: "about", desktop: true },
      { id: "account", title: "Account", subtitle: "Profile", description: "Your profile.", kind: "tab", tab: "account" },
      { id: "soundboard", title: "Soundboard", subtitle: "Sounds", description: "The soundboard.", kind: "tab", tab: "soundboard" },
      { id: "audio", title: "Audio", subtitle: "Music player", description: "The music player.", kind: "tab", tab: "audio" },
      { id: "console", title: "Console", subtitle: "Request log", description: "The in-page console.", kind: "tab", tab: "console" },
      { id: "localdata", title: "Local Data", subtitle: "Saved site data", description: "The site's data manager.", kind: "tab", tab: "localdata" },
      { id: "requests", title: "Requests", subtitle: "Game requests", description: "The request queue.", kind: "tab", tab: "requests" },
      { id: "proxy", title: "Proxy", subtitle: "Retired", description: "The old relay panel.", kind: "tab", tab: "\u0440\u0433\u043e\u0445\u0443" }
    ],
    steam: { featured: [] },
    shortcuts: [],
    layoutFixed: true
  };

  function loadManifest() {
    var base = fetch("apps.json", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("apps.json returned " + response.status);
        return response.json();
      })
      .catch(function (error) {
        console.warn("[desktop] using the built-in app list:", error && error.message ? error.message : error);
        return FALLBACK;
      });
    var pages = fetch("pages/apps.json", { cache: "no-store" })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .catch(function () {
        return null;
      });
    return Promise.all([base, pages]).then(function (pair) {
      return mergePages(pair[0], pair[1]);
    });
  }

  /* pages/apps.json lists every app that lives in its own HTML file under
     pages/. An entry with an id that already exists replaces that app (keeping
     its icon, dock flag and place in the layout); a new id is added. */
  function mergePages(data, extra) {
    if (!data) data = FALLBACK;
    if (!extra || !Array.isArray(extra.apps)) return data;
    var list = Array.isArray(data.apps) ? data.apps : [];
    var index = {};
    list.forEach(function (app, i) {
      if (app && app.id) index[app.id] = i;
    });
    extra.apps.forEach(function (app) {
      if (!app || !app.id || !app.page) return;
      var next = {
        id: app.id,
        title: app.title || app.id,
        subtitle: app.subtitle || "",
        description: app.description || "",
        category: app.category || "Apps",
        kind: "module",
        module: "page",
        page: app.page,
        desktop: true,
        icon: app.icon || null,
        window: app.window || null,
        accent: app.accent || ""
      };
      var at = index[app.id];
      if (at === undefined) {
        list.push(next);
        index[app.id] = list.length - 1;
      } else {
        var old = list[at] || {};
        next.icon = app.icon || old.icon;
        if (old.dock !== undefined) next.dock = old.dock;
        if (old.desktop !== undefined) next.desktop = old.desktop;
        if (old.tips) next.tips = old.tips;
        list[at] = next;
      }
    });
    data.apps = list;
    if (!data.layout) data.layout = {};
    var order = (extra.layout && extra.layout.desktop) || [];
    if (order.length) {
      var desktop = Array.isArray(data.layout.desktop) ? data.layout.desktop.slice(0) : [];
      order.forEach(function (id) {
        if (desktop.indexOf(id) === -1) desktop.push(id);
      });
      data.layout.desktop = desktop;
    }
    return data;
  }

  function indexManifest(data) {
    manifest = data || FALLBACK;
    apps = {};
    appOrder = [];
    var list = Array.isArray(manifest.apps) ? manifest.apps : [];
    list.forEach(function (app) {
      if (!app || !app.id) return;
      apps[app.id] = app;
      appOrder.push(app.id);
    });
    if (!Object.keys(apps).length) {
      manifest = FALLBACK;
      FALLBACK.apps.forEach(function (app) {
        apps[app.id] = app;
        appOrder.push(app.id);
      });
    }
    if (!manifest.layout) manifest.layout = FALLBACK.layout;
    if (!manifest.defaults) manifest.defaults = FALLBACK.defaults;
  }

  function layoutList(name) {
    var layout = (manifest && manifest.layout) || {};
    var list = layout[name];
    if (!Array.isArray(list)) list = [];
    return list.filter(function (id) {
      return !!apps[id];
    });
  }

  /* ---------------------------------------------------------------------
     Window plumbing
     --------------------------------------------------------------------- */

  function appOf(id) {
    return apps[id] || null;
  }

  function openWindows() {
    var list = [];
    openIds.forEach(function (id) {
      var win = wins[id];
      if (win && !win.closed && !win.min) list.push(win);
    });
    return list;
  }

  function allOpen() {
    var list = [];
    openIds.forEach(function (id) {
      var win = wins[id];
      if (win && !win.closed) list.push(win);
    });
    return list;
  }

  function focus(id) {
    var win = wins[id];
    if (!win || win.closed) return;
    win.min = false;
    win.el.classList.remove("is-min");
    focused = id;
    zTop += 1;
    win.el.style.zIndex = String(zTop);
    Object.keys(wins).forEach(function (other) {
      var item = wins[other];
      if (!item) return;
      item.el.classList.toggle("is-focused", other === id);
      if (item.panel) item.panel.classList.toggle("active", other === id);
    });
    highlightDock();
    syncTaskbar();
    updateDock();
    save();
  }

  function highlightDock() {
    var focusedWin = focused ? wins[focused] : null;
    var app = focusedWin ? focusedWin.app : null;
    var tab = app && app.tab ? app.tab : "";
    var buttons = document.querySelectorAll("#sidebar .sidebar-btn");
    for (var i = 0; i < buttons.length; i++) {
      var buttonTab = buttons[i].getAttribute("data-tab") || "";
      buttons[i].classList.toggle("active", !!tab && buttonTab === tab);
    }
  }

  /* Space at the bottom of the screen that windows should stay above: the
     taskbar, plus the dock when it is on the bottom edge. Maximised windows
     cover the dock on purpose, ordinary ones do not. */
  function barHidden() {
    return document.documentElement.classList.contains("gp-bar-away");
  }

  /* One bar. There is no second shelf any more, so the only chrome a window
     has to stay above is the bar itself - and nothing at all while the bar is
     tucked away, which is what lets a maximised window use the whole screen. */
  function bottomChrome() {
    if (barHidden()) return 0;
    var taskbar = document.getElementById("gp-taskbar");
    return taskbar ? taskbar.offsetHeight : TASKBAR_H;
  }

  function isHidden(appId) {
    return !!(state.installed && state.installed[appId] === false);
  }

  function uptimeText(ms) {
    var total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (total < 60) return total + "s";
    if (total < 3600) return Math.floor(total / 60) + "m " + (total % 60) + "s";
    return Math.floor(total / 3600) + "h " + (Math.floor(total / 60) % 60) + "m";
  }

  function clampRect(rect) {
    var chrome = bottomChrome();
    /* A window never keeps a minimum it cannot fit: in a window narrower or
       shorter than the preferred 300x220 the viewport wins, so the window
       still lands on screen instead of hanging off the right edge. */
    var maxW = Math.max(180, window.innerWidth - 12);
    var maxH = Math.max(140, window.innerHeight - chrome - 14);
    var width = clamp(rect.w, Math.min(300, maxW), maxW);
    var height = clamp(rect.h, Math.min(220, maxH), maxH);
    return {
      x: clamp(rect.x, 4, Math.max(4, window.innerWidth - width - 4)),
      y: clamp(rect.y, 2, Math.max(2, window.innerHeight - chrome - height)),
      w: width,
      h: height
    };
  }

  function defaultRect(app) {
    var box = (manifest.defaults && manifest.defaults.window) || FALLBACK.defaults.window;
    var wanted = app.window || {};
    var chrome = bottomChrome();
    var maxW = Math.max(180, window.innerWidth - 24);
    var maxH = Math.max(140, window.innerHeight - chrome - 14);
    var width = clamp(wanted.width || box.width, Math.min(300, maxW), maxW);
    var height = clamp(wanted.height || box.height, Math.min(220, maxH), maxH);
    var count = allOpen().length;
    var step = box.cascade || 28;
    var x = Math.round((window.innerWidth - width) / 2) + (count % 5) * step - step * 2;
    var y = Math.round((window.innerHeight - chrome - height) / 2) + (count % 5) * step - step;
    x = clamp(x, 12, Math.max(12, window.innerWidth - width - 12));
    y = clamp(y, 8, Math.max(8, window.innerHeight - chrome - height));
    return { x: x, y: y, w: width, h: height };
  }

  function savedRect(id) {
    var rect = state.windows[id];
    if (!rect) return null;
    if (typeof rect.x !== "number" || typeof rect.w !== "number") return null;
    return rect;
  }

  function applyRect(win, rect) {
    win.rect = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
    win.el.style.left = rect.x + "px";
    win.el.style.top = rect.y + "px";
    win.el.style.width = rect.w + "px";
    win.el.style.height = rect.h + "px";
  }

  function rememberRect(win) {
    state.windows[win.key] = {
      x: Math.round(win.rect.x),
      y: Math.round(win.rect.y),
      w: Math.round(win.rect.w),
      h: Math.round(win.rect.h),
      max: !!win.max
    };
    save();
  }

  function createWindow(app, key) {
    var proto = document.getElementById("gp-window-proto");
    if (!proto) return null;
    var node = proto.cloneNode(true);
    node.removeAttribute("id");
    node.setAttribute("data-app", app.id);
    node.setAttribute("data-key", key);
    node.setAttribute("role", "dialog");
    node.setAttribute("aria-label", app.title || app.id);
    node.classList.add("is-focused");

    var iconBox = node.querySelector(".gp-win-icon");
    if (iconBox) iconBox.appendChild(iconNode(app));
    var title = node.querySelector(".gp-win-title");
    if (title) title.textContent = app.title || app.id;
    var sub = node.querySelector(".gp-win-sub");
    if (sub) sub.parentNode && sub.parentNode.removeChild(sub);

    var body = node.querySelector(".gp-win-body");
    var win = {
      id: key,
      key: key,
      app: app,
      el: node,
      body: body,
      panel: null,
      rect: null,
      max: false,
      min: false,
      closed: false,
      openedAt: Date.now()
    };

    /* Geometry is remembered per instance, so a second copy of the same app
       does not fight the first one for its place on screen. */
    var saved = savedRect(key);
    var rect = saved || defaultRect(app);
    applyRect(win, clampRect(rect));
    wins[key] = win;

    node.addEventListener("pointerdown", function () {
      if (focused !== key) focus(key);
    }, true);

    if (app.kind === "game") node.classList.add("is-game");

    node.querySelectorAll("[data-win]").forEach(function (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        var action = button.getAttribute("data-win");
        if (action === "min") minimize(key);
        else if (action === "max") toggleMax(key);
        else if (action === "close") closeWindow(key);
      });
    });

    var bar = node.querySelector(".gp-win-bar");
    if (bar) {
      bar.addEventListener("pointerdown", function (event) {
        beginDrag(win, event);
      });
      bar.addEventListener("dblclick", function (event) {
        if (event.target.closest("[data-win]")) return;
        toggleMax(key);
      });
      bar.addEventListener("contextmenu", function (event) {
        if (event.target.closest("[data-win]")) return;
        event.preventDefault();
        windowMenu(key, event.clientX, event.clientY);
      });
    }

    node.querySelectorAll(".gp-win-grip").forEach(function (grip) {
      grip.addEventListener("pointerdown", function (event) {
        beginResize(win, event, grip.getAttribute("data-dir"));
      });
    });

    var layer = document.getElementById("gp-windows");
    if (layer) layer.appendChild(node);

    /* Reopening an app that was maximised when it closed brings it back the
       way it was left. */
    if (saved && saved.max) {
      win.max = true;
      node.classList.add("is-max");
    }

    openIds.push(key);
    fillWindow(win);
    return win;
  }

  /* Settings: one window, two panes. The personalisation controls live in
     #gp-utility-control, the site's own panel is #settings. Both end up here so
     there is only ever one settings app. */
  /* Every wallpaper the single-file build shipped with (js/wallpapers.js),
     as a grid under the URL box. One click paints it and saves it. */
  function buildWallpaperGrid(input) {
    var list = window.GPWallpapers || [];
    if (!list.length) return;
    var line = input.closest(".gp-set-line") || input.parentNode;
    if (!line || !line.parentNode) return;
    if (line.parentNode.querySelector(".gp-wall-grid")) return;

    var grid = el("div", "gp-wall-grid");
    grid.setAttribute("data-gp-walls", "1");
    var tiles = [];

    function paint(file, url) {
      setSetting("wallpaper", url);
      input.value = url;
      applyAppearance();
      tiles.forEach(function (tile) {
        tile.classList.toggle("is-active", tile.getAttribute("data-wall") === url);
      });
      try {
        document.dispatchEvent(new CustomEvent("gpwallpaper", { detail: { url: url, file: file } }));
      } catch (error) {
        /* no listener */
      }
    }

    function tile(file, url, label) {
      var button = el("button", "gp-wall");
      button.type = "button";
      button.title = label;
      button.setAttribute("data-wall", url || "");
      if (url) button.style.backgroundImage = 'url("' + url + '")';
      else button.classList.add("is-none");
      var name = el("span", "gp-wall-name", label);
      button.appendChild(name);
      button.classList.toggle("is-active", (setting("wallpaper") || "") === (url || ""));
      button.addEventListener("click", function () {
        paint(file, url || "");
      });
      tiles.push(button);
      grid.appendChild(button);
    }

    tile("Default", "", "Default");
    list.forEach(function (item) {
      if (item && item.url) tile(item.name || "Wallpaper", item.url, item.name || "Wallpaper");
    });

    line.parentNode.insertBefore(grid, line.nextSibling);
  }

  function buildSettings(win, panel) {
    var shell = el("div", "gp-settings");
    var nav = el("div", "gp-settings-nav");
    var panes = el("div", "gp-settings-panes");
    var groups = [
      { id: "personal", label: "Personalisation" },
      { id: "site", label: "Site" }
    ];
    groups.forEach(function (group, index) {
      var tab = el("button", "gp-settings-tab" + (index === 0 ? " is-active" : ""), group.label);
      tab.type = "button";
      tab.setAttribute("data-pane", group.id);
      nav.appendChild(tab);
      var pane = el("section", "gp-settings-pane" + (index === 0 ? " is-active" : ""));
      pane.setAttribute("data-pane", group.id);
      if (group.id === "site") pane.appendChild(panel);
      panes.appendChild(pane);
      tab.addEventListener("click", function () {
        var tabs = nav.querySelectorAll(".gp-settings-tab");
        for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle("is-active", tabs[i] === tab);
        var all = panes.querySelectorAll(".gp-settings-pane");
        for (var j = 0; j < all.length; j++) all[j].classList.toggle("is-active", all[j] === pane);
      });
    });
    shell.appendChild(nav);
    shell.appendChild(panes);
    win.body.appendChild(shell);

    /* The controls are found by id, so they have to be in the page first. */
    var control = document.getElementById("gp-utility-control");
    if (control) {
      var personal = panes.querySelector('[data-pane="personal"]');
      if (personal) personal.appendChild(control);
      wireControl();
    }
  }

  function fillWindow(win) {
    var app = win.app;
    if (app.kind === "tab") {
      var panel = document.getElementById(app.tab);
      if (!panel) {
        win.body.appendChild(el("p", "gp-util-note", "This app's panel (" + app.tab + ") is not on the page."));
        return;
      }
      win.panel = panel;
      if (app.id === "settings") {
        buildSettings(win, panel);
      } else if (app.id === "steam" && document.getElementById("gp-steam-proto")) {
        buildSteam(win, panel);
      } else if (app.id === "firefox" && document.getElementById("gp-firefox-proto")) {
        buildFirefox(win, panel);
      } else {
        win.body.appendChild(panel);
      }
      panel.classList.add("active");
      return;
    }
    if (app.kind === "utility") {
      var proto = document.getElementById("gp-utility-" + app.utility);
      if (!proto) {
        win.body.appendChild(el("p", "gp-util-note", "This utility's markup is missing."));
        return;
      }
      win.body.appendChild(proto);
      wireUtility(app.utility);
      return;
    }
    if (app.kind === "module") {
      var hostNode = el("div", "gp-app-host");
      win.body.appendChild(hostNode);
      if (window.GPApps && window.GPApps.mount) {
        window.GPApps.mount(app, hostNode, win);
      } else {
        hostNode.appendChild(el("p", "gp-util-note", "js/gp-apps.js did not load, so \"" + app.title + "\" cannot start."));
      }
      return;
    }
    if (app.kind === "game") {
      win.body.appendChild(gameFrame(app));
      return;
    }
    win.body.appendChild(el("p", "gp-util-note", app.description || ""));
  }

  /* Firefox chrome: the real browser panel is moved inside a Firefox-shaped
     shell. Back, forward and reload are wired to the panel's own buttons, so
     nothing about the engine changes - only how it looks. */
  function buildFirefox(win, panel) {
    var proto = document.getElementById("gp-firefox-proto");
    if (!proto) {
      win.body.appendChild(panel);
      return;
    }
    var shellNode = proto.cloneNode(true);
    shellNode.removeAttribute("id");
    var slot = shellNode.querySelector('[data-ff-slot="page"]');
    if (slot) slot.appendChild(panel);
    win.body.appendChild(shellNode);
    win.firefox = shellNode;

    ["back", "forward", "reload"].forEach(function (action) {
      var node = shellNode.querySelector('[data-ff="' + action + '"]');
      if (!node) return;
      node.addEventListener("click", function () {
        var real = document.getElementById("wb-" + action);
        if (real) real.click();
      });
    });

    var url = shellNode.querySelector("#gp-ff-url");
    var address = shellNode.querySelector("#gp-ff-address");
    if (address) {
      address.addEventListener("click", function () {
        var input = document.getElementById("wb-url");
        if (input) {
          input.focus();
          input.select();
        }
      });
    }
    if (url) {
      var sync = function () {
        var input = document.getElementById("wb-url");
        url.textContent = (input && input.value.trim()) || "Search or enter an address";
      };
      var input = document.getElementById("wb-url");
      if (input) {
        input.addEventListener("input", sync);
        input.addEventListener("change", sync);
      }
      sync();
    }
  }

  function open(id, options) {
    var app = appOf(id);
    if (!app) return false;
    if (app.kind === "action") return runAction(app);

    /* "fresh" gives an app another window instead of focusing the one it
       already has. Only self-contained apps can do that: tab-backed panels
       are a single element on the page and can only live in one window. */
    var fresh = !!(options && options.fresh) && app.kind === "module";
    var key = app.id;
    if (fresh) {
      instanceSeq += 1;
      key = app.id + "#" + instanceSeq.toString(36) + Date.now().toString(36).slice(-2);
    }

    var win = wins[key];
    /* Never build a second window for an app that already has one: the old
       element would stay in the layer and querySelector would find it first. */
    if (!win) {
      win = createWindow(app, key);
      if (!win) return false;
    }
    win.closed = false;
    win.min = false;
    win.el.classList.remove("is-closed", "is-min");
    if (!win.el.isConnected) {
      var layer = document.getElementById("gp-windows");
      if (layer) layer.appendChild(win.el);
    }
    if (openIds.indexOf(key) === -1) openIds.push(key);
    focus(key);
    if (id === "steam" && win.panel && document.getElementById("g4mes-viewer") && document.getElementById("g4mes-viewer").classList.contains("active")) {
      win.panel.classList.add("active");
    }
    document.dispatchEvent(new CustomEvent("gp:tab", { detail: { tab: app.tab || id, app: id } }));
    return true;
  }

  function minimize(id) {
    var win = wins[id];
    if (!win || win.closed) return;
    win.min = true;
    win.el.classList.add("is-min");
    if (focused === id) {
      focused = null;
      var list = openWindows();
      if (list.length) focus(list[list.length - 1].id);
      else {
        Object.keys(wins).forEach(function (other) {
          wins[other].el.classList.remove("is-focused");
          if (wins[other].panel) wins[other].panel.classList.remove("active");
        });
        highlightDock();
      }
    }
    syncTaskbar();
    updateDock();
    save();
  }

  function closeWindow(id) {
    var win = wins[id];
    if (!win) return;
    win.closed = true;
    win.min = false;
    win.max = false;
    win.el.classList.remove("is-focused");
    win.el.classList.add("is-closed");
    if (win.panel) win.panel.classList.remove("active");
    if (typeof win.onClose === "function") {
      try {
        win.onClose();
      } catch (error) {
        console.warn("[desktop] close hook failed:", error);
      }
    }
    /* The Steam chrome keeps a fixed id so the recent list can find it; drop
       it when the window closes so a reopened window claims it again. */
    if (win.app.id === "steam") {
      var live = win.el.querySelector("#gp-steam-live");
      if (live) live.id = "";
    }
    var at = openIds.indexOf(id);
    if (at !== -1) openIds.splice(at, 1);
    if (focused === id) {
      focused = null;
      var list = openWindows();
      if (list.length) focus(list[list.length - 1].id);
      else {
        highlightDock();
        syncTaskbar();
      }
    }
    syncTaskbar();
    updateDock();
    save();
  }

  function toggleMax(id) {
    var win = wins[id];
    if (!win) return;
    win.max = !win.max;
    win.el.classList.toggle("is-max", win.max);
    var button = win.el.querySelector('[data-win="max"]');
    if (button) {
      button.setAttribute("title", win.max ? "Restore" : "Maximise");
      button.setAttribute("aria-label", win.max ? "Restore" : "Maximise");
    }
    if (win.max) {
      win.saved = win.rect;
    } else if (win.saved) {
      applyRect(win, win.saved);
    }
    rememberRect(win);
    updateDock();
  }

  /* A game's icon: its cover when there is one, this controller when the
     picture is missing or blocked. Never a bare letter. */
  function gameGlyph() {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    [
      "M7.2 7.5h9.6a4.3 4.3 0 0 1 4.2 5.2l-.7 3.1a2.6 2.6 0 0 1-4.5 1.2L14.8 15H9.2l-1 1.9a2.6 2.6 0 0 1-4.5-1.2l-.7-3.1a4.3 4.3 0 0 1 4.2-5.1z",
      "M8.3 10.3v3.2M6.7 11.9h3.2",
      "M15.6 10.8h.01M17.4 12.4h.01"
    ].forEach(function (d) {
      var shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
      shape.setAttribute("d", d);
      svg.appendChild(shape);
    });
    return svg;
  }

  /* ---------------------------------------------------------------------
     Dragging, resizing, snapping
     --------------------------------------------------------------------- */

  var drag = null;
  var snapBox = null;

  function snapzone(x, y) {
    if (y <= 6) return "max";
    if (x <= 6) return "left";
    if (x >= window.innerWidth - 6) return "right";
    return "";
  }

  function showSnap(zone) {
    if (!snapBox) return;
    if (!zone) {
      snapBox.style.display = "none";
      return;
    }
    var bar = document.getElementById("gp-taskbar");
    var barHeight = bar ? bar.offsetHeight : TASKBAR_H;
    snapBox.style.display = "block";
    snapBox.style.top = "0px";
    snapBox.style.height = (window.innerHeight - barHeight - 8) + "px";
    if (zone === "max") {
      snapBox.style.left = "0px";
      snapBox.style.width = "100%";
    } else if (zone === "left") {
      snapBox.style.left = "0px";
      snapBox.style.width = "50%";
    } else {
      snapBox.style.left = "50%";
      snapBox.style.width = "50%";
    }
  }

  function beginDrag(win, event) {
    if (event.button !== 0) return;
    if (event.target.closest("[data-win]")) return;
    var bar = win.el.querySelector(".gp-win-bar");
    if (!bar) return;
    event.preventDefault();
    var box = win.el.getBoundingClientRect();
    var wasMax = win.max;
    if (wasMax) {
      /* Pulling a maximised window restores it and keeps the pointer on the bar. */
      toggleMax(win.id);
      box = win.el.getBoundingClientRect();
      var nextLeft = clamp(event.clientX - box.width / 2, 6, window.innerWidth - box.width - 6);
      applyRect(win, { x: nextLeft, y: 10, w: box.width, h: box.height });
      box = win.el.getBoundingClientRect();
    }
    var taskbar = document.getElementById("gp-taskbar");
    drag = {
      win: win,
      dx: event.clientX - box.left,
      dy: event.clientY - box.top,
      /* Width and bar height are read once here: reading them on every pointer
         move forces a fresh layout of the whole window, which is what made
         dragging stutter. */
      w: box.width,
      barH: taskbar ? taskbar.offsetHeight : TASKBAR_H,
      zone: ""
    };
    document.documentElement.classList.add("gp-dragging");
    win.el.classList.add("is-dragging");
    bar.setPointerCapture && bar.setPointerCapture(event.pointerId);
    window.addEventListener("pointermove", onDragMove, true);
    window.addEventListener("pointerup", onDragEnd, true);
    window.addEventListener("pointercancel", onDragEnd, true);
  }

  function onDragMove(event) {
    if (!drag) return;
    var x = event.clientX - drag.dx;
    var y = event.clientY - drag.dy;
    x = clamp(x, -drag.w + 90, window.innerWidth - 90);
    y = clamp(y, 0, window.innerHeight - drag.barH - 34);
    drag.win.el.style.left = x + "px";
    drag.win.el.style.top = y + "px";
    drag.win.rect.x = x;
    drag.win.rect.y = y;
    var zone = snapzone(event.clientX, event.clientY);
    if (zone !== drag.zone) {
      drag.zone = zone;
      showSnap(zone);
    }
  }

  function onDragEnd() {
    if (!drag) return;
    var win = drag.win;
    var zone = drag.zone;
    drag = null;
    document.documentElement.classList.remove("gp-dragging");
    win.el.classList.remove("is-dragging");
    showSnap("");
    window.removeEventListener("pointermove", onDragMove, true);
    window.removeEventListener("pointerup", onDragEnd, true);
    window.removeEventListener("pointercancel", onDragEnd, true);
    if (zone === "max") {
      if (!win.max) toggleMax(win.id);
      return;
    }
    if (zone === "left" || zone === "right") {
      var bar = document.getElementById("gp-taskbar");
      var barHeight = bar ? bar.offsetHeight : TASKBAR_H;
      if (win.max) toggleMax(win.id);
      var half = Math.round(window.innerWidth / 2);
      applyRect(win, {
        x: zone === "left" ? 0 : half,
        y: 0,
        w: half,
        h: window.innerHeight - barHeight
      });
    }
    rememberRect(win);
  }

  function beginResize(win, event, dir) {
    if (event.button !== 0 || win.max) return;
    event.preventDefault();
    event.stopPropagation();
    var box = win.el.getBoundingClientRect();
    drag = {
      win: win,
      dir: dir || "se",
      startX: event.clientX,
      startY: event.clientY,
      rect: { x: box.left, y: box.top, w: box.width, h: box.height },
      resizing: true,
      zone: ""
    };
    document.documentElement.classList.add("gp-dragging");
    window.addEventListener("pointermove", onResizeMove, true);
    window.addEventListener("pointerup", onResizeEnd, true);
    window.addEventListener("pointercancel", onResizeEnd, true);
  }

  function onResizeMove(event) {
    if (!drag || !drag.resizing) return;
    var dir = drag.dir;
    var minW = (drag.win.app.window && drag.win.app.window.minWidth) || 300;
    var minH = (drag.win.app.window && drag.win.app.window.minHeight) || 220;
    var rect = {
      x: drag.rect.x,
      y: drag.rect.y,
      w: drag.rect.w,
      h: drag.rect.h
    };
    var dx = event.clientX - drag.startX;
    var dy = event.clientY - drag.startY;
    if (dir.indexOf("e") !== -1) rect.w = clamp(drag.rect.w + dx, minW, window.innerWidth - rect.x);
    if (dir.indexOf("s") !== -1) rect.h = clamp(drag.rect.h + dy, minH, window.innerHeight - rect.y - 4);
    if (dir.indexOf("w") !== -1) {
      var width = clamp(drag.rect.w - dx, minW, drag.rect.x + drag.rect.w);
      rect.x = drag.rect.x + (drag.rect.w - width);
      rect.w = width;
    }
    if (dir.indexOf("n") !== -1) {
      var height = clamp(drag.rect.h - dy, minH, drag.rect.y + drag.rect.h);
      rect.y = drag.rect.y + (drag.rect.h - height);
      rect.h = height;
    }
    applyRect(drag.win, rect);
  }

  function onResizeEnd() {
    if (!drag) return;
    var win = drag.win;
    var wasResizing = drag.resizing;
    drag = null;
    document.documentElement.classList.remove("gp-dragging");
    window.removeEventListener("pointermove", onResizeMove, true);
    window.removeEventListener("pointerup", onResizeEnd, true);
    window.removeEventListener("pointercancel", onResizeEnd, true);
    if (wasResizing) rememberRect(win);
  }

  /* ---------------------------------------------------------------------
     Taskbar
     --------------------------------------------------------------------- */

  function syncTaskbar() {
    var list = document.getElementById("gp-task-list");
    if (!list) return;
    list.textContent = "";
    var pinned = barPins();
    allOpen().forEach(function (win) {
      /* A pinned app is already on the bar; a second button for the same
         window would read as a second copy of it. */
      if (pinned.indexOf(win.app.id) !== -1) return;
      var chip = protoClone("gp-task-proto");
      if (!chip) return;
      chip.setAttribute("data-task", win.key);
      chip.title = win.app.title + (win.min ? " (minimised)" : "");
      protoGlyph(chip, win.app);
      var label = chip.querySelector(".gp-task-label");
      if (label) label.textContent = win.app.title;
      chip.classList.toggle("is-active", focused === win.key && !win.min);
      chip.addEventListener("click", function () {
        if (focused === win.key && !win.min) {
          minimize(win.key);
          return;
        }
        win.min = false;
        win.el.classList.remove("is-min");
        focus(win.key);
      });
      chip.addEventListener("auxclick", function (event) {
        if (event.button === 1) closeWindow(win.key);
      });
      chip.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        dockChipMenu(win, event.clientX, event.clientY);
      });
      list.appendChild(chip);
    });
    var start = document.getElementById("gp-task-start");
    if (start) start.classList.toggle("is-open", isLauncherOpen());
    syncPins();
  }

  /* ---------------------------------------------------------------------
     Pins: apps and Steam games on the bar or the desktop
     --------------------------------------------------------------------- */

  function findWindow(appId) {
    var found = null;
    allOpen().forEach(function (win) {
      if (!found && win.app.id === appId) found = win;
    });
    if (!found) {
      Object.keys(wins).forEach(function (key) {
        var win = wins[key];
        if (!found && win && !win.closed && win.app.id === appId) found = win;
      });
    }
    return found;
  }

  /* Every open window of one app, oldest first. An app pinned to the bar owns
     a single button there, so this is how that button finds its windows. */
  function appWindows(appId) {
    var list = [];
    allOpen().forEach(function (win) {
      if (win.app.id === appId) list.push(win);
    });
    return list;
  }

  function barPins() {
    var list = state.barPins;
    if (!Array.isArray(list)) list = layoutList("dock");
    if (!Array.isArray(list)) list = [];
    return list.filter(function (id) {
      return !!apps[id] && !isHidden(id);
    });
  }

  function gamePins() {
    return Array.isArray(state.games) ? state.games : [];
  }

  function syncPins() {
    var host = document.getElementById("gp-task-pins");
    if (!host) return;
    host.textContent = "";
    barPins().forEach(function (id) {
      var app = apps[id];
      if (!app) return;
      var node = el("button", "gp-pin");
      node.type = "button";
      node.setAttribute("data-app", id);
      node.title = app.title + " — click to open or minimise, right-click for more";
      node.setAttribute("aria-label", app.title);
      var icon = iconNode(app);
      while (icon.firstChild) node.appendChild(icon.firstChild);
      var open1 = appWindows(id);
      node.classList.toggle("is-running", open1.length > 0);
      node.classList.toggle("is-active", open1.some(function (item) {
        return focused === item.key && !item.min;
      }));
      node.addEventListener("click", function () {
        var list = appWindows(id);
        if (!list.length) {
          open(id);
          return;
        }
        /* The button is the window: clicking it while one is in front tucks it
           away (the page keeps running), clicking it again brings it back. */
        var active = null;
        list.forEach(function (item) {
          if (focused === item.key && !item.min) active = item;
        });
        if (active) {
          minimize(active.key);
          return;
        }
        var visible = list.filter(function (item) {
          return !item.min;
        });
        var target = visible.length ? visible[visible.length - 1] : list[list.length - 1];
        target.min = false;
        target.el.classList.remove("is-min");
        focus(target.key);
      });
      node.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        pinMenu(id, event.clientX, event.clientY);
      });
      host.appendChild(node);
    });
    gamePins().forEach(function (game) {
      if (!game || !game.bar) return;
      var key = gameWindowKey(game);
      var live = wins[key] && !wins[key].closed ? wins[key] : null;
      var node = el("button", "gp-pin is-game");
      node.type = "button";
      node.title = game.name + " — click to open or minimise, right-click for more";
      node.setAttribute("aria-label", game.name || "Game");
      /* The controller mark is there from the start, so a cover that never
         loads leaves a proper icon on the button instead of a bare letter. */
      var pinGlyph = gameGlyph();
      pinGlyph.classList.add("gp-pin-glyph");
      node.appendChild(pinGlyph);
      if (game.cover) {
        var img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.addEventListener("load", function () {
          pinGlyph.style.display = "none";
        });
        img.addEventListener("error", function () {
          img.remove();
        });
        img.src = game.cover;
        node.appendChild(img);
      }
      node.classList.toggle("is-running", !!live);
      node.classList.toggle("is-active", !!live && focused === key && !live.min);
      node.addEventListener("click", function () {
        openGameApp(game);
      });
      node.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        gamePinMenu(game, event.clientX, event.clientY);
      });
      host.appendChild(node);
    });
  }

  function pinApp(id, where) {
    if (!apps[id]) return false;
    if (where === "desktop") {
      if (layoutList("desktop").indexOf(id) === -1 && state.extraDesktop.indexOf(id) === -1) {
        state.extraDesktop.push(id);
        save(true);
        buildDesktop();
      }
      return true;
    }
    var list = barPins().slice(0);
    if (list.indexOf(id) === -1) {
      list.push(id);
      state.barPins = list;
      save(true);
      syncPins();
    }
    return true;
  }

  function unpinApp(id, where) {
    if (where === "desktop") {
      state.extraDesktop = state.extraDesktop.filter(function (item) {
        return item !== id;
      });
      save(true);
      buildDesktop();
      return true;
    }
    state.barPins = barPins().filter(function (item) {
      return item !== id;
    });
    save(true);
    syncPins();
    return true;
  }

  /* Right-click a pinned app: one more window, or the usual window actions. */
  function pinMenu(id, x, y) {
    var app = appOf(id);
    if (!app) return;
    var list = appWindows(id);
    var items = [];
    if (list.length) {
      items.push({ label: "Focus", run: function () { open(id); } });
    } else {
      items.push({ label: "Open", run: function () { open(id); } });
    }
    if (app.kind === "module") {
      items.push({
        label: "New window",
        run: function () {
          open(id, { fresh: true });
        }
      });
    }
    if (list.length) {
      items.push("-");
      items.push({
        label: list.length > 1 ? "Minimise all" : "Minimise",
        run: function () {
          list.forEach(function (item) {
            minimize(item.key);
          });
        }
      });
      items.push({
        label: list.length > 1 ? "Close all windows" : "Close window",
        run: function () {
          list.slice(0).forEach(function (item) {
            closeWindow(item.key);
          });
        }
      });
    }
    items.push("-");
    items.push({
      label: "Unpin from taskbar",
      run: function () {
        unpinApp(id, "bar");
      }
    });
    openCtx(x, y, items);
  }

  function pinGame(game, where) {
    if (!game || !game.url) return false;
    var name = String(game.name || game.url);
    var list = gamePins().slice(0);
    var entry = null;
    list.forEach(function (item) {
      if (item && item.name === name) entry = item;
    });
    if (!entry) {
      entry = { name: name, url: game.url, cover: game.cover || "", desktop: false, bar: false };
      list.push(entry);
    }
    if (where === "bar") entry.bar = true;
    else entry.desktop = true;
    state.games = list;
    save(true);
    syncPins();
    buildDesktop();
    return true;
  }

  function refreshPins() {
    syncPins();
  }

  /* ---------------------------------------------------------------------
     Now playing: Grove's music player, miniaturised on the bar
     --------------------------------------------------------------------- */

  /* The Music and Spotify windows both frame Grove's Music module, which is
     the same origin as the desktop, so its player can be read and driven from
     here without the module knowing about it. */
  function musicFrame() {
    var found = null;
    allOpen().forEach(function (win) {
      if (found || !win.body) return;
      if (win.app.id !== "spotify" && win.app.id !== "music") return;
      var frame = win.body.querySelector("iframe");
      var doc = null;
      try {
        doc = frame && frame.contentDocument;
      } catch (error) {
        doc = null;
      }
      if (doc && doc.getElementById("np-title")) found = frame;
    });
    return found;
  }

  function musicButton(name) {
    var frame = musicFrame();
    var doc = null;
    try {
      doc = frame && frame.contentDocument;
    } catch (error) {
      doc = null;
    }
    return doc ? doc.getElementById(name) : null;
  }

  function paintNow() {
    var box = document.getElementById("gp-now");
    if (!box) return;
    var frame = musicFrame();
    var doc = null;
    try {
      doc = frame && frame.contentDocument;
    } catch (error) {
      doc = null;
    }
    var title = doc && doc.getElementById("np-title");
    var text = title ? (title.textContent || "").trim() : "";
    if (!text || text === "Nothing playing") {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.querySelector(".gp-now-title").textContent = text;
    var artist = doc.getElementById("np-artist");
    box.querySelector(".gp-now-artist").textContent = artist ? (artist.textContent || "").trim() : "";
    var art = doc.getElementById("np-art");
    var cover = document.getElementById("gp-now-art");
    var image = art && art.style.backgroundImage;
    if (image && image !== "none") {
      cover.style.backgroundImage = image;
      cover.textContent = "";
      cover.classList.add("has-art");
    } else {
      cover.style.backgroundImage = "";
      cover.textContent = "\u266a";
      cover.classList.remove("has-art");
    }
    var icon = doc.getElementById("np-play-icon");
    box.classList.toggle("is-playing", !!icon && /pause/.test(icon.className));
  }

  function bindNow() {
    var box = document.getElementById("gp-now");
    if (!box) return;
    box.querySelector(".gp-now-play").addEventListener("click", function (event) {
      event.stopPropagation();
      var button = musicButton("np-play");
      if (button) button.click();
      setTimeout(paintNow, 220);
    });
    box.querySelector(".gp-now-next").addEventListener("click", function (event) {
      event.stopPropagation();
      var button = musicButton("np-next");
      if (button) button.click();
      setTimeout(paintNow, 700);
    });
    box.addEventListener("click", function () {
      var target = null;
      allOpen().forEach(function (win) {
        if (!target && (win.app.id === "spotify" || win.app.id === "music")) target = win;
      });
      if (target) {
        target.min = false;
        target.el.classList.remove("is-min");
        focus(target.key);
      }
    });
    setInterval(paintNow, 1500);
    paintNow();
  }

  /* ---------------------------------------------------------------------
     The bar: one shelf, auto-hiding
     --------------------------------------------------------------------- */

  function barShow(show) {
    clearTimeout(barHideTimer);
    if (!setting("barAutoHide")) {
      document.documentElement.classList.remove("gp-bar-away");
      return;
    }
    if (show) barHover = true;
    document.documentElement.classList.toggle("gp-bar-away", !show);
  }

  function barSchedule() {
    clearTimeout(barHideTimer);
    if (!setting("barAutoHide")) return;
    barHideTimer = setTimeout(function () {
      if (barHover) return;
      document.documentElement.classList.add("gp-bar-away");
      Object.keys(wins).forEach(function (key) {
        var win = wins[key];
        if (!win || win.max || win.closed) return;
        applyRect(win, clampRect(win.rect));
      });
    }, Math.max(200, Number((manifest.defaults && manifest.defaults.bar && manifest.defaults.bar.hideDelayMs) || 900)));
  }

  function bindBar() {
    var bar = document.getElementById("gp-taskbar");
    if (bar) {
      bar.addEventListener("pointerenter", function () {
        barShow(true);
      });
      bar.addEventListener("pointerleave", function () {
        barHover = false;
        barSchedule();
      });
    }
    var peek = document.getElementById("gp-bar-peek");
    if (peek) {
      peek.addEventListener("pointerenter", function () {
        barShow(true);
      });
    }
    window.addEventListener("pointermove", function (event) {
      if (window.innerHeight - event.clientY <= 8) {
        barShow(true);
        return;
      }
      if (!barHover) barSchedule();
    }, { passive: true });
    barShow(!setting("barAutoHide"));
    barSchedule();
  }

  function tickClock() {
    var time = document.getElementById("gp-clock-time");
    var date = document.getElementById("gp-clock-date");
    var now = new Date();
    if (time) {
      var showSeconds = !!setting("seconds");
      time.textContent = now.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
        second: showSeconds ? "2-digit" : undefined
      });
    }
    if (date) date.textContent = now.toLocaleDateString([], { month: "short", day: "numeric" });
    var big = document.getElementById("gp-clock-big");
    if (big) {
      big.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      var long = document.getElementById("gp-clock-long");
      if (long) long.textContent = now.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });
      var utc = document.getElementById("gp-clock-utc");
      if (utc) utc.textContent = "UTC " + now.toISOString().slice(11, 19);
    }
  }

  function updateStatus() {
    var dot = document.getElementById("gp-tray-status");
    if (!dot) return;
    var online = true;
    try {
      if (typeof self.GP2Engine !== "undefined" && self.GP2Engine.lastError) online = false;
    } catch (error) {
      online = true;
    }
    dot.classList.toggle("is-off", !online);
    dot.title = online ? "Desktop shell running" : "The proxy engine reported an error";
  }

  /* ---------------------------------------------------------------------
     Dock behaviour
     --------------------------------------------------------------------- */

  function updateDock() {
    var sidebar = document.getElementById("sidebar");
    if (!sidebar) return;
    /* The dock steps aside when a window is using the whole screen, which is
       when it would otherwise sit on top of the content. Ordinary windows keep
       it in place, so the shelf is still one click away. */
    var anyMax = allOpen().some(function (win) {
      return win.max;
    });
    var away = !!setting("dockAutoHide") && anyMax && !dockHover;
    sidebar.classList.toggle("gp-dock-away", away);
    /* The right-hand button stays put: it is one icon, not a shelf, so a
       maximised window loses nothing by keeping it. */
    sidebar.classList.toggle("gp-dock-mini", setting("dockSize") === "compact");
    document.documentElement.classList.toggle("gp-dock-compact", setting("dockSize") === "compact");
    document.documentElement.classList.toggle("gp-dock-large", setting("dockSize") === "large");
  }

  function peekDock() {
    dockHover = true;
    updateDock();
    clearTimeout(dockHideTimer);
  }

  function leaveDock() {
    clearTimeout(dockHideTimer);
    dockHideTimer = setTimeout(function () {
      dockHover = false;
      updateDock();
    }, 420);
  }

  function nearDockBand(event) {
    return window.innerHeight - event.clientY <= 62;
  }

  function bindDock() {
    var sidebar = document.getElementById("sidebar");
    var peek = document.getElementById("gp-dock-peek");
    if (sidebar) {
      sidebar.addEventListener("pointerenter", function () {
        dockOver = true;
        peekDock();
      });
      sidebar.addEventListener("pointerleave", function () {
        dockOver = false;
        leaveDock();
      });
      sidebar.addEventListener("focusin", peekDock);
    }
    if (peek) {
      peek.addEventListener("pointerenter", peekDock);
      peek.addEventListener("pointerleave", leaveDock);
    }
    /* The dock comes back while the pointer is in the strip above the taskbar
       and goes away again once it leaves, so it does not vanish under a
       pointer that is still there. */
    window.addEventListener("pointermove", function (event) {
      if (nearDockBand(event) && allOpen().length) {
        peekDock();
        return;
      }
      if (dockHover && !dockOver) leaveDock();
    }, { passive: true });
    var logo = sidebar && sidebar.querySelector(".gp-dock-logo");
    if (logo) {
      logo.setAttribute("role", "button");
      logo.setAttribute("tabindex", "0");
      logo.setAttribute("title", "Open the app launcher");
      logo.addEventListener("click", toggleLauncher);
      logo.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggleLauncher();
        }
      });
    }
  }

  function applyDockLayout() {
    var dockIds = layoutList("dock");
    var tabs = {};
    dockIds.forEach(function (id) {
      var app = apps[id];
      if (app && app.tab) tabs[app.tab] = true;
    });
    var buttons = document.querySelectorAll("#sidebar .sidebar-btn");
    for (var i = 0; i < buttons.length; i++) {
      var tab = buttons[i].getAttribute("data-tab");
      if (!tab) continue;
      var keep = !!tabs[tab];
      buttons[i].style.setProperty("display", keep ? "" : "none", keep ? "" : "important");
    }
    var labels = {
      g4mes: "Steam",
      browser: "Firefox",
      community: "Discord"
    };
    Object.keys(labels).forEach(function (tab) {
      var button = document.querySelector('.sidebar-btn[data-tab="' + tab + '"]');
      if (!button) return;
      var label = button.querySelector(".gp-dock-label") || button.querySelector(".sidebar-label");
      if (label) label.textContent = labels[tab];
      button.setAttribute("aria-label", labels[tab]);
    });
  }

  /* ---------------------------------------------------------------------
     Desktop shortcuts
     --------------------------------------------------------------------- */

  var selectedIcon = null;

  function buildDesktop() {
    var host = document.getElementById("gp-desktop");
    if (!host) return;
    host.textContent = "";
    var root = document.documentElement;
    root.classList.toggle("gp-icons-large", state.iconSize === "large");
    root.classList.toggle("gp-icons-small", state.iconSize === "small");
    var ids = layoutList("desktop").slice(0);
    state.extraDesktop.forEach(function (id) {
      if (ids.indexOf(id) === -1 && apps[id]) ids.push(id);
    });
    if (state.iconSort === "name") {
      ids.sort(function (a, b) {
        var left = String((apps[a] && apps[a].title) || a);
        var right = String((apps[b] && apps[b].title) || b);
        return left.localeCompare(right);
      });
    }
    ids.forEach(function (id) {
      var app = apps[id];
      if (!app || isHidden(id)) return;
      var button = protoClone("gp-desk-icon-proto");
      if (!button) return;
      button.setAttribute("data-app", id);
      button.title = app.description || app.title;
      var glyph = button.querySelector(".gp-desk-glyph");
      var icon = iconNode(app);
      if (glyph) {
        glyph.textContent = "";
        while (icon.firstChild) glyph.appendChild(icon.firstChild);
      }
      var name = button.querySelector(".gp-desk-name");
      if (name) name.textContent = app.title;
      button.addEventListener("click", function () {
        selectIcon(button);
      });
      button.addEventListener("dblclick", function () {
        open(id);
      });
      button.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        event.stopPropagation();
        selectIcon(button);
        iconMenu(id, event.clientX, event.clientY);
      });
      button.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open(id);
        }
      });
      host.appendChild(button);
    });

    /* Pinned games sit after the apps, like shortcuts a user dropped there. */
    gamePins().forEach(function (game) {
      if (!game || !game.desktop) return;
      var button = protoClone("gp-desk-icon-proto");
      if (!button) return;
      button.setAttribute("data-app", "game:" + game.name);
      button.classList.add("is-game");
      button.title = game.name + " \u2014 double-click to play";
      var glyph = button.querySelector(".gp-desk-glyph");
      if (glyph) {
        glyph.textContent = "";
        if (game.cover) {
          var img = document.createElement("img");
          img.alt = "";
          img.loading = "lazy";
          img.addEventListener("error", function () {
            img.remove();
            glyph.appendChild(gameGlyph());
          });
          img.src = game.cover;
          glyph.appendChild(img);
        } else {
          glyph.appendChild(gameGlyph());
        }
      }
      var name = button.querySelector(".gp-desk-name");
      if (name) name.textContent = game.name || "Game";
      button.addEventListener("click", function () {
        selectIcon(button);
      });
      button.addEventListener("dblclick", function () {
        playGame(game);
      });
      button.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        event.stopPropagation();
        selectIcon(button);
        var items = [{ label: "Play", run: function () { playGame(game); } }];
        var live = gameWindow(game);
        if (live) {
          items.push({ label: "Minimise", run: function () { minimize(live.key); } });
          items.push({ label: "Close", run: function () { closeWindow(live.key); } });
        }
        items.push("-");
        items.push({ label: "Open in an about:blank tab", run: function () { openGameBlank(game); } });
        items.push({ label: "Remove from home", run: function () { unpinGame(game, "desktop"); } });
        items.push({ label: "Remove from taskbar", run: function () { unpinGame(game, "bar"); } });
        openCtx(event.clientX, event.clientY, items);
      });
      button.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          playGame(game);
        }
      });
      host.appendChild(button);
    });
  }

  function selectIcon(button) {
    if (selectedIcon) selectedIcon.classList.remove("is-selected");
    selectedIcon = button;
    if (button) button.classList.add("is-selected");
  }

  /* ---------------------------------------------------------------------
     Launcher
     --------------------------------------------------------------------- */

  function isLauncherOpen() {
    var host = document.getElementById("gp-launcher");
    return !!host && host.classList.contains("is-open");
  }

  function launcherTile(app) {
    var tile = protoClone("gp-launcher-tile-proto");
    if (!tile) return null;
    tile.setAttribute("data-app", app.id);
    tile.title = app.title;
    var box = tile.querySelector(".gp-tile-icon");
    var icon = iconNode(app);
    if (box) {
      box.textContent = "";
      while (icon.firstChild) box.appendChild(icon.firstChild);
    }
    var title = tile.querySelector(".gp-tile-text b");
    if (title) title.textContent = app.title;
    tile.addEventListener("click", function () {
      closeLauncher();
      open(app.id);
    });
    tile.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      event.stopPropagation();
      openCtx(event.clientX, event.clientY, [
        { label: "Open", run: function () { closeLauncher(); open(app.id); } },
        { label: "Pin to taskbar", run: function () { pinApp(app.id, "bar"); } }
      ]);
    });
    return tile;
  }

  function startRow(app) {
    var row = el("button", "gp-start-row");
    row.type = "button";
    row.setAttribute("data-app", app.id);
    row.title = app.title;
    var box = el("span", "gp-tile-icon");
    var icon = iconNode(app);
    while (icon.firstChild) box.appendChild(icon.firstChild);
    row.appendChild(box);
    row.appendChild(el("span", "gp-start-row-name", app.title));
    row.addEventListener("click", function () {
      closeLauncher();
      open(app.id);
    });
    row.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      event.stopPropagation();
      openCtx(event.clientX, event.clientY, [
        { label: "Open", run: function () { closeLauncher(); open(app.id); } },
        { label: "Pin to taskbar", run: function () { pinApp(app.id, "bar"); } }
      ]);
    });
    return row;
  }

  function byTitle(a, b) {
    var left = String((apps[a] && apps[a].title) || a);
    var right = String((apps[b] && apps[b].title) || b);
    return left.localeCompare(right);
  }

  function buildLauncher(filter) {
    var body = document.getElementById("gp-launcher-body");
    if (!body) return;
    body.textContent = "";
    var query = String(filter || "").trim().toLowerCase();
    var ids = appOrder.filter(function (id) {
      return apps[id] && !isHidden(id);
    });
    ids.sort(byTitle);
    var matches = ids.filter(function (id) {
      var app = apps[id];
      if (!query) return true;
      var haystack = [app.title, app.subtitle, app.category].join(" ").toLowerCase();
      return haystack.indexOf(query) !== -1;
    });

    var all = document.getElementById("gp-start-all");
    if (all) {
      var listing = state.startAll || !!query;
      all.textContent = listing ? "Back" : "All apps";
      all.setAttribute("aria-pressed", listing ? "true" : "false");
    }

    var head = el("div", "gp-start-head");
    head.appendChild(el("h3", null, query ? "Results" : state.startAll ? "All apps" : "Pinned"));
    body.appendChild(head);

    if (state.startAll || query) {
      if (!matches.length) {
        body.appendChild(el("p", "gp-launcher-empty", "No matching app"));
        return;
      }
      var list = el("div", "gp-start-list");
      matches.forEach(function (id) {
        list.appendChild(startRow(apps[id]));
      });
      body.appendChild(list);
      return;
    }

    var grid = el("div", "gp-start-grid");
    ids.forEach(function (id) {
      var tile = launcherTile(apps[id]);
      if (tile) grid.appendChild(tile);
    });
    body.appendChild(grid);
  }

  function openLauncher() {
    var host = document.getElementById("gp-launcher");
    if (!host) return;
    state.startAll = false;
    buildLauncher("");
    host.classList.add("is-open");
    host.setAttribute("aria-hidden", "false");
    var input = document.getElementById("gp-launcher-search");
    if (input) {
      input.value = "";
      setTimeout(function () {
        input.focus();
      }, 20);
    }
    document.getElementById("gp-task-start") && document.getElementById("gp-task-start").classList.add("is-open");
    document.getElementById("gp-task-start") && document.getElementById("gp-task-start").setAttribute("aria-expanded", "true");
  }

  function closeLauncher() {
    var host = document.getElementById("gp-launcher");
    if (!host) return;
    host.classList.remove("is-open");
    host.setAttribute("aria-hidden", "true");
    var start = document.getElementById("gp-task-start");
    if (start) {
      start.classList.remove("is-open");
      start.setAttribute("aria-expanded", "false");
    }
  }

  function toggleLauncher() {
    if (isLauncherOpen()) closeLauncher();
    else openLauncher();
  }

  function bindLauncher() {
    var input = document.getElementById("gp-launcher-search");
    if (input) {
      input.addEventListener("input", function () {
        state.startAll = false;
        buildLauncher(input.value);
      });
      input.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
          event.preventDefault();
          closeLauncher();
          return;
        }
        if (event.key === "Enter") {
          var first = document.querySelector("#gp-launcher-body .gp-launcher-tile, #gp-launcher-body .gp-start-row");
          if (first) first.click();
        }
      });
    }
    var all = document.getElementById("gp-start-all");
    if (all) {
      all.addEventListener("click", function () {
        state.startAll = !state.startAll;
        var field = document.getElementById("gp-launcher-search");
        if (field) field.value = "";
        buildLauncher("");
        var again = document.getElementById("gp-launcher-search");
        if (again && !state.startAll) again.focus();
      });
    }
    var user = document.getElementById("gp-start-user");
    if (user) {
      user.addEventListener("click", function () {
        closeLauncher();
        open("account");
      });
    }
    var name = document.getElementById("gp-start-name");
    var avatar = document.getElementById("gp-start-avatar");
    if (name && avatar) {
      var who = "Guest";
      try {
        var session = JSON.parse(localStorage.getItem("gp-account-session") || "null");
        if (session && typeof session === "object") {
          who = session.name || session.username || session.email || who;
        }
      } catch (error) {
        /* signed out */
      }
      who = typeof who === "string" && who.trim() ? who.trim() : "Guest";
      name.textContent = who;
      avatar.textContent = who.charAt(0).toUpperCase();
    }
    var power = document.getElementById("gp-start-power");
    if (power) {
      power.addEventListener("click", function (event) {
        event.stopPropagation();
        closeLauncher();
        var rect = power.getBoundingClientRect();
        openCtx(rect.left - 130, rect.top - 10, [
          { label: "Lock", run: lockScreen },
          { label: "Restart", run: function () { location.reload(); } }
        ]);
      });
    }
    var start = document.getElementById("gp-task-start");
    if (start) {
      start.addEventListener("click", function () {
        toggleLauncher();
      });
    }
    var showdesk = document.getElementById("gp-tray-showdesk");
    if (showdesk) showdesk.addEventListener("click", showDesktop);
    document.addEventListener("pointerdown", function (event) {
      if (!isLauncherOpen()) return;
      if (event.target.closest("#gp-launcher")) return;
      if (event.target.closest("#gp-task-start")) return;
      closeLauncher();
    }, true);
  }

  function showDesktop() {
    allOpen().forEach(function (win) {
      minimize(win.id);
    });
  }


  /* ---------------------------------------------------------------------
     Steam
     --------------------------------------------------------------------- */

  function buildSteam(win, panel) {
    var proto = document.getElementById("gp-steam-proto");
    if (!proto) {
      win.body.appendChild(panel);
      return;
    }
    win.body.appendChild(proto);
    proto.id = "gp-steam-live";

    /* Steam is a library, not a dialog: open it wide enough that a row of
       capsules fits without the user dragging the corner first. The layout
       pass sizes windows after this runs, so wait a frame and then widen. */
    {
      setTimeout(function () {
        var frame = proto.closest(".gp-win") || (win.body && win.body.closest(".gp-win"));
        if (!frame) return;
        var box = frame.getBoundingClientRect();
        if (!box.width || box.width >= 900) return;
        frame.style.width = Math.max(360, Math.min(1180, Math.round(window.innerWidth * 0.94))) + "px";
        frame.style.height = Math.max(420, Math.min(760, Math.round(window.innerHeight * 0.86))) + "px";
        frame.style.left = "auto";
        frame.style.right = "3vw";
        frame.style.top = "5vh";
      }, 60);
    }

    var steam = (manifest && manifest.steam) || {};
    var hero = steam.hero || {};
    var heroBox = proto.querySelector("#gp-steam-hero");
    if (heroBox && hero.cover) heroBox.style.backgroundImage = 'url("' + hero.cover + '")';
    var heroName = proto.querySelector("#gp-steam-hero-name");
    if (heroName) heroName.textContent = hero.name || "Steam";
    var heroText = proto.querySelector("#gp-steam-hero-text");
    if (heroText) heroText.textContent = hero.description || hero.tagline || "";
    var heroTags = proto.querySelector("#gp-steam-hero-tags");
    if (heroTags) {
      heroTags.textContent = "";
      (hero.tags || []).forEach(function (tag) {
        heroTags.appendChild(el("span", null, tag));
      });
    }
    var heroMeta = proto.querySelector("#gp-steam-hero-meta");
    if (heroMeta) heroMeta.textContent = [hero.developer, hero.year].filter(Boolean).join(" \u00b7 ");
    var heroPlay = proto.querySelector("#gp-steam-hero-play");
    if (heroPlay) {
      heroPlay.addEventListener("click", function () {
        playGame(hero);
      });
    }
    var heroActions = proto.querySelector("#gp-steam-hero-actions");
    if (heroActions) {
      heroActions.appendChild(pinButton(hero, "desktop"));
      heroActions.appendChild(pinButton(hero, "bar"));
    }

    /* The hero cycles the same peak list as the home row, swapping the fields
       the manifest hero already uses so Play keeps working on whatever is on
       screen. */
    var peak = window.GP_PEAK || [];
    if (peak.length && heroBox && heroName) {
      var peakIndex = 0;
      var showPeak = function () {
        var game = peak[peakIndex % peak.length];
        peakIndex += 1;
        var meta = window.GPSteam ? GPSteam.meta(game) : { genre: "", tags: [] };
        hero.name = game.name;
        hero.url = game.url;
        hero.cover = game.img || "";
        hero.description = window.GPSteam ? GPSteam.describe(game) : "";
        hero.tags = [meta.genre].concat(meta.tags || []).filter(Boolean);
        hero.developer = "";
        hero.year = "";
        heroBox.style.backgroundImage = game.img ? 'url("' + game.img + '")' : "";
        /* A landscape banner reads better behind the hero than a portrait
           capsule; only swap once it is actually available. */
        if (game.banner && game.banner !== game.img) {
          var probe = new Image();
          (function (banner) {
            probe.onload = function () {
              if (hero.name !== game.name) return;
              hero.cover = banner;
              heroBox.style.backgroundImage = 'url("' + banner + '")';
            };
          })(game.banner);
          probe.src = game.banner;
        }
        heroName.textContent = game.name;
        if (heroText) heroText.textContent = hero.description;
        if (heroTags) {
          heroTags.textContent = "";
          hero.tags.slice(0, 4).forEach(function (tag) {
            heroTags.appendChild(el("span", null, tag));
          });
        }
        if (heroMeta) heroMeta.textContent = "Peak pick " + (peakIndex % peak.length || peak.length) + " of " + peak.length;
      };
      showPeak();
      window.setInterval(showPeak, 7000);
    }

    var shelf = proto.querySelector("#gp-steam-shelf");
    if (shelf) {
      shelf.textContent = "";
      (steam.featured || []).forEach(function (game) {
        var card = steamCard(game);
        if (card) shelf.appendChild(card);
      });
      if (!shelf.firstChild) shelf.appendChild(el("p", "gp-util-note", "No featured games are configured in apps.json."));
    }

    var slot = proto.querySelector('[data-steam-slot="library"]');
    if (slot) {
      if (window.GPSteam && typeof GPSteam.mount === "function") {
        GPSteam.mount(slot, {
          onPlay: playGame,
          onOpenTab: openGameBlank,
          onPin: function (game) {
            pinGame(game, "desktop");
          }
        });
        var libHead = proto.querySelector("#gp-steam-library .gp-steam-section-head");
        if (libHead && !libHead.querySelector(".gp-steam-lib-count")) {
          var libCount = el("span", "gp-steam-lib-count", "loading\u2026");
          libHead.appendChild(libCount);
          document.addEventListener("gs-library-ready", function (event) {
            var total = event && event.detail ? event.detail.count : 0;
            libCount.textContent = total.toLocaleString() + " games \u00b7 " + GPSteam.genres.length + " genres";
          });
        }
      } else {
        slot.appendChild(panel);
      }
    }

    /* The library is the point of the app, so it sits directly under the hero
       instead of below a shelf of six featured games. */
    var heroBoxEl = proto.querySelector("#gp-steam-hero");
    var libraryTop = proto.querySelector("#gp-steam-library");
    if (heroBoxEl && libraryTop) heroBoxEl.parentNode.insertBefore(libraryTop, heroBoxEl.nextSibling);

    /* The original browser keeps its own search and source tabs, one section
       further down, so nothing that lived here before disappears. */
    var librarySection = proto.querySelector("#gp-steam-library");
    if (librarySection) {
      var sources = el("section", "gp-steam-section");
      sources.id = "gp-steam-sources-section";
      var sourcesHead = el("div", "gp-steam-section-head");
      sourcesHead.appendChild(el("h3", null, "Game sources"));
      sourcesHead.appendChild(el("span", null, "the original browser, by source"));
      sources.appendChild(sourcesHead);
      var holder = el("div", "gp-steam-sources");
      holder.appendChild(panel);
      sources.appendChild(holder);
      /* The source browser is the tallest thing in the window, so it goes
         last: Links would otherwise sit behind ten thousand pixels of it. */
      var linksSection = proto.querySelector("#gp-steam-links-section");
      if (linksSection && linksSection.nextSibling) {
        linksSection.parentNode.insertBefore(sources, linksSection.nextSibling);
      } else if (linksSection) {
        linksSection.parentNode.appendChild(sources);
      } else {
        proto.querySelector(".gp-steam-main").appendChild(sources);
      }
      var side = proto.querySelector(".gp-steam-side");
      if (side) {
        var sourcesBtn = el("button", "gp-steam-nav-btn", "Sources");
        sourcesBtn.type = "button";
        sourcesBtn.setAttribute("data-steam-view", "sources");
        side.appendChild(sourcesBtn);
      }
    }

    /* Nav: scroll the Steam column itself. scrollIntoView() walked up to the
       page scroller, which is why a click landed somewhere else and then
       drifted back to the middle. */
    var nav = proto.querySelectorAll("[data-steam-view]");
    var steamMain = proto.querySelector(".gp-steam-main");
    var sectionIds = {
      featured: "gp-steam-hero",
      library: "gp-steam-library",
      recent: "gp-steam-recent-section",
      links: "gp-steam-links-section",
      sources: "gp-steam-sources-section"
    };
    /* Sections below the library move while their own panels load, so the
       destination is measured every frame and again once things settle. */
    var jumpTo = function (view) {
      var target = proto.querySelector("#" + sectionIds[view]);
      if (!target || !steamMain) return;
      var started = null;
      var step = function (now) {
        if (started === null) started = now;
        var dest = Math.max(0, target.offsetTop - 6);
        var diff = dest - steamMain.scrollTop;
        if (Math.abs(diff) < 2 || now - started > 700) {
          steamMain.scrollTop = dest;
          return;
        }
        steamMain.scrollTop += diff * 0.25;
        window.requestAnimationFrame(step);
      };
      window.requestAnimationFrame(step);
      /* Panels above keep growing as their own fetches land, so keep the
         section pinned until it stops moving (or the user takes over). */
      if (settleTimer) window.clearInterval(settleTimer);
      var stable = 0;
      var startedAt = Date.now();
      settleTimer = window.setInterval(function () {
        var dest = Math.max(0, target.offsetTop - 6);
        if (Math.abs(dest - steamMain.scrollTop) <= 4) stable += 1;
        else {
          stable = 0;
          steamMain.scrollTop = dest;
        }
        if (stable >= 3 || Date.now() - startedAt > 6000) {
          window.clearInterval(settleTimer);
          settleTimer = null;
        }
      }, 200);
    };
    var settleTimer = null;
    var stopSettle = function () {
      if (settleTimer) {
        window.clearInterval(settleTimer);
        settleTimer = null;
      }
    };
    if (steamMain) {
      steamMain.addEventListener("wheel", stopSettle, { passive: true });
      steamMain.addEventListener("touchstart", stopSettle, { passive: true });
    }
    for (var i = 0; i < nav.length; i++) {
      nav[i].addEventListener("click", function (event) {
        jumpTo(event.currentTarget.getAttribute("data-steam-view"));
      });
    }

    /* ...and keep the active button on whatever the scrollbar is showing. */
    if (steamMain) {
      var spies = [];
      for (var s = 0; s < nav.length; s++) {
        var view = nav[s].getAttribute("data-steam-view");
        var node = proto.querySelector("#" + sectionIds[view]);
        if (node) spies.push({ button: nav[s], node: node });
      }
      spies.sort(function (a, b) { return a.node.offsetTop - b.node.offsetTop; });
      var syncNav = function () {
        if (!spies.length) return;
        /* Nearest section top wins: a short section (Recent) would otherwise
           hand the highlight straight to Links. */
        var active = spies[0];
        var best = Infinity;
        for (var k = 0; k < spies.length; k++) {
          var distance = Math.abs(spies[k].node.offsetTop - steamMain.scrollTop);
          if (distance < best) {
            best = distance;
            active = spies[k];
          }
        }
        if (steamMain.scrollTop + steamMain.clientHeight >= steamMain.scrollHeight - 6) {
          active = spies[spies.length - 1];
        }
        for (var m = 0; m < spies.length; m++) {
          spies[m].button.classList.toggle("is-active", spies[m] === active);
        }
      };
      var queued = false;
      steamMain.addEventListener("scroll", function () {
        if (queued) return;
        queued = true;
        window.requestAnimationFrame(function () {
          queued = false;
          syncNav();
        });
      });
      syncNav();
    }

    renderRecentSteam(proto);
  }

  function steamCard(game) {
    var card = protoClone("gp-steam-card-proto");
    if (!card) return null;
    card.title = game.description || game.name;
    var img = card.querySelector(".gp-steam-cover");
    if (img) {
      if (game.cover) {
        img.src = game.cover;
        img.loading = "lazy";
        img.alt = "";
        img.addEventListener("error", function () {
          img.style.visibility = "hidden";
        });
      } else {
        img.remove();
      }
    }
    var title = card.querySelector(".gp-steam-card-body b");
    if (title) title.textContent = game.name || "Game";
    var meta = card.querySelector(".gp-steam-meta");
    if (meta) {
      if (game.tags && game.tags.length) meta.textContent = game.tags.join(" \u00b7 ");
      else meta.remove();
    }
    var blurb = card.querySelector(".gp-steam-card-body > span:last-child");
    if (blurb) blurb.textContent = game.description || "";
    card.addEventListener("click", function () {
      playGame(game);
    });
    card.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      event.stopPropagation();
      var onHome = gamePins().some(function (entry) {
        return entry && entry.name === game.name && entry.desktop;
      });
      var onBar = gamePins().some(function (entry) {
        return entry && entry.name === game.name && entry.bar;
      });
      openCtx(event.clientX, event.clientY, [
        { label: "Play", run: function () { playGame(game); } },
        { label: "Open in an about:blank tab", run: function () { openGameBlank(game); } },
        "-",
        onHome
          ? { label: "Remove from home", run: function () { unpinGame(game, "desktop"); } }
          : { label: "Add to home", run: function () { pinGame(game, "desktop"); } },
        onBar
          ? { label: "Remove from taskbar", run: function () { unpinGame(game, "bar"); } }
          : { label: "Add to taskbar", run: function () { pinGame(game, "bar"); } }
      ]);
    });
    var item = el("div", "gp-steam-item");
    item.appendChild(card);
    var pins = el("div", "gp-pin-row");
    pins.appendChild(pinButton(game, "desktop"));
    pins.appendChild(pinButton(game, "bar"));
    item.appendChild(pins);
    return item;
  }

  function pinButton(game, where) {
    var label = where === "bar" ? "Add to taskbar" : "Add to home";
    var node = el("button", "gp-pin-btn", label);
    node.type = "button";
    node.title = label + " \u2014 " + (game.name || "game");
    node.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      pinGame(game, where);
      node.textContent = where === "bar" ? "On the taskbar" : "On the home screen";
      setTimeout(function () {
        node.textContent = label;
      }, 1400);
    });
    return node;
  }

  function renderRecentSteam(proto) {
    var host = proto && proto.querySelector("#gp-steam-recent");
    if (!host) return;
    host.textContent = "";
    var recent = readJSON(RECENT_KEY, []);
    if (!Array.isArray(recent) || !recent.length) {
      host.appendChild(el("p", "gp-util-note", "Games you start from here show up in this list."));
      return;
    }
    recent.slice(0, 8).forEach(function (game) {
      var row = el("button", "gp-steam-recent-row");
      row.type = "button";
      if (game.cover) {
        var img = document.createElement("img");
        img.src = game.cover;
        img.alt = "";
        img.loading = "lazy";
        row.appendChild(img);
      }
      row.appendChild(el("span", null, game.name));
      row.appendChild(el("span", "gp-recent-when", game.at ? new Date(game.at).toLocaleDateString([], { month: "short", day: "numeric" }) : ""));
      row.addEventListener("click", function () {
        playGame(game);
      });
      host.appendChild(row);
    });
  }

  function recordRecent(game) {
    if (!game || !game.url) return;
    var recent = readJSON(RECENT_KEY, []);
    if (!Array.isArray(recent)) recent = [];
    recent = recent.filter(function (item) {
      return item && item.url !== game.url;
    });
    recent.unshift({
      name: game.name || "Game",
      url: game.url,
      cover: game.cover || "",
      at: Date.now()
    });
    writeJSON(RECENT_KEY, recent.slice(0, 12));
    var live = document.getElementById("gp-steam-live");
    if (live) renderRecentSteam(live);
  }

  /* ---------------------------------------------------------------------
     Games as apps
     ---------------------------------------------------------------------
     A game from the Steam library opens like an app: its own window, the
     game's name on the title bar, its cover on the icon, the ordinary window
     buttons, all eight resize grips and a button on the bar while it runs.
     Each game gets one window; launching it again brings that window back.
     --------------------------------------------------------------------- */

  function gameSlug(game) {
    var text = String((game && (game.name || game.url)) || "game")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    return text || "game";
  }

  /* Keyed on the address, not the title: the library card, the taskbar, the
     desktop shortcut and app.html's own openg4mes(name, url) all reach the
     same game, and two of them used to miss each other and open it twice. */
  function gameWindowKey(game) {
    var url = String((game && game.url) || "").trim();
    if (url) return "game:" + gameSlug({ url: url });
    return "game:" + gameSlug(game);
  }

  function gameApp(game) {
    return {
      id: gameWindowKey(game),
      title: game.name || "Game",
      subtitle: "",
      description: game.description || "",
      kind: "game",
      url: game.url,
      proxy: !!game.proxy,
      game: game,
      icon: game.cover
        ? { type: "image", src: game.cover }
        : { type: "path", viewBox: "0 0 24 24", path: "M7.2 7.5h9.6a4.3 4.3 0 0 1 4.2 5.2l-.7 3.1a2.6 2.6 0 0 1-4.5 1.2L14.8 15H9.2l-1 1.9a2.6 2.6 0 0 1-4.5-1.2l-.7-3.1a4.3 4.3 0 0 1 4.2-5.1zM8.3 10.3v3.2M6.7 11.9h3.2", style: "stroke" },
      window: { width: 1120, height: 720, minWidth: 360, minHeight: 240 },
      accent: "#66c0f4"
    };
  }

  /* jsDelivr serves .html as text/plain, so pointing a frame at a game's URL
     paints its source code and nothing runs - that is why games "did not
     launch". The game's HTML is fetched here and written into the window, so
     the page that runs is the markup itself, not a link to it. The frame
     element is only the container: it keeps a game's own CSS out of the
     desktop, and lets the pages that call document.write() (the jsDelivr
     loader pages do) draw themselves without wiping the site. */
  function gameEmbedHTML(html, url) {
    var dir = String(url || "")
      .replace(/[#?].*$/, "")
      .replace(/[^/]*$/, "");
    var base = '<base href="' + dir.replace(/"/g, "&quot;") + '">';
    if (/<base\s/i.test(html)) return html;
    if (/<head[^>]*>/i.test(html)) {
      return html.replace(/<head[^>]*>/i, function (tag) {
        return tag + base;
      });
    }
    if (/<html[^>]*>/i.test(html)) {
      return html.replace(/<html[^>]*>/i, function (tag) {
        return tag + "<head>" + base + "</head>";
      });
    }
    return base + html;
  }

  function gameFrame(app) {
    var host = el("div", "gp-game-hold");
    var frame = document.createElement("iframe");
    frame.className = "gp-game-frame";
    frame.setAttribute("allow", "autoplay; fullscreen; encrypted-media; clipboard-write; gamepad; microphone; camera; pointer-lock; picture-in-picture");
    frame.setAttribute("allowfullscreen", "");
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    /* Games fill their window; a loading screen that measures taller than the
       frame would otherwise put browser scrollbars down the sides of it. */
    frame.setAttribute("scrolling", "no");
    host.appendChild(frame);

    var note = el("div", "gp-game-note", "Loading " + (app.title || "game") + "\u2026");
    host.appendChild(note);

    var direct = app.proxy ? "pages/frame.html?url=" + encodeURIComponent(app.url) : app.url;
    function showDirect(failed) {
      frame.src = direct;
      if (!failed) {
        note.remove();
        return;
      }
      note.textContent = "Embedding was blocked, so " + (app.title || "the game") + " is loading on its own.";
      setTimeout(function () {
        if (note.parentNode) note.remove();
      }, 3000);
    }

    if (!app.url) {
      note.textContent = "This game has no address.";
      return host;
    }

    fetch(app.url, { mode: "cors", credentials: "omit" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.text();
      })
      .then(function (html) {
        if (!html || !/<(?:!doctype|html|head|body)/i.test(html)) throw new Error("not a page");
        frame.srcdoc = gameEmbedHTML(html, app.url);
        note.remove();
      })
      .catch(function () {
        showDirect(true);
      });

    return host;
  }

  function gameWindow(game) {
    if (!game) return null;
    var win = wins[gameWindowKey(game)];
    return win && !win.closed ? win : null;
  }

  function launchGame(game, options) {
    if (!game || !game.url) return null;
    recordRecent(game);
    var live = gameWindow(game);
    if (live && !(options && options.fresh)) {
      live.min = false;
      live.el.classList.remove("is-min", "is-closed");
      if (!live.el.isConnected) {
        var layer = document.getElementById("gp-windows");
        if (layer) layer.appendChild(live.el);
      }
      focus(live.key);
      return live;
    }
    var created = createWindow(gameApp(game), gameWindowKey(game));
    if (!created) return null;
    if (options && options.max) toggleMax(created.key);
    focus(created.key);
    return created;
  }

  /* The same game in a plain about:blank tab, framed: the address bar, the
     title and the history keep saying about:blank. js/backlinks.js already
     owns that cloak, so it is used when it has loaded. */
  function openGameBlank(game) {
    if (!game || !game.url) return false;
    if (window.GPBacklinks && typeof window.GPBacklinks.open === "function") {
      window.GPBacklinks.open(game.url);
      return true;
    }
    var tab = null;
    try {
      tab = window.open("about:blank", "_blank");
    } catch (error) {
      tab = null;
    }
    if (!tab) return false;
    try {
      tab.location.replace(game.url);
    } catch (error) {
      /* the tab is open and blank; the browser stops us here */
    }
    return true;
  }

  /* A game's button behaves like an app's: bring it forward, or tuck it away
     when it is the window in front. */
  function openGameApp(game) {
    var live = gameWindow(game);
    if (!live) {
      playGame(game);
      return false;
    }
    if (focused === live.key && !live.min) {
      minimize(live.key);
      return true;
    }
    live.min = false;
    live.el.classList.remove("is-min", "is-closed");
    focus(live.key);
    return true;
  }

  function unpinGame(game, where) {
    if (!game) return false;
    var kept = [];
    gamePins().forEach(function (item) {
      if (!item || item.name !== game.name) {
        kept.push(item);
        return;
      }
      if (where === "bar") item.bar = false;
      else item.desktop = false;
      if (item.bar || item.desktop) kept.push(item);
    });
    state.games = kept;
    save(true);
    syncPins();
    buildDesktop();
    return true;
  }

  function gamePinMenu(game, x, y) {
    var live = gameWindow(game);
    var items = [];
    if (live) {
      items.push({ label: "Focus", run: function () { openGameApp(game); } });
      items.push({ label: "Minimise", run: function () { minimize(live.key); } });
      items.push({ label: "Close", run: function () { closeWindow(live.key); } });
    } else {
      items.push({ label: "Play", run: function () { playGame(game); } });
    }
    items.push("-");
    items.push({ label: "Open in an about:blank tab", run: function () { openGameBlank(game); } });
    if (!live) {
      items.push("-");
      items.push({ label: "Remove from home and taskbar", run: function () { unpinGame(game, "desktop"); unpinGame(game, "bar"); } });
    } else {
      items.push("-");
      items.push({ label: "Remove from taskbar", run: function () { unpinGame(game, "bar"); } });
    }
    openCtx(x, y, items);
  }

  /* The Steam library cards are the site's own: their click handlers call
     app.html's openg4mes(name, url), which shows the game in the old in-window
     viewer. That is the launch this replaces. The global is wrapped for
     anything that calls it, and a capture listener catches the cards
     themselves, because their handlers keep the game in a closure. */
  function gameFromLibrary(name) {
    var wanted = String(name || "").trim().toLowerCase();
    if (!wanted) return null;
    var found = null;
    function scan(list) {
      (Array.isArray(list) ? list : []).forEach(function (item) {
        if (found || !item || !item.url) return;
        if (String(item.name || item.title || "").trim().toLowerCase() === wanted) found = item;
      });
    }
    try {
      if (typeof DATA === "object" && DATA) Object.keys(DATA).forEach(function (key) { scan(DATA[key]); });
    } catch (error) {
      /* the stash has not loaded yet */
    }
    try { scan(window.CUSTOM_GAMES); } catch (error) { /* not there */ }
    if (!found) return null;
    return { name: found.name || name, url: found.url, cover: found.img || found.cover || "" };
  }

  function cardName(card) {
    var heading = card && card.querySelector("h3");
    if (!heading) return "";
    var text = "";
    for (var i = 0; i < heading.childNodes.length; i++) {
      if (heading.childNodes[i].nodeType === 3) text += heading.childNodes[i].nodeValue;
    }
    return (text || heading.textContent || "").trim();
  }

  function launchFromCard(card) {
    var name = cardName(card);
    var game = gameFromLibrary(name);
    if (!game) return false;
    if (!game.cover) {
      var img = card.querySelector("img");
      if (img) game.cover = img.getAttribute("src") || "";
    }
    launchGame(game);
    return true;
  }

  function hookSteamLaunch() {
    if (typeof window.openg4mes === "function" && !window.openg4mes.__gpWindowed) {
      var originalOpen = window.openg4mes;
      var windowed = function (name, url) {
        if (!url) {
          var known = gameFromLibrary(name);
          if (!known) return originalOpen.apply(window, arguments);
          launchGame(known);
          return undefined;
        }
        launchGame({ name: name || "Game", url: url });
        return undefined;
      };
      windowed.__gpWindowed = true;
      window.openg4mes = windowed;
    }
    if (hookSteamLaunch.bound) return;
    hookSteamLaunch.bound = true;
    /* Capture phase: this runs before the card's own click handler, so the
       old viewer never opens. */
    document.addEventListener(
      "click",
      function (event) {
        var target = event.target;
        if (!target || !target.closest) return;
        var card = target.closest(".g4mes-card");
        if (!card) return;
        if (target.closest(".fav-btn")) return;
        if (!launchFromCard(card)) return;
        event.preventDefault();
        event.stopPropagation();
      },
      true
    );
  }

  function playGame(game) {
    if (!game || !game.url) return;
    launchGame(game);
  }

  /* ---------------------------------------------------------------------
     Utilities
     --------------------------------------------------------------------- */

  function wireUtility(name) {
    if (name === "notes") wireNotes();
    else if (name === "calculator") wireCalculator();
    else if (name === "clock") wireClock();
    else if (name === "files") wireFiles();
    else if (name === "about") wireAbout();
    else if (name === "control") wireControl();
  }

  /* Notes ---------------------------------------------------------------- */

  function loadNotes() {
    var saved = readJSON(NOTES_KEY, null);
    if (Array.isArray(saved) && saved.length) return saved;
    return [{ id: "n1", title: "Welcome", body: "Notes are saved in this browser.\n\nUse New note for a second page. Everything here is local to this device.", at: Date.now() }];
  }

  function saveNotes() {
    writeJSON(NOTES_KEY, notesState.list);
    var status = document.getElementById("gp-notes-status");
    if (status) {
      status.textContent = "Saved " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
    }
  }

  function renderNotesList() {
    var select = document.getElementById("gp-notes-list");
    if (!select) return;
    select.textContent = "";
    notesState.list.forEach(function (note) {
      var option = document.createElement("option");
      option.value = note.id;
      option.textContent = note.title || "Untitled";
      select.appendChild(option);
    });
    if (notesState.id) select.value = notesState.id;
  }

  function showNote(id) {
    var note = null;
    notesState.list.forEach(function (item) {
      if (item.id === id) note = item;
    });
    if (!note) return;
    notesState.id = id;
    var title = document.getElementById("gp-notes-title");
    var body = document.getElementById("gp-notes-body");
    if (title) title.value = note.title || "";
    if (body) body.value = note.body || "";
    renderNotesList();
  }

  function wireNotes() {
    notesState.list = loadNotes();
    showNote(notesState.list[0].id);
    var select = document.getElementById("gp-notes-list");
    var title = document.getElementById("gp-notes-title");
    var body = document.getElementById("gp-notes-body");
    var saveSoon = function () {
      var note = null;
      notesState.list.forEach(function (item) {
        if (item.id === notesState.id) note = item;
      });
      if (!note) return;
      note.title = title ? title.value : "";
      note.body = body ? body.value : "";
      note.at = Date.now();
      renderNotesList();
      clearTimeout(notesState.timer);
      notesState.timer = setTimeout(saveNotes, 400);
    };
    if (title) title.addEventListener("input", saveSoon);
    if (body) body.addEventListener("input", saveSoon);
    if (select) {
      select.addEventListener("change", function () {
        showNote(select.value);
      });
    }
    var buttons = document.querySelectorAll("[data-notes]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function (event) {
        event.preventDefault();
        var action = event.currentTarget.getAttribute("data-notes");
        if (action === "new") {
          var note = {
            id: "n" + Date.now().toString(36),
            title: "Untitled",
            body: "",
            at: Date.now()
          };
          notesState.list.unshift(note);
          writeJSON(NOTES_KEY, notesState.list);
          showNote(note.id);
          if (title) {
            title.focus();
            title.select();
          }
        } else if (action === "delete") {
          if (notesState.list.length < 2) {
            var status = document.getElementById("gp-notes-status");
            if (status) status.textContent = "Keep at least one note.";
            return;
          }
          notesState.list = notesState.list.filter(function (item) {
            return item.id !== notesState.id;
          });
          writeJSON(NOTES_KEY, notesState.list);
          showNote(notesState.list[0].id);
        }
      });
    }
  }

  /* Calculator ----------------------------------------------------------- */

  function calcEvaluate(expr) {
    var clean = String(expr || "").replace(/\u00d7/g, "*").replace(/\u00f7/g, "/").replace(/\u2212/g, "-");
    if (!clean.trim()) return "0";
    if (!/^[0-9+\-*/().%\s]+$/.test(clean)) return "Error";
    /* 07 is a legacy octal literal and throws in strict mode. Normalise it to
       7, and drop runs of leading zeros in general. */
    clean = clean.replace(/(^|[^\d.])0+(?=\d)/g, "$1");
    var open = (clean.match(/\(/g) || []).length;
    var close = (clean.match(/\)/g) || []).length;
    for (var i = 0; i < open - close; i++) clean += ")";
    try {
      /* Only digits and operators reach this point, so Function is contained. */
      var result = Function('"use strict";return (' + clean + ")")();
      if (typeof result !== "number" || !isFinite(result)) return "Error";
      var text = String(Math.round(result * 1e10) / 1e10);
      return text.length > 14 ? Number(result).toPrecision(10) : text;
    } catch (error) {
      return "Error";
    }
  }

  function calcPaint() {
    var out = document.getElementById("gp-calc-out");
    var line = document.getElementById("gp-calc-expr");
    if (out) out.textContent = calcShown;
    if (line) line.textContent = calcExpr;
  }

  function calcPress(key) {
    if (key === "clear") {
      calcExpr = "";
      calcShown = "0";
    } else if (key === "back") {
      calcExpr = calcExpr.slice(0, -1);
      calcShown = calcExpr || "0";
    } else if (key === "sign") {
      if (calcExpr) {
        if (calcExpr.charAt(0) === "-") calcExpr = calcExpr.slice(1);
        else calcExpr = "-" + calcExpr;
        calcShown = calcExpr;
      }
    } else if (key === "percent") {
      var value = Number(calcEvaluate(calcExpr));
      if (!isNaN(value)) {
        calcExpr = String(value / 100);
        calcShown = calcExpr;
      }
    } else if (key === "=") {
      calcShown = calcEvaluate(calcExpr);
      calcExpr = calcShown === "Error" ? "" : calcShown;
    } else if (key === "(" || key === ")") {
      calcExpr += key;
      calcShown = calcExpr;
    } else {
      calcExpr += key;
      calcShown = calcExpr;
    }
    calcPaint();
  }

  function wireCalculator() {
    calcExpr = "";
    calcShown = "0";
    calcPaint();
    var keys = document.querySelectorAll("[data-calc]");
    for (var i = 0; i < keys.length; i++) {
      keys[i].addEventListener("click", function (event) {
        var key = event.currentTarget.getAttribute("data-calc");
        calcPress(key);
      });
    }
  }

  function calcKeyboard(event) {
    if (focused !== "calculator") return;
    var target = event.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
    var key = event.key;
    if (/^[0-9.]$/.test(key) || key === "+" || key === "-" || key === "*" || key === "/" || key === "%" || key === "(" || key === ")") {
      event.preventDefault();
      calcPress(key);
    } else if (key === "Enter" || key === "=") {
      event.preventDefault();
      calcPress("=");
    } else if (key === "Backspace") {
      event.preventDefault();
      calcPress("back");
    } else if (key === "Escape") {
      event.preventDefault();
      calcPress("clear");
    }
  }

  /* Clock ---------------------------------------------------------------- */

  function wireClock() {
    stopwatch.running = false;
    stopwatch.base = 0;
    var out = document.getElementById("gp-watch-out");
    if (out) out.textContent = "00:00.0";
    var start = document.getElementById("gp-watch-start");
    var reset = document.querySelector('[data-watch="reset"]');
    if (start) {
      start.addEventListener("click", function () {
        if (stopwatch.running) {
          stopwatch.running = false;
          stopwatch.base += Date.now() - stopwatch.at;
          start.textContent = "Resume";
        } else {
          stopwatch.running = true;
          stopwatch.at = Date.now();
          start.textContent = "Stop";
          watchTick();
        }
      });
    }
    if (reset) {
      reset.addEventListener("click", function () {
        stopwatch.running = false;
        stopwatch.base = 0;
        if (start) start.textContent = "Start";
        if (out) out.textContent = "00:00.0";
      });
    }
    watchTick();
  }

  function watchTick() {
    var out = document.getElementById("gp-watch-out");
    if (!out) return;
    var ms = stopwatch.base + (stopwatch.running ? Date.now() - stopwatch.at : 0);
    var minutes = Math.floor(ms / 60000);
    var seconds = Math.floor((ms % 60000) / 1000);
    var tenths = Math.floor((ms % 1000) / 100);
    out.textContent = String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0") + "." + tenths;
    clearTimeout(stopwatch.timer);
    if (stopwatch.running) stopwatch.timer = setTimeout(watchTick, 100);
  }

  /* Files ---------------------------------------------------------------- */

  function bytesText(value) {
    if (value < 1024) return value + " B";
    if (value < 1048576) return (value / 1024).toFixed(1) + " KB";
    return (value / 1048576).toFixed(2) + " MB";
  }

  function listStorage() {
    var rows = [];
    var total = 0;
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (key === null) continue;
      var value = "";
      try {
        value = localStorage.getItem(key) || "";
      } catch (error) {
        value = "";
      }
      var size = (key.length + value.length) * 2;
      total += size;
      rows.push({ key: key, value: value, size: size });
    }
    rows.sort(function (a, b) {
      return b.size - a.size;
    });
    return { rows: rows, total: total };
  }

  function renderFiles() {
    var host = document.getElementById("gp-files-list");
    var usage = document.getElementById("gp-files-usage");
    var bar = document.getElementById("gp-files-bar");
    if (!host) return;
    var data = listStorage();
    host.textContent = "";
    var limit = 5 * 1024 * 1024;
    if (bar) bar.style.width = Math.min(100, Math.round((data.total / limit) * 100)) + "%";
    if (usage) usage.textContent = data.rows.length + " entries \u00b7 " + bytesText(data.total) + " of about 5 MB";
    if (!data.rows.length) {
      host.appendChild(el("p", "gp-util-note", "Nothing is stored yet."));
      return;
    }
    data.rows.forEach(function (row) {
      var line = el("div", "gp-file-row");
      line.setAttribute("data-key", row.key);
      line.appendChild(el("span", "gp-file-name", row.key));
      line.appendChild(el("span", "gp-file-size", bytesText(row.size)));
      line.classList.toggle("is-active", row.key === filesSelected);
      line.addEventListener("click", function () {
        filesSelected = row.key;
        renderFiles();
        var preview = document.getElementById("gp-files-preview");
        if (preview) {
          var text = row.value;
          try {
            text = JSON.stringify(JSON.parse(row.value), null, 2);
          } catch (error) {
            text = row.value;
          }
          preview.textContent = text.length > 4000 ? text.slice(0, 4000) + "\n\u2026" : text;
        }
      });
      host.appendChild(line);
    });
  }

  function wireFiles() {
    filesSelected = null;
    renderFiles();
    var preview = document.getElementById("gp-files-preview");
    if (preview) preview.textContent = "Select an entry to preview it.";
    var buttons = document.querySelectorAll("[data-files]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function (event) {
        var action = event.currentTarget.getAttribute("data-files");
        var status = document.getElementById("gp-files-status");
        if (action === "refresh") {
          renderFiles();
        } else if (action === "export") {
          var data = {};
          for (var k = 0; k < localStorage.length; k++) {
            var key = localStorage.key(k);
            if (key !== null) data[key] = localStorage.getItem(key);
          }
          var blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
          var link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = "game-paradise-local-data.json";
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(function () {
            URL.revokeObjectURL(link.href);
          }, 1500);
          if (status) status.textContent = "Exported.";
        } else if (action === "delete") {
          if (!filesSelected) {
            if (status) status.textContent = "Pick an entry first.";
            return;
          }
          try {
            localStorage.removeItem(filesSelected);
          } catch (error) {
            if (status) status.textContent = "Could not delete that entry.";
            return;
          }
          if (status) status.textContent = "Deleted " + filesSelected + ".";
          filesSelected = null;
          var preview = document.getElementById("gp-files-preview");
          if (preview) preview.textContent = "Select an entry to preview it.";
          renderFiles();
        }
      });
    }
  }

  /* About ---------------------------------------------------------------- */

  function wireAbout() {
    var grid = document.getElementById("gp-about-grid");
    var shortcuts = document.getElementById("gp-about-shortcuts");
    var description = document.getElementById("gp-about-desc");
    if (description) description.textContent = manifest.about || "";
    if (grid) {
      grid.textContent = "";
      var isolated = "No";
      try {
        isolated = window.crossOriginIsolated ? "Yes" : "No";
      } catch (error) {
        isolated = "Unknown";
      }
      var sw = "Not registered";
      try {
        sw = navigator.serviceWorker && navigator.serviceWorker.controller ? "Active" : "Not controlling this page";
      } catch (error) {
        sw = "Unavailable";
      }
      var engine = "Not loaded yet";
      try {
        if (typeof self.GP2 !== "undefined" && self.GP2.controller) engine = "Ready";
        else if (typeof self.GP2Engine !== "undefined" && self.GP2Engine.started) engine = "Downloading";
      } catch (error) {
        engine = "Unknown";
      }
      var storage = listStorage();
      var cards = [
        ["Product", manifest.product + " " + (manifest.edition || "")],
        ["Version", manifest.version || "?"],
        ["Cross-origin isolated", isolated],
        ["Service worker", sw],
        ["Proxy engine", engine],
        ["Saved entries", storage.rows.length + " \u00b7 " + bytesText(storage.total)],
        ["Open windows", String(allOpen().length)],
        ["User agent", String(navigator.userAgent || "").slice(0, 90)]
      ];
      cards.forEach(function (pair) {
        var card = el("div", "gp-about-card");
        card.appendChild(el("b", null, pair[0]));
        card.appendChild(el("span", null, pair[1]));
        grid.appendChild(card);
      });
    }
    if (shortcuts) {
      shortcuts.textContent = "";
      (manifest.shortcuts || []).forEach(function (entry) {
        var line = el("div", "gp-shortcut");
        line.appendChild(el("kbd", null, entry.keys));
        line.appendChild(el("span", null, entry.action));
        shortcuts.appendChild(line);
      });
    }
    var buttons = document.querySelectorAll("[data-about]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function (event) {
        var action = event.currentTarget.getAttribute("data-about");
        if (action === "reset") resetDesktop();
        else if (action === "reload") location.reload();
      });
    }
  }

  /* Desktop settings ----------------------------------------------------- */

  var ACCENTS = ["#ff6a00", "#ff7139", "#5865f2", "#66c0f4", "#3ecf8e", "#f4c95d", "#f472b6", "#a78bfa", "#e5e7eb"];

  function wireControl() {
    var swatches = document.getElementById("gp-set-swatches");
    if (swatches) {
      swatches.textContent = "";
      ACCENTS.forEach(function (color) {
        var button = el("button", "gp-swatch");
        button.type = "button";
        button.style.background = color;
        button.title = color;
        button.setAttribute("data-accent", color);
        button.classList.toggle("is-active", String(setting("accent")).toLowerCase() === color.toLowerCase());
        button.addEventListener("click", function () {
          setSetting("accent", color);
          applyAppearance();
          wireRefresh(swatches, "[data-accent]", "is-active", function (node) {
            return node.getAttribute("data-accent") === color;
          });
        });
        swatches.appendChild(button);
      });
    }
    var wallpaper = document.getElementById("gp-set-wallpaper");
    if (wallpaper) {
      wallpaper.value = setting("wallpaper") || "";
      wallpaper.addEventListener("change", function () {
        setSetting("wallpaper", wallpaper.value.trim());
        applyAppearance();
      });
      buildWallpaperGrid(wallpaper);
    }
    var filter = document.getElementById("gp-set-filter");
    var filterAmount = document.getElementById("gp-set-filter-amount");
    var filterValue = document.getElementById("gp-set-filter-value");
    if (filter) {
      filter.value = String(setting("filter") || "none");
      filter.addEventListener("change", function () {
        setSetting("filter", filter.value);
        applyAppearance();
      });
    }
    if (filterAmount) {
      filterAmount.value = String(Math.round(Number(setting("filterAmount")) || 0));
      if (filterValue) filterValue.textContent = filterAmount.value + "%";
      filterAmount.addEventListener("input", function () {
        if (filterValue) filterValue.textContent = filterAmount.value + "%";
        setSetting("filterAmount", Number(filterAmount.value));
        applyAppearance();
      });
    }
    var dim = document.getElementById("gp-set-dim");
    if (dim) {
      dim.value = String(Math.round(Number(setting("dim") || 0) * 100));
      var dimValue = document.getElementById("gp-set-dim-value");
      if (dimValue) dimValue.textContent = dim.value + "%";
      dim.addEventListener("input", function () {
        if (dimValue) dimValue.textContent = dim.value + "%";
        setSetting("dim", Number(dim.value) / 100);
        applyAppearance();
      });
    }
    toggleInput("gp-set-bar-hide", "barAutoHide", function () {
      barShow(true);
    });
    toggleInput("gp-set-clock", "clock", tickClock);
    toggleInput("gp-set-seconds", "seconds", tickClock);
    toggleInput("gp-set-motion", "motion", applyAppearance);

    var size = document.getElementById("gp-set-dock-size");
    if (size) {
      size.value = setting("dockSize") || "comfortable";
      size.addEventListener("change", function () {
        setSetting("dockSize", size.value);
        updateDock();
      });
    }
    var pos = document.getElementById("gp-set-dock-pos");
    if (pos) {
      pos.value = setting("dockPos") || "bottom";
      pos.addEventListener("change", function () {
        setSetting("dockPos", pos.value);
        applyDockPosition(pos.value);
      });
    }
    var buttons = document.querySelectorAll("[data-control]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function (event) {
        var action = event.currentTarget.getAttribute("data-control");
        if (action === "reset") resetDesktop();
        else if (action === "reset-windows") {
          state.windows = {};
          Object.keys(wins).forEach(function (id) {
            var win = wins[id];
            if (!win.closed) {
              win.max = false;
              win.el.classList.remove("is-max");
              applyRect(win, defaultRect(win.app));
            }
          });
          save(true);
          updateDock();
        }
      });
    }
  }

  function toggleInput(id, name, after) {
    var input = document.getElementById(id);
    if (!input) return;
    input.checked = !!setting(name);
    input.addEventListener("change", function () {
      setSetting(name, input.checked);
      if (after) after();
    });
  }

  function wireRefresh(host, selector, className, match) {
    var nodes = host.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].classList.toggle(className, match(nodes[i]));
    }
  }

  function applyDockPosition(position) {
    var sidebar = document.getElementById("sidebar");
    if (!sidebar) return;
    sidebar.classList.toggle("left-sidebar", position === "left");
    sidebar.classList.toggle("right-sidebar", position === "right");
    try {
      if (typeof window.setSidebarPosition === "function") window.setSidebarPosition(position);
    } catch (error) {
      console.warn("[desktop] could not move the dock:", error);
    }
    updateDock();
  }

  function applyAppearance() {
    var accent = setting("accent") || "#ff6a00";
    try {
      if (typeof window.setAccent === "function") window.setAccent(accent);
      else {
        document.documentElement.style.setProperty("--accent", accent);
      }
    } catch (error) {
      document.documentElement.style.setProperty("--accent", accent);
    }
    var wallpaper = setting("wallpaper") || "";
    var layer = document.getElementById("custom-bg");
    if (layer) {
      layer.style.backgroundImage = wallpaper ? 'url("' + wallpaper + '")' : "";
      layer.style.display = wallpaper ? "block" : "none";
    }
    document.documentElement.classList.toggle("gp-has-wallpaper", !!wallpaper);
    var filter = String(setting("filter") || "none");
    var amount = clamp(Number(setting("filterAmount")), 0, 100);
    var css = "none";
    if (filter === "blur") css = "blur(" + (amount / 100 * 12).toFixed(1) + "px)";
    else if (filter === "bright") css = "brightness(" + (1 + amount / 100).toFixed(2) + ")";
    else if (filter === "dim") css = "brightness(" + (1 - amount / 100 * 0.8).toFixed(2) + ")";
    else if (filter === "saturate") css = "saturate(" + (1 + amount / 50).toFixed(2) + ")";
    else if (filter === "gray") css = "grayscale(" + (amount / 100).toFixed(2) + ")";
    else if (filter === "sepia") css = "sepia(" + (amount / 100).toFixed(2) + ")";
    else if (filter === "contrast") css = "contrast(" + (1 + amount / 100).toFixed(2) + ")";
    document.documentElement.style.setProperty("--gp-filter", css);
    var dim = clamp(Number(setting("dim")) || 0, 0, 0.8);
    document.documentElement.style.setProperty("--gp-window-bg", "rgba(13, 16, 23, " + (1 - dim * 0.55).toFixed(3) + ")");
    document.documentElement.classList.toggle("gp-nomotion", !setting("motion"));
  }

  function applySettings() {
    applyAppearance();
    applyDockPosition(setting("dockPos") || "bottom");
    updateDock();
    tickClock();
    refreshPins();
    var clock = document.getElementById("gp-tray-clock");
    if (clock) clock.style.display = setting("clock") === false ? "none" : "";
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */

  function runAction(app) {
    if (app.action === "roblox") {
      var steam = (manifest && manifest.steam) || {};
      var hero = steam.hero || {};
      open("steam");
      playGame(hero);
      return true;
    }
    if (app.action === "spotify") {
      open("firefox");
      setTimeout(function () {
        var input = document.getElementById("wb-url");
        var form = document.getElementById("wb-form");
        if (!input) return;
        input.value = "https://open.spotify.com/";
        try {
          if (form && typeof form.requestSubmit === "function") form.requestSubmit();
          else if (form) form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
        } catch (error) {
          console.warn("[desktop] spotify navigation failed:", error);
        }
      }, 260);
      return true;
    }
    if (app.action === "links") {
      try {
        if (window.GPShell && typeof window.GPShell.links === "function") {
          window.GPShell.links();
          return true;
        }
      } catch (error) {
        console.warn("[desktop] links failed:", error);
      }
      return false;
    }
    return false;
  }

  /* ---------------------------------------------------------------------
     switchTab bridge
     --------------------------------------------------------------------- */

  function bridgeSwitchTab() {
    var original = window.switchTab;
    if (typeof original !== "function" || original.__gpDesktop) return;
    var wrapped = function (tabId) {
      var target = null;
      appOrder.forEach(function (id) {
        if (apps[id] && apps[id].tab === tabId) target = id;
      });
      if (target) {
        /* Clicking the icon of the app you are already looking at puts it away,
           like a taskbar button; clicking it again brings it back. */
        var win = wins[target];
        if (win && !win.closed && !win.min && focused === target) return minimize(target);
        return open(target);
      }
      return original.apply(this, arguments);
    };
    wrapped.__gpDesktop = true;
    window.switchTab = wrapped;
  }

  /* ---------------------------------------------------------------------
     Keyboard
     --------------------------------------------------------------------- */

  function nextWindow() {
    var list = allOpen();
    if (!list.length) return;
    var index = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === focused) index = i;
    }
    var next = list[(index + 1) % list.length];
    if (!next) return;
    if (next.min) {
      next.min = false;
      next.el.classList.remove("is-min");
    }
    focus(next.id);
  }

  function onKey(event) {
    var target = event.target;
    var typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

    if (event.ctrlKey && event.code === "Space") {
      event.preventDefault();
      toggleLauncher();
      return;
    }
    if (event.ctrlKey && event.shiftKey && (event.key === "n" || event.key === "N")) {
      if (focused && wins[focused]) {
        event.preventDefault();
        open(wins[focused].app.id, { fresh: true });
      }
      return;
    }
    if (event.ctrlKey && event.altKey && (event.key === "b" || event.key === "B")) {
      event.preventDefault();
      setSetting("barAutoHide", !setting("barAutoHide"));
      barShow(true);
      return;
    }
    if (event.altKey && event.key === "Tab") {
      event.preventDefault();
      nextWindow();
      return;
    }
    if (event.ctrlKey && event.altKey && (event.key === "d" || event.key === "D")) {
      event.preventDefault();
      showDesktop();
      return;
    }
    if (typing) return;
    if (event.key === "Escape") {
      if (isLauncherOpen()) {
        event.preventDefault();
        closeLauncher();
        return;
      }
      if (focused && !(document.getElementById("g4mes-viewer") || {}).classList?.contains?.("active")) {
        event.preventDefault();
        minimize(focused);
      }
      return;
    }
    if (!focused) return;
    if (event.ctrlKey && (event.key === "w" || event.key === "W")) {
      event.preventDefault();
      closeWindow(focused);
      return;
    }
    if (event.ctrlKey && (event.key === "m" || event.key === "M")) {
      event.preventDefault();
      minimize(focused);
      return;
    }
    if (event.ctrlKey && event.shiftKey && (event.key === "F" || event.key === "f")) {
      event.preventDefault();
      toggleMax(focused);
    }
  }

  /* ---------------------------------------------------------------------
     Context menus
     --------------------------------------------------------------------- */

  function closeCtx() {
    var host = document.getElementById("gp-ctx");
    if (!host) return;
    host.classList.remove("is-open");
    host.setAttribute("aria-hidden", "true");
    host.textContent = "";
  }

  function openCtx(x, y, items) {
    var host = document.getElementById("gp-ctx");
    if (!host || !Array.isArray(items) || !items.length) return;
    host.textContent = "";
    items.forEach(function (item) {
      if (item === "-") {
        host.appendChild(el("div", "gp-ctx-sep"));
        return;
      }
      var button = el("button", "gp-ctx-item");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.appendChild(el("span", "gp-ctx-check", item.checked ? "\u2713" : ""));
      button.appendChild(el("span", "gp-ctx-label", item.label || ""));
      if (item.key) button.appendChild(el("span", "gp-ctx-key", item.key));
      button.addEventListener("click", function () {
        closeCtx();
        if (typeof item.run === "function") item.run();
      });
      host.appendChild(button);
    });
    host.classList.add("is-open");
    host.setAttribute("aria-hidden", "false");
    host.style.left = "0px";
    host.style.top = "0px";
    var box = host.getBoundingClientRect();
    var left = clamp(x, 6, Math.max(6, window.innerWidth - box.width - 6));
    var top = y + box.height > window.innerHeight - 6 ? Math.max(6, y - box.height) : y;
    host.style.left = Math.round(left) + "px";
    host.style.top = Math.round(top) + "px";
    var first = host.querySelector(".gp-ctx-item");
    if (first) first.focus();
  }

  function setIconSize(size) {
    state.iconSize = size;
    save();
    buildDesktop();
  }

  function desktopMenu(x, y) {
    openCtx(x, y, [
      { label: "Large icons", checked: state.iconSize === "large", run: function () { setIconSize("large"); } },
      { label: "Medium icons", checked: state.iconSize === "medium", run: function () { setIconSize("medium"); } },
      { label: "Small icons", checked: state.iconSize === "small", run: function () { setIconSize("small"); } },
      "-",
      { label: "Sort by name", checked: state.iconSort === "name", run: function () { state.iconSort = "name"; save(); buildDesktop(); } },
      { label: "Default order", checked: state.iconSort !== "name", run: function () { state.iconSort = "default"; save(); buildDesktop(); } },
      "-",
      { label: "Refresh", run: buildDesktop },
      { label: "Open Terminal", run: function () { open("terminal"); } },
      "-",
      { label: "Personalise", run: function () { open("settings"); } },
      { label: "Display settings", run: function () { open("settings"); } }
    ]);
  }

  function iconMenu(id, x, y) {
    var app = appOf(id);
    if (!app) return;
    var items = [{ label: "Open", run: function () { open(id); } }];
    if (app.kind === "module") {
      items.push({
        label: "Open new window",
        run: function () {
          open(id, { fresh: true });
        }
      });
    }
    items.push("-");
    items.push(
      barPins().indexOf(id) === -1
        ? { label: "Pin to taskbar", run: function () { pinApp(id, "bar"); } }
        : { label: "Unpin from taskbar", run: function () { unpinApp(id, "bar"); } }
    );
    openCtx(x, y, items);
  }

  function taskbarMenu(x, y) {
    openCtx(x, y, [
      { label: "Task Manager", run: function () { open("taskmanager"); } },
      { label: "Taskbar settings", run: function () { open("settings"); } },
      "-",
      { label: "Show desktop", run: showDesktop }
    ]);
  }

  function snapTo(key, side) {
    var win = wins[key];
    if (!win) return;
    if (win.max) toggleMax(key);
    var bar = document.getElementById("gp-taskbar");
    var barHeight = bar ? bar.offsetHeight : TASKBAR_H;
    var half = Math.round(window.innerWidth / 2);
    applyRect(win, { x: side === "left" ? 0 : half, y: 0, w: half, h: window.innerHeight - barHeight });
    rememberRect(win);
  }

  function windowMenu(key, x, y) {
    var win = wins[key];
    if (!win) return;
    var items = [
      { label: win.max ? "Restore" : "Maximise", run: function () { toggleMax(key); } },
      { label: "Minimise", run: function () { minimize(key); } },
      { label: "Snap left", run: function () { snapTo(key, "left"); } },
      { label: "Snap right", run: function () { snapTo(key, "right"); } }
    ];
    if (win.app.kind === "game") {
      items.push("-");
      items.push({ label: "Open in an about:blank tab", run: function () { openGameBlank(win.app.game); } });
    }
    items.push("-");
    items.push({ label: "Close", run: function () { closeWindow(key); } });
    openCtx(x, y, items);
  }

  /* A window's button on the bar: the same actions as its title-bar menu. */
  function dockChipMenu(win, x, y) {
    if (!win) return;
    var items = [
      {
        label: win.min ? "Restore" : "Minimise",
        run: function () {
          if (win.min) {
            win.min = false;
            win.el.classList.remove("is-min", "is-closed");
            focus(win.key);
          } else {
            minimize(win.key);
          }
        }
      },
      { label: win.max ? "Restore size" : "Maximise", run: function () { toggleMax(win.key); } }
    ];
    if (win.app.kind === "game") {
      items.push("-");
      items.push({ label: "Open in an about:blank tab", run: function () { openGameBlank(win.app.game); } });
    }
    items.push("-");
    items.push({ label: "Close", run: function () { closeWindow(win.key); } });
    openCtx(x, y, items);
  }

  function bindContextMenu() {
    document.addEventListener("contextmenu", function (event) {
      if (event.target.closest(".gp-win")) return;
      if (event.target.closest(".gp-desk-icon")) return;
      if (event.target.closest(".gp-pin")) return;
      if (event.target.closest(".gp-task")) return;
      if (event.target.closest("#gp-launcher")) return;
      event.preventDefault();
      if (event.target.closest("#gp-taskbar")) taskbarMenu(event.clientX, event.clientY);
      else desktopMenu(event.clientX, event.clientY);
    });
    document.addEventListener("pointerdown", function (event) {
      var ctx = document.getElementById("gp-ctx");
      if (!ctx || !ctx.classList.contains("is-open")) return;
      if (event.target.closest("#gp-ctx")) return;
      closeCtx();
    }, true);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeCtx();
    });
    window.addEventListener("resize", closeCtx);
    window.addEventListener("blur", closeCtx);
  }

  /* ---------------------------------------------------------------------
     Lock screen
     --------------------------------------------------------------------- */

  function paintLock() {
    var now = new Date();
    var time = document.getElementById("gp-lock-time");
    var date = document.getElementById("gp-lock-date");
    if (time) time.textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (date) date.textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  }

  function lockScreen() {
    var host = document.getElementById("gp-lock");
    if (!host) return;
    closeLauncher();
    closeCtx();
    paintLock();
    host.classList.add("is-on");
    host.setAttribute("aria-hidden", "false");
    clearInterval(lockTimer);
    lockTimer = setInterval(paintLock, 1000);
    function unlock(event) {
      if (event && event.type === "keydown" && event.key !== "Enter" && event.key !== " " && event.key !== "Escape") return;
      host.classList.remove("is-on");
      host.setAttribute("aria-hidden", "true");
      clearInterval(lockTimer);
      document.removeEventListener("keydown", unlock, true);
      host.removeEventListener("click", unlock);
    }
    host.addEventListener("click", unlock);
    document.addEventListener("keydown", unlock, true);
  }

  /* ---------------------------------------------------------------------
     Reset
     --------------------------------------------------------------------- */

  function resetDesktop() {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch (error) {
      /* ignore */
    }
    state = loadState();
    Object.keys(wins).forEach(function (id) {
      closeWindow(id);
    });
    applySettings();
    buildDesktop();
    syncTaskbar();
    open("home");
  }

  /* ---------------------------------------------------------------------
     Boot
     --------------------------------------------------------------------- */

  /* A short boot animation in the style of the Grove loader: the mark fades
     up, a bar fills, then the whole thing lifts away. Click or any key skips
     it, and manifest.intro.enabled === false turns it off entirely. */
  function playIntro() {
    var cfg = (manifest && manifest.intro) || {};
    if (cfg.enabled === false) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var node = el("div", "gp-intro");
    node.setAttribute("aria-hidden", "true");
    var mark = el("div", "gp-intro-mark");
    var logo = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    logo.setAttribute("viewBox", "0 0 24 24");
    logo.setAttribute("class", "gp-intro-logo");
    logo.setAttribute("aria-hidden", "true");
    [[2.4, 2.4], [13, 2.4], [2.4, 13], [13, 13]].forEach(function (pos) {
      var rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", pos[0]);
      rect.setAttribute("y", pos[1]);
      rect.setAttribute("width", "8.6");
      rect.setAttribute("height", "8.6");
      rect.setAttribute("rx", "1.2");
      logo.appendChild(rect);
    });
    mark.appendChild(logo);
    node.appendChild(mark);
    node.appendChild(el("div", "gp-intro-ring"));
    document.body.appendChild(node);
    var ms = Math.max(700, Number(cfg.duration) || 2400);
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      node.classList.add("is-out");
      setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 420);
    }
    var timer = setTimeout(finish, ms);
    function skip() {
      clearTimeout(timer);
      finish();
    }
    node.addEventListener("click", skip);
    document.addEventListener("keydown", skip, { once: true });
  }

  function reveal() {
    if (started) return;
    started = true;
    document.documentElement.classList.add("gp-os");
    applySettings();
    buildDesktop();
    playIntro();
    applyDockLayout();
    bindDock();
    bindBar();
    bindLauncher();
    bindContextMenu();
    bridgeSwitchTab();
    refreshPins();
    hookSteamLaunch();
    /* The old launcher is defined by the page once its own scripts settle. */
    setTimeout(hookSteamLaunch, 1200);
    setTimeout(hookSteamLaunch, 4000);
    tickClock();
    clockTimer = setInterval(tickClock, 1000);
    statusTimer = setInterval(updateStatus, 6000);
    updateStatus();
    var startApp = (manifest.defaults && manifest.defaults.session && manifest.defaults.session.openOnStart) || "home";
    if (state.open.length && manifest.defaults && manifest.defaults.session && manifest.defaults.session.restoreWindows) {
      state.open.forEach(function (id) {
        if (apps[id] && apps[id].kind !== "action") open(id);
      });
    } else if (apps[startApp]) {
      open(startApp);
    }
    if (state.focused && wins[state.focused]) focus(state.focused);
    syncTaskbar();
    updateDock();
    if (window.GPApps && window.GPApps.start) window.GPApps.start();
  }

  function waitForSite() {
    var main = document.getElementById("main-content");
    if (!main) {
      setTimeout(reveal, 60);
      return;
    }
    if (main.classList.contains("visible")) {
      setTimeout(reveal, 80);
      return;
    }
    var done = false;
    var observer = null;
    try {
      observer = new MutationObserver(function () {
        if (main.classList.contains("visible") && !done) {
          done = true;
          observer.disconnect();
          setTimeout(reveal, 80);
        }
      });
      observer.observe(main, { attributes: true, attributeFilter: ["class", "style"] });
    } catch (error) {
      /* fall through to the timer */
    }
    setTimeout(function () {
      if (done) return;
      done = true;
      if (observer) observer.disconnect();
      reveal();
    }, 12000);
  }

  function start() {
    loadManifest().then(function (data) {
      indexManifest(data);
      waitForSite();
    });
  }

  /* Snap preview box and global listeners, created immediately. */
  function prepare() {
    var layer = document.getElementById("gp-windows");
    if (!layer) return;
    snapBox = document.getElementById("gp-snap");
    bindNow();
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("keydown", calcKeyboard, false);
    window.addEventListener("resize", function () {
      Object.keys(wins).forEach(function (id) {
        var win = wins[id];
        if (!win || win.max) return;
        applyRect(win, clampRect(win.rect));
      });
      updateDock();
    });
    document.addEventListener("pointerdown", function (event) {
      if (selectedIcon && !event.target.closest(".gp-desk-icon")) selectIcon(null);
    }, true);
    var desktop = document.getElementById("gp-desktop");
    if (desktop) {
      desktop.addEventListener("pointerdown", function (event) {
        if (event.target !== desktop) return;
        var startX = event.clientX;
        var startY = event.clientY;
        var box = document.getElementById("gp-desk-marquee");
        if (!box) return;
        function move(moveEvent) {
          var x = Math.min(startX, moveEvent.clientX);
          var y = Math.min(startY, moveEvent.clientY);
          var w = Math.abs(moveEvent.clientX - startX);
          var h = Math.abs(moveEvent.clientY - startY);
          box.style.display = "block";
          box.style.left = x + "px";
          box.style.top = y + "px";
          box.style.width = w + "px";
          box.style.height = h + "px";
        }
        function up() {
          box.style.display = "none";
          window.removeEventListener("pointermove", move, true);
          window.removeEventListener("pointerup", up, true);
        }
        window.addEventListener("pointermove", move, true);
        window.addEventListener("pointerup", up, true);
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      prepare();
      start();
    });
  } else {
    prepare();
    start();
  }

  window.GPDesktop = {
    open: open,
    openNew: function (id) {
      return open(id, { fresh: true });
    },
    close: closeWindow,
    minimize: minimize,
    maximize: toggleMax,
    launcher: toggleLauncher,
    desktop: showDesktop,
    settings: function () {
      open("settings");
    },
    reset: resetDesktop,
    apps: function () {
      return appOrder.slice(0);
    },
    manifest: function () {
      return manifest;
    },
    iconFor: iconNode,
    /* The tour and anything else outside this file set the wallpaper here. */
    wallpapers: function () {
      return (window.GPWallpapers || []).slice(0);
    },
    wallpaper: function (url) {
      if (url === undefined) return setting("wallpaper") || "";
      setSetting("wallpaper", url || "");
      applyAppearance();
      var input = document.getElementById("gp-set-wallpaper");
      if (input) input.value = url || "";
      return setting("wallpaper") || "";
    },
    /* The Task Manager and the terminal read these. */
    list: function () {
      return allOpen().map(function (win) {
        var nodes = 0;
        try {
          nodes = win.body ? win.body.querySelectorAll("*").length : 0;
        } catch (error) {
          nodes = 0;
        }
        return {
          key: win.key,
          app: win.app,
          min: !!win.min,
          max: !!win.max,
          focused: focused === win.key,
          age: uptimeText(Date.now() - (win.openedAt || BOOT_AT)),
          memory: bytesText(2400 + nodes * 180)
        };
      });
    },
    info: function () {
      var storage = listStorage();
      var isolated = "?";
      try {
        isolated = window.crossOriginIsolated ? "yes" : "no";
      } catch (error) {
        isolated = "?";
      }
      return {
        product: manifest.product,
        version: manifest.version,
        windows: allOpen().length,
        apps: appOrder.length,
        storage: bytesText(storage.total),
        isolated: isolated,
        uptime: uptimeText(Date.now() - BOOT_AT)
      };
    },
    focusApp: function (key) {
      if (wins[key]) focus(key);
    },
    minimizeApp: function (key) {
      minimize(key);
    },
    endApp: function (key) {
      closeWindow(key);
      return true;
    },
    pinApp: pinApp,
    unpinApp: unpinApp,
    pinGame: pinGame,
    unpinGame: unpinGame,
    launchGame: launchGame,
    openGame: openGameApp,
    openGameBlank: openGameBlank,
    refreshPins: function () {
      syncPins();
      buildDesktop();
    },
    setInstalled: function (map) {
      state.installed = map && typeof map === "object" ? map : null;
      save(true);
      buildDesktop();
      refreshPins();
      buildLauncher("");
    },
    installed: function () {
      return state.installed || {};
    },
    bar: function (show) {
      setSetting("barAutoHide", !show);
      barShow(true);
    },
    barShowing: function () {
      return !barHidden();
    },
    browser: function (url) {
      open("firefox");
      setTimeout(function () {
        var input = document.getElementById("wb-url");
        var form = document.getElementById("wb-form");
        if (!input) return;
        input.value = url;
        try {
          if (form && form.requestSubmit) form.requestSubmit();
          else if (form) form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
        } catch (error) {
          console.warn("[desktop] browser navigation failed:", error);
        }
      }, 260);
    },
    play: function (name) {
      var wanted = String(name || "").trim().toLowerCase();
      if (!wanted) return false;
      var steam = (manifest && manifest.steam) || {};
      var pool = [];
      if (steam.hero) pool.push(steam.hero);
      if (Array.isArray(steam.featured)) pool = pool.concat(steam.featured);
      for (var i = 0; i < pool.length; i++) {
        if (String(pool[i].name || "").toLowerCase().indexOf(wanted) !== -1) {
          playGame(pool[i]);
          return true;
        }
      }
      try {
        /* The library itself lives in the page's own DATA map. */
        if (typeof DATA === "object" && DATA) {
          var found = null;
          Object.keys(DATA).forEach(function (key) {
            (DATA[key] || []).forEach(function (game) {
              if (found || !game || !game.url) return;
              if (String(game.name || "").toLowerCase().indexOf(wanted) !== -1) found = game;
            });
          });
          if (found) {
            playGame(found);
            return true;
          }
        }
      } catch (error) {
        /* the library has not loaded yet */
      }
      return false;
    },
    shutdown: function () {
      shutDown = true;
      clearInterval(clockTimer);
      clearInterval(statusTimer);
      clearTimeout(barHideTimer);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("keydown", calcKeyboard, false);
    },
    isRunning: function () {
      return !shutDown;
    },
    state: function () {
      return state;
    }
  };
})();


/* Tab cover: what the tab shows while it is not being looked at. */
/* The cover for a tab that is not being looked at.

   A disguised tab shows its preset name and icon in the tab strip; if someone
   clicks away and glances back, the page behind it should agree with that. This
   paints the same icon, large, with the same title, on a plain white page, and
   takes it away again as soon as the window has focus.

   The preset is the one the disguise settings applied, so the cover and the tab
   always come from the same place. */
(function () {
  "use strict";

  window.__cloakCover = true;

  function preset() {
    var id = "";
    try {
      id = localStorage.getItem("cloakPreset") || "";
    } catch (error) {
      id = "";
    }
    var presets = window.cloakPresets || {};
    return id && presets[id] ? presets[id] : null;
  }

  function current() {
    var found = preset();
    if (found) return { icon: found.icon || "", label: document.title || found.title || "" };
    var link = document.getElementById("page-favicon");
    return { icon: link ? link.href : "", label: document.title || "" };
  }

  var box = null;
  var timer = 0;

  function build() {
    if (box) return box;
    box = document.createElement("div");
    box.id = "gp-cloak-cover";
    box.setAttribute("aria-hidden", "true");
    box.style.cssText =
      "position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;" +
      "background:#fff;color:#202124;pointer-events:none;" +
      "font:400 15px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif";
    var card = document.createElement("div");
    card.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:18px;text-align:center";
    var icon = document.createElement("img");
    icon.id = "gp-cloak-cover-icon";
    icon.alt = "";
    icon.style.cssText = "width:96px;height:96px;object-fit:contain";
    var title = document.createElement("div");
    title.id = "gp-cloak-cover-title";
    title.style.cssText = "font-size:20px";
    var track = document.createElement("div");
    track.style.cssText = "width:200px;height:4px;border-radius:2px;background:#e8eaed;overflow:hidden";
    var bar = document.createElement("div");
    bar.style.cssText = "width:38%;height:100%;background:#1a73e8;border-radius:2px";
    track.appendChild(bar);
    card.appendChild(icon);
    card.appendChild(title);
    card.appendChild(track);
    box.appendChild(card);
    document.body.appendChild(box);
    return box;
  }

  function show() {
    var now = current();
    var node = build();
    clearTimeout(timer);
    node.querySelector("#gp-cloak-cover-icon").src = now.icon || "";
    node.querySelector("#gp-cloak-cover-title").textContent = now.label || "";
    node.style.display = "flex";
  }

  function hide() {
    clearTimeout(timer);
    if (box) box.style.display = "none";
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (document.hidden || !document.hasFocus()) show();
    }, 120);
  }

  window.addEventListener("blur", schedule);
  window.addEventListener("focus", hide);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) show();
    else hide();
  });
})();
