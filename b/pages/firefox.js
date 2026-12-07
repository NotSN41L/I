/* Firefox for Game Paradise.
 *
 * The interface is the recreation in firefox.html. Everything it draws is wired
 * here: navigation, tabs, bookmarks, history, downloads, find, zoom, the panels
 * and the Inspect panel, all persisted in localStorage.
 *
 * Navigation goes through the desktop's own proxy - the same Scramjet + Wisp
 * engine the browser tab uses - through window.GP2.loadPage(frame, url). That
 * is the single place to change the proxy; nothing else here touches it.
 */
(function () {
  "use strict";

  /* ===================== PROXY (one place) ===================== */

  var proxyApi = function () {
    try {
      var top = window.top || window.parent;
      return (top && top.GP2) || null;
    } catch (error) {
      return null;
    }
  };

  /* ===================== CONFIG ===================== */

  var ENGINES = {
    duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q={q}", icon: "duckduckgo.com" },
    google: { name: "Google", url: "https://www.google.com/search?q={q}", icon: "google.com" },
    brave: { name: "Brave", url: "https://search.brave.com/search?q={q}", icon: "search.brave.com" },
    bing: { name: "Bing", url: "https://www.bing.com/search?q={q}", icon: "bing.com" },
    startpage: { name: "Startpage", url: "https://www.startpage.com/sp/search?query={q}", icon: "startpage.com" }
  };

  var SHORTCUTS = [
    ["Wikipedia", "wikipedia.org"],
    ["YouTube", "youtube.com"],
    ["Reddit", "reddit.com"],
    ["AP News", "apnews.com"],
    ["GitHub", "github.com"]
  ];

  var NEWS = [
    ["What the new processors mean for the laptops you can buy this year", "The Verge", "chip"],
    ["Cities are rewriting their night-time bus maps, and riders are noticing", "AP News", "city"],
    ["A quieter start to the week on the markets as earnings season opens", "Reuters", "market"],
    ["Why the next wave of games is shipping smaller, and finishing faster", "Polygon", "games"]
  ];

  /* ===================== STORE ===================== */

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem("ff." + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem("ff." + key, JSON.stringify(value));
    } catch (error) {
      /* storage full or blocked */
    }
  }

  var settings = {
    engine: read("engine", "duckduckgo"),
    zoom: read("zoom", 100),
    proxy: read("proxy", true),
    dark: read("dark", false),
    noImages: read("noImages", false),
    name: read("name", ""),
    signedIn: read("signedIn", false)
  };
  if (!ENGINES[settings.engine]) settings.engine = "duckduckgo";

  var bookmarks = read("bookmarks", []);
  var history = read("history", []);
  var downloads = read("downloads", []);
  if (!Array.isArray(bookmarks)) bookmarks = [];
  if (!Array.isArray(history)) history = [];
  if (!Array.isArray(downloads)) downloads = [];

  function saveSettings() {
    write("engine", settings.engine);
    write("zoom", settings.zoom);
    write("proxy", settings.proxy);
    write("dark", settings.dark);
    write("noImages", settings.noImages);
    write("name", settings.name);
    write("signedIn", settings.signedIn);
  }

  /* ===================== SHORTHANDS ===================== */

  var $ = function (selector, root) {
    return (root || document).querySelector(selector);
  };
  var $$ = function (selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  };

  var view = $("#view");
  var tabList = $("#tabList");
  var urlIn = $("#url");
  var toastTimer = 0;

  function toast(text) {
    var el = $("#toast");
    el.textContent = text;
    el.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.style.display = "none";
    }, 2000);
  }

  function host(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch (error) {
      return String(url || "");
    }
  }

  /* Real site icons, from DuckDuckGo's icon service: the tiles, tabs, bookmarks
     and history all use these rather than initials. */
  function favicon(url) {
    var name = host(url);
    return name ? "https://icons.duckduckgo.com/ip3/" + name + ".ico" : "";
  }

  function engine() {
    return ENGINES[settings.engine] || ENGINES.duckduckgo;
  }

  function searchUrl(query) {
    return engine().url.replace("{q}", encodeURIComponent(query));
  }

  function normalize(value) {
    var raw = String(value || "").trim();
    if (!raw) return "";
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return raw;
    if (/^about:/i.test(raw)) return raw;
    if (/^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(raw) || /^localhost(:\d+)?/i.test(raw)) {
      return "https://" + raw;
    }
    return searchUrl(raw);
  }

  /* ===================== NAVIGATION ===================== */

  function loadInto(frame, url) {
    var api = settings.proxy ? proxyApi() : null;
    if (api && typeof api.loadPage === "function") {
      return Promise.resolve(api.loadPage(frame, url)).then(function (ok) {
        if (ok) return true;
        frame.src = url;
        return false;
      }).catch(function () {
        frame.src = url;
        return false;
      });
    }
    frame.src = url;
    return Promise.resolve(false);
  }

  function recordHistory(url, title) {
    if (!url || /^about:/.test(url)) return;
    history = history.filter(function (row) {
      return row.url !== url;
    });
    history.unshift({ url: url, title: title || host(url), at: Date.now() });
    history = history.slice(0, 400);
    write("history", history);
  }

  /* ===================== TABS ===================== */

  var tabs = [];
  var cur = null;
  var seq = 0;

  function makeTab(url, options) {
    var t = {
      id: ++seq,
      url: "",
      title: "New Tab",
      hist: [],
      i: -1,
      private: !!(options && options.private)
    };
    t.nt = document.createElement("div");
    t.nt.className = "nt";
    t.nt.appendChild($("#ntTpl").content.cloneNode(true));
    buildStartPage(t);
    t.fr = document.createElement("iframe");
    t.fr.className = "pane";
    t.fr.setAttribute("allow", "fullscreen; autoplay; clipboard-write");
    t.fr.addEventListener("load", function () {
      onFrameLoad(t);
    });
    view.appendChild(t.nt);
    view.appendChild(t.fr);
    tabs.push(t);
    select(t);
    if (url) go(url);
    else {
      render();
      urlIn.focus();
    }
    return t;
  }

  function select(t) {
    cur = t;
    render();
  }

  function closeTab(t) {
    var at = tabs.indexOf(t);
    if (at === -1) return;
    tabs.splice(at, 1);
    t.nt.remove();
    t.fr.remove();
    if (!tabs.length) {
      makeTab();
      return;
    }
    if (cur === t) cur = tabs[Math.min(at, tabs.length - 1)];
    render();
  }

  function go(raw, push) {
    var target = normalize(raw);
    if (!target || !cur) return;
    var t = cur;
    if (push !== false) {
      t.hist = t.hist.slice(0, t.i + 1);
      t.hist.push(target);
      t.i = t.hist.length - 1;
    }
    t.url = target;
    t.title = host(target) || target;
    loadInto(t.fr, target);
    render();
    closeSugg();
  }

  /* The engine puts the real address inside its own path, so a link followed
     inside a page still ends up in the address bar as the real URL rather than
     the proxy's. */
  function realUrl(frame) {
    var href = "";
    try {
      href = frame.contentWindow.location.href;
    } catch (error) {
      return "";
    }
    var at = href.indexOf("/~/sj/");
    if (at === -1) return "";
    var parts = href.slice(at + 6).split("/");
    if (parts.length < 3) return "";
    var encoded = parts.slice(2).join("/");
    var cut = encoded.indexOf("?");
    if (cut !== -1) encoded = encoded.slice(0, cut);
    try {
      var value = decodeURIComponent(encoded);
      return /^https?:\/\//i.test(value) ? value : "";
    } catch (error) {
      return "";
    }
  }

  function onFrameLoad(t) {
    var doc = null;
    try {
      doc = t.fr.contentDocument;
    } catch (error) {
      doc = null;
    }
    var real = realUrl(t.fr);
    if (real && real !== t.url) {
      t.url = real;
      if (t.i >= 0 && t.i < t.hist.length) t.hist[t.i] = real;
    }
    if (doc && doc.title) t.title = doc.title;
    if (!t.private) recordHistory(t.url, t.title);
    if (doc) {
      hookPage(t, doc);
    }
    render();
    if (devtools.open) refreshDevtools();
  }

  function render() {
    tabList.textContent = "";
    tabs.forEach(function (t) {
      var node = document.createElement("div");
      node.className = "tab" + (t === cur ? " active" : "");
      node.title = t.url || "New Tab";
      var home = !t.url;
      var icon = home
        ? '<span class="fav" style="background:linear-gradient(135deg,#ff9640,#ff3750 60%,#7542e5)"></span>'
        : '<img src="' + favicon(t.url) + '" alt="">';
      node.innerHTML = icon + '<span class="t"></span>' +
        '<button class="x" title="Close tab"><svg viewBox="0 0 16 16" style="width:11px;height:11px"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button>';
      $(".t", node).textContent = home ? "New Tab" : t.title;
      node.addEventListener("click", function (event) {
        if (event.target.closest(".x")) closeTab(t);
        else select(t);
      });
      node.addEventListener("auxclick", function (event) {
        if (event.button === 1) closeTab(t);
      });
      node.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        menu(event, [
          ["Reload Tab", function () { select(t); reload(); }],
          ["Duplicate Tab", function () { makeTab(t.url); }],
          ["Close Tab", function () { closeTab(t); }],
          ["Close Other Tabs", function () { tabs.filter(function (x) { return x !== t; }).forEach(closeTab); }]
        ]);
      });
      tabList.appendChild(node);
    });

    tabs.forEach(function (t) {
      var on = t === cur;
      t.nt.classList.toggle("show", on && !t.url);
      t.fr.classList.toggle("show", on && !!t.url);
    });

    var home = !cur.url;
    document.title = (home ? "New Tab" : cur.title) + " — Firefox";
    if (document.activeElement !== urlIn) urlIn.value = cur.url;
    $("#back").disabled = cur.i <= 0;
    $("#fwd").disabled = cur.i >= cur.hist.length - 1;
    $("#reload").disabled = home;
    $("#star").classList.toggle("on", !!bookmarks.find(function (b) { return b.url === cur.url; }) && !home);
    view.style.zoom = settings.zoom / 100;
    $("#zv").textContent = settings.zoom + "%";
    $("#vpn").classList.toggle("off", !settings.proxy);
    $("#vpn").querySelector("b").textContent = settings.proxy ? "✓" : "✕";
    renderBookmarks();
    if ($("#side").classList.contains("open")) renderSidebar();
  }

  function reload() {
    if (!cur.url) return;
    loadInto(cur.fr, cur.url).then(function () {
      onFrameLoad(cur);
    });
  }

  function back() {
    if (cur.i > 0) {
      cur.i -= 1;
      go(cur.hist[cur.i], false);
    } else if (cur.i === 0) {
      cur.i = -1;
      cur.url = "";
      cur.hist = [];
      cur.fr.removeAttribute("src");
      render();
    }
  }

  function forward() {
    if (cur.i < cur.hist.length - 1) {
      cur.i += 1;
      go(cur.hist[cur.i], false);
    }
  }

  /* ===================== START PAGE ===================== */

  function buildStartPage(t) {
    var nt = t.nt;
    var tiles = $(".tiles", nt);
    SHORTCUTS.forEach(function (site) {
      var tile = document.createElement("button");
      tile.className = "tile";
      var hostname = site[1];
      tile.innerHTML = '<span class="ic"><img src="https://icons.duckduckgo.com/ip3/' + hostname + '.ico" alt=""></span><span></span>';
      $("span:last-child", tile).textContent = site[0];
      $("img", tile).addEventListener("error", function () {
        this.replaceWith(Object.assign(document.createElement("span"), { className: "letter", textContent: site[0].charAt(0) }));
      });
      tile.addEventListener("click", function () {
        go("https://" + hostname);
      });
      tiles.appendChild(tile);
    });
    var add = document.createElement("button");
    add.className = "tile add";
    add.innerHTML = '<span class="ic"><span class="letter">+</span></span>';
    add.title = "Add a shortcut";
    add.addEventListener("click", function () {
      var value = prompt("Site address");
      if (value) go(normalize(value));
    });
    tiles.appendChild(add);

    NEWS.forEach(function (item, index) {
      var card = document.createElement("div");
      card.className = "card";
      card.innerHTML = '<div class="im"></div><h3></h3><p></p>';
      $(".im", card).style.backgroundImage = 'url("https://picsum.photos/seed/' + encodeURIComponent(item[2]) + '/480/240")';
      $("h3", card).textContent = item[0];
      $("p", card).textContent = item[1];
      card.addEventListener("click", function () {
        go(searchUrl(item[0]));
      });
      $(".cards", nt).appendChild(card);
    });

    $(".nts", nt).addEventListener("keydown", function (event) {
      if (event.key === "Enter" && event.target.value.trim()) go(event.target.value);
      if (event.key === "Escape") event.target.blur();
    });
    paintEngine();
  }

  function paintEngine() {
    var engineInfo = engine();
    var icon = "https://icons.duckduckgo.com/ip3/" + engineInfo.icon + ".ico";
    $("#engIcon").src = icon;
    $("#url").placeholder = "Search with " + engineInfo.name + " or enter address";
    $$(".ntEng").forEach(function (img) {
      img.src = icon;
    });
    $$(".nts").forEach(function (input) {
      input.placeholder = "Search with " + engineInfo.name;
    });
  }

  function setEngine(key) {
    if (!ENGINES[key]) return;
    settings.engine = key;
    saveSettings();
    paintEngine();
    toast("Search engine: " + engine().name);
  }

  /* ===================== PAGE HOOKS ===================== */

  function hookPage(t, doc) {
    var win = doc.defaultView;
    if (!win) return;

    /* New windows become tabs. */
    win.open = function (url) {
      if (url) makeTab(String(url));
      return null;
    };

    /* target=_blank links become tabs, middle click too. */
    if (!doc.__ffHooked) {
      doc.__ffHooked = true;
      doc.addEventListener("click", function (event) {
        var link = event.target.closest && event.target.closest("a[target=_blank]");
        if (link && link.href) {
          event.preventDefault();
          makeTab(link.href);
        }
      }, true);
      doc.addEventListener("auxclick", function (event) {
        var link = event.target.closest && event.target.closest("a[href]");
        if (link && event.button === 1 && link.href) {
          event.preventDefault();
          makeTab(link.href);
        }
      }, true);
    }

    applyEnhancements(doc);
    hookConsole(t, win);
    hookKeys(win);
  }

  function applyEnhancements(doc) {
    if (!doc || !doc.documentElement) return;
    var id = "ff-enhance";
    var old = doc.getElementById(id);
    if (old) old.remove();
    var css = "";
    if (settings.dark) {
      css += "html{filter:invert(1) hue-rotate(180deg)!important;background:#111!important}" +
        "img,video,picture,canvas,svg{filter:invert(1) hue-rotate(180deg)!important}";
    }
    if (settings.noImages) {
      css += "img,picture,video{visibility:hidden!important}";
    }
    if (!css) return;
    var style = doc.createElement("style");
    style.id = id;
    style.textContent = css;
    (doc.head || doc.documentElement).appendChild(style);
  }

  /* ===================== BOOKMARKS ===================== */

  function renderBookmarks() {
    var bar = $("#bm");
    bar.textContent = "";
    if (!bookmarks.length) {
      var imp = document.createElement("button");
      imp.className = "bmi";
      imp.innerHTML = '<svg viewBox="0 0 16 16"><path d="M9 2.5h3.5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9M2 8h8M7 5l3 3-3 3"/></svg><span>Bookmark a page to keep it here</span>';
      imp.addEventListener("click", function () {
        $("#star").click();
      });
      bar.appendChild(imp);
      return;
    }
    bookmarks.forEach(function (bookmark, index) {
      var item = document.createElement("button");
      item.className = "bmi";
      item.title = bookmark.url;
      item.innerHTML = '<img src="' + favicon(bookmark.url) + '" alt=""><span></span>';
      $("span", item).textContent = bookmark.name;
      item.addEventListener("click", function () {
        go(bookmark.url);
      });
      item.addEventListener("auxclick", function (event) {
        if (event.button === 1) makeTab(bookmark.url);
      });
      item.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        menu(event, [
          ["Open in New Tab", function () { makeTab(bookmark.url); }],
          ["Edit Bookmark...", function () { editBookmark(index); }],
          ["Delete Bookmark", function () {
            bookmarks.splice(index, 1);
            write("bookmarks", bookmarks);
            render();
          }]
        ]);
      });
      bar.appendChild(item);
    });
  }

  var editIndex = -1;

  function editBookmark(index) {
    editIndex = index;
    var bookmark = bookmarks[index];
    if (!bookmark) return;
    $("#bmName").value = bookmark.name;
    $("#bmUrl").value = bookmark.url;
    $("#bmpop h4").textContent = "Edit bookmark";
    $("#bmpop").classList.add("open");
  }

  /* ===================== PANELS ===================== */

  function closeAll() {
    $("#menu").classList.remove("open");
    $("#ctx").classList.remove("open");
    $("#bmpop").classList.remove("open");
    $("#panel").classList.remove("open");
    closeSugg();
  }

  function menu(event, items) {
    var box = $("#ctx");
    box.textContent = "";
    items.forEach(function (pair) {
      var button = document.createElement("button");
      button.className = "mi";
      button.textContent = pair[0];
      button.addEventListener("click", function () {
        box.classList.remove("open");
        pair[1]();
      });
      box.appendChild(button);
    });
    box.style.left = Math.min(event.clientX, window.innerWidth - 230) + "px";
    box.style.top = Math.min(event.clientY, window.innerHeight - 40 - items.length * 30) + "px";
    box.classList.add("open");
  }

  function panel(title, build) {
    var box = $("#panel");
    $("#panelTitle").textContent = title;
    var body = $("#panelBody");
    body.textContent = "";
    build(body);
    box.classList.add("open");
  }

  function row(parent, label, sub, onClick, iconUrl) {
    var button = document.createElement("button");
    button.className = "prow";
    var left = document.createElement("span");
    if (iconUrl) {
      var img = document.createElement("img");
      img.src = iconUrl;
      img.alt = "";
      left.appendChild(img);
    }
    var text = document.createElement("span");
    text.textContent = label;
    if (sub) {
      var small = document.createElement("small");
      small.textContent = sub;
      text.appendChild(small);
    }
    left.appendChild(text);
    button.appendChild(left);
    if (onClick) button.addEventListener("click", onClick);
    parent.appendChild(button);
    return button;
  }

  function showHistory() {
    panel("History", function (body) {
      if (!history.length) {
        var empty = document.createElement("p");
        empty.className = "note";
        empty.textContent = "Pages you open show up here.";
        body.appendChild(empty);
        return;
      }
      var clear = document.createElement("button");
      clear.className = "btn";
      clear.textContent = "Clear history";
      clear.style.margin = "0 0 10px";
      clear.addEventListener("click", function () {
        history = [];
        write("history", history);
        closeAll();
        toast("History cleared");
      });
      body.appendChild(clear);
      history.slice(0, 60).forEach(function (entry) {
        row(body, entry.title || host(entry.url), entry.url, function () {
          closeAll();
          go(entry.url);
        }, favicon(entry.url));
      });
    });
  }

  function showDownloads() {
    panel("Downloads", function (body) {
      if (!downloads.length) {
        var empty = document.createElement("p");
        empty.className = "note";
        empty.textContent = "Nothing downloaded yet. Save Page As… from the menu keeps a copy here.";
        body.appendChild(empty);
        return;
      }
      downloads.slice(0, 40).forEach(function (item) {
        row(body, item.name, new Date(item.at).toLocaleString(), null);
      });
    });
  }

  function showSettings() {
    panel("Settings", function (body) {
      var label = document.createElement("label");
      label.textContent = "Search engine";
      body.appendChild(label);
      var select = document.createElement("select");
      Object.keys(ENGINES).forEach(function (key) {
        var option = document.createElement("option");
        option.value = key;
        option.textContent = ENGINES[key].name;
        if (key === settings.engine) option.selected = true;
        select.appendChild(option);
      });
      select.addEventListener("change", function () {
        setEngine(select.value);
      });
      body.appendChild(select);

      var nameLabel = document.createElement("label");
      nameLabel.textContent = "Profile name";
      body.appendChild(nameLabel);
      var nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.value = settings.name;
      nameInput.placeholder = "Your name";
      nameInput.addEventListener("input", function () {
        settings.name = nameInput.value;
        saveSettings();
      });
      body.appendChild(nameInput);

      toggle(body, "Route pages through the proxy", settings.proxy, function (value) {
        settings.proxy = value;
        saveSettings();
        render();
        toast(value ? "Pages go through the proxy" : "Proxy off for this window");
      });
      toggle(body, "Dark mode for pages", settings.dark, function (value) {
        settings.dark = value;
        saveSettings();
        applyEnhancements(currentDoc());
      });
      toggle(body, "Hide images", settings.noImages, function (value) {
        settings.noImages = value;
        saveSettings();
        applyEnhancements(currentDoc());
      });

      var clear = document.createElement("button");
      clear.className = "btn";
      clear.textContent = "Clear history, bookmarks and downloads";
      clear.style.marginTop = "14px";
      clear.addEventListener("click", function () {
        history = [];
        bookmarks = [];
        downloads = [];
        write("history", history);
        write("bookmarks", bookmarks);
        write("downloads", downloads);
        render();
        closeAll();
        toast("Cleared");
      });
      body.appendChild(clear);
    });
  }

  function toggle(parent, label, value, onChange) {
    var line = document.createElement("div");
    line.className = "switch";
    var text = document.createElement("span");
    text.textContent = label;
    var button = document.createElement("button");
    button.className = value ? "on" : "";
    button.title = label;
    button.addEventListener("click", function () {
      var next = !button.classList.contains("on");
      button.classList.toggle("on", next);
      onChange(next);
    });
    line.appendChild(text);
    line.appendChild(button);
    parent.appendChild(line);
  }

  /* ===================== SIDEBAR ===================== */

  function showSidebar(which) {
    var side = $("#side");
    var open = side.classList.contains("open") && (!which || side.dataset.which === which);
    if (which) {
      side.dataset.which = which;
      $$(".side-tabs button").forEach(function (button) {
        button.classList.toggle("on", button.dataset.side === which);
      });
    }
    side.classList.toggle("open", !open);
    if (!open) renderSidebar();
  }

  function renderSidebar() {
    var side = $("#side");
    var which = side.dataset.which || "bookmarks";
    var body = $("#sideBody");
    body.textContent = "";
    var list = which === "history" ? history : bookmarks;
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "note";
      empty.textContent = which === "history" ? "No history yet." : "No bookmarks yet.";
      body.appendChild(empty);
      return;
    }
    list.slice(0, 80).forEach(function (item) {
      var button = document.createElement("button");
      button.className = "side-row";
      button.innerHTML = '<img src="' + favicon(item.url) + '" alt=""><span></span>';
      var text = $("span", button);
      text.textContent = item.name || item.title || host(item.url);
      var small = document.createElement("small");
      small.textContent = host(item.url);
      text.appendChild(small);
      button.addEventListener("click", function () {
        go(item.url);
      });
      body.appendChild(button);
    });
  }

  /* ===================== FIND ===================== */

  function openFind() {
    $("#findbar").classList.add("open");
    $("#findInput").focus();
    $("#findInput").select();
  }

  function closeFind() {
    $("#findbar").classList.remove("open");
  }

  function find(step) {
    var doc = currentDoc();
    var value = $("#findInput").value;
    if (!doc || !value) {
      $("#findCount").textContent = "0/0";
      return;
    }
    var win = doc.defaultView;
    var found = false;
    try {
      found = win.find(value, false, step < 0, true);
    } catch (error) {
      found = false;
    }
    $("#findCount").textContent = found ? "1" : "0";
  }

  /* ===================== INSPECT ===================== */

  var devtools = { open: false, tab: "inspector", selected: null };
  var consoleHooked = null;

  function currentDoc() {
    if (!cur || !cur.fr) return null;
    try {
      return cur.fr.contentDocument || null;
    } catch (error) {
      return null;
    }
  }

  function toggleDevtools() {
    devtools.open = !devtools.open;
    $("#devtools").classList.toggle("open", devtools.open);
    if (devtools.open) refreshDevtools();
  }

  function devtoolsTab(name) {
    devtools.tab = name;
    $$(".dt-tabs button").forEach(function (button) {
      button.classList.toggle("on", button.dataset.dt === name);
    });
    ["inspector", "console", "debugger", "network"].forEach(function (key) {
      $("#dt" + key.charAt(0).toUpperCase() + key.slice(1)).hidden = key !== name;
    });
    refreshDevtools();
  }

  function refreshDevtools() {
    if (!devtools.open) return;
    if (devtools.tab === "inspector") buildTree();
    if (devtools.tab === "network") buildNetwork();
    if (devtools.tab === "debugger") buildScripts();
  }

  /* The page in the active tab is on this origin (the proxy serves it), so its
     document can be read and walked directly. */
  function buildTree() {
    var tree = $("#dtTree");
    var doc = currentDoc();
    tree.textContent = "";
    if (!doc || !doc.documentElement) {
      var note = document.createElement("div");
      note.className = "log-row";
      note.textContent = "No page to inspect. Open a page first.";
      tree.appendChild(note);
      return;
    }
    var count = 0;
    var walk = function (node, depth) {
      if (count > 700) return;
      count += 1;
      var row = document.createElement("div");
      row.className = "dt-node";
      row.style.paddingLeft = 4 + depth * 12 + "px";
      var label = document.createElement("span");
      label.className = "tag";
      label.textContent = "<" + node.tagName.toLowerCase();
      row.appendChild(label);
      var attrs = node.attributes || [];
      for (var i = 0; i < attrs.length; i += 1) {
        var name = document.createElement("span");
        name.className = "attr";
        name.textContent = " " + attrs[i].name;
        row.appendChild(name);
        var value = document.createElement("span");
        value.className = "val";
        value.textContent = '="' + String(attrs[i].value).slice(0, 40) + '"';
        row.appendChild(value);
      }
      var close = document.createElement("span");
      close.className = "tag";
      close.textContent = ">";
      row.appendChild(close);
      row.addEventListener("click", function () {
        devtools.selected = node;
        $$(".dt-node.on").forEach(function (el) { el.classList.remove("on"); });
        row.classList.add("on");
        showStyles(node);
      });
      tree.appendChild(row);
      var children = node.children || [];
      for (var c = 0; c < children.length; c += 1) walk(children[c], depth + 1);
      if (node.firstChild && node.firstChild.nodeType === 3 && String(node.textContent).trim()) {
        var textRow = document.createElement("div");
        textRow.className = "dt-node";
        textRow.style.paddingLeft = 4 + (depth + 1) * 12 + "px";
        var text = document.createElement("span");
        text.className = "txt";
        text.textContent = String(node.textContent).trim().slice(0, 60);
        textRow.appendChild(text);
        tree.appendChild(textRow);
      }
    };
    walk(doc.documentElement, 0);
    showStyles(devtools.selected && devtools.selected.ownerDocument === doc ? devtools.selected : doc.documentElement);
  }

  function showStyles(node) {
    var deck = $("#dtStyles");
    var box = $("#dtLayout");
    deck.textContent = "";
    if (!node) return;
    var win = node.ownerDocument.defaultView;
    var computed = win.getComputedStyle(node);

    var rule = document.createElement("div");
    rule.className = "dt-rule";
    rule.innerHTML = "<b>" + node.tagName.toLowerCase() + "</b>" +
      (node.id ? "#" + node.id : "") +
      (node.className && String(node.className).trim() ? "." + String(node.className).trim().split(/\s+/).join(".") : "");
    deck.appendChild(rule);

    /* Rules from the page's own stylesheets that match this element. */
    var sheets = node.ownerDocument.styleSheets || [];
    var matched = 0;
    for (var s = 0; s < sheets.length && matched < 40; s += 1) {
      var rules = null;
      try {
        rules = sheets[s].cssRules;
      } catch (error) {
        rules = null;
      }
      if (!rules) continue;
      for (var r = 0; r < rules.length && matched < 40; r += 1) {
        var item = rules[r];
        if (!item.selectorText) continue;
        var hit = false;
        try {
          hit = node.matches(item.selectorText);
        } catch (error) {
          hit = false;
        }
        if (!hit) continue;
        matched += 1;
        var line = document.createElement("div");
        line.className = "dt-rule";
        line.innerHTML = "<i>" + item.selectorText + "</i> { " + item.style.cssText.slice(0, 180) + " }";
        deck.appendChild(line);
      }
    }

    var props = ["display", "position", "width", "height", "color", "background-color", "font-family", "font-size", "margin", "padding", "border", "z-index"];
    props.forEach(function (name) {
      var line = document.createElement("div");
      line.className = "dt-rule";
      line.innerHTML = name + ": <i>" + computed.getPropertyValue(name) + "</i>";
      deck.appendChild(line);
    });

    box.textContent = "";
    var parts = [
      ["margin", computed.getPropertyValue("margin")],
      ["border", computed.getPropertyValue("border-width")],
      ["padding", computed.getPropertyValue("padding")],
      ["size", computed.getPropertyValue("width") + " × " + computed.getPropertyValue("height")]
    ];
    parts.forEach(function (part) {
      var line = document.createElement("div");
      line.textContent = part[0] + ": " + part[1];
      box.appendChild(line);
    });
  }

  function hookConsole(t, win) {
    if (consoleHooked === win) return;
    consoleHooked = win;
    var log = win.console;
    if (!log) return;
    ["log", "warn", "error", "info"].forEach(function (level) {
      var original = log[level].bind(log);
      log[level] = function () {
        var args = Array.prototype.slice.call(arguments);
        var text = args.map(function (value) {
          try {
            return typeof value === "object" ? JSON.stringify(value) : String(value);
          } catch (error) {
            return String(value);
          }
        }).join(" ");
        pushLog(text, level === "error" ? "error" : level === "warn" ? "warn" : "");
        original.apply(null, args);
      };
    });
    win.addEventListener("error", function (event) {
      pushLog(event.message + " (" + (event.filename || "") + ":" + event.lineno + ")", "error");
    });
  }

  function pushLog(text, kind) {
    var log = $("#dtLog");
    var line = document.createElement("div");
    line.className = "log-row " + (kind || "");
    line.textContent = text;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
  }

  function buildNetwork() {
    var box = $("#dtNet");
    box.textContent = "";
    var doc = currentDoc();
    if (!doc) return;
    var win = doc.defaultView;
    var entries = [];
    try {
      entries = win.performance.getEntriesByType("resource");
    } catch (error) {
      entries = [];
    }
    var header = document.createElement("div");
    header.className = "dt-net-head";
    header.innerHTML = "<span>Name</span><span>Type</span><span>Size</span><span>Time</span>";
    box.appendChild(header);
    entries.slice(-160).forEach(function (entry) {
      var line = document.createElement("div");
      line.className = "dt-net-row";
      var name = entry.name.length > 64 ? entry.name.slice(0, 64) + "…" : entry.name;
      line.innerHTML = "<span></span><span></span><span></span><span></span>";
      var cells = $$("span", line);
      cells[0].textContent = name;
      cells[1].textContent = entry.initiatorType || "other";
      cells[2].textContent = entry.transferSize ? Math.round(entry.transferSize / 1024) + " KB" : "—";
      cells[3].textContent = Math.round(entry.duration) + " ms";
      box.appendChild(line);
    });
    if (!entries.length) {
      var note = document.createElement("div");
      note.className = "log-row";
      note.textContent = "No requests recorded for this page yet.";
      box.appendChild(note);
    }
  }

  function buildScripts() {
    var list = $("#dtScripts");
    list.textContent = "";
    var doc = currentDoc();
    if (!doc) return;
    var scripts = doc.querySelectorAll("script");
    Array.prototype.forEach.call(scripts, function (script, index) {
      var line = document.createElement("button");
      line.className = "prow";
      line.textContent = script.src ? script.src.split("/").pop().split("?")[0] : "inline script #" + (index + 1);
      line.addEventListener("click", function () {
        $("#dtSource").textContent = script.src
          ? "Source: " + script.src + "\n\n" + (script.textContent || "(external script)")
          : script.textContent || "(empty)";
      });
      list.appendChild(line);
    });
    if (!scripts.length) {
      var note = document.createElement("div");
      note.className = "log-row";
      note.textContent = "No scripts in this page.";
      list.appendChild(note);
    }
  }

  function runEval(expression) {
    var doc = currentDoc();
    if (!doc || !expression) return;
    pushLog("› " + expression, "input");
    try {
      var result = doc.defaultView.eval(expression);
      pushLog(String(result), "");
      refreshDevtools();
    } catch (error) {
      pushLog(String(error), "error");
    }
  }

  /* ===================== SAVE PAGE ===================== */

  function savePage() {
    var doc = currentDoc();
    if (!doc || !cur.url) {
      toast("Open a page first");
      return;
    }
    var name = host(cur.url).replace(/[^\w.-]+/g, "_") + ".html";
    var blob = new Blob([doc.documentElement.outerHTML], { type: "text/html" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(function () {
      URL.revokeObjectURL(link.href);
    }, 4000);
    downloads.unshift({ name: name, url: cur.url, at: Date.now() });
    downloads = downloads.slice(0, 100);
    write("downloads", downloads);
    toast("Saved " + name);
  }

  /* ===================== APP MENU ===================== */

  var MENU_ITEMS = {
    profile: function () {
      settings.name = prompt("Profile name", settings.name) || settings.name;
      saveSettings();
      toast("Profile: " + (settings.name || "Guest"));
    },
    newtab: function () {
      makeTab();
    },
    newwin: function () {
      var api = window.top && window.top.GPDesktop;
      if (api && api.openNew) api.openNew("firefox");
      else makeTab();
    },
    private: function () {
      makeTab("", { private: true });
      toast("Private tab: this one leaves no history");
    },
    history: showHistory,
    bmlist: function () {
      if (!bookmarks.length) return toast("No bookmarks yet");
      menu({ clientX: window.innerWidth - 300, clientY: 120 }, bookmarks.map(function (bookmark) {
        return [bookmark.name, function () { go(bookmark.url); }];
      }));
    },
    tabslist: function () {
      panel("Tabs", function (body) {
        if (!tabs.length) return;
        tabs.forEach(function (t) {
          row(body, t.title || "New Tab", t.url || "", function () {
            select(t);
            closeAll();
          }, t.url ? favicon(t.url) : "");
        });
      });
    },
    downloads: showDownloads,
    passwords: function () {
      panel("Passwords", function (body) {
        var note = document.createElement("p");
        note.className = "note";
        note.textContent = "Passwords are not stored by this browser: the proxy signs in to each site as you, and nothing is kept here.";
        body.appendChild(note);
      });
    },
    extensions: function () {
      panel("Extensions and Themes", function (body) {
        toggle(body, "Dark mode for pages", settings.dark, function (value) {
          settings.dark = value;
          saveSettings();
          applyEnhancements(currentDoc());
        });
        toggle(body, "Hide images", settings.noImages, function (value) {
          settings.noImages = value;
          saveSettings();
          applyEnhancements(currentDoc());
        });
        var note = document.createElement("p");
        note.className = "note";
        note.textContent = "These two work on the page in the active tab. Signed-in Firefox extensions are not part of this build.";
        body.appendChild(note);
      });
    },
    print: function () {
      var doc = currentDoc();
      if (doc) doc.defaultView.print();
      else toast("Open a page first");
    },
    save: savePage,
    translate: function () {
      if (!cur.url) return toast("Open a page first");
      makeTab("https://translate.google.com/translate?sl=auto&tl=" + (navigator.language || "en").slice(0, 2) + "&u=" + encodeURIComponent(cur.url));
    },
    find: openFind,
    full: function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    },
    settings: showSettings,
    moretools: function () {
      panel("More Tools", function (body) {
        row(body, "Inspect (Ctrl+Shift+I)", "Inspector, console, debugger and network", toggleDevtools);
        row(body, "Save Page As…", "Keep a copy of this page", savePage);
        row(body, "Find in Page…", "Ctrl+F", openFind);
        row(body, "Task Manager", "Opens the desktop's task manager", function () {
          var api = window.top && window.top.GPDesktop;
          if (api) api.open("taskmanager");
        });
      });
    },
    help: function () {
      panel("Help and Report", function (body) {
        var note = document.createElement("p");
        note.className = "note";
        note.textContent = "Pages load through the desktop's proxy. If a site will not open, check the Proxy button in the toolbar, and the address in the bar is always the real one.";
        body.appendChild(note);
      });
    },
    share: function () {
      var url = cur.url || location.href;
      if (navigator.clipboard) navigator.clipboard.writeText(url);
      toast("Link copied");
    }
  };

  /* ===================== SUGGESTIONS ===================== */

  function closeSugg() {
    $("#sugg").style.display = "none";
  }

  function showSugg() {
    var box = $("#sugg");
    var query = urlIn.value.trim();
    if (!query) return closeSugg();
    var matches = [];
    var lower = query.toLowerCase();
    bookmarks.concat(history).forEach(function (item) {
      var name = item.name || item.title || "";
      if ((name + " " + item.url).toLowerCase().indexOf(lower) !== -1 && matches.length < 4) {
        if (!matches.find(function (m) { return m.url === item.url; })) matches.push(item);
      }
    });
    box.textContent = "";
    var items = [["Search with " + engine().name + " for “" + query + "”", function () { go(searchUrl(query)); }]];
    matches.forEach(function (item) {
      items.push([(item.name || item.title) + " — " + host(item.url), function () { go(item.url); }]);
    });
    items.forEach(function (pair) {
      var button = document.createElement("button");
      button.className = "mi";
      button.textContent = pair[0];
      button.addEventListener("mousedown", function (event) {
        event.preventDefault();
        pair[1]();
        urlIn.blur();
      });
      box.appendChild(button);
    });
    box.style.display = "block";
  }

  /* ===================== WINDOW CONTROLS ===================== */

  function desktopWindow() {
    try {
      var frame = window.frameElement;
      return frame ? frame.closest(".gp-win") : null;
    } catch (error) {
      return null;
    }
  }

  ["winMin", "winMax", "winClose"].forEach(function (id) {
    var node = document.getElementById(id);
    node.addEventListener("click", function () {
      var api = window.top && window.top.GPDesktop;
      var win = desktopWindow();
      var key = win ? win.getAttribute("data-key") : "firefox";
      if (!api) return;
      if (id === "winMin") api.minimize(key);
      if (id === "winMax") api.maximize(key);
      if (id === "winClose") api.close(key);
    });
  });

  /* ===================== KEYS ===================== */

  function handleKey(event) {
    var meta = event.ctrlKey || event.metaKey;
    if (meta && event.shiftKey && (event.key === "I" || event.key === "i")) {
      event.preventDefault();
      toggleDevtools();
      return;
    }
    if (meta && event.key === "t") { event.preventDefault(); makeTab(); return; }
    if (meta && event.key === "w") { event.preventDefault(); closeTab(cur); return; }
    if (meta && event.key === "l") { event.preventDefault(); urlIn.focus(); return; }
    if (meta && event.key === "d") { event.preventDefault(); $("#star").click(); return; }
    if (meta && event.key === "f") { event.preventDefault(); openFind(); return; }
    if (meta && event.key === "j") { event.preventDefault(); showDownloads(); return; }
    if (meta && event.key === "r" || event.key === "F5") { event.preventDefault(); reload(); return; }
    if (meta && event.key === "Tab") {
      event.preventDefault();
      select(tabs[(tabs.indexOf(cur) + 1) % tabs.length]);
      return;
    }
    if (event.altKey && event.key === "ArrowLeft") { event.preventDefault(); back(); return; }
    if (event.altKey && event.key === "ArrowRight") { event.preventDefault(); forward(); return; }
    if (event.key === "Escape") closeFind();
  }

  document.addEventListener("keydown", handleKey, true);

  /* Ctrl+Shift+I has to work with focus inside the page too, so it is bound on
     every page the browser loads as well as on this document. */
  function hookKeys(win) {
    try {
      if (win.__ffKeys) return;
      win.__ffKeys = true;
      win.addEventListener("keydown", function (event) {
        var meta = event.ctrlKey || event.metaKey;
        if (meta && event.shiftKey && (event.code === "KeyI" || event.key === "I" || event.key === "i")) {
          event.preventDefault();
          event.stopPropagation();
          toggleDevtools();
          return;
        }
        if (meta && event.key === "f") {
          event.preventDefault();
          openFind();
        }
      }, true);
    } catch (error) {
      /* the page went away */
    }
  }

  /* ===================== WIRING ===================== */

  $("#back").addEventListener("click", back);
  $("#fwd").addEventListener("click", forward);
  $("#reload").addEventListener("click", reload);
  $("#newTab").addEventListener("click", function () { makeTab(); });

  urlIn.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      go(urlIn.value);
      urlIn.blur();
    } else if (event.key === "Escape") {
      urlIn.value = cur.url;
      closeSugg();
      urlIn.blur();
    }
  });
  urlIn.addEventListener("focus", function () { urlIn.select(); });
  urlIn.addEventListener("input", showSugg);
  urlIn.addEventListener("blur", function () { setTimeout(closeSugg, 120); });

  $("#star").addEventListener("click", function (event) {
    event.stopPropagation();
    if (!cur.url) return toast("Open a page to bookmark it");
    var index = bookmarks.findIndex(function (b) { return b.url === cur.url; });
    if (index < 0) {
      bookmarks.unshift({ name: cur.title, url: cur.url });
      index = 0;
      write("bookmarks", bookmarks);
      render();
    }
    editBookmark(index);
    $("#bmpop h4").textContent = "Bookmark added";
  });

  $("#bmSave").addEventListener("click", function () {
    var bookmark = bookmarks[editIndex];
    if (bookmark) {
      bookmark.name = $("#bmName").value || bookmark.url;
      bookmark.url = normalize($("#bmUrl").value) || bookmark.url;
      write("bookmarks", bookmarks);
    }
    $("#bmpop").classList.remove("open");
    render();
  });

  $("#bmRemove").addEventListener("click", function () {
    bookmarks.splice(editIndex, 1);
    write("bookmarks", bookmarks);
    $("#bmpop").classList.remove("open");
    render();
  });

  $("#bmpop").addEventListener("click", function (event) { event.stopPropagation(); });
  $("#panel").addEventListener("click", function (event) { event.stopPropagation(); });

  $("#hamb").addEventListener("click", function (event) {
    event.stopPropagation();
    $("#menu").classList.toggle("open");
  });

  $("#menu").addEventListener("click", function (event) {
    event.stopPropagation();
    var zoomButton = event.target.closest("[data-z]");
    if (zoomButton) {
      settings.zoom = Math.min(300, Math.max(30, settings.zoom + 10 * Number(zoomButton.dataset.z)));
      saveSettings();
      render();
      return;
    }
    var action = event.target.closest("[data-a]");
    if (!action) return;
    var run = MENU_ITEMS[action.dataset.a];
    if (!run) return;
    closeAll();
    run();
  });

  $("#eng").addEventListener("click", function (event) {
    event.stopPropagation();
    var rect = event.currentTarget.getBoundingClientRect();
    menu({ clientX: rect.left, clientY: rect.bottom + 4 }, Object.keys(ENGINES).map(function (key) {
      return [ENGINES[key].name, function () { setEngine(key); }];
    }));
  });

  $("#vpn").addEventListener("click", function () {
    settings.proxy = !settings.proxy;
    saveSettings();
    render();
    toast(settings.proxy ? "Proxy on: pages load through the desktop proxy" : "Proxy off: pages load directly");
  });

  $("#account").addEventListener("click", function (event) {
    event.stopPropagation();
    panel(settings.name || "Account", function (body) {
      var input = document.createElement("input");
      input.type = "text";
      input.value = settings.name;
      input.placeholder = "Your name";
      input.addEventListener("input", function () {
        settings.name = input.value;
        saveSettings();
      });
      body.appendChild(input);
      row(body, settings.signedIn ? "Sign out of Sync" : "Sign in to Sync", "Kept on this device only", function () {
        settings.signedIn = !settings.signedIn;
        saveSettings();
        closeAll();
        toast(settings.signedIn ? "Signed in" : "Signed out");
      });
    });
  });

  $("#extensions").addEventListener("click", function (event) {
    event.stopPropagation();
    MENU_ITEMS.extensions();
  });

  [$("#sidebarBtn"), $("#sb2")].forEach(function (button) {
    button.addEventListener("click", function () {
      showSidebar($("#side").dataset.which || "bookmarks");
    });
  });

  $$(".side-tabs button").forEach(function (button) {
    button.addEventListener("click", function () {
      showSidebar(button.dataset.side);
    });
  });

  $("#allTabs").addEventListener("click", function (event) {
    event.stopPropagation();
    MENU_ITEMS.tabslist();
  });

  $("#findInput").addEventListener("input", function () { find(1); });
  $("#findInput").addEventListener("keydown", function (event) {
    if (event.key === "Enter") find(event.shiftKey ? -1 : 1);
    if (event.key === "Escape") closeFind();
  });
  $("#findNext").addEventListener("click", function () { find(1); });
  $("#findPrev").addEventListener("click", function () { find(-1); });
  $("#findClose").addEventListener("click", closeFind);

  $$(".dt-tabs button").forEach(function (button) {
    button.addEventListener("click", function () { devtoolsTab(button.dataset.dt); });
  });
  $("#dtClose").addEventListener("click", toggleDevtools);
  $("#dtEval").addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;
    runEval(event.target.value);
    event.target.value = "";
  });

  document.addEventListener("click", function () {
    $("#menu").classList.remove("open");
    $("#ctx").classList.remove("open");
    $("#bmpop").classList.remove("open");
  });

  /* ===================== BOOT ===================== */

  paintEngine();
  renderBookmarks();
  makeTab("");
  if (window.top !== window.self) {
    try {
      window.top.GP2 && window.top.GP2.boot && window.top.GP2.boot();
    } catch (error) {
      /* the proxy boots on first navigation anyway */
    }
  }
})();
