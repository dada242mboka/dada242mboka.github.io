self.addEventListener('install' , (event) => {
  self.skipWaiting();
});

self.addEventListener('flech', (event) => {
  event.respondWith(fetch(event.request));
});
