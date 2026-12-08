/* Minecraft site */
(function () {
  "use strict";
  var C = self.MC_CFG, S = OS.S;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var view = $("#view"), timers = [];
  function later(f, ms) { var id = setTimeout(f, ms); timers.push(id); return id; }
  function clear() { timers.forEach(clearTimeout); timers = []; }

  /* config -> page */
  document.documentElement.style.setProperty("--acc", C.accent || "#3ddc84");
  document.title = C.serverName; $("#bn").textContent = C.serverName;
  var MC = self.MC = { toast: function (m) { var t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(MC._t); MC._t = setTimeout(function () { t.classList.remove("show"); }, 2200); } };

  function copy(text, btn, done) {
    function ok() { MC.toast("Copied " + text); if (btn) { var o = btn.innerHTML; btn.classList.add("ok"); btn.querySelector("b") && (btn.querySelector("b").textContent = "COPIED!"); setTimeout(function () { btn.classList.remove("ok"); btn.innerHTML = o; }, 1400); } }
    function fb() { var t = el("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); ok(); } catch (e) { MC.toast("Copy failed: " + text); } t.remove(); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fb); else fb();
  }

  /* ---------------- clients dropdown ---------------- */
  var dd = $("#dd"), ddm = $("#ddm");
  function drawDd() {
    ddm.innerHTML = "";
    JOIN.forEach(function (c) {
      var b = el("button", "", "<b>" + c.name + "</b><small>" + c.note + "</small>");
      b.onclick = function () { dd.classList.remove("open"); openBlank(c.url); };
      ddm.appendChild(b);
    });
  }
  $("#ddb").onclick = function (e) { e.stopPropagation(); dd.classList.toggle("open"); };
  document.addEventListener("click", function (e) { if (!e.target.closest("#dd")) dd.classList.remove("open"); });

  /* ---------------- views ---------------- */
  var CUBE = '<svg class="cube" viewBox="0 0 100 100"><path d="M50 8l38 20v44L50 92 12 72V28z" fill="#8b5a2b"/><path d="M50 8l38 20-38 20-38-20z" fill="#5fe08f"/><path d="M12 28l38 20v44L12 72z" fill="#6b4220"/><path d="M12 28l38 20v8L12 36z" fill="#3fbf6e"/><path d="M50 48l38-20v8L50 56z" fill="#4fd081"/><g fill="rgba(0,0,0,.18)"><rect x="22" y="52" width="8" height="8"/><rect x="34" y="62" width="8" height="8"/><rect x="62" y="56" width="8" height="8"/><rect x="72" y="46" width="6" height="6"/></g></svg>';
  var DISCORD = '<svg viewBox="0 0 127.14 96.36"><path d="M107.7 8.07A105.15 105.15 0 0 0 81.47 0a72.06 72.06 0 0 0-3.36 6.83 97.68 97.68 0 0 0-29.11 0A72.37 72.37 0 0 0 45.64 0a105.89 105.89 0 0 0-26.25 8.09C2.79 32.65-1.71 56.6.54 80.21a105.73 105.73 0 0 0 32.17 16.15 77.7 77.7 0 0 0 6.89-11.11 68.42 68.42 0 0 1-10.85-5.18c.91-.66 1.8-1.34 2.66-2a75.57 75.57 0 0 0 64.32 0c.87.71 1.76 1.39 2.66 2a68.68 68.68 0 0 1-10.87 5.19 77 77 0 0 0 6.89 11.1 105.25 105.25 0 0 0 32.19-16.14c2.64-27.38-4.51-51.11-18.9-72.15zM42.45 65.69C36.18 65.69 31 60 31 53s5-12.74 11.43-12.74S54 46 53.89 53s-5.05 12.69-11.44 12.69zm42.24 0C78.41 65.69 73.25 60 73.25 53s5-12.74 11.44-12.74S96.23 46 96.12 53s-5.04 12.69-11.43 12.69z"/></svg>';

  function home() {
    var d = el("div", "", "");
    d.innerHTML =
      '<div class="bento r1">' +
      '<div class="col"><div class="tile logo">' + CUBE + '<div class="nm"></div></div><button class="ip" id="ipb"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/></svg><b></b></button></div>' +
      '<div class="sw"><div class="tip">GO TO STORE</div><a class="tile store" href="#store"><div class="art"></div><h2>Store</h2><svg viewBox="0 0 160 100" style="position:absolute;right:6%;bottom:8%;width:42%"><g shape-rendering="crispEdges"><rect x="20" y="10" width="40" height="40" fill="#7e57c2"/><rect x="28" y="18" width="24" height="24" fill="#b39ddb"/><rect x="80" y="40" width="50" height="50" fill="#1a1325"/><rect x="90" y="50" width="12" height="12" fill="#6a3fb5"/><rect x="108" y="66" width="12" height="12" fill="#6a3fb5"/></g></svg></a></div>' +
      '<a class="tile discord" id="dc" target="_blank" rel="noopener"></a></div>' +
      '<div class="bento r2"><div class="tile jt" id="jt"><button class="joinbig" id="js">Join server</button></div>' +
      '<div class="tile join" id="jn"><div class="art"></div><h2>How To Join</h2><div class="f"><label>Server Name</label><div class="box"><span id="t1"></span><i class="caret"></i></div><label>Server Address</label><div class="box e"><span id="t2"></span></div></div><button class="go">Open the guide →</button></div></div>';
    $(".nm", d).textContent = C.serverName; $("#ipb b", d).textContent = C.serverAddress.toUpperCase();
    $("#ipb", d).onclick = function () { copy(C.serverAddress, this); };
    var dc = $("#dc", d); dc.href = C.discordUrl; dc.innerHTML = DISCORD + (C.discordMembers ? "<b>" + esc(C.discordMembers) + "</b><span><i></i>Discord Members</span>" : "<b style='font-size:30px'>Join our Discord</b><span><i></i>Tap to open</span>");
    $("#jn", d).onclick = function () { location.hash = "#guide"; };
    view.appendChild(d);
    /* typing effect in the How To Join tile */
    var t1 = $("#t1"), t2 = $("#t2"), i = 0, j = 0, caret = $(".caret");
    (function typeA() { if (!document.body.contains(t1)) return; if (i <= C.serverName.length) { t1.textContent = C.serverName.slice(0, i++); later(typeA, 90); } else later(function () { t2.after(caret); typeB(); }, 350); })();
    function typeB() { if (!document.body.contains(t2)) return; if (j <= C.serverAddress.length) { t2.textContent = C.serverAddress.slice(0, j++); later(typeB, 70); } }
    $("#js").onclick = chooser;
  }

  /* Join server: split chooser, each half opens its client in an about:blank tab */
  var JOIN = [
    { name: "Chromium Client", note: "Has mods", url: "https://s3.amazonaws.com/angelfern/index.html?route=%2Fsearch%3Fquery%3DaHR0cHM6Ly9iZWFjb25sYXVuY2hlci10ZW1wLnZlcmNlbC5hcHAvbWMvY2hyb21pdW0tY2xpZW50" },
    { name: "Minecraft 26.3", note: "Faster", url: "https://s3.amazonaws.com/angelfern/index.html?route=%2Fsearch%3Fquery%3DaHR0cHM6Ly9iZWFjb25sYXVuY2hlci10ZW1wLnZlcmNlbC5hcHAvbWMvMjYuMy13YXNtLw%253D%253D" }
  ];

  function openBlank(url) {
    var w = window.open("about:blank");
    if (!w) return MC.toast("Popup blocked: allow popups for this site");
    var doc = w.document;
    doc.title = "Classes"; doc.body.style.cssText = "margin:0;overflow:hidden;background:#000";
    var f = doc.createElement("iframe");
    f.style.cssText = "border:0;width:100vw;height:100vh;display:block";
    f.setAttribute("allow", "fullscreen; autoplay; clipboard-write; gamepad; microphone");
    f.setAttribute("allowfullscreen", "");
    f.src = url; doc.body.appendChild(f);
  }

  function chooser() {
    var m = el("div", "split");
    function close() { m.remove(); document.removeEventListener("keydown", key); window.removeEventListener("hashchange", close); }
    function key(e) { if (e.key === "Escape") close(); }
    JOIN.forEach(function (c) {
      var b = el("button", "half", "<b>" + c.name + "</b><span>" + c.note + "</span>");
      b.onclick = function () { openBlank(c.url); close(); };
      m.appendChild(b);
    });
    var x = el("button", "x", "✕"); x.setAttribute("aria-label", "Close"); x.onclick = close; m.appendChild(x);
    document.addEventListener("keydown", key); window.addEventListener("hashchange", close);
    document.body.appendChild(m);
  }

  function store() {
    var d = el("div", "pg store-pg", '<div class="big">🛒</div><h1>Store <span class="pill">BETA</span></h1><p class="lead" style="margin:10px auto 22px"></p><a class="btn pri" href="#home">Back home</a>');
    $(".lead", d).textContent = C.storeNote; view.appendChild(d);
  }

  function guide() {
    var d = el("div", "pg");
    d.innerHTML = '<h1>How To Join</h1><p class="lead">Follow the steps on the left. The game runs in your browser, no download needed.</p><div class="guide"><div class="steps"></div><div><div class="player" id="pl"><div class="launch"><b></b><span>Choose a client. It opens in a new tab.</span><div><button class="btn pri" id="go">Join server</button></div></div></div></div></div>';
    var steps = [
      ["Launch the client", "Press <b>Join server</b>, pick a client and wait for the game menu to appear."],
      ["Open Multiplayer", "On the title screen click <b>Multiplayer</b>, then <b>Add Server</b>."],
      ["Server Name", "Type <code></code> (any name works)."],
      ["Server Address", "Type <code></code> then press Done."],
      ["Join", "Select the server in the list and click <b>Join Server</b>."]
    ];
    var box = $(".steps", d);
    steps.forEach(function (s, i) { var st = el("div", "step", '<div class="n">' + (i + 1) + '</div><div><b>' + s[0] + "</b><span>" + s[1] + "</span></div>"); if (i === 2) $("code", st).textContent = C.serverName; if (i === 3) { $("code", st).textContent = C.serverAddress; var cb = el("button", "btn", "Copy"); cb.style.cssText = "margin-top:8px;padding:6px 14px;font-size:12px"; cb.onclick = function () { copy(C.serverAddress); }; $("span", st).appendChild(el("br")); $("span", st).appendChild(cb); } box.appendChild(st); });
    view.appendChild(d);
    $(".launch b", d).textContent = C.serverName;
    $("#go", d).onclick = chooser;
  }

  var routes = { home: home, guide: guide, store: store };
  function route() {
    clear(); var r = (location.hash || "#home").slice(1); if (!routes[r]) r = "home";
    view.innerHTML = ""; routes[r]();
    [].forEach.call(document.querySelectorAll("#links a"), function (a) { a.classList.toggle("on", a.dataset.r === r); });
    document.body.scrollTop = 0;
  }
  addEventListener("hashchange", route); drawDd(); route();
})();
