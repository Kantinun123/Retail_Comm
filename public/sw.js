/* Service worker ของ Retail-COMM — รับแจ้งเตือนเด้ง (Web Push) อย่างเดียว ไม่ cache หน้าเว็บ */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Retail-COMM", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Retail-COMM";
  // ตัวเลขบนไอคอนแอป (Badging API) = จำนวนแจ้งเตือนที่ยังไม่อ่าน
  const setBadge =
    typeof data.unread === "number" && self.navigator && "setAppBadge" in self.navigator
      ? self.navigator.setAppBadge(data.unread).catch(() => {})
      : Promise.resolve();
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body: data.body || "",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: data.tag || "retail-comm",
        data: { url: data.url || "/" },
      }),
      setBadge,
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
