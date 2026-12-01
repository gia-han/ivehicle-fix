// Service worker của console: hiện thông báo đẩy (cảnh báo điều phối, SOS) kể cả khi đã đóng tab; bấm vào thì mở lại console.
"use strict";
self.addEventListener("push", (event) => {
  let m = {};
  try { m = event.data ? event.data.json() : {}; } catch {}
  const data = m.data || {};
  event.waitUntil(self.registration.showNotification(m.title || "iVehicle", {
    body: m.body || "", tag: data.alertId, data,
    requireInteraction: data.kind === "sos", // SOS ở lại trên màn hình tới khi có người bấm
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const open = windows.find((w) => new URL(w.url).pathname === "/console");
    return open ? open.focus() : self.clients.openWindow("/console");
  }));
});
