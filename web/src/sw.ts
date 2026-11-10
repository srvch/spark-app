/// <reference lib="webworker" />
import { precacheAndRoute } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);

self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? { title: 'Spark' };
  event.waitUntil(
    self.registration.showNotification(data.title, {
      icon: '/icon-192.png',
      data: { sparkId: data.sparkId },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const sparkId = event.notification.data?.sparkId;
  const url = sparkId ? `/sparks/${sparkId}` : '/inbox';
  event.waitUntil(self.clients.openWindow(url));
});
