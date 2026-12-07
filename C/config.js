/* ===== CONFIG: edit these ===== */
self.GP_CONFIG = {
  // Wisp servers, tried in order; the first one that answers is used.
  // "/wisp/" means the same host as the site.
  wispServers: ["wss://w.fowntain.me/connection/", "/wisp/"],

  // URL prefix the service worker routes through the engine.
  prefix: "/~/sj/",

  // Used when the address box does not contain a URL.
  search: "https://duckduckgo.com/?q={q}",

  // The "Links" tab in the Games app reads its mirror list from here; the
  // first URL that answers wins. Either file works:
  //   links.locked.json - the whole list XOR-ed and base64-ed inside a JSON,
  //                       so no URL is readable in the repository
  //   links.json        - the same list as plain, editable JSON
  // Host your own copy in any GitHub repo and jsDelivr will serve it:
  //   backlinkSources: ["https://cdn.jsdelivr.net/gh/USER/REPO@main/links.locked.json"]
  // Rebuild the locked file after editing links.json with:
  //   node scripts/links-tool.mjs encrypt gp2/links.json gp2/links.locked.json
  backlinkSources: [
    "https://cdn.jsdelivr.net/gh/NotSN41L/newtestingstuff@main/unessentialparticles.txt",
    "links.locked.json",
    "links.json"
  ],

  // Key used to decrypt links.locked.json (the file carries it too).
  backlinkKey: "quaix",

  // Home screen tiles.
  home: [
    { name: "Example", url: "example.com" },
    { name: "Google", url: "google.com" },
    { name: "YouTube", url: "youtube.com" },
    { name: "Reddit", url: "reddit.com" },
    { name: "Roblox", url: "roblox.com" },
    { name: "Eaglercraft", url: "eaglercraft.com" },
    { name: "Wikipedia", url: "wikipedia.org" },
    { name: "Discord", url: "discord.com" }
  ],

  // Blocked hosts and their subdomains. Matched silently.
  blockHosts: [
    "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "redtube.com",
    "youporn.com", "spankbang.com", "eporner.com", "brazzers.com", "onlyfans.com",
    "chaturbate.com", "stripchat.com", "livejasmin.com", "bongacams.com", "cam4.com",
    "hentaihaven.xxx", "nhentai.net", "e-hentai.org", "rule34.xxx", "gelbooru.com",
    "motherless.com", "txxx.com", "beeg.com", "tnaflix.com", "hclips.com",
    "yourporn.sexy", "javhd.com", "javbus.com", "sextb.net", "missav.com",
    "bet365.com", "draftkings.com", "fanduel.com", "stake.com", "roobet.com",
    "1xbet.com", "betway.com", "bovada.lv"
  ],

  // Blocked phrases, checked against search queries only.
  blockPhrases: [
    "porn", "porno", "nsfw", "xxx", "hentai", "nude", "nudes", "naked",
    "sex video", "sex videos", "onlyfans", "camgirl", "escort", "milf",
    "rule34", "bukakke", "bukkake", "incest porn", "child porn", "cp link",
    "gore video", "beheading video", "bestiality", "zoophilia"
  ],

  // Ad / tracker hosts dropped from proxied pages.
  adHosts: [
    "doubleclick.net", "googlesyndication.com", "googleadservices.com",
    "adnxs.com", "criteo.com", "taboola.com", "outbrain.com", "pubmatic.com",
    "rubiconproject.com", "openx.net", "adform.net", "smartadserver.com",
    "popads.net", "propellerads.com", "onclickads.net", "adsterra.com",
    "hilltopads.net", "rollerads.com", "exoclick.com", "juicyads.com",
    "trafficjunky.com", "mgid.com", "revcontent.com", "zedo.com",
    "scorecardresearch.com", "quantserve.com"
  ]
};
/* ===== END CONFIG ===== */
