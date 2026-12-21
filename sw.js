const CACHE_NAME = "nexus-cache-v281";
const ASSETS = ["./","./index.html","./demo-icon-512.png","./demo-banner-og.png","./manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }).catch(async () => {
        return (await caches.match(request)) || (await caches.match("./index.html"));
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});

/* ======================= WEB PUSH ======================= */
const NX_ICON = "./demo-icon-512.png";

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; }
  catch (e) { d = { body: event.data ? event.data.text() : "" }; }

  const title = d.title || "NEXUS chat";
  const options = {
    body: d.body || "Новое сообщение",
    icon: d.icon || NX_ICON,
    badge: d.badge || NX_ICON,
    tag: d.chat_id || "nexus-msg",       // одинаковый тег схлопывает уведомления одного чата
    renotify: true,
    vibrate: [200, 100, 200],
    timestamp: d.ts || Date.now(),
    data: { chat_id: d.chat_id || null, message_id: d.message_id || null, url: d.url || "./" },
    actions: [{ action: "open", title: "Открыть" }],
  };
  event.waitUntil((async () => {
    // Приложение открыто и на экране — сообщение уже показано внутри мессенджера
    // (в том числе в открытом чате), системное уведомление не нужно.
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const inForeground = wins.some((c) => c.visibilityState === "visible" && c.focused !== false);
    if (inForeground) return;
    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const chatId = event.notification.data && event.notification.data.chat_id;
  const target = new URL(chatId ? "./?chat=" + encodeURIComponent(chatId) : "./", self.registration.scope).href;

  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of wins) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        c.postMessage({ type: "nx-open-chat", chat_id: chatId });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

// Браузер сменил подписку — просим открытое приложение пересохранить её
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    wins.forEach((c) => c.postMessage({ type: "nx-push-resubscribe" }));
  })());
});
