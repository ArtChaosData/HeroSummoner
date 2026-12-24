/**
 * HeroSummoner — Screen 1: Character List
 */
import { portraitTypes } from '../games.js';
import { DB }  from '../db.js';
import { el, toast, hpClass, initials, classColor, confirm, downloadBlob, heroExportFilename } from '../utils.js';
// MVP: JSON import/export restored; PDF remains out of scope.
import { legacyView } from '../character.js';
import { projectGame } from '../games.js';
import { openCharacterExport } from '../character-export.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'all',     label: 'Все',       icon: '📜' },
  { key: 'fav',     label: 'Избранные', icon: '⭐' },
  { key: 'active',  label: 'Активные',  icon: '⚔️' },
  { key: 'dead',    label: 'Кладбище',  icon: '💀' },
  { key: 'archive', label: 'Архив',     icon: '📦' },
];

const EMPTY_MESSAGES = {
  all:     { icon: '📜', title: 'Нет персонажей',  text: 'Создайте своего первого героя — нажмите «Создать».' },
  fav:     { icon: '⭐', title: 'Нет избранных',   text: 'Нажмите звёздочку на карточке, чтобы добавить в избранные.' },
  active:  { icon: '⚔️', title: 'Нет активных',    text: 'Здесь будут персонажи, которыми вы сейчас играете.' },
  dead:    { icon: '💀', title: 'Кладбище пусто',   text: 'Все ваши герои пока живы. Удачи!' },
  archive: { icon: '📦', title: 'Архив пуст',       text: 'Сюда можно отправить персонажей на хранение.' },
};

// ─── State ────────────────────────────────────────────────────────────────────

let _currentFilter  = 'all';
let _allChars       = [];
let _grid           = null;    // DOM ref for in-place re-renders

// ─── Filtering ────────────────────────────────────────────────────────────────

function applyFilters(chars) {
  let result = chars;

  // Tab filter
  switch (_currentFilter) {
    case 'fav':     return result.filter(c => c.favorite);
    case 'active':  return result.filter(c => c.status === 'active');
    case 'dead':    return result.filter(c => c.status === 'dead');
    case 'archive': return result.filter(c => c.status === 'archive' || c.status === 'draft');
    default:        return result.filter(c => c.status !== 'archive' && c.status !== 'draft');
  }
}

/** Counts per tab. */
function tabCounts(chars) {
  return {
    all:     chars.filter(c => c.status !== 'archive' && c.status !== 'draft').length,
    fav:     chars.filter(c => c.favorite).length,
    active:  chars.filter(c => c.status === 'active').length,
    dead:    chars.filter(c => c.status === 'dead').length,
    archive: chars.filter(c => c.status === 'archive' || c.status === 'draft').length,
  };
}

// ─── Card Builder ─────────────────────────────────────────────────────────────

function buildCard(char, router) {
  const isDead  = char.status === 'dead';
  const isDraft = char.status === 'draft';
  const isFav   = char.favorite;
  const first = char.games?.[0];
  const v       = legacyView(first ? projectGame(char,first) : char);   // model v1 → display names, level, hp (js/character.js)
  const color   = classColor(v.class);
  const hpBadge = isDead ? 'hp-dead' : hpClass(v.hp, v.maxHp);
  const hpLabel = isDead
    ? '✝ Пал в бою'
    : `${v.hp} / ${v.maxHp ?? '—'} HP`;

  // Portrait
  const portrait = el('div', { class: 'portrait' });
  if (char.portrait) {
    portrait.append(
      el('img', { class: 'portrait-img', src: char.portrait, alt: char.name, loading: 'lazy' })
    );
  } else {
    portrait.append(
      el('div', { class: 'portrait-fallback' },
        el('span', { class: 'portrait-fallback-text' }, initials(char.name))
      )
    );
  }
  if (isDead) {
    portrait.append(
      el('div', { class: 'dead-overlay' },
        el('span', { class: 'dead-overlay-icon' }, '💀')
      )
    );
  }
  portrait.append(el('span', { class: 'badge badge-level' }, `Ур. ${v.level}`));
  portrait.append(el('span', { class: `badge badge-hp ${hpBadge}` }, hpLabel));

  // Favourite button
  const favBtn = el('button', {
    class: `fav-btn${isFav ? ' is-active' : ''}`,
    'aria-label': isFav ? 'Убрать из избранных' : 'В избранные',
    onClick: async e => {
      e.stopPropagation();
      char.favorite = !char.favorite;
      favBtn.classList.toggle('is-active', char.favorite);
      favBtn.textContent = char.favorite ? '★' : '☆';
      favBtn.setAttribute('aria-label', char.favorite ? 'Убрать из избранных' : 'В избранные');
      await DB.put(char);
    },
  }, isFav ? '★' : '☆');
  portrait.append(favBtn);

  // Info block
  const subParts = [v.class, v.subclass].filter(Boolean);

  if (isDraft) {
    portrait.append(el('span', { class: 'badge badge-draft' }, 'Черновик'));
  }
  // ТЗ v0.28 §2.1: миграция не смогла сопоставить данные — персонаж цел, но показываем ⚠️.
  const warnings = char.migrationWarnings || [];

  const card = el('div', {
    class: `char-card${isDead ? ' is-dead' : ''}${isDraft ? ' is-draft' : ''}`,
    style: `--card-accent: ${color}`,
    onClick: () => router.navigate(isDraft ? `/edit/${char.id}` : `/games/${char.id}`),
  },
    portrait,
    el('div', { class: 'card-info' },
      el('div', { class: 'card-name' }, char.name || 'Безымянный',
        warnings.length ? el('span', { class: 'card-warn', title: warnings.join('\n') }, ' ⚠️') : null),
      el('div', { class: 'card-class' },
        el('span', { class: 'card-class-name' }, subParts.join(' · ') || '—'),
      ),
      el('div', { class: 'card-race' }, v.race || ''),
      el('div', { class: 'card-background' }, v.background || ''),
      !isDraft ? el('div',{class:'card-background'}, `Игр: ${char.games?.length||0}`) : null,
    ),
    el('div', { class: 'card-actions' },
      el('button', { class: 'card-action action-open', 'data-tip': isDraft ? 'Редактировать' : 'Игры',
        onClick: e => { e.stopPropagation(); router.navigate(isDraft ? `/edit/${char.id}` : `/games/${char.id}`); },
      }, isDraft ? '✎' : '▶', el('span', {}, isDraft ? 'Редактировать' : 'Игры')),
      el('button', { class: 'card-action action-del', 'data-tip': 'Удалить', 'aria-label': 'Удалить персонажа',
        onClick: async e => {
          e.stopPropagation();
          const ok = await confirm(
            'Удалить персонажа?',
            `«${char.name}» будет удалён навсегда. Это действие нельзя отменить.`
          );
          if (ok) {
            await DB.delete(char.id);
            _allChars = _allChars.filter(c => c.id !== char.id);
            toast(`${char.name} удалён`, 'default');
            if (_grid) renderGrid(_grid, router);
            updateTabCounts();
          }
        },
      }, el('span', { class: 'card-trash-icon', 'aria-hidden': 'true' })),
    ),
  );

  return card;
}

function buildNewCard(router) {
  return el('div', {
    class: 'new-card',
    role: 'button',
    tabindex: '0',
    onClick: () => router.navigate('/create'),
    onKeydown: e => { if (e.key === 'Enter' || e.key === ' ') router.navigate('/create'); },
  },
    el('div', { class: 'new-card-icon' }, '＋'),
    el('div', { class: 'new-card-label' }, 'Создать персонажа'),
  );
}

function buildEmpty(filter) {
  const m = EMPTY_MESSAGES[filter] || EMPTY_MESSAGES.all;
  return el('div', { class: 'empty-state' },
    el('div', { class: 'empty-state-icon'  }, m.icon),
    el('div', { class: 'empty-state-title' }, m.title),
    el('div', { class: 'empty-state-text'  }, m.text),
  );
}

// ─── Grid ─────────────────────────────────────────────────────────────────────

function buildArchiveSubsection(title, chars, router, emptyText) {
  const sub = el('div', { class: 'archive-sub' },
    el('div', { class: 'archive-sub-hd' },
      el('span', { class: 'archive-sub-title' }, title),
      el('span', { class: 'archive-sub-count' }, String(chars.length)),
    ),
  );
  if (chars.length === 0) {
    sub.append(el('p', { class: 'archive-sub-empty' }, emptyText));
  } else {
    const inner = el('div', { class: 'char-grid archive-sub-grid' });
    for (const c of chars) inner.append(buildCard(c, router));
    sub.append(inner);
  }
  return sub;
}

function renderGrid(grid, router) {
  grid.innerHTML = '';
  const visible = applyFilters(_allChars);

  if (_currentFilter === 'archive') {
    const drafts   = visible.filter(c => c.status === 'draft');
    const resting  = visible.filter(c => c.status === 'archive');
    if (drafts.length === 0 && resting.length === 0) {
      grid.append(buildEmpty('archive'));
      return;
    }
    grid.append(
      buildArchiveSubsection('Черновики', drafts, router, 'Нет черновиков призыва.'),
      buildArchiveSubsection('На отдыхе', resting, router, 'Нет персонажей в архиве.'),
    );
    return;
  }

  if (visible.length === 0) {
    grid.append(buildEmpty(_currentFilter));
    if (_currentFilter === 'all' || _currentFilter === 'active') {
      grid.append(buildNewCard(router));
    }
    return;
  }
  for (const c of visible) grid.append(buildCard(c, router));
  if (_currentFilter === 'all' || _currentFilter === 'active') {
    grid.append(buildNewCard(router));
  }
}

function updateTabCounts() {
  const counts = tabCounts(_allChars);
  document.querySelectorAll('.tab[data-filter]').forEach(t => {
    const badge = t.querySelector('.tab-count');
    if (badge) badge.textContent = counts[t.dataset.filter] ?? 0;
  });
  const pageBadge = document.querySelector('.page-badge');
  if (pageBadge) pageBadge.textContent = counts.all;
}

// ─── Main render ──────────────────────────────────────────────────────────────

export async function renderCharacters(container, router) {
  container.innerHTML = '';
  document.querySelector('.create-header-id')?.remove();
  document.querySelector('.app-header')?.classList.remove('app-header--create');

  // Load stylesheet
  if (!document.getElementById('css-characters')) {
    const link = document.createElement('link');
    link.id   = 'css-characters';
    link.rel  = 'stylesheet';
    link.href = 'css/characters.css';
    document.head.append(link);
  }

  _allChars = await DB.getAll();
  const counts = tabCounts(_allChars);

  // Header buttons
  const headerActions = document.getElementById('header-actions');
  if (headerActions) {
    headerActions.innerHTML = '';
    headerActions.append(
      el('button', { class: 'btn btn-primary btn-sm', 'aria-label': 'Создать персонажа',
        onClick: () => router.navigate('/create'),
      }, el('span', {}, el('span', { class: 'header-label-extra', 'aria-hidden': 'true' }, '＋ '), 'Создать')),
      el('button', {
        type: 'button', class: 'btn btn-ghost btn-sm local-sync-button',
        'aria-label': 'Локальная синхронизация', 'aria-haspopup': 'dialog',
        onClick: () => localSyncDialog(container, router),
      }, el('span', {class:'header-label-extra'}, 'Локальная синхронизация'),
         el('span', {class:'local-sync-short'}, 'Локально')),
    );
  }

  const wrap = el('div', { class: 'page-wrap character-gallery' });

  // ── Page header row ──
  wrap.append(
    el('div', { class: 'page-header' },
      el('div', { class: 'page-title-group' },
        el('h1', { class: 'page-title' }, 'Персонажи'),
        el('span', { class: 'page-badge' }, String(counts.all)),
      ),
    )
  );

  // ── Filter tabs ──
  const tabsEl = el('div', { class: 'filter-tabs' });
  for (const { key, label, icon } of TABS) {
    const t = el('button', {
      class: `tab${_currentFilter === key ? ' is-active' : ''}`,
      'data-filter': key,
      'aria-pressed': String(_currentFilter === key),
      title: label,
      onClick: () => {
        _currentFilter = key;
        tabsEl.querySelectorAll('.tab[data-filter]').forEach(button => {
          const active = button.dataset.filter === key;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        if (_grid) renderGrid(_grid, router);
      },
    },
      el('span', { class: 'tab-icon', 'aria-hidden': 'true' }, icon),
      el('span', { class: 'tab-full-label' }, label),
      el('span', { class: 'tab-count' }, String(counts[key] ?? 0)),
    );
    tabsEl.append(t);
  }
  wrap.append(el('div', { class: 'filter-wrap' }, tabsEl));

  // ── Grid ──
  _grid = el('div', { class: 'char-grid' });
  renderGrid(_grid, router);
  wrap.append(_grid);

  // ── Attribution button ──
  wrap.append(buildAttributionBtn());

  container.append(wrap);
}

// ─── Attribution ───────────────────────────────────────────────────────────────

function buildAttributionBtn() {
  const btn = el('button', { class: 'attr-btn', title: 'Лицензии и атрибуция' });
  btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="8" stroke-width="3"/><polyline points="12 12 12 16"/></svg>`;
  btn.addEventListener('click', () => {
    if (document.getElementById('attr-modal')) return;
    const overlay = el('div', { id: 'attr-modal', class: 'attr-overlay' });
    const modal = el('div', { class: 'attr-modal' },
      el('div', { class: 'attr-header' },
        el('span', { class: 'attr-title' }, 'Лицензии и атрибуция'),
        el('button', { class: 'attr-close', onClick: () => overlay.remove() }, '×'),
      ),
      el('div', { class: 'attr-body' },
        el('section', { class: 'attr-section' },
          el('h3', { class: 'attr-section-title' }, 'Иконки'),
          el('p', {},
            el('strong', { class: 'attr-item-name' }, 'Шляпа волшебника, Dice d20'),
            ' — ',
            el('a', { href: 'https://fontawesome.com', target: '_blank', rel: 'noopener', class: 'attr-link' }, 'Font Awesome 5 Free'),
            ' (Solid), через ',
            el('a', { href: 'https://svgicons.com', target: '_blank', rel: 'noopener', class: 'attr-link' }, 'svgicons.com'),
            '. Лицензия: ',
            el('a', { href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener', class: 'attr-link' }, 'CC BY 4.0'),
            '.',
          ),
          el('p', {},
            el('strong', { class: 'attr-item-name' }, 'Иконки оружия, типов атаки, UI'),
            ' — кастомные SVG в стиле ',
            el('a', { href: 'https://lucide.dev', target: '_blank', rel: 'noopener', class: 'attr-link' }, 'Lucide'),
            '. Лицензия: ',
            el('a', { href: 'https://github.com/lucide-icons/lucide/blob/main/LICENSE', target: '_blank', rel: 'noopener', class: 'attr-link' }, 'MIT'),
            '.',
          ),
          el('p', {},
            el('strong', { class: 'attr-item-name' }, 'Эмодзи в интерфейсе'),
            ' — Unicode Standard. Отображение зависит от платформы.',
          ),
        ),
        el('section', { class: 'attr-section' },
          el('h3', { class: 'attr-section-title' }, 'Шрифты'),
          el('p', {},
            el('strong', { class: 'attr-item-name' }, 'Philosopher'),
            ' — Jovanny Lemonad. ',
            el('a', { href: 'https://fonts.google.com/specimen/Philosopher', target: '_blank', rel: 'noopener', class: 'attr-link' }, 'Google Fonts'),
            '. Лицензия: SIL Open Font License 1.1. Коммерческое использование разрешено.',
          ),
          el('p', {},
            el('strong', { class: 'attr-item-name' }, 'Inter'),
            ' — Rasmus Andersson. ',
            el('a', { href: 'https://fonts.google.com/specimen/Inter', target: '_blank', rel: 'noopener', class: 'attr-link' }, 'Google Fonts'),
            '. Лицензия: SIL Open Font License 1.1. Коммерческое использование разрешено.',
          ),
        ),
        el('section', { class: 'attr-section' },
          el('h3', { class: 'attr-section-title' }, 'Контент'),
          el('p', {}, 'Dungeons & Dragons, связанные материалы, правила и механики являются интеллектуальной собственностью ',
            el('a', { href: 'https://www.wizards.com', target: '_blank', rel: 'noopener', class: 'attr-link' }, 'Wizards of the Coast LLC'),
            ', подразделения Hasbro, Inc.',
          ),
          el('p', { class: 'attr-disclaimer' },
            'Этот проект не является официальным продуктом и не связан с Wizards of the Coast.',
          ),
        ),
      ),
    );
    overlay.append(modal);
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.body.append(overlay);
  });
  return btn;
}


const btn=(label,fn,primary=false)=>{
  // Hold asynchronous actions until their transaction finishes. A double-click
  // must not create two game branches, import twice, or repeat destructive actions.
  const button=el('button',{type:'button',class:`btn ${primary?'btn-primary':'btn-ghost'} btn-sm`,onClick:async e=>{
    if(button.disabled)return;
    button.disabled=true;
    try{await fn(e);}catch(error){failure(error);}finally{button.disabled=false;}
  }},label);
  return button;
};
function formDialog(title){
  const d=el('dialog',{style:'width:min(460px,calc(100% - 24px));padding:20px;border:1px solid var(--border,#374151);border-radius:12px;background:var(--surface,#171b26);color:var(--text-primary,#fff)'});
  d.append(el('h2',{},title));document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d;
}
function field(label,input){return el('label',{style:'display:grid;gap:4px;margin:12px 0'},el('span',{},label),input);}
function txt(value='',placeholder=''){return el('input',{type:'text',value,placeholder,maxlength:200,style:'width:100%;padding:8px;box-sizing:border-box'});}
function select(options,value){const s=el('select',{style:'width:100%;padding:8px'});for(const [v,t] of options)s.append(el('option',{value:v},t));s.value=value;return s;}
function actionRow(...buttons){return el('div',{style:'display:flex;flex-wrap:wrap;gap:8px;margin:12px 0'},...buttons);}
function failure(e){toast(e?.message||String(e),'error');}
async function download(id,gameId,file){try{downloadBlob(await DB.exportJSON(id,gameId),file);}catch(e){failure(e);}}
function localSyncDialog(container, router) {
  const d = formDialog('Локальная синхронизация');
  d.classList.add('local-sync-dialog');
  d.firstElementChild.id = 'local-sync-title';
  d.setAttribute('aria-labelledby', 'local-sync-title');
  const close = btn('×', () => d.close());
  close.classList.add('btn-icon');
  close.setAttribute('aria-label', 'Закрыть');
  d.firstElementChild.before(close);
  d.append(
    el('p', {}, 'Перенесите всю библиотеку персонажей и игр через JSON-файл.'),
    el('div', { class: 'local-sync-actions' },
      btn('Импорт JSON', () => {
        d.close();
        importDialog(container, router);
      }),
      btn('Экспорт JSON', () => download(null, null, 'herosummoner-all.json')),
    ),
  );
}
function importDialog(container,router){
  const d=formDialog('Импорт JSON');const file=el('input',{type:'file',accept:'.json,application/json'});
  d.append(el('p',{},'Существующие персонажи не будут перезаписаны: совпадающие ID импортируются как независимые копии. Импортируются только корректные файлы HeroSummoner.'),field('Файл',file), actionRow(btn('Отмена',()=>d.close()),btn('Импортировать',async()=>{try{if(!file.files[0])throw Error('Выберите файл.');if(file.files[0].size>50*1024*1024)throw Error('Максимальный объём файла — 50 МБ.');const json=await file.files[0].text();let n;
    try { n=await DB.importJSON(json); } catch(e) {
      if(e.name!=='UnsupportedPortrait') throw e;
      if(!window.confirm(e.message+' Пропустить неподдерживаемые портреты и восстановить всех персонажей?')) return;
      n=await DB.importJSON(json,{skipPortraits:true});
    }d.close();toast(`Импортировано: ${n}`,'success');_currentFilter='all';await renderCharacters(container,router);}catch(e){failure(e);}},true)));
}
function gameDialog(char,refresh,router,game){
  const d=formDialog(game?'Редактировать игру':'Новая игра'),name=txt(game?.name||'','Название игры'),type=select([['campaign','Кампания'],['oneshot','Ваншот']],game?.type||'campaign');
  d.append(field('Название',name),field('Тип игры',type));if(!game){d.append(el('p',{},'Новая игра начинается с 1-го уровня. Повышайте уровень по вехам в игровом листе.'));}
  d.append(actionRow(btn('Отмена',()=>d.close()),btn(game?'Сохранить':'Создать',async()=>{try{if(!name.value.trim())throw Error('Введите название.');if(game){await DB.renameGame(char.id,game.id,name.value,type.value);d.close();refresh();}else{const g=await DB.createGame(char.id,{name:name.value,type:type.value,advancement:'milestone'});d.close();router.navigate(`/sheet/${g.id}`);}}catch(e){failure(e);}},true)));
}
function identityDialog(char,refresh){
  const d=formDialog('Редактировать персонажа'),name=txt(char.name),player=txt(char.playerName),alignment=txt(char.alignment),portrait=el('input',{type:'file',accept:portraitTypes.join(',')});let nextPortrait=char.portrait;
  const bioLabels={traits:'Черты характера',ideals:'Идеалы',bonds:'Привязанности',flaws:'Слабости',backstory:'Биография'};
  const bio=Object.entries(bioLabels).map(([key,label])=>{
    const value=char._wizardState?.[key]||'';
    const input=el('textarea',{'aria-label':label},value);
    return {key,value,input,field:field(label,input)};
  });
  const clear=btn('Убрать портрет',()=>{nextPortrait=null;portrait.value='';});
  d.append(field('Имя',name),field('Игрок',player),field('Мировоззрение',alignment),field('Портрет',portrait),clear,...bio.map(b=>b.field),el('p',{},'Имя и портрет общие для всех игр. Механика первого уровня зафиксирована.'),actionRow(btn('Отмена',()=>d.close()),btn('Сохранить',async()=>{try{if(!name.value.trim())throw Error('Введите имя.');if(portrait.files[0]){const f=portrait.files[0];if(f.size>5*1024*1024)throw Error('Портрет должен быть менее 5 МБ.');if(!portraitTypes.includes(f.type))throw Error('Неподдерживаемый формат.');nextPortrait=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(f);});}await DB.put({...char,name:name.value.trim(),playerName:player.value.trim(),alignment:alignment.value.trim(),portrait:nextPortrait},{biography:Object.fromEntries(bio.filter(b=>b.input.value!==b.value).map(b=>[b.key,b.input.value]))});d.close();refresh();}catch(e){failure(e);}},true)));
}
export async function renderGames(container,router,{id}={}){
  container.innerHTML='';document.querySelector('.create-header-id')?.remove();document.querySelector('.app-header')?.classList.remove('app-header--create');
  const header=document.getElementById('header-actions');if(header)header.replaceChildren();
  const char=await DB.get(id);if(!char||char._characterId){container.append(el('div',{class:'page-wrap'},'Персонаж не найден.',btn('К списку',()=>router.navigate('/'))));return;}
  if(char.status==='draft'){router.navigate(`/edit/${id}`);return;}
  const refresh=()=>renderGames(container,router,{id}),wrap=el('div',{class:'page-wrap'});
  wrap.append(actionRow(btn('← Персонажи',()=>router.navigate('/'))),el('h1',{class:'page-title'},char.name),el('p',{},'Игры персонажа'), actionRow(btn('＋ Новая игра',()=>gameDialog(char,refresh,router),true),btn('Имя / портрет / биография',()=>identityDialog(char,refresh)),btn('Экспорт персонажа',()=>openCharacterExport(id))));
  const list=el('div',{class:'char-grid'});
  for(const game of char.games){const p=projectGame(char,game),v=legacyView(p),dead=p.play?.dead===true;const card=el('article',{class:'char-card',style:'padding:16px;cursor:default;display:flex;flex-direction:column;gap:8px'},el('h2',{style:'margin:0;font-size:1.2rem'},game.name),el('p',{},`${game.type==='oneshot'?'Ваншот':'Кампания'} · Вехи`),el('p',{},`${v.class||'Персонаж'} · уровень ${v.level}`),el('p',{},dead?'Персонаж погиб':`${v.hp} / ${v.maxHp} хитов`),actionRow(btn('Открыть',()=>router.navigate(`/sheet/${game.id}`),true),btn('Редактировать',()=>gameDialog(char,refresh,router,game)),btn('Экспорт игры',()=>download(id,game.id,heroExportFilename(char.name, game.name ?? 'Игра')))));if(char.games.length>1)card.append(btn('Удалить игру',async()=>{if(await confirm('Удалить игру?',`«${game.name}» будет удалена навсегда.`)){try{await DB.deleteGame(id,game.id);refresh();}catch(e){failure(e);}}}));list.append(card);}
  wrap.append(list);container.append(wrap);
}
