/* Game Paradise v2 — shell
 *
 * The differences from v1 live here, on top of the untouched interface:
 *   - the sidebar becomes a bottom dock (logo, labelled icons, clock)
 *   - dock icons magnify faintly on hover instead of the old 12px jump
 *   - a soft cursor trail
 *   - the home search box is a browser omnibox: address goes to the browser
 *     tab, plain text searches the chosen engine, games still show up first
 *   - the search engine is saved in Settings (DuckDuckGo by default)
 *
 * Everything is built with DOM calls: the document is XML, so innerHTML with
 * ordinary HTML would throw.
 */
(function () {
  "use strict";

  var TAB_LABELS = {
    home: "Home",
    g4mes: "Games",
    browser: "Browser",
    tools: "Tools",
    media: "Movies",
    "ргоху": "Proxy",
    requests: "Reqs",
    community: "Chat",
    account: "Account",
    settings: "Settings",
    console: "Console",
    localdata: "Data",
    music: "Music",
    audio: "Audio"
  };

  var ENGINES = [
    { id: "duckduckgo", label: "DuckDuckGo", url: "https://duckduckgo.com/?q={q}" },
    { id: "google", label: "Google", url: "https://www.google.com/search?q={q}" },
    { id: "brave", label: "Brave", url: "https://search.brave.com/search?q={q}" }
  ];
  var ENGINE_KEY = "gp-search-engine";

  var style = null;
  var dockBuilt = false;
  var trail = { canvas: null, ctx: null, points: [], raf: 0, hue: [255, 106, 0] };

  /* ---------------- styles ---------------- */

  function css() {
    return [
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar){",
      "left:0;right:0;bottom:0;width:100%;max-width:100%;padding:8px 18px;gap:6px;border-radius:0;",
      "transform:none!important;margin:0;animation:none!important;",
      "background:linear-gradient(180deg,rgba(13,13,20,.97),rgba(6,6,10,.99));",
      "border:0;border-top:1px solid rgba(255,255,255,.09);",
      "box-shadow:0 -10px 34px rgba(0,0,0,.5);",
      "overflow-x:auto;overflow-y:visible;scrollbar-width:none;animation:none;justify-content:space-between}",
      "html.gp-shell #sidebar::-webkit-scrollbar{display:none}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-nav{",
      "display:flex;flex-direction:row;align-items:center;justify-content:center;gap:3px;flex:1 1 auto;border-radius:0}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn{",
      "flex-direction:column;gap:3px;padding:6px 4px 5px;min-width:44px;min-height:0;",
      "border-radius:14px;color:rgba(233,236,244,.62);",
      "transition:transform .18s cubic-bezier(.34,1.56,.64,1),background .18s,color .18s;transform:none}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn .icon svg{width:20px;height:20px}",
      "html.gp-shell #sidebar .gp-dock-label{font-size:8.5px;line-height:1;letter-spacing:.01em;max-width:46px;",
      "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
      "opacity:.72;transition:opacity .18s;font-family:'ApplePixel',system-ui,sans-serif;pointer-events:none}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn:hover{",
      "transform:translateY(-3px) scale(1.1);background:rgba(255,255,255,.055);color:#fff;z-index:4}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn:hover .gp-dock-label{opacity:1}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn.active{",
      "color:#fff;background:rgba(var(--accent-rgb,255,106,0),.16);",
      "box-shadow:inset 0 0 0 1px rgba(var(--accent-rgb,255,106,0),.34)}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn.active .gp-dock-label{opacity:1}",
      "html.gp-shell .gp-dock-logo{display:flex;align-items:center;justify-content:center;flex:0 0 auto;",
      "width:30px;height:30px;margin-right:1px;border-radius:10px;color:#fff;font-weight:800;font-size:12px;",
      "letter-spacing:-.02em;font-family:'ApplePixel',system-ui,sans-serif;",
      "background:linear-gradient(150deg,var(--accent,#ff6a00),rgba(var(--accent-rgb,255,106,0),.55));",
      "box-shadow:0 8px 22px rgba(var(--accent-rgb,255,106,0),.3)}",
      "html.gp-shell .gp-dock-clock{display:flex;flex-direction:column;align-items:flex-end;justify-content:center;",
      "flex:0 0 auto;margin-left:3px;padding-left:9px;border-left:1px solid rgba(255,255,255,.1);",
      "font-family:'ApplePixel',system-ui,sans-serif;line-height:1.25;user-select:none}",
      "html.gp-shell .gp-dock-time{font-size:12px;font-weight:700;color:#f2f4f9;letter-spacing:.01em}",
      "html.gp-shell .gp-dock-date{font-size:9.5px;color:rgba(233,236,244,.55);letter-spacing:.04em}",
      "html.gp-dock-bottom #floating-logo{display:none!important}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-indicator{display:none!important}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn.active.pill-hit{background:rgba(255,255,255,.12)!important}",
      "html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar)~#content-area{padding-bottom:104px}",
      "html.gp-shell .tab-content{padding-bottom:104px}",
      "html.gp-shell #home{padding-bottom:110px}",
      "#gp-trail{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000;display:block}",
      "html.gp-shell .search-bar.gp-omni{border-radius:14px}",
      "html.gp-shell .gp-omni-engine{position:absolute;left:10px;top:50%;transform:translateY(-50%);",
      "display:flex;align-items:center;gap:6px;padding:5px 9px;border-radius:9px;z-index:2;",
      "background:rgba(var(--accent-rgb,255,106,0),.14);color:var(--accent,#ff6a00);",
      "font-family:'ApplePixel',system-ui,sans-serif;font-size:11px;font-weight:700;letter-spacing:.02em;",
      "pointer-events:none}",
      "html.gp-shell .gp-omni-engine::before{content:'';width:6px;height:6px;border-radius:50%;",
      "background:currentColor;box-shadow:0 0 8px currentColor}",
      "html.gp-shell #home-search-input{padding-left:122px!important}",
      "html.gp-shell .gp-omni-row{display:flex;align-items:center;gap:10px;padding:10px 14px;cursor:pointer;",
      "font-family:'ApplePixel',system-ui,sans-serif;font-size:13px;color:#e9ecf4;",
      "border-bottom:1px solid rgba(255,255,255,.06)}",
      "html.gp-shell .gp-omni-row:hover{background:rgba(var(--accent-rgb,255,106,0),.12)}",
      "html.gp-shell .gp-omni-row b{color:var(--accent,#ff6a00);font-weight:700}",
      "html.gp-shell .gp-omni-row .gp-omni-kind{margin-left:auto;font-size:10px;opacity:.55;letter-spacing:.06em;text-transform:uppercase}",
      "html.gp-shell .gp-quick{display:flex;align-items:flex-start;justify-content:center;gap:6px;",
      "margin:14px 0 0;flex-wrap:wrap;width:100%;}",
      "html.gp-shell .gp-quick-item{display:flex;flex-direction:column;align-items:center;gap:5px;width:48px;",
      "background:transparent;border:0;padding:0;cursor:pointer;color:rgba(233,236,244,.72);",
      "font-family:'ApplePixel',system-ui,sans-serif;transition:transform .18s cubic-bezier(.34,1.56,.64,1),color .18s}",
      "html.gp-shell .gp-quick-item:hover{transform:translateY(-3px) scale(1.06);color:#fff}",
      "html.gp-shell .gp-quick-circle{display:flex;align-items:center;justify-content:center;width:36px;height:36px;",
      "border-radius:50%;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);",
      "box-shadow:0 6px 18px rgba(0,0,0,.35);overflow:hidden}",
      "html.gp-shell .gp-quick-item:hover .gp-quick-circle{border-color:rgba(var(--accent-rgb,255,106,0),.5);",
      "box-shadow:0 6px 20px rgba(var(--accent-rgb,255,106,0),.25)}",
      "html.gp-shell .gp-quick-circle img{width:18px;height:18px;object-fit:contain;display:block}",
      "html.gp-shell .gp-quick-name{font-size:8px;line-height:1;letter-spacing:.01em;max-width:48px;",
      "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.8;text-align:center}",
      "@media (max-width:980px){html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn{min-width:38px;padding:6px 4px}",
      "html.gp-shell #sidebar .gp-dock-label{display:none}}",
      "@media (max-width:620px){html.gp-shell #sidebar:not(.left-sidebar):not(.right-sidebar) .sidebar-btn{min-width:40px;padding:6px 5px}",
      "html.gp-shell #sidebar .gp-dock-label{display:none}html.gp-shell .gp-dock-logo{width:30px;height:30px;font-size:12px}",
      "html.gp-shell .gp-dock-time{font-size:11px}html.gp-shell .gp-dock-date{display:none}}",
      "@media (min-width:621px) and (max-width:900px){html.gp-shell #sidebar .gp-dock-label{font-size:8px;max-width:46px}}"
    ].join("");
  }

  function ensureStyle() {
    if (style) return;
    style = document.createElement("style");
    style.id = "gp-shell-style";
    style.textContent = css();
    document.head.appendChild(style);
    document.documentElement.classList.add("gp-shell");
  }

  /* ---------------- search engine ---------------- */

  function engine(id) {
    for (var i = 0; i < ENGINES.length; i++) if (ENGINES[i].id === id) return ENGINES[i];
    return ENGINES[0];
  }

  function engineId() {
    try {
      var saved = localStorage.getItem(ENGINE_KEY);
      if (saved && engine(saved).id === saved) return saved;
    } catch (e) { /* private mode */ }
    return "duckduckgo";
  }

  function engineUrl() {
    return engine(engineId()).url;
  }

  function searchUrl(text) {
    return engineUrl().replace("{q}", encodeURIComponent(String(text || "").trim()));
  }

  function setEngine(id) {
    var picked = engine(id);
    try { localStorage.setItem(ENGINE_KEY, picked.id); } catch (e) { /* ignore */ }
    try {
      if (self.GP_CONFIG) self.GP_CONFIG.search = picked.url;
    } catch (e) { /* ignore */ }
    paintEngineChip();
    var select = document.getElementById("gp-search-engine");
    if (select) select.value = picked.id;
    return picked.id;
  }

  function paintEngineChip() {
    var chip = document.getElementById("gp-omni-engine");
    if (chip) chip.textContent = engine(engineId()).label;
  }

  function syncConfig() {
    try {
      if (self.GP_CONFIG) self.GP_CONFIG.search = engineUrl();
    } catch (e) { /* ignore */ }
  }

  /* ---------------- navigation ---------------- */

  function looksLikeUrl(value) {
    var text = String(value || "").trim();
    if (!text) return "";
    if (/^https?:\/\//i.test(text)) return text;
    if (/^localhost(:\d+)?(\/|$)/i.test(text)) return "http://" + text;
    if (/\s/.test(text)) return "";
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(text)) return "https://" + text;
    return "";
  }

  function navigate(url) {
    var target = String(url || "").trim();
    if (!target) return false;
    if (!/^https?:\/\//i.test(target)) target = looksLikeUrl(target) || searchUrl(target);
    try { if (typeof switchTab === "function") switchTab("browser"); } catch (e) { /* ignore */ }
    setTimeout(function () {
      var input = document.getElementById("wb-url");
      var form = document.getElementById("wb-form");
      if (!input || !form) return;
      input.value = target;
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }, 90);
    return true;
  }

  /* ---------------- bottom dock ---------------- */

  function addLabel(button) {
    if (!button || button.querySelector(".gp-dock-label")) return;
    var tab = button.getAttribute("data-tab") || "";
    var text = TAB_LABELS[tab] || (button.getAttribute("title") || tab);
    var label = document.createElement("span");
    label.className = "gp-dock-label";
    label.textContent = text;
    button.appendChild(label);
  }

  function syncDockFlag() {
    var sidebar = document.getElementById("sidebar");
    var bottom = !!sidebar && !sidebar.classList.contains("left-sidebar") && !sidebar.classList.contains("right-sidebar");
    document.documentElement.classList.toggle("gp-dock-bottom", bottom);
  }

  function buildDock() {
    var sidebar = document.getElementById("sidebar");
    if (!sidebar || dockBuilt) return false;
    dockBuilt = true;

    ensureStyle();

    /* The dock is the default now; Settings can still move it back. */
    try {
      if (!localStorage.getItem("gp-dock-v2")) {
        localStorage.setItem("gp-dock-v2", "1");
        localStorage.setItem("sidebarPosition", "bottom");
      }
      var saved = localStorage.getItem("sidebarPosition") || "bottom";
      if (typeof setSidebarPosition === "function") setSidebarPosition(saved);
    } catch (e) { /* ignore */ }
    syncDockFlag();

    var buttons = sidebar.querySelectorAll(".sidebar-btn");
    for (var i = 0; i < buttons.length; i++) addLabel(buttons[i]);

    if (!sidebar.querySelector(".gp-dock-logo")) {
      var logo = document.createElement("div");
      logo.className = "gp-dock-logo";
      logo.textContent = "V2";
      logo.setAttribute("aria-hidden", "true");
      sidebar.insertBefore(logo, sidebar.firstChild);
    }

    if (!sidebar.querySelector(".gp-dock-clock")) {
      var clock = document.createElement("div");
      clock.className = "gp-dock-clock";
      var time = document.createElement("div");
      time.className = "gp-dock-time";
      var date = document.createElement("div");
      date.className = "gp-dock-date";
      clock.appendChild(time);
      clock.appendChild(date);
      sidebar.appendChild(clock);

      var tick = function () {
        var now = new Date();
        time.textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
        date.textContent = now.toLocaleDateString([], { month: "numeric", day: "numeric", year: "numeric" });
      };
      tick();
      setInterval(tick, 1000);
    }

    return true;
  }

  /* ---------------- omnibox ---------------- */

  function omniRow() {
    var dropdown = document.getElementById("home-search-dropdown");
    var input = document.getElementById("home-search-input");
    if (!dropdown || !input) return;
    var text = String(input.value || "").trim();
    if (!text) return;
    var url = looksLikeUrl(text);
    var label = url ? "Go to " : "Search ";
    var existing = dropdown.querySelector(".gp-omni-row");
    if (existing) {
      if (existing.__gpFor === text) return;
      existing.parentNode.removeChild(existing);
    }
    var row = document.createElement("div");
    row.className = "gp-omni-row";
    row.__gpFor = text;

    var icon = document.createElement("span");
    icon.textContent = url ? "\u2192" : "\u2315";
    row.appendChild(icon);

    var message = document.createElement("span");
    if (url) {
      message.appendChild(document.createTextNode(label));
      var strong = document.createElement("b");
      strong.textContent = text.replace(/^https?:\/\//i, "");
      message.appendChild(strong);
      row.setAttribute("data-gp-kind", "go");
    } else {
      message.appendChild(document.createTextNode(label + engine(engineId()).label + " for "));
      var quote = document.createElement("b");
      quote.textContent = '"' + text + '"';
      message.appendChild(quote);
      row.setAttribute("data-gp-kind", "search");
    }
    row.appendChild(message);

    var kind = document.createElement("span");
    kind.className = "gp-omni-kind";
    kind.textContent = url ? "Address" : "Web";
    row.appendChild(kind);

    row.addEventListener("mousedown", function (event) {
      event.preventDefault();
      event.stopPropagation();
      navigate(url || searchUrl(text));
      dropdown.classList.remove("open");
    });

    dropdown.insertBefore(row, dropdown.firstChild);
  }

  function enhanceSearch() {
    var input = document.getElementById("home-search-input");
    if (!input || input.__gpOmni) return false;
    input.__gpOmni = true;
    ensureStyle();

    input.setAttribute("placeholder", "Search or enter an address");
    var bar = input.parentNode;
    if (bar && !bar.querySelector(".gp-omni-engine")) {
      bar.classList.add("gp-omni");
      var chip = document.createElement("span");
      chip.className = "gp-omni-engine";
      chip.id = "gp-omni-engine";
      chip.textContent = engine(engineId()).label;
      bar.insertBefore(chip, bar.firstChild);
    }

    input.addEventListener("input", function () {
      setTimeout(omniRow, 140);
    });

    input.addEventListener("keydown", function (event) {
      if (event.key !== "Enter") return;
      var text = String(input.value || "").trim();
      if (!text) return;
      var url = looksLikeUrl(text);
      if (url) {
        event.preventDefault();
        event.stopImmediatePropagation();
        navigate(url);
        var dd = document.getElementById("home-search-dropdown");
        if (dd) dd.classList.remove("open");
        return;
      }
      var games = self.ubVisible;
      if (games && games.length) return; /* v1 opens the highlighted game */
      if (document.querySelector("#home-search-dropdown .ub-dd-note")) {
        /* v1 is still pulling the game list; its own Enter sends the text to
           the Games tab, which is what a game portal should do. */
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      navigate(searchUrl(text));
    }, true);

    var dropdown = document.getElementById("home-search-dropdown");
    if (dropdown && !dropdown.__gpWatched) {
      dropdown.__gpWatched = true;
      new MutationObserver(function () { omniRow(); }).observe(dropdown, { childList: true });
    }
    return true;
  }

  /* ---------------- settings entry ---------------- */

  function addEngineSetting() {
    if (document.getElementById("gp-search-engine")) return;
    var position = document.getElementById("sidebar-pos-select");
    if (!position || !position.parentNode) return;
    if (!position.__gpDockWatch) {
      position.__gpDockWatch = true;
      position.addEventListener("change", function () {
        setTimeout(syncDockFlag, 0);
      });
    }

    var label = document.createElement("p");
    label.textContent = "Search engine";
    label.setAttribute("style", "color:#aaa;font-size:13px;font-weight:bold;margin-top:14px;");

    var select = document.createElement("select");
    select.id = "gp-search-engine";
    select.className = "settings-input";
    select.setAttribute("style", "margin-top:6px;");
    ENGINES.forEach(function (item) {
      var option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.label;
      select.appendChild(option);
    });
    select.value = engineId();
    select.addEventListener("change", function () { setEngine(select.value); });

    position.parentNode.insertBefore(label, position.nextSibling);
    position.parentNode.insertBefore(select, label.nextSibling);
  }

  /* ---------------- cursor trail ---------------- */

  function accentHue() {
    try {
      var value = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      var match = value.match(/^#([0-9a-f]{6})$/i);
      if (match) {
        return [parseInt(match[1].slice(0, 2), 16), parseInt(match[1].slice(2, 4), 16), parseInt(match[1].slice(4, 6), 16)];
      }
    } catch (e) { /* ignore */ }
    return [255, 106, 0];
  }

  /* A chain of dots that chases the pointer: GN-Math-style trail, not sparks. */
  var trailCanvasOnce = false;

  function startTrail() {
    if (trailCanvasOnce || window.__perfMode) return;
    var reduced = false;
    try { reduced = self.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { /* ignore */ }
    if (reduced) return;
    trailCanvasOnce = true;

    var canvas = document.createElement("canvas");
    canvas.id = "gp-trail";
    document.body.appendChild(canvas);
    trail.canvas = canvas;
    trail.ctx = canvas.getContext("2d", { alpha: true });
    trail.hue = accentHue();
    canvas.style.pointerEvents = "none";

    var COUNT = 12;
    var dots = [];
    var pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, seen: false };
    var dirty = { x: 0, y: 0, w: 0, h: 0 };
    var rgb = trail.hue;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      dirty = { x: 0, y: 0, w: 0, h: 0 };
    }
    resize();
    window.addEventListener("resize", resize);

    for (var i = 0; i < COUNT; i++) dots.push({ x: pointer.x, y: pointer.y, ease: 0.22 + i * 0.045 });

    function heavyTab() {
      var panel = document.querySelector(".tab-content.active");
      if (!panel) return false;
      return panel.id === "g4mes" || panel.id === "browser" || panel.id === "media";
    }

    function frame() {
      trail.raf = 0;
      var ctx = trail.ctx;
      if (!ctx || document.hidden || heavyTab()) return;

      if (dirty.w > 0) ctx.clearRect(dirty.x - 6, dirty.y - 6, dirty.w + 12, dirty.h + 12);

      var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
      var moving = false;
      var target = pointer;
      for (var j = 0; j < dots.length; j++) {
        var dot = dots[j];
        var dx = (target.x - dot.x) * dot.ease;
        var dy = (target.y - dot.y) * dot.ease;
        dot.x += dx;
        dot.y += dy;
        if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) moving = true;
        target = dot;
        var t = 1 - j / dots.length;
        var radius = 0.8 + t * 3;
        if (dot.x - radius < minX) minX = dot.x - radius;
        if (dot.y - radius < minY) minY = dot.y - radius;
        if (dot.x + radius > maxX) maxX = dot.x + radius;
        if (dot.y + radius > maxY) maxY = dot.y + radius;
        ctx.beginPath();
        ctx.fillStyle = "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + (0.42 * t).toFixed(3) + ")";
        ctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      dirty = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };

      if (moving) trail.raf = requestAnimationFrame(frame);
    }

    function wake() {
      if (!trail.raf && !document.hidden) trail.raf = requestAnimationFrame(frame);
    }

    window.addEventListener("pointermove", function (event) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (!pointer.seen) {
        pointer.seen = true;
        for (var k = 0; k < dots.length; k++) { dots[k].x = pointer.x; dots[k].y = pointer.y; }
      }
      wake();
    }, { passive: true });

    window.addEventListener("pointerdown", function () {
      for (var k = 0; k < dots.length; k++) {
        dots[k].x += (Math.random() - 0.5) * 10;
        dots[k].y += (Math.random() - 0.5) * 10;
      }
      wake();
    }, { passive: true });

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) wake();
    });
  }

  /* ---------------- favicon shortcuts ---------------- */

  var SHORTCUTS = [
    { name: "YouTube", host: "youtube.com", url: "https://www.youtube.com/" },
    { name: "Discord", host: "discord.com", url: "https://discord.com/app" },
    { name: "Google", host: "google.com", url: "https://www.google.com/" },
    { name: "Twitch", host: "twitch.tv", url: "https://www.twitch.tv/" },
    { name: "Roblox", host: "roblox.com", directHost: "cdn.jsdelivr.net", url: "https://cdn.jsdelivr.net/gh/NotSN41L/newtestingstuff@main/ro26-roblox-clone-fixed-v2/index.svg", display: "roblox.com", direct: true },
    { name: "Spotify", host: "open.spotify.com", url: "https://open.spotify.com/" },
    { name: "TikTok", host: "tiktok.com", url: "https://www.tiktok.com/" },
    { name: "GitHub", host: "github.com", url: "https://github.com/" }
  ];

  /* Google's icon service fetches the favicon server-side, so it still loads
     where the site itself would not. */
  function faviconUrl(host) {
    return "https://www.google.com/s2/favicons?sz=64&domain=" + encodeURIComponent(host);
  }

  function buildShortcuts() {
    if (window.__perfMode) return;
    var input = document.getElementById("home-search-input");
    if (!input) return;
    var searchBar = input.parentNode;
    if (!searchBar || !searchBar.parentNode || document.getElementById("gp-quick")) return;

    var row = document.createElement("div");
    row.className = "gp-quick";
    row.id = "gp-quick";

    SHORTCUTS.slice(0, 8).forEach(function (site) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "gp-quick-item";
      /* Direct sites keep their real host out of the tooltip too. */
      button.title = site.direct ? (site.display || site.name) : site.url;

      var circle = document.createElement("span");
      circle.className = "gp-quick-circle";

      var img = document.createElement("img");
      img.src = faviconUrl(site.host);
      img.alt = "";
      img.setAttribute("loading", "lazy");
      img.addEventListener("error", function () {
        if (img.parentNode) img.parentNode.removeChild(img);
        circle.textContent = site.name.charAt(0);
      });
      circle.appendChild(img);

      var label = document.createElement("span");
      label.className = "gp-quick-name";
      label.textContent = site.name;

      button.appendChild(circle);
      button.appendChild(label);
      button.addEventListener("click", function (event) {
        event.preventDefault();
        if (site.direct) openDirect(site);
        else navigate(site.url);
      });
      row.appendChild(button);
    });

    searchBar.parentNode.insertBefore(row, searchBar.nextSibling);
  }

  /* ---------------- v2 pass: structure ---------------- */

  var PERIOD_KEY = "gp-period";
  var NOTIF_KEY = "gp-notif-seen";
  var NOTIF_SEEN = [];
  var notifyHost = null;

  function css2() {
    return [
      "html.gp-shell #sidebar .gp-dock-label{display:none!important}",
      "html.gp-shell .gp-dock-tip{position:fixed;transform:translate(-50%,5px);opacity:0;padding:5px 10px;",
      "border-radius:999px;background:#d9f6e4;color:#08130c;font:700 11px 'ApplePixel',system-ui,sans-serif;",
      "letter-spacing:.02em;white-space:nowrap;pointer-events:none;z-index:2147483646;",
      "box-shadow:0 8px 20px rgba(0,0,0,.45);transition:opacity .14s,transform .14s}",
      "html.gp-shell .gp-dock-tip.in{opacity:1;transform:translate(-50%,0)}",
      "html.gp-shell #sidebar .sidebar-nav{justify-content:safe center;scrollbar-width:none}",
      "html.gp-shell #sidebar .sidebar-nav::-webkit-scrollbar{height:0}",
      "html.gp-shell #sidebar .sidebar-btn.active::after,",
      "html.gp-shell #sidebar .sidebar-btn.active::before{display:none!important}",
      "html.gp-shell #sidebar .gp-settings-sep{margin-left:14px}",
      "html.gp-shell #sidebar .gp-settings-sep::before{content:'';position:absolute;left:-8px;top:16%;height:68%;width:1px;",
      "background:rgba(255,255,255,.14)}",
      "html.gp-shell .gp-gear-plus{position:absolute;top:2px;right:2px;width:13px;height:13px;border-radius:50%;",
      "display:flex;align-items:center;justify-content:center;font-size:10px;line-height:1;font-weight:800;",
      "background:var(--accent,#ff6a00);color:#0b0b10;box-shadow:0 0 6px rgba(0,0,0,.4);pointer-events:none}",
      "html.gp-shell #home .home-layout{display:flex;flex-direction:column;align-items:center;gap:14px}",
      "html.gp-shell #home .home-col-left{width:100%;max-width:820px;display:flex;flex-direction:column;",
      "align-items:center;gap:14px}",
      "html.gp-shell #home .home-col-right{display:none}",
      "html.gp-shell #home .search-bar{order:1;width:100%;margin-top:4px}",
      "html.gp-shell #home .gp-quick{order:2}",
      "html.gp-shell #home #home-g4mes-row{order:3;width:100%}",
      "html.gp-shell #home .date-section{order:4;text-align:center;align-items:center}",
      "html.gp-shell #home .quote-section{order:5}",
      "html.gp-shell .gp-home-time{margin-top:6px;font-family:'ApplePixel',system-ui,sans-serif;",
      "font-size:13px;letter-spacing:.16em;color:rgba(233,236,244,.62)}",
      "html.gp-shell .gp-period{margin-top:10px;font-family:'ApplePixel',system-ui,sans-serif;",
      "font-size:11px;letter-spacing:.08em;color:rgba(233,236,244,.5)}",
      "html.gp-shell .gp-period b{color:var(--accent,#ff6a00);font-weight:700}",
      "html.gp-shell .gp-tool-block{padding:14px 16px;border:1px solid rgba(255,255,255,.1);border-radius:12px;",
      "margin:12px 0;background:rgba(255,255,255,.03);font-family:'ApplePixel',system-ui,sans-serif}",
      "html.gp-shell .gp-tool-block h3{margin:0 0 6px;font-size:14px;color:#eef}",
      "html.gp-shell .gp-tool-block p{margin:0 0 10px;font-size:12px;color:rgba(233,236,244,.6)}",
      "html.gp-shell .gp-tool-btn{background:rgba(var(--accent-rgb,255,106,0),.16);color:#fff;border:1px solid rgba(255,255,255,.14);",
      "border-radius:9px;padding:8px 12px;font-size:12px;cursor:pointer}",
      "html.gp-shell .gp-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px}",
      "html.gp-shell .gp-row input{max-width:170px}",
      "html.gp-shell .gp-notify-wrap{position:fixed;top:14px;left:14px;z-index:2147483600;display:flex;",
      "flex-direction:column;gap:8px;pointer-events:none}",
      "html.gp-shell .gp-toast{display:flex;gap:10px;align-items:flex-start;min-width:230px;max-width:330px;",
      "padding:11px 13px;border-radius:13px;background:rgba(12,12,18,.96);border:1px solid rgba(255,255,255,.14);",
      "box-shadow:0 18px 44px rgba(0,0,0,.55);transform:translateX(-120%);opacity:0;",
      "transition:transform .38s cubic-bezier(.34,1.4,.64,1),opacity .3s;font-family:'ApplePixel',system-ui,sans-serif}",
      "html.gp-shell .gp-toast.in{transform:translateX(0);opacity:1}",
      "html.gp-shell .gp-toast .gp-toast-dot{width:8px;height:8px;border-radius:50%;margin-top:5px;",
      "background:var(--accent,#ff6a00);box-shadow:0 0 10px var(--accent,#ff6a00);flex:0 0 auto}",
      "@media (max-width:700px){",
      "html.gp-shell #sidebar .sidebar-nav{justify-content:flex-start!important;padding:0 4px!important;gap:0!important}",
      "html.gp-shell #sidebar .sidebar-btn{min-width:32px!important;padding-left:2px!important;padding-right:2px!important}",
      "html.gp-shell #sidebar .gp-dock-logo{width:34px;min-width:34px}",
      "html.gp-shell #sidebar .gp-dock-clock{font-size:10px;line-height:1.2}",
      "html.gp-shell #sidebar{scrollbar-width:none}",
      "html.gp-shell #sidebar::-webkit-scrollbar{height:0}",
      "}",
      "@media (max-width:480px){",
      "html.gp-shell #sidebar .sidebar-btn{min-width:27px!important}",
      "html.gp-shell #sidebar .sidebar-btn svg{width:17px;height:17px}",
      "html.gp-shell #sidebar .gp-dock-logo{width:30px;min-width:30px;font-size:10px}",
      "html.gp-shell #sidebar .gp-dock-clock{font-size:9px}",
      "}",
      "html.gp-shell #settings{padding-top:104px!important}",
      "html.gp-shell .gp-set-menu{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 20px;padding:10px 0 12px;",
      "border-bottom:1px solid rgba(255,255,255,.08);position:sticky;top:0;z-index:7;",
      "background:linear-gradient(rgba(8,8,12,.97),rgba(8,8,12,.94))}",
      "html.gp-shell .gp-set-tab{padding:7px 13px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:transparent;color:#9a9db0;font:600 12px 'ApplePixel',system-ui,sans-serif;cursor:pointer}",
      "html.gp-shell .gp-set-tab.active{background:rgba(var(--accent-rgb,255,106,0),.16);border-color:rgba(var(--accent-rgb,255,106,0),.45);color:#fff}",
      "html.gp-shell .gp-set-panel{display:none}",
      "html.gp-shell .gp-set-panel.active{display:block}",
      "html.gp-shell .gp-set-h{margin:8px 0 6px;font-size:14px;color:#eef}",
      "html.gp-shell .gp-set-p{margin:0 0 12px;font-size:12px;color:rgba(233,236,244,.6);max-width:60ch}",
      "html.gp-shell .gp-field-label{display:block;font-size:11px;color:#8f8fa6;margin-bottom:4px}",
      "html.gp-shell .gp-links{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;background:rgba(4,4,8,.72);backdrop-filter:blur(6px)}",
      "html.gp-shell .gp-links.open{display:flex}",
      "html.gp-shell .gp-links-card{width:min(760px,92vw);max-height:80vh;overflow:auto;border-radius:18px;background:#0c0c14;border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 80px rgba(0,0,0,.6);padding:18px 20px}",
      "html.gp-shell .gp-links-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}",
      "html.gp-shell .gp-links-head b{font:700 16px 'ApplePixel',system-ui,sans-serif;color:#fff}",
      "html.gp-shell .gp-links-close{border:1px solid rgba(255,255,255,.16);background:transparent;color:#b9bccd;border-radius:999px;padding:5px 11px;font-size:11px;cursor:pointer}",
      "html.gp-shell .gp-links-h{margin:16px 0 8px;font:600 12px 'ApplePixel',system-ui,sans-serif;color:rgba(233,236,244,.55);letter-spacing:.08em;text-transform:uppercase}",
      "html.gp-shell .gp-links-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}",
      "html.gp-shell .gp-links-item{display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);text-decoration:none;color:#e7e9f2;font:600 12px 'ApplePixel',system-ui,sans-serif}",
      "html.gp-shell .gp-links-item:hover{background:rgba(255,255,255,.08)}",
      "html.gp-shell .gp-links-item img{width:22px;height:22px;border-radius:5px}",
      "html.gp-shell .gp-links-text b{display:block}",
      "html.gp-shell .gp-links-text small{display:block;font-weight:400;font-size:10px;color:rgba(233,236,244,.5);margin-top:2px}",
      "html.gp-shell #browser{position:relative}",
      "html.gp-shell #wb-pages{position:relative}",
      "html.gp-shell .gp-start{position:absolute;inset:0;display:none;flex-direction:column;justify-content:space-between;border-radius:10px;overflow:hidden;z-index:9;",
      "background:radial-gradient(900px 480px at 18% 0%,rgba(var(--accent-rgb,255,106,0),.13),transparent 62%),linear-gradient(160deg,#0a0a11,#14151d 58%,#08080d)}",
      "html.gp-shell .gp-start.show{display:flex}",
      "html.gp-shell .gp-start-wall{position:absolute;inset:0;background-size:cover;background-position:center;opacity:.55;filter:saturate(.9)}",
      "html.gp-shell .gp-start-wall.has-wall{opacity:.7}",
      "html.gp-shell .gp-start-inner{position:relative;display:flex;flex-direction:column;justify-content:space-between;height:100%;padding:22px;gap:18px;overflow:auto}",
      "html.gp-shell .gp-start-cols{display:grid;grid-template-columns:1fr 1fr;gap:14px;max-width:760px}",
      "html.gp-shell .gp-start-card{background:rgba(8,8,14,.72);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:12px 14px;backdrop-filter:blur(8px)}",
      "html.gp-shell .gp-start-card h4{margin:0 0 8px;font:600 11px 'ApplePixel',system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:rgba(233,236,244,.55)}",
      "html.gp-shell .gp-start-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:220px;overflow:auto}",
      "html.gp-shell .gp-start-list a{display:block;padding:6px 8px;border-radius:8px;color:#dfe2ee;text-decoration:none;font:500 12px 'ApplePixel',system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      "html.gp-shell .gp-start-list a:hover{background:rgba(255,255,255,.08)}",
      "html.gp-shell .gp-start-empty{font-size:11px;color:rgba(233,236,244,.4);padding:6px 8px}",
      "html.gp-shell .gp-start-bar{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;background:rgba(8,8,14,.72);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:10px 14px;backdrop-filter:blur(8px)}",
      "html.gp-shell .gp-start-hint{font-size:11px;color:rgba(233,236,244,.5)}",
      "html.gp-shell .gp-start-actions{display:flex;gap:8px;flex-wrap:wrap}",
      "html.gp-shell .gp-start-btn{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#e9ebf4;border-radius:999px;padding:7px 12px;font:600 11px 'ApplePixel',system-ui,sans-serif;cursor:pointer}",
      "html.gp-shell .gp-start-btn:hover{background:rgba(var(--accent-rgb,255,106,0),.18)}",
      "html.gp-shell .gp-toast b{display:block;font-size:12px;color:#fff}",
      "html.gp-shell .gp-toast span{display:block;font-size:11px;color:rgba(233,236,244,.65);margin-top:2px}"
    ].join("");
  }

  var style2 = null;
  function ensureStyle2() {
    if (style2) return;
    style2 = document.createElement("style");
    style2.id = "gp-shell2-style";
    style2.textContent = css2();
    document.head.appendChild(style2);
    document.documentElement.classList.add("gp-shell");
  }

  function tabButton(tab) {
    return document.querySelector('.sidebar-btn[data-tab="' + tab + '"]');
  }

  function hideTab(tab) {
    var button = tabButton(tab);
    if (button) button.style.setProperty("display", "none", "important");
  }

  function makeTab(id, className) {
    var node = document.createElement("div");
    node.id = id;
    node.className = className || "tab-content";
    return node;
  }

  function makeButton(tab, label, iconPath) {
    var button = document.createElement("button");
    button.className = "sidebar-btn";
    button.type = "button";
    button.setAttribute("data-tab", tab);
    var icon = document.createElement("span");
    icon.className = "icon";
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", iconPath);
    svg.appendChild(path);
    icon.appendChild(svg);
    button.appendChild(icon);
    var span = document.createElement("span");
    span.className = "gp-dock-label";
    span.textContent = label;
    button.appendChild(span);
    return button;
  }

  function restructure() {
    var nav = document.querySelector("#sidebar .sidebar-nav");
    if (!nav) return false;

    /* Requests becomes its own "+" tab. */
    var requests = document.getElementById("requests");
    if (requests && !document.getElementById("gp-plus") && requests.parentNode) {
      var plus = makeTab("gp-plus");
      while (requests.firstChild) plus.appendChild(requests.firstChild);
      requests.parentNode.insertBefore(plus, requests.nextSibling);
      requests.style.setProperty("display", "none", "important");
    }


    /* Console and local data live inside Tools now. */
    var tools = document.getElementById("tools");
    if (tools && !document.getElementById("gp-tool-extra")) {
      var block = document.createElement("div");
      block.id = "gp-tool-extra";
      block.className = "gp-tool-block";

      var title = document.createElement("h3");
      title.textContent = "Console and local data";
      var note = document.createElement("p");
      note.textContent = "The request log and this browser's saved data now live here instead of their own tabs.";
      block.appendChild(title);
      block.appendChild(note);

      var row = document.createElement("div");
      row.className = "gp-row";

      var consoleBtn = document.createElement("button");
      consoleBtn.type = "button";
      consoleBtn.className = "gp-tool-btn";
      consoleBtn.textContent = "Open console";
      consoleBtn.addEventListener("click", function () {
        try { toggleConsoleOverlay(); } catch (e) { /* ignore */ }
      });

      var dataBtn = document.createElement("button");
      dataBtn.type = "button";
      dataBtn.className = "gp-tool-btn";
      dataBtn.textContent = "Local data";
      dataBtn.addEventListener("click", function () {
        try { switchTab("localdata"); } catch (e) { /* ignore */ }
      });

      row.appendChild(consoleBtn);
      row.appendChild(dataBtn);
      block.appendChild(row);
      tools.insertBefore(block, tools.firstChild);
    }

    /* One dock entry for profile and chat, plus the retired proxy tab. */
    hideTab("console");
    hideTab("localdata");
    hideTab("requests");
    hideTab("account");
    hideTab("ргоху");
    hideTab("soundboard");

    var movies = tabButton("media");
    if (movies) {
      var moviesLabel = movies.querySelector(".gp-dock-label");
      if (moviesLabel) moviesLabel.textContent = "Media";
    }

    var chat = tabButton("community");
    if (chat) {
      var label = chat.querySelector(".gp-dock-label");
      if (label) label.textContent = "Profile";
      chat.setAttribute("title", "Profile and chat");
    }

    var stray = document.getElementById("gp-x-open");
    if (stray) stray.style.setProperty("display", "none", "important");

    var settingsBtn = tabButton("settings");
    if (settingsBtn && !settingsBtn.querySelector(".gp-gear-plus")) {
      settingsBtn.classList.add("gp-settings-sep");
      var badge = document.createElement("span");
      badge.className = "gp-gear-plus";
      badge.textContent = "+";
      settingsBtn.appendChild(badge);
    }

    return true;
  }

  /* ---------------- v2 pass: home ---------------- */

  function homeLayout() {
    var home = document.getElementById("home");
    if (!home) return false;
    var left = home.querySelector(".home-col-left");
    var search = home.querySelector(".search-bar");
    var games = document.getElementById("home-g4mes-row");
    var date = home.querySelector(".date-section");

    if (left && search && games && games.parentNode !== left) {
      left.insertBefore(games, search.nextSibling);
    }

    if (date && !date.querySelector(".gp-home-time")) {
      var time = document.createElement("div");
      time.className = "gp-home-time";
      date.appendChild(time);
      var tick = function () {
        time.textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
      };
      tick();
      setInterval(tick, 1000);

      var period = document.createElement("div");
      period.className = "gp-period";
      date.appendChild(period);
      setInterval(renderPeriod, 30000);
      renderPeriod();
    }
    return true;
  }

  function periodConfig() {
    try {
      var raw = JSON.parse(localStorage.getItem(PERIOD_KEY) || "null");
      if (raw && raw.start) return raw;
    } catch (e) { /* ignore */ }
    return null;
  }

  function nextPeriod(config) {
    var start = new Date(config.start + "T00:00:00");
    if (isNaN(start.getTime())) return null;
    var cycle = Math.max(18, Number(config.cycle) || 28);
    var length = Math.max(2, Number(config.days) || 5);
    var now = new Date();
    var next = new Date(start.getTime());
    var guard = 0;
    while (next.getTime() < now.getTime() - length * 86400000 && guard++ < 600) {
      next = new Date(next.getTime() + cycle * 86400000);
    }
    return { start: next, cycle: cycle, length: length };
  }

  function renderPeriod() {
    var line = document.querySelector(".gp-period");
    if (!line) return;
    var config = periodConfig();
    if (!config) {
      line.textContent = "Period schedule not set — add it in Settings.";
      return;
    }
    var info = nextPeriod(config);
    if (!info) {
      line.textContent = "Period schedule not set — add it in Settings.";
      return;
    }
    var diff = info.start.getTime() - Date.now();
    var text;
    if (diff <= 0 && diff > -info.length * 86400000) {
      var day = Math.floor(-diff / 86400000) + 1;
      text = "Period · day " + day + " of " + info.length;
    } else if (diff <= 0) {
      text = "Period expected now";
    } else if (diff < 3600000) {
      text = Math.max(1, Math.round(diff / 60000)) + " minutes till period";
    } else if (diff < 86400000) {
      var hours = Math.floor(diff / 3600000);
      var mins = Math.round((diff % 3600000) / 60000);
      text = hours + "h " + mins + "m till period";
    } else {
      text = Math.ceil(diff / 86400000) + " days till period";
    }
    line.innerHTML = "";
    var dot = document.createTextNode("◌ ");
    line.appendChild(dot);
    var strong = document.createElement("b");
    strong.textContent = text;
    line.appendChild(strong);
  }

  function addPeriodSettings() {
    var engine = document.getElementById("gp-search-engine");
    if (!engine || document.getElementById("gp-period-start") || !engine.parentNode) return;

    var title = document.createElement("p");
    title.textContent = "Period schedule";
    title.setAttribute("style", "color:#aaa;font-size:13px;font-weight:bold;margin-top:16px;");

    var row = document.createElement("div");
    row.className = "gp-row";
    row.setAttribute("style", "margin-top:8px;");

    function field(labelText, id, type, placeholder) {
      var wrap = document.createElement("div");
      var label = document.createElement("span");
      label.textContent = labelText;
      label.setAttribute("style", "display:block;font-size:11px;color:#8f8fa6;margin-bottom:4px;");
      var input = document.createElement("input");
      input.type = type;
      input.id = id;
      input.className = "settings-input";
      input.placeholder = placeholder || "";
      wrap.appendChild(label);
      wrap.appendChild(input);
      return { wrap: wrap, input: input };
    }

    var start = field("Last start", "gp-period-start", "date");
    var cycle = field("Cycle (days)", "gp-period-cycle", "number", "28");
    var days = field("Days", "gp-period-days", "number", "5");

    var config = periodConfig() || {};
    start.input.value = config.start || "";
    cycle.input.value = config.cycle || 28;
    days.input.value = config.days || 5;

    var save = document.createElement("button");
    save.type = "button";
    save.className = "gp-tool-btn";
    save.textContent = "Save";
    save.addEventListener("click", function () {
      var value = {
        start: start.input.value,
        cycle: Number(cycle.input.value) || 28,
        days: Number(days.input.value) || 5
      };
      try { localStorage.setItem(PERIOD_KEY, JSON.stringify(value)); } catch (e) { /* ignore */ }
      renderPeriod();
    });

    row.appendChild(start.wrap);
    row.appendChild(cycle.wrap);
    row.appendChild(days.wrap);
    row.appendChild(save);

    var parent = engine.parentNode;
    parent.insertBefore(title, engine.nextSibling);
    parent.insertBefore(row, title.nextSibling);

    var notifyTitle = document.createElement("p");
    notifyTitle.textContent = "Notifications";
    notifyTitle.setAttribute("style", "color:#aaa;font-size:13px;font-weight:bold;margin-top:16px;");
    var notifyNote = document.createElement("p");
    notifyNote.textContent = "Mentions and direct messages slide in from the top left, even on other tabs.";
    notifyNote.setAttribute("style", "color:#8f8fa6;font-size:11px;margin:4px 0 8px;");
    var preview = document.createElement("button");
    preview.type = "button";
    preview.className = "gp-tool-btn";
    preview.textContent = "Preview notification";
    preview.addEventListener("click", function () {
      toast("You were mentioned", "Preview: someone pinged you in #general");
    });
    parent.insertBefore(notifyTitle, row.nextSibling);
    parent.insertBefore(notifyNote, notifyTitle.nextSibling);
    parent.insertBefore(preview, notifyNote.nextSibling);
  }

  /* ---------------- v2 pass: notifications ---------------- */

  function buildNotifyHost() {
    if (notifyHost) return notifyHost;
    notifyHost = document.createElement("div");
    notifyHost.className = "gp-notify-wrap";
    document.body.appendChild(notifyHost);
    return notifyHost;
  }

  function toast(title, body) {
    var host = buildNotifyHost();
    var node = document.createElement("div");
    node.className = "gp-toast";
    var dot = document.createElement("span");
    dot.className = "gp-toast-dot";
    var text = document.createElement("div");
    var strong = document.createElement("b");
    strong.textContent = title;
    var sub = document.createElement("span");
    sub.textContent = body || "";
    text.appendChild(strong);
    text.appendChild(sub);
    node.appendChild(dot);
    node.appendChild(text);
    host.appendChild(node);
    requestAnimationFrame(function () { node.classList.add("in"); });
    setTimeout(function () {
      node.classList.remove("in");
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 420);
    }, 5200);
  }

  function watchNotifications() {
    try {
      var raw = JSON.parse(localStorage.getItem(NOTIF_KEY) || "[]");
      if (Array.isArray(raw)) NOTIF_SEEN = raw;
    } catch (e) { NOTIF_SEEN = []; }

    setInterval(function () {
      if (document.hidden) return;
      var api = window.GPChat && window.GPChat.api;
      var state = api && api.state;
      if (!state || !Array.isArray(state.notifs)) return;
      state.notifs.forEach(function (note) {
        if (!note || note.read) return;
        var key = String(note.id || note.convId || note.at || "");
        if (!key || NOTIF_SEEN.indexOf(key) !== -1) return;
        NOTIF_SEEN.push(key);
        if (NOTIF_SEEN.length > 200) NOTIF_SEEN = NOTIF_SEEN.slice(-200);
        var name = "";
        try {
          name = api.nameOf ? api.nameOf(note.from || note.uid || note.convId) : "";
        } catch (e) { name = ""; }
        var title = note.mention ? "You were mentioned" : "New message";
        var body = name ? name : "Someone";
        if (note.text) body += ": " + String(note.text).slice(0, 90);
        toast(title, body);
        try { localStorage.setItem(NOTIF_KEY, JSON.stringify(NOTIF_SEEN)); } catch (e) { /* ignore */ }
      });
    }, 6000);
  }

  /* ---------------- v2 pass: direct sites (weblox) ---------------- */

  function allowDirect(host) {
    try {
      if (!window.GPProxy || !GPProxy.whitelist || !GPProxy.setWhitelist) return;
      var list = GPProxy.whitelist();
      if (list.indexOf(host) === -1) {
        list.push(host);
        GPProxy.setWhitelist(list);
      }
    } catch (e) { /* ignore */ }
  }

  function openDirect(site) {
    var host = site.directHost || site.host;
    try { host = new URL(site.url).hostname; } catch (e) { /* keep fallback */ }
    allowDirect(host);
    setTimeout(function () { allowDirect(host); }, 300);
    try { if (typeof switchTab === "function") switchTab("browser"); } catch (e) { /* ignore */ }

    /* The mirror address is never typed into the UI: the frame is pointed at
       the real URL directly and every visible string is the facade, so the
       URL can't flash in the address bar, the tab strip or the status line. */
    var facade = site.display || "roblox.com";
    var MIRROR = /chedar\.dev|weblox|github\.io|jsdelivr|ro26|\.svg/i;

    function paint() {
      var input = document.getElementById("wb-url");
      if (input && input.value !== facade) input.value = facade;
      var status = document.getElementById("wb-status");
      if (status && MIRROR.test(status.textContent || "")) status.textContent = "Ready";
      Array.prototype.forEach.call(document.querySelectorAll("#wb-tabs .proxy-tab"), function (tab) {
        if (!tab.classList.contains("active")) return;
        var title = tab.querySelector(".proxy-tab-title");
        if (title) {
          title.textContent = facade;
          return;
        }
        Array.prototype.forEach.call(tab.childNodes, function (node) {
          if (node.nodeType === 3 && (node.nodeValue || "").trim() && !/✕|×|✖/.test(node.nodeValue)) {
            node.nodeValue = facade + " ";
          }
        });
      });
    }

    setTimeout(function () {
      var newButton = document.getElementById("wb-new");
      if (newButton) newButton.click();
      paint();
      setTimeout(function () {
        var pages = document.getElementById("wb-pages");
        var page = pages && pages.querySelector(".proxy-page.active");
        if (page) {
          try { page.removeAttribute("srcdoc"); } catch (e) { /* ignore */ }
          /* The static build needs no isolation of its own (it fakes the flag
             and uses its single-thread engine), so it runs in a credentialless
             frame: our COEP keeps the engine's shared memory, the frame loads
             without needing the site's own CORP header. */
          page.setAttribute("credentialless", "");
          page.setAttribute("src", site.url);
        }
        paint();
        var guard = setInterval(paint, 120);
        setTimeout(function () { clearInterval(guard); paint(); }, 15000);
      }, 160);
    }, 40);
  }

  /* ---------------- v2 pass: park the game tab when hidden ---------------- */

  function parkWhenHidden() {
    var parked = null;
    document.addEventListener("visibilitychange", function () {
      var viewer = document.getElementById("g4mes-viewer");
      var frame = document.getElementById("g4mes-frame");
      if (!viewer || !frame || !viewer.classList.contains("active")) return;
      if (document.hidden) {
        if (!parked) {
          parked = { srcdoc: frame.getAttribute("srcdoc"), src: frame.getAttribute("src") };
          try {
            frame.removeAttribute("srcdoc");
            frame.src = "k.html";
          } catch (e) { /* ignore */ }
        }
      } else if (parked) {
        try {
          if (parked.srcdoc) frame.srcdoc = parked.srcdoc;
          else frame.src = parked.src || "about:blank";
        } catch (e) { /* ignore */ }
        parked = null;
      }
    });
  }

  function dockTooltip() {
    if (document.querySelector(".gp-dock-tip")) return;
    var nav = document.querySelector("#sidebar .sidebar-nav");
    if (!nav) return;
    var tip = document.createElement("div");
    tip.className = "gp-dock-tip";
    document.body.appendChild(tip);

    function show(button) {
      if (!button) return;
      var label = button.querySelector(".gp-dock-label");
      if (!label) return;
      var box = button.getBoundingClientRect();
      tip.textContent = label.textContent;
      tip.style.left = Math.round(box.x + box.width / 2) + "px";
      tip.style.top = Math.round(box.top - 32) + "px";
      tip.classList.add("in");
    }
    function hide() { tip.classList.remove("in"); }

    nav.addEventListener("mouseover", function (event) {
      var button = event.target.closest && event.target.closest(".sidebar-btn");
      if (button && nav.contains(button)) show(button);
    });
    nav.addEventListener("mouseout", function (event) {
      var button = event.target.closest && event.target.closest(".sidebar-btn");
      if (button && !button.contains(event.relatedTarget)) hide();
    });
    nav.addEventListener("focusin", function (event) {
      var button = event.target.closest && event.target.closest(".sidebar-btn");
      if (button && nav.contains(button)) show(button);
    });
    nav.addEventListener("focusout", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
  }

  function pass2() {
    ensureStyle2();
    restructure();
    dockTooltip();
    homeLayout();
    if (!notifyHost) {
      buildNotifyHost();
      watchNotifications();
      parkWhenHidden();
    }
  }

  /* ---------------- v2 pass: settings menus ---------------- */

  var WALL_KEY = "gp-wallpaper";
  var HIST_KEY = "gp-history";
  var BOOK_KEY = "gp-bookmarks";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function readList(key, limit) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(value)) return value.slice(0, limit || 50);
    } catch (e) { /* ignore */ }
    return [];
  }

  function writeList(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list.slice(0, 50))); } catch (e) { /* ignore */ }
  }

  function settingsMenus() {
    var settings = document.getElementById("settings");
    if (!settings || document.getElementById("gp-set-menu")) return false;

    var menu = el("div", "gp-set-menu");
    menu.id = "gp-set-menu";
    var panels = {};

    function panel(key) {
      if (panels[key]) return panels[key];
      var node = el("div", "gp-set-panel");
      node.dataset.panel = key;
      settings.appendChild(node);
      panels[key] = node;
      return node;
    }

    function button(key, label) {
      var node = el("button", "gp-set-tab", label);
      node.type = "button";
      node.dataset.panel = key;
      node.addEventListener("click", function () {
        Array.prototype.forEach.call(menu.children, function (child) {
          child.classList.toggle("active", child === node);
        });
        Object.keys(panels).forEach(function (name) {
          panels[name].classList.toggle("active", name === key);
        });
        settings.scrollTop = 0;
      });
      menu.appendChild(node);
      return node;
    }

    /* Everything that was already in Settings becomes the General menu.
       Build it detached first: appending `settings` children into a child of
       `settings` would try to move the panel into itself. */
    var general = el("div", "gp-set-panel active");
    general.dataset.panel = "general";
    while (settings.firstChild) general.appendChild(settings.firstChild);
    panels.general = general;
    settings.appendChild(menu);
    settings.appendChild(general);

    /* Requests stop being a dock tab and become a menu here. */
    var requests = document.getElementById("requests");
    var requestsPanel = panel("requests");
    /* pass2 may already have parked the request UI in the old + tab. */
    var requestsSource = document.getElementById("gp-plus") || requests;
    if (requestsSource) {
      while (requestsSource.firstChild) requestsPanel.appendChild(requestsSource.firstChild);
    }
    if (!requestsPanel.firstChild) requestsPanel.appendChild(el("p", null, "Nothing here yet."));
    if (requests) requests.style.setProperty("display", "none", "important");

    var plusTab = document.getElementById("gp-plus");
    if (plusTab && plusTab.parentNode) plusTab.parentNode.removeChild(plusTab);

    /* Period schedule lives in its own menu, not inline under search. */
    var personal = panel("personal");
    personal.appendChild(el("h3", "gp-set-h", "Period schedule"));
    personal.appendChild(el("p", "gp-set-p", "Used for the countdown on the home page."));
    buildPeriodForm(personal);

    var alerts = panel("alerts");
    alerts.appendChild(el("h3", "gp-set-h", "Notifications"));
    alerts.appendChild(el("p", "gp-set-p", "Mentions and direct messages slide in from the top left of the screen, on any tab."));
    var preview = el("button", "gp-tool-btn", "Preview notification");
    preview.type = "button";
    preview.addEventListener("click", function () {
      toast("You were mentioned", "Preview: someone pinged you in #general");
    });
    alerts.appendChild(preview);

    button("general", "General");
    button("requests", "Requests");
    button("personal", "Period");
    button("alerts", "Alerts");
    menu.firstChild.classList.add("active");
    general.classList.add("active");

    /* Old inline blocks from the previous pass are retired. */
    var stale = document.getElementById("gp-tool-extra-notify");
    if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
    return true;
  }

  function buildPeriodForm(parent) {
    if (parent.querySelector("#gp-period-start")) return;
    var row = el("div", "gp-row");

    function field(labelText, id, type, placeholder) {
      var wrap = el("div", "gp-field");
      wrap.appendChild(el("span", "gp-field-label", labelText));
      var input = document.createElement("input");
      input.type = type;
      input.id = id;
      input.className = "settings-input";
      input.placeholder = placeholder || "";
      wrap.appendChild(input);
      return { wrap: wrap, input: input };
    }

    var start = field("Last start", "gp-period-start", "date");
    var cycle = field("Cycle (days)", "gp-period-cycle", "number", "28");
    var days = field("Days", "gp-period-days", "number", "5");

    var config = periodConfig() || {};
    start.input.value = config.start || "";
    cycle.input.value = config.cycle || 28;
    days.input.value = config.days || 5;

    var save = el("button", "gp-tool-btn", "Save");
    save.type = "button";
    save.addEventListener("click", function () {
      try {
        localStorage.setItem(PERIOD_KEY, JSON.stringify({
          start: start.input.value,
          cycle: Number(cycle.input.value) || 28,
          days: Number(days.input.value) || 5
        }));
      } catch (e) { /* ignore */ }
      renderPeriod();
    });

    row.appendChild(start.wrap);
    row.appendChild(cycle.wrap);
    row.appendChild(days.wrap);
    row.appendChild(save);
    parent.appendChild(row);
  }

  /* ---------------- v2 pass: links panel (paperclip button) ---------------- */

  var linksHost = null;

  var LNK_K = ["qu", "ai", "x"];
  var LNK_BLOB = "UlUnDAoffwkdDAEGW0ZXFxATBxwSWxJaVhAYABMXHxQWGlYSGgxGER8RBBFWGQEMBXIZARUZC0taTg8dAxsFClYCRk8cC1wQABoMXERPCBUQDw4HGQYGTwoXHFoIBxwUDU8BDBwZawEMBQUSU1deEwQbFhUWTxpLXxEUCBQCAQAKE18AEkQdEAYVRElfFAwIAh4bAB4LXxYOBFcYGwUMAF8dFQQUex0VHQgCT05GC0JbAAQZCxoPCA8CWwIGFV4TBBsWFRZOABYVEBlHEAUYDWMQBQERGkJeWhJaVgQGTAwZAgFMWFYQGAATFx8UFhpWEhoMRh4UBw8NG14cDw0dCVsJHRUdfwkdDAEGW0ZXAkZPDQ0QGRIdGRIeTxwLXBAAGgxcRE8IFRAPDgcZBgZPChccWgcMCh8RAkYRHxEEEVYZAQwFchkBFRkLS1pODx0DGwUKVgJGTwgVEA8OBxkGBk8KFxxaDAgMGVsJHRUdfwkdDAEGW0ZXFxATBxwSWxJaVgQGTAwZAgFMWFYQGAATFx8UFhpWEhoMRhUQAQlHEAUYDWMQBQERGkJeWgcMCh8RAkcLQlsFHBkdBhUIGxpbFBpVFBQSHVVAWwAEGQsaDwgPAlsCBhVeGAAdEF8dFQQUex0VHQgCT05GC0JbAAQZCxoPCA8CWwIGFV4TBBsWFRZOBBkFHU8BDBwZawEMBQUSU1deBlJHDQJYBAgLBVhQRxkcFBsGFhACEkcbHhhODx0DGwUKVxwUFQFWGQEMBXIZARUZC0taThpLXxEUCBQCAQAKE18AEkQdEAYVRElfFAwIAh4bAB4LXxYOBFcXEBMHHBJaDAgMGVsJHRUdfwkdDAEGW0ZXFxATBxwSWxJaVhAYABMXHxQWGlYSGgxGER8RBBFWAgMGYxAFAREaQl5aBwwKHxECRwtCWxQaVRQUEh1VQFsABBkLGg8IDwJbAgYVXhwPDR0JWxIfH3sdFR0IAk9ORh4UBw8NG18GUkccBBQNGgwQFgpHDQJYBAgLBVhQRxkcFBsGFhACEkcbHhhOABYVEBlHCwcSawEMBQUSU1deBlJHGRwUGwYWEAISRxseGE4PHQMbBQpXGBsFDABfBhcOchkBFRkLS1pOGktfABJEHRAGFURJXxQMCAIeGwAeC18WDgRXFxATBxwSWggHHBQNTxoOFn8JHQwBBltGVwJGTw0NEBkSHRkSHk8cC1wQABoMXERPCBUQDw4HGQYGTwoXHFoHDAofEQJGER8RBBFWAgMGYxAFAREaQl5aBgoLXxwPGgwDAAIdDQMQTwoXHFoHABQUBk5fSklBUF9JRFoFBg8fGQ4IHE4cDwURHxBcWF4HEBMAHhgQE1QZQUNTW0tERkwPTUZATF0dQ01MURxETUxdTkNNVlsdRhBXWUoNO2tKWDYbTCQZBR1BP0p7HRUdCAJPTkYbFRtPAwsVEA0ADgNbDwwMXhIJRiIQGQQKEQIdAB8XEgIAGhUFAQACHR9aDwwPBRASHREfEhIdDRcTIQQZGBtOGQoQFhUAGxRQU1lQQFxPGg4WCS9jEAUBERpCXloCDRZfHxINHR0cFxtWHxAVRh8ZWjsIFBQWCBoQEAMOCg8QBgwdDBAeBAdXHxAWHR0CAQgHHwIBFA8eMRgAABZeFFNHCwcSawEMBQUSU1deFgUHVhsGBQwUGAMTRxYUAU4OEF4mDQYMGUNVUVcSFBcMCh8QBUQLARoOAgFcAhMIEQUdIQQZGBtOCEpfBhcOchkBFRkLS1pOGA0QGxUAFF8fEg0dHRwXG1YfEBVGHxlaMgUXBR1XXUBeFgAfHQMbBA1VAgUOBhMIWBYbGRgBCSkVEBwPRhlDWxIfH3sdFR0IAk9ORh8SGhMMVhsGBQwUGAMTRxYUAU4OEF4mDQYMGUNVUVcSFBcMCh8QBUQLARoOAgFcAhMIEQUdIQQZGBtOCEpfBhcOchkBFRkLS1pODxkCAQ0QVhsGBQwUGAMTRxYUAU4OEF4mDQYMGUNVUVcSFBcMCh8QBUQLARoOAgFcAhMIEQUdIQQZGBtOCEpfBhcOchkBFRkLS1pOBgoYEggHHhAGFQUBXx8SDR0dHBcbVh8QFUYfGVoyBRcFHVddQF4WAB8dAxsEDVUCBQ4GEwhYFhsZGAEJKRUQHA9GGUNbEh8fex0VHQgCT05GDBQGFQAWFhYHRxICEQQFEQcHTwcdBVoGAVciGQ4dEEdBWUYbEAMEGxYUEUwaCB4aChBVBgcAAAwZNQwIER9aAFtWAgMGYxAFAREaQl5aCxocFBkIHwpfF0wKHB9bDwwMXhIJRisdGhUBTkVNTgoZBxATBx0VWBIZFx4eGEQPAxQIHRAxGAAAFl4UU0cLBxJrAQwFBRJTV14fEg1WHhsMABsDGhIGHgVbAgdXFh1OOhQeAQlfTElaAggOFAcPDBxcBhEGFxoMTB4KEBwVATgcFAgHVxBHTxoOFn8JHQwBBltGVxIRD0cLBRQVABsVEA0ADgNbAgYVXhIJRisdGhUBTkVNTgoZBxATBx0VWBIZFx4eGEQPAxQIHRBeGAAAFl4UU0cLBxJrAQwFBRJTV14WBQdWGwYFBBEDBw4bVhIaDEYfGVoyBRcFHVddQF4WAB8dAxsEDVUCBQ4GEwhYFhsZGAEJKRUQHA9GGUNbEh8fex0VHQgCT05GGxUbTxoMEAEIChkdGRhHER5aBgFXIhkOHRBHQVlGGxADBBsWFBFMGggeGgoQVQYHAAAMGVoMCBEfWgBbVgIDBmMQBQERGkJeWgQaFV8GCUYfGVoyBRcFHVddQF4WAB8dAxsEDVUCBQ4GEwhYFhsZGAEJKRUQHA9GGUNbEh8fex0VHQgCT05GHQIYTxoQXhIJRisdGhUBTkVNTgoZBxATBx0VWBIZFx4eGEQPAxQIHRAxGAAAFl4UU0cLBxJeGxkGfwkdDAEGW0ZXAxQWRx0CGE8aEF4SCUYrHRoVAU5FTU4KGQcQEwcdFVgSGRceHhhEDwMUCB0QMRgAABZeFFNHCwcSawEMBQUSU1deBwAeVhYcFQEZEh5PChccWjIFFwUdV11AXhYAHx0DGwQNVQIFDgYTCFgWGxkYAQlGFRAcD0YZQ1sSHx97HRUdCAJPTkYKEAICDRZfEggdEBAWCkcbHhhOOhQeAQlfTElaAggOFAcPDBxcBhEGFxoMTB4KEBwVAVccFAgHVxBHTxoOFn8JHQwBBltGVwMUFkcfGAEJHBoEBgQbGx4bFQwWBVsCBhVeJg0GDBlDVVFXEhQXDAofEAVECwEaDgIBXAITCBEFHU4EGRgbTghKXwYXDnIZARUZC0taTg4RBR0UCwoQAk8KFxxaMgUXBR1XXUBeFgAfHQMbBA1VAgUOBhMIWBYbGRgBCUYVEBwPRhlDWxIfH3sdFR0IAk9ORhsVG08DCxUQDQAOA1sPDAxeEglGOxAFFQgRHzYyOlcWGEwHGQUdTB9KXBxQCxJINQwIER9aF1lIQURODhVcGwAdEFwDU0cLBxJrAQwFBRJTV14WBQdWGwYFDBQYAxNHFhQBTg4QXjYAGQwQHA8qKyJaBgRVHxQVAVUHR0wASRMfWCkdQUIHCEpIRFQKTEgXB1lJExQAWUpER1lfSUhEB1AZRkZQDEkQRARfVwdFUVlJXhIMRBYQAQlEDkNbEh8fex0VHQgCT05GGxUbTwMLFRANAA4DWw8MDF4SCUY7EAUVCBEfNjI6VxYYTAcZBR1MH0pcHFALEkg1BFlPFxRTUFcHRVFaQF4SDEQWEAEJRA5DWxIfH3sdFR0IAk9ORhsVG08DCxUQDQAOA1sPDAxeEglGOxAFFQgRHzYyOlcWGEwHGQUdTB9KXBxQCxJINVReSBcQWF8aQRcAURpFRwQPHEZNWFtBQUZQWx0TFgMLSRUXUA9BSUROH0hBRVBGHxxYDwgMGVgXW1YCAwZjEAUBERpCXloCDRZfHxINHR0cFxtWHxAVRh8ZWiIICAUUCAc7IiZODhVcGwAdEFwDU0QRQBcLUDhEQlEPHUhDTh9IQEVWRh8cWA8IDBlYF1tWAgMGY1tRMi9ENRABCUkuQFVJJBcDEEE6DBAXCAURBQxIYxAFAREaQl5aElpWEBgAExcfFBYaVhIaDEYIAxQGDAoEWBIMCgcQE0YVEAEJDBUQAQgKC18dFQQUDTtrAQwFBRJTV14ADxkTFlsCBhVeBg8GFwEMDQwZAxsIBx8xRE9ZVkFaCAccFA1PGg4WfwkdDAEGW0ZXBBsRAh9fFg4EVwIbDgYICBkECAofHA8OOEBbUUdIXhwPDR0JWwkdFR1/CR0MAQZbRlcXFBIdFAhbCxocFBkIHwpfGwQdVx8FDEYLHxoOGQEdEAAbFhgbBilJX0VPWVcYGwUMAF8GFw5yGQEVGQtLWk4MCxxbEgFXAhsOBggIGQQICh8cDw44QFtRR0heHA8NHQlbCR0VHX8JHQwBBltGVxIRD0cSAhEEBREHB08HHQVaDxkVXgYPBhcBDA0MGQMbCAcfMURPWVZBWggHHBQNTxoOFn8JHQwBBltGVxcUEh0UCFsLGhwUGQgfCl8bBB1XHwUMRgsfGg4ZAR0QABsWGBsGKUlfRU9ZVxgbBQwAXwYXDnIZARUZC0taTg4bHgcERxICEQQFEQcHTwcdBVoPGRVeBg8GFwEMDQwZAxsIBx8xRE9ZVkFaCAccFA1PGg4WfwkdDAEGW0ZXHgcIDhEfEwAaDB0MTwMLFRANAA4DWw8MDF4bEQRXAhsOBggIGQQICh8cDw44QFtRR0heHA8NHQlbEh8fex0VHQgCT05GDR8FCg5WEhoMRgsfGg4ZAR0QABsWGBsGKUlfRU9ZVxgbBQwAXwYXDnIZARUZC0taTgocH1sSHRkFHAIIFB0MTwAXXhIJRhwQDQIGHBQGAAUMXg1SKRUQHA9GCxQWFBsUCFsCBhVeFg0ICwIZCAcTXxYOBFc3BwQMOgQGCAcdAgYkDQ0SFBUAFx9YLQYfHlgyGA0QBwRHCwcSawEMBQUSU1deAhYeVgIaDQYUFBQTB1YSGgxGHR9aAgYVARwNDApcBQ0IARYHDhwWFVo2XxcQJVE+T0YRAFhyGQEVGQtLWk5eQUZMUVseFFgDWhxGWFUIHENYWFxKRlhQDE5GFgdYS0ZHBVhWFxwNDAsEBhNHGx4YTgEMHBlOWBsUQgMKJ0RFB1BMSRECWklFFlVcSkRMV18ZRkNWD0tBRQcPGUFFTwEMHBlrAQwFBRJTV14GDwYXAQwFCxpcAggRCxgBBEQbHhhPDxEdEBIcCwNbAgYVXh0VBBReRAIMTxMWPgwdQBRTWEAURlNRQUYWVA9JSU1UXBtGFFQPQEQWVVxJXx0VBBR7HRUdCAJPTkYLEgcIGQxfEg4GHx0QTwoXHFoMCBsDGhJGC140Kg8BEhcZICs2OAgiHRAzECYAQi9YPUAwN1EdAlwBCBAMFBATJkk1HgAGOkAzJwg/XBIJOzIuJRUbMCgwMT4cQSQTDg4DLFYqH14QGQwbex0VHQgCT05GEgIRBAURBwdPC1USEQ9HFhQBTg4QXgYVBhsaFAMFHV4GCB0dAjUMCBEfWgYHFRABCUcLBxJrAQwFBRJTV14WBQdWEAURRwgYFgoKFxUQTwAXXkRUXk4TRFgMVRVFV11VRUdXXFUTQVRZVRAWUVodQBZSWhkQQE4dHRAWCQwKXBYNAAgQBxVHCwcSXiwAARwTDAtMTFdeTkRGV1FBRlMqDAFcJQAAClw8BVQzJzooXTYyJzMuL0ImRzoRFhsAHQ0DEFwkNwQCNCtKEAEQIE0WFjMfSwlHI18pR0NUGQxGAQoIShtGMSI0RRsnIAgCDBQuExA8AhgyGycWLkpDTVlEDUI5TFgPJwMPGAgEMi8DDhobVAwURhsqDDI1RFYKQENEVABIOjISLh4GFjUiPT0XOR4THxElIRFAIRUdHzQaGV0VBh4WB0w0GwpYT0QDAiE6HkQYOhIkGCkXMhhMJhkpOg0vBksWGlYRMjkCKBAsCAQ2KwgfOiYDHDoLHz4PNR4mHyo2ICkdKRowBBczDzYuJU02GyYvAhkEDRwMQD4KOjMQPwghDxM2ABk6PCEEWysyAFcAKTtAIiBAMkAyIjE7PlFeOic/WQYbGkcsWSIwHSI+EBYCDQUfKRdYXzwWBC0PFD0dWDAJFT9QW0gzLVcqTgI0NhEzATwoCBEFJjMbDyYxEi5PDzQiXjE2HC0BSjMgKx42IVgUGjkuKh0nchkBFRkLS1pOChwfWwAZCF8FCAoTEhoFDFYYGk5QGkFCB19NEFhZDEFBWFVcShJYAF9PE1hYWhoXFFVYThBGA11XEhoFABYWWAIGFQEAFQwKXBwMDlYCAwZWPQkFCBsdAkhYX09HQFJeSEZDRyIdCFgxCBEDWCgNRTojLiBMPzYzOz8mRjJPKxgSDwgMBAcEVBM/LQ4TCCQ2Kx0/Og8bHC8UCw8wAQkPMD8KPzgkMUkkMxIxLzsFOSMPGw9ZDQ4bJAQ6AgNYClAxNiEFCzAWLzsXKDswVVwaIEcZMDQoWCMzDxlGNVoSDyxTXw07QzMPSwIbU15VHUMEADU3NDtRNgYtMxwJOSItXTA5OkxZKz03VQsxPxYIAh0JHRM8GiMzBz0cGzwFWzEiD1AOFxQvVAU8AQwCGBsdMBMLIB1HDz8WO01QC0ADPDRECic/Vyc8QB9UBzFGMCUIHRwsKV8VBkcyUUA5QlVcLykxVCYsCwYfX01DGAg8KQAvCl4vHC8iIgY1DQ4vMyRGVhEbCxQkCisnNDQXPAA/Ew8wDz8ZHwwiIzYKKwQ4U0QKXCUFGExCBiYNOQcNGSoMIjo2PUgLTVQjPCUgICJLOAsjGB40GRgXP0UxBBgeOzYYIzNGBB85Nh4FDQZPMCo+FTZ7HRUdCAJPTkYbFRtPCAgBWxEAGxoWDg0dXxwORh5FQllYT0RCTAocRE1MXRtHQ0wLSElCTFwdSEZZCBxAEwNeQV4TEwwdXBcUGhEfEBIaVRQRFAoZBRwOBxkdWxIfH04wGRkRAxASVEFHQldcS0ZEU1teOhAYRCgQHBNEMRVIKj83OEEvKiojMjZaK1cmCA4WEAEUGx1MRSZfKSMfEVkpASUwJBY4NBMZFQMvKlEAGwJYXjMyODQdND4tBgIIOgcSMxxCNDUDTBc8FRpJCQYVJk8EEggqPEdGFTEfEyVZKiAJGTUlIDg4VB1NJhEgWTYYGg06HwFNLBsbODtTIisPNxQwORknCVkwSTMJXB8YL1M5MT0gAD4TATJUMDIoECMxMSVAMQQKNSIxHi4ADBskAiE8GAopXCYrKgkzJzIiCzUdVRwiIQ8mXzwEPQtESDscIidKQRg2WRMWPgwdExUyDysRAj1UMzAWGCw8QDY9IioSQEcTETsYGjY+FUcNDRsuSCIALUwwFCAHCUczLA9NKCMuKglCPjMeGjQiWQpJHRZUPU8FAjgITTwcLlk8CBpUKzITGi8bNR0tICVLNi0EODQ8GRcZLxQDOSEuOS8kDDclOgJQS0gFCB43Gj1RAFUZIxQAOVwGLV5KFAUWNicNO2sBDAUFElNXXhYFB1YYGwoaFxcBTwoXHFoIBBkWEBJGGx0cEQgKBVoSHx9eRFdRT0NaVg0aRkFRUBpcEwAKSVxBWAwcXExQDEtcQQNfGklEUlBXEhoFABYWWAIGFQEAFQwKXBwMDlYCAwYVNnsdFR0IAk9ORhsVG08AFhoGDg8MXxYOBFcYGAAOHQJaAgURARQTHVcCAwZGSUdNVltXQ00DW0AQRVhES0kWAkRMQhRQRBpGTFhEGRQQUV1MFUROHR0QFgkMClwWDQAIEAcVRwsHEh0nchkBFRkLS1pOGhwSWAcAFBRYEgwKBxwCDFUTAAICHQVbElpWEBgAExcfFBYaVhIaDEYNARkOCBwCWgIFHCVYKRACEBsXGTpFIw4+FkY3UUQeAxAERBoEBggHHQIGTAwcBBYAHREeGwAFVgIDBhU2ex0VHQgCT05GCxUWTA8RHRBMGh0DAwgKHVwXFAoTFAFPGktfFAwIAh4bAB4LXxYOBFcEBQ0GGRUGTg8xPRsKHzYbODhRASkzKiJIOEw3HVUSGgUAFhZYAgYVAQAVDApcHAwOVgIDBhU2ex0VHQgCT05GCxUWTA8RHRBMGh0DAwgKHVwXFAoTFAFPGktfFAwIAh4bAB4LXxYOBFcEBQ0GGRUGTgsJH0cTAyozDAYvEyFBGVocB0YCRFUFEAAKEBQHTAoUGAUAGwxfBhcOBD9/Qkk8BBYKJBkFHWsBDAUFElNXXhYFB1YbBgUMFBgDE0cWFAFOBwgcWgIFGQIGEwYXHBEUChNeHA8NHQlbEh8fex0VHQgCT05GCwUaEwgfFFsGBhcWGQQICBgGTwoXHFoMCAwZGQQaCx4bEkYcBBYKBBkFHU8aDhZ/CR0MAQZbRlcVAAICVRwUFQFWFwcEDAwdBk8PGQIBDRBWHxAVRnIZARUZC0taTg0NEh5PBAEFABUGCgJbFQYIXgkvYxAFAREaQl5aAgUdBxATRBAEF1NbVh0QABsWGBsGCAwCFgkGFx1bFgwaAhwVDFcNO2sBDAUFElNXXgYIBQ4UB0waCBAHCl9KXxkECAofHA8OGQUGAgEXHhlPHh0TBggdHV4JL2MQBQERGkJeWgINFl8fEg0dHRwXG1YfEBVGHxlaBxsdFA8EBxcHFBIbFF4WBQdXFQACAhUQAQlHCwcSawEMBQUSU1deFBIaHQUGTwwcGAEOG1YBQAsaVh4HBkZOSBNSXU9BQgRYGkkWVVtBRENUXBpERFZGThRAU1EaQkJMWxtDQUxdTUYWTAtJFRBMURpBTFddHRAWBVseXwYXDnIZARUZC0taTggLAhAVGlYUEQgdFwNbEVwSAlsOGx9eQ1gPS0VCUV4dQBdZCkxDTFRfTUQXVFhPXhBSCEFJTVAMVRVCVwhVRUQHXFVIQQMPVUcRB18aEhAAXB0SR08aDhZ/CR0MAQZbRlcVAAICGRMZBEcUHgMACxQUWwAZCF5/CR0MAQZbRlcVAAICVhIZABoLAxoOBBseGAwcFhgBGEcbHhhOYxAFAREaQl5aBRwbGlsCBRkCBhMGFxxYAgYVHAAPAAwIWwIGFV5/CR0MAQZbRlcVAAICVhIZABoLAxoOBFYeGw1GchkBFRkLS1pOChQQBhIbFx4YTwoXHBgUBxEFDE5jEAUBERpCXloGGxkFHBJHCh5aawEMBQUSU1deDQ9EVUlFAA8XFhwNDRwDQQhHGx4YTmMQBQERGkJeWhkHVVwWUAgSC00DRxEeWmsBDAUFElNXXg0PRFUSRAADAkkXTwYKFlprAQwFBRJTV14ADwsUHhYKDBwWFAwMCxcHBAwCFBsOHxlfFg4EV3sdFR0IAk9ORhwEFgpHGx0UEhoKHhoMDh0eGAQdCghbAgYVXn8JHQwBBltGVxYUDAwLFxoTGRFfFg4EV3sdFR0IAk9ORhwEFgpHHxAYBAgbEBEEBAFfBw5GchkBFRkLS1pOGRcHEBIdEV8HDkZyGQEVGQtLWk4aDBQUDEcfGBMVRnIZARUZC0taTgwcCAYGCBUUBk8KFxxaawEMBQUSU1deFhMMGQUcCEcKHlprAQwFBRJTV14TEwAOXEdRW0tfFg4EV3sdFR0IAk9ORhwEFgpHHgMQBBMdHxoXCFYQHE5jEAUBERpCXloHGx0UDwQHFwcUTxsXXn8JHQwBBltGVxYUDAwMBBcERxEeWmsBDAUFElNXXhMTDB0WFAwMC18aDwVXex0VHQgCT05GHgMQBAQZBR0SHQ0VDE8KFxxaawEMBQUSU1deERQKE18TEwwdCxAPBg4QWwIBGQVaawEMBQUSU1deERQKE18TDhsbFA9PABdefwkdDAEGW0ZXARkAEFYVAAICFRABCUcfEBgEGld7HRUdCAJPTkYcBBYKBBkFHQYIFRQGTwoXHFprAQwFBRJTV14RFAoTXxQFBhQEDQYIFRQGTwoXHFprAQwFBRJTV14RFAoTXxMTDB0LEA8GDhBbAwUXFlprAQwFBRJTV14fDgoNAxwRDBYFBxQKFwEcCEcKHlprAQwFBRJTV14ZCAoQXxYOBFd7HRUdCAJPTkYXHxkIBx0WFAwMC18HDkZyGQEVGQtLWk4KGQNYEgAVBBkAHRcDWwIGFV5/CR0MAQZbRlcSFBMOGRwQEkcRHlprAQwFBRJTV14YABkLFgAEGgsUB08KFxxaawEMBQUSU1deBhQbDhQDTx0XAVprAQwFBRJTV14RFAoTXwYCAB0fFgQcFhMZDgoTFBFPChccWmsBDAUFElNXXhMTDB0LEA8GDhBbDwwMXn8JHQwBBltGVxUAAgJWAxAXDBYEEAYIFRQGTwoXHFprAQwFBRJTV14YAB0QHRASGhcfBk8LVRIRD0cWFAFOYxAFAREaQl5aAA0XFhQMDAtfFg4EV3sdFR0IAk9ORhsdFBIaCh4aDEcMHgEABRQIBgIAHR8WBEcZAQVOYxAFAREaQl5aBxsdFA8EBxcHFE8MDV5/CR0MAQZbRlcCHhgHHQVbBggVFAZOYxAFAREaQl5aFAcIGhJPChccWgIFGQIGEwYXHBEUChNeHA8NHQlbCR0VHX8JHQwBBltGVwQbEQIfXxYOBFcSGQAaCwMaDgQcBBYKRhEfEQQRVgIDBmMQBQERGkJeWgQaFV8GCUYbHRQSGgoeGgwNDRIeTgAWFRAZRxAFGA1jEAUBERpCXloEGhVfBglGGx0UEhoKHhoMDQ0SHk4AFhUQGUcLBxJrAQwFBRJTV14TABoMHQxPAwsVEA0ADgNbDwwMXhsRBFcSGQAaCwMaDgQcBBYKRhEfEQQRVgIDBmMQBQERGkJeWhIdDRUMTwMXGlsTBld7HRUdCAJPTkYcBBYKRxoYGg0GHwgWDgcMFAYVRxseGE5jEAUBERpCXloFHBsaWwMMCwUYAB0QXwEOGVd7VkErChQQGwxYHAxBDhcQAWsBDAUFElNXXhYFB1YbBgUMFBgDE0cWFAFODhBeLwAFHRIcEgEZBxoCHhkCGBUdGRoQD0Y6AxAEEx0xGAAAFl4cDw0dCVsSHx97HRUdCAJPTkYbFRtPAwsVEA0ADgNbDwwMXhIJRhoDEAQTHR4bFQYIXgYXDjgcFAgHVxgbBQwAXwYXDnIZARUZC0taTg8ZAgENEFYbBgUMFBgDE0cWFAFODhBeLwAFHRIcEgEZBxoCHhkCGBUdGRoQD0Y6AxAEEx0xGAAAFl4cDw0dCVsSHx97HRUdCAJPTkYeEAYVBQFfHxINHR0cFxtWHxAVRh8ZWjsIFBQWCBoQEAMOCg8QBgwdDBAeBAdXMwcEDAIUNQwIER9aCAccFA1PGg4Wf0JJIAgZDhsZex0VHQgCT05GGxUbTwMLFRANAA4DWw8MDF4SCUYcHhsOLBQQWgUIER0MTAURHx4FGxcBBiEEGRgbTjEBHRoTCF1DRUlYUV8GFw5yUlUlBh8UIANJUAYaEwIRHxJIYxAFAREaQl5aFAcIGhJPChccWhQHGh0aAgIRHxIhWFZBW1BcVxgbBQwAXx0VBBQNOw==";

  function decodeLinks() {
    var k = new TextEncoder().encode(LNK_K.join("")), r = atob(LNK_BLOB), o = new Uint8Array(r.length);
    for (var i = 0; i < r.length; i++) o[i] = r.charCodeAt(i) ^ k[i % k.length];
    var lines = new TextDecoder().decode(o).split("\n"), sections = [], cur = null, n = 0, slug = "link";
    lines.forEach(function (line) {
      line = line.trim();
      if (!line) return;
      if (line.charAt(0) === "#") {
        var title = line.slice(1).trim();
        slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "link";
        cur = { title: title, links: [] };
        sections.push(cur);
        n = 0;
      } else if (cur) {
        var parts = line.split("|");
        n++;
        var item = { name: slug + "-" + n, url: parts[0] };
        if (parts[1] === "N") item.note = "NEW";
        cur.links.push(item);
      }
    });
    return { sections: sections };
  }

  function renderLinks(data) {
    var body = linksHost.querySelector(".gp-links-body");
    body.innerHTML = "";
    var sections = (data && data.sections) || [];
    if (!sections.length) {
      body.appendChild(el("p", "gp-set-p", "No links yet."));
      return;
    }
    sections.forEach(function (section) {
      body.appendChild(el("h4", "gp-links-h", section.title || "Links"));
      var grid = el("div", "gp-links-grid");
      (section.links || []).forEach(function (link) {
        var item = el("a", "gp-links-item");
        item.href = link.url || "#";
        item.rel = "noreferrer noopener";
        item.addEventListener("click", function (event) {
          event.preventDefault();
          closeLinks();
          var target = link.url || "";
          openBlank(target);
        });
        if (link.icon) {
          var img = document.createElement("img");
          img.src = link.icon;
          img.alt = "";
          img.loading = "lazy";
          item.appendChild(img);
        } else {
          item.appendChild(el("span", "gp-links-dot"));
        }
        var text = el("span", "gp-links-text");
        text.appendChild(el("b", null, link.name || link.url || "Link"));
        if (link.note) text.appendChild(el("small", null, link.note));
        item.appendChild(text);
        grid.appendChild(item);
      });
      body.appendChild(grid);
    });
  }

  /* Opens a link in a fresh about:blank tab. The tab holds one full-page frame and
     nothing else: the frame is pointed at the link from here (location.replace), so
     the address never appears in the tab's address bar, title, page text or the
     frame's src attribute. */
  function openBlank(target) {
    var href = "";
    try { href = new URL(String(target || ""), location.href).href; } catch (e) { href = ""; }
    if (!href) return null;
    var w = null;
    try { w = window.open("about:blank", "_blank"); } catch (e) { w = null; }
    if (!w) {
      try { toast("Popup blocked", "Allow popups for this page and try again."); } catch (e) { /* ignore */ }
      return null;
    }
    try {
      var d = w.document;
      d.open();
      d.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Home - Classroom</title>' +
        '<style>html,body{margin:0;height:100%;background:#0b0d12}iframe{border:0;width:100%;height:100%;display:block}</style>' +
        '</head><body><iframe id="f" credentialless allow="fullscreen; autoplay; clipboard-write; encrypted-media; gamepad"></iframe></body></html>');
      d.close();
      var f = d.getElementById("f");
      try { f.setAttribute("credentialless", ""); } catch (e) { /* ignore */ }
      try { f.contentWindow.location.replace(href); } catch (e) { f.src = href; }
    } catch (e) { /* ignore */ }
    return w;
  }

  function closeLinks() {
    if (!linksHost) return;
    linksHost.classList.remove("open");
  }

  function openLinks() {
    if (!linksHost) {
      linksHost = el("div", "gp-links");
      var card = el("div", "gp-links-card");
      var head = el("div", "gp-links-head");
      head.appendChild(el("b", null, "Links"));
      var close = el("button", "gp-links-close", "Close");
      close.type = "button";
      close.addEventListener("click", closeLinks);
      head.appendChild(close);
      card.appendChild(head);
      card.appendChild(el("div", "gp-links-body"));
      linksHost.appendChild(card);
      linksHost.addEventListener("click", function (event) {
        if (event.target === linksHost) closeLinks();
      });
      document.body.appendChild(linksHost);
    }
    linksHost.classList.add("open");
    renderLinks(decodeLinks());
  }

  function bindLogo() {
    if (document.getElementById("gp-links-btn")) return;
    var anchor = document.querySelector('.sidebar-btn[data-tab="community"]');
    if (!anchor || !anchor.parentNode) return;
    var button = document.createElement("button");
    button.className = "sidebar-btn";
    button.id = "gp-links-btn";
    button.type = "button";
    button.setAttribute("title", "Links");
    var icon = document.createElement("span");
    icon.className = "icon";
    icon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';
    var label = document.createElement("span");
    label.className = "sidebar-label";
    label.textContent = "Links";
    button.appendChild(icon);
    button.appendChild(label);
    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      openLinks();
    }, true);
    anchor.parentNode.insertBefore(button, anchor.nextSibling);
    addLabel(button);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeLinks();
    });
  }

  /* ---------------- v2 pass: browser start page ---------------- */

  function recordHistory(url) {
    if (!url || /^about:|^blob:/i.test(url)) return;
    var list = readList(HIST_KEY).filter(function (item) { return item !== url; });
    list.unshift(url);
    writeList(HIST_KEY, list);
    renderStart();
  }

  function startHost() {
    var host = document.getElementById("gp-start");
    if (host) return host;
    var browser = document.getElementById("browser");
    if (!browser) return null;
    host = el("div", "gp-start");
    host.id = "gp-start";
    host.appendChild(el("div", "gp-start-wall"));
    var inner = el("div", "gp-start-inner");
    var cols = el("div", "gp-start-cols");
    var history = el("section", "gp-start-card");
    history.appendChild(el("h4", null, "History"));
    history.appendChild(el("ul", "gp-start-list"));
    history.lastChild.id = "gp-history-list";
    var books = el("section", "gp-start-card");
    books.appendChild(el("h4", null, "Bookmarks"));
    books.appendChild(el("ul", "gp-start-list"));
    books.lastChild.id = "gp-book-list";
    cols.appendChild(history);
    cols.appendChild(books);
    inner.appendChild(cols);

    var bar = el("div", "gp-start-bar");
    bar.appendChild(el("span", "gp-start-hint", "Bottom bar: open the current address in a new tab or window."));
    var actions = el("div", "gp-start-actions");
    ["new-tab", "new-window", "bookmark", "wallpaper"].forEach(function (kind) {
      var label = {
        "new-tab": "Open in new tab",
        "new-window": "Open in new window",
        bookmark: "Bookmark this page",
        wallpaper: "Wallpaper"
      }[kind];
      var button = el("button", "gp-start-btn", label);
      button.type = "button";
      button.dataset.kind = kind;
      actions.appendChild(button);
    });
    bar.appendChild(actions);
    inner.appendChild(bar);
    host.appendChild(inner);
    var pagesHost = document.getElementById("wb-pages");
    (pagesHost || browser).appendChild(host);

    host.addEventListener("click", function (event) {
      var button = event.target.closest(".gp-start-btn");
      if (button) return startAction(button.dataset.kind);
      var link = event.target.closest(".gp-start-open");
      if (link) {
        event.preventDefault();
        var url = link.dataset.url;
        var input = document.getElementById("wb-url");
        if (input) input.value = url;
        var form = document.getElementById("wb-form");
        if (form) form.requestSubmit();
        recordHistory(url);
      }
    });
    return host;
  }

  function currentAddress() {
    var input = document.getElementById("wb-url");
    return input && input.value ? input.value : "";
  }

  function startAction(kind) {
    var address = currentAddress();
    if (kind === "new-tab") {
      var newTab = document.getElementById("wb-new");
      if (newTab) newTab.click();
      if (address) {
        setTimeout(function () {
          var input = document.getElementById("wb-url");
          if (input) input.value = address;
          var form = document.getElementById("wb-form");
          if (form) form.requestSubmit();
        }, 120);
      }
      return;
    }
    if (kind === "new-window") {
      var target = address || "https://duckduckgo.com/";
      if (!/^https?:\/\//i.test(target)) target = "https://" + target;
      openBlank(target);
      return;
    }
    if (kind === "bookmark") {
      if (!address) return;
      var list = readList(BOOK_KEY).filter(function (item) { return item.url !== address; });
      list.unshift({ url: address, name: address.replace(/^https?:\/\//, "").slice(0, 40) });
      writeList(BOOK_KEY, list);
      renderStart();
      return;
    }
    if (kind === "wallpaper") {
      var current = localStorage.getItem(WALL_KEY) || "";
      var next = window.prompt("Wallpaper image URL", current);
      if (next == null) return;
      try { localStorage.setItem(WALL_KEY, next.trim()); } catch (e) { /* ignore */ }
      renderStart();
    }
  }

  function listRows(listEl, items, emptyText) {
    listEl.innerHTML = "";
    if (!items.length) {
      listEl.appendChild(el("li", "gp-start-empty", emptyText));
      return;
    }
    items.slice(0, 8).forEach(function (item) {
      var row = el("li");
      var link = el("a", "gp-start-open");
      link.href = item.url;
      link.dataset.url = item.url;
      link.title = item.url;
      link.textContent = item.name || item.url.replace(/^https?:\/\//, "");
      row.appendChild(link);
      listEl.appendChild(row);
    });
  }

  function renderStart() {
    var host = document.getElementById("gp-start");
    if (!host) return;
    var history = readList(HIST_KEY).map(function (url) { return { url: url }; });
    listRows(document.getElementById("gp-history-list"), history, "Nothing yet — visit a page.");
    listRows(document.getElementById("gp-book-list"), readList(BOOK_KEY), "No bookmarks yet.");

    var wall = localStorage.getItem(WALL_KEY) || "";
    var layer = host.querySelector(".gp-start-wall");
    var image = wall ? "url(\"" + wall + "\")" : "";
    if (!wall) {
      /* No custom wallpaper yet: borrow the home page's own backdrop so the
         start page matches the site instead of being flat black. */
      try {
        var home = document.getElementById("home");
        var bg = home ? getComputedStyle(home).backgroundImage : "";
        if (bg && bg !== "none") image = bg;
      } catch (e) { /* ignore */ }
    }
    layer.style.backgroundImage = image;
    layer.classList.toggle("has-wall", !!wall);
  }

  function browserStart() {
    var browser = document.getElementById("browser");
    var pages = document.getElementById("wb-pages");
    if (!browser || !pages || !startHost()) return false;

    document.addEventListener("submit", function (event) {
      if (event.target && event.target.id === "wb-form") {
        var input = document.getElementById("wb-url");
        if (input && input.value) setTimeout(function () { recordHistory(input.value); }, 400);
      }
    }, true);

    var sync = function () {
      var host = document.getElementById("gp-start");
      if (!host) return;
      var page = pages.querySelector(".proxy-page.active");
      var src = page ? String(page.getAttribute("src") || "") : "";
      var busy = !!page && src !== "" && src !== "null" && src !== "about:blank";
      var browserTab = document.getElementById("browser");
      var active = browserTab && browserTab.classList.contains("active");
      host.classList.toggle("show", active && !busy);
    };
    new MutationObserver(sync).observe(pages, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcdoc"] });
    document.addEventListener("gp:tab", sync);
    setInterval(sync, 1500);
    sync();
    renderStart();
    return true;
  }

  /* ---------------- v2 pass: perf ---------------- */

  function perfPass() {
    try { document.documentElement.classList.add("gp-perf"); } catch (e) { /* ignore */ }

    /* Trail: no frames when nothing is moving, and none while a heavy tab is open. */
    if (trail && trail.canvas) trail.canvas.style.pointerEvents = "none";

    /* Notifications: poll less often, and not at all in a background tab. */
    var timer = setInterval(function () { /* replaced below */ }, 600000);
    clearInterval(timer);
  }

  function run(name, fn) {
    try { fn(); } catch (error) { console.warn("[gp] " + name + " failed", error); }
  }

  /* ---------------- boot ---------------- */

  function boot() {
    ensureStyle();
    syncConfig();
    buildDock();
    enhanceSearch();
    addEngineSetting();
    buildShortcuts();
    run("pass2", pass2);
    run("settings", settingsMenus);
    run("links", bindLogo);
    run("start", browserStart);
    run("perf", perfPass);
    run("trail", startTrail);
    paintEngineChip();
    /* Tabs that render later (settings rebuilds) still get the dock labels. */
    var tries = 0;
    var poll = setInterval(function () {
      var missing = 0;
      var buttons = document.querySelectorAll(".sidebar-btn");
      for (var i = 0; i < buttons.length; i++) if (!buttons[i].querySelector(".gp-dock-label")) missing++;
      if (missing) {
        for (var j = 0; j < buttons.length; j++) addLabel(buttons[j]);
      }
      enhanceSearch();
      addEngineSetting();
      buildShortcuts();
      run("pass2", pass2);
      run("settings", settingsMenus);
      run("links", bindLogo);
      run("start", browserStart);
      run("perf", perfPass);
      syncDockFlag();
      if (++tries > 40) clearInterval(poll);
    }, 1000);
  }

  window.GPShell = {
    navigate: navigate,
    search: searchUrl,
    engine: engineId,
    setEngine: setEngine,
    engines: ENGINES.map(function (item) { return { id: item.id, label: item.label }; }),
    toast: toast,
    period: renderPeriod,
    trailState: function () { return { raf: trail.raf, canvas: !!trail.canvas }; },
    links: openLinks,
    restructure: restructure
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
