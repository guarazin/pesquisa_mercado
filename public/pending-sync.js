self.addEventListener('sync', function (event) {
  if (event.tag !== 'guaracamp-pesquisas') return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windowClients) {
      if (!windowClients.length) {
        return Promise.reject(new Error('app-fechado'));
      }
      windowClients.forEach(function (client) {
        client.postMessage({ type: 'SYNC_PENDING_SURVEYS' });
      });
    })
  );
});
