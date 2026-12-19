import { el } from './utils.js';
import { INFUSIONS, infusionActiveLimit, infusionKnownLimit } from './artificer.js';
import { INVOCATIONS } from './data/warlock_invocations.js';
import { LVL1_SUBCLASSES } from './data/class_lvl1_subclasses.js';
import { SUBCLASS_FEATURES } from './data/subclass_features.js';


export function openRuleDialog(title, opener = document.activeElement) {
  const dialog = el('dialog', { class: 'creation-rule-dialog', 'aria-label': title });
  const close = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => dialog.close() }, 'Закрыть');
  const body = el('div', { class: 'creation-rule-body' });
  dialog.append(close, body);
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    dialog.remove();
    opener?.focus({ preventScroll: true });
  }, { once: true });
  dialog.showModal();
  return { dialog, body };
}

export function spellReaction(spell) {
  return String(spell.castingTime || '').match(/^(\d+\s+реакция),\s*(.+)$/is);
}

export function spellComponentLabels(spell, { names = false, details = false } = {}) {
  const components = spell.components || {};
  return [
    components.v && (names ? 'вербальный' : 'В'),
    components.s && (names ? 'соматический' : 'С'),
    components.m && (names ? 'материальный' : details && components.material ? 'М (' + components.material + ')' : 'М'),
    components.royalty && (names ? 'авторские отчисления' : details && components.royaltyCost ? 'А (' + components.royaltyCost + ')' : 'А'),
  ].filter(Boolean);
}

export function openSpellRules(spell, opener, { params, actions = [], showCatalog = true } = {}) {
  const reaction = spellReaction(spell);
  const { dialog, body } = openRuleDialog(spell.name, opener);
  dialog.classList.add('is-spell-dialog');
  const kind = [
    spell.level === 0 ? 'Заговор' : spell.level + '-й уровень',
    spell.school,
    spell.ritual ? 'Ритуал' : null,
    spell.concentration ? 'Концентрация' : null,
  ].filter(Boolean).join(' · ');
  const paragraphs = text => String(text || '').split('\n').filter(Boolean).map(line => el('p', { class: 'cls-rules-p' }, line));
  const heading = title => el('div', { class: 'cls-rules-h' }, title);
  const casting = [reaction?.[1] || spell.castingTime, spell.range, spell.duration].filter(Boolean).join(' · ');
  const condition = reaction?.[0];
  body.append(
    el('h2', { class: 'cls-rules-title' }, spell.name),
    el('p', { class: 'cls-rules-meta' }, kind),
    ...(params || [el('div', { class: 'spl-params' }, casting)]),
    el('div', { class: 'cls-rules-full' },
      el('p', { class: 'cls-rules-p' }, 'Компоненты: ' + (spellComponentLabels(spell, { details: true }).join(', ') || '—')),
      ...(condition ? [heading('Условие реакции'), ...paragraphs(condition[0].toUpperCase() + condition.slice(1).replace(/\.?$/, '.'))] : []),
      heading('Эффект'), ...paragraphs(spell.description),
      ...(spell.higherLevels ? [heading('На больших уровнях'), ...paragraphs(spell.higherLevels)] : [])),
  );
  if (actions.length) body.append(el('div', { class: 'hs-spell-actions' }, ...actions));
  if (showCatalog) {
    body.append(el('button', { type: 'button', class: 'btn btn-sm btn-ghost',
      onClick: async event => {
        const button = event.currentTarget;
        const { showSpellCompendium } = await import('./screens/compendium.js');
        if (button.isConnected) showSpellCompendium(spell, button);
      },
    }, 'Запись в справочнике'));
  }
  if (spell.sourceAbbr?.length || spell.url) {
    body.append(el('p', { class: 'cls-rules-src' },
      spell.sourceAbbr?.length ? 'Источник: ' + spell.sourceAbbr.join(', ') : null,
      spell.sourceAbbr?.length && spell.url ? ' · ' : null,
      spell.url ? el('a', { class: 'spl-link', href: spell.url, target: '_blank', rel: 'noopener' }, 'на dnd.su ↗') : null));
  }
  return dialog;
}

/** Блоки текста правила (ТЗ v0.27): { h } подзаголовок, { p } абзац, { t, head } таблица. */
export function renderRuleBlocks(blocks) {
  return (blocks || []).map(b => {
    if (b.h) return el('div', { class: 'cls-rules-h' }, b.h);
    if (b.t) return el('div', { class: 'cls-rules-table-scroll' },
      el('table', { class: 'cls-rules-t' },
        b.head?.length ? el('thead', {}, el('tr', {}, ...b.head.map(h => el('th', { scope: 'col' }, h)))) : null,
        el('tbody', {}, ...b.t.map(r => el('tr', {}, ...r.map(c => el('td', {}, c)))))));
    return el('p', { class: 'cls-rules-p' }, b.p || '');
  });
}

/** Shared spell picker card used by creation and level-up. */
export function spellChoiceCard(sp, {
  badges = [], params = [], selected = false, disabled = false, locked = null,
  fixedFrom = null, onToggle, openDetails = openSpellRules,
} = {}) {
  const details = el('button', {
    class: 'btn btn-ghost btn-sm spl-details-btn', type: 'button', 'aria-haspopup': 'dialog',
    'aria-label': 'Подробнее: ' + sp.name,
    onClick: event => {
      event.stopPropagation();
      openDetails(sp, event.currentTarget);
    },
  }, 'Подробнее');

  const cls = 'spl-card' + (selected ? ' is-selected' : '') + (disabled ? ' is-disabled' : '')
    + (locked ? ' is-locked' : '') + (fixedFrom ? ' is-fixed' : '') + (fixedFrom > 1 ? ' is-later' : '')
    + (sp.ritual ? ' is-ritual' : '');
  const card = el('div', { class: cls },
    el('div', { class: 'spl-top' },
      el('span', { class: 'spl-mark' }, fixedFrom || locked ? '🔒' : selected ? '✓' : ''),
      el('div', { class: 'spl-head' },
        el('span', { class: 'spl-name' }, sp.name),
        el('span', { class: 'spl-school' }, sp.school || ''),
      ),
      details,
    ),
    ...params,
    locked ? el('div', { class: 'spl-locked' }, `🔒 уже есть — ${locked}`) : null,
    badges.length ? el('div', { class: 'spl-badges' }, ...badges) : null,
  );
  if (onToggle && !disabled && !locked) {
    card.setAttribute('role', 'button');
    card.setAttribute('aria-pressed', String(selected));
    card.tabIndex = 0;
    card.addEventListener('click', onToggle);
    card.addEventListener('keydown', e => {
      if (e.target !== card || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      onToggle();
    });
  }
  return card;
}

function wildShapeRuleBlocks(full) {
  const locations = full.flatMap((block, i) => block.h && full[i + 1]?.h === 'ПО' ? [i] : []);
  const validScore = text => /^\d+(?:\/\d+)?$/.test(text || '');
  const rule = full.slice(0, locations[0] ?? full.length).map(block => {
    if (!block.head?.includes('Список')) return block;
    const column = block.head.indexOf('Список');
    return { head: block.head.filter((_, i) => i !== column), t: block.t.map(row => row.filter((_, i) => i !== column)) };
  });
  const habitats = locations.map((start, i) => {
    const end = locations[i + 1] ?? full.length;
    const rows = [];
    for (let cursor = start + 4; cursor < end;) {
      const score = full[cursor++].p;
      const beast = full[cursor++]?.p;
      const speed = full[cursor]?.h || full[cursor]?.p;
      const hasSpeed = cursor < end && !validScore(speed);
      if (hasSpeed) cursor++;
      rows.push([score, beast, hasSpeed ? speed : 'Не указано']);
    }
    return { title: full[start].h, table: { head: ['ПО', 'Зверь', 'Полёт или плавание'], t: rows } };
  });
  return { rule, habitats };
}

export function renderClassRule(key, full) {
  const cap1 = text => text.charAt(0).toUpperCase() + text.slice(1);
  if (key === 'Друид:ДИКИЙ ОБЛИК') {
    const { rule, habitats } = wildShapeRuleBlocks(full);
    return [...renderRuleBlocks(rule), ...habitats.map(({ title, table }) =>
      el('details', { class: 'cls-reference-entry' }, el('summary', {}, title), ...renderRuleBlocks([table])))];
  }
  if (key === 'Изобретатель:ИНФУЗИРОВАНИЕ ПРЕДМЕТА') {
    const levels = [...new Set(INFUSIONS.map(infusion => infusion.min))].sort((a, b) => a - b);
    const targets = {
      'armor-shield': 'Доспех или щит', weapon: 'Простое или воинское оружие',
      focus: 'Жезл, посох или волшебная палочка', armor: 'Доспех',
      gem: 'Камень или кристалл', 'armor-robes': 'Доспех или одеяние',
      'ammo-weapon': 'Оружие со свойством «Боеприпас»', 'thrown-weapon': 'Метательное оружие',
      boots: 'Сапоги', shield: 'Щит', helmet: 'Шлем', ring: 'Кольцо',
    };
    return [
      ...renderRuleBlocks([
        { h: 'Выбор инфузий' },
        { p: `Это умение класса Изобретатель, в том числе у Алхимика. На 2-м уровне вы выбираете ${infusionKnownLimit(2)} известные инфузии и можете поддерживать ${infusionActiveLimit(2)} одновременно. Выбор доступен при повышении уровня.` },
      ]),
      ...levels.map(level => el('details', { class: 'cls-reference-entry', ...(level === 2 ? { open: '' } : {}) },
        el('summary', {}, `С ${level}-го уровня`), ...renderRuleBlocks([{
          head: ['Инфузия', 'Предмет', 'Настройка'],
          t: INFUSIONS.filter(infusion => infusion.min === level)
            .map(infusion => [infusion.name, infusion.replica ? 'Копия магического предмета' : targets[infusion.target],
              infusion.attune ? 'Нужна' : 'Не нужна']),
        }]))),
      ...renderRuleBlocks(full),
    ];
  }
  if (key === 'Колдун:ТАИНСТВЕННЫЕ ВОЗЗВАНИЯ') {
    return [
      ...renderRuleBlocks([...full, { h: 'Список воззваний' }]),
      ...INVOCATIONS.slice().sort((a, b) => a.name.localeCompare(b.name, 'ru')).map(invocation =>
        el('details', { class: 'cls-reference-entry' },
          el('summary', {}, cap1(invocation.name.toLowerCase()), el('small', {}, ' · ' + invocation.source)),
          ...renderRuleBlocks([
            { p: invocation.prerequisite ? 'Требование: ' + invocation.prerequisite : 'Без дополнительных требований.' },
            ...invocation.text.map(p => ({ p })),
          ]))),
    ];
  }
  if (key === 'Жрец:БОЖЕСТВЕННЫЙ КАНАЛ') {
    const rows = [
      ['Любой домен', 'Изгнание нежити', '2'],
      ['Опция TCE', 'Праведное восстановление', '2'],
      ...LVL1_SUBCLASSES.cleric.flatMap(domain =>
        Object.entries(SUBCLASS_FEATURES['Жрец'][domain.name]?.features || {}).flatMap(([level, features]) =>
          features.filter(feature => /^божественный канал:/i.test(feature))
            .map(feature => [domain.name, cap1(feature.split(': ')[1].toLowerCase()), level]))),
    ];
    return [
      ...renderRuleBlocks([
        { h: 'Варианты Божественного канала' },
        { p: 'Со 2-го уровня всем жрецам доступно Изгнание нежити. Домен добавляет свои варианты; они расходуют тот же запас применений.' },
        { head: ['Источник', 'Вариант', 'Уровень жреца'], t: rows },
        { p: 'При включённой опции TCE «Праведное восстановление» позволяет потратить применение канала на восстановление ячейки заклинания.' },
        ...full,
      ]),
    ];
  }
  return null;
}
