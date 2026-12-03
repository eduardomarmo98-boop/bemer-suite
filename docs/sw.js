/* ============================================================================
   SESMT e FOPAG — B&M · service worker
   ----------------------------------------------------------------------------
   🚨 ESTE ARQUIVO PRECISA SER ARRASTADO PARA O GITHUB, junto com o index.html.
   Medido em 26/08/2026: o service worker estava AUSENTE em produção. O
   `index.html` registra `sw.js`, mas o arquivo nunca subiu para o repositório —
   o 404 era engolido pelo `.catch(function(){})` do registro. Consequências, as
   duas sem nenhum sintoma visível:
     · o Chrome nunca ofereceu "instalar app" (o PWA nunca funcionou);
     · somado ao `Cache-Control: no-store`, o atalho instalado abria a tela de
       erro do navegador em obra sem sinal.

   ----------------------------------------------------------------------------
   A DECISÃO ORIGINAL FOI RESPEITADA (não é uma reversão)
   O comentário da versão anterior dizia: "NAO cacheia o index.html — o app já
   tem controle de versão próprio (meta app-version + banner)". Continua valendo.
   A estratégia aqui é NETWORK-FIRST: a rede, quando responde, SEMPRE vence, e
   o que vai para a tela é sempre o arquivo do servidor. O cache é só o
   paraquedas de quando a rede não responde — que no canteiro acontece todo dia.
   Ou seja: o controle de versão e o banner de atualização continuam mandando.

   ⚠️ O que NUNCA é cacheado: qualquer chamada ao Supabase (`/rest/v1/`,
   `/auth/v1/`, `/storage/v1/`, `/functions/v1/`, realtime). Documento, sessão e
   veredito da IA têm de ser sempre do servidor — servir isso do cache seria
   mostrar situação de conformidade vencida como se fosse atual, que é pior do
   que não mostrar nada.
   ============================================================================ */

const CACHE = 'bm-sesmt-v1';

/* Nunca passam pelo cache: são dados vivos, não casca do app. */
const NUNCA_CACHEAR = ['/rest/v1/', '/auth/v1/', '/storage/v1/', '/functions/v1/', '/realtime/'];

self.addEventListener('install', function(e){ self.skipWaiting(); });

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys()
      .then(function(nomes){
        return Promise.all(nomes.filter(function(n){ return n !== CACHE; })
                               .map(function(n){ return caches.delete(n); }));
      })
      .then(function(){ return self.clients.claim(); })
      .catch(function(){ /* limpeza é oportunista; não impede a ativação */ })
  );
});

function podeGuardar(req, res){
  if(!res) return false;
  // 200 normal, ou opaque (script de CDN, que vem sem CORS e tem status 0)
  if(!(res.status === 200 || res.type === 'opaque')) return false;
  if(req.method !== 'GET') return false;
  const u = req.url;
  if(u.indexOf('http') !== 0) return false;               // chrome-extension:, blob:, data:
  return !NUNCA_CACHEAR.some(function(p){ return u.indexOf(p) >= 0; });
}

self.addEventListener('fetch', function(e){
  const req = e.request;
  if(req.method !== 'GET') return;                        // POST/PATCH: passa direto
  if(req.url.indexOf('http') !== 0) return;
  if(NUNCA_CACHEAR.some(function(p){ return req.url.indexOf(p) >= 0; })) return;

  e.respondWith(
    fetch(req)
      .then(function(res){
        if(podeGuardar(req, res)){
          const copia = res.clone();
          caches.open(CACHE).then(function(c){ c.put(req, copia); }).catch(function(){});
        }
        return res;
      })
      .catch(function(){
        // Sem rede: agora sim o paraquedas.
        return caches.match(req).then(function(hit){
          if(hit) return hit;
          /* Navegação sem nada casado (veio com querystring diferente, por
             exemplo): devolve a última index.html que passou por aqui. */
          if(req.mode === 'navigate') return caches.match('./index.html') || caches.match('./');
          return Response.error();
        });
      })
  );
});
