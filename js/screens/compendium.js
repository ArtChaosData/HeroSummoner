import { el } from '../utils.js';
import { openRuleDialog, openSpellRules } from '../rule-dialog.js';
import { getSpellById } from '../data/spells.js';

const GROUPS = {
  classes: 'Классы',
  backgrounds: 'Предыстории',
  species: 'Виды',
  spells: 'Заклинания',
  items: 'Предметы',
};
const PAGE_SIZE = 30;
const cache = new Map();
const collator = new Intl.Collator('ru', { numeric: true });
const compare = (a, b) => collator.compare(a.name, b.name) || collator.compare(a.book, b.book);
const norm = value => String(value || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');

function loadEntries(kind) {
  if (!Object.hasOwn(GROUPS, kind)) return Promise.reject(new Error('Раздел не найден'));
  if (!cache.has(kind)) {
    const url = new URL(`../data/compendium/${kind}.json`, import.meta.url);
    cache.set(kind, fetch(url)
      .then(response => {
        if (!response.ok) throw new Error('Справочник недоступен');
        return response.json();
      })
      .then(data => data.entries.map(entry => kind === 'species' && entry.originalName === "Tasha's Custom Lineage"
        ? { ...entry, name: 'Своё происхождение' } : entry).sort(compare))
      .catch(error => {
        cache.delete(kind);
        throw error;
      }));
  }
  return cache.get(kind);
}

function showEntry(kind, entry, opener) {
  const { body } = openRuleDialog(entry.name, opener);
  body.append(el('h2', {}, entry.name),
    el('p', { class: 'catalog-meta' }, [entry.originalName, entry.book, ...(entry.alternateBooks || [])].join(' · ')));
  if (kind === 'items' && entry.isTemplate) {
    body.append(el('p', { class: 'catalog-template' },
      el('span', { class: 'catalog-template-badge' }, 'Шаблон'),
      el('span', {}, entry.templateMeta?.appliesTo || '')));
  }
  const spell = kind === 'spells' ? getSpellById(entry.gameId) : null;
  if (spell) {
    body.append(el('button', { type: 'button', class: 'btn btn-sm btn-ghost',
      onClick: event => openSpellRules(spell, event.currentTarget, { showCatalog: false }),
    }, 'Игровая карточка заклинания'));
  }
  const fields = kind === 'items'
    ? [['Item Type', 'Тип'], ['Item Rarity', 'Редкость'], ['Requires Attunement', 'Настройка'],
      ['Weight', 'Вес, фнт.'], ['AC', 'КД'], ['Damage', 'Урон'], ['Range', 'Дистанция']]
    : kind === 'spells' ? [['Level', 'Уровень'], ['School', 'Школа'], ['Casting Time', 'Накладывание']] : [];
  const values = fields.flatMap(([key, title]) => {
    const value = entry.properties?.[key];
    return typeof value === 'string' && value.trim() || typeof value === 'number'
      ? [el('dt', {}, title), el('dd', {}, String(value))] : [];
  });
  if (values.length) body.append(el('dl', { class: 'catalog-properties' }, ...values));
  body.append(el('div', { class: 'catalog-description', lang: 'ru' }, entry.description));
}

export async function showCompendiumEntry(kind, id, opener) {
  try {
    const entry = (await loadEntries(kind)).find(row => row.catalogId === id);
    if (!entry) throw new Error('Запись недоступна');
    if (opener?.isConnected === false) return;
    showEntry(kind, entry, opener);
  } catch {
    if (opener?.isConnected === false) return;
    const { body } = openRuleDialog('Справочник', opener);
    body.textContent = 'Не удалось открыть карточку. Попробуйте ещё раз.';
  }
}

export async function showSpellCompendium(spell, opener) {
  try {
    const matches = (await loadEntries('spells')).filter(row => row.gameId === spell.id);
    if (opener?.isConnected === false) return;
    if (matches.length === 1) {
      showEntry('spells', matches[0], opener);
      return;
    }
    const { body } = openRuleDialog(spell.name, opener);
    body.append(el('h2', {}, spell.name));
    if (!matches.length) body.append(el('p', {}, 'Для этого заклинания отдельной карточки в импорте пока нет.'));
    for (const row of matches) {
      body.append(el('button', { type: 'button', class: 'catalog-entry',
        onClick: event => showEntry('spells', row, event.currentTarget),
      }, row.book));
    }
  } catch {
    if (opener?.isConnected === false) return;
    const { body } = openRuleDialog(spell.name, opener);
    body.textContent = 'Не удалось открыть карточку из справочника.';
  }
}

export async function showCompendiumByName(kind, name, opener) {
  try {
    const wanted = norm(name);
    const matches = (await loadEntries(kind)).filter(row => [row.name, row.originalName].some(value => norm(value) === wanted));
    if (opener?.isConnected === false) return;
    if (matches.length === 1) {
      showEntry(kind, matches[0], opener);
      return;
    }
    const { body } = openRuleDialog(name, opener);
    if (!matches.length) {
      body.append(el('a', { href: '#/catalog/' + kind, class: 'btn btn-sm btn-ghost',
        onClick: event => event.currentTarget.closest('dialog').close(),
      }, 'Открыть раздел справочника'));
    } else {
      body.append(el('h2', {}, name), ...matches.map(row => el('button', {
        type: 'button', class: 'catalog-entry', onClick: event => showEntry(kind, row, event.currentTarget),
      }, row.book)));
    }
  } catch {
    if (opener?.isConnected === false) return;
    const { body } = openRuleDialog(name, opener);
    body.textContent = 'Не удалось открыть карточку из справочника.';
  }
}

export async function renderCompendium(container, kind = 'classes', entryId) {
  if (!Object.hasOwn(GROUPS, kind)) kind = 'classes';
  document.querySelector('.create-header-id')?.remove();
  document.querySelector('.app-header')?.classList.remove('app-header--create');
  document.getElementById('header-actions')?.replaceChildren(
    el('a', { class: 'btn btn-ghost btn-sm', href: '#/' }, '← Герои'));

  const nav = el('nav', { class: 'catalog-tabs', 'aria-label': 'Разделы справочника' },
    ...Object.entries(GROUPS).map(([key, title]) => el('a', {
      class: 'btn btn-sm ' + (key === kind ? 'btn-primary' : 'btn-ghost'),
      href: '#/catalog/' + key,
      ...(key === kind ? { 'aria-current': 'page' } : {}),
    }, title)));
  const summary = el('p', { class: 'catalog-meta', 'aria-live': 'polite' }, 'Загрузка…');
  const results = el('ul', { class: 'catalog-results' });
  const controls = el('div', { class: 'catalog-controls' });
  const pagination = el('nav', { class: 'catalog-tabs', 'aria-label': 'Страницы справочника' });
  const page = el('section', { class: 'page-wrap catalog-page' },
    el('h1', {}, 'Справочник D&D 5e'), nav, controls, summary, results, pagination);
  container.replaceChildren(page);
  try {
    const entries = await loadEntries(kind);
    if (!page.isConnected) return;
    const search = el('input', { type: 'search', placeholder: 'Русское или английское название',
      'aria-label': 'Поиск по названию', class: 'hs-input' });
    const booksOf = row => [row.book, ...(row.alternateBooks || [])];
    const books = [...new Set(entries.flatMap(booksOf))].sort(collator.compare);
    const book = el('select', { 'aria-label': 'Книга', class: 'hs-input' },
      el('option', { value: '' }, 'Все книги'), ...books.map(name => el('option', { value: name }, name)));
    controls.append(search, book);
    // Фильтры строятся из данных компендиума: если поле отсутствует у всех записей
    // раздела, селект не рендерится (значения не хардкодятся).
    const SOURCE_LABELS = { core: 'Основные правила', supplement: 'Дополнения', setting: 'Сеттинги', adventure: 'Приключения' };
    const facet = (field, label, allLabel, labels) => {
      const values = [...new Set(entries.map(row => row[field]).filter(Boolean))].sort(collator.compare);
      if (!values.length) return null;
      return el('select', { 'aria-label': label, class: 'hs-input' },
        el('option', { value: '' }, allLabel),
        ...values.map(value => el('option', { value }, labels?.[value] || value)));
    };
    const source = facet('sourceCategory', 'Источник', 'Все источники', SOURCE_LABELS);
    const setting = facet('setting', 'Сеттинг', 'Все сеттинги');
    if (source) controls.append(source);
    if (setting) controls.append(setting);
    let offset = 0;
    function populate() {
      const query = norm(search.value.trim());
      const matches = entries.filter(row => (!book.value || booksOf(row).includes(book.value)) &&
        (!source?.value || row.sourceCategory === source.value) &&
        (!setting?.value || row.setting === setting.value) &&
        (!query || norm(row.name).includes(query) || norm(row.originalName).includes(query)));
      const visible = matches.slice(offset, offset + PAGE_SIZE);
      summary.textContent = matches.length
        ? `${offset + 1}–${offset + visible.length} из ${matches.length} записей` : 'Записи по этому запросу не найдены';
      results.replaceChildren(...visible.map(row => {
        const button = el('button', { type: 'button', class: 'catalog-entry',
          onClick: event => showEntry(kind, row, event.currentTarget) },
        el('strong', {}, row.name), el('small', { class: 'catalog-meta' }, row.originalName + ' · ' + row.book));
        return el('li', {}, button);
      }));
      pagination.replaceChildren();
      for (const [label, delta, available] of [
        ['Назад', -PAGE_SIZE, offset > 0],
        ['Дальше', PAGE_SIZE, offset + visible.length < matches.length],
      ]) {
        const button = el('button', { class: 'btn btn-sm btn-ghost', type: 'button',
          onClick: () => { offset += delta; populate(); results.scrollIntoView({ block: 'nearest' }); } }, label);
        button.disabled = !available;
        pagination.append(button);
      }
    }
    const reset = () => { offset = 0; populate(); };
    search.addEventListener('input', reset);
    book.addEventListener('change', reset);
    source?.addEventListener('change', reset);
    setting?.addEventListener('change', reset);
    populate();
    if (entryId) {
      const entry = entries.find(row => row.catalogId === entryId);
      if (entry) showEntry(kind, entry, search);
      else summary.textContent = 'Запись по этой ссылке не найдена';
    }
  } catch {
    if (page.isConnected) summary.textContent = 'Не удалось загрузить раздел. Откройте его ещё раз.';
  }
}
