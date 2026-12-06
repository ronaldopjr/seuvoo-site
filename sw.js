// Seu Voo · service worker só dos alertas no celular (docs/ALERTAS.md; registrado pela página /alertas/ quando a
// pessoa liga os avisos). Não guarda páginas nem intercepta pedidos (sem "fetch"): o site continua vindo sempre da
// rede, e um preço velho nunca aparece como atual. Mostra o aviso que chega do servidor dos alertas (cifrado de ponta
// a ponta pelo serviço de avisos do aparelho) e, no toque, abre a oferta no Seu Voo.
'use strict';
const API = new URL(self.location.href).searchParams.get('api') || 'https://api.seuvoo.com.br';
const raiz = () => self.registration.scope;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', evento => evento.waitUntil(self.clients.claim()));

self.addEventListener('push', evento => {
  let dados = {};
  try {
    dados = evento.data ? evento.data.json() : {};
  } catch {
    dados = { texto: evento.data ? evento.data.text() : '' };
  }
  // Todo aviso aparece (o iPhone e o Chrome cancelam os avisos de quem recebe sem mostrar).
  evento.waitUntil(self.registration.showNotification(dados.titulo || 'Seu Voo', {
    body: dados.texto || 'Apareceu uma passagem de um dos seus alertas.',
    tag: dados.tag || 'seuvoo',
    renotify: true,
    icon: new URL('icone-192.png', raiz()).href,
    badge: new URL('aviso-96.png', raiz()).href,
    lang: 'pt-BR',
    data: { url: dados.url || new URL('alertas/', raiz()).href },
  }));
});

// O toque no aviso abre a oferta (a página do destino com a busca do alerta) numa janela do Seu Voo.
self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  evento.waitUntil(abrir(evento.notification.data?.url));
});

async function abrir(url) {
  let alvo = new URL(url || raiz(), raiz());
  if (alvo.origin !== self.location.origin) alvo = new URL(raiz()); // só páginas do próprio site
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const janela of janelas) {
    if (!('focus' in janela) || !('navigate' in janela)) continue;
    try {
      await janela.focus();
      await janela.navigate(alvo.href);
      return;
    } catch {
      // a janela não aceita ser levada (não é desta página): abre outra
    }
  }
  await self.clients.openWindow(alvo.href);
}

// O navegador trocou a inscrição de avisos (acontece raramente, por exemplo no Firefox): leva os alertas para a nova.
self.addEventListener('pushsubscriptionchange', evento => {
  evento.waitUntil((async () => {
    const velha = evento.oldSubscription;
    const nova = evento.newSubscription
      || (velha && await self.registration.pushManager.subscribe(velha.options));
    if (!nova) return;
    const j = nova.toJSON();
    const corpo = { endpoint: j.endpoint, keys: j.keys };
    if (velha) corpo.antigo = { endpoint: velha.endpoint, auth: velha.toJSON().keys?.auth };
    await fetch(API + '/api/aparelho', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
    });
  })().catch(() => {}));
});
