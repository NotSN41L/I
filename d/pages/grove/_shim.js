/* Host shim for the Scholar Grove modules served from this folder.
   The modules are Grove's own files, unmodified apart from the two script tags
   that load this one. Grove expects its own origin for data: it asks /_o/...
   and /api/... on whatever host the page is on. This shim sends only those two
   prefixes to the Grove API host and leaves every other URL alone.

   It contains no interface: the module owns all of the markup, styles and
   behaviour; this file is network plumbing plus the asset-folder hint that
   Grove's own loader already supports (sessionStorage "__abg" / "__abgv"). */
(function () {
  var API = "https://sky-ndedu.cfd";
  try {
    var chosen = new URLSearchParams(location.search).get("api");
    if (/^https:\/\/[a-z0-9.-]+$/i.test(chosen || "")) API = chosen;
  } catch (error) {
    /* keep the default */
  }

  window.__GROVE_API = API;

  function path(url) {
    if (typeof url !== "string") return url;
    return url.indexOf(location.origin) === 0 ? url.slice(location.origin.length) : url;
  }

  function fix(url) {
    var value = path(url);
    if (typeof value !== "string") return url;
    if (value.indexOf("/_o/") === 0 || value.indexOf("/api/") === 0) return API + value;
    return url;
  }

  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      if (typeof input === "string") return nativeFetch.call(this, fix(input), init);
      if (input && input.url && fix(input.url) !== input.url) return nativeFetch.call(this, fix(input.url), init);
      return nativeFetch.call(this, input, init);
    };
  }

  if (window.XMLHttpRequest) {
    var open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      var args = Array.prototype.slice.call(arguments);
      args[1] = fix(url);
      return open.apply(this, args);
    };
  }

  ["HTMLMediaElement", "HTMLSourceElement", "HTMLImageElement", "HTMLIFrameElement"].forEach(function (name) {
    var ctor = window[name];
    if (!ctor || !ctor.prototype) return;
    var desc = Object.getOwnPropertyDescriptor(ctor.prototype, "src");
    if (!desc || !desc.set) return;
    Object.defineProperty(ctor.prototype, "src", {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function (value) {
        desc.set.call(this, fix(value));
      }
    });
  });

  var setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    return setAttribute.call(this, name, name === "src" ? fix(value) : value);
  };
})();
