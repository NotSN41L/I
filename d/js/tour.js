/* ==========================================================================
   Game Paradise Desktop - setup tour, app lock and tab disguise
   --------------------------------------------------------------------------
   One script with three jobs, all optional and all stored in this browser:

     1. Tour      A short, interactive walk through the apps (Steam, Spotify,
                  windows and the bar). It opens itself once, and lives in
                  Settings → "Setup" afterwards. Every step has the same
                  Next button in the same corner, so skipping is one click.
     2. App lock  An optional PIN or password asked for on load. Hashed with
                  SHA-256 and kept in localStorage. Local only: it keeps a
                  passer-by out, it is not real security.
     3. Disguise  A chosen tab title, favicon and cover image. When you leave
                  the tab (or the window) and come back, the cover is shown
                  until you click; then the app is back.

   Nothing here is required by js/desktop.js. If this file fails to load the
   site works exactly as before.
   ========================================================================== */

(function () {
  "use strict";

  var TOUR_KEY = "gp-tour-v3";
  var SEEN_KEY = "gp-tour-v3-seen";
  var LOCK_KEY = "gp-app-lock-v1";

  /* ---------------------------------------------------------------------
     Small helpers
     --------------------------------------------------------------------- */

  function el(tag, cls) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    return node;
  }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      return value;
    } catch (error) {
      return null;
    }
  }

  function readJSON(key) {
    try {
      return JSON.parse(store(key) || "null");
    } catch (error) {
      return null;
    }
  }

  function writeJSON(key, value) {
    try {
      store(key, JSON.stringify(value));
    } catch (error) {
      /* ignore */
    }
  }

  function desktop() {
    return window.GPDesktop || null;
  }

  function openApp(id) {
    var desk = desktop();
    if (!desk || typeof desk.open !== "function") return false;
    try {
      return !!desk.open(id);
    } catch (error) {
      return false;
    }
  }

  /* ---------------------------------------------------------------------
     Tab disguise: the cloak the site already has
     ---------------------------------------------------------------------
     app.html ships a cloak of its own: sixteen presets with the real page
     titles and favicons, plus a custom title and icon, all reachable from
     Settings. This tour drives that one instead of carrying a second list of
     invented letter badges, which is what used to repaint the tab with a fake
     icon and a 404 for a picture that was never there. */

  function cloakPresets() {
    try {
      if (window.cloakPresets && typeof window.cloakPresets === "object") return window.cloakPresets;
    } catch (error) {
      /* the page has not defined it */
    }
    return null;
  }

  function cloakCurrent() {
    try {
      return localStorage.getItem("cloakPreset") || "";
    } catch (error) {
      return "";
    }
  }

  function cloakApply(id) {
    if (typeof window.applyCloakPreset === "function") {
      window.applyCloakPreset(id);
      return true;
    }
    return false;
  }

  function cloakClear() {
    if (typeof window.resetCloak === "function") {
      window.resetCloak();
      return true;
    }
    return false;
  }

  /* The games mark: four rounded squares on orange, the same shape the desktop
     boot screen uses. Inline, so there is no picture to 404. */
  var GP_MARK =
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
        '<rect width="64" height="64" rx="15" fill="#ff6a00"/>' +
        '<rect x="10" y="10" width="19" height="19" rx="4.5" fill="#fff"/>' +
        '<rect x="35" y="10" width="19" height="19" rx="4.5" fill="#fff"/>' +
        '<rect x="10" y="35" width="19" height="19" rx="4.5" fill="#fff"/>' +
        '<rect x="35" y="35" width="19" height="19" rx="4.5" fill="#fff"/>' +
        "</svg>"
    );

  /* None: the honest tab. The site's own resetCloak() puts back a green "C"
     and "Home - Classroom" - a disguise of its own - so None sets the games
     mark and the site's real name here instead. */
  function cloakNone() {
    try {
      localStorage.removeItem("cloakPreset");
      localStorage.removeItem("cloakCustomTitle");
      localStorage.removeItem("cloakCustomFavicon");
    } catch (error) {
      /* storage is off */
    }
    document.title = "Game-Paradise V2";
    var link = document.getElementById("page-favicon");
    if (!link) {
      link = document.createElement("link");
      link.id = "page-favicon";
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.type = "image/svg+xml";
    link.href = GP_MARK;
    try {
      if (typeof window.updateCloakPreview === "function") window.updateCloakPreview(GP_MARK, "Game-Paradise V2");
    } catch (error) {
      /* the site's preview is not up */
    }
  }

  /* ---------------------------------------------------------------------
     App lock
     --------------------------------------------------------------------- */

  var gate = null;
  var gateOpen = false;

  function readLock() {
    var value = readJSON(LOCK_KEY);
    if (!value || !value.hash) return null;
    return value;
  }

  function randomSalt() {
    var bytes = new Uint8Array(8);
    try {
      (window.crypto || window.msCrypto).getRandomValues(bytes);
    } catch (error) {
      for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.prototype.map
      .call(bytes, function (b) {
        return ("0" + b.toString(16)).slice(-2);
      })
      .join("");
  }

  /* SHA-256 when the browser offers it, a small string hash otherwise. The
     value never leaves the device either way. */
  function hashValue(value, salt) {
    var text = salt + ":" + value;
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest && window.isSecureContext !== false) {
      return window.crypto.subtle
        .digest("SHA-256", new TextEncoder().encode(text))
        .then(function (buffer) {
          return Array.prototype.map
            .call(new Uint8Array(buffer), function (b) {
              return ("0" + b.toString(16)).slice(-2);
            })
            .join("");
        })
        .catch(function () {
          return weakHash(text);
        });
    }
    return Promise.resolve(weakHash(text));
  }

  function weakHash(text) {
    var h1 = 5381;
    var h2 = 52711;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      h1 = (h1 * 33) ^ c;
      h2 = (h2 * 31) ^ c;
    }
    return "w" + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
  }

  function saveLock(value, kind) {
    var salt = randomSalt();
    return hashValue(value, salt).then(function (hash) {
      writeJSON(LOCK_KEY, { v: 1, kind: kind, salt: salt, hash: hash, at: Date.now() });
      return true;
    });
  }

  function clearLock() {
    store(LOCK_KEY, null);
  }

  function buildGate() {
    var host = el("div", "gp-gate");
    host.id = "gp-gate";
    host.hidden = true;
    host.innerHTML =
      '<div class="gp-gate-card" role="dialog" aria-modal="true" aria-labelledby="gp-gate-title">' +
      '<div class="gp-gate-mark" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="4" y="10" width="16" height="10" rx="2.4"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>' +
      "</div>" +
      '<h2 id="gp-gate-title">Locked</h2>' +
      '<p class="gp-gate-sub" id="gp-gate-sub">Enter your PIN to open Game Paradise.</p>' +
      '<form class="gp-gate-form" autocomplete="off">' +
      '<input class="gp-gate-input" id="gp-gate-input" type="password" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="PIN" aria-label="PIN or password" />' +
      '<button type="submit" class="gp-gate-go">Unlock</button>' +
      "</form>" +
      '<p class="gp-gate-msg" id="gp-gate-msg"></p>' +
      '<button type="button" class="gp-gate-reset" id="gp-gate-reset">Forgot it? Remove the lock</button>' +
      "</div>";
    document.body.appendChild(host);

    var form = host.querySelector(".gp-gate-form");
    var input = host.querySelector("#gp-gate-input");
    var msg = host.querySelector("#gp-gate-msg");
    var lock = readLock() || {};
    if (lock.kind === "pin") {
      input.setAttribute("maxlength", "12");
    } else {
      input.setAttribute("inputmode", "text");
      input.placeholder = "Password";
      host.querySelector("#gp-gate-sub").textContent = "Enter your password to open Game Paradise.";
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var value = input.value || "";
      if (!value) return;
      var current = readLock();
      if (!current) {
        unlockGate();
        return;
      }
      hashValue(value, current.salt).then(function (hash) {
        if (hash === current.hash) {
          input.value = "";
          unlockGate();
          return;
        }
        msg.textContent = "That is not it. Try again.";
        host.classList.remove("is-shake");
        void host.offsetWidth;
        host.classList.add("is-shake");
        input.value = "";
        input.focus();
      });
    });

    host.querySelector("#gp-gate-reset").addEventListener("click", function () {
      clearLock();
      msg.textContent = "";
      unlockGate();
    });

    return host;
  }

  function showGate() {
    if (!readLock()) return false;
    if (!gate) gate = buildGate();
    gate.hidden = false;
    gateOpen = true;
    setTimeout(function () {
      var input = gate.querySelector("#gp-gate-input");
      if (input) input.focus();
    }, 60);
    return true;
  }

  function unlockGate() {
    gateOpen = false;
    if (gate) gate.hidden = true;
    maybeStartTour();
  }

  function lockNow() {
    if (!readLock()) return false;
    return showGate();
  }

  /* ---------------------------------------------------------------------
     Tour: the steps
     --------------------------------------------------------------------- */

  var TOUR = [];
  var spot = null;

  function spotlight(selector) {
    var target = selector ? document.querySelector(selector) : null;
    if (!target) {
      hideSpot();
      return;
    }
    if (!spot) {
      spot = el("div", "gp-tour-spot");
      document.body.appendChild(spot);
    }
    var rect = target.getBoundingClientRect();
    var pad = 8;
    spot.style.left = Math.max(4, rect.left - pad) + "px";
    spot.style.top = Math.max(4, rect.top - pad) + "px";
    spot.style.width = Math.min(window.innerWidth - 8, rect.width + pad * 2) + "px";
    spot.style.height = Math.min(window.innerHeight - 8, rect.height + pad * 2) + "px";
    spot.classList.add("is-on");
  }

  function hideSpot() {
    if (spot) spot.classList.remove("is-on");
  }

  /* The presets carry the page's real title ("Home - Classroom", "Untitled
     document - Google Docs"); the picker wants the short name a glance can
     read, so these are the labels it shows. */
  var CLOAK_LABELS = {
    classroom: "Classroom",
    drive: "Drive",
    docs: "Docs",
    gmail: "Gmail",
    youtube: "YouTube",
    google: "Google",
    newtab: "New tab",
    calendar: "Calendar",
    sites: "Sites",
    slides: "Slides",
    sheets: "Sheets",
    khanacademy: "Khan Academy",
    quizlet: "Quizlet",
    duolingo: "Duolingo",
    wikipedia: "Wikipedia",
    clipchamp: "Clipchamp"
  };

  function cloakLabel(id) {
    if (CLOAK_LABELS[id]) return CLOAK_LABELS[id];
    var presets = cloakPresets() || {};
    var title = presets[id] && presets[id].title;
    if (title) return String(title).split(/[|-]/)[0].trim().slice(0, 18);
    return String(id || "").replace(/[-_]+/g, " ");
  }

  function stepIcon(paths) {
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round">' +
      (paths || "") +
      "</svg>"
    );
  }

  function buildTourSteps() {
    var steps = [];

    steps.push({
      icon: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
      title: "Welcome to Game Paradise",
      body:
        "A whole desktop in a browser tab: games, a browser, movies and chat. " +
        "Five short screens and it is yours.",
      next: "Get started",
      action: hideSpot
    });

    steps.push({
      icon: '<rect x="3" y="4.5" width="18" height="15" rx="2.4"/><circle cx="8.6" cy="9.6" r="1.5"/><path d="m4.4 16.6 4.4-4.2 3.2 3.1 3-3.2 4.6 4.3"/>',
      title: "Make it yours",
      body:
        "Pick a wallpaper. All forty-two from the old build are here, and the same grid waits in Settings.",
      mount: function (host, api) {
        var list = window.GPWallpapers || [];
        var grid = el("div", "gp-tour-walls");
        var tiles = [];

        function stored() {
          var desk = desktop();
          if (desk && typeof desk.wallpaper === "function") {
            try {
              return desk.wallpaper() || "";
            } catch (error) {
              return "";
            }
          }
          return "";
        }

        function mark(url) {
          tiles.forEach(function (tile) {
            tile.classList.toggle("is-on", tile.getAttribute("data-url") === url);
          });
        }

        function tile(name, url) {
          var button = el("button", "gp-tour-wall");
          button.type = "button";
          button.title = name;
          button.setAttribute("data-url", url || "");
          if (url) button.style.backgroundImage = 'url("' + url + '")';
          else button.classList.add("is-none");
          var label = el("span", "gp-tour-wall-name");
          label.textContent = name;
          button.appendChild(label);
          button.addEventListener("click", function () {
            var desk = desktop();
            if (desk && typeof desk.wallpaper === "function") {
              try {
                desk.wallpaper(url || "");
              } catch (error) {
                /* the desktop is not up yet */
              }
            }
            mark(url || "");
            api.message("Wallpaper set to " + name + ".", false);
          });
          tiles.push(button);
          grid.appendChild(button);
        }

        tile("Default", "");
        list.forEach(function (item) {
          if (item && item.url) tile(item.name || "Wallpaper", item.url);
        });
        host.appendChild(grid);
        mark(stored());
        api.hint = "Saved the moment you click one.";
      },
      action: hideSpot
    });

    steps.push({
      icon: '<path d="M12 3.2s6.2 5.6 6.2 10.2a6.2 6.2 0 0 1-12.4 0C5.8 8.8 12 3.2 12 3.2Z"/>',
      title: "Disguise the tab",
      body:
        "A glance at the tab shows a classroom, a drive, a document. Pick one, or take None and the games mark comes back.",
      mount: function (host, api) {
        var presets = cloakPresets();
        var grid = el("div", "gp-tour-cloaks");
        var tiles = [];

        function mark() {
          var current = cloakCurrent();
          tiles.forEach(function (tile) {
            var id = tile.getAttribute("data-id");
            var on = id === "none" ? !current : id === current;
            tile.classList.toggle("is-on", on);
            tile.setAttribute("aria-pressed", on ? "true" : "false");
          });
          api.hint = "The tab reads: " + document.title;
        }

        function tile(id, title, icon) {
          var button = el("button", "gp-tour-cloak");
          button.type = "button";
          button.setAttribute("data-id", id || "none");
          var badge = el("span", "gp-tour-cloak-icon");
          if (icon) badge.style.backgroundImage = 'url("' + icon + '")';
          else badge.innerHTML = stepIcon('<rect x="3" y="5" width="18" height="14" rx="2.2"/><path d="M3 9h18"/>');
          var name = el("span", "gp-tour-cloak-name");
          name.textContent = title;
          button.appendChild(badge);
          button.appendChild(name);
          button.addEventListener("click", function () {
            if (id) cloakApply(id);
            else cloakNone();
            mark();
          });
          tiles.push(button);
          grid.appendChild(button);
        }

        tile("", "None", "");
        if (presets) {
          Object.keys(presets).forEach(function (id) {
            tile(id, cloakLabel(id), presets[id].icon);
          });
        }
        host.appendChild(grid);
        mark();
      },
      action: hideSpot
    });

    steps.push({
      icon: '<rect x="4.4" y="10.4" width="15.2" height="9.6" rx="2.4"/><path d="M8.2 10.4V7.6a3.8 3.8 0 0 1 7.6 0v2.8"/>',
      title: "Lock it, if you want",
      body:
        "A PIN or a password, asked for every time the page loads. Leave both boxes empty and nothing changes.",
      mount: function (host, api) {
        var wrap = el("div", "gp-tour-form");
        var lock = readLock();
        wrap.innerHTML =
          '<label class="gp-tour-label">Type' +
          '<select class="gp-tour-select" id="gp-tour-kind">' +
          '<option value="pin">PIN (4-8 digits)</option>' +
          '<option value="password">Password</option>' +
          "</select></label>" +
          '<input class="gp-tour-input" id="gp-tour-secret" type="password" autocomplete="new-password" placeholder="PIN" />' +
          '<input class="gp-tour-input" id="gp-tour-secret2" type="password" autocomplete="new-password" placeholder="Type it again" />' +
          '<p class="gp-tour-msg" id="gp-tour-lock-msg"></p>' +
          '<div class="gp-tour-row">' +
          '<button type="button" class="gp-tour-btn" id="gp-tour-lock-save">Save</button>' +
          '<button type="button" class="gp-tour-btn is-ghost" id="gp-tour-lock-clear">Remove lock</button>' +
          "</div>";
        host.appendChild(wrap);

        var kind = wrap.querySelector("#gp-tour-kind");
        var one = wrap.querySelector("#gp-tour-secret");
        var two = wrap.querySelector("#gp-tour-secret2");
        var msg = wrap.querySelector("#gp-tour-lock-msg");
        var save = wrap.querySelector("#gp-tour-lock-save");
        var clear = wrap.querySelector("#gp-tour-lock-clear");

        function syncKind() {
          var pin = kind.value === "pin";
          one.placeholder = pin ? "PIN" : "Password";
          two.placeholder = pin ? "PIN again" : "Password again";
          one.setAttribute("inputmode", pin ? "numeric" : "text");
        }
        kind.addEventListener("change", syncKind);
        syncKind();

        if (lock) {
          msg.textContent = "A " + (lock.kind === "pin" ? "PIN" : "password") + " is already set.";
          clear.disabled = false;
        } else {
          clear.disabled = true;
        }

        save.addEventListener("click", function () {
          var value = (one.value || "").trim();
          var again = (two.value || "").trim();
          var isPin = kind.value === "pin";
          if (!value) {
            msg.textContent = "Type one first, or leave both boxes empty.";
            one.focus();
            return;
          }
          if (isPin && !/^\d{4,8}$/.test(value)) {
            msg.textContent = "A PIN is 4 to 8 digits.";
            one.focus();
            return;
          }
          if (!isPin && value.length < 4) {
            msg.textContent = "Use at least 4 characters.";
            one.focus();
            return;
          }
          if (value !== again) {
            msg.textContent = "The two boxes do not match.";
            two.focus();
            return;
          }
          saveLock(value, isPin ? "pin" : "password").then(function () {
            one.value = "";
            two.value = "";
            clear.disabled = false;
            msg.textContent =
              (isPin ? "PIN" : "Password") + " saved. It is asked for the next time this page loads.";
            msg.classList.add("is-ok");
          });
        });

        clear.addEventListener("click", function () {
          clearLock();
          one.value = "";
          two.value = "";
          clear.disabled = true;
          msg.classList.remove("is-ok");
          msg.textContent = "Lock removed. The site opens without asking.";
        });

        api.hint = lock ? "Changing it replaces the old one." : "Empty boxes mean no lock.";
      },
      leave: function () {
        return true;
      },
      action: hideSpot
    });

    steps.push({
      icon: '<path d="m20 6.5-11 11-5-5"/>',
      title: "That is the tour",
      body:
        "Steam has the games, the browser has the rest, and a right-click on the desktop brings the settings back.",
      next: "Start playing",
      action: hideSpot
    });

    return steps;
  }

  function escapeHTML(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------------------------------------------------------------------
     Tour: the overlay
     --------------------------------------------------------------------- */

  var tour = null;
  var index = 0;

  function isTourOpen() {
    return !!(tour && !tour.hidden);
  }

  function buildTour() {
    TOUR = buildTourSteps();

    var host = el("div", "gp-tour");
    host.id = "gp-tour";
    host.hidden = true;
    host.innerHTML =
      '<div class="gp-tour-card" role="dialog" aria-modal="true" aria-labelledby="gp-tour-title">' +
      '<div class="gp-tour-head">' +
      '<span class="gp-tour-icon" id="gp-tour-icon" aria-hidden="true"></span>' +
      '<button type="button" class="gp-tour-skip" id="gp-tour-skip">Skip</button>' +
      "</div>" +
      '<h2 class="gp-tour-title" id="gp-tour-title"></h2>' +
      '<p class="gp-tour-text" id="gp-tour-body"></p>' +
      '<div class="gp-tour-slot" id="gp-tour-slot"></div>' +
      '<p class="gp-tour-hint" id="gp-tour-hint"></p>' +
      '<div class="gp-tour-foot">' +
      '<div class="gp-tour-dots" id="gp-tour-dots" aria-hidden="true"></div>' +
      '<div class="gp-tour-actions">' +
      '<button type="button" class="gp-tour-btn is-ghost" id="gp-tour-back">Back</button>' +
      '<button type="button" class="gp-tour-btn" id="gp-tour-next">Next</button>' +
      "</div>" +
      "</div>" +
      "</div>";
    document.body.appendChild(host);

    host.querySelector("#gp-tour-next").addEventListener("click", next);
    host.querySelector("#gp-tour-back").addEventListener("click", back);
    host.querySelector("#gp-tour-skip").addEventListener("click", finish);
    host.addEventListener("click", function (event) {
      if (event.target === host) finish();
    });

    document.addEventListener("keydown", function (event) {
      if (!isTourOpen()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        next();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        back();
      }
    });

    window.addEventListener("resize", function () {
      if (!isTourOpen()) return;
      var step = TOUR[index];
      if (step && step.selector) spotlight(step.selector);
    });

    return host;
  }

  function paint() {
    var step = TOUR[index];
    if (!step || !tour) return;

    tour.querySelector("#gp-tour-icon").innerHTML = stepIcon(step.icon);
    tour.querySelector("#gp-tour-title").textContent = step.title;
    tour.querySelector("#gp-tour-body").textContent = step.body || "";

    var slot = tour.querySelector("#gp-tour-slot");
    slot.innerHTML = "";
    var hint = tour.querySelector("#gp-tour-hint");
    hint.textContent = "";
    hint.classList.remove("is-bad", "is-ok");

    if (typeof step.mount === "function") {
      var api = {
        message: function (text, bad) {
          var node = tour.querySelector("#gp-tour-hint");
          node.textContent = text || "";
          node.classList.toggle("is-bad", !!bad);
          node.classList.toggle("is-ok", !bad);
        },
        hint: ""
      };
      step.mount(slot, api);
      if (api.hint) hint.textContent = api.hint;
    }

    slot.scrollTop = 0;

    var back = tour.querySelector("#gp-tour-back");
    back.disabled = index === 0;
    back.hidden = index === 0;

    var nextBtn = tour.querySelector("#gp-tour-next");
    nextBtn.textContent = step.next || (index === TOUR.length - 1 ? "Finish" : "Next");

    var dots = tour.querySelector("#gp-tour-dots");
    dots.innerHTML = "";
    for (var i = 0; i < TOUR.length; i++) {
      var dot = el("i");
      if (i === index) dot.classList.add("is-on");
      dots.appendChild(dot);
    }

    if (step.selector) spotlight(step.selector);
    else hideSpot();

    if (typeof step.action === "function") {
      try {
        step.action();
      } catch (error) {
        /* never let a step break the tour */
      }
    }
  }

  function open(startAt) {
    if (!tour) tour = buildTour();
    TOUR = buildTourSteps();
    index = Math.max(0, Math.min(TOUR.length - 1, Number(startAt) || 0));
    tour.hidden = false;
    paint();
    var nextBtn = tour.querySelector("#gp-tour-next");
    try {
      nextBtn.focus({ preventScroll: true });
    } catch (error) {
      /* ignore */
    }
    return true;
  }

  function next() {
    var step = TOUR[index];
    if (step && typeof step.leave === "function" && step.leave() === false) return;
    if (index >= TOUR.length - 1) {
      finish();
      return;
    }
    index++;
    paint();
  }

  function back() {
    if (index <= 0) return;
    index--;
    paint();
  }

  function finish() {
    store(TOUR_KEY, "done");
    store(SEEN_KEY, "done");
    hideSpot();
    if (tour) tour.hidden = true;
  }

  /* ---------------------------------------------------------------------
     Settings card
     --------------------------------------------------------------------- */

  function settingsCard() {
    var settings = document.getElementById("settings");
    if (!settings) return;
    if (settings.querySelector("[data-gp-setup]")) return;

    var card = el("div", "g4mes-card gp-setup-card");
    card.setAttribute("data-gp-setup", "1");
    var lock = readLock();
    var presets = cloakPresets() || {};
    var preset = presets[cloakCurrent()] || null;
    card.innerHTML =
      '<div class="settings-card-head">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>' +
      "<h3>Setup</h3></div>" +
      '<p class="gp-setup-note">The tour, the optional app lock and the tab disguise.</p>' +
      '<div class="gp-setup-row"><span>Tour</span>' +
      '<button type="button" class="gp-setup-btn" data-act="tour">Start the tour</button></div>' +
      '<div class="gp-setup-row"><span>App lock</span>' +
      '<button type="button" class="gp-setup-btn" data-act="lock">' +
      (lock ? "Change it" : "Set a PIN or password") +
      "</button></div>" +
      '<div class="gp-setup-row"><span>Tab disguise</span>' +
      '<button type="button" class="gp-setup-btn" data-act="disguise">' +
      (preset ? escapeHTML(preset.title) : "Choose one") +
      "</button></div>";

    card.addEventListener("click", function (event) {
      var btn = event.target.closest("[data-act]");
      if (!btn) return;
      var act = btn.getAttribute("data-act");
      if (act === "tour") open(0);
      else if (act === "lock") open(3);
      else if (act === "disguise") open(2);
    });

    var grid = settings.querySelector(".g4mes-grid");
    if (grid) grid.insertBefore(card, grid.firstChild);
    else settings.insertBefore(card, settings.firstChild);
  }

  /* ---------------------------------------------------------------------
     Boot
     --------------------------------------------------------------------- */

  var bootTries = 0;

  function maybeStartTour() {
    if (gateOpen) return;
    if (store(TOUR_KEY) === "done") return;
    /* Wait for the desktop (and its boot animation) before covering it. */
    bootTries++;
    if (!document.documentElement.classList.contains("gp-os") && bootTries < 20) {
      setTimeout(maybeStartTour, 500);
      return;
    }
    if (document.querySelector(".gp-intro") && bootTries < 40) {
      setTimeout(maybeStartTour, 500);
      return;
    }
    setTimeout(function () {
      if (gateOpen || isTourOpen()) return;
      open(0);
    }, 600);
  }

  function boot() {
    settingsCard();
    setInterval(settingsCard, 4000);

    if (showGate()) return;
    maybeStartTour();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  /* A public handle, for the settings card, the console and debugging. */
  window.GPTour = {
    open: open,
    close: finish,
    reset: function () {
      store(TOUR_KEY, null);
      store(SEEN_KEY, null);
    },
    steps: function () {
      return buildTourSteps().map(function (step) {
        return step.title;
      });
    }
  };

  window.GPAppLock = {
    has: function () {
      return !!readLock();
    },
    lock: lockNow,
    clear: clearLock,
    kind: function () {
      var lock = readLock();
      return lock ? lock.kind : null;
    }
  };

  /* The cloak is the site's own; this is only a handle on it. */
  window.GPTabDisguise = {
    list: function () {
      var presets = cloakPresets() || {};
      return Object.keys(presets).map(function (id) {
        return { id: id, title: presets[id].title, icon: presets[id].icon };
      });
    },
    get: function () {
      return cloakCurrent() || null;
    },
    set: function (id) {
      cloakApply(id);
      return cloakCurrent() || null;
    },
    clear: cloakNone,
    none: cloakNone
  };
})();
