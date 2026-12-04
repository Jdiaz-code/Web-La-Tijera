/* Necesario para poder instalar la app. No guarda nada en caché:
   las citas siempre se leen en directo. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
