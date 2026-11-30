/* ===== CONFIG: edit these ===== */
/* Every path below is derived from the folder this file is served from, so
 * the very same build works at the root of a host AND under a CDN subpath
 * such as /gh/user/game.paradise@latest/ (jsDelivr). */
(function () {
  var here = (typeof document !== "undefined" && document.baseURI) || self.location.href;
  var base = "/";
  try {
    var dir = new URL("./", here).pathname;
    base = dir.charAt(dir.length - 1) === "/" ? dir : dir + "/";
  } catch (e) {
    base = "/";
  }

  /* The jsDelivr copy of this build. After a GitHub rename, change only
   * these two values: every generated link and the links.json fetch follow
   * them, so nothing else in the site hard-codes the account name. */
  var CDN_REPO = "Zalecishavocwasmttaken/I";
  var CDN_REF = "latest";
  var cdnBase = "https://cdn.jsdelivr.net/gh/" + CDN_REPO + "@" + CDN_REF + "/";

  self.GP_CONFIG = {
    // Where the build lives ("/" on a normal host, "/gh/user/repo@ref/" on a CDN).
    base: base,

    // Public copy on jsDelivr (see CDN_REPO above).
    cdnRepo: CDN_REPO,
    cdnRef: CDN_REF,
    cdnBase: cdnBase,

    // Pinned at the top of Links -> Direct: never proxied, each one opens in
    // an about:blank window like the rest of that list.
    featuredLinks: [
      {
        name: "achroma",
        url: "https://cdn.jsdelivr.net/gh/Zalecishavocwasmttaken/svg@main/app.svg",
        note: "Games hub"
      },
      {
        name: "game.paradise",
        url: cdnBase + "index.svg",
        note: "This site on jsDelivr"
      }
    ],

    // Wisp servers, tried in order; the first one that answers is used.
    // The public one is first so a CDN build (which has no /wisp/ endpoint)
    // does not wait on the local probe.
    wispServers: ["wss://w.fowntain.me/connection/", base + "wisp/"],

    // URL prefix the service worker routes through the engine.
    prefix: base + "~/sj/",

    // Used when the address box does not contain a URL.
    search: "https://duckduckgo.com/?q={q}",

    // Hosts that never go through the proxy; they load straight into a frame.
    // roblox.com is the bundled WebBlox app: Scramjet cannot run Roblox's
    // networking stack, which is what used to break it.
    directHosts: ["roblox.com"],

    // Bundled page that roblox.com opens (relative to this build).
    robloxApp: "roblox/index.html",

    // Home screen tiles.
    home: [
      { name: "Example", url: "example.com" },
      { name: "DuckDuckGo", url: "duckduckgo.com" },
      { name: "YouTube", url: "youtube.com" },
      { name: "Reddit", url: "reddit.com" },
      { name: "Roblox", url: "roblox.com" },
      { name: "Eaglercraft", url: "eaglercraft.com" },
      { name: "Wikipedia", url: "wikipedia.org" },
      { name: "Discord", url: "discord.com" }
    ],

    /* ---------------- silent blocklist ----------------
     * Never shown anywhere in the interface. A blocked navigation simply
     * goes nowhere; blocked subresources are answered empty. Matched on the
     * host and its subdomains.
     */
    blockHosts: [
      /* adult */
      "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "xhamster.desi",
      "redtube.com", "youporn.com", "spankbang.com", "eporner.com", "brazzers.com",
      "onlyfans.com", "fansly.com", "chaturbate.com", "stripchat.com",
      "livejasmin.com", "bongacams.com", "cam4.com", "camsoda.com", "camster.com",
      "myfreecams.com", "manyvids.com", "cliphunter.com", "hqporner.com",
      "porntrex.com", "thumbzilla.com", "tubegalore.com", "xozilla.com",
      "drtuber.com", "extremetube.com", "keezmovies.com", "porn.com",
      "pornhd.com", "pornone.com", "pornpics.com", "sex.com", "sexvid.xxx",
      "sunporno.com", "vporn.com", "zbporn.com", "3movs.com", "alotporn.com",
      "amateurtv.com", "analdin.com", "ass4all.com", "bangbros.com",
      "bdsmstreak.com", "befuck.com", "boundhub.com", "bullyland.com",
      "definebabe.com", "desiporn.tv", "dirtyroulette.com", "ebod.tv",
      "empflix.com", "eroticmv.com", "fapdu.com", "fapster.xxx", "fetlife.com",
      "flirt4free.com", "freeones.com", "fuck.com", "fullporner.com",
      "ghettotube.com", "gotporn.com", "hdsex.org", "hdzog.com",
      "hellporno.com", "hqbutt.com", "iceporn.com", "imagefap.com",
      "javbangers.com", "javfinder.com", "javhd.com", "javbus.com", "javhub.net",
      "jav.land", "javsex.net", "kink.com", "letsjerk.is", "lubetube.com",
      "madthumbs.com", "mature.nl", "morazzia.com", "moviefap.com",
      "nhentai.net", "e-hentai.org", "exhentai.org", "hentaihaven.xxx",
      "hentai2read.com", "hentaifox.com", "hitomi.la", "rule34.xxx",
      "rule34.paheal.net", "gelbooru.com", "danbooru.donmai.us",
      "sankakucomplex.com", "motherless.com", "txxx.com", "beeg.com",
      "tnaflix.com", "hclips.com", "yourporn.sexy", "sextb.net", "missav.com",
      "literotica.com", "adultfriendfinder.com", "ashleymadison.com",
      "seeking.com", "sugardaddy.com", "fapello.com", "thothub.tv",
      "coomer.party", "kemono.party", "erome.com", "allporncomic.com",
      "hentai20.io", "manhwa18.com", "toonily.com", "webtoons18.com",
      /* gambling */
      "bet365.com", "draftkings.com", "fanduel.com", "stake.com", "roobet.com",
      "1xbet.com", "betway.com", "bovada.lv", "betmgm.com", "caesars.com",
      "pointsbet.com", "williamhill.com", "paddypower.com", "unibet.com",
      "betfair.com", "pokerstars.com", "888casino.com", "bwin.com",
      "betano.com", "betwinner.com", "mostbet.com", "melbet.com",
      "parimatch.com", "22bet.com", "leovegas.com", "jackpotcity.com",
      "casino.com", "slots.com", "ignitioncasino.eu", "wildcasino.com",
      "slotslv.com", "mybookie.ag", "betonline.ag", "sportsbetting.ag",
      "betcha.com", "rollbit.com", "duelbits.com", "bc.game", "csgoempire.com",
      "csgoroll.com", "gamdom.com", "rainbet.com", "shuffle.com", "metaspins.com",
      /* gore / shock */
      "bestgore.com", "goregrish.com", "kaotic.com", "hoodsite.com",
      "documentingreality.com", "theync.com", "deadhouse.org", "shockgore.com",
      "goredo.com", "bestshockers.com", "crazyshit.com", "rotten.com",
      /* stolen / leaked data */
      "breachforums.is", "breachforums.st", "doxbin.org", "nulled.to",
      "cracked.io", "leakbase.la", "raidforums.com",
      /* dark-web markets */
      "alphabay.market", "empiremarket.link", "versus.market", "bohemia.market",
      "incognito.market", "asap.market", "torrez.market", "dark0de.com"
    ],

    // Blocked phrases, checked against search queries and URL path words.
    blockPhrases: [
      "porn", "porno", "nsfw", "xxx", "hentai", "nude", "nudes", "naked",
      "sex video", "sex videos", "onlyfans", "camgirl", "escort", "milf",
      "rule34", "bukakke", "bukkake", "incest", "child porn", "child sex",
      "childporn", "cp link", "pedo", "lolicon", "shotacon", "jailbait",
      "underage nude", "underage sex", "teen porn", "amateur porn",
      "gore video", "gore videos", "beheading video", "beheading", "mass shooting",
      "suicide video", "self harm", "selfharm", "bestiality", "zoophilia",
      "drug market", "buy fentanyl", "buy meth", "buy cocaine", "hire hitman"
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
})();
/* ===== END CONFIG ===== */
