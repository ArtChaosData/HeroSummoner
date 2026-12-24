/**
 * HeroSummoner — общие элементы интерфейса снаряжения (Э3, ТЗ 4.4.7 v0.32):
 * текст правила для панели «Правило» / шторки, инвентарь по категориям с «надет / снят» и КД.
 * Используют: шаг «Снаряжение» и «Финал» (create-new.js), лист персонажа (sheet.js).
 */
import { el } from './utils.js';
import {
  itemById, entryName, entryUnitWeight, entryUnitCost, itemStats, totalWeight, fmtWeight, fmtCoins, fmtGp, isProficient, armorClass, smallHeavyWarning,
  setEquipped, WEAPON_PROPERTIES, ARMOR_RULES, ITEM_GROUPS, PICK_GROUPS,
} from './equipment.js';

import { inventoryType, INVENTORY_TYPES } from './inventory-types.js';

const ARTICLE_TITLE = {
  '95-armor-and-shields': 'Доспехи и щиты', '96-arms': 'Оружие', '98-equipment': 'Снаряжение', '100-tools': 'Инструменты',
};

/** Узлы описания предмета для панели «Правило» — только тексты dnd.su (без отсебятины). */
export function itemRuleNodes(item, { profs } = {}) {
  if (!item) return [];
  const out = [el('div', { class: 'cls-rules-title' }, item.name)];
  const stats = itemStats(item);
  const meta = [stats, `Цена: ${item.cost}`, item.weight ? `Вес: ${item.weight}` : null].filter(Boolean).join(' · ');
  out.push(el('p', { class: 'cls-rules-meta' }, meta));
  const grp = item.group && ITEM_GROUPS[item.group];
  if (grp && item.category !== 'armor' && item.category !== 'shield') out.push(el('p', { class: 'cls-rules-meta' }, grp.name));
  const prof = isProficient(item, profs);
  if (prof === true) out.push(el('p', { class: 'eq-rule-prof is-yes' }, '✓ Вы владеете'));
  if (prof === false) out.push(el('p', { class: 'eq-rule-prof is-no' }, '⚠️ Нет владения'));
  const para = (title, text) => {
    if (!text) return;
    out.push(el('p', { class: 'cls-rules-p' }, title ? el('strong', {}, title + '. ') : null, text));
  };
  if (item.description) {
    out.push(el('div', { class: 'cls-rules-lbl' }, 'Описание'));
    para(item.descriptionTitle || null, item.description);
  }
  if (item.category === 'weapon') {
    const props = [...(item.properties || [])];
    if (props.some(p => p.range) && !props.some(p => p.id === 'range')) props.push({ id: 'range' });
    if (props.length) out.push(el('div', { class: 'cls-rules-lbl' }, 'Свойства'));
    for (const p of props) {
      const r = WEAPON_PROPERTIES[p.id];
      if (r) para(r.name, r.text);
    }
  }
  if (item.category === 'armor' || item.category === 'shield') {
    const R = ARMOR_RULES.rules || {};
    out.push(el('div', { class: 'cls-rules-lbl' }, 'Правила'));
    if (item.category === 'armor') para(ITEM_GROUPS[item.group]?.name, ARMOR_RULES.intro?.[item.group]);
    if (item.category === 'shield') para('Щиты', R['Щиты']);
    if (item.strReq) para('Тяжёлые доспехи', R['Тяжёлые доспехи']);
    if (item.stealthDisadv) para('Скрытность', R['Скрытность']);
    if (prof === false) para('Владение доспехами', R['Владение доспехами']);
    const kind = item.category === 'shield' ? 'Щит' : ITEM_GROUPS[item.group]?.name;
    const dd = (ARMOR_RULES.donDoff || []).find(d => d.kind === kind);
    if (dd) out.push(el('p', { class: 'cls-rules-p' }, el('strong', {}, 'Надевание / снятие. '), `${dd.don} / ${dd.doff}`));
  }
  if (item.category === 'kit') {
    out.push(el('div', { class: 'cls-rules-lbl' }, 'Состав'));
    out.push(el('p', { class: 'cls-rules-p' }, item.contentsText));
    if (item.weightPartial) {
      out.push(el('p', { class: 'cls-rules-note' },
        `Вес набора в таблице PHB не указан; ≈ ${fmtWeight(item.weightLb)} — сумма предметов состава, которые есть в таблице снаряжения.`));
    }
  }
  if (grp?.description && !item.description) {
    out.push(el('div', { class: 'cls-rules-lbl' }, grp.name));
    para(null, grp.description);
  }
  if (!item.description && !['weapon', 'armor', 'shield', 'kit'].includes(item.category) && !grp?.description) {
    out.push(el('p', { class: 'cls-rules-note' }, 'Описания этого предмета на dnd.su нет — только цена и вес.'));
  }
  const page = (item.url || '').match(/inventory\/([^/]+)\//)?.[1];
  out.push(el('div', { class: 'cls-rules-src' }, 'Источник: dnd.su — ',
    el('a', { href: item.url, target: '_blank', rel: 'noopener' }, ARTICLE_TITLE[page] || 'Инвентарь'), ' (PHB)'));
  return out;
}

/** Описание группы вложенного выбора (фокусировки, инструменты). */
export function groupRuleNodes(groupKey) {
  const g = PICK_GROUPS[groupKey];
  const src = { 'musical-instrument': 'musical-instrument', 'arcane-focus': 'arcane-focus', 'holy-symbol': 'holy-symbol',
    'druidic-focus': 'druidic-focus' }[groupKey];
  const d = src && ITEM_GROUPS[src]?.description;
  return [el('div', { class: 'cls-rules-title' }, g?.label || ''), d ? el('p', { class: 'cls-rules-p' }, d) : null].filter(Boolean);
}

// ─── Панель «Правило» (≥1200 px) / шторка (узкие экраны) ─────────────────────

const WIDE = typeof window !== 'undefined' ? window.matchMedia('(min-width: 1200px)') : { matches: false };

export function makeRulePanel(emptyText = 'Нажмите ⓘ у предмета, чтобы увидеть описание и правила dnd.su.') {
  const aside = el('aside', { class: 'cls-rules eq-rules', 'aria-live': 'polite' });
  const reset = () => {
    aside.innerHTML = '';
    aside.append(el('div', { class: 'cls-rules-title is-empty' }, 'Правило'), el('p', { class: 'cls-rules-note' }, emptyText));
  };
  reset();
  function openSheet(nodes) {
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const sheet = el('div', { class: 'cls-sheet', role: 'dialog', 'aria-modal': 'true' },
      el('div', { class: 'cls-sheet-grip' }),
      el('button', { class: 'cls-sheet-x', 'aria-label': 'Закрыть', onClick: close }, '✕'),
      el('div', { class: 'cls-sheet-body' }, ...nodes),
    );
    const bg = el('div', { class: 'cls-sheet-bg' }, sheet);
    bg.addEventListener('click', e => { if (e.target === bg) close(); });
    document.addEventListener('keydown', onKey);
    document.body.append(bg);
  }
  function show(nodes) {
    if (WIDE.matches && aside.isConnected) { aside.innerHTML = ''; aside.append(...nodes); }
    else openSheet(nodes);
  }
  /** Кнопка «ⓘ»: nodesFn() строит содержимое по клику. */
  function infoBtn(nodesFn, title = 'Описание и правила') {
    const b = el('button', { class: 'cls-info-btn eq-info', type: 'button', title, 'aria-label': title }, 'i');
    b.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); show(nodesFn()); });
    return b;
  }
  return { aside, show, infoBtn, reset };
}

// ─── Состав набора строками (B-10, вариант А Совета 2026-09-28) ───────────────
// Набор хранится одной записью (цена и вес — целиком), а показывается раскрытым: под заголовком
// набора — предметы состава dnd.su (contents) с количеством, весом и ⓘ. Предметы состава,
// которых нет в таблице снаряжения PHB (id: null), — строкой текста dnd.su без веса.

/** Строки состава набора. kitQty — сколько наборов в записи. */
// B-39 Б (решение заказчика 2026-09-29): содержимое наборов — именительный падеж. Предметы без записи в каталоге
// в данных — кусок фразы dnd.su «…содержит коробку для пожертвований…» (винительный); на экран — так:
const KIT_TEXT_NOM = {
  'коробку для пожертвований': 'Коробка для пожертвований', '2 упаковки благовоний': 'Упаковка благовоний',
  'кадило': 'Кадило', 'облачение': 'Облачение', 'научную книгу': 'Научная книга',
  'небольшую сумочку с песком': 'Небольшая сумочка с песком', 'небольшой нож': 'Небольшой нож',
  '10 футов лески': 'Леска (10 футов)',
};
const kitTextName = t => KIT_TEXT_NOM[t] || (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

export function kitContents(kit, kitQty = 1) {
  if (!kit || kit.category !== 'kit' || !Array.isArray(kit.contents)) return [];
  return kit.contents.map(c => {
    const it = c.id ? itemById(c.id) : null;
    const n = (c.qty || 1) * (kitQty || 1);
    const w = it?.weightLb != null ? it.weightLb * n : null;
    const name = it ? it.name : kitTextName(c.text);
    return { it, n, w, name };
  });
}

export function kitContentRows(kit, kitQty = 1, { rules, profs, openItem } = {}) {
  return kitContents(kit, kitQty).map(({it,n,w,name}) => {
    const label = openItem ? el('button', { type: 'button', class: 'eq-kit-link cls-rule-link', 'aria-haspopup': 'dialog',
      onClick: event => openItem(name, it ? itemRuleNodes(it, { profs }) : [
        el('h2', { class: 'cls-rules-title' }, name),
        el('p', { class: 'cls-rules-p' }, 'Предмет из состава набора «' + kit.name + '».'),
      ], event.currentTarget),
    }, name) : name;
    return el('div', { class: 'eq-kit-row' },
      el('span', { class: 'eq-kit-name' }, label, n > 1 ? el('span', { class: 'eq-qty' }, ' ×' + n) : null),
      el('span', { class: 'eq-kit-meta' }, w ? fmtWeight(w) : ''),
      openItem ? null : rules && it ? rules.infoBtn(() => itemRuleNodes(it, { profs })) : el('span', { class: 'eq-kit-noinfo' }),
    );
  });
}

// ─── Инвентарь по категориям (Финал, лист) ────────────────────────────────────

const VIEW_CATS = [
  { id: 'weapon', label: 'Оружие',     test: it => it?.category === 'weapon' },
  { id: 'armor',  label: 'Доспехи',    test: it => it?.category === 'armor' || it?.category === 'shield' },
  { id: 'gear',   label: 'Снаряжение', test: () => true },
];
const SOURCE_LABEL = { class: 'класс', background: 'предыстория', purchase: 'куплено' };

/**
 * Список инвентаря по категориям Оружие / Доспехи / Снаряжение / Золото, КД и ⚠️.
 * entries — equipment.items; onToggle(entries) — после «надеть / снять» (null → только чтение).
 */
/** acExtra(entries) → доп. предупреждения к КД (B-35: «КД в доспехе N, без доспеха было бы M» — считает мастер). */
export function buildInventoryView({ entries, coins, stats, profs, onToggle, rules, acTotal = true, size = null, acExtra = null, compact = false, openItem = null }) {
  const root = el('div', { class: compact ? 'eq-view eq-view-compact' : 'eq-view' });
  const wearButtons = new Map();
  const openKits = new Set();

  function appendRows(parent, items) {
    for (const entry of items) {
      parent.append(invRow(entry));
      if (entry.custom) continue;
      const kitRows = kitContentRows(itemById(entry.id), entry.qty || 1, { rules, profs });
      if (!kitRows.length) continue;
      const contents = el('div', { class: 'eq-kit-list' }, ...kitRows);
      parent.append(contents);
    }
  }

  function appendCompact(acInfo) {
    root.append(el('div', { class: 'eq-view-totals' },
      el('span', {}, 'Вес ', el('strong', {}, fmtWeight(totalWeight(entries)))),
      el('span', {}, 'Монеты ', el('strong', {}, fmtCoins(coins))),
    ));
    const groups = new Map(INVENTORY_TYPES.map(([type]) => [type, []]));
    for (const entry of entries) groups.get(inventoryType(entry)).push(entry);
    for (const [type, label] of INVENTORY_TYPES) {
      const items = groups.get(type);
      if (items.length) root.append(el('section', { class: 'eq-final-group' },
        el('h4', { class: 'eq-view-cat' }, label),
        ...items.map(entry => compactRow(entry, label))));
    }
    const warnings = acBlock({ ...acInfo, warnings: acInfo.warnings.filter(w => w.kind !== 'stealth') }, { total: acTotal });
    if (warnings.childElementCount) root.append(warnings);
  }

  function compactRow(entry, categoryLabel) {
    const item = !entry.custom && itemById(entry.id);
    const bareName = entryName(entry);
    const shortArmor = /^(Стёганый|Кожаный|Проклёпанный кожаный|Шкурный|Чешуйчатый|Колечный|Наборный)$/i;
    const name = item?.category === 'armor' && shortArmor.test(bareName) ? bareName + ' доспех' : bareName;
    const weight = entryUnitWeight(entry) * (entry.qty || 1);
    const purchased = entry.source === 'purchase';
    const source = purchased ? null : SOURCE_LABEL[entry.source];
    const sourceStyle = entry.source === 'class' ? ' is-class' : entry.source === 'background' ? ' is-background' : '';
    const price = purchased ? fmtGp(entryUnitCost(entry) * (entry.qty || 1)) + ' зм' : null;
    const label = el('button', { type: 'button', class: 'cls-rule-link eq-final-name', 'aria-haspopup': 'dialog',
      title: source, 'aria-description': source,
      onClick: event => {
        const nodes = item ? itemRuleNodes({ ...item, name }, { profs }) : [
          el('h2', { class: 'cls-rules-title' }, name),
          el('p', { class: 'cls-rules-meta' }, [categoryLabel, weight ? fmtWeight(weight) : null].filter(Boolean).join(' · ')),
          el('p', { class: 'cls-rules-p' }, entry.custom ? 'Свой предмет. Игровые свойства определяет Мастер.' : 'У этого предмета нет отдельного описания в каталоге.'),
        ];
        openItem(name, nodes, event.currentTarget);
      },
    }, name);
    const kitRows = item ? kitContentRows(item, entry.qty || 1, { profs, openItem }) : [];
    const kit = kitRows.length ? el('div', { class: 'eq-kit-list' }, ...kitRows) : null;
    const toggleKit = kit ? el('button', { type: 'button', class: 'eq-final-kit-toggle',
      'aria-label': 'Состав набора: ' + name, 'aria-expanded': String(openKits.has(entry)),
      onClick: event => {
        kit.hidden = !kit.hidden;
        if (kit.hidden) openKits.delete(entry); else openKits.add(entry);
        event.currentTarget.setAttribute('aria-expanded', String(!kit.hidden));
      },
    }, '▸') : null;
    if (kit) kit.hidden = !openKits.has(entry);
    return el('div', { class: 'eq-final-entry' + sourceStyle },
      el('div', { class: 'eq-final-row' },
        el('div', { class: 'eq-final-item' }, label,
          entry.qty > 1 ? el('span', { class: 'eq-qty' }, '×' + entry.qty) : null,
          wearButton(entry, item, name), toggleKit),
        el('span', { class: 'eq-view-meta eq-final-meta' },
          price ? el('span', { class: 'eq-final-price', title: 'Стоимость покупки' }, price) : null,
          weight ? el('span', { class: 'eq-final-weight' }, fmtWeight(weight)) : null)),
      kit);
  }

  function render(focusedItem) {
    wearButtons.clear();
    root.replaceChildren();
    const acInfo = armorClass(entries, stats, profs);
    const sh = smallHeavyWarning(entries, size); // B-16
    if (sh) acInfo.warnings = [...acInfo.warnings, sh];
    if (acExtra) acInfo.warnings = [...acInfo.warnings, ...(acExtra(entries) || [])];
    if (compact) {
      appendCompact(acInfo);
      wearButtons.get(focusedItem)?.focus({ preventScroll: true });
      return;
    }
    const used = new Set();
    for (const cat of VIEW_CATS) {
      const rows = entries.filter(e => !used.has(e) && !e.custom && cat.test(itemById(e.id)) || (cat.id === 'gear' && !used.has(e)));
      rows.forEach(e => used.add(e));
      if (!rows.length) continue;
      root.append(el('div', { class: 'eq-view-cat' }, cat.label));
      appendRows(root, rows);
    }
    root.append(el('div', { class: 'eq-view-cat' }, 'Золото'), el('div', { class: 'eq-view-row' },
      el('span', { class: 'eq-view-name' }, fmtCoins(coins))));
    root.append(acBlock(acInfo, { total: acTotal }));
  }
  function invRow(e) {
    const it = itemById(e.id);
    const prof = isProficient(it, profs);
    const w = entryUnitWeight(e);
    const row = el('div', { class: `eq-view-row${e.equipped ? ' is-equipped' : ''}` },
      el('span', { class: 'eq-view-name' }, entryName(e), e.qty > 1 ? el('span', { class: 'eq-qty' }, ` ×${e.qty}`) : null,
        e.custom ? el('span', { class: 'eq-badge is-custom' }, 'Свой предмет') : null,
        prof === false ? el('span', { class: 'eq-badge is-noprof', title: 'Нет владения' }, 'нет владения') : null),
      el('span', { class: 'eq-view-stat' }, it && !e.custom ? itemStats(it) : ''),
      el('span', { class: 'eq-view-meta' }, [SOURCE_LABEL[e.source], w ? fmtWeight(w * (e.qty || 1)) : null].filter(Boolean).join(' · ')),
    );
    if (rules && it && !e.custom) row.append(rules.infoBtn(() => itemRuleNodes(it, { profs })));
    const wear = wearButton(e, it, entryName(e));
    if (wear) row.append(wear);
    return row;
  }

  function wearButton(entry, item, name) {
    if (!item || entry.custom || (item.category !== 'armor' && item.category !== 'shield')) return null;
    const btn = el('button', {
      class: 'eq-wear-btn' + (entry.equipped ? ' is-on' : ''), type: 'button',
      'aria-label': (entry.equipped ? 'Снять: ' : 'Надеть: ') + name,
      'aria-pressed': String(Boolean(entry.equipped)),
    }, entry.equipped ? 'надет' : 'снят');
    if (!onToggle) btn.disabled = true;
    else {
      if (compact) wearButtons.set(entry, btn);
      btn.addEventListener('click', () => {
        setEquipped(entries, entry, !entry.equipped);
        onToggle(entries);
        render(entry);
      });
    }
    return btn;
  }
  render();
  return root;
}

/** Итог КД + предупреждения (тексты правил — дословно dnd.su). */
/** total: false — без строки итога КД (на «Финале» итог — в «Боевых параметрах», v0.39), только предупреждения. */
export function acBlock(acInfo, { total = true } = {}) {
  const worn = [acInfo.armor?.name, acInfo.shield?.name].filter(Boolean).join(' + ') || 'без доспеха';
  const box = el('div', { class: `eq-ac${total ? '' : ' is-warn-only'}` },
    total ? el('div', { class: 'eq-ac-main' }, el('span', { class: 'eq-ac-val' }, String(acInfo.ac)), el('span', { class: 'eq-ac-lbl' }, 'КД'),
      el('span', { class: 'eq-ac-worn' }, worn)) : null,
  );
  for (const w of acInfo.warnings) {
    if (w.kind === 'stealth') {
      box.append(el('p', { class: 'eq-ac-note' }, `Скрытность: Помеха (${w.items.join(', ')})`));
      continue;
    }
    if (w.kind === 'druid-metal' || w.kind === 'druid-ask') { // B-26: текст — дословно dnd.su («Друид» → «Владения»)
      box.append(el('p', { class: 'eq-ac-warn' }, w.kind === 'druid-metal'
        ? `⚠️ ${w.items.join(', ')} — металл: ${w.text} (dnd.su, «Друид»).`
        : `⚠️ ${w.items.join(', ')} — материал не указан, уточните у Мастера: ${w.text} (dnd.su, «Друид»).`));
      continue;
    }
    if (w.kind === 'ac-lower') { box.append(el('p', { class: 'eq-ac-warn' }, w.text)); continue; } // B-35
    const head = w.kind === 'prof' ? `⚠️ Нет владения: ${w.items.join(', ')}. `
      : w.kind === 'small-heavy' ? `⚠️ Тяжёлое оружие у Маленького персонажа: ${w.items.join(', ')}. `
      : `⚠️ Не хватает Силы для «${w.items[0]}» — скорость −10 фт. `;
    box.append(el('p', { class: 'eq-ac-warn' }, head, w.text));
  }
  return box;
}
