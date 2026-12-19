/**
 * HeroSummoner — Main App Entry
 */
import { Router }           from './router.js';
import { DB } from './db.js';
import { renderCharacters, renderGames } from './screens/characters.js';
import { renderCreateNew }  from './screens/create-new.js';
import { renderCompendium } from './screens/compendium.js';
import { renderSheet }      from './screens/sheet.js';

const main   = document.getElementById('main');
const router = new Router();

router
  .on('/',           ()       => renderCharacters(main, router))
  .on('/catalog', () => renderCompendium(main))
  .on('/catalog/:kind', params => renderCompendium(main, params.kind))
  .on('/catalog/:kind/:id', params => renderCompendium(main, params.kind, params.id))
  .on('/create',              () => renderCreateNew(main, router, 'landing'))
  .on('/create/concept',      () => renderCreateNew(main, router, 'concept'))
  .on('/create/mechanics',    () => renderCreateNew(main, router, 'mechanics'))
  .on('/edit/:id', async params => { const rec=await DB.get(params.id); if(rec?.games?.length) router.navigate(`/games/${rec.id}`); else if(rec?._characterId)router.navigate(`/games/${rec._characterId}`);else renderCreateNew(main, router, 'landing', params); })
  .on('/games/:id', params => renderGames(main,router,params))
  .on('/sheet/:id', async params => { const rec=await DB.get(params.id); if(rec?.games?.length) router.navigate(`/sheet/${rec.games[0].id}`); else if(rec?.status==='draft')router.navigate(`/edit/${rec.id}`);else renderSheet(main, router, params); })
  .start();

// Register Service Worker + update banner
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      let hadController = !!navigator.serviceWorker.controller;
      const reg = await navigator.serviceWorker.register('./sw.js');

      // When a new SW finishes installing and is waiting to activate
      const onWaiting = () => showUpdateBanner(reg);

      if (reg.waiting) onWaiting();

      reg.addEventListener('updatefound', () => {
        reg.installing?.addEventListener('statechange', function () {
          if (this.state === 'installed' && navigator.serviceWorker.controller) onWaiting();
        });
      });

      // After skipWaiting — reload to get new files
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); hadController = true; });
    } catch { /* silent */ }
  });
}

function showUpdateBanner(reg) {
  if (document.getElementById('update-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'update-banner';
  banner.className = 'update-banner';
  banner.innerHTML = '<span>Доступна новая версия</span>';
  const btn = document.createElement('button');
  btn.className = 'btn btn-sm btn-primary';
  btn.textContent = 'Обновить';
  btn.onclick = () => {
    if (reg.waiting) { reg.waiting.postMessage('SKIP_WAITING'); } else { location.reload(); }
    banner.remove();
  };
  banner.append(btn);
  document.body.append(banner);
}

