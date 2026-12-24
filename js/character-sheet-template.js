import { deriveCharacter, classLabel, raceLabel } from './derive.js';
import * as P from './play.js';
import { legacyView, characterLevel } from './character.js';
import { characterFeatures } from './character-features.js';
import { totalWeight, carryCapacity, itemById, entryName, itemStats, resolveInventoryItem, entryUnitWeight } from './equipment.js';
import { companionStats, companionState, rangerForms, familiarForms, rangerVariant, hasRangerCompanion, hasChainPact, FIND_FAMILIAR } from './companions.js';
import { getSpellById, SPELLS } from './data/spells.js';
import { RACE_DESCRIPTIONS } from './data/race_descriptions.js';
import { prepareLimit } from './levelup.js';
import { infusionSpellAttackBonus } from './artificer.js';
import { hybridAbilityCheckBonus } from './hybrid-fixes.js';
import { FEATS } from './data/feats.js';
import { FIGHTING_STYLES } from './data/class_lvl1.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clean = (s) => String(s ?? '').replace(/\s*\[[a-zA-Z’' ,\-]+\]/g, '').replace(/[’']/g, '’');
const mod = (s) => Math.floor(((s ?? 10) - 10) / 2);
const sg = (n) => (n >= 0 ? '+' + n : '−' + Math.abs(n));
const cb = (cls = '') => '<span class="cb ' + cls + '"></span>';
const feet = (v) => String(v).replace(/\s*ft\./g, ' фт.').replace(/blind beyond this radius/g, 'за пределами радиуса не видит');
const fmtW = (lb) => String(Math.round(lb * 100) / 100).replace('.', ',') + ' фнт.';

const STATS = { str: 'Сила', dex: 'Ловкость', con: 'Телосложение', int: 'Интеллект', wis: 'Мудрость', cha: 'Харизма' };
const SHORT = { str: 'СИЛ', dex: 'ЛОВ', con: 'ТЕЛ', int: 'ИНТ', wis: 'МДР', cha: 'ХАР' };
const SKILLS = { 'Атлетика': 'str', 'Акробатика': 'dex', 'Ловкость рук': 'dex', 'Скрытность': 'dex', 'История': 'int', 'Магия': 'int', 'Природа': 'int', 'Расследование': 'int', 'Религия': 'int', 'Восприятие': 'wis', 'Выживание': 'wis', 'Медицина': 'wis', 'Проницательность': 'wis', 'Уход за животными': 'wis', 'Выступление': 'cha', 'Запугивание': 'cha', 'Обман': 'cha', 'Убеждение': 'cha' };
const SAVES = { bard: ['dex', 'cha'], barbarian: ['str', 'con'], fighter: ['str', 'con'], wizard: ['int', 'wis'], druid: ['int', 'wis'], cleric: ['wis', 'cha'], artificer: ['con', 'int'], warlock: ['wis', 'cha'], monk: ['str', 'dex'], paladin: ['wis', 'cha'], rogue: ['dex', 'int'], ranger: ['str', 'dex'], sorcerer: ['con', 'cha'] };
const REFERENCE_ONLY = new Set(['происхождение чародея', 'использование заклинаний', 'магия договора', 'божественный домен', 'потусторонний покровитель', 'расширенный список заклинаний']);
const SRC_CLASS = { 'Класс': 'class', 'Подкласс': 'class', 'Раса': 'race', 'Черта': 'race', 'Предыстория': 'background' };

// ─────────── record helpers (derive everything from the saved character) ───────────
const arr = (v) => (Array.isArray(v) ? v : []);
const txt = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v));
const wl = (min = '20mm') => '<span class="wl" style="min-width:' + min + '"></span>';
const lvlOf = (rec) => characterLevel(rec);
const classesOf = (rec) => [...new Set(arr(rec.levels).map((l) => l?.classId).filter(Boolean))];
const isMulti = (rec) => classesOf(rec).length > 1;
const dieOf = (cid) => P.HIT_DICE?.[cid] || 8;
function hitDiceText(rec) {
  const levels = arr(rec.levels);
  if (!levels.length) return lvlOf(rec) + 'к' + dieOf(rec.classId);
  const counts = new Map();
  for (const l of levels) { const d = dieOf(l?.classId || rec.classId); counts.set(d, (counts.get(d) || 0) + 1); }
  return [...counts.entries()].sort((a, b) => b[0] - a[0]).map(([d, n]) => n + 'к' + d).join(' + ');
}
const hitDiceCount = (rec) => arr(rec.levels).length || lvlOf(rec);
function view(rec) {
  let c = {};
  try { c = legacyView(rec) || {}; } catch { c = {}; }
  return { ...c, class: c.class || rec.labels?.class || '', subclass: c.subclass || rec.labels?.subclass || '', race: c.race || rec.labels?.race || '',
    subrace: c.subrace || rec.labels?.subrace || '', background: c.background || rec.labels?.background || '', skills: arr(c.skills), expertise: arr(c.expertise) };
}
const statsOf = (rec) => ({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...(rec.stats || {}) });
const itemsOf = (rec) => arr(rec.equipment?.items);
const coinsOf = (rec) => rec.equipment?.coins || {};
const playOf = (rec) => rec.play || {};
const grantsOf = (rec) => arr(rec.grants);

function featuresOf(rec) {
  let list = [];
  try { list = [...characterFeatures(rec, P.resources(rec)).orderedFeatures]; } catch { list = []; }
  // Подрасы, чьи особенности отсутствуют в RACE_TRAITS приложения (например, высший эльф): берём из описаний рас.
  try {
    const c = view(rec);
    const subName = c.subrace;
    if (subName && rec.subraceId) {
      const desc = RACE_DESCRIPTIONS[c.race];
      const sub = arr(desc?.subraces).find((s) => s.name === subName || subName.startsWith(s.name) || s.name.startsWith(subName));
      const norm = (x) => String(x || '').toLocaleLowerCase('ru').trim();
      for (const t of arr(sub?.traits)) if (t?.title && !list.some((f) => norm(f.name) === norm(t.title))) {
        const text = txt(t.text);
        list.push({ name: t.title, key: norm(t.title), text, brief: text.split(/(?<=\.)\s/)[0], priority: 1, source: 'Раса' });
      }
    }
  } catch { /* описания рас недоступны */ }
  return list;
}

// Выборы, записанные в грантах и в истории уровней.
function choiceNotes(rec) {
  const notes = new Map();
  const add = (key, value) => { if (!value) return; const k = key.toLocaleLowerCase('ru'); notes.set(k, [...(notes.get(k) || []), value]); };
  const styles = [...new Set(grantsOf(rec).filter((g) => g.slot === 'fighting_style').map((g) => g.value).filter(Boolean))];
  if (styles.length) add('боевой стиль', styles.join(', '));
  for (const l of arr(rec.levels)) {
    const ch = l?.choices?.class || {};
    const fe = ch.favored_enemy;
    if (fe && (fe.type || arr(fe.races).some(Boolean))) add('избранный враг', [fe.type, ...arr(fe.races)].filter(Boolean).join(', '));
    if (typeof ch.favored_terrain === 'string') add('исследователь природы', 'местность: ' + ch.favored_terrain);
  }
  return notes;
}

function sensesOf(rec, feats) {
  const out = [];
  for (const f of feats) if (f.source === 'Раса' && /зрен|чувств|слух|нюх|восприят/i.test(f.name) && !/чуткост|солнечн/i.test(f.name)) {
    const m = String(f.text || '').match(/(\d+)\s*(?:фут|фт)/);
    out.push(f.name + (m && /зрен/i.test(f.name) ? ' ' + m[1] + ' фт.' : ''));
  }
  return [...new Set(out)];
}

// ─────────── spells ───────────
function spellData(rec) {
  const c = view(rec);
  let profile = null;
  try { profile = P.spellProfile(rec.classId, c.subclass); } catch { profile = null; }
  let state = { grants: [], classGrants: [], fixed: new Set(), prepared: [] };
  try { state = P.spellPreparation(rec); } catch { /* sparse record */ }
  let slots = {};
  try { slots = P.spellSlots(rec) || {}; } catch { slots = {}; }
  const grants = arr(state.grants).map((g) => ({ ...g, value: Number(g.value) }));
  const known = new Map(grants.map((g) => [g.value, getSpellById(g.value)]).filter(([, s]) => s));
  const preparedClass = !!profile && ['prepared', 'book'].includes(profile[0]);
  const innate = new Set(grants.filter((g) => ['race', 'subrace', 'feat'].includes(g.source?.type)).map((g) => g.value));
  const classKnown = new Set(arr(state.classGrants).filter((g) => g.slot !== 'ranger_awareness').map((g) => Number(g.value)));
  const maxLevel = Math.max(0, ...Object.keys(slots).map(Number));
  if (preparedClass && profile[0] === 'prepared') {
    try {
      for (const s of SPELLS.filter((s) => s.level > 0 && s.level <= maxLevel && (s.classes?.includes(c.class) || (rec.classVariant === 'tce' && s.classesTce?.includes(c.class))))) { known.set(s.id, s); classKnown.add(s.id); }
    } catch { /* no spell list */ }
  }
  let chain = false;
  try { chain = hasChainPact(rec); } catch { chain = false; }
  if (chain) { const f = getSpellById(FIND_FAMILIAR); if (f) { known.set(f.id, f); classKnown.add(f.id); } }
  const fixed = state.fixed instanceof Set ? state.fixed : new Set(arr(state.fixed));
  let prepared = arr(state.prepared).map(Number);
  // Подготовленные заклинания, которых нет среди грантов (старые записи), всё равно показываем.
  for (const id of prepared) if (!known.has(id) && getSpellById(id)) { known.set(id, getSpellById(id)); classKnown.add(id); }
  prepared = prepared.filter((id) => classKnown.has(id));
  const arcanum = new Set(rec.classId === 'warlock' ? arr(state.classGrants).filter((g) => g.slot === 'arcanum').map((g) => Number(g.value)) : []);
  const stat = profile?.[1] || null;
  const pb = deriveCharacter(rec)?.pb ?? 2;
  const st = statsOf(rec);
  let infusion = 0;
  try { infusion = infusionSpellAttackBonus(rec) || 0; } catch { infusion = 0; }
  return { profile, kind: profile?.[0] || null, stat, slots, known, preparedClass, innate, classKnown, fixed, prepared, arcanum, pb,
    dc: stat ? 8 + pb + mod(st[stat]) : null, atk: stat ? pb + mod(st[stat]) + infusion : null, maxLevel };
}
const spellListOf = (sd) => [...sd.known.values()].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, 'ru'));
function spellReady(sd, s) {
  const eligible = sd.classKnown.has(s.id);
  return eligible && (!sd.preparedClass || s.level === 0 || sd.fixed.has(s.id) || sd.prepared.includes(s.id));
}

// ─────────── companions ───────────
function companionsOf(rec) {
  const out = [];
  const tryKind = (kind, forms) => {
    try {
      const saved = companionState(rec, kind);
      const form = forms.find((f) => f && f.id === saved?.formId);
      if (form) out.push({ kind, saved, form, st: companionStats(rec, kind, form) });
    } catch { /* companion data unavailable */ }
  };
  tryKind('familiar', familiarForms(rec));
  let ranger = false;
  try { ranger = hasRangerCompanion(rec); } catch { ranger = false; }
  if (ranger) tryKind('ranger', rangerForms(rangerVariant(rec)));
  return out;
}


// ─────────── page 1 ───────────
function header(rec, bio) {
  const c = view(rec), lvl = lvlOf(rec);
  const p = playOf(rec);
  const xp = p.experience ?? rec.xp;
  const race = raceLabel(c.race, c.subrace) || c.race;
  return '<header class="hdr"><div class="brand">HeroSummoner<br><span style="font-family:Inter;font-weight:400;color:#6b6e8a;font-size:7pt">лист персонажа</span></div>' +
    '<div class="ident"><h1 class="name">' + (txt(rec.name) ? esc(rec.name) : 'Без имени') + '</h1><div class="chips">' +
    '<span class="chip accent">' + esc(classLabel(c.class, c.subclass) || 'Класс не выбран') + ' · уровень ' + lvl + '</span>' +
    (race ? '<span class="chip">' + esc(race) + '</span>' : '') +
    (c.background ? '<span class="chip gold">' + esc(c.background) + '</span>' : '') +
    (rec.alignment ? '<span class="chip gold">' + esc(rec.alignment) + '</span>' : '') +
    (rec.status === 'draft' ? '<span class="chip">черновик</span>' : '') +
    '</div></div>' +
    '<div class="hdr-right"><div class="insp">' + (p.inspiration ? '<span class="cb on">✓</span>' : cb()) + ' ☆ Вдохновение</div>' +
    '<div class="player">Игрок: ' + (txt(rec.playerName) ? esc(rec.playerName) : '<span class="wl"></span>') + '</div>' +
    '<div class="player">Опыт: ' + (Number.isFinite(Number(xp)) && xp !== null && xp !== undefined && xp !== '' ? esc(xp) : '<span class="wl"></span>') + '</div></div></header>';
}

function strip(rec, passive) {
  const d = deriveCharacter(rec) || { ac: { ac: '—', how: '' }, initiative: { value: 0 }, speed: { value: '—', note: '' }, pb: 2 };
  let init = d.initiative.value, speed = d.speed.value;
  try { init += P.halfCheckBonus(rec, 'dex'); } catch { /* ignore */ }
  try { speed += P.classSpeedBonus(rec) || 0; } catch { /* ignore */ }
  const tile = (k, v, s, cls = '') => '<div class="tile ' + cls + '"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>';
  return '<div class="strip">' +
    tile('Класс доспеха · КД', d.ac.ac, esc(String(d.ac.how || '').replace('Проклёпанный кожаный', 'Проклёпанный кожаный доспех + ЛОВ'))) +
    tile('Инициатива', sg(init), 'к20 + ЛОВ' + (d.initiative.alert ? ' + 5 (Бдительный)' : '')) +
    tile('Скорость', speed + ' фт.', esc(String(d.speed.note || '').replace('Из расы: ', 'раса: '))) +
    tile('Бонус мастерства', sg(d.pb), 'ко всему, чем владеете', 'gold') +
    tile('Пассивное Восприятие', passive, '10 + бонус Восприятия') +
    '</div>';
}

function hpPanel(rec) {
  const hdText = hitDiceText(rec), n = hitDiceCount(rec);
  const dice = Array.from({ length: Math.min(n, 20) }, () => cb()).join('');
  const ds = (k) => Array.from({ length: k }, () => cb('round')).join(' ');
  const max = rec.hp?.max;
  return '<section class="card hp-card"><h2>Хиты</h2>' +
    '<div class="hp-top">' +
    '<div class="hp-box"><div class="k">Максимум</div><div class="v">' + (max ?? '—') + '</div></div>' +
    '<div class="hp-box cur"><div class="k">Текущие хиты</div><div class="hp-write"></div></div>' +
    '<div class="hp-box temp"><div class="k">Временные</div><div class="hp-write"></div></div>' +
    '</div>' +
    '<div class="hp-meta"><span>Кости хитов <b>' + esc(hdText) + '</b></span><span class="dice" title="потраченные">' + dice + '</span></div>' +
    '<div class="death"><div><div class="lbl ok">Успехи от смерти</div><div>' + ds(3) + '</div></div><div><div class="lbl bad">Провалы от смерти</div><div>' + ds(3) + '</div></div></div>' +
    '<div class="exh"><span>Истощение</span>' + [0, 1, 2, 3, 4, 5, 6].map((k) => '<span class="lvl">' + cb('round') + k + '</span>').join('') + '</div>' +
    '</section>';
}

function skillsPanel(rec) {
  const c = view(rec), st = statsOf(rec), pb = deriveCharacter(rec)?.pb ?? 2;
  const groups = Object.entries(STATS).map(([key, label]) => {
    const m = mod(st[key]);
    let raw = m, half = 0, prof = false, save = m;
    try { raw = m + (hybridAbilityCheckBonus(rec, key) || 0); } catch { raw = m; }
    try { half = P.halfCheckBonus(rec, key) || 0; } catch { half = 0; }
    try { const si = P.saveInfo(rec, key); prof = si.proficient; save = si.bonus; } catch { prof = (SAVES[rec.classId] || []).includes(key); save = m + (prof ? pb : 0); }
    const rows = Object.entries(SKILLS).filter(([, k]) => k === key).map(([name]) => {
      const isProf = c.skills.includes(name), exp = c.expertise.some((x) => String(x).toLowerCase() === name.toLowerCase());
      const bonus = raw + (isProf ? pb * (exp ? 2 : 1) : half);
      const display = name === 'Расследование' ? 'Анализ' : name;
      return '<div class="sk ' + (isProf ? 'prof' : '') + '"><span class="dot ' + (isProf ? 'on' : '') + '"></span><span>' + display + (exp ? ' ×2' : '') + '</span><span class="b">' + sg(bonus) + '</span></div>';
    }).join('');
    return '<div class="ab"><div class="ab-head"><div class="ab-name" title="' + label + '">' + label + '<small>' + st[key] + '</small></div><div class="ab-mod">' + sg(raw + half) + '</div><div class="ab-save ' + (prof ? 'prof' : '') + '">спас ' + sg(save) + '</div></div>' + rows + '</div>';
  }).join('');
  return '<section class="card skills-card"><h2>Характеристики и навыки</h2>' + groups + '</section>';
}

function passiveOf(rec) {
  const c = view(rec), pb = deriveCharacter(rec)?.pb ?? 2;
  let half = 0, bonus = 0;
  try { half = P.halfCheckBonus(rec, 'wis') || 0; } catch { /* ignore */ }
  try { bonus = P.passiveBonus(rec, 'perception') || 0; } catch { /* ignore */ }
  return 10 + mod(statsOf(rec).wis) + (c.skills.includes('Восприятие') ? pb * (c.expertise.some((x) => String(x).toLowerCase() === 'восприятие') ? 2 : 1) : half) + bonus;
}

function resourcesStrip(rec) {
  let res = [];
  try { res = P.resources(rec) || []; } catch { res = []; }
  res = res.filter((r) => r && r.name);
  if (!res.length) return '';
  const restName = { short: 'короткий отдых', long: 'продолжительный отдых', day: 'раз в день', longOrSlot: 'продолжительный отдых' };
  return '<div class="res-strip">' + res.map((r) => '<span class="res"><b>' + esc(r.name) + '</b> ' + (Number.isFinite(r.max) ? Array.from({ length: Math.min(Math.max(0, r.max), 20) }, () => cb()).join('') : '∞') + ' <span class="muted">· ' + esc(restName[r.rest] || r.rest || '') + '</span></span>').join('') + '</div>';
}

// Умения-«вехи» и справочные статьи, которые сами по себе ничего не дают в игре
// (их результат уже учтён в подклассе, характеристиках, владениях или списке заклинаний).
const MILESTONE_KEYS = new Set(['магические традиции', 'увеличение характеристик', 'умение магической традиции', 'воинский архетип', 'архетип следопыта',
  'таинственные воззвания', 'предмет договора', 'дополнительный язык', 'владение эльфийским оружием', 'обострённые чувства', 'заговор', 'компетентность',
  'монашеская традиция', 'священный обет', 'круг друидов', 'коллегия бардов', 'покровитель', 'божественный домен', 'происхождение чародея',
  'использование заклинаний', 'магия договора', 'потусторонний покровитель', 'расширенный список заклинаний']);
const LEVEL_LINE = /^\s*\d+-й уровень,\s*умение[^\n]*$/i;
// Текст умения без служебной первой строки «N-й уровень, умение …».
function cleanFeatureText(t) {
  const lines = clean(Array.isArray(t) ? t.join('\n') : t).split('\n');
  while (lines.length && (!lines[0].trim() || LEVEL_LINE.test(lines[0]))) lines.shift();
  return lines.join('\n').trim();
}
function shortEssence(f) {
  const t = cleanFeatureText(f.text);
  if (!t) return '';
  const first = t.split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
  const sent = first.match(/^.*?[.!?](?=\s|$)/)?.[0] || first;
  return sent.length <= 150 ? sent : sent.slice(0, 149).replace(/\s+\S*$/u, '') + '…';
}
const playFeatures = (feats) => feats.filter((f) => !REFERENCE_ONLY.has(f.key) && !MILESTONE_KEYS.has(f.key));

function featuresPanel(rec, feats, refs) {
  const notes = choiceNotes(rec);
  const visible = playFeatures(feats);
  const rows = visible.map((f) => {
    const cls = SRC_CLASS[String(f.source || '').split(' · ')[0]] || 'class';
    const chosen = notes.get(String(f.name).toLocaleLowerCase('ru'));
    const essence = shortEssence(f);
    const brief = (chosen ? '<b>' + esc(chosen.join('; ')) + '</b>' + (essence ? '. ' : '') : '') + esc(essence);
    const ref = refs.features ? ' <span class="ref">→ с. ' + refs.features + '</span>' : '';
    return '<div class="feat ' + cls + '"' + (refs.features && f._ref != null ? ' data-goto="feat-' + f._ref + '"' : '') + '><div class="fh"><span class="fn">' + esc(f.name) + '</span>' +
      (refs.features ? '<span class="ref" data-goto="feat-' + f._ref + '">→ с. ' + refs.features + '</span>' : '') + '</div>' + (brief ? '<div class="fb">' + brief + '</div>' : '') + '</div>';
  }).join('');
  return '<section class="card fit-features"><h2>Умения и особенности' + (refs.features ? ' <span class="from" data-goto="features-start">полный текст — с. ' + refs.features + '</span>' : '') + '</h2>' + resourcesStrip(rec) +
    (rows || '<div class="small muted">Умения не записаны.</div>') + '<div class="fit-more small muted" hidden></div></section>';
}

function profPanel(rec, feats) {
  const pools = [['language', 'Языки'], ['tool', 'Инструменты'], ['weapon', 'Оружие'], ['armor', 'Доспехи']];
  const rows = pools.map(([pool, label]) => {
    const vals = [...new Set(grantsOf(rec).filter((g) => g.pool === pool).map((g) => g.value).filter(Boolean))];
    return '<div class="small" style="margin-bottom:.6mm"><b>' + label + ':</b> ' + (vals.length ? esc(vals.join(', ')) : '<span class="muted">—</span>') + '</div>';
  }).join('');
  const senses = sensesOf(rec, feats);
  return '<section class="card"><h2>Владения и языки</h2>' + rows +
    '<div class="small"><b>Чувства:</b> ' + (senses.length ? esc(senses.join(', ')) : wl('40mm')) + '</div></section>';
}

function weaponsPanel(rec, comps) {
  const rows = [];
  const seen = new Set();
  for (const e of itemsOf(rec)) {
    let w = null;
    try { w = P.inventoryWeapon(e); } catch { w = null; }
    if (!w || seen.has(w.key)) continue;
    seen.add(w.key);
    const it = w.item;
    let base, dueling, two;
    try {
      base = P.weaponAttack(rec, it, { entry: e, otherWeapon: true });
      dueling = P.weaponAttack(rec, it, { entry: e });
      two = P.weaponAttack(rec, it, { entry: e, hands: 2 });
    } catch { continue; }
    const dmg = (dice, bonus) => !dice || dice === '-' ? '—' : String(dice).replace(/d/g, 'к') + (bonus ? sg(bonus) : '');
    const qty = e.qty > 1 ? ' ×' + e.qty : '';
    rows.push([w.name + qty, [it.damageType, it.propertiesText].filter(Boolean).join(' · '), sg(base.bonus), dmg(it.damage, base.damageBonus)]);
    if (dueling?.dueling) rows.push([w.name + ' (дуэлянт)', 'боевой стиль «Дуэлянт»', sg(dueling.bonus), dmg(it.damage, dueling.damageBonus)]);
    const versatile = it.properties?.find?.((p) => p.id === 'versatile')?.damage;
    if (versatile) rows.push([w.name + ' (двумя руками)', 'универсальное', sg(two.bonus), dmg(versatile, two.damageBonus)]);
  }
  try {
    const un = P.unarmedAttack(rec);
    const d = un.damage ? String(un.damage).replace(/d/g, 'к') + (un.damageBonus ? sg(un.damageBonus) : '') : String(Math.max(0, 1 + un.damageBonus));
    // Безоружный удар без урона (0) в таблицу не пишем.
    if (d !== '0') rows.push(['Безоружный удар', 'дробящий', sg(un.bonus), d]);
  } catch { /* ignore */ }
  // Атаки спутника / фамильяра — в той же таблице.
  const compNotes = [];
  for (const comp of comps || []) {
    const { kind, st } = comp;
    const who = (kind === 'ranger' ? 'Спутник' : 'Фамильяр') + ' · ' + st.name;
    for (const a of st.actions || []) {
      const atk = Number.isFinite(a.attack) ? sg(a.attack + (a.rangerBonus || 0)) : '—';
      const dm = dmgText(a);
      rows.push([a.name + ' <span class="atk-who">(' + esc(who) + ')</span>', a.reach ? 'досягаемость ' + a.reach : '', atk, dm || '—', true]);
    }
    compNotes.push('<div class="small comp-line"><b>' + esc(who) + ':</b> КД <b>' + st.ac + '</b> · хиты <b>' + st.hp + '</b> · скорость <b>' + speedsOf(st) + '</b> · текущие <span class="wl" style="min-width:10mm"></span>' +
      (comp.miniRef ? ' <span class="ref" data-goto="mini-' + comp.miniIdx + '">мини-лист — с. ' + comp.miniRef + '</span>' : '') + '</div>');
  }
  return '<section class="card weapons-card"><h2>Атаки и оружие</h2><table><tr><th>Атака</th><th class="n">Попадание</th><th class="n">Урон</th></tr>' +
    rows.map((r) => '<tr><td><div class="atk-name">' + (r[4] ? r[0] : esc(r[0])) + '</div>' + (r[1] ? '<div class="atk-extra">' + esc(r[1]) + '</div>' : '') + '</td><td class="n"><b>' + r[2] + '</b></td><td class="n">' + esc(r[3]) + '</td></tr>').join('') +
    '<tr class="blank"><td></td><td></td><td></td></tr></table>' + compNotes.join('') + '</section>';
}

const KIND_NOTE = { known: 'известные заклинания всегда доступны, подготовки нет', book: 'заклинания из книги нужно подготовить', prepared: 'подготовленные заклинания выбираются из списка класса', pact: 'ячейки магии договора восстанавливаются после короткого отдыха' };
const KIND_NAME = { known: 'известные', book: 'книга заклинаний', prepared: 'подготовка', pact: 'магия договора' };

function spellsPanel(rec, sd, refs) {
  const list = spellListOf(sd);
  if (!list.length && !Object.keys(sd.slots).length) return '';
  const tag = (s) => [s.concentration ? 'К' : '', s.ritual ? 'Р' : '', String(s.castingTime || '').includes('бонус') ? 'бонус' : String(s.castingTime || '').includes('реакция') ? 'реакция' : ''].filter(Boolean).join(' · ');
  const groups = new Map();
  for (const s of list) {
    let mark;
    if (sd.fixed.has(s.id)) mark = '<span class="dot on" title="всегда подготовлено"></span>';
    else if (s.level === 0 || !sd.preparedClass) mark = '<span class="dot on"></span>';
    else mark = sd.prepared.includes(s.id) ? '<span class="dot on"></span>' : cb('round');
    const innateTag = sd.innate.has(s.id) ? ' <span class="meta">врожд.</span>' : '';
    const arc = sd.arcanum.has(s.id) ? ' <span class="meta">таинство</span>' : '';
    const row = '<div class="sp"' + (refs.spells && s.id != null ? ' data-goto="' + spellKey(s) + '" title="Полное описание: ' + esc(s.name) + '"' : '') + '><span class="mk">' + mark + '</span><span>' + esc(s.name) + innateTag + arc + '</span><span class="meta">' + tag(s) + '</span></div>';
    if (!groups.has(s.level)) groups.set(s.level, []);
    groups.get(s.level).push(row);
  }
  let html = '<section class="card fit-spells"><h2>Заклинания <span class="from">вкладка «Заклинания»</span></h2>';
  if (sd.stat) html += '<div class="magic-stats"><span class="pill">' + STATS[sd.stat] + '</span><span class="pill">Атака ' + sg(sd.atk) + '</span><span class="pill">Сл спасброска ' + sd.dc + '</span></div>';
  const slotEntries = Object.entries(sd.slots).filter(([, n]) => n > 0);
  if (slotEntries.length) {
    html += '<div class="slots">' + slotEntries.map(([k, n]) => '<div class="slot"><span>Круг ' + k + ': ' + n + '</span><span class="dice">' + Array.from({ length: Math.min(n, 12) }, () => cb('round')).join('') + '</span></div>').join('') + '</div>';
    html += '<div class="legend">Закрашивайте потраченные ячейки (вернутся после ' + (sd.kind === 'pact' ? 'короткого или продолж. отдыха' : 'продолж. отдыха') + '). К — концентрация, Р — ритуал.</div>';
  }
  let gh = '';
  for (const lvl of [...groups.keys()].sort((a, b) => a - b)) {
    const g = groups.get(lvl);
    gh += '<div class="sp-group"><div class="sp-gt"><span>' + (lvl === 0 ? 'Заговоры' : lvl + '-й круг') + '</span><span class="muted">' + g.length + '</span></div>' + g.join('') + '</div>';
  }
  html += '<div class="' + (list.length > 12 ? 'sp-cols' : '') + '">' + (gh || '<div class="small muted">Заклинания не выбраны.</div>') + '</div><div class="fit-more small muted" hidden></div>';
  if (sd.preparedClass && sd.kind !== 'book') {
    let lim = 0;
    try { lim = prepareLimit(rec); } catch { lim = 0; }
    const n = sd.prepared.length;
    html += '<div class="small" style="margin-top:1mm"><b>Подготовлено ' + n + (lim ? ' / ' + lim : '') + '</b>' + (sd.stat ? ' (' + SHORT[sd.stat] + ' ' + sg(mod(statsOf(rec)[sd.stat])) + ' + ' + (['artificer', 'paladin'].includes(rec.classId) ? '½ уровня' : 'уровень') + ')' : '') + '. Меняется после продолжительного отдыха.</div>';
  } else if (sd.kind === 'book') {
    let lim = 0;
    try { lim = prepareLimit(rec); } catch { lim = 0; }
    html += '<div class="small" style="margin-top:1mm"><b>Подготовлено ' + sd.prepared.length + (lim ? ' / ' + lim : '') + '</b>' + (sd.stat ? ' (' + SHORT[sd.stat] + ' ' + sg(mod(statsOf(rec)[sd.stat])) + ' + уровень ' + lvlOf(rec) + ')' : '') + '. Меняется после продолжительного отдыха.</div>';
  } else if (sd.kind === 'known' || sd.kind === 'pact') {
    const n = list.filter((s) => s.level > 0 && sd.classKnown.has(s.id) && !sd.arcanum.has(s.id)).length;
    html += '<div class="small" style="margin-top:1mm"><b>Известно заклинаний:</b> ' + n + '</div>';
  }
  html += '<div class="chk" style="margin-top:1.2mm">' + cb() + ' Концентрация: <span class="wl" style="min-width:28mm"></span></div>';
  if (refs.spells) html += '<div class="legend" data-goto="spells-start">Полные тексты заклинаний — с. ' + refs.spells + '.</div>';
  if (sd.stat) html += '<div class="note"><b>Сл</b> = 8 + БМ + ' + SHORT[sd.stat] + '; <b>атака</b> = БМ + ' + SHORT[sd.stat] + '. <b>Концентрация</b> — одна; при уроне спас ТЕЛ Сл 10 или ½ урона.</div>';
  html += '</section>';
  return html;
}

const speedsOf = (st) => Object.entries(st.speed || {}).filter(([, v]) => parseFloat(v) > 0).map(([k, v]) => feet(v)).join(' / ');

function companionAttackLines(comp) {
  const { st } = comp;
  const acts = (st.actions || []).map((a) => {
    const atk = Number.isFinite(a.attack) ? ' <b>' + sg(a.attack + (a.rangerBonus || 0)) + '</b>' : '';
    const dm = dmgText(a);
    return '<span class="cp-act"><span class="cp-an">' + esc(a.name) + '</span>' + atk + (dm ? ' · ' + esc(dm) : '') + (a.reach ? ' · ' + esc(a.reach) : '') + '</span>';
  }).join('; ');
  return acts ? '<div class="small cp-acts"><span class="muted">Действия:</span> ' + acts + '</div>' : '';
}

function companionSummary(comp, miniPage) {
  const { kind, st } = comp;
  const title = (kind === 'ranger' ? 'Спутник' : 'Фамильяр') + ' · ' + st.name;
  const note = kind === 'ranger' ? 'Ходит с вашей инициативой; действием прикажите ему Атаку, Рывок, Отход или Помощь (без команды — Уклонение).'
    : 'Дух в облике зверя. Действует сам, подчиняется командам; помогает действием «Помощь», разведкой и доставкой заклинаний касания.';
  return '<section class="card"><h2>' + esc(title) + ' <span class="from">вкладка «Фамильяр»</span></h2>' +
    '<div class="comp-sum"><div><span class="k">КД</span><span class="v">' + st.ac + '</span></div><div><span class="k">Хиты</span><span class="v">' + st.hp + '</span></div><div><span class="k">Скорость</span><span class="v" style="font-size:8pt">' + speedsOf(st) + '</span></div><div><span class="k">Текущие</span><span class="v" style="border-bottom:.3mm solid #b9bcd0;height:4.5mm;display:block"></span></div></div>' +
    companionAttackLines(comp) +
    '<div class="small">' + note + (miniPage ? ' Полный мини-лист — <b>с. ' + miniPage + '</b>.' : '') + '</div></section>';
}

// ─────────── page 2 ───────────
const AMMO = [['Стрелы', /стрел/i], ['Болты', /болт/i], ['Пули для пращи', /пул[яи].*пращ|пращ.*пул/i], ['Иглы', /игл/i]];
function ammoOf(rec) {
  const out = [];
  for (const e of itemsOf(rec)) {
    let it = null;
    try { it = resolveInventoryItem(e) || itemById(e.id); } catch { it = null; }
    const name = e.displayName || e.name || it?.name || '';
    const hit = AMMO.find(([, re]) => re.test(name));
    if (!hit) continue;
    const pack = Number((name.match(/\((\d+)\)/) || [])[1]) || 1;
    out.push({ label: hit[0], count: pack * (e.qty || 1) });
  }
  const merged = new Map();
  for (const a of out) merged.set(a.label, (merged.get(a.label) || 0) + a.count);
  return [...merged.entries()].map(([label, count]) => ({ label, count }));
}

function bagPanel(rec) {
  const items = itemsOf(rec), coins = coinsOf(rec);
  let w = 0, cap = 0;
  try { w = totalWeight(items) + P.coinWeight(coins); cap = carryCapacity(statsOf(rec).str, rec.raceId); } catch { /* ignore */ }
  const rows = items.map((e) => {
    let it = null;
    try { it = resolveInventoryItem(e) || itemById(e.id); } catch { it = null; }
    const eq = ['armor', 'shield'].includes(it?.category);
    let info = '';
    try { info = it ? itemStats(it) : ''; } catch { info = ''; }
    if (it?.contentsText) info = it.contentsText;
    if (e.description && !info) info = e.description;
    let unit = 0;
    try { unit = entryUnitWeight(e) ?? 0; } catch { unit = it?.weightLb ?? 0; }
    const qty = e.qty || 1;
    const name = e.displayName || e.name || it?.name || entryName(e);
    return '<tr><td class="n">' + (eq ? (e.equipped ? '●' : '○') : '') + '</td><td><div class="atk-name">' + esc(name) + '</div>' + (info ? '<div class="atk-extra">' + esc(info) + '</div>' : '') + '</td><td class="n">' + qty + '</td><td class="n">' + (unit ? fmtW(unit * qty) : '—') + '</td></tr>';
  }).join('');
  const den = [['pp', 'пм'], ['gp', 'зм'], ['ep', 'эм'], ['sp', 'см'], ['cp', 'мм']];
  const ammo = ammoOf(rec);
  const ammoHtml = ammo.map(({ label, count }) => {
    const n = Math.min(count, 60);
    const lines = [];
    for (let i = 0; i < n; i += 20) lines.push('<div class="chk" style="margin-top:.6mm"><span' + (i ? ' style="visibility:hidden"' : '') + '>' + esc(label) + ' (' + count + '): </span><span class="dice">' + Array.from({ length: Math.min(20, n - i) }, () => cb()).join('') + '</span></div>');
    return lines.join('');
  }).join('');
  return '<section class="card fit-bag"><h2>Сумка · снаряжение <span class="from">' + fmtW(w) + ' / ' + fmtW(cap) + '</span></h2>' +
    '<h3 class="sub bag-coins-title">Монеты</h3><div class="bag-coins" style="display:grid;grid-template-columns:repeat(5,1fr);gap:1.2mm">' + den.map(([k, a]) => '<div class="hp-box" style="text-align:center"><div class="k">' + a + '</div><div class="v" style="font-size:11pt">' + (Number(coins[k]) || 0) + '</div><div class="hp-write" style="height:4mm"></div></div>').join('') + '</div>' +
    (ammoHtml ? '<div class="bag-ammo"><span class="bag-ammo-title">Боеприпасы</span>' + ammoHtml + '</div>' : '') +
    '<table class="bag-table"><tr><th class="n">Надето</th><th>Предмет</th><th class="n">Кол-во</th><th class="n">Вес</th></tr>' + rows + '</table><div class="fit-more small muted" hidden></div>' +
    '</section>';
}

function profilePanel(rec, bio) {
  bio = bio || {};
  const phys = [['age', 'Возраст'], ['height', 'Рост'], ['weight', 'Вес'], ['eyes', 'Глаза'], ['skin', 'Кожа'], ['hair', 'Волосы']].filter(([k]) => txt(bio[k])).map(([k, l]) => l + ': ' + txt(bio[k]));
  const look = [phys.join(', '), txt(bio.appearance)].filter(Boolean).join('. ');
  const perso = [['traits', 'Черты характера'], ['ideals', 'Идеалы'], ['bonds', 'Привязанности'], ['flaws', 'Слабости'], ['allies', 'Союзники и организации'], ['treasure', 'Сокровища']]
    .filter(([k]) => txt(bio[k])).map(([k, l]) => '<div class="small perso"><b>' + l + ':</b> ' + esc(txt(bio[k])) + '</div>').join('');
  const notes = txt(playOf(rec).notes);
  return '<section class="card fit-profile"><h2>Персонаж</h2>' +
    '<h3 class="sub">Внешность</h3>' + (look ? '<div class="small">' + esc(look) + '</div>' : '<div class="lines" style="min-height:12mm"></div>') +
    '<h3 class="sub">Биография</h3>' + (txt(bio.backstory) ? '<div class="small">' + esc(txt(bio.backstory)) + '</div>' : '<div class="lines" style="min-height:18mm"></div>') +
    (perso ? '<h3 class="sub">Личность</h3>' + perso : '') +
    '<div class="fit-more small muted" hidden></div></section>' +
    '<section class="card notes-card"><h2>Заметки</h2>' + (notes ? '<div class="small" style="white-space:pre-wrap">' + esc(notes) + '</div>' : '') + '<div class="lines tall" style="min-height:' + (notes ? 8 : 30) + 'mm"></div></section>';
}

function reminders(rec, sd) {
  const hdText = hitDiceText(rec);
  const healDie = hdText.includes('+') ? 'свою кость хитов' : '1' + hdText.replace(/^\d+/, '');
  const lvl = lvlOf(rec);
  let magic = '';
  if (rec.classId === 'wizard' && lvl >= 1) magic = '. <b>Магическое восстановление</b>: раз в день после короткого отдыха верните ячейки суммарным кругом до ' + Math.ceil(lvl / 2);
  if (rec.classId === 'warlock') magic = '. Ячейки магии договора возвращаются и после короткого отдыха';
  let spells = '';
  if (sd && (sd.stat || spellListOf(sd).length)) {
    if (sd.kind === 'book') spells = '<b>Подготовка</b>: после продолжительного отдыха выберите из книги ' + SHORT[sd.stat] + ' + уровень заклинаний 1+ круга. Ячейку можно тратить на заклинание меньшего круга.';
    else if (sd.preparedClass) spells = '<b>Подготовка</b>: после продолжительного отдыха выберите подготовленные заклинания' + (sd.stat ? ' (' + SHORT[sd.stat] + ' + ' + (['artificer', 'paladin'].includes(rec.classId) ? '½ уровня' : 'уровень') + ')' : '') + '. Ячейку можно тратить на заклинание меньшего круга.';
    else spells = '<b>Заклинания</b>: известные заклинания всегда доступны, подготовки нет. Ячейку можно тратить на заклинание меньшего круга.';
  }
  return '<section class="card"><h2>Памятка <span class="from">то, что в приложении делают кнопки</span></h2>' +
    '<div class="small"><b>Спасброски от смерти.</b> При 0 хитов вы без сознания. В начале каждого своего хода бросьте к20: 10+ — успех, 9− — провал; 1 — два провала; 20 — вы приходите в сознание с 1 хитом. Три успеха — стабилизирован, три провала — гибель. Урон на 0 хитах — провал (критическое попадание — два). Лечение возвращает в сознание.</div>' +
    '<div class="small" style="margin-top:.8mm"><b>Истощение:</b> 1 — помеха проверкам характеристик; 2 — скорость ÷2; 3 — помеха атакам и спасброскам; 4 — максимум хитов ÷2; 5 — скорость 0; 6 — смерть. Продолжительный отдых снимает 1 уровень, если вы ели и пили.</div>' +
    '<div class="small" style="margin-top:.8mm"><b>Короткий отдых</b> (не меньше 1 часа): можно тратить кости хитов — за каждую бросьте ' + healDie + ' + ТЕЛ и восстановите столько хитов. Возвращаются ресурсы с пометкой «короткий отдых»' + magic + '.</div>' +
    '<div class="small" style="margin-top:.8mm"><b>Продолжительный отдых</b> (8 часов, не чаще раза в 24 часа, нужен хотя бы 1 хит): все хиты, все ячейки, все ресурсы; половина костей хитов (минимум 1); −1 уровень истощения, если вы ели и пили. Временные хиты пропадают.</div>' +
    '<div class="small" style="margin-top:.8mm"><b>Вдохновение</b>: потратьте, чтобы получить преимущество на один бросок к20.</div>' +
    '<div class="small" style="margin-top:.8mm"><b>Настройка</b>: не больше 3 магических предметов одновременно; настройка занимает короткий отдых.</div>' +
    (spells ? '<div class="small" style="margin-top:.8mm">' + spells + '</div>' : '') +
    '<div class="small" style="margin-top:.8mm"><b>Доспех без владения</b>: помеха проверкам, атакам и спасброскам СИЛ/ЛОВ, колдовать нельзя. <b>Укрытие</b>: наполовину +2 КД, на три четверти +5.</div>' +
    '</section>';
}
const CONDITIONS_BRIEF = [
  ['Ослеплённый', 'провал проверок на зрение; атаки с помехой, по нему — с преимуществом'],
  ['Очарованный', 'не может атаковать очаровавшего; у того преимущество в общении'],
  ['Оглохший', 'провал проверок на слух'],
  ['Испуганный', 'помеха проверкам и атакам, пока источник страха в поле зрения; не может приближаться'],
  ['Схваченный', 'скорость 0'],
  ['Недееспособный', 'не может совершать действия и реакции'],
  ['Невидимый', 'его атаки с преимуществом, по нему — с помехой'],
  ['Парализованный', 'недееспособен, автопровал спасбросков СИЛ/ЛОВ, попадания в 5 фт. — критические'],
  ['Окаменевший', 'превращён в камень, сопротивление любому урону'],
  ['Отравленный', 'помеха атакам и проверкам'],
  ['Сбитый с ног', 'только ползком; его атаки с помехой; в 5 фт. по нему с преимуществом, дальше — с помехой'],
  ['Опутанный', 'скорость 0; атаки по нему с преимуществом, его — с помехой; помеха спасброскам ЛОВ'],
  ['Ошеломлённый', 'недееспособен, автопровал СИЛ/ЛОВ, атаки по нему с преимуществом'],
  ['Бессознательный', 'недееспособен, падает, автопровал СИЛ/ЛОВ, попадания в 5 фт. — критические'],
];
const conditionsCard = () => '<section class="card"><h2>Состояния · кратко</h2><div class="small cond2">' + CONDITIONS_BRIEF.map(([a, b]) => '<div><b>' + a + ':</b> ' + b + '.</div>').join('') + '</div></section>';

// ─────────── reference pages ───────────
function whoLine(rec) {
  const c = view(rec);
  return '<div class="who"><b>' + esc(rec.name || 'Без имени') + '</b><br>' + esc(classLabel(c.class, c.subclass) || '') + ' · уровень ' + lvlOf(rec) + '</div>';
}
// Таблицы в текстах заклинаний и умений хранятся «плоским» текстом:
//   а) каждая ячейка с новой строки, ячейки кроме первой в строке начинаются с «|»
//      (строки таблицы разделены пустой строкой; длинные ячейки переносятся на следующую строку);
//   б) строка таблицы целиком: «к10 | Поведение», «1 | …».
// Здесь они собираются обратно в настоящие таблицы.
const isPipeCell = (l) => /^\|/.test(l);
const isInlineRow = (l) => /\S\s+\|/.test(l) && !isPipeCell(l);
const splitInline = (l) => l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isMdSep = (cells) => cells.length > 1 && cells.every((c) => /^:?-{2,}:?$/.test(c));
const isMdRow = (l) => /^\|.*\|/.test(l);
function tableHtml(rows) {
  rows = rows.filter((r) => !isMdSep(r));
  if (!rows.length) return '';
  const cols = Math.max(...rows.map((r) => r.length));
  const pad = (r) => Array.from({ length: cols }, (_, k) => r[k] ?? '');
  const narrow = (k) => rows.every((r) => (r[k] ?? '').length <= 12);
  const cls = (k) => (narrow(k) ? ' class="n"' : '');
  const [head, ...body] = rows;
  return '<table class="txt-table"><thead><tr>' + pad(head).map((c, k) => '<th' + cls(k) + '>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
    body.map((r) => '<tr>' + pad(r).map((c, k) => '<td' + cls(k) + '>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
}
function parseRich(text) {
  const lines = text.split('\n').map((s) => s.trim());
  const out = [];
  let i = 0;
  const nextNonEmpty = (j) => { while (j < lines.length && !lines[j]) j++; return j; };
  while (i < lines.length) {
    const l = lines[i];
    if (!l) { i++; continue; }
    // а) «вертикальная» таблица: строка-ячейка, за которой ид\т строка «| …»
    if (!isPipeCell(l) && !isInlineRow(l) && i + 1 < lines.length && isPipeCell(lines[i + 1])) {
      const rows = [];
      let j = i;
      for (;;) {
        const cells = [];
        let cur = null;
        while (j < lines.length && lines[j]) {
          if (isPipeCell(lines[j])) { if (cur !== null) cells.push(cur); cur = lines[j].replace(/^\|\s?/, ''); }
          else cur = cur === null ? lines[j] : cur + ' ' + lines[j];
          j++;
        }
        if (cur !== null) cells.push(cur);
        if (cells.length < 2) break;
        rows.push(cells);
        const k = nextNonEmpty(j);
        if (k >= lines.length) { j = k; break; }
        if (!isPipeCell(lines[k]) && !isInlineRow(lines[k]) && k + 1 < lines.length && isPipeCell(lines[k + 1])) { j = k; continue; }
        j = k; break;
      }
      if (rows.length >= 2) {
        // повтор остатка строки заголовка — начало следующей таблицы (например, «Знание» и «Связь» в «Наблюдении»)
        let part = [];
        const flush = () => { if (part.length) out.push(part.length >= 2 ? { table: part } : { p: part[0].join(' | ') }); part = []; };
        rows.forEach((r, k) => { if (k > 0 && r.length === rows[0].length && r.slice(1).join('|') === rows[0].slice(1).join('|')) flush(); part.push(r); });
        flush();
        i = j; continue;
      }
    }
    // б) «горизонтальная» таблица: «a | b | c»
    if (isInlineRow(l) || isMdRow(l)) {
      const rows = [];
      let j = i;
      while (j < lines.length) {
        const x = lines[j];
        if (!x) { const k = nextNonEmpty(j); if (k < lines.length && (isInlineRow(lines[k]) || isMdRow(lines[k]))) { j = k; continue; } break; }
        if (isInlineRow(x) || isMdRow(x)) { rows.push(splitInline(x)); j++; continue; }
        if (rows.length) { const r = rows[rows.length - 1]; r[r.length - 1] += ' ' + x; j++; continue; }
        break;
      }
      const cols = rows.length ? rows[0].length : 0;
      if (rows.length >= 2 && cols >= 2) {
        // если внутри встречается повтор строки заголовка — это начало следующей таблицы
        let part = [];
        const flush = () => { if (part.length) out.push(part.length >= 2 ? { table: part } : { p: part[0].join(' | ') }); part = []; };
        rows.forEach((r, k) => { if (k > 0 && r.length === rows[0].length && r.slice(1).join('|') === rows[0].slice(1).join('|')) flush(); part.push(r); });
        flush();
        i = j; continue;
      }
    }
    out.push({ p: l });
    i++;
  }
  return out;
}
const paras = (t) => parseRich(clean(Array.isArray(t) ? t.join('\n') : t)).map((b) => b.table ? tableHtml(b.table) : '<p>' + esc(b.p) + '</p>').join('');

function featureText(f, rec) {
  let text = f.text;
  try {
    const choices = rec.levels?.[0]?.choices?.class || {};
    const { type, races } = choices.favored_enemy || {};
    if (f.key === 'избранный враг' && (type || arr(races).some(Boolean))) text = 'Выбрано: ' + [type, ...arr(races)].filter(Boolean).join(', ') + '\n\n' + text;
    if (f.key === 'исследователь природы' && choices.favored_terrain) text = 'Выбранная местность: ' + choices.favored_terrain + '\n\n' + text;
    if (f.key === 'боевой стиль') {
      const used = [...new Set(grantsOf(rec).filter((g) => g.slot === 'fighting_style').map((g) => g.value))];
      if (used.length && typeof text === 'string') {
        const headings = new Set(FIGHTING_STYLES.map((s) => s.name.toLowerCase()));
        const lines = text.split('\n');
        const selected = used.map((name) => {
          const start = lines.findIndex((line) => line.trim().toLowerCase() === String(name).toLowerCase());
          const end = lines.findIndex((line, i) => i > start && headings.has(line.trim().toLowerCase()));
          return start >= 0 ? lines.slice(start, end < 0 ? undefined : end).join('\n') : '';
        });
        text = selected.every(Boolean) ? selected.join('\n\n') : 'Выбрано: ' + used.join(', ') + '\n\n' + text;
      }
    }
  } catch { /* keep original text */ }
  return text;
}

const spellKey = (s) => 'spell-' + String(s.id != null ? s.id : s.name).replace(/[^\wа-яёА-ЯЁ-]/gi, '_');

function featurePages(rec, feats) {
  const order = ['Класс', 'Подкласс', 'Раса', 'Черта', 'Воззвание', 'Метамагия', 'Приём', 'Предмет договора', 'Предыстория', 'Мастер'];
  const groups = new Map();
  for (const f of feats) { const s = String(f.source || 'Класс').split(' · ')[0]; if (!groups.has(s)) groups.set(s, []); groups.get(s).push(f); }
  const keys = [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  let html = '';
  for (const k of keys) {
    const cls = { 'Раса': 'race', 'Предыстория': 'background', 'Черта': 'feat' }[k] || 'class';
    html += '<section class="rgroup ' + cls + '"><h2>' + esc(k) + (k === 'Предыстория' && view(rec).background ? ' · ' + esc(view(rec).background) : '') + '</h2>' +
      groups.get(k).map((f) => { const t = cleanFeatureText(featureText(f, rec)); return '<article class="rfeat ' + cls + '" data-dest="feat-' + f._ref + '"><h3><span>' + esc(f.name) + '</span>' + (f.source && f.source !== k ? '<span class="src">' + esc(f.source) + '</span>' : '') + '</h3>' + (t ? paras(t) : '') + '</article>'; }).join('') + '</section>';
  }
  return html;
}

function spellPages(rec, sd) {
  const list = spellListOf(sd);
  const levels = [...new Set(list.map((s) => s.level))].sort((a, b) => a - b);
  const comp = (c) => { c = c || {}; return [c.v && 'В', c.s && 'С', c.m && ('М' + (c.material ? ' (' + clean(c.material) + ')' : ''))].filter(Boolean).join(', '); };
  let html = '';
  for (const lvl of levels) {
    const grp = list.filter((s) => s.level === lvl).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    html += '<section class="sgroup"><h2>' + (lvl === 0 ? 'Заговоры' : lvl + '-й круг') + ' <span style="font-family:Inter;font-weight:400;font-size:8pt">· ' + grp.length + '</span></h2>' +
      grp.map((s) => {
        const tags = [];
        if (sd.innate.has(s.id)) tags.push('врождённое');
        if (sd.fixed.has(s.id)) tags.push('всегда подготовлено');
        else if (sd.preparedClass && s.level > 0 && sd.classKnown.has(s.id)) tags.push(sd.prepared.includes(s.id) ? 'подготовлено' : sd.kind === 'book' ? 'в книге' : 'не подготовлено');
        if (sd.arcanum.has(s.id)) tags.push('таинство');
        const status = tags.map((t) => ' <span class="tag">' + t + '</span>').join('');
        return '<article class="spell" data-dest="' + spellKey(s) + '"><h3><span>' + esc(s.name) + ' <span class="en">' + esc(s.nameEn || '') + '</span></span><span>' + (s.concentration ? '<span class="tag c">Концентрация</span> ' : '') + (s.ritual ? '<span class="tag r">Ритуал</span>' : '') + '</span></h3>' +
          '<div class="school">' + (s.level === 0 ? 'Заговор' : s.level + '-й круг') + ', ' + esc(String(s.school || '').toLowerCase()) + status + '</div>' +
          '<dl class="props"><dt>Время</dt><dd>' + esc(s.castingTime || '—') + '</dd><dt>Дистанция</dt><dd>' + esc(feet(s.range || '—')) + '</dd><dt>Компоненты</dt><dd>' + esc(comp(s.components) || '—') + '</dd><dt>Длительность</dt><dd>' + esc(s.duration || '—') + '</dd></dl>' +
          paras(s.description || '') + (s.higherLevels ? '<div class="higher"><b>На больших уровнях.</b> ' + esc(clean(s.higherLevels)) + '</div>' : '') + '</article>';
      }).join('') + '</section>';
  }
  return html;
}

// Компактная карточка спутника/фамильяра для первой страницы: ключевые боевые параметры и атаки.
function companionCombatCard(comp, miniPage) {
  const { kind, st } = comp;
  const title = (kind === 'ranger' ? 'Спутник' : 'Фамильяр') + ' · ' + st.name;
  const acts = (st.actions || []).map((a) => {
    const atk = Number.isFinite(a.attack) ? ' <b>' + sg(a.attack + (a.rangerBonus || 0)) + '</b>' : '';
    const dm = dmgText(a);
    return '<span class="cp-act"><span class="cp-an">' + esc(a.name) + '</span>' + atk + (dm ? ' · ' + esc(dm) : '') + (a.reach ? ' · ' + esc(a.reach) : '') + '</span>';
  }).join('');
  const note = kind === 'familiar' && !chainForm(comp) ? ' <span class="muted">· по правилам не атакует</span>' : '';
  return '<section class="card comp-p1" data-comp-card="' + miniPage.idx + '"><div class="cp-head"><b>' + esc(title) + '</b>' + (miniPage ? '<span class="from" data-goto="mini-' + miniPage.idx + '">мини-лист — с. ' + miniPage.ref + '</span>' : '') + '</div>' +
    '<div class="cp-stats"><span>КД <b>' + st.ac + '</b></span><span>Хиты <b>' + st.hp + '</b></span><span>Скорость <b>' + speedsOf(st) + '</b></span><span class="cp-cur">Текущие <span class="wl"></span></span></div>' +
    (acts ? '<div class="cp-acts"><span class="muted">Действия:</span> ' + acts + note + '</div>' : '') + '</section>';
}

// ─────────── companion mini-sheet ───────────
const SIZES = { Tiny: 'Крошечный', Small: 'Маленький', Medium: 'Средний' };
const SPEEDS = { walk: 'Пешком', fly: 'Полёт', climb: 'Лазание', swim: 'Плавание', burrow: 'Копание' };
const SENSES = { darkvision: 'Тёмное зрение', blindsight: 'Слепое зрение', passive_perception: 'Пассивное Восприятие', tremorsense: 'Чувство вибрации' };
const DTYPES = { slashing: 'рубящий', piercing: 'колющий', bludgeoning: 'дробящий', poison: 'яд' };
const CSKILLS = { perception: 'Восприятие', stealth: 'Скрытность', deception: 'Обман', insight: 'Проницательность', persuasion: 'Убеждение' };
function dmgText(a) {
  const bonus = a.rangerBonus || 0;
  if (a.flatDamage) return [String(a.flatDamage[0] + bonus), DTYPES[a.flatDamage[1]] || a.flatDamage[1]].join(' ');
  const [base, type] = a.damage?.[0] || [];
  const m = base?.match(/^(\d+)[dк](\d+)(?:\s*([+-])\s*(\d+))?$/i);
  if (!m) return base || '';
  const flat = Number(m[4] || 0) * (m[3] === '-' ? -1 : 1) + bonus;
  return m[1] + 'к' + m[2] + (flat ? sg(flat) : '') + ' ' + (DTYPES[type] || type || '');
}
function miniSheet(rec, comp) {
  const { kind, saved, st } = comp;
  const pb = deriveCharacter(rec).pb;
  const c = view(rec);
  const title = (kind === 'ranger' ? 'Спутник следопыта' : 'Фамильяр') + ' · ' + st.name;
  const spirit = kind === 'familiar' ? (saved?.spirit || 'дух') : 'зверь';
  const cr = st.cr == null ? null : ({ 0.125: '⅛', 0.25: '¼' }[st.cr] || st.cr);
  const move = Object.entries(st.speed).filter(([, v]) => parseFloat(v) > 0);
  const senses = Object.entries(st.senses || {});
  const rules = kind === 'ranger'
    ? [['Связь', 'К КД, атакам, урону, спасброскам и навыкам, которыми владеет зверь, добавлен ваш бонус мастерства (+' + pb + '). Максимум хитов — обычный или 4 × уровень следопыта (' + 4 * lvlOf(rec) + '), что больше.'],
       ['Ход', 'Зверь ходит с вашей инициативой. Перемещением командуете устно без действия. Действием прикажите Атаку, Отход, Помощь или Рывок; без команды зверь совершает Уклонение. С «Дополнительной атакой» вы можете сами атаковать оружием один раз, когда приказываете зверю атаковать.'],
       ['Отдых и гибель', 'Зверь тратит свои кости хитов на коротком отдыхе; продолжительный отдых возвращает ему все хиты. Если зверь погиб, нового можно получить за 8 часов магической связи.']]
    : [['Природа', chainForm(comp) ? 'Фамильяр договора цепи (' + spirit + '). Действует сам, но подчиняется командам; в бою имеет свою инициативу. В отличие от обычного фамильяра может атаковать.' : 'Дух в облике животного: ' + spirit + ', не зверь. Действует сам, но подчиняется командам; в бою имеет свою инициативу. Не может атаковать, но может совершать другие действия (Помощь, поиск, предметы).'],
       ['Связь', 'В пределах 100 фт. вы общаетесь телепатически и можете действием смотреть его глазами и слушать его ушами (до начала вашего следующего хода вы слепы и глухи). Заклинание касания может передать фамильяр своей реакцией.'],
       ['Исчезновение и отзыв', 'При 0 хитов фамильяр исчезает — вернуть можно повторным «Поиском фамильяра» (ритуал 1 час + 10 зм компонентов). Действием его можно временно отозвать в карманное измерение и действием вернуть в пределах 30 фт.']];
  return '<div class="mini"><div class="mini-head"><div><div class="brand" style="padding:0">HeroSummoner · мини-лист ' + (kind === 'ranger' ? 'спутника' : 'фамильяра') + '</div><h1>' + esc(title) + '</h1>' +
    '<div class="meta">' + [SIZES[st.size] || st.size, spirit, cr != null ? 'ПО ' + cr : null, st.source].filter(Boolean).join(' · ') + '</div>' +
    '<div class="meta">Хозяин: <b>' + esc(rec.name) + '</b> · ' + esc(classLabel(c.class, c.subclass)) + ' ' + lvlOf(rec) + '</div>' +
    '<div class="chk" style="margin-top:1mm">Кличка: <span class="wl" style="min-width:40mm"></span></div></div>' +
    '<div style="display:flex;gap:1.5mm">' +
    '<div class="hp-box"><div class="k">КД</div><div class="v" style="color:var(--accent)">' + st.ac + '</div></div>' +
    '<div class="hp-box"><div class="k">Хиты макс.</div><div class="v">' + st.hp + '</div><div class="small muted">' + esc(String(st.hitDice || '').replace('d', 'к')) + '</div></div>' +
    '<div class="hp-box cur"><div class="k">Текущие</div><div class="hp-write" style="width:16mm"></div></div>' +
    '<div class="hp-box temp"><div class="k">Врем.</div><div class="hp-write" style="width:12mm"></div></div></div></div>' +
    '<div class="mini-grid"><div>' +
    '<section class="card"><h2>Защита и скорость</h2><dl class="kv">' + move.map(([k, v]) => '<dt>' + (SPEEDS[k] || k) + '</dt><dd>' + feet(v) + '</dd>').join('') +
    senses.map(([k, v]) => '<dt>' + (SENSES[k] || k) + '</dt><dd>' + feet(v) + '</dd>').join('') +
    (st.languages ? '<dt>Языки</dt><dd>' + esc(st.languages) + '</dd>' : '') +
    (st.profs || []).map(([n, v]) => '<dt>' + (CSKILLS[n.replace('Skill: ', '').toLowerCase()] || n) + '</dt><dd>' + sg(v) + '</dd>').join('') + '</dl></section>' +
    '<section class="card"><h2>Состояния</h2><div class="conds">' + ['Сбитый с ног', 'Схваченный', 'Отравленный', 'Испуганный', 'Недееспособный', 'Бессознательный'].map((x) => '<label>' + cb() + x + '</label>').join('') + '</div>' +
    (kind === 'familiar' ? '<div class="chk" style="margin-top:1mm">' + cb() + ' отозван в карманное измерение</div>' : '') + '</section>' +
    '</div><div>' +
    '<section class="card"><h2>Характеристики</h2><div class="abil6">' + Object.keys(STATS).map((k, i) => '<div><div class="k">' + SHORT[k] + '</div><div class="v">' + st.stats[i] + '</div><div class="m">' + sg(mod(st.stats[i]) + (st.abilityCheckBonus || 0)) + '</div></div>').join('') + '</div>' +
    (st.abilityCheckBonus ? '<div class="small muted" style="margin-top:.6mm">Модификатор включает бонус мастерства хозяина.</div>' : '') + '</section>' +
    '<section class="card"><h2>Черты</h2>' + st.traits.map(([n, t]) => '<div class="entry"><b><i>' + esc(n) + '.</i></b> ' + esc(t) + '</div>').join('') + '</section>' +
    '<section class="card"><h2>Действия</h2>' + st.actions.map((a) => {
      const atk = Number.isFinite(a.attack) ? sg(a.attack + (a.rangerBonus || 0)) : '';
      const dm = dmgText(a);
      return '<div class="act"><div class="ah"><span class="an">' + esc(a.name) + '</span><span class="metrics">' + (atk ? '<span class="m">Атака <b>' + atk + '</b></span>' : '') + (dm ? '<span class="m">Урон <b>' + esc(dm) + '</b></span>' : '') + (a.reach ? '<span class="m">Досягаемость <b>' + esc(a.reach) + '</b></span>' : '') + '</span></div>' + (a.text ? '<div class="small" style="margin-top:.5mm">' + esc(a.text) + '</div>' : '') + '</div>';
    }).join('') + '</section>' +
    '</div></div>' +
    '<section class="card" style="margin-bottom:0"><h2>Заметки</h2><div class="lines" style="min-height:18mm"></div></section>' +
    '</div>';
}


const chainForm = (comp) => comp.kind === 'familiar' && ['imp', 'pseudodragon', 'quasit', 'sprite'].includes(comp.form?.id);


// ─────────── spell page ───────────
function spellListPage(rec, sd, refs) {
  const list = spellListOf(sd);
  const tag = (s) => [s.concentration ? 'К' : '', s.ritual ? 'Р' : '', String(s.castingTime || '').includes('бонус') ? 'бонус' : String(s.castingTime || '').includes('реакция') ? 'реакция' : ''].filter(Boolean).join(' · ');
  const groups = new Map();
  for (const s of list) {
    let mark;
    if (sd.fixed.has(s.id)) mark = '<span class="dot on" title="всегда подготовлено"></span>';
    else if (s.level === 0 || !sd.preparedClass) mark = '<span class="dot on"></span>';
    else mark = sd.prepared.includes(s.id) ? '<span class="dot on"></span>' : cb('round');
    const innateTag = sd.innate.has(s.id) ? ' <span class="meta">врожд.</span>' : '';
    const arc = sd.arcanum.has(s.id) ? ' <span class="meta">таинство</span>' : '';
    const t = tag(s);
    const row = '<div class="sp"' + (refs.spells && s.id != null ? ' data-goto="' + spellKey(s) + '" title="Полное описание: ' + esc(s.name) + '"' : '') + '><span class="mk">' + mark + '</span><span class="spn">' + esc(s.name) + innateTag + arc + '</span><span class="meta">' + t + '</span></div>';
    if (!groups.has(s.level)) groups.set(s.level, []);
    groups.get(s.level).push(row);
  }
  // Шапка: базовые параметры заклинателя, ячейки, подготовка, концентрация.
  const tiles = [];
  if (sd.stat) {
    tiles.push(['Базовая характеристика', STATS[sd.stat] + ' ' + sg(mod(statsOf(rec)[sd.stat]))]);
    tiles.push(['Сл спасброска', sd.dc]);
    tiles.push(['Бонус атаки', sg(sd.atk)]);
  }
  let count = '';
  if (sd.preparedClass) {
    let lim = 0;
    try { lim = prepareLimit(rec); } catch { lim = 0; }
    count = 'Подготовлено ' + sd.prepared.length + (lim ? ' / ' + lim : '');
  } else if (sd.kind === 'known' || sd.kind === 'pact') {
    count = 'Известно заклинаний: ' + list.filter((s) => s.level > 0 && sd.classKnown.has(s.id) && !sd.arcanum.has(s.id)).length;
  }
  if (count) tiles.push([sd.preparedClass ? 'Подготовка' : 'Известные', count.replace(/^Подготовлено /, '').replace(/^Известно заклинаний: /, '')]);
  const slotEntries = Object.entries(sd.slots).filter(([, n]) => n > 0);
  const pact = sd.kind === 'pact' && slotEntries.length ? ' <span class="muted small">(' + slotEntries[0][0] + '-й круг, магия договора)</span>' : '';
  let head = '<div class="spell-head">';
  if (tiles.length) head += '<div class="spell-tiles" style="grid-template-columns:repeat(' + tiles.length + ',1fr)">' + tiles.map(([k, v]) => '<div class="tile"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>').join('') + '</div>';
  head += '<div class="spell-track"><div class="slots-line"><b>Ячейки</b>' + pact + (slotEntries.length ? slotEntries.map(([k, n]) => '<span class="slot"><span class="slot-k">' + k + '-й круг</span><span class="dice">' + Array.from({ length: Math.min(n, 12) }, () => cb('round')).join('') + '</span></span>').join('') : '<span class="muted">—</span>') + '</div>' +
    '<div class="chk conc">' + cb() + ' Концентрация: <span class="wl" style="min-width:40mm"></span></div>' +
    (refs.spells ? '<div class="small ref-link" data-goto="spells-start">Полные тексты заклинаний — с. ' + refs.spells + '</div>' : '') + '</div></div>';
  let gh = '';
  for (const lvl of [...groups.keys()].sort((a, b) => a - b)) {
    const g = groups.get(lvl);
    gh += '<div class="sp-group"><div class="sp-gt"><span>' + (lvl === 0 ? 'Заговоры' : lvl + '-й круг') + '</span><span class="muted">' + g.length + '</span></div>' + g.join('') + '</div>';
  }
  return '<div class="page spellpage" data-label="заклинания"><div class="ref-head p2h"><h1>Заклинания</h1>' + whoLine(rec) + '</div>' + head +
    '<section class="card fit-spells spell-list">' + '<div class="sp-cols3">' + (gh || '<div class="small muted">Заклинания не выбраны.</div>') + '</div><div class="fit-more small muted" hidden></div></section>' +
    footer(rec, 'заклинания') + '</div>';
}

// ─────────── equipment & character page ───────────
function detailsPage(rec, bio, feats) {
  return '<div class="page" data-label="снаряжение и персонаж"><div class="ref-head p2h"><h1>Снаряжение и персонаж</h1>' + whoLine(rec) + '</div>' +
    '<div class="cols2 p2 details"><div class="col">' + bagPanel(rec) + '</div><div class="col">' + profPanel(rec, feats) + profilePanel(rec, bio) + '</div></div>' + footer(rec, 'снаряжение и персонаж') + '</div>';
}

// ─────────── assemble ───────────
const footer = (rec, label) => '<div class="foot"><span>HeroSummoner · ' + esc(rec.name || 'Без имени') + ' · ' + label + '</span><span class="pn"></span></div>';

/**
 * Builds the unpaginated sheet markup for one character record.
 * Returns { body, companions } — flow placeholders are paginated later in the browser.
 */
export function buildSheetBody(record, biography = {}) {
  const rec = record || {};
  const bio = biography && typeof biography === 'object' ? biography : {};
  const feats = featuresOf(rec);
  feats.forEach((f, i) => { f._ref = i; });
  const sd = spellData(rec);
  const comps = companionsOf(rec);
  const spells = spellListOf(sd);
  const refFeats = playFeatures(feats);
  const isCaster = spells.length > 0 || Object.keys(sd.slots).length > 0 || !!sd.stat;
  const refs = { features: refFeats.length ? '{{features}}' : 0, spells: spells.length ? '{{spells}}' : 0 };
  const passive = passiveOf(rec);
  comps.forEach((c, i) => { c.miniIdx = i; c.miniRef = '{{mini' + i + '}}'; });
  const out = [];
  // 1. Боевой лист
  out.push('<div class="page combat" data-label="лист персонажа">' + header(rec, bio) + strip(rec, passive) +
    '<div class="cols3 combat-cols"><div class="col">' + skillsPanel(rec) + '</div><div class="col">' + hpPanel(rec) + weaponsPanel(rec, comps) + '</div><div class="col">' + featuresPanel(rec, refFeats.length ? feats : feats, refs) + '</div></div>' +
    footer(rec, 'лист персонажа') + '</div>');
  // 2. Заклинания
  if (isCaster) out.push(spellListPage(rec, sd, refs));
  // 3. Снаряжение и персонаж
  out.push(detailsPage(rec, bio, feats));
  // 4. Справочник: заклинания, умения, мини-листы
  const flow = (kind, html, title, label) => '<div class="page flowpage" data-flow="' + kind + '" data-title="' + title + '" data-foot="' + label + '" data-who="' + esc(rec.name || 'Без имени') + '"><template>' + html + '</template></div>';
  if (spells.length) out.push(flow('spells', spellPages(rec, sd), 'Заклинания · полные тексты', 'справочник заклинаний'));
  if (refFeats.length) out.push(flow('features', featurePages(rec, refFeats), 'Умения и особенности · полные тексты', 'справочник умений'));
  for (let i = 0; i < comps.length; i += 2) {
    const pair = comps.slice(i, i + 2);
    const label = pair.map((c) => c.kind === 'ranger' ? 'мини-лист спутника' : 'мини-лист фамильяра').filter((v, k, a) => a.indexOf(v) === k).join(' и ');
    out.push('<div class="page" data-label="' + label + '" data-mini="' + i + '">' + pair.map((c) => '<div class="mini-slot" data-mini-kind="' + c.kind + '" data-dest="mini-' + (i + pair.indexOf(c)) + '">' + miniSheet(rec, c) + '</div>').join('<div class="cut"></div>') +
      footer(rec, label) + '</div>');
  }
  return { body: out.join('\n'), companions: comps.length, features: refFeats.length, spells: spells.length };
}
