/**
 * sw.js — service worker.
 *
 * Estratégia: pré-cache de todo o app na instalação e "cache primeiro" nas
 * requisições. Assim a revisão (e o resto) funciona sem rede.
 * Ao mudar qualquer arquivo do app, AUMENTE a VERSAO para os aparelhos
 * baixarem a versão nova.
 */

const VERSAO = 'pm-v9';
const ARQUIVOS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/estilo.css',
  'js/app.js',
  'js/storage.js',
  'js/srs.js',
  'js/mnemonic.js',
  'js/efeitos.js',
  'js/cenario.js',
  'js/semente.js',
  'js/mapaviz.js',
  'js/importar.js',
  'js/conversao.js',
  'js/ui/comum.js',
  'js/ui/mapas.js',
  'js/ui/simulado.js',
  'js/simulado.js',
  'data/simulado-transito.json',
  'js/ui/mapas-visoes.js',
  'js/ui/mapas-novo.js',
  'js/ui/mapas-palacio.js',
  'js/ui/palacios.js',
  'js/ui/baralhos.js',
  'js/ui/ancorar.js',
  'js/ui/percurso.js',
  'js/ui/filme.js',
  'data/seed.json',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(VERSAO)
      .then((cache) => cache.addAll(ARQUIVOS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(chaves.filter((c) => c !== VERSAO).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navegação: sempre a casca do app (as rotas vivem no hash).
  if (request.mode === 'navigate') {
    evento.respondWith(
      caches.match('index.html').then((emCache) => emCache || fetch(request)),
    );
    return;
  }

  evento.respondWith(
    caches.match(request).then((emCache) => {
      if (emCache) return emCache;
      return fetch(request).then((resposta) => {
        if (resposta.ok && resposta.type === 'basic') {
          const copia = resposta.clone();
          caches.open(VERSAO).then((cache) => cache.put(request, copia));
        }
        return resposta;
      });
    }),
  );
});
