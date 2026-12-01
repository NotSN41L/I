/* ===== CONFIG: edit these ===== */
self.GP_CONFIG = {
  // Wisp servers, tried in order; the first one that answers is used.
  // "/wisp/" means the same host as the site.
  wispServers: ["wss://w.fowntain.me/connection/", "/wisp/"],

  // URL prefix the service worker routes through the engine.
  prefix: "/~/sj/",

  // Used when the address box does not contain a URL.
  search: "https://duckduckgo.com/?q={q}",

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
