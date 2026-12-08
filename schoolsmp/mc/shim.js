/* tiny shim so the shared proxy engine file (mc/proxy.js) runs on this site */
(function () {
  var P = "gpmc:";
  self.OS = {
    cfg: { proxyTestUrl: "https://example.com/" },
    toast: function (m) { self.MC && MC.toast && MC.toast(m); },
    S: {
      get: function (k, d) { try { var v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
      set: function (k, v) { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) {} }
    }
  };
})();
