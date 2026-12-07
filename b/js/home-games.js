/*
 * The home screen's game row and the Steam hero rotate through the same
 * "peak" shortlist, so the front page always shows the games people actually
 * open. URLs and covers are the same CDN files the library loads, kept here so
 * the row paints before any feed request finishes.
 *
 * window.GP_PEAK is the list; window.GPHome.render(start) paints the row.
 */
(function () {
  "use strict";

  var CDN = "https://cdn.jsdelivr.net/gh/";

  var PEAK = [
    {
      name: "Roblox",
      url: CDN + "zennedu/hydra@main/gmes/roblox.html",
      img: CDN + "zennedu/hydra@main/thumbs/roblox.avif"
    },
    {
      name: "Escape Road 3",
      url: CDN + "freebuisness/html@main/792-fix2.html",
      img: CDN + "freebuisness/covers@main/792.png"
    },
    {
      name: "Minecraft",
      url: CDN + "freebuisness/html@main/181-fix.html",
      img: CDN + "freebuisness/covers@main/181.png"
    },
    {
      name: "Minecraft Launcher",
      url: CDN + "NotSN41L/BeaconLauncher.github.io@main/index.html",
      img: "assets/minecraft-launcher.webp",
      banner: "assets/minecraft-launcher-banner.jpg"
    },
    {
      name: "Geometry Dash",
      url: CDN + "freebuisness/html@main/868-F3.html",
      img: CDN + "freebuisness/covers@main/868.png"
    },
    {
      name: "OneShot",
      url: CDN + "carbonicality/ChickenKingsVault@main/g4mesfiles/oneshotgame.html",
      img: CDN + "daknux/covers@main/270.png"
    },
    {
      name: "Plague Inc",
      url: CDN + "freebuisness/html@main/805-fix.html",
      img: CDN + "freebuisness/covers@main/805.png"
    },
    {
      name: "FIFA 11",
      url: CDN + "freebuisness/html@main/685-fix2.html",
      img: CDN + "freebuisness/covers@main/685.png"
    },
    {
      name: "Basket Bros",
      url: CDN + "freebuisness/html@main/285-fix2.html",
      img: CDN + "freebuisness/covers@main/285.png"
    },
    {
      name: "Retro Bowl",
      url: CDN + "freebuisness/html@main/33-fix2.html",
      img: CDN + "freebuisness/covers@main/33.png"
    },
    {
      name: "1v1.LoL",
      url: CDN + "freebuisness/html@main/58-fix2.html",
      img: CDN + "freebuisness/covers@main/58.png"
    },
    {
      name: "Subway Surfers",
      url: CDN + "carbonicality/ChickenKingsVault@main/g4mesfiles/subwaysurfers.html",
      img: CDN + "a456pur/seraph@main/images/thumbnails/subwaysurfers.jpeg"
    },
    {
      name: "Slope",
      url: CDN + "freebuisness/html@main/198-fix2.html",
      img: CDN + "freebuisness/covers@main/198.png"
    },
    {
      name: "Among Us",
      url: CDN + "carbonicality/ChickenKingsVault@main/g4mesfiles/amongus.html",
      img: CDN + "zennedu/hydra@main/thumbs/among-us.avif"
    },
    {
      name: "OvO",
      url: CDN + "freebuisness/html@main/1-fix2.html",
      img: CDN + "freebuisness/covers@main/1.png"
    }
  ];

  var TILES = 6;
  var ROTATE_MS = 7000;
  var start = 0;

  function describe(game) {
    if (window.GPSteam && typeof GPSteam.describe === "function") return GPSteam.describe(game);
    return "";
  }

  function open(game) {
    var fn = window.openg4mes;
    if (typeof fn === "function") fn(game.name, game.url);
    else window.open(game.url, "_blank");
  }

  function tile(game) {
    var button = document.createElement("button");
    button.className = "g4mes-btn";
    button.type = "button";
    button.title = describe(game) || game.name;
    button.setAttribute("data-gp-peak", "1");

    var img = document.createElement("img");
    img.loading = "lazy";
    img.alt = game.name;
    img.src = game.img;
    img.addEventListener("error", function () {
      img.remove();
      button.classList.add("gp-peak-fallback");
      button.style.setProperty("--gp-peak-hue", String(hue(game.name)));
      var label = document.createElement("span");
      label.className = "gp-peak-initials";
      label.textContent = initials(game.name);
      button.appendChild(label);
    });

    var overlay = document.createElement("div");
    overlay.className = "overlay";
    var name = document.createElement("span");
    name.textContent = game.name;
    overlay.appendChild(name);

    button.appendChild(img);
    button.appendChild(overlay);
    button.addEventListener("click", function () {
      open(game);
    });
    return button;
  }

  function initials(name) {
    var parts = String(name).replace(/[^a-z0-9 ]/gi, " ").trim().split(/\s+/);
    if (!parts[0]) return "?";
    return (parts[0][0] + (parts[1] ? parts[1][0] : parts[0][1] || "")).toUpperCase();
  }

  function hue(name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    return h;
  }

  function render(at) {
    var row = document.getElementById("home-g4mes-row");
    if (!row) return false;
    start = ((at || 0) % PEAK.length + PEAK.length) % PEAK.length;
    var slice = [];
    for (var i = 0; i < TILES; i++) slice.push(PEAK[(start + i) % PEAK.length]);

    row.classList.add("gp-peak-swap");
    window.setTimeout(function () {
      row.textContent = "";
      slice.forEach(function (game) {
        row.appendChild(tile(game));
      });
      row.classList.remove("gp-peak-swap");
    }, row.children.length ? 180 : 0);
    return true;
  }

  function startRotation() {
    var row = document.getElementById("home-g4mes-row");
    if (!row) return;

    /* The page builds this row itself once its stash requests settle, which
       would replace the rotation a second after it appears. Take the function
       over and put the row back if anything else fills it. */
    if (typeof window.renderHomeG4mes === "function") {
      window.renderHomeG4mes = function () {
        render(start);
      };
    }
    render(0);

    if (window.MutationObserver) {
      var restoring = false;
      var observer = new MutationObserver(function () {
        if (restoring) return;
        if (!row.children.length || row.querySelector("[data-gp-peak]")) return;
        restoring = true;
        window.setTimeout(function () {
          restoring = false;
          render(start);
        }, 250);
      });
      observer.observe(row, { childList: true });
    }
    window.setInterval(function () {
      if (document.hidden) return;
      var row = document.getElementById("home-g4mes-row");
      if (!row || !row.offsetParent) return;
      render(start + 1);
    }, ROTATE_MS);
  }

  window.GP_PEAK = PEAK;
  window.GPHome = { render: render, pool: PEAK };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startRotation);
  } else {
    startRotation();
  }
})();
