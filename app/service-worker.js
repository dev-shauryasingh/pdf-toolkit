const CACHE_NAME = "pdf-app-v1";

// ==============================
// INSTALL (cache files)
// ==============================
self.addEventListener("install", (event) => {
    console.log("Service Worker Installed");

    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll([
                "/",
                "/index.html",
                "/app.js",
                "/viewer.js",
                "/style.css"
            ]);
        })
    );
});

// ==============================
// ACTIVATE (cleanup old cache)
// ==============================
self.addEventListener("activate", (event) => {
    console.log("Service Worker Activated");

    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (key !== CACHE_NAME) {
                        return caches.delete(key);
                    }
                })
            );
        })
    );
});

// ==============================
// FETCH (serve from cache)
// ==============================
self.addEventListener("fetch", (event) => {
    event.respondWith(
        caches.match(event.request).then((response) => {
            return response || fetch(event.request);
        })
    );
});