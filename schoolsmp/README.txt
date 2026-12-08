Infinity SMP site (jsDelivr + Scramjet)

Deploy: upload the CONTENTS of this folder to the root of a GitHub repo branch, then open
  https://cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/index.svg     (the site; never leaves index.svg)
  https://cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/i.svg         (same site inside a cloak frame)
First visit installs the service worker and reloads ONCE (that gives the page the isolation the
proxy needs). After updating files: purge jsDelivr (https://www.jsdelivr.com/tools/purge), then
DevTools > Application > Service Workers > Unregister, and hard reload.

mc/config.js   server name, IP, Discord link, accent colour, clients list, store text
config.js      wispServers (the proxy's connection server) + block lists
