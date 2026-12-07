/* ==========================================================================
   Game Paradise Desktop - the apps that live inside a window
   --------------------------------------------------------------------------
   js/desktop.js owns the shell (windows, the bar, pins, the right button).
   This file owns what each app window shows. It only builds elements: the
   page is an XML document, so no HTML strings are ever assigned.

   Apps register themselves in GPApps.modules. desktop.js calls
   GPApps.mount(app, host, win) for any app whose manifest entry has
   "kind": "module" and a matching "module" name.

   window.GPApps
     mount(app, host, win)      build an app's interface into a window body
     pin(game, where)           pin a game to the desktop or the bar
     refreshPins()              ask the shell to redraw pins
     start()                    start the kill-switch poll
     halt(reason)               shut the interface down
     modules                    the registry
   ========================================================================== */
(function () {
  "use strict";

  var sourceKey = "gp.apps.source";
  var aiKey = "gp.apps.ai";
  var codeKey = "gp.apps.code";
  var fsKey = "gp.apps.fs";
  var musicKey = "gp.apps.music";
  var libKey = "gp.apps.lib";
  var installedKey = "gp.apps.installed";

  var killTimer = 0;
  var halted = false;

  /* ---------------------------------------------------------------------
     Elements
     --------------------------------------------------------------------- */

  function h(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function button(label, className, onClick) {
    var node = h("button", "gp-app-btn" + (className ? " " + className : ""), label);
    node.type = "button";
    if (onClick) node.addEventListener("click", onClick);
    return node;
  }

  function iconButton(label, title, className, onClick) {
    var node = button(label, "gp-app-iconbtn" + (className ? " " + className : ""), onClick);
    node.title = title;
    node.setAttribute("aria-label", title);
    return node;
  }

  /* Small inline SVG icons. The site's pixel font has no emoji, so a glyph
     like \u23ee would draw as an empty box; these always render. */
  var ICONS = {
    prev: "M18 5v14L8 12zM6 5v14",
    next: "M6 5v14l10-7zM18 5v14",
    play: "M8 5l11 7-11 7z",
    pause: "M9 5v14M15 5v14",
    repeat: "M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4",
    volume: "M4 10v4h3l4 4V6L7 10zM16 9a4 4 0 0 1 0 6"
  };

  function svgPath(path) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    var shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
    shape.setAttribute("d", path);
    svg.appendChild(shape);
    return svg;
  }

  function setGlyph(node, name) {
    node.textContent = "";
    node.appendChild(svgPath(ICONS[name] || ICONS.play));
  }

  function glyphButton(icon, title, className, onClick) {
    var node = button("", "gp-app-iconbtn" + (className ? " " + className : ""), onClick);
    node.title = title;
    node.setAttribute("aria-label", title);
    setGlyph(node, icon);
    return node;
  }

  function field(placeholder, value) {
    var node = document.createElement("input");
    node.type = "text";
    node.className = "gp-app-input";
    node.placeholder = placeholder || "";
    node.value = value || "";
    node.autocomplete = "off";
    node.spellcheck = false;
    return node;
  }

  function picker(options, value, onChange) {
    var node = document.createElement("select");
    node.className = "gp-app-select";
    (options || []).forEach(function (option) {
      var entry = document.createElement("option");
      if (typeof option === "string") {
        entry.value = option;
        entry.textContent = option;
      } else {
        entry.value = String(option.value);
        entry.textContent = option.label;
      }
      node.appendChild(entry);
    });
    if (value !== undefined && value !== null) node.value = String(value);
    if (onChange) node.addEventListener("change", function () {
      onChange(node.value);
    });
    return node;
  }

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var value = JSON.parse(raw);
      return value === null || value === undefined ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function shell() {
    return window.GPDesktop || null;
  }

  function manifest() {
    var api = shell();
    if (api && typeof api.manifest === "function") return api.manifest() || {};
    return {};
  }

  function openApp(id) {
    var api = shell();
    if (api && typeof api.open === "function") return api.open(id);
    return false;
  }

  function openInBrowser(url) {
    openApp("firefox");
    setTimeout(function () {
      var input = document.getElementById("wb-url");
      var form = document.getElementById("wb-form");
      if (!input) return;
      input.value = url;
      try {
        if (form && typeof form.requestSubmit === "function") form.requestSubmit();
        else if (form) form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      } catch (error) {
        console.warn("[apps] browser navigation failed:", error);
      }
    }, 260);
  }

  function head(title, note) {
    var box = h("header", "gp-app-head");
    var text = h("div", "gp-app-headtext");
    text.appendChild(h("h2", "gp-app-title", title));
    if (note) text.appendChild(h("p", "gp-app-sub", note));
    box.appendChild(text);
    var actions = h("div", "gp-app-actions");
    box.appendChild(actions);
    return { el: box, actions: actions };
  }

  function body(className) {
    var node = h("div", "gp-app-body" + (className ? " " + className : ""));
    return node;
  }

  function grid(className) {
    return h("div", "gp-grid" + (className ? " " + className : ""));
  }

  /* ---------------------------------------------------------------------
     Movies (Netflix) and Anime (Crunchyroll)
     --------------------------------------------------------------------- */

  var SOURCES = [
    { id: "vidzee", name: "VidZee", movie: "https://player.vidzee.wtf/embed/movie/{id}", tv: "https://player.vidzee.wtf/embed/tv/{id}/{s}/{e}" },
    { id: "vidlink", name: "VidLink", movie: "https://vidlink.pro/movie/{id}", tv: "https://vidlink.pro/tv/{id}/{s}/{e}" },
    { id: "vidsrc", name: "vidsrc", movie: "https://vidsrc.to/embed/movie/{id}", tv: "https://vidsrc.to/embed/tv/{id}/{s}/{e}" },
    { id: "vidsrc-xyz", name: "vidsrc.xyz", movie: "https://vidsrc.xyz/embed/movie/{id}", tv: "https://vidsrc.xyz/embed/tv/{id}/{s}/{e}" }
  ];

  var FILMS = [
    { id: 27205, title: "Inception", year: 2010, genre: "Sci-fi", rate: 8.4 },
    { id: 157336, title: "Interstellar", year: 2014, genre: "Sci-fi", rate: 8.4 },
    { id: 155, title: "The Dark Knight", year: 2008, genre: "Action", rate: 8.5 },
    { id: 603, title: "The Matrix", year: 1999, genre: "Sci-fi", rate: 8.2 },
    { id: 438631, title: "Dune", year: 2021, genre: "Sci-fi", rate: 7.8 },
    { id: 693134, title: "Dune: Part Two", year: 2024, genre: "Sci-fi", rate: 8.2 },
    { id: 872585, title: "Oppenheimer", year: 2023, genre: "Drama", rate: 8.1 },
    { id: 19995, title: "Avatar", year: 2009, genre: "Adventure", rate: 7.6 },
    { id: 299534, title: "Avengers: Endgame", year: 2019, genre: "Action", rate: 8.2 },
    { id: 634649, title: "Spider-Man: No Way Home", year: 2021, genre: "Action", rate: 8.0 },
    { id: 245891, title: "John Wick", year: 2014, genre: "Action", rate: 7.4 },
    { id: 550, title: "Fight Club", year: 1999, genre: "Drama", rate: 8.4 },
    { id: 496243, title: "Parasite", year: 2019, genre: "Thriller", rate: 8.5 },
    { id: 475557, title: "Joker", year: 2019, genre: "Drama", rate: 8.1 },
    { id: 361743, title: "Top Gun: Maverick", year: 2022, genre: "Action", rate: 8.2 },
    { id: 545611, title: "Everything Everywhere", year: 2022, genre: "Sci-fi", rate: 7.8 },
    { id: 346698, title: "Barbie", year: 2023, genre: "Comedy", rate: 7.0 },
    { id: 533535, title: "Deadpool & Wolverine", year: 2024, genre: "Action", rate: 7.6 },
    { id: 1022789, title: "Inside Out 2", year: 2024, genre: "Animation", rate: 7.6 },
    { id: 238, title: "The Godfather", year: 1972, genre: "Crime", rate: 8.7 },
    { id: 680, title: "Pulp Fiction", year: 1994, genre: "Crime", rate: 8.5 },
    { id: 808, title: "Shrek", year: 2001, genre: "Animation", rate: 7.9 },
    { id: 502356, title: "The Super Mario Bros. Movie", year: 2023, genre: "Animation", rate: 7.1 },
    { id: 402431, title: "Wicked", year: 2024, genre: "Musical", rate: 7.3 }
  ];

  var SERIES = [
    { id: 66732, title: "Stranger Things", year: 2016, genre: "Sci-fi", seasons: 4, rate: 8.6 },
    { id: 1396, title: "Breaking Bad", year: 2008, genre: "Crime", seasons: 5, rate: 9.5 },
    { id: 1399, title: "Game of Thrones", year: 2011, genre: "Fantasy", seasons: 8, rate: 9.2 },
    { id: 76479, title: "The Boys", year: 2019, genre: "Action", seasons: 4, rate: 8.4 },
    { id: 119051, title: "Wednesday", year: 2022, genre: "Mystery", seasons: 2, rate: 8.0 },
    { id: 94605, title: "Arcane", year: 2021, genre: "Animation", seasons: 2, rate: 9.0 },
    { id: 93405, title: "Squid Game", year: 2021, genre: "Thriller", seasons: 2, rate: 8.0 },
    { id: 100088, title: "The Last of Us", year: 2023, genre: "Drama", seasons: 2, rate: 8.7 },
    { id: 94997, title: "House of the Dragon", year: 2022, genre: "Fantasy", seasons: 2, rate: 8.4 },
    { id: 60625, title: "Rick and Morty", year: 2013, genre: "Animation", seasons: 7, rate: 9.1 },
    { id: 71446, title: "Money Heist", year: 2017, genre: "Thriller", seasons: 5, rate: 8.2 },
    { id: 84958, title: "Loki", year: 2021, genre: "Sci-fi", seasons: 2, rate: 8.2 }
  ];

  var ANIME = [
    { id: 95479, title: "Jujutsu Kaisen", year: 2020, genre: "Action", seasons: 2, rate: 8.7 },
    { id: 85937, title: "Demon Slayer", year: 2019, genre: "Action", seasons: 4, rate: 8.6 },
    { id: 37854, title: "One Piece", year: 1999, genre: "Adventure", seasons: 21, rate: 8.7 },
    { id: 1429, title: "Attack on Titan", year: 2013, genre: "Action", seasons: 4, rate: 9.1 },
    { id: 65930, title: "My Hero Academia", year: 2016, genre: "Action", seasons: 7, rate: 8.3 },
    { id: 115932, title: "Chainsaw Man", year: 2022, genre: "Action", seasons: 1, rate: 8.5 },
    { id: 120089, title: "Spy x Family", year: 2022, genre: "Comedy", seasons: 2, rate: 8.6 },
    { id: 31910, title: "Naruto Shippuden", year: 2007, genre: "Action", seasons: 21, rate: 8.7 },
    { id: 13916, title: "Death Note", year: 2006, genre: "Thriller", seasons: 1, rate: 8.9 },
    { id: 31911, title: "Fullmetal Alchemist: Brotherhood", year: 2009, genre: "Adventure", seasons: 1, rate: 9.1 },
    { id: 47778, title: "Tokyo Ghoul", year: 2014, genre: "Horror", seasons: 4, rate: 7.9 },
    { id: 46260, title: "Hunter x Hunter", year: 2011, genre: "Adventure", seasons: 1, rate: 9.0 },
    { id: 127532, title: "Solo Leveling", year: 2024, genre: "Action", seasons: 2, rate: 8.6 },
    { id: 115113, title: "Blue Lock", year: 2022, genre: "Sport", seasons: 2, rate: 8.2 },
    { id: 203737, title: "Oshi no Ko", year: 2023, genre: "Drama", seasons: 2, rate: 8.7 }
  ];

  function seqOptions(prefix, count) {
    var total = typeof count === "number" ? count : 8;
    var list = [];
    for (var i = 1; i <= total; i++) list.push({ value: String(i), label: prefix + i });
    return list;
  }

  function currentSource() {
    var id = "";
    try {
      id = localStorage.getItem(sourceKey) || "";
    } catch (error) {
      id = "";
    }
    for (var i = 0; i < SOURCES.length; i++) {
      if (SOURCES[i].id === id) return SOURCES[i];
    }
    return SOURCES[0];
  }

  function sourceURL(source, item, type, season, episode) {
    var template = type === "movie" ? source.movie : source.tv;
    return template
      .replace("{id}", String(item.id))
      .replace("{s}", String(season || 1))
      .replace("{e}", String(episode || 1));
  }

  function playTitle(player, item, type, source, season, episode) {
    var url = sourceURL(source, item, type, season, episode);
    var frame = player.querySelector(".gp-player-frame");
    var label = player.querySelector(".gp-player-label");
    var open = player.querySelector("[data-open-source]");
    if (frame) frame.src = url;
    if (label) label.textContent = item.title + (type === "tv" ? " · S" + (season || 1) + " E" + (episode || 1) : "") + " · " + source.name;
    if (open) {
      open.onclick = function () {
        openInBrowser(url);
      };
    }
    player.classList.add("is-open");
  }

  function playerBox(caption) {
    var box = h("section", "gp-player");
    var bar = h("div", "gp-player-bar");
    bar.appendChild(h("span", "gp-player-label", caption || "Pick something to play"));
    bar.appendChild(button("Open in Firefox", "is-ghost", null)).setAttribute("data-open-source", "1");
    bar.lastChild.onclick = function () {
      var frame = box.querySelector(".gp-player-frame");
      if (frame && frame.src) openInBrowser(frame.src);
    };
    box.appendChild(bar);
    var frame = document.createElement("iframe");
    frame.className = "gp-player-frame";
    frame.setAttribute("allowfullscreen", "");
    frame.setAttribute("allow", "fullscreen; autoplay; encrypted-media; picture-in-picture");
    frame.setAttribute("referrerpolicy", "origin");
    frame.setAttribute("loading", "lazy");
    box.appendChild(frame);
    return box;
  }

  function card(item, type, onPlay) {
    var node = h("button", "gp-card");
    node.type = "button";
    var art = h("span", "gp-card-art");
    var hue = (Number(item.id) || 1) % 360;
    art.style.background = "linear-gradient(140deg, hsl(" + hue + " 62% 34%), hsl(" + ((hue + 48) % 360) + " 54% 14%))";
    art.appendChild(h("span", "gp-card-rate", item.rate ? "★ " + item.rate : "HD"));
    art.appendChild(h("span", "gp-card-initial", String(item.title || "?").charAt(0)));
    node.appendChild(art);
    var meta = h("span", "gp-card-body");
    meta.appendChild(h("b", null, item.title));
    meta.appendChild(h("span", "gp-card-meta", [item.year, item.genre, type === "tv" ? item.seasons + (item.seasons === 1 ? " season" : " seasons") : "Film"].filter(Boolean).join(" · ")));
    node.appendChild(meta);
    node.title = item.title;
    node.addEventListener("click", function () {
      onPlay(item);
    });
    return node;
  }

  function catalogue(app, options) {
    var root = h("div", "gp-app gp-app--" + app.module);
    var header = head(options.title, options.note);
    root.appendChild(header.el);

    var source = currentSource();
    var select = picker(SOURCES.map(function (entry) {
      return { value: entry.id, label: entry.name };
    }), source.id, function (value) {
      try {
        localStorage.setItem(sourceKey, value);
      } catch (error) {
        /* private mode */
      }
      for (var i = 0; i < SOURCES.length; i++) {
        if (SOURCES[i].id === value) source = SOURCES[i];
      }
      if (options.onSource) options.onSource(source);
    });
    var search = field(options.searchHint || "Search a title, or paste a TMDB id", "");
    header.actions.appendChild(search);
    header.actions.appendChild(select);

    var content = body("gp-app--catalogue");
    root.appendChild(content);

    var player = playerBox(options.playerCaption);
    content.appendChild(player);

    var season = 1;
    var episode = 1;
    var seasonal = null;
    if (options.type === "tv") {
      seasonal = h("div", "gp-eps");
      seasonal.appendChild(h("span", "gp-eps-label", "Season"));
      seasonal.appendChild(picker(seqOptions("S", options.seasons || 8), 1, function (value) {
        season = Number(value) || 1;
        if (options.active) playTitle(player, options.active, "tv", source, season, episode);
      }));
      seasonal.appendChild(h("span", "gp-eps-label", "Episode"));
      seasonal.appendChild(picker(seqOptions("E", 24), 1, function (value) {
        episode = Number(value) || 1;
        if (options.active) playTitle(player, options.active, "tv", source, season, episode);
      }));
      header.actions.insertBefore(seasonal, select);
    }

    function play(item) {
      options.active = item;
      playTitle(player, item, options.type, source, season, episode);
      if (item.seasons) {
        var seasonSelect = seasonal && seasonal.querySelectorAll("select")[0];
        if (seasonSelect) {
          seasonSelect.textContent = "";
          for (var s = 1; s <= item.seasons; s++) {
            var option = document.createElement("option");
            option.value = String(s);
            option.textContent = "Season " + s;
            seasonSelect.appendChild(option);
          }
          seasonSelect.value = "1";
        }
      }
      player.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    var rows = options.rows || [];
    function render(filter) {
      content.textContent = "";
      content.appendChild(player);
      var query = String(filter || "").trim().toLowerCase();
      if (/^\d+$/.test(query)) {
        var byId = { id: Number(query), title: "TMDB #" + query, year: "", genre: "opened by id" };
        var idRow = h("section", "gp-shelf");
        idRow.appendChild(h("h3", null, "Open by id"));
        var idGrid = grid();
        idGrid.appendChild(card(byId, options.type, play));
        idRow.appendChild(idGrid);
        content.appendChild(idRow);
      }
      rows.forEach(function (row) {
        var items = row.items.filter(function (item) {
          if (!query || /^\d+$/.test(query)) return true;
          return (item.title + " " + item.genre + " " + item.year).toLowerCase().indexOf(query) !== -1;
        });
        if (!items.length) return;
        var section = h("section", "gp-shelf");
        section.appendChild(h("h3", null, row.title));
        var list = grid();
        items.forEach(function (item) {
          list.appendChild(card(item, options.type, play));
        });
        section.appendChild(list);
        content.appendChild(section);
      });
      if (!content.querySelector(".gp-shelf")) {
        content.appendChild(h("p", "gp-empty", "Nothing matches “" + filter + "”."));
      }
    }

    search.addEventListener("input", function () {
      render(search.value);
    });
    render("");
    return root;
  }

  var modules = {};

  /* Every Grove app is a complete HTML document under pages/. The window does
     not build any of their UI: it frames the page, and the page owns itself. */

  function pageApp(app, file, intro) {
    var root = h("div", "gp-app gp-app--page");
    var frame = document.createElement("iframe");
    frame.className = "gp-page-frame";
    frame.setAttribute("title", (app && app.title) || "App");
    frame.setAttribute("allow", "autoplay; fullscreen; encrypted-media; clipboard-write");
    frame.setAttribute("allowfullscreen", "");
    frame.src = file;
    root.appendChild(frame);

    /* The intro plays over the page, which loads underneath, and goes away on
       its own end, a click, or a failed decode. */
    var hold = null;
    var video = null;
    var timer = 0;
    if (intro) {
      hold = h("div", "gp-intro");
      video = document.createElement("video");
      video.className = "gp-intro-video";
      video.setAttribute("playsinline", "");
      video.setAttribute("preload", "auto");
      video.src = intro;
      hold.appendChild(video);
      root.appendChild(hold);
      var done = false;
      var finish = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          video.pause();
        } catch (error) {
          /* nothing to pause */
        }
        if (!hold) return;
        hold.classList.add("is-out");
        setTimeout(function () {
          if (hold && hold.parentNode) hold.parentNode.removeChild(hold);
        }, 380);
      };
      timer = setTimeout(finish, 12000);
      video.addEventListener("ended", finish);
      video.addEventListener("error", finish);
      hold.addEventListener("click", finish);
      var attempt = video.play();
      if (attempt && typeof attempt.catch === "function") {
        attempt.catch(function () {
          video.muted = true;
          var retry = video.play();
          if (retry && typeof retry.catch === "function") retry.catch(finish);
        });
      }
    }

    root.__stop = function () {
      clearTimeout(timer);
      try {
        if (video) video.pause();
      } catch (error) {
        /* nothing to pause */
      }
      frame.src = "about:blank";
    };
    return root;
  }

  /* pages/apps.json drives these apps through the generic "page" module, so
     the intro is chosen from the file the window will load. */
  var PAGE_INTROS = {
    "pages/grove/modules/movies/index.html": "assets/video/movies-intro.mp4",
    "pages/grove/modules/anime/index.html": "assets/video/anime-intro.mp4"
  };

  modules.page = {
    build: function (app) {
      var file = (app && app.page) || "pages/grove/modules/movies/index.html";
      return pageApp(app, file, PAGE_INTROS[file] || "");
    }
  };

  /* A site in a window: an apps.json entry with "module": "web" and a "url".
     With "proxy": true the page is loaded by pages/frame.html, which fetches it
     with the desktop's own Scramjet + Wisp engine, so a site that refuses to be
     framed (or is not meant to be) still opens here. Without it the site is
     framed directly, which is what a site that allows framing prefers. */
  modules.web = {
    build: function (app) {
      var root = h("div", "gp-app gp-web");
      var url = app && app.url ? String(app.url) : "";
      if (!url) {
        root.appendChild(h("p", "gp-empty", "This app has no address in apps.json."));
        return root;
      }
      var frame = document.createElement("iframe");
      frame.className = "gp-web-frame";
      frame.setAttribute("allow", "autoplay; fullscreen; encrypted-media; clipboard-write; gamepad; microphone; camera; picture-in-picture");
      frame.setAttribute("allowfullscreen", "");
      frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      frame.src = app.proxy ? "pages/frame.html?url=" + encodeURIComponent(url) : url;
      root.appendChild(frame);
      root.__stop = function () {
        frame.src = "about:blank";
      };
      return root;
    }
  };

  modules.movies = {
    build: function (app) {
      return pageApp(app, "pages/grove/modules/movies/index.html", "assets/video/movies-intro.mp4");
    }
  };

  modules.anime = {
    build: function (app) {
      return pageApp(app, "pages/grove/modules/anime/index.html", "assets/video/anime-intro.mp4");
    }
  };

  /* ---------------------------------------------------------------------
     YouTube
     --------------------------------------------------------------------- */

  function videoID(input) {
    var text = String(input || "").trim();
    if (!text) return "";
    if (/^[A-Za-z0-9_-]{11}$/.test(text)) return text;
    var match = text.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
    return match ? match[1] : "";
  }

  modules.youtube = {
    build: function () {
      var root = h("div", "gp-app gp-app--youtube");
      var header = head("YouTube", "Paste a link or an id, or search in the proxied browser.");
      var search = field("Search YouTube", "");
      header.actions.appendChild(search);
      header.actions.appendChild(button("Search", "is-primary", function () {
        var query = search.value.trim();
        if (!query) return;
        openInBrowser("https://www.youtube.com/results?search_query=" + encodeURIComponent(query));
      }));
      root.appendChild(header.el);

      var content = body();
      var player = h("section", "gp-player is-open");
      var bar = h("div", "gp-player-bar");
      bar.appendChild(h("span", "gp-player-label", "Nothing loaded"));
      var openButton = button("Open in Firefox", "is-ghost", function () {
        var frame = player.querySelector("iframe");
        if (frame && frame.src) openInBrowser(frame.src.replace("/embed/", "/watch?v="));
      });
      bar.appendChild(openButton);
      player.appendChild(bar);
      var frame = document.createElement("iframe");
      frame.className = "gp-player-frame";
      frame.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen");
      frame.setAttribute("allowfullscreen", "");
      frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      player.appendChild(frame);
      content.appendChild(player);

      function load(id, label) {
        if (!id) {
          bar.firstChild.textContent = "That does not look like a video id.";
          return;
        }
        frame.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
        bar.firstChild.textContent = label || "youtube.com/watch?v=" + id;
      }

      var form = h("form", "gp-app-form");
      var input = field("https://www.youtube.com/watch?v=…", "");
      var go = h("button", "gp-app-btn is-primary", "Play");
      go.type = "submit";
      form.appendChild(input);
      form.appendChild(go);
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        load(videoID(input.value), input.value.trim());
      });
      content.appendChild(form);

      var row = h("section", "gp-shelf");
      row.appendChild(h("h3", null, "Jump to"));
      var shortcuts = h("div", "gp-shortcuts");
      [
        { label: "Home", url: "https://www.youtube.com/" },
        { label: "Subscriptions", url: "https://www.youtube.com/feed/subscriptions" },
        { label: "Trending", url: "https://www.youtube.com/feed/trending" },
        { label: "Music", url: "https://music.youtube.com/" },
        { label: "Live", url: "https://www.youtube.com/results?search_query=live" }
      ].forEach(function (entry) {
        shortcuts.appendChild(button(entry.label, "", function () {
          openInBrowser(entry.url);
        }));
      });
      row.appendChild(shortcuts);
      content.appendChild(row);
      root.appendChild(content);
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     Music
     --------------------------------------------------------------------- */

  var SAMPLES = [
    { name: "SoundHelix · Song 1", artist: "SoundHelix", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3" },
    { name: "SoundHelix · Song 2", artist: "SoundHelix", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3" },
    { name: "SoundHelix · Song 3", artist: "SoundHelix", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3" },
    { name: "SoundHelix · Song 8", artist: "SoundHelix", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-8.mp3" }
  ];

  modules.music = {
    build: function () {
      var saved = read(musicKey, null);
      var playlist = saved && Array.isArray(saved.list) && saved.list.length ? saved.list : SAMPLES.slice(0);
      var index = saved && typeof saved.index === "number" ? saved.index : 0;
      var volume = saved && typeof saved.volume === "number" ? saved.volume : 0.7;
      var repeat = saved && saved.repeat ? true : false;

      var root = h("div", "gp-app gp-app--music");
      var header = head("Music", "Your playlist, kept in this browser.");
      header.actions.appendChild(button("Add track", "", function () {
        var url = window.prompt("Direct audio link (mp3, ogg, m4a):", "");
        if (!url) return;
        var name = window.prompt("Track name:", url.split("/").pop() || "Track") || "Track";
        playlist.push({ name: name, artist: "Added", url: url.trim() });
        persist();
        renderList();
      }));
      root.appendChild(header.el);

      var content = body("gp-app--music");
      var now = h("div", "gp-now");
      var art = h("div", "gp-now-art", "♪");
      var info = h("div", "gp-now-info");
      var title = h("b", null, "Nothing playing");
      var artist = h("span", null, "");
      info.appendChild(title);
      info.appendChild(artist);
      now.appendChild(art);
      now.appendChild(info);
      content.appendChild(now);

      var audio = document.createElement("audio");
      audio.preload = "metadata";
      audio.crossOrigin = "anonymous";
      content.appendChild(audio);

      var controls = h("div", "gp-controls");
      var prev = glyphButton("prev", "Previous", "", function () {
        step(-1);
      });
      var play = glyphButton("play", "Play", "is-round", function () {
        toggle();
      });
      var next = glyphButton("next", "Next", "", function () {
        step(1);
      });
      var repeatBtn = glyphButton("repeat", "Repeat one", "", function () {
        repeat = !repeat;
        repeatBtn.classList.toggle("is-on", repeat);
        persist();
      });
      repeatBtn.classList.toggle("is-on", repeat);
      controls.appendChild(prev);
      controls.appendChild(play);
      controls.appendChild(next);
      controls.appendChild(repeatBtn);

      var volumeWrap = h("div", "gp-volume");
      var volumeIcon = h("span", "gp-volume-icon");
      volumeIcon.appendChild(svgPath(ICONS.volume));
      volumeWrap.appendChild(volumeIcon);
      var range = document.createElement("input");
      range.type = "range";
      range.min = "0";
      range.max = "100";
      range.value = String(Math.round(volume * 100));
      range.className = "gp-range";
      range.addEventListener("input", function () {
        volume = Number(range.value) / 100;
        audio.volume = volume;
        persist();
      });
      volumeWrap.appendChild(range);
      controls.appendChild(volumeWrap);
      content.appendChild(controls);

      var list = h("div", "gp-tracklist");
      content.appendChild(list);

      function persist() {
        write(musicKey, { list: playlist, index: index, volume: volume, repeat: repeat });
      }

      function load(autoplay) {
        var track = playlist[index];
        if (!track) return;
        audio.src = track.url;
        audio.volume = volume;
        title.textContent = track.name;
        artist.textContent = track.artist || "";
        art.textContent = String(track.name || "♪").charAt(0).toUpperCase();
        setGlyph(play, autoplay ? "pause" : "play");
        if (autoplay) {
          audio.play().catch(function () {
            setGlyph(play, "pause");
          });
        }
        renderList();
      }

      function toggle() {
        if (!audio.src) {
          load(true);
          return;
        }
        if (audio.paused) {
          audio.play().then(function () {
            setGlyph(play, "pause");
          }).catch(function () {
            setGlyph(play, "pause");
          });
        } else {
          audio.pause();
          setGlyph(play, "pause");
        }
      }

      function step(delta) {
        if (!playlist.length) return;
        index = (index + delta + playlist.length) % playlist.length;
        persist();
        load(true);
      }

      audio.addEventListener("ended", function () {
        if (repeat) {
          audio.currentTime = 0;
          audio.play().catch(function () {});
          return;
        }
        step(1);
      });
      audio.addEventListener("pause", function () {
        setGlyph(play, "pause");
      });
      audio.addEventListener("play", function () {
        setGlyph(play, "pause");
      });

      function renderList() {
        list.textContent = "";
        playlist.forEach(function (track, i) {
          var row = h("button", "gp-track" + (i === index ? " is-active" : ""));
          row.type = "button";
          row.appendChild(h("span", "gp-track-index", i === index ? "▶" : String(i + 1)));
          var text = h("span", "gp-track-text");
          text.appendChild(h("b", null, track.name));
          text.appendChild(h("span", null, track.artist || ""));
          row.appendChild(text);
          row.appendChild(h("span", "gp-track-time", "audio"));
          row.addEventListener("click", function () {
            index = i;
            persist();
            load(true);
          });
          var remove = iconButton("×", "Remove from playlist", "gp-track-remove");
          remove.addEventListener("click", function (event) {
            event.stopPropagation();
            playlist.splice(i, 1);
            if (index >= playlist.length) index = 0;
            persist();
            kill();
            renderList();
          });
          row.appendChild(remove);
          list.appendChild(row);
        });
        if (!playlist.length) list.appendChild(h("p", "gp-empty", "The playlist is empty. Add a track or reload the window."));
      }

      function kill() {
        audio.pause();
        audio.removeAttribute("src");
      }

      root.addEventListener("gp:close", function () {
        audio.pause();
      });

      root.appendChild(content);
      renderList();
      if (playlist[index]) load(false);
      root.__stop = function () {
        audio.pause();
      };
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     AI
     --------------------------------------------------------------------- */

  var AI_MODELS = [
    { value: "gpt-4o-mini", label: "gpt-4o-mini" },
    { value: "gpt-4.1-mini", label: "gpt-4.1-mini" },
    { value: "gpt-4o", label: "gpt-4o" },
    { value: "o4-mini", label: "o4-mini" },
    { value: "llama-3.3-70b", label: "llama-3.3-70b" },
    { value: "custom", label: "Custom model…" }
  ];

  modules.ai = {
    build: function () {
      var saved = read(aiKey, {}) || {};
      var settings = {
        endpoint: saved.endpoint || "https://api.openai.com/v1",
        key: saved.key || "",
        model: saved.model || "gpt-4o-mini"
      };
      var log = Array.isArray(saved.log) ? saved.log.slice(-40) : [];
      var busy = false;

      var root = h("div", "gp-app gp-app--ai");
      var header = head("AI", "Your key, your endpoint, this browser only.");
      var model = picker(AI_MODELS, settings.model, function (value) {
        if (value === "custom") {
          var custom = window.prompt("Model id:", settings.model === "custom" ? "" : settings.model);
          if (!custom) return;
          settings.model = custom.trim();
        } else {
          settings.model = value;
        }
        persist();
      });
      model.title = "Model";
      header.actions.appendChild(model);
      header.actions.appendChild(button("Settings", "is-ghost", function () {
        panel.hidden = !panel.hidden;
      }));
      root.appendChild(header.el);

      var panel = h("div", "gp-ai-settings");
      panel.hidden = true;
      var endField = field("https://api.openai.com/v1", settings.endpoint);
      var keyField = field("API key (never leaves this browser)", settings.key);
      keyField.type = "password";
      panel.appendChild(h("label", "gp-app-label", "Endpoint"));
      panel.appendChild(endField);
      panel.appendChild(h("label", "gp-app-label", "Key"));
      panel.appendChild(keyField);
      panel.appendChild(button("Save", "is-primary", function () {
        settings.endpoint = endField.value.trim() || "https://api.openai.com/v1";
        settings.key = keyField.value.trim();
        persist();
        status.textContent = settings.key ? "Saved. Ask something." : "Saved, but there is no key yet.";
      }));
      panel.appendChild(h("p", "gp-hint", "The key is stored in localStorage on this device and sent only to the endpoint above. Use a key you can revoke."));
      root.appendChild(panel);

      var content = body("gp-app--chat");
      var logBox = h("div", "gp-chat-log");
      content.appendChild(logBox);
      var status = h("p", "gp-hint", settings.key ? "" : "Add an endpoint and key in the gear menu to start.");
      content.appendChild(status);

      var form = h("form", "gp-chat-form");
      var input = h("textarea", "gp-chat-input");
      input.rows = 2;
      input.placeholder = "Ask anything… (Enter to send, Shift+Enter for a new line)";
      var send = h("button", "gp-app-btn is-primary", "Send");
      send.type = "submit";
      form.appendChild(input);
      form.appendChild(send);
      content.appendChild(form);
      root.appendChild(content);

      function persist() {
        write(aiKey, { endpoint: settings.endpoint, key: settings.key, model: settings.model, log: log.slice(-40) });
      }

      function bubble(role, text) {
        var row = h("div", "gp-msg " + (role === "user" ? "is-user" : "is-bot"));
        var name = h("span", "gp-msg-name", role === "user" ? "You" : "AI");
        var bodyNode = h("div", "gp-msg-text", text);
        row.appendChild(name);
        row.appendChild(bodyNode);
        logBox.appendChild(row);
        logBox.scrollTop = logBox.scrollHeight;
        return bodyNode;
      }

      log.forEach(function (entry) {
        bubble(entry.role, entry.text);
      });

      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          if (form.requestSubmit) form.requestSubmit();
          else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
        }
      });

      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var text = input.value.trim();
        if (!text || busy) return;
        if (!settings.key) {
          status.textContent = "No key yet. Open the gear menu and add one. This app never invents an answer.";
          panel.hidden = false;
          return;
        }
        input.value = "";
        bubble("user", text);
        log.push({ role: "user", text: text });
        persist();
        var reply = bubble("assistant", "…");
        busy = true;
        status.textContent = "Thinking…";

        var messages = log.filter(function (entry) {
          return entry && entry.text && entry.role;
        }).slice(-12).map(function (entry) {
          return { role: entry.role === "user" ? "user" : "assistant", content: entry.text };
        });
        if (!messages.length || messages[messages.length - 1].content !== text) {
          messages.push({ role: "user", content: text });
        }

        fetch(settings.endpoint.replace(/\/+$/, "") + "/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + settings.key
          },
          body: JSON.stringify({
            model: settings.model,
            messages: messages,
            temperature: 0.7
          })
        }).then(function (response) {
          return response.text().then(function (raw) {
            var data = null;
            try {
              data = raw ? JSON.parse(raw) : null;
            } catch (error) {
              data = null;
            }
            if (!response.ok) {
              var message = data && (data.error && data.error.message || data.message) || ("HTTP " + response.status);
              throw new Error(message);
            }
            var answer = data && data.choices && data.choices[0] && data.choices[0].message
              ? data.choices[0].message.content
              : "";
            if (!answer) throw new Error("The endpoint returned no text.");
            reply.textContent = answer;
            log.push({ role: "assistant", text: answer });
            persist();
            status.textContent = settings.model;
          });
        }).catch(function (error) {
          reply.textContent = "Request failed: " + (error && error.message ? error.message : error);
          status.textContent = "Check the endpoint, the key and the model.";
        }).then(function () {
          busy = false;
          logBox.scrollTop = logBox.scrollHeight;
        });
      });

      status.textContent = settings.key ? settings.model : "Add an endpoint and key in the gear menu to start.";
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     Code
     --------------------------------------------------------------------- */

  var CODE_DEFAULT = {
    html: "<main>\n  <h1>Hello from Game Paradise</h1>\n  <p>Edit the three panes, then press Run.</p>\n  <button id=\"go\">Click me</button>\n</main>",
    css: "body{font-family:system-ui;background:#0d1017;color:#e7eaf0;display:grid;place-items:center;height:100vh;margin:0}\nmain{text-align:center}\nbutton{padding:8px 14px;border-radius:8px;border:0;background:#ff6a00;color:#111;font-weight:600}",
    js: "document.getElementById('go').addEventListener('click', () => {\n  alert('It works.');\n});"
  };

  modules.code = {
    build: function () {
      var saved = read(codeKey, null) || {};
      var code = {
        html: typeof saved.html === "string" ? saved.html : CODE_DEFAULT.html,
        css: typeof saved.css === "string" ? saved.css : CODE_DEFAULT.css,
        js: typeof saved.js === "string" ? saved.js : CODE_DEFAULT.js
      };
      var active = "html";

      var root = h("div", "gp-app gp-app--code");
      var header = head("Code", "HTML, CSS and JavaScript with a live preview.");
      header.actions.appendChild(button("Reset", "", function () {
        code = { html: CODE_DEFAULT.html, css: CODE_DEFAULT.css, js: CODE_DEFAULT.js };
        panes.html.value = code.html;
        panes.css.value = code.css;
        panes.js.value = code.js;
        run();
        save();
      }));
      header.actions.appendChild(button("Run", "is-primary", run));
      root.appendChild(header.el);

      var content = body("gp-app--code");
      var tabs = h("div", "gp-code-tabs");
      var paneWrap = h("div", "gp-code-panes");
      var panes = {};
      ["html", "css", "js"].forEach(function (name) {
        var tab = button(name.toUpperCase(), "gp-code-tab" + (name === active ? " is-active" : ""), function () {
          active = name;
          Object.keys(panes).forEach(function (key) {
            panes[key].hidden = key !== name;
          });
          var all = tabs.querySelectorAll(".gp-code-tab");
          for (var i = 0; i < all.length; i++) all[i].classList.toggle("is-active", all[i] === tab);
        });
        tabs.appendChild(tab);
        var area = document.createElement("textarea");
        area.className = "gp-code-pane";
        area.spellcheck = false;
        area.value = code[name];
        area.setAttribute("aria-label", name.toUpperCase());
        area.hidden = name !== active;
        area.addEventListener("input", function () {
          code[name] = area.value;
          save();
        });
        area.addEventListener("keydown", function (event) {
          if (event.key === "Tab") {
            event.preventDefault();
            var start = area.selectionStart;
            area.value = area.value.slice(0, start) + "  " + area.value.slice(area.selectionEnd);
            area.selectionStart = area.selectionEnd = start + 2;
            code[name] = area.value;
            save();
          }
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            run();
          }
        });
        panes[name] = area;
        paneWrap.appendChild(area);
      });
      content.appendChild(tabs);
      content.appendChild(paneWrap);

      var previewBar = h("div", "gp-code-bar");
      previewBar.appendChild(h("span", null, "Preview"));
      previewBar.appendChild(button("Open in a new window", "is-ghost", function () {
        var blob = new Blob([documentHTML()], { type: "text/html" });
        window.open(URL.createObjectURL(blob), "_blank");
      }));
      previewBar.appendChild(button("Download .html", "is-ghost", function () {
        var blob = new Blob([documentHTML()], { type: "text/html" });
        var link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "snippet.html";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () {
          URL.revokeObjectURL(link.href);
        }, 1500);
      }));
      content.appendChild(previewBar);
      var frame = document.createElement("iframe");
      frame.className = "gp-code-frame";
      frame.setAttribute("sandbox", "allow-scripts allow-modals allow-forms allow-popups");
      content.appendChild(frame);
      root.appendChild(content);

      function documentHTML() {
        return "<!doctype html><html><head><meta charset=\"utf-8\"><style>" + code.css + "</style></head><body>" + code.html + "<script>" + code.js + "<\/script></body></html>";
      }

      function run() {
        frame.srcdoc = documentHTML();
      }

      function save() {
        write(codeKey, code);
      }

      run();
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     Terminal
     --------------------------------------------------------------------- */

  function loadFS() {
    var tree = read(fsKey, null);
    if (!tree || typeof tree !== "object") {
      tree = {
        "readme.txt": "Welcome to the Game Paradise terminal.\nType help for the command list.",
        "notes/todo.txt": "pin a game to the bar\nopen taskmanager\n"
      };
    }
    return tree;
  }

  modules.terminal = {
    build: function () {
      var tree = loadFS();
      var cwd = "";
      var history = [];
      var historyAt = -1;

      var root = h("div", "gp-app gp-app--terminal");
      var header = head("Terminal", "Type help. Tab completes; ↑ and ↓ walk the history.");
      header.actions.appendChild(button("Clear", "", function () {
        out.textContent = "";
      }));
      root.appendChild(header.el);

      var content = body("gp-app--terminal");
      var out = h("div", "gp-term-out");
      content.appendChild(out);

      var form = h("form", "gp-term-form");
      var prompt = h("span", "gp-term-prompt", "gp " + cwd + " $");
      var input = field("", "");
      input.className = "gp-term-input";
      form.appendChild(prompt);
      form.appendChild(input);
      content.appendChild(form);
      root.appendChild(content);

      function line(text, className) {
        out.appendChild(h("pre", "gp-term-line" + (className ? " " + className : ""), text));
        out.scrollTop = out.scrollHeight;
      }

      function path(name) {
        return cwd ? cwd + "/" + name : name;
      }

      function norm(target) {
        if (!target || target === ".") return cwd;
        var base = target.charAt(0) === "/" ? "" : cwd;
        var parts = (base ? base.split("/") : []).concat(target.split("/"));
        var stack = [];
        parts.forEach(function (part) {
          if (!part || part === ".") return;
          if (part === "..") stack.pop();
          else stack.push(part);
        });
        return stack.join("/");
      }

      var commands = {
        help: function () {
          line("Commands");
          line("  help                 this list");
          line("  ls [dir]             list files");
          line("  cd <dir>             change directory (.. to go up)");
          line("  pwd                  where you are");
          line("  cat <file>           print a file");
          line("  write <file> <text>  create or replace a file");
          line("  rm <file>            delete a file");
          line("  open <app>           open an app  (open list)");
          line("  play <game>          start a Steam game by name");
          line("  pin <app|game> bar|desktop");
          line("  apps                 list every app id");
          line("  kill <window>        end a window");
          line("  theme <#hex>         set the accent colour");
          line("  bar on|off           pin the bar open or auto-hide");
          line("  clear                clear the screen");
          line("  date, whoami, neofetch");
        },
        ls: function (args) {
          var dir = norm(args[0] || "");
          var prefix = dir ? dir + "/" : "";
          var names = {};
          Object.keys(tree).forEach(function (key) {
            if (key.indexOf(prefix) !== 0) return;
            var rest = key.slice(prefix.length);
            var head = rest.split("/")[0];
            names[head] = rest.indexOf("/") === -1 ? "file" : "dir";
          });
          var entries = Object.keys(names).sort();
          if (!entries.length) {
            line("(empty)", "is-dim");
            return;
          }
          entries.forEach(function (name) {
            line((names[name] === "dir" ? "  " : "  ") + name + (names[name] === "dir" ? "/" : ""), names[name] === "dir" ? "is-dir" : "");
          });
        },
        cd: function (args) {
          var next = norm(args[0] || "");
          var prefix = next ? next + "/" : "";
          var exists = next === "" || Object.keys(tree).some(function (key) {
            return key.indexOf(prefix) === 0;
          });
          if (!exists) {
            line("cd: no such directory: " + next, "is-bad");
            return;
          }
          cwd = next;
          prompt.textContent = "gp " + cwd + " $";
        },
        pwd: function () {
          line("/" + cwd);
        },
        cat: function (args) {
          var key = norm(args[0] || "");
          if (!(key in tree)) {
            line("cat: no such file: " + (args[0] || ""), "is-bad");
            return;
          }
          line(tree[key]);
        },
        write: function (args, raw) {
          var name = args[0];
          if (!name) {
            line("write: give a file name", "is-bad");
            return;
          }
          var text = raw.slice(raw.indexOf(name) + name.length).replace(/^\s+/, "");
          tree[norm(name)] = text;
          write(fsKey, tree);
          line("wrote " + norm(name) + " (" + text.length + " chars)");
        },
        rm: function (args) {
          var key = norm(args[0] || "");
          if (!(key in tree)) {
            line("rm: no such file: " + (args[0] || ""), "is-bad");
            return;
          }
          delete tree[key];
          write(fsKey, tree);
          line("removed " + key);
        },
        open: function (args) {
          var id = args[0];
          var api = shell();
          if (!id || id === "list") {
            line("Apps: " + ((api && api.apps) ? api.apps().join(", ") : "desktop not ready"), "is-dim");
            return;
          }
          if (api && api.open(id)) line("opening " + id);
          else line("open: unknown app " + id, "is-bad");
        },
        apps: function () {
          var api = shell();
          line((api && api.apps ? api.apps() : []).join(" "));
        },
        play: function (args) {
          var name = args.join(" ");
          var api = shell();
          if (!name) {
            line("play: give a game name", "is-bad");
            return;
          }
          if (api && api.play) {
            var played = api.play(name);
            line(played ? "starting " + name : "play: no game called " + name, played ? "" : "is-bad");
          } else {
            line("play: the shell is not ready", "is-bad");
          }
        },
        pin: function (args) {
          var api = shell();
          var id = args[0];
          var where = args[1] === "desktop" ? "desktop" : "bar";
          if (!api || !api.pinApp) {
            line("pin: the shell is not ready", "is-bad");
            return;
          }
          line(api.pinApp(id, where) ? "pinned " + id + " to the " + where : "pin: unknown app " + id, "is-bad");
        },
        kill: function (args) {
          var api = shell();
          if (!args[0] || !api || !api.endApp) {
            line("kill: give a window id (see the Task Manager)", "is-bad");
            return;
          }
          line(api.endApp(args[0]) ? "ended " + args[0] : "kill: no window " + args[0], "is-bad");
        },
        theme: function (args) {
          var value = args[0] || "";
          if (!/^#[0-9a-f]{6}$/i.test(value)) {
            line("theme: use a hex colour like #ff6a00", "is-bad");
            return;
          }
          try {
            localStorage.setItem("gp.os.terminal.accent", value);
            document.documentElement.style.setProperty("--accent", value);
          } catch (error) {
            /* ignore */
          }
          line("accent set to " + value);
        },
        bar: function (args) {
          var api = shell();
          if (!api || !api.bar) {
            line("bar: the shell is not ready", "is-bad");
            return;
          }
          if (args[0] === "off") {
            api.bar(false);
            line("the bar auto-hides again");
          } else {
            api.bar(true);
            line("the bar stays on screen");
          }
        },
        clear: function () {
          out.textContent = "";
        },
        date: function () {
          line(new Date().toString());
        },
        whoami: function () {
          var name = "guest";
          try {
            name = localStorage.getItem("gp-chat-name") || "guest";
          } catch (error) {
            name = "guest";
          }
          line(name);
        },
        neofetch: function () {
          var api = shell();
          var info = api && api.info ? api.info() : {};
          line("      ▄▄▄▄      Game Paradise " + (info.version || ""));
          line("    ▄█████▄    windows: " + (info.windows || 0));
          line("   ██  ██  ██   apps: " + (info.apps || 0));
          line("   ██▄▄██▄▄██   storage: " + (info.storage || "?"));
          line("     ▀████▀     isolated: " + (info.isolated || "?"));
        }
      };

      input.addEventListener("keydown", function (event) {
        if (event.key === "ArrowUp") {
          if (!history.length) return;
          event.preventDefault();
          historyAt = historyAt <= 0 ? history.length - 1 : historyAt - 1;
          input.value = history[historyAt] || "";
        } else if (event.key === "ArrowDown") {
          if (!history.length) return;
          event.preventDefault();
          historyAt = historyAt >= history.length - 1 ? history.length : historyAt + 1;
          input.value = history[historyAt] || "";
        } else if (event.key === "Tab") {
          var value = input.value;
          var match = value.match(/^(open|pin|kill)\s+(\S*)$/);
          if (!match) return;
          event.preventDefault();
          var api = shell();
          var ids = api && api.apps ? api.apps() : [];
          var hit = ids.filter(function (id) {
            return id.indexOf(match[2]) === 0;
          })[0];
          if (hit) input.value = match[1] + " " + hit + " ";
        }
      });

      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var raw = input.value.trim();
        if (!raw) return;
        line("gp " + cwd + " $ " + raw, "is-cmd");
        history.push(raw);
        historyAt = history.length;
        input.value = "";
        var parts = raw.split(/\s+/);
        var name = parts[0].toLowerCase();
        var args = parts.slice(1);
        if (commands[name]) {
          try {
            commands[name](args, raw);
          } catch (error) {
            line(String(error && error.message || error), "is-bad");
          }
        } else {
          line(name + ": command not found. Type help.", "is-bad");
        }
      });

      line("Game Paradise terminal. Type help.", "is-dim");
      setTimeout(function () {
        input.focus();
      }, 60);
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     Store
     --------------------------------------------------------------------- */

  modules.store = {
    build: function () {
      var api = shell();
      var all = api && api.apps ? api.apps() : [];
      var list = api && api.manifest ? (api.manifest().apps || []) : [];
      var installed = read(installedKey, null);
      if (!installed || typeof installed !== "object") {
        installed = {};
        all.forEach(function (id) {
          installed[id] = true;
        });
      }

      var root = h("div", "gp-app gp-app--store");
      var header = head("Store", "Everything in the system. Switch an app off to hide it.");
      var categories = ["All"];
      list.forEach(function (app) {
        if (app.category && categories.indexOf(app.category) === -1) categories.push(app.category);
      });
      var category = picker(categories, "All", function (value) {
        render(value, filter.value);
      });
      var filter = field("Search apps", "");
      header.actions.appendChild(filter);
      header.actions.appendChild(category);
      root.appendChild(header.el);

      var content = body();
      content.appendChild(h("p", "gp-hint", "Pinned apps live on the bar; installed apps also appear in the launcher and on the desktop where apps.json says so."));
      var listBox = h("div", "gp-store-grid");
      content.appendChild(listBox);
      root.appendChild(content);

      filter.addEventListener("input", function () {
        render(category.value, filter.value);
      });

      function rowsFor(cat, query) {
        var q = String(query || "").toLowerCase();
        return list.filter(function (app) {
          if (app.kind === "action" && app.id === "links") return true;
          if (cat !== "All" && app.category !== cat) return false;
          if (!q) return true;
          return (app.title + " " + app.description + " " + app.id).toLowerCase().indexOf(q) !== -1;
        });
      }

      function render(cat, query) {
        listBox.textContent = "";
        var rows = rowsFor(cat, query);
        if (!rows.length) {
          listBox.appendChild(h("p", "gp-empty", "No apps match."));
          return;
        }
        rows.forEach(function (app) {
          var cardNode = h("article", "gp-store-card");
          var top = h("div", "gp-store-top");
          var iconBox = h("span", "gp-store-icon");
          var icon = api && api.iconFor ? api.iconFor(app) : null;
          if (icon) {
            while (icon.firstChild) iconBox.appendChild(icon.firstChild);
          } else {
            iconBox.textContent = String(app.title || "?").charAt(0);
          }
          top.appendChild(iconBox);
          var text = h("div", "gp-store-text");
          text.appendChild(h("b", null, app.title));
          text.appendChild(h("span", null, app.subtitle || app.category || ""));
          top.appendChild(text);
          cardNode.appendChild(top);
          cardNode.appendChild(h("p", "gp-store-desc", app.description || ""));

          var actions = h("div", "gp-store-actions");
          var on = installed[app.id] !== false;
          actions.appendChild(button(on ? "Installed" : "Install", on ? "is-on" : "is-primary", function () {
            installed[app.id] = !on;
            write(installedKey, installed);
            if (api && api.setInstalled) api.setInstalled(installed);
            render(category.value, filter.value);
          }));
          actions.appendChild(button("Pin to bar", "is-ghost", function () {
            if (api && api.pinApp) api.pinApp(app.id, "bar");
          }));
          actions.appendChild(button("Pin to desktop", "is-ghost", function () {
            if (api && api.pinApp) api.pinApp(app.id, "desktop");
          }));
          cardNode.appendChild(actions);
          listBox.appendChild(cardNode);
        });
      }

      if (api && api.setInstalled) api.setInstalled(installed);
      render("All", "");
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     Mirrors
     --------------------------------------------------------------------- */

  modules.mirrors = {
    build: function () {
      var data = manifest();
      var mirrors = Array.isArray(data.mirrors) ? data.mirrors : [];
      var root = h("div", "gp-app gp-app--mirrors");
      var header = head("Mirrors", "Every known address for this build.");
      header.actions.appendChild(button("Edit in apps.json", "is-ghost", function () {
        openApp("files");
      }));
      root.appendChild(header.el);

      var content = body();
      var listBox = h("div", "gp-mirror-list");
      content.appendChild(listBox);
      if (!mirrors.length) {
        content.appendChild(h("p", "gp-empty", "No mirrors are configured. Add a mirrors array to apps.json."));
      }
      mirrors.forEach(function (mirror) {
        var row = h("article", "gp-mirror");
        row.appendChild(h("b", null, mirror.name || "Mirror"));
        row.appendChild(h("span", "gp-mirror-url", mirror.url));
        if (mirror.note) row.appendChild(h("p", "gp-hint", mirror.note));
        var actions = h("div", "gp-store-actions");
        actions.appendChild(button("Copy", "", function () {
          var label = row.querySelector(".gp-mirror-url");
          try {
            navigator.clipboard.writeText(mirror.url);
            label.textContent = "Copied.";
            setTimeout(function () {
              label.textContent = mirror.url;
            }, 1200);
          } catch (error) {
            label.textContent = mirror.url;
          }
        }));
        actions.appendChild(button("Open here", "is-primary", function () {
          openInBrowser(mirror.url);
        }));
        actions.appendChild(button("New tab", "is-ghost", function () {
          window.open(mirror.url, "_blank");
        }));
        row.appendChild(actions);
        listBox.appendChild(row);
      });
      root.appendChild(content);
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     Library
     --------------------------------------------------------------------- */

  modules.lib = {
    build: function () {
      var items = read(libKey, []);
      if (!Array.isArray(items)) items = [];
      var selected = 0;

      var root = h("div", "gp-app gp-app--lib");
      var header = head("Library", "Documents, PDFs and links on your reading list.");
      header.actions.appendChild(button("Add", "is-primary", function () {
        var url = window.prompt("Document or page address:", "");
        if (!url) return;
        var name = window.prompt("Title:", url.split("/").pop() || url) || url;
        items.unshift({ title: name, url: url.trim(), read: false, note: "" });
        write(libKey, items);
        render();
      }));
      root.appendChild(header.el);

      var content = body("gp-app--lib");
      var split = h("div", "gp-lib-split");
      var left = h("div", "gp-lib-list");
      var right = h("div", "gp-lib-view");
      split.appendChild(left);
      split.appendChild(right);
      content.appendChild(split);
      root.appendChild(content);

      function render() {
        left.textContent = "";
        if (!items.length) {
          left.appendChild(h("p", "gp-empty", "Nothing here yet. Press Add."));
        }
        items.forEach(function (item, i) {
          var row = h("button", "gp-lib-row" + (i === selected ? " is-active" : "") + (item.read ? " is-read" : ""));
          row.type = "button";
          row.appendChild(h("span", "gp-lib-dot"));
          row.appendChild(h("span", "gp-lib-name", item.title));
          row.addEventListener("click", function () {
            selected = i;
            render();
          });
          left.appendChild(row);
        });
        var item = items[selected];
        right.textContent = "";
        if (!item) {
          right.appendChild(h("p", "gp-empty", "Pick something on the left."));
          return;
        }
        var bar = h("div", "gp-lib-bar");
        bar.appendChild(h("b", null, item.title));
        bar.appendChild(button(item.read ? "Mark unread" : "Mark read", "", function () {
          item.read = !item.read;
          write(libKey, items);
          render();
        }));
        bar.appendChild(button("Remove", "is-danger", function () {
          items.splice(selected, 1);
          selected = 0;
          write(libKey, items);
          render();
        }));
        right.appendChild(bar);
        var note = document.createElement("textarea");
        note.className = "gp-textarea gp-lib-note";
        note.placeholder = "Notes on this item…";
        note.value = item.note || "";
        note.addEventListener("input", function () {
          item.note = note.value;
          write(libKey, items);
        });
        right.appendChild(note);
        var isPDF = /\.pdf(\?|$)/i.test(item.url);
        if (isPDF) {
          var frame = document.createElement("iframe");
          frame.className = "gp-lib-frame";
          frame.src = item.url;
          right.appendChild(frame);
        } else {
          var actions = h("div", "gp-store-actions");
          actions.appendChild(button("Open in Firefox", "is-primary", function () {
            openInBrowser(item.url);
          }));
          actions.appendChild(button("New tab", "is-ghost", function () {
            window.open(item.url, "_blank");
          }));
          right.appendChild(actions);
          right.appendChild(h("p", "gp-hint", item.url));
        }
      }

      render();
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     Task Manager
     --------------------------------------------------------------------- */

  modules.taskmanager = {
    build: function (app, host, win) {
      var api = shell();
      var root = h("div", "gp-app gp-app--taskmanager");
      var header = head("Task Manager", "Everything that is running, and the numbers behind it.");
      header.actions.appendChild(button("Refresh", "", function () {
        draw();
      }));
      root.appendChild(header.el);

      var content = body("gp-app--taskmanager");
      var stats = h("div", "gp-tm-stats");
      content.appendChild(stats);
      var table = h("div", "gp-tm-table");
      content.appendChild(table);
      var footer = h("div", "gp-tm-foot");
      content.appendChild(footer);
      root.appendChild(content);

      var frames = 0;
      var last = performance.now();
      var fps = 0;
      var raf = 0;

      function sampleFPS() {
        frames += 1;
        var now = performance.now();
        if (now - last >= 1000) {
          fps = Math.round((frames * 1000) / (now - last));
          frames = 0;
          last = now;
        }
        raf = requestAnimationFrame(sampleFPS);
      }
      raf = requestAnimationFrame(sampleFPS);

      var timer = setInterval(draw, 1000);

      function byteText(value) {
        if (!value) return "0 B";
        if (value < 1024) return value + " B";
        if (value < 1048576) return (value / 1024).toFixed(1) + " KB";
        return (value / 1048576).toFixed(1) + " MB";
      }

      function storageSize() {
        var total = 0;
        try {
          for (var i = 0; i < localStorage.length; i++) {
            var key = localStorage.key(i);
            if (key === null) continue;
            total += (key.length + String(localStorage.getItem(key) || "").length) * 2;
          }
        } catch (error) {
          total = 0;
        }
        return total;
      }

      function draw() {
        var info = api && api.info ? api.info() : {};
        var windows = api && api.list ? api.list() : [];
        stats.textContent = "";
        var memory = "unavailable";
        try {
          if (performance.memory && performance.memory.usedJSHeapSize) {
            memory = byteText(performance.memory.usedJSHeapSize);
          }
        } catch (error) {
          memory = "unavailable";
        }
        [
          ["Windows", String(windows.length)],
          ["Apps", String(info.apps || 0)],
          ["Uptime", info.uptime || "0s"],
          ["Memory", memory],
          ["Storage", byteText(storageSize())],
          ["FPS", fps ? String(fps) : "idle"],
          ["Isolated", info.isolated || "?"]
        ].forEach(function (pair) {
          var card = h("div", "gp-tm-stat");
          card.appendChild(h("b", null, pair[1]));
          card.appendChild(h("span", null, pair[0]));
          stats.appendChild(card);
        });

        table.textContent = "";
        var headRow = h("div", "gp-tm-row is-head");
        ["App", "Window", "State", "Age", "Memory", ""].forEach(function (label) {
          headRow.appendChild(h("span", null, label));
        });
        table.appendChild(headRow);

        if (!windows.length) {
          table.appendChild(h("p", "gp-empty", "Nothing is open."));
        }

        windows.forEach(function (entry) {
          var row = h("div", "gp-tm-row");
          var name = h("span", "gp-tm-app");
          var icon = api && api.iconFor ? api.iconFor(entry.app) : null;
          if (icon) name.appendChild(icon);
          name.appendChild(h("b", null, entry.app.title || entry.app.id));
          row.appendChild(name);
          row.appendChild(h("span", "gp-tm-id", entry.key));
          row.appendChild(h("span", "gp-tm-state" + (entry.min ? " is-min" : entry.focused ? " is-active" : ""), entry.min ? "Minimised" : entry.max ? "Maximised" : entry.focused ? "Focused" : "Open"));
          row.appendChild(h("span", "gp-tm-age", entry.age));
          row.appendChild(h("span", "gp-tm-mem", entry.memory));
          var actions = h("span", "gp-tm-actions");
          actions.appendChild(button("Focus", "is-ghost", function () {
            if (api && api.focusApp) api.focusApp(entry.key);
            draw();
          }));
          actions.appendChild(button("Minimise", "is-ghost", function () {
            if (api && api.minimizeApp) api.minimizeApp(entry.key);
            draw();
          }));
          actions.appendChild(button("End", "is-danger", function () {
            if (api && api.endApp) api.endApp(entry.key);
            draw();
          }));
          row.appendChild(actions);
          table.appendChild(row);
        });

        footer.textContent = "";
        var barToggle = button(api && api.barShowing && api.barShowing() ? "Auto-hide the bar" : "Keep the bar on screen", "", function () {
          var showing = api && api.barShowing ? api.barShowing() : false;
          if (api && api.bar) api.bar(!showing);
          draw();
        });
        footer.appendChild(barToggle);
        footer.appendChild(h("span", "gp-hint", "End task closes the window; the app keeps its saved layout for next time."));
      }

      draw();
      root.__stop = function () {
        clearInterval(timer);
        cancelAnimationFrame(raf);
      };
      if (win) {
        win.onClose = function () {
          clearInterval(timer);
          cancelAnimationFrame(raf);
        };
      }
      return root;
    }
  };

  /* ---------------------------------------------------------------------
     Pin integration (Steam cards call this)
     --------------------------------------------------------------------- */

  function pin(game, where) {
    var api = shell();
    if (api && api.pinGame) return api.pinGame(game, where || "desktop");
    return false;
  }

  /* ---------------------------------------------------------------------
     Kill switch
     --------------------------------------------------------------------- */

  function halt(reason) {
    if (halted) return;
    halted = true;
    clearInterval(killTimer);
    try {
      window.stop();
    } catch (error) {
      /* ignore */
    }
    try {
      if (shell() && shell().shutdown) shell().shutdown();
    } catch (error) {
      /* ignore */
    }
    document.documentElement.classList.add("gp-killed");
    var box = h("div", "gp-kill-screen");
    box.appendChild(h("h1", null, "Off"));
    box.appendChild(h("p", null, reason || "This build has been switched off."));
    try {
      var target = document.getElementById("gp-windows") || document.body;
      while (target.firstChild) target.removeChild(target.firstChild);
      document.body.appendChild(box);
    } catch (error) {
      /* ignore */
    }
    [800, 2500].forEach(function (delay) {
      setTimeout(function () {
        try {
          if (location.protocol !== "about:") location.replace("about:blank");
        } catch (error) {
          /* ignore */
        }
      }, delay + Math.random() * 150);
    });
  }

  function start() {
    var data = manifest();
    var config = data.kill || {};
    if (!config.enabled) return;
    var file = config.file || "kill.txt";
    var every = Math.max(4000, Number(config.pollMs) || 15000);
    function check() {
      if (halted) return;
      fetch(file + "?t=" + Date.now(), { cache: "no-store" })
        .then(function (response) {
          if (!response.ok) return "";
          return response.text();
        })
        .then(function (text) {
          if (String(text).trim().toLowerCase() === "kill") halt(config.message);
        })
        .catch(function () {
          /* a missing file is a site that is still on */
        });
    }
    check();
    killTimer = setInterval(check, every);
  }

  window.GPApps = {
    mount: function (app, host, win) {
      var module = app && app.module ? modules[app.module] : null;
      if (!module || typeof module.build !== "function") {
        host.appendChild(h("p", "gp-empty", "This app (" + (app && app.module) + ") is not built in."));
        return;
      }
      try {
        var node = module.build(app, host, win);
        if (node) host.appendChild(node);
      } catch (error) {
        console.error("[apps] " + app.module + " failed to build:", error);
        host.appendChild(h("p", "gp-empty", "This app could not start: " + (error && error.message ? error.message : error)));
      }
    },
    pin: pin,
    refreshPins: function () {
      var api = shell();
      if (api && api.refreshPins) api.refreshPins();
    },
    start: start,
    halt: halt,
    modules: modules
  };
})();
