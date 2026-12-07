/*
 * Steam-style game library for the desktop's Steam window.
 *
 * Reads the same feeds app.html loads into DATA, wraps every game with the
 * generated genre/tags from game-meta.js, and composes a short description
 * from js/game-desc.js (real text) or from the genre when there is none.
 *
 * window.GPSteam.mount(slot, options) renders the library into `slot`.
 * options: { onPlay(game), onOpenTab(game), onPin(game), isPinned(game) }
 */
(function () {
  "use strict";

  var META = window.GAME_META || {};
  var DESCS = window.GAME_DESC || null;

  var GENRES = [
    "Action", "Adventure", "Arcade", "Fighting", "Horror", "Idle", "Platformer",
    "Puzzle", "Racing", "Rhythm", "RPG", "Sandbox", "Shooter", "Simulation",
    "Sports", "Strategy", "Survival", "Other"
  ];

  var QUICK_TAGS = ["Multiplayer", "2 Player", "Physics", "3D", "Pixel", "Retro", ".io"];

  var key = function (name) {
    return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  /* ------------------------------------------------------------- metadata */

  function metaOf(game) {
    var m = META[key(game.name)];
    if (!m) return { genre: "Other", tags: [] };
    return { genre: m[0] || "Other", tags: m[1] ? m[1].split("|") : [] };
  }

  var BLURBS = {
    Platformer: [
      "{name} is a platformer: run, jump and land the timing before the level takes the floor away.",
      "{name} sends you through tight platforming - every jump is a commitment and every miss starts you over.",
      "A side-scrolling platformer. {name} asks for clean jumps, quick reactions and a bit of patience."
    ],
    Shooter: [
      "{name} is a browser shooter - aim first, peek second, and don't stand still.",
      "Point, click and clear the room. {name} is a shooter built for quick rounds.",
      "{name} puts a gun in your hands and a timer on the wall."
    ],
    Puzzle: [
      "{name} is a puzzle game: one rule, a lot of levels, and a solution you'll feel silly for missing.",
      "Think it through. {name} hands you a simple idea and keeps tightening the screws.",
      "{name} is a puzzle box - poke at it until the pieces line up."
    ],
    Arcade: [
      "{name} is a one-more-run arcade game: short rounds, quick restarts, score chasing.",
      "Pure arcade. {name} keeps the rules small and the attempts short.",
      "{name} is an arcade score-chaser - easy to start, hard to put down."
    ],
    Racing: [
      "{name} is a racing game about clean lines and careless speed.",
      "Get to the finish. {name} is a racing game with the handbrake as a suggestion.",
      "{name} puts you behind the wheel with a track and no patience."
    ],
    Sports: [
      "{name} is a sports game - short matches, simple controls, bragging rights on the line.",
      "Pick a side and play. {name} turns a sport into a few minutes of chaos.",
      "{name} is a pick-up-and-play sports game."
    ],
    Fighting: [
      "{name} is a fighting game - close the gap, land the hit, don't get read.",
      "Two fighters, one winner. {name} is a brawler with weight behind every swing.",
      "{name} is a fighting game about spacing and timing."
    ],
    Horror: [
      "{name} is a horror game. It is quiet, then it is not.",
      "Keep the lights on. {name} is a horror game that leans on atmosphere over jump scares.",
      "{name} is survival horror in a browser tab - explore, listen, and don't get caught."
    ],
    Survival: [
      "{name} is a survival game: gather what you can, build what you need, last the night.",
      "Scavenge, craft, repeat. {name} is about staying alive a little longer.",
      "{name} drops you somewhere hostile and asks you to manage."
    ],
    RPG: [
      "{name} is an RPG - levels, gear, and a story that keeps handing you another dungeon.",
      "Build a character, take the quest. {name} is a role-playing game with numbers that go up.",
      "{name} is an RPG about grinding, choices and the next upgrade."
    ],
    Strategy: [
      "{name} is a strategy game: place your pieces, spend your resources, out-think the board.",
      "Plan first. {name} is a strategy game where the opening move matters.",
      "{name} is a strategy game about managing a little economy under pressure."
    ],
    Simulation: [
      "{name} is a simulation game - run the shop, grow the farm, keep the customers happy.",
      "Manage the day. {name} is a simulation game about small systems adding up.",
      "{name} is a simulation sandbox with chores that turn out to be fun."
    ],
    Sandbox: [
      "{name} is a sandbox: no objectives, just tools and whatever you decide to build.",
      "Make a mess. {name} is a sandbox with physics and no rules worth following.",
      "{name} is a sandbox playground where the fun is in what you try next."
    ],
    Idle: [
      "{name} is an idle game - set it up, walk away, come back richer.",
      "Numbers go up. {name} is an idle clicker that rewards a little patience.",
      "{name} is an incremental game about watching a bar fill."
    ],
    Rhythm: [
      "{name} is a rhythm game - hit the notes, keep the combo, don't blink.",
      "Stay on beat. {name} is a rhythm game with a soundtrack doing the heavy lifting.",
      "{name} is a rhythm game where the music is the level design."
    ],
    Adventure: [
      "{name} is an adventure game - explore, talk, and follow the story where it goes.",
      "Take the long way round. {name} is an adventure built on exploration and mood.",
      "{name} is a story-led adventure with puzzles between the scenes."
    ],
    Educational: [
      "{name} is a learning game that hides the lesson inside the levels.",
      "{name} teaches through play - quick rounds, small ideas, no worksheets.",
      "{name} is an educational game with actual game in it."
    ],
    Other: [
      "{name} is one of the browser games in the library - no install, just press play.",
      "{name} runs straight in the browser. Hit Play and see what it is.",
      "Another one from the shelves: {name}, playable without a download."
    ]
  };

  function compose(game, meta) {
    var list = BLURBS[meta.genre] || BLURBS.Other;
    var seed = 0;
    var name = String(game.name || "");
    for (var i = 0; i < name.length; i++) seed = (seed * 31 + name.charCodeAt(i)) % 9973;
    var pick = list[seed % list.length];
    var text = pick.replace("{name}", name);
    var tags = meta.tags;
    if (tags.indexOf("Multiplayer") !== -1) text += " Multiplayer, so bring someone.";
    else if (tags.indexOf("2 Player") !== -1) text += " Two-player, same keyboard.";
    else if (tags.indexOf("Co-op") !== -1) text += " Built for co-op.";
    return text;
  }

  function short(text, max) {
    if (text.length <= max) return text;
    var cut = text.slice(0, max);
    var stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    if (stop > max * 0.5) return text.slice(0, stop + 1);
    return cut.replace(/\s+\S*$/, "") + "\u2026";
  }

  function describe(game) {
    var meta = metaOf(game);
    if (!DESCS) return compose(game, meta);
    var real = DESCS[key(game.name)];
    return real || compose(game, meta);
  }

  function loadDescriptions() {
    if (DESCS || window.__gsDescLoading) return;
    window.__gsDescLoading = true;
    var script = document.createElement("script");
    script.src = "js/game-desc.js";
    script.async = true;
    script.onload = function () {
      DESCS = window.GAME_DESC || {};
      window.__gsDescLoading = false;
      document.dispatchEvent(new CustomEvent("gs-descs"));
    };
    script.onerror = function () {
      window.__gsDescLoading = false;
      DESCS = {};
    };
    document.head.appendChild(script);
  }

  /* --------------------------------------------------------------- loading */

  var FEED_LOADERS = [
    "loadCustom", "loadGN", "loadDaknux", "loadAlexr", "loadHydra", "loadGclass",
    "loadCc", "loadKh3", "loadYt", "loadElite", "loadSeraph", "loadCKV", "loadNebula"
  ];

  function ensureFeeds() {
    var jobs = [];
    FEED_LOADERS.forEach(function (name) {
      var fn = window[name];
      if (typeof fn !== "function") return;
      try {
        jobs.push(Promise.resolve(fn()).catch(function () {}));
      } catch (error) {}
    });
    return Promise.all(jobs);
  }

  function collect() {
    var data = typeof DATA === "object" && DATA ? DATA : null;
    if (!data) return [];
    var out = [];
    var seen = Object.create(null);
    var keys = Object.keys(data);
    keys.sort(function (a, b) {
      if (a === "custom") return -1;
      if (b === "custom") return 1;
      return 0;
    });
    keys.forEach(function (source) {
      (data[source] || []).forEach(function (game) {
        if (!game || !game.name || !game.url || game.url === "#") return;
        if (typeof window.isBanned === "function" && window.isBanned(game)) return;
        var id = key(game.name);
        if (!id) return;
        var known = seen[id];
        if (known) {
          known.hits += 1;
          if (!known.img && game.img) known.img = game.img;
          return;
        }
        var rec = { name: game.name, url: game.url, img: game.img || "", hits: 1, source: source };
        seen[id] = rec;
        out.push(rec);
      });
    });
    return out;
  }

  /* ------------------------------------------------------------------ view */

  var state = null;

  function mount(slot, options) {
    options = options || {};
    if (!slot) return;
    slot.textContent = "";
    slot.classList.add("gs-root");

    var view = el("div", "gs");
    var toolbar = el("div", "gs-toolbar");
    var search = el("input", "gs-search");
    search.type = "search";
    search.placeholder = "Search the library";
    search.setAttribute("autocomplete", "off");
    search.setAttribute("spellcheck", "false");
    search.setAttribute("aria-label", "Search games");

    var sort = el("select", "gs-sort");
    [["az", "A \u2192 Z"], ["za", "Z \u2192 A"], ["popular", "Most complete"]].forEach(function (pair) {
      var option = el("option", null, pair[1]);
      option.value = pair[0];
      sort.appendChild(option);
    });

    toolbar.appendChild(search);
    toolbar.appendChild(sort);

    var chips = el("div", "gs-chips");
    var count = el("div", "gs-count", "Loading the library\u2026");
    var grid = el("div", "gs-grid");
    var moreWrap = el("div", "gs-more");
    var moreBtn = el("button", "gs-more-btn", "Show more");
    moreBtn.type = "button";
    moreWrap.appendChild(moreBtn);

    view.appendChild(toolbar);
    view.appendChild(chips);
    view.appendChild(count);
    view.appendChild(grid);
    view.appendChild(moreWrap);
    slot.appendChild(view);

    state = {
      all: [],
      filter: { type: "all", value: "" },
      query: "",
      sort: "az",
      shown: 0,
      matches: [],
      slot: slot,
      view: view,
      grid: grid,
      options: options
    };

    search.addEventListener("input", function () {
      state.query = search.value.trim().toLowerCase();
      state.shown = 0;
      grid.textContent = "";
      paint(false);
    });
    sort.addEventListener("change", function () {
      state.sort = sort.value;
      state.shown = 0;
      grid.textContent = "";
      paint(false);
    });
    moreBtn.addEventListener("click", function () {
      paint(true);
    });

    loadDescriptions();
    document.addEventListener("gs-descs", function () {
      if (state && state.slot && state.slot.isConnected) {
        state.grid.textContent = "";
        state.shown = 0;
        paint(false);
      }
    });

    ensureFeeds().then(function () {
      state.all = collect();
      buildChips();
      paint(false);
      document.dispatchEvent(new CustomEvent("gs-library-ready", { detail: { count: state.all.length } }));
    });
  }

  function buildChips() {
    var chips = state.view.querySelector(".gs-chips");
    chips.textContent = "";
    var genres = {};
    state.all.forEach(function (game) {
      var g = metaOf(game).genre;
      genres[g] = (genres[g] || 0) + 1;
    });

    var make = function (label, type, value, nobr) {
      var chip = el("button", "gs-chip" + (nobr ? " gs-chip-tag" : ""), label);
      chip.type = "button";
      chip.setAttribute("data-type", type);
      chip.setAttribute("data-value", value);
      chip.addEventListener("click", function () {
        state.filter = { type: type, value: value };
        var siblings = chips.querySelectorAll(".gs-chip");
        for (var i = 0; i < siblings.length; i++) siblings[i].classList.toggle("is-active", siblings[i] === chip);
        state.shown = 0;
        state.grid.textContent = "";
        paint(false);
      });
      chips.appendChild(chip);
      return chip;
    };

    make("All", "all", "").classList.add("is-active");
    GENRES.forEach(function (genre) {
      if (!genres[genre]) return;
      make(genre, "genre", genre);
    });

    var divider = el("span", "gs-chip-divider");
    chips.appendChild(divider);
    QUICK_TAGS.forEach(function (tag) {
      make(tag, "tag", tag, true);
    });
  }

  function matches(game) {
    var meta = metaOf(game);
    if (state.filter.type === "genre" && meta.genre !== state.filter.value) return false;
    if (state.filter.type === "tag" && meta.tags.indexOf(state.filter.value) === -1) return false;
    if (!state.query) return true;
    if (String(game.name).toLowerCase().indexOf(state.query) !== -1) return true;
    if (meta.genre.toLowerCase().indexOf(state.query) !== -1) return true;
    return meta.tags.some(function (t) { return t.toLowerCase().indexOf(state.query) !== -1; });
  }

  function paint(append) {
    if (!append) {
      state.matches = state.all.filter(matches);
      var by = state.sort;
      var sortKey = function (game) {
        return String(game.name).replace(/^[^a-z0-9]+/i, "");
      };
      state.matches.sort(function (a, b) {
        if (by === "popular") {
          if (b.hits !== a.hits) return b.hits - a.hits;
          return sortKey(a).localeCompare(sortKey(b), undefined, { numeric: true });
        }
        var cmp = sortKey(a).localeCompare(sortKey(b), undefined, { numeric: true, sensitivity: "base" });
        return by === "za" ? -cmp : cmp;
      });
      var label = state.matches.length.toLocaleString() + (state.matches.length === 1 ? " game" : " games");
      if (state.filter.type !== "all") label += " in " + state.filter.value;
      if (state.query) label += " matching \u201c" + state.query + "\u201d";
      state.view.querySelector(".gs-count").textContent = label;
    }

    var end = Math.min(state.matches.length, state.shown + 120);
    var frag = document.createDocumentFragment();
    for (var i = state.shown; i < end; i++) frag.appendChild(card(state.matches[i]));
    state.grid.appendChild(frag);
    state.shown = end;
    var more = state.view.querySelector(".gs-more");
    more.style.display = state.shown < state.matches.length ? "block" : "none";
  }

  function card(game) {
    var meta = metaOf(game);
    var node = el("button", "gs-card");
    node.type = "button";
    node.title = short(describe(game), 220);

    var cover = el("div", "gs-cover");
    if (game.img) {
      var img = el("img");
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = "";
      img.src = game.img;
      img.addEventListener("error", function () {
        img.remove();
        cover.classList.add("is-fallback");
        cover.textContent = initials(game.name);
      });
      cover.appendChild(img);
    } else {
      cover.classList.add("is-fallback");
      cover.textContent = initials(game.name);
    }
    cover.style.setProperty("--gs-hue", String(hue(game.name)));

    var info = el("div", "gs-card-info");
    info.appendChild(el("b", null, game.name));
    info.appendChild(el("span", null, meta.genre + (meta.tags.length ? " \u00b7 " + meta.tags.slice(0, 2).join(", ") : "")));

    node.appendChild(cover);
    node.appendChild(info);
    node.addEventListener("click", function () {
      open(game);
    });
    return node;
  }

  function initials(name) {
    var parts = String(name).replace(/[^a-z0-9 ]/gi, " ").trim().split(/\s+/);
    if (!parts[0]) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function hue(name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    return h;
  }

  /* ----------------------------------------------------------------- detail */

  function open(game) {
    /* Cover the whole Steam window, not just the scrolling column: an
       absolutely positioned pane inside a scrolled container sits at the
       scroll origin and ends up off-screen. */
    var host = state && state.view.closest(".gp-steam");
    if (!host) host = state && state.view.closest(".gp-steam-main");
    if (!host) return;
    var prior = host.querySelector(".gs-detail");
    if (prior) prior.remove();

    var meta = metaOf(game);
    var detail = el("div", "gs-detail");
    var head = el("div", "gs-detail-head");
    if (game.img) head.style.backgroundImage = 'url("' + game.img.replace(/"/g, "%22") + '")';
    head.style.setProperty("--gs-hue", String(hue(game.name)));

    var back = el("button", "gs-back", "\u2039 Library");
    back.type = "button";
    back.addEventListener("click", function () {
      detail.remove();
    });

    var body = el("div", "gs-detail-body");
    body.appendChild(el("span", "gs-detail-kicker", meta.genre));
    body.appendChild(el("h2", "gs-detail-title", game.name));

    var tagRow = el("div", "gs-detail-tags");
    tagRow.appendChild(el("span", "gs-tag gs-tag-genre", meta.genre));
    meta.tags.forEach(function (tag) {
      tagRow.appendChild(el("span", "gs-tag", tag));
    });
    body.appendChild(tagRow);

    var actions = el("div", "gs-detail-actions");
    var play = el("button", "gs-play", "Play");
    play.type = "button";
    play.addEventListener("click", function () {
      if (state.options.onPlay) state.options.onPlay(game);
    });
    actions.appendChild(play);

    if (state.options.onOpenTab) {
      var tab = el("button", "gs-ghost", "Open in a new tab");
      tab.type = "button";
      tab.addEventListener("click", function () {
        state.options.onOpenTab(game);
      });
      actions.appendChild(tab);
    }
    if (state.options.onPin) {
      var pin = el("button", "gs-ghost", "Add to home");
      pin.type = "button";
      pin.addEventListener("click", function () {
        state.options.onPin(game);
        pin.textContent = "Pinned";
        pin.disabled = true;
      });
      actions.appendChild(pin);
    }
    body.appendChild(actions);

    var text = el("p", "gs-detail-text", describe(game));
    body.appendChild(text);

    var source = el("p", "gs-detail-source", "from " + sourceLabel(game.source) + " \u00b7 seen in " + game.hits + (game.hits === 1 ? " feed" : " feeds"));
    body.appendChild(source);

    head.appendChild(back);
    detail.appendChild(head);
    detail.appendChild(body);

    var like = state.all.filter(function (other) {
      return other !== game && metaOf(other).genre === meta.genre;
    }).slice(0, 12);

    if (like.length) {
      var more = el("div", "gs-detail-more");
      more.appendChild(el("h3", null, "More " + meta.genre.toLowerCase() + " games"));
      var row = el("div", "gs-grid gs-grid-tight");
      like.forEach(function (other) {
        row.appendChild(card(other));
      });
      more.appendChild(row);
      detail.appendChild(more);
    }

    host.appendChild(detail);
    detail.scrollTop = 0;
  }

  function sourceLabel(source) {
    var names = {
      custom: "Game Paradise", gn: "GN-Math", daknux: "Daknux", alexr: "Alexr",
      hydra: "Hydra", gclass: "Google Class", cc: "CCPorted", kh3: "3kh0",
      yt: "YouTube Playables", elite: "Elite g4mesz", seraph: "Seraph",
      ckv: "Chicken Kings Vault", nebula: "Nebula", kh0: "3kh0 Lite",
      diesmos: "Diesmos", bloxy: "Bloxy", blox: "Blox", ugs: "UGS", noah: "Noah",
      lumin: "Lumin", ubz: "UNBL0CKEDZ0NE"
    };
    return names[source] || source || "the library";
  }

  /* ------------------------------------------------------------- featured */

  function featured(count, ready) {
    var finish = function () {
      var pool = collect().filter(function (game) {
        return game.img && game.hits >= 3;
      });
      pool.sort(function (a, b) { return b.hits - a.hits; });
      var picked = [];
      var genres = {};
      for (var i = 0; i < pool.length && picked.length < count; i++) {
        var g = metaOf(pool[i]).genre;
        if (genres[g]) continue;
        genres[g] = true;
        picked.push(pool[i]);
      }
      ready(picked);
    };
    if (typeof DATA === "object" && DATA && Object.keys(DATA).some(function (k) { return DATA[k] && DATA[k].length; })) finish();
    else ensureFeeds().then(finish);
  }

  window.GPSteam = {
    mount: mount,
    featured: featured,
    describe: describe,
    meta: metaOf,
    genres: GENRES.slice()
  };
})();
