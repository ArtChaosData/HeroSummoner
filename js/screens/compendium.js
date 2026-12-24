import { el } from '../utils.js';
import { openRuleDialog, openSpellRules } from '../rule-dialog.js';
import { getSpellById } from '../data/spells.js';

const GROUPS = new Set(['classes', 'backgrounds', 'species', 'spells', 'items']);
const cache = new Map();
const collator = new Intl.Collator('ru', { numeric: true });
const compare = (a, b) => collator.compare(a.name, b.name) || collator.compare(a.book, b.book);
const norm = value => String(value || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');

function loadEntries(kind) {
  if (!GROUPS.has(kind)) return Promise.reject(new Error('Раздел не найден'));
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
      onClick: event => openSpellRules(spell, event.currentTarget),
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
      body.textContent = 'Подробного описания для этой записи нет.';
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
