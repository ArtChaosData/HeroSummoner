import { el } from './utils.js';
import { openRuleDialog } from './rule-dialog.js';
import { SPIRITS, companionStats } from './companions.js';

const sizes = { Tiny: 'Крошечный', Small: 'Маленький', Medium: 'Средний' };
const speeds = { walk: 'Пешком', fly: 'Полёт', climb: 'Лазание', swim: 'Плавание', burrow: 'Копание' };
const fractionalCr = { 0.125: '⅛', 0.25: '¼' };
const types = { beast: 'зверь', fiend: 'исчадие', dragon: 'дракон', fey: 'фея' };
const senses = { darkvision: 'Тёмное зрение', blindsight: 'Слепое зрение', passive_perception: 'Пассивное Восприятие', tremorsense: 'Чувство вибрации', truesight: 'Истинное зрение' };
const damageTypes = { slashing: 'рубящий', piercing: 'колющий', bludgeoning: 'дробящий', poison: 'яд', fire: 'огонь', cold: 'холод', lightning: 'электричество', acid: 'кислота',
  "bludgeoning, piercing, and slashing from nonmagical weapons that aren't silvered": 'дробящий, колющий и рубящий от немагического непосеребрённого оружия',
  'bludgeoning, piercing, and slashing from nonmagical weapons': 'дробящий, колющий и рубящий от немагического оружия' };
const conditions = { poisoned: 'отравление' };
const skills = { perception: 'Восприятие', stealth: 'Скрытность', deception: 'Обман', insight: 'Проницательность', persuasion: 'Убеждение', survival: 'Выживание' };
const abilities = [['str','Сила'], ['dex','Ловкость'], ['con','Телосложение'], ['int','Интеллект'], ['wis','Мудрость'], ['cha','Харизма']];
const sources = { 'SRD 5.1': 'Основные правила · SRD 5.1', TCE: 'Tasha’s Cauldron of Everything', BAM: 'Boo’s Astral Menagerie',
  ERLW: 'Eberron: Rising from the Last War', IDRotF: 'Icewind Dale: Rime of the Frostmaiden', MM: 'Monster Manual',
  MPMM: 'Mordenkainen Presents: Monsters of the Multiverse', OotA: 'Out of the Abyss', SKT: 'Storm King’s Thunder',
  ToA: 'Tomb of Annihilation', VGM: 'Volo’s Guide to Monsters', WBtW: 'The Wild Beyond the Witchlight' };
const signed = n => n < 0 ? '−' + Math.abs(n) : '+' + n;
const feet = value => String(value).replace(/\s*ft\./g, ' фт.').replace(/blind beyond this radius/g, 'за пределами радиуса не видит');
const button = (label, onClick, attrs = {}) => el('button', { type: 'button', class: 'hs-btn', onClick, ...attrs }, label);
const formSource = form => form.source || (form.hpFactor ? 'TCE' : 'SRD 5.1');

function section(title, content) {
  if (!content.length) return null;
  return el('section', { class: 'hs-companion-section' }, el('h4', { class: 'hs-companion-section-title' }, title), ...content);
}

function entry(name, text, tags = []) {
  return el('article', { class: 'hs-feature-row hs-companion-entry' },
    el('div', { class: 'hs-feature-head' }, el('strong', {}, name),
      ...tags.filter(Boolean).map(tag => el('span', { class: 'hs-source' }, tag))),
    text ? el('p', {}, text) : null);
}

function actionDamage(action, bonus) {
  const [base, type] = action.flatDamage || action.damage?.[0] || [];
  const damageType = type && (damageTypes[type.toLowerCase()] || type);
  if (action.flatDamage) return { formula: String(base + bonus), damageType };
  const match = base?.match(/^(\d+)[dк](\d+)(?:\s*([+-])\s*(\d+))?$/i);
  if (!match) return { formula: base?.replace('d', 'к'), damageType };
  const [, count, faces, sign, flat] = match;
  const adjusted = Number(flat || 0) * (sign === '-' ? -1 : 1) + bonus;
  const modifier = adjusted > 0 ? '+' + adjusted : adjusted < 0 ? String(adjusted) : '';
  return { formula: count + 'к' + faces + modifier, damageType };
}

export function companionActionInfo(action) {
  const bonus = action.rangerBonus || 0;
  const attackBonus = Number.isFinite(action.attack) ? action.attack + bonus : null;
  const attack = attackBonus == null ? '' : signed(attackBonus);
  const { formula, damageType } = actionDamage(action, bonus);
  const damage = formula ? [formula, damageType].filter(Boolean).join(' · ') : '';
  return { attack, attackBonus, formula, damageType, damage };
}

function actionEntry(action, rollAttack, rollDamage) {
  const { attack, attackBonus, formula, damageType, damage } = companionActionInfo(action);
  if (!attack && !damage) return entry(action.name, action.text);
  const attackButton = rollAttack && attack ? button('Атака', event => rollAttack(action.name, attackBonus, event), {
    class: 'hs-btn hs-primary', 'aria-label': 'Бросок атаки — ' + action.name, 'data-companion-roll': 'attack'
  }) : null;
  const damageButton = rollDamage && formula && /^(?:\d+к\d+(?:[+-]\d+)?|-?\d+)$/.test(formula)
    ? button('Урон', () => rollDamage(action.name, formula, damageType), {
      'aria-label': 'Бросок урона — ' + action.name, 'data-companion-roll': 'damage'
    }) : null;
  return el('article', { class: 'hs-feature-row hs-companion-entry hs-combat-action' },
    el('div', { class: 'hs-companion-action-info' },
      el('strong', {}, action.name), combatMetrics({ attack, damage, reach: action.reach }),
      action.text ? el('p', {}, action.text) : null),
    attackButton || damageButton ? el('div', { class: 'hs-companion-action-rolls' }, attackButton, damageButton) : null);
}

export function combatMetrics({ attack, damage, reach }) {
  const metric = (label, value) => value ? el('span', { class: 'hs-combat-metric' },
    el('span', { class: 'hs-combat-metric-label' }, label), el('strong', {}, value)) : null;
  return el('div', { class: 'hs-combat-metrics' }, metric('Атака', attack), metric('Урон', damage), metric('Досягаемость', reach));
}

const phrase = (label, text) => el('div', { class: 'hs-companion-detail' }, el('span', { class: 'hs-muted' }, label), el('strong', {}, text));
const proficiency = ([name, value]) => {
  const key = name.replace(/^(Skill|Saving Throw): /, '');
  return [skills[key.toLowerCase()] || key, signed(value)];
};

export function companionFacts(stats, spirit) {
  const properties = [['damage_vulnerabilities', 'Уязвимости'], ['damage_resistances', 'Сопротивления'], ['damage_immunities', 'Иммунитет к урону'], ['condition_immunities', 'Иммунитет к состояниям']];
  return {
    meta: [sizes[stats.size] || stats.size, spirit || types[stats.type], stats.cr == null ? null : `ПО ${fractionalCr[stats.cr] || stats.cr}`, stats.source].filter(Boolean).join(' · '),
    movement: Object.entries(stats.speed || {}).filter(([,value])=>parseFloat(value)>0).map(([key,value])=>[speeds[key] || key, feet(value)]),
    senses: Object.entries(stats.senses || {}).map(([name,value])=>[senses[name] || name, feet(value)]),
    languages: stats.languages ? feet(stats.languages.replace(/\bCommon\b/g, 'Общий').replace(/\btelepathy\b/g, 'телепатия')) : '',
    properties: properties.filter(([key])=>stats[key]?.length).map(([key,title])=>[title, stats[key].map(item=>{
      const token = typeof item === 'string' ? item : item?.index;
      return conditions[token] || damageTypes[token] || token;
    }).filter(Boolean).join(', ')]),
    profs: (stats.profs || []).map(proficiency),
  };
}

export function companionStatBlock(stats, spirit, { showHp = true, rollHintId, rollCheck, rollAttack, rollDamage } = {}) {
  const abilityTiles = abilities.map(([key, name], i) => {
    const value = stats.stats[i];
    const modifier = Math.floor((value - 10) / 2);
    const checkBonus = modifier + (stats.abilityCheckBonus || 0);
    const control = rollCheck ? {
      type: 'button', onClick: event => rollCheck(name, checkBonus, event),
      'aria-label': `Проверка: ${name}, бонус к броску ${signed(checkBonus)}, значение ${value}`,
      'aria-describedby': rollHintId
    } : {};
    return el(rollCheck ? 'button' : 'div', { class: 'hs-ability hs-ability-' + key + ' hs-companion-ability', ...control },
      el('span', { class: 'hs-ability-name' }, name),
      el('strong', { class: 'hs-companion-modifier', 'aria-label': 'Модификатор ' + name }, signed(modifier)),
      el('span', { class: 'hs-companion-score', 'aria-label': 'Значение ' + name }, String(value)));
  });
  const facts = companionFacts(stats, spirit);
  const { profs } = facts;
  return el('div', { class: 'hs-companion-stats' },
    el('p', { class: 'hs-muted hs-companion-meta' }, facts.meta),
    el('div', { class: 'hs-companion-overview' },
      section('Защита и скорость', [el('dl', { class: 'hs-companion-move' },
        ...[['КД', String(stats.ac)], ...(showHp ? [['Хиты', String(stats.hp)]] : []),
          ...facts.movement]
          .map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)) ))]),
      section('Характеристики', [el('div', { class: 'hs-companion-abilities' }, ...abilityTiles),
        rollCheck ? el('p', { class: 'hs-muted hs-companion-roll-hint', id: rollHintId },
          'Shift — преимущество · Alt — помеха') : null])),
    el('div', { class: 'hs-companion-detail-grid' },
      ...facts.senses.map(([label,value])=>phrase(label,value)),
      facts.languages ? phrase('Языки', facts.languages) : null,
      ...facts.properties.map(([label,value])=>phrase(label,value)),
      profs.length === 1 ? phrase('Владение', profs[0].join(' ')) : null),
    profs.length > 1 ? section('Владения', [el('div', { class: 'hs-companion-detail-grid' }, ...profs.map(([label,value]) => phrase(label,value)))]) : null,
    section('Черты', stats.traits.map(([name, text]) => entry(name, text))),
    section('Действия', stats.actions.map(action => actionEntry(action, rollAttack, rollDamage))));
}

export function openCompanionPicker({ record, kind, forms, opener, onSelect, selectedId, selectedSpirit }) {
  const familiar = kind === 'familiar';
  const title = familiar ? 'Выбрать форму фамильяра' : 'Выбрать спутника';
  const { body, dialog } = openRuleDialog(title, opener);
  dialog.classList.add('hs-companion-dialog');
  const search = el('input', { type: 'search', class: 'mech-race-search', placeholder: 'Поиск по имени', 'aria-label': 'Поиск по имени', autocomplete: 'off' });
  const options = el('div', { class: 'hs-companion-options', 'aria-label': 'Формы существ' });
  const spirit = familiar ? el('select', { class: 'hs-input', 'aria-label': 'Тип духа' },
    ...SPIRITS.map(name => el('option', { value: name }, name))) : null;
  if (spirit && SPIRITS.includes(selectedSpirit)) spirit.value = selectedSpirit;
  let selected = forms.find(form => form.id === selectedId) || null;
  const preview = el('section', { class: 'hs-companion-preview', 'data-testid': 'companion-preview', 'tabindex': '-1' });
  const confirm = button(familiar ? 'Призвать' : 'Выбрать', () => {
    if (!selected) return;
    dialog.close();
    onSelect(selected, spirit?.value);
  }, { class: 'hs-btn hs-primary' });
  const paint = () => {
    confirm.disabled = !selected;
    preview.replaceChildren(...(selected
      ? [el('h3', {}, selected.name), companionStatBlock(companionStats(record, kind, selected), spirit?.value)]
      : [el('p', { class: 'mech-cls-ph' }, 'Выберите существо, чтобы посмотреть его характеристики.')]));
  };
  const normalize = text => text.toLowerCase().replace(/ё/g, 'е');
  const groups = new Map();
  for (const form of forms) {
    const source = formSource(form);
    if (!groups.has(source)) groups.set(source, []);
    groups.get(source).push(form);
  }
  const rows = new Map();
  for (const [source, entries] of [...groups].sort(([a], [b]) => Number(b === 'SRD 5.1') - Number(a === 'SRD 5.1') || (sources[a] || a).localeCompare(sources[b] || b))) {
    const group = el('section', { class: 'hs-companion-option-group' },
      el('h3', { class: 'mech-race-group-hd' }, el('span', { class: 'mech-race-group-id' }, sources[source] || source)));
    for (const form of entries) {
      const option = button(form.name, () => {
        selected = form;
        for (const [candidate, node] of rows) {
          node.classList.toggle('is-selected', candidate === form);
          node.setAttribute('aria-pressed', String(candidate === form));
        }
        paint();
        if (matchMedia('(max-width: 650px)').matches) preview.scrollIntoView({ block: 'nearest' });
      }, { class: 'mech-cls-item' + (form === selected ? ' is-selected' : ''),
        'data-form-id': form.id, 'aria-pressed': String(form === selected) });
      rows.set(form, option);
      group.append(option);
    }
    options.append(group);
  }
  const empty = el('p', { class: 'mech-cls-ph', role: 'status', hidden: '' }, 'Ничего не найдено');
  options.append(empty);
  search.addEventListener('input', () => {
    const query = normalize(search.value.trim());
    for (const [form, node] of rows) node.hidden = !normalize(form.name + ' ' + (form.nameEn || '')).includes(query);
    for (const group of options.querySelectorAll('.hs-companion-option-group')) group.hidden = !group.querySelector('button:not([hidden])');
    empty.hidden = Boolean(options.querySelector('.hs-companion-option-group:not([hidden])'));
  });
  spirit?.addEventListener('change', paint);
  const header = el('header', { class: 'hs-companion-dialog-head' }, el('h2', { class: 'cls-rules-title' }, title));
  const controls = el('div', { class: 'hs-companion-filters' }, search, spirit ? el('label', {}, 'Тип духа', spirit) : null);
  const sidebar = el('aside', { class: 'hs-companion-sidebar' }, controls, options);
  const footer = el('footer', { class: 'hs-companion-dialog-footer' },
    familiar ? el('span', { class: 'hs-muted' }, 'Расходуемые компоненты · 10 зм') : null, confirm);
  body.append(header, el('div', { class: 'hs-companion-picker' }, sidebar, preview), footer);
  paint();
  search.focus();
}

export function companionHpControls(name, current, max, tempHp, changeHp, disabled = false) {
  const input = el('input', { class: 'hs-input', type: 'number', min: 0, max: 999, value: 1, 'aria-label': 'Количество хитов · ' + name });
  const apply = sign => {
    const value = Number(input.value);
    if (Number.isSafeInteger(value) && value > 0) changeHp(sign * value);
  };
  return el('div', { class: 'hs-companion-hp' },
    el('div', { class: 'hs-companion-hp-value', 'aria-live': 'polite' }, el('span', { class: 'final-tile-k' }, 'Хиты'),
      el('strong', {}, `${current} / ${max}`), el('span', { class: 'hs-companion-sr-only' }, ' хитов'),
      tempHp > 0 ? el('span', { class: 'hs-temp' }, '+' + tempHp + ' врем.') : null),
    ...(disabled ? [] : [el('div', { class: 'hs-companion-hp-actions' }, input,
      button('Получить урон', () => apply(-1), { class: 'hs-btn hs-danger' }),
      button('Лечение', () => apply(1), { class: 'hs-btn hs-positive' }),
      button('Врем.', () => {
        const value = input.valueAsNumber;
        if (Number.isSafeInteger(value) && value >= 0) changeHp(value, true);
      }, { class: 'hs-btn hs-temp', 'aria-label': 'Установить временные хиты',
        title: 'Заменяет текущие временные хиты. Введите 0, чтобы снять их.' }))]));
}
