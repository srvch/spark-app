/// <reference lib="webworker" />
import { precacheAndRoute } from 'workbox-precaching';
import { parsePushPayload } from './pushPayload';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);

self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const { title, sparkId } = parsePushPayload(event.data);
  event.waitUntil(
    self.registration.showNotification(title, {
      icon: '/icon-192.png',
      data: { sparkId },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const sparkId = event.notification.data?.sparkId;
  const url = sparkId ? `/sparks/${sparkId}` : '/inbox';
  event.waitUntil(self.clients.openWindow(url));
});
