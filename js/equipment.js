/**
 * HeroSummoner — снаряжение: логика без DOM (этап Э3, ТЗ 4.4.7 v0.32).
 *
 * Данные — js/data/equipment.js (генерируется tools/gen_equipment.py с dnd.su, только PHB)
 * и js/data/class_starting_equipment.js (стартовое снаряжение классов, дословно с dnd.su).
 * Здесь: разбор вариантов а)/б)/в) в предметы каталога, вложенные выборы, владения,
 * КД из надетого, вес, монеты. Используют: шаг «Снаряжение», «Финал», лист персонажа, миграция.
 */
import { ITEMS, ITEM_GROUPS, WEAPON_PROPERTIES, ARMOR_RULES } from './data/equipment.js';
import { EXPANSION_RACES } from './data/race-expansion.js';
import { CATALOG_ITEMS } from './data/catalog-items.js';
import { CLASS_START_EQUIP } from './data/class_starting_equipment.js';

export { ITEMS, ITEM_GROUPS, WEAPON_PROPERTIES, ARMOR_RULES, CLASS_START_EQUIP };

const normName = s => String(s || '').trim().toLowerCase().replace(/ё/g, 'е');
const ITEM_BY_ID = new Map(ITEMS.map(i => [i.id, i]));
const ITEM_BY_NAME_EN = new Map(ITEMS.map(i => [normName(i.nameEn), i]));
const BY_NAME = new Map(ITEMS.map(i => [normName(i.name), i]));

// Дубликаты originalName → одна запись: приоритет sourceCategory 'core', при равенстве — первая
// (тот же образец, что CATALOG_BY_ORIGINAL в character.js; собранные экземпляры резолвятся по имени).
const CATALOG_BY_ORIGINAL = new Map();
for (const it of CATALOG_ITEMS) {
  if (!it.originalName) continue;
  const current = CATALOG_BY_ORIGINAL.get(it.originalName);
  if (!current || (current.sourceCategory !== 'core' && it.sourceCategory === 'core')) CATALOG_BY_ORIGINAL.set(it.originalName, it);
}
const CATALOG_BY_ID = new Map(CATALOG_ITEMS.map(it => [it.id, it]));
const BASE_ITEM_ALIASES = new Map([
  ['Arrows', 'arrows-20'],
  ['Blowgun Needles', 'blowgun-needles-50'],
  ['Crossbow Bolts', 'crossbow-bolts-20'],
  ['Sling Bullets', 'sling-bullets-20'],
  ['Hide Armor', 'hide'],
  ['Leather Armor', 'leather'],
  ['Padded Armor', 'padded'],
  ['Plate Armor', 'plate'],
  ['Splint Armor', 'splint'],
  ['Studded Leather Armor', 'studded-leather'],
  ['Hand Crossbow', 'crossbow-hand'],
  ['Heavy Crossbow', 'crossbow-heavy'],
  ['Light Crossbow', 'crossbow-light'],
]);

// Категория по itemType для записей без базового предмета (B.1); '(none)'/'чудесный предмет'/… → null.
const itemTypeCategory = type => ({
  'щит': 'shield',
  'доспех': 'armor', 'лёгкий доспех': 'armor', 'средний доспех': 'armor', 'тяжёлый доспех': 'armor',
  'оружие': 'weapon', 'рукопашное оружие': 'weapon', 'дальнобойное оружие': 'weapon',
  'боеприпасы': 'ammo', 'инструменты': 'tool', 'снаряжение': 'gear',
}[type] || null);

/**
 * Базовый предмет по originalName (B.1), три ступени:
 * 1) ITEMS по nameEn или проверенному соответствию; 2) linked-запись каталога → ITEMS;
 * 3) unlinked-запись каталога — у неё нет ac/damage, категория по itemType (известное ограничение).
 */
function resolveBase(originalName) {
  if (!originalName) return null;
  const byEn = ITEM_BY_NAME_EN.get(normName(originalName));
  if (byEn) return byEn;
  const rec = CATALOG_BY_ORIGINAL.get(originalName);
  const alias = ITEM_BY_ID.get(BASE_ITEM_ALIASES.get(originalName));
  if (alias) {
    // У базовых боеприпасов в ITEMS вес упаковки, а в компендиуме — одной штуки.
    return alias.category === 'ammo' ? { ...alias, weightLb: rec?.weightLb ?? null } : alias;
  }
  if (!rec) return null;
  if (rec.linked) return ITEM_BY_ID.get(rec.id) || null;
  return { id: rec.id, name: rec.name, nameEn: rec.nameEn, weightLb: rec.weightLb ?? null, category: itemTypeCategory(rec.itemType), unlinkedBase: true };
}

/** Категория каталожной записи: linked → ITEMS; иначе базовый предмет (baseItemOriginalName) или itemType. */
const catalogCategory = item => {
  if (!item) return null;
  if (item.linked) return ITEM_BY_ID.get(item.id)?.category ?? null;
  return resolveBase(item.baseItemOriginalName)?.category ?? itemTypeCategory(item.itemType);
};

export const INVENTORY_CATALOG = CATALOG_ITEMS.map(item => ({
  ...item,
  category: catalogCategory(item),
  costGp: null,
  cost: '—',
}));
const BY_ID = new Map([...ITEMS, ...INVENTORY_CATALOG.filter(item => !item.linked)].map(item => [item.id, item]));

export const itemById = id => (id ? BY_ID.get(id) || null : null);
export const itemByName = name => BY_NAME.get(normName(name)) || null;

/**
 * Резолвленный предмет инвентаря (B.2): характеристики базового предмета
 * (КД, тип доспеха, урон, свойства, вес, категория) + эффекты шаблона
 * (magicBonus, редкость, настройка) + choices.damageType.
 * Принимает запись инвентаря (id — каталожный или ITEMS; templateOriginalName —
 * собранный экземпляр) и возвращает null, если ни запись, ни база не найдены.
 * Дубликаты originalName резолвятся в пользу sourceCategory 'core'.
 */
export function resolveInventoryItem(entry) {
  if (!entry) return null;
  const rec = (entry.id ? CATALOG_BY_ID.get(entry.id) : null)
    || (entry.templateOriginalName ? CATALOG_BY_ORIGINAL.get(entry.templateOriginalName) : null)
    || null;
  const base = (rec?.linked ? ITEM_BY_ID.get(rec.id) : null)
    || (entry.id ? ITEM_BY_ID.get(entry.id) : null)
    || resolveBase(entry.baseItemOriginalName || rec?.baseItemOriginalName);
  if (!rec && !base) return null;
  const out = { ...(base || {}) };
  if (rec) {
    out.name = rec.name;
    out.nameEn = rec.nameEn;
    out.book = rec.book;
    out.catalogId = rec.catalogId;
    out.weightLb = (entry.templateOriginalName ? base?.weightLb ?? rec.weightLb : rec.weightLb ?? base?.weightLb) ?? null;
    out.rarity = rec.rarity ?? null;
    out.attunement = rec.attunement ?? null;
    out.magicBonus = rec.magicBonus ?? rec.templateMeta?.magicBonus ?? null;
    out.sourceCategory = rec.sourceCategory ?? null;
    out.isTemplate = rec.isTemplate;
    out.templateMeta = rec.templateMeta;
    out.itemType = rec.itemType;
    out.category = out.category ?? catalogCategory(rec);
  }
  if (entry.choices?.damageType) out.damageType = entry.choices.damageType;
  return out;
}

// ─── Группы для вложенного выбора ─────────────────────────────────────────────
// «любое простое оружие» = простое рукопашное + простое дальнобойное (таблица «Оружие», 96-arms).
const ids = g => ITEM_GROUPS[g]?.ids || [];
export const PICK_GROUPS = {
  simple:               { label: 'Простое оружие',             ids: [...ids('simple-melee'), ...ids('simple-ranged')] },
  martial:              { label: 'Воинское оружие',            ids: [...ids('martial-melee'), ...ids('martial-ranged')] },
  'simple-melee':       { label: 'Простое рукопашное оружие',  ids: ids('simple-melee') },
  'martial-melee':      { label: 'Воинское рукопашное оружие', ids: ids('martial-melee') },
  'musical-instrument': { label: 'Музыкальный инструмент',     ids: ids('musical-instrument') },
  'arcane-focus':       { label: 'Магическая фокусировка',     ids: ids('arcane-focus') },
  'holy-symbol':        { label: 'Священный символ',           ids: ids('holy-symbol') },
  'druidic-focus':      { label: 'Фокусировка друидов',        ids: ids('druidic-focus') },
};

/** Названия инструментов по таблице dnd.su (100-tools) — для выборов владения (Класс, Предыстория). */
export const TOOL_NAMES = {
  instrument: ids('musical-instrument').map(id => BY_ID.get(id).name),
  artisan:    ids('artisan-tools').map(id => BY_ID.get(id).name),
  gaming:     ids('gaming-set').map(id => BY_ID.get(id).name),
};

// ─── Варианты стартового снаряжения классов → предметы каталога ───────────────
// Ключ — текст варианта из CLASS_START_EQUIP (dnd.su, дословно, в нижнем регистре).
// Часть: { id, qty } — конкретный предмет; { pick, n, except } — n вложенных выборов из группы;
// req — «(если владеете)»: вариант доступен только при владении (armor:<вид> / weapon:<id>).
// «20 болтов / 20 стрел» — одна позиция таблицы «Арбалетные болты (20)» / «Стрелы (20)».
const P = (pick, n = 1, except) => ({ pick, n, ...(except ? { except } : {}) });
const I = (id, qty = 1) => ({ id, qty });
const OPTION_PARTS = {
  'лёгкий арбалет и 20 болтов':                   [I('crossbow-light'), I('crossbow-bolts-20')],
  'любое простое оружие':                         [P('simple')],
  'одно простое оружие':                          [P('simple')],
  'два простых оружия на ваш выбор':              [P('simple', 2)],
  'простое рукопашное оружие':                    [P('simple-melee')],
  'любое простое рукопашное оружие':              [P('simple-melee')],
  'два простых рукопашных оружия':                [P('simple-melee', 2)],
  'любое воинское рукопашное оружие':             [P('martial-melee')],
  'воинское оружие и щит':                        [P('martial'), I('shield')],
  'два воинских оружия':                          [P('martial', 2)],
  'мешочек с компонентами':                       [I('component-pouch')],
  'магическая фокусировка':                       [P('arcane-focus')],
  'набор исследователя подземелий':               [I('dungeoneers-pack')],
  'набор путешественника':                        [I('explorers-pack')],
  'набор учёного':                                [I('scholars-pack')],
  'набор дипломата':                              [I('diplomats-pack')],
  'набор артиста':                                [I('entertainers-pack')],
  'набор священника':                             [I('priests-pack')],
  'набор взломщика':                              [I('burglars-pack')],
  'два кинжала':                                  [I('dagger', 2)],
  'кинжал':                                       [I('dagger')],
  'кожаный доспех, любое простое оружие и два кинжала': [I('leather'), P('simple'), I('dagger', 2)],
  'боевой посох':                                 [I('quarterstaff')],
  'книга заклинаний':                             [I('spellbook')],
  'проклёпанная кожа':                            [I('studded-leather')],
  'чешуйчатый доспех':                            [I('scale-mail')],
  'кожаный доспех':                               [I('leather')],
  'воровские инструменты и набор исследователя подземелий': [I('thieves-tools'), I('dungeoneers-pack')],
  'секира':                                       [I('greataxe')],
  'два ручных топора':                            [I('handaxe', 2)],
  'набор путешественника и четыре метательных копья': [I('explorers-pack'), I('javelin', 4)],
  'рапира':                                       [I('rapier')],
  'длинный меч':                                  [I('longsword')],
  'лютня':                                        [I('lute')],
  'любой другой музыкальный инструмент':          [P('musical-instrument', 1, ['lute'])],
  'кожаный доспех и кинжал':                      [I('leather'), I('dagger')],
  'булава':                                       [I('mace')],
  'боевой молот (если владеете)':                 [I('warhammer')],
  'кольчуга (если владеете)':                     [I('chain-mail')],
  'щит и священный символ':                       [I('shield'), P('holy-symbol')],
  'деревянный щит':                               [I('shield')],
  'скимитар':                                     [I('scimitar')],
  'кожаный доспех, набор путешественника и фокусировка друидов': [I('leather'), I('explorers-pack'), P('druidic-focus')],
  'кольчуга':                                     [I('chain-mail')],
  'кожаный доспех, длинный лук и 20 стрел':       [I('leather'), I('longbow'), I('arrows-20')],
  'короткий меч':                                 [I('shortsword')],
  '10 дротиков':                                  [I('dart', 10)],
  'пять метательных копий':                       [I('javelin', 5)],
  'кольчуга и священный символ':                  [I('chain-mail'), P('holy-symbol')],
  'два коротких меча':                            [I('shortsword', 2)],
  'длинный лук и колчан с 20 стрелами':           [I('longbow'), I('quiver'), I('arrows-20')],
  'короткий лук и колчан с 20 стрелами':          [I('shortbow'), I('quiver'), I('arrows-20')],
  'кожаная броня, два кинжала, воровские инструменты': [I('leather'), I('dagger', 2), I('thieves-tools')],
};
// «(если владеете)» — PHB: вариант доступен, только если персонаж владеет предметом.
const OPTION_REQ = {
  'боевой молот (если владеете)': { weapon: 'warhammer' },
  'кольчуга (если владеете)':     { armor: 'heavy' },
};

export function optionParts(text) {
  return OPTION_PARTS[String(text || '').trim().toLowerCase()] || null;
}

/** Слоты стартового снаряжения класса: [{ text, choice, options: [{ text, parts, req }] }]. */
export function classSlots(classId) {
  const data = CLASS_START_EQUIP[classId];
  if (!data) return [];
  return data.slots.map(s => ({
    text: s.text,
    choice: !!s.choice,
    options: s.options.map(o => ({
      text: o,
      parts: optionParts(o) || [],
      req: OPTION_REQ[String(o).trim().toLowerCase()] || null,
      unknown: !optionParts(o),
    })),
  }));
}

export const classGoldText = classId => CLASS_START_EQUIP[classId]?.goldText || '';
export const classSourceUrl = classId => CLASS_START_EQUIP[classId]?.url || '';

/** «5к4 × 10 зм» / «5к4 зм» → { n, die, mult, text }. */
export function goldFormula(classId) {
  const t = CLASS_START_EQUIP[classId]?.goldFormula;
  const m = t && t.match(/(\d+)\s*к\s*(\d+)(?:\s*×\s*(\d+))?/);
  if (!m) return null;
  return { n: +m[1], die: +m[2], mult: m[3] ? +m[3] : 1, text: t.replace(/\s*зм\s*$/, '').replace(/\s*×\s*/, ' × ') };
}

export function rollGold(f, rnd = Math.random) {
  const rolls = Array.from({ length: f.n }, () => Math.floor(rnd() * f.die) + 1);
  return { formula: f.text, rolls, mult: f.mult, total: rolls.reduce((a, b) => a + b, 0) * f.mult };
}

// ─── Владения (из grants) ─────────────────────────────────────────────────────
// Значения grants — строки из данных классов/подклассов/рас («простое», «короткие мечи», «лёгкие», «щиты»).
const W = g => PICK_GROUPS[g].ids;
const WEAPON_PROF = {
  'простое': W('simple'), 'простое оружие': W('simple'), 'воинское': W('martial'), 'воинское оружие': W('martial'),
  'короткие мечи': ['shortsword'], 'короткий меч': ['shortsword'], 'длинные мечи': ['longsword'], 'длинный меч': ['longsword'],
  'рапира': ['rapier'], 'рапиры': ['rapier'], 'ручные арбалеты': ['crossbow-hand'], 'ручной арбалет': ['crossbow-hand'],
  'боевые посохи': ['quarterstaff'], 'посохи': ['quarterstaff'], 'булавы': ['mace'], 'дротики': ['dart'],
  'дубинки': ['club'], 'кинжалы': ['dagger'], 'копья': ['spear'], 'метательные копья': ['javelin'],
  'пращи': ['sling'], 'серпы': ['sickle'], 'скимитары': ['scimitar'], 'лёгкие арбалеты': ['crossbow-light'],
  'боевой топор': ['battleaxe'], 'ручной топор': ['handaxe'], 'лёгкий молот': ['light-hammer'],
  'боевой молот': ['warhammer'], 'короткий лук': ['shortbow'], 'длинный лук': ['longbow'],
};
const ARMOR_PROF = {
  'лёгкие': ['light'], 'средние': ['medium'], 'тяжёлые': ['heavy'], 'все': ['light', 'medium', 'heavy'],
  'щиты': ['shield'], 'средние (не металл)': ['medium'], 'щиты (не металл)': ['shield'],
  'лёгкие доспехи': ['light'], 'средние доспехи': ['medium'], 'тяжёлые доспехи': ['heavy'],
};
// Владения оружием/доспехами от расы (race_descriptions.js, тексты dnd.su): id расы/подрасы → значения grants.
// «Дварфийская боевая тренировка», «Владение доспехами дварфов» (горный), «Владение эльфийским оружием»
// (высший, лесной), «Владение оружием дроу».
const ELF_WEAPONS = ['длинный меч', 'короткий меч', 'короткий лук', 'длинный лук'];
export const RACE_EQUIP_GRANTS = {
  'dwarf':          { weapon: ['боевой топор', 'ручной топор', 'лёгкий молот', 'боевой молот'] },
  'dwarf-mountain': { armor: ['лёгкие', 'средние'] },
  'elf-high':       { weapon: ELF_WEAPONS },
  'elf-wood':       { weapon: ELF_WEAPONS },
  'elf-drow':       { weapon: ['рапира', 'короткий меч', 'ручной арбалет'] },
  // «Жестянщик» (dnd.su, раса «Гном», скальный): «Вы владеете ремесленными инструментами (инструменты ремонтника)» — B-11
  'gnome-rock':     { tool: ['Инструменты ремонтника'] },
};

// Старые названия инструментов в сохранённых персонажах → названия таблицы dnd.su (миграция v2 → v3).
export const TOOL_RENAMES = {
  'Рог': 'Рожок', 'Игральные кости': 'Кости', 'Три Дракона Анти': 'Ставка трех драконов',
  'Шахматы Дракона': 'Драконьи шахматы', 'Инструменты резчика': 'Инструменты резчика по дереву',
  'инструменты умельца': 'инструменты ремонтника',
};
export const TOOL_REMOVED = ['Скрипка', 'Инструменты бондаря'];

/** B-33: предметы каталога, к которым относится владение оружием («короткие мечи» → ['shortsword']). */
export function weaponProfIds(value) {
  const v = String(value || '').trim().toLowerCase();
  return WEAPON_PROF[v] || (itemByName(v)?.category === 'weapon' ? [itemByName(v).id] : []);
}

/** Владения снаряжением персонажа: { weapons:Set(id), armor:Set(light|medium|heavy|shield), tools:Set(id) }. */
export function equipProfs(grants) {
  const out = { weapons: new Set(), armor: new Set(), tools: new Set() };
  // П5: признаки персонажа для правил снаряжения — друид и металл (B-26), дварф и тяжёлый доспех (B-27)
  out.druid = (grants || []).some(g => g.source?.type === 'class' && g.source.id === 'druid');
  out.dwarf = (grants || []).some(g => (g.source?.type === 'race') && g.source.id === 'dwarf');
  // П10 (решение 2026-10-09): «Мастер средних доспехов» — ЛОВ к КД до +3 при ЛОВ 16+, без помехи Скрытности
  out.mediumArmorMaster = (grants || []).some(g => g.pool === 'feat' && g.value === 'medium-armor-master');
  for (const g of grants || []) {
    const v = String(g.value || '').trim().toLowerCase();
    if (g.pool === 'weapon') {
      (WEAPON_PROF[v] || (itemByName(v)?.category === 'weapon' ? [itemByName(v).id] : [])).forEach(id => out.weapons.add(id));
    } else if (g.pool === 'armor') {
      (ARMOR_PROF[v] || []).forEach(a => out.armor.add(a));
    } else if (g.pool === 'tool') {
      const it = itemByName(v) || itemByName(TOOL_RENAMES[v] || '');
      if (it) out.tools.add(it.id);
    }
  }
  return out;
}

/** Владеет ли персонаж предметом (true/false), null — к предмету владение не относится. */
export function isProficient(item, profs) {
  if (!item || !profs) return null;
  if (item.category === 'weapon') return profs.weapons.has(item.id);
  if (item.category === 'armor') return profs.armor.has(item.group);
  if (item.category === 'shield') return profs.armor.has('shield');
  if (item.category === 'tool') return profs.tools.has(item.id);
  return null;
}

export function optionAllowed(opt, profs) {
  if (!opt.req) return true;
  if (opt.req.armor) return profs.armor.has(opt.req.armor);
  if (opt.req.weapon) return profs.weapons.has(opt.req.weapon);
  return true;
}

// ─── Стартовое снаряжение класса: выбор → предметы ────────────────────────────
// choices: { [slotIdx]: { option: <idx>, picks: [<item id>, …] } } — picks по порядку pick-частей варианта.

/** Сколько вложенных выборов у варианта: [{ group, except, label }] по порядку. */
export function optionPicks(opt) {
  const out = [];
  for (const p of opt.parts) {
    if (!p.pick) continue;
    for (let i = 0; i < (p.n || 1); i++) out.push({ group: p.pick, except: p.except || [], label: PICK_GROUPS[p.pick].label });
  }
  return out;
}

export function slotOption(slot, choice) {
  if (!slot.choice) return slot.options[0];
  const i = choice?.option;
  return Number.isInteger(i) && slot.options[i] ? slot.options[i] : null;
}

/** Все ли слоты класса выбраны (включая вложенные списки). */
export function classChoicesComplete(classId, choices, profs) {
  return classSlots(classId).every((slot, si) => {
    const opt = slotOption(slot, choices?.[si]);
    if (!opt || (profs && !optionAllowed(opt, profs))) return false;
    const picks = choices?.[si]?.picks || [];
    return optionPicks(opt).every((pk, i) => picks[i] && PICK_GROUPS[pk.group].ids.includes(picks[i]));
  });
}

/** Предметы снаряжения класса по выбору: [{ id, qty }] (незавершённые выборы пропускаются). */
export function classItems(classId, choices) {
  const out = [];
  classSlots(classId).forEach((slot, si) => {
    const opt = slotOption(slot, choices?.[si]);
    if (!opt) return;
    const picks = choices?.[si]?.picks || [];
    let pi = 0;
    for (const p of opt.parts) {
      if (p.id) out.push({ id: p.id, qty: p.qty || 1 });
      else if (p.pick) for (let k = 0; k < (p.n || 1); k++) { const id = picks[pi++]; if (id) out.push({ id, qty: 1 }); }
    }
  });
  return mergeItems(out);
}

export function mergeItems(list) {
  const out = [];
  for (const it of list) {
    const ex = it.id && out.find(o => o.id === it.id && o.source === it.source && !o.custom);
    if (ex) ex.qty += it.qty || 1;
    else out.push({ ...it, qty: it.qty || 1 });
  }
  return out;
}

// ─── Снаряжение предысторий: текст dnd.su → предметы каталога ────────────────
// Только там, где dnd.su прямо называет предмет таблицы снаряжения PHB. Остальное — текстом (без веса и цены).
export const BG_ITEM_REFS = {
  'Комплект обычной одежды': 'clothes-common', 'Комплект отличной одежды': 'clothes-fine',
  'Комплект дорожной одежды': 'clothes-travelers', 'Костюм': 'clothes-costume', 'Ряса': 'robes',
  'Кольцо-печатка': 'signet-ring', 'Бутылочка чернил': 'ink-1-ounce-bottle', 'Писчее перо': 'ink-pen',
  'Лопата': 'shovel', 'Железный горшок': 'pot-iron', 'Набор травника': 'herbalism-kit',
  'Набор для грима': 'disguise-kit', 'Ломик': 'crowbar', '50 футов шёлковой верёвки': 'rope-silk-50-feet',
  'Кофель-нагель (дубинка)': 'club',
};

// ─── Вес, цена, статистика ────────────────────────────────────────────────────

/** Вес одной единицы записи инвентаря (фнт.), null — неизвестен. */
export function entryUnitWeight(e) {
  if (e.custom) return Number(e.custom.weightLb) || 0;
  const it = e.templateOriginalName ? resolveInventoryItem(e) : itemById(e.id);
  return it?.weightLb ?? null;
}
export function entryUnitCost(e) {
  if (e.custom) return Number(e.custom.costGp) || 0;
  return itemById(e.id)?.costGp ?? 0;
}
export const entryName = e => e.name || itemById(e.id)?.name || '—';

export function totalWeight(entries) {
  return Math.round((entries || []).reduce((a, e) => a + (entryUnitWeight(e) || 0) * (e.qty || 1), 0) * 100) / 100;
}

/** Краткая статистика предмета для строки списка. */
export function itemStats(it) {
  if (!it) return '';
  if (it.category === 'weapon') {
    return [it.damageText && it.damageText !== '-' ? it.damageText : null, it.propertiesText || null].filter(Boolean).join(' · ');
  }
  if (it.category === 'armor') {
    return [it.acText ? `КД ${it.acText}` : null, it.strReq ? `Сил ${it.strReq}` : null, it.stealthDisadv ? 'Скрытность: помеха' : null]
      .filter(Boolean).join(' · ');
  }
  if (it.category === 'shield') return it.acText ? `КД ${it.acText}` : '';
  return '';
}

export function fmtWeight(lb) {
  if (lb == null) return '—';
  const r = Math.round(lb * 100) / 100;
  return `${String(r).replace('.', ',')} фнт.`;
}
export function fmtGp(n) {
  const r = Math.round((n || 0) * 100) / 100;
  return r % 1 === 0 ? String(r) : r.toFixed(2).replace(/0$/, '').replace('.', ',');
}

/** Золото (зм, дробное) → монеты { gp, sp, cp }. */
export function gpToCoins(gp) {
  const cp = Math.round((gp || 0) * 100);
  return { gp: Math.floor(cp / 100), sp: Math.floor((cp % 100) / 10), cp: cp % 10 };
}
export const coinsToGp = c => (c?.gp || 0) + (c?.sp || 0) / 10 + (c?.cp || 0) / 100;

const COIN_VALUES = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };

/** Returns the remaining denominations, or null when the total is insufficient. */
export function spendCoins(wallet, cost) {
  const denominations = Object.entries(COIN_VALUES);
  const remaining = {};
  let missing = 0;
  for (const [key, value] of denominations) {
    const available = wallet[key] || 0;
    const required = cost[key] || 0;
    remaining[key] = Math.max(0, available - required);
    missing += Math.max(0, required - available) * value;
  }
  // Spend coins of the requested denominations first, then make up the shortfall.
  for (const [key, value] of denominations) {
    const paid = Math.min(remaining[key], Math.floor(missing / value));
    remaining[key] -= paid;
    missing -= paid * value;
  }
  if (!missing) return remaining;
  const exchange = denominations.slice().reverse().find(([key, value]) => remaining[key] && value > missing);
  if (!exchange) return null;
  const [key, value] = exchange;
  remaining[key]--;
  // Change uses the usual gold, silver and copper coins.
  for (const [coin, quantity] of Object.entries(gpToCoins((value - missing) / 100))) {
    remaining[coin] += quantity;
  }
  return remaining;
}

export function fmtCoins(c) {
  const parts = [];
  if (c?.gp) parts.push(`${c.gp} зм`);
  if (c?.sp) parts.push(`${c.sp} см`);
  if (c?.cp) parts.push(`${c.cp} мм`);
  return parts.join(' ') || '0 зм';
}

// ─── Надето и КД (95-armor-and-shields) ──────────────────────────────────────

const mod = s => Math.floor(((s ?? 10) - 10) / 2);

export function armorAC(it, dexMod) {
  if (!it || it.category !== 'armor') return 10 + dexMod;
  if (it.dex === 'full') return it.ac + dexMod;
  if (it.dex === 'max2') return it.ac + Math.min(dexMod, 2);
  return it.ac;
}

/** Автонадевание: лучший по КД доспех, которым персонаж владеет, и щит при владении (ТЗ 4.4.7 «Надето и КД»). */
export function autoEquip(entries, profs, stats) {
  const dexMod = mod(stats?.dex);
  let best = null, bestAc = -1;
  for (const e of entries) {
    const it = itemById(e.id);
    if (it?.category === 'armor' && !e.custom && isProficient(it, profs) && !(profs?.druid && druidMetal(it) === true)) { // B-26
      const ac = armorAC(it, dexMod);
      if (ac > bestAc) { best = e; bestAc = ac; }
    }
  }
  const shield = entries.find(e => !e.custom && itemById(e.id)?.category === 'shield' && profs.armor.has('shield')
    && !(profs?.druid && druidMetal(itemById(e.id)) === true));
  for (const e of entries) {
    const it = itemById(e.id);
    if (it && !e.custom && (it.category === 'armor' || it.category === 'shield')) e.equipped = e === best || e === shield;
  }
  return entries;
}

/** Надеть/снять: одновременно один доспех и один щит. */
export function setEquipped(entries, entry, on) {
  const category = resolveInventoryItem(entry)?.category;
  if (on && (category === 'armor' || category === 'shield')) {
    for (const other of entries) {
      if (other !== entry && other.equipped && resolveInventoryItem(other)?.category === category) other.equipped = false;
    }
  }
  entry.equipped = !!on;
  return entries;
}

export function equippedArmor(entries) {
  const worn = (entries || []).filter(entry => entry.equipped).map(resolveInventoryItem);
  return {
    armor: worn.find(item => item?.category === 'armor' && Number.isFinite(item.ac)) ?? null,
    shield: worn.find(item => item?.category === 'shield') ?? null,
  };
}

/**
 * КД из надетого: { ac, armor, shield, parts, warnings[] }.
 * Защита без доспехов Варвара/Монаха — этап «Лист» (ТЗ 4.4.7), здесь не учитывается.
 */
/**
 * B-16 (2026-09-28): свойство «Тяжёлое» у Маленького существа — помеха к атаке (текст свойства — dnd.su, WEAPON_PROPERTIES.heavy).
 * size — размер расы («Маленький» / «Средний»). → { kind: 'small-heavy', items, text } | null.
 */
export function smallHeavyWarning(entries, size) {
  if (size !== 'Маленький') return null;
  const items = [...new Set((entries || []).map(e => (e.custom ? null : itemById(e.id)))
    .filter(it => it && it.category === 'weapon' && (it.properties || []).some(p => p.id === 'heavy')).map(it => it.name))];
  return items.length ? { kind: 'small-heavy', items, text: WEAPON_PROPERTIES.heavy?.text || '' } : null;
}

export function armorClass(entries, stats, profs) {
  const dexMod = mod(stats?.dex);
  const { armor, shield } = equippedArmor(entries);
  let ac = armorAC(armor, dexMod);
  // П10: «Мастер средних доспехов» (dnd.su): «Когда вы носите средний доспех, вы можете добавлять к КД 3, а не 2, если ваша Ловкость 16 или выше.»
  const mam = !!(profs?.mediumArmorMaster && armor?.dex === 'max2');
  const mamBonus = mam && dexMod >= 3 ? 1 : 0;
  ac += mamBonus;
  if (shield) ac += shield.acBonus || 2;
  const warnings = [];
  const rules = ARMOR_RULES.rules || {};
  if (profs) {
    const noProf = [armor, shield].filter(it => it && !isProficient(it, profs));
    if (noProf.length) warnings.push({ kind: 'prof', items: noProf.map(i => i.name), text: rules['Владение доспехами'] || '' });
  }
  // B-26: друид — предупреждение (не запрет) о металле; материал не указан — «уточните у Мастера»
  if (profs?.druid) {
    const metal = [armor, shield].filter(it => it && druidMetal(it) === true);
    const ask = [armor, shield].filter(it => it && druidMetal(it) === null);
    if (metal.length) warnings.push({ kind: 'druid-metal', items: metal.map(i => i.name), text: DRUID_METAL_TEXT });
    if (ask.length) warnings.push({ kind: 'druid-ask', items: ask.map(i => i.name), text: DRUID_METAL_TEXT });
  }
  // B-27: дварф — «Ношение тяжёлых доспехов не снижает вашу скорость» (dnd.su): предупреждения о Силе нет
  if (armor?.strReq && (stats?.str ?? 10) < armor.strReq && !profs?.dwarf) {
    warnings.push({ kind: 'str', items: [armor.name], text: rules['Тяжёлые доспехи'] || '', speed: -10 });
  }
  if (armor?.stealthDisadv && !mam) warnings.push({ kind: 'stealth', items: [armor.name], text: rules['Скрытность'] || '' }); // П10: не у «Мастера средних доспехов»
  return { ac, armor, shield, warnings, mamBonus };
}

export const carryCapacity = (str, raceId) =>
  (str || 10) * 15 * (EXPANSION_RACES.find(race => race.id === raceId)?.carryMultiplier || 1);

// ─── Металл в доспехах — для друида (B-12/B-05, решение заказчика 2026-09-28) ─────
// dnd.su, Друид → Владения: «лёгкие доспехи, средние доспехи, щиты (друиды не носят доспехи и щиты из металла)».
// Материал — по описаниям доспехов dnd.su (98/95-armor-and-shields): true — в описании прямо «металл…»;
// false — описан без металла (ткань, кожа, шкуры); null — материал в описании не указан («шипами или заклёпками»,
// «толстыми кольцами»; щит — «из дерева или металла») → «уточни у Мастера».
export const ARMOR_METAL = {
  padded: false, leather: false, hide: false,
  'studded-leather': null, shield: null,
  'ring-mail': true, // B-26, решение заказчика 2026-09-28: колечный — металл (исторически металлические кольца)
  'chain-shirt': true, 'scale-mail': true, breastplate: true, 'half-plate': true,
  'chain-mail': true, splint: true, plate: true,
};

/** dnd.su, класс «Друид» → «Владения» (дословно, текст в скобках). */
export const DRUID_METAL_TEXT = 'друиды не носят доспехи и щиты из металла';
/** B-26: металл ли доспех/щит — true / false / null («уточните у Мастера»); не доспех — false. */
export function druidMetal(it) {
  if (!it || (it.category !== 'armor' && it.category !== 'shield')) return false;
  const v = ARMOR_METAL[it.id];
  return v === undefined ? false : v;
}
