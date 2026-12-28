// Depois de uma publicação, a página que já estava aberta continua na versão antiga.
// Esta troca recarrega essa página para ela pegar os arquivos novos, sem o usuário precisar atualizar.
self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    await self.clients.claim();
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await Promise.all(windows.map(function (client) {
      return client.navigate(client.url).catch(function () {});
    }));
  })());
});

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
