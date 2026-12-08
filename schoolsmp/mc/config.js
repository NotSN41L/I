/* =====================================================================
   MINECRAFT SITE  -  EASY-EDIT SETTINGS  (everything you change is here)
   ===================================================================== */
self.MC_CFG = {
  serverName:    "Infinity SMP",            // CHANGE: shown in the logo tile and the join guide
  serverAddress: "infinitysmp.tkmc.net",         // CHANGE: what players type into "Server Address"
  discordUrl:    "https://discord.gg/yourinvite",   // CHANGE: your invite link
  discordMembers: "",                        // optional: e.g. "250+" (leave "" to show "Join our Discord")
  accent: "#3ddc84",                         // main colour (hex)

  /* Clients shown in the right-hand dropdown and loaded through the proxy.
     The first one is the default for "How To Join". Add more lines to add more clients. */
  clients: [
    { name: "Eaglercraft 26.3 (WASM)", url: "https://beaconlauncher-temp.vercel.app/mc/26.3-wasm/", note: "Recommended" },
    { name: "Chromium Client",        url: "https://beaconlauncher-temp.vercel.app/mc/chromium-client", note: "Try this if WASM is slow" }
  ],
  proxyClients: true,   // true = clients load through the proxy; false = load directly


  storeNote: "The store is in BETA and may never come. Nothing is for sale right now."
};
