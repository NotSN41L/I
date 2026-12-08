/* removes the old proxy worker for returning visitors */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function () { self.registration.unregister(); });
