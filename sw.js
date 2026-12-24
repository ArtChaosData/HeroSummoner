/**
 * HeroSummoner — Service Worker
 * Strategy: network-first for app assets, offline fallback to local cache.
 */
const CACHE = 'herosummoner-mvp-v103';
// All runtime assets are precached for offline play.
const PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './js/app.js',
  './js/character.js',
  './js/character-export.js',
  './js/character-pdf.js',
  './js/character-print.js',
  './js/character-sheet-template.js',
  './js/character-sheet-layout.js',
  './js/character-sheet-paint.js',
  './css/character-sheet-print.css',
  './js/character-features.js',
  './js/pdf-common.js',
  './js/vendor/pdf-lib.js',
  './js/vendor/fontkit.js',
  './assets/pdf/character-sheet.pdf',
  './assets/pdf/Inter-Regular.ttf',
  './assets/pdf/Inter-SemiBold.ttf',
  './assets/pdf/Inter-Bold.ttf',
  './assets/pdf/Philosopher-Bold.ttf',
  './js/db.js',
  './js/derive.js',
  './js/companions.js',
  './js/companion-view.js',
  './js/data/companion-srd.js',
  './js/data/companion-supplements.js',
  './js/equipment-view.js',
  './js/equipment.js',
  './js/inventory-types.js',
  './js/feats-mech.js',
  './js/games.js',
  './js/levelup.js',
  './js/artificer.js',
  './js/caster-fixes.js',
  './js/hybrid-fixes.js',
  './js/martial-fixes.js',
  './js/pdf.js',
  './js/play.js',
  './js/rule-dialog.js',
  './js/spell-display.js',
  './js/pools.js',
  './js/router.js',
  './js/spell-groups.js',
  './js/utils.js',
  './js/data/background_descriptions.js',
  './js/data/background-expansion.js',
  './js/data/background_features.js',
  './js/data/catalog-items.js',
  './js/data/compendium/classes.json',
  './js/data/compendium/backgrounds.json',
  './js/data/compendium/species.json',
  './js/data/compendium/spells.json',
  './js/data/compendium/items.json',
  './js/data/class_descriptions.js',
  './js/data/class_feature_descriptions.js',
  './js/data/class_features.js',
  './js/data/class_lvl1_subclasses.js',
  './js/data/class_lvl1.js',
  './js/data/class_progression.js',
  './js/data/class_starting_equipment.js',
  './js/data/equipment.js',
  './js/data/feats.js',
  './js/data/feature_resources.js',
  './js/data/metamagic.js',
  './js/data/race_descriptions.js',
  './js/data/race-expansion.js',
  './js/data/race-imported.js',
  './js/data/race_traits.js',
  './js/data/rules_levels.js',
  './js/data/rules_subprev.js',
  './js/data/rules_text.js',
  './js/data/sources.js',
  './js/data/spells.js',
  './js/data/subclass_descriptions.js',
  './js/data/subclass-variants.js',
  './js/data/subclass_features.js',
  './js/data/subclass-expansion.js',
  './js/data/subclass_lvl1_features.js',
  './js/data/warlock_invocations.js',
  './js/screens/characters.js',
  './js/screens/compendium.js',
  './js/screens/create-new.js',
  './js/screens/levelup.js',
  './js/screens/levelup-reference.js',
  './js/screens/artificer-panel.js',
  './js/screens/sheet.js',
  './css/base.css',
  './css/characters.css',
  './css/compendium.css',
  './css/create-new.css',
  './css/sheet.css',
  './css/tokens.css',
  './assets/icon_4.svg',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE.map(url => new Request(url, {cache: 'reload'})))));
  // Updates wait for explicit user confirmation; initial installation activates normally.
});

self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('herosummoner-mvp-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Only intercept app-local HTTP requests, not other projects or external resources.
  if (url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;

  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(res => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
        }
        return res;
      })
      .catch(async () => { const cache = await caches.open(CACHE); return await cache.match(e.request) || (e.request.mode === 'navigate' ? await cache.match('./index.html') : null) || new Response('Offline resource unavailable', {status: 503}); })
  );
});














