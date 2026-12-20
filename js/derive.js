import {martialInitiativeBonus} from './martial-fixes.js';
/**
 * HeroSummoner — общий расчёт персонажа (П2, ТЗ v0.51; план работ, решение Совета 2026-09-29).
 * Одна функция на число — её читают и «Финал» мастера, и лист персонажа, поэтому они совпадают по построению.
 *
 *   armorClassFor(ctx)  — КД с умениями класса 1 ур. (доспех/щит, «Оборона», ЗбД Варвара и Монаха,
 *                         «Драконья устойчивость») + ⚠️ «КД в доспехе N, без доспеха было бы M» (B-35)
 *   speedFor(ctx)       — скорость из расы/подрасы, −10 фт. без Силы для тяжёлого доспеха (кроме дварфа, B-27)
 *   deriveCharacter(rec)— всё для листа по записи персонажа (B-04, B-05)
 *
 * ctx: { classId, subclassId, fightingStyle, items, stats, profs, raceName, subraceName }.
 * Тексты умений — дословно dnd.su (как было в create-new.js, v0.39).
 */
import { armorClass, equipProfs, isProficient, resolveInventoryItem } from './equipment.js';
import { expansionRaceEdition } from './data/race-expansion.js';
import { RACE_DESCRIPTIONS } from './data/race_descriptions.js';
import { featSpeedBonus } from './feats-mech.js';
import { infusionArmorBonus, activeArcaneArmor, armorModel } from './artificer.js';

const mod = s => Math.floor(((s ?? 10) - 10) / 2);
const signNum = n => (n >= 0 ? `+${n}` : `${n}`);

/** Описание расы по названию (как в мастере: «… (Чистокровный)», уточнение в скобках). */
export function raceDescFor(raceName, raceSource, raceVariant) {
  if (!raceName) return null;
  return expansionRaceEdition(raceName, raceSource, raceVariant) || RACE_DESCRIPTIONS[raceName]
    || RACE_DESCRIPTIONS[raceName.replace(' (Чистокровный)', '')]
    || RACE_DESCRIPTIONS[raceName.replace(/\s*\([^)]+\)$/, '')] || null;
}
function subraceInfo(desc, subraceName) {
  if (!desc || !subraceName) return null;
  return (desc.subraces || []).find(sd => sd.name === subraceName || sd.name.includes(subraceName) || subraceName.includes(sd.name.split(' ')[0])) || null;
}

/** КД без сравнения «без доспеха» (B-35). */
function armorClassRaw({ classId, subclassId, fightingStyle, items, stats, profs, raceName, raceSource, raceVariant }) {
  const race = expansionRaceEdition(raceName, raceSource, raceVariant);
  const natural = race?.naturalArmor;
  const equipped = natural?.armorAllowed === false
    ? (items || []).map(entry => resolveInventoryItem(entry)?.category === 'armor' ? { ...entry, equipped: false } : entry)
    : items;
  const acBase = armorClass(equipped, stats, profs);
  const armorBonus = acBase.armor?.magicBonus ?? 0;
  const shieldBonus = acBase.shield?.magicBonus ?? 0;
  const armorText = armorBonus ? ` + магический доспех (${signNum(armorBonus)})` : '';
  const shieldText = shieldBonus ? ` + магический щит (${signNum(shieldBonus)})` : '';
  const st = stats || {};
  const dexM = mod(st.dex), conM = mod(st.con), wisM = mod(st.wis);
  const shieldBase = acBase.shield ? acBase.shield.acBonus || 2 : 0;
  const sh = shieldBase + shieldBonus;
  const shTxt = shieldBase ? ` + щит (${signNum(shieldBase)})${shieldText}` : '';
  const naturalValue = natural ? natural.base + (natural.attribute ? mod(st[natural.attribute]) : 0) + sh : null;
  const naturalOption = natural ? { ac: naturalValue, how: 'Природный доспех' + shTxt, src: 'Расовая черта.' } : null;
  const racialBonus = result => race?.armorBonus ? {
    ...result,
    ac: result.ac + race.armorBonus,
    how: result.how + ` + расовая защита (+${race.armorBonus})`,
  } : result;
  if (acBase.armor) {
    const r = { ac: acBase.ac + armorBonus + shieldBonus, how: `${acBase.armor.name}${acBase.mamBonus ? ' + «Мастер средних доспехов» (+1)' : ''}${armorText}${shTxt}`, src: 'Доспех надет — умения «без доспехов» не действуют.', base: acBase };
    if (acBase.mamBonus) r.src += ' «Мастер средних доспехов»: «Когда вы носите средний доспех, вы можете добавлять к КД 3, а не 2, если ваша Ловкость 16 или выше.»';
    if (fightingStyle === 'Оборона') {
      r.ac += 1; r.how += ' + «Оборона» (+1)';
      r.src += ' Боевой стиль «Оборона»: «Пока вы носите доспехи, вы получаете бонус +1 к КД».';
    }
    if (natural?.whileArmored && naturalValue > r.ac) return racialBonus({ ...naturalOption, base: acBase });
    return racialBonus(r);
  }
  const opts = [{ ac: 10 + dexM + sh, how: `10 + ЛОВ (${signNum(dexM)})${shTxt}`, src: 'Без доспеха.' }];
  if (classId === 'barbarian') opts.push({ ac: 10 + dexM + conM + sh, how: `10 + ЛОВ (${signNum(dexM)}) + ТЕЛ (${signNum(conM)})${shTxt}`,
    src: '«Защита без доспехов» (Варвар): «Если вы не носите доспехов, ваш Класс Доспеха равен 10 + модификатор Ловкости + модификатор Телосложения. Вы можете использовать щит, не теряя этого преимущества.»' });
  if (classId === 'monk' && !acBase.shield) opts.push({ ac: 10 + dexM + wisM, how: `10 + ЛОВ (${signNum(dexM)}) + МДР (${signNum(wisM)})`,
    src: '«Защита без доспехов» (Монах): «Если вы не носите ни доспех, ни щит, ваш Класс Доспеха равен 10 + модификатор Ловкости + модификатор Мудрости.»' });
  if (subclassId === 'sorcerer-draconic') opts.push({ ac: 13 + dexM + sh, how: `13 + ЛОВ (${signNum(dexM)})${shTxt}`,
    src: '«Драконья устойчивость»: «Если вы не носите доспехов, ваш Класс Доспеха равен 13 + модификатор Ловкости.»' });
  if (naturalOption) opts.push(naturalOption);
  return racialBonus({ ...opts.reduce((best, o) => (o.ac > best.ac ? o : best)), base: acBase });
}

/**
 * КД → { ac, how, src, base } (base — armorClass(): доспех, щит, предупреждения).
 * noCompare — без ⚠️ «без доспеха было бы выше» (для перебора автонадевания).
 */
export function armorClassFor(ctx, { noCompare = false } = {}) {
  const r = armorClassRaw(ctx);
  if (noCompare || !(r.base.armor || r.base.shield)) return r;
  const cat = e => resolveInventoryItem(e)?.category;
  const without = cats => armorClassRaw({ ...ctx, items: (ctx.items || []).map(e => (cats.includes(cat(e)) ? { ...e, equipped: false } : e)) });
  const variants = [];
  if (r.base.armor) variants.push({ cats: ['armor'], label: 'без доспеха' });
  if (r.base.shield) variants.push({ cats: ['shield'], label: 'без щита' });
  if (r.base.armor && r.base.shield) variants.push({ cats: ['armor', 'shield'], label: 'без доспеха и щита' });
  let best = null;
  for (const v of variants) { const c = without(v.cats); if (!best || c.ac > best.c.ac) best = { ...v, c }; }
  if (best && best.c.ac > r.ac) {
    const worn = [r.base.armor ? 'в доспехе' : null, r.base.shield ? 'со щитом' : null].filter(Boolean).join(' и ');
    r.base = { ...r.base, warnings: [...r.base.warnings, { kind: 'ac-lower', items: [],
      text: `⚠️ КД ${worn} ${r.ac}, ${best.label} было бы ${best.c.ac}. ${best.c.src}` }] };
  }
  return r;
}

/**
 * Сессия 3: бонус атаки оружием → { weapon, ability, abilityMod, proficient, pb, attackBonus, damageBonus, magic, magicBonus }
 * или null (запись не резолвится). Характеристика: finesse — СИЛ/ЛОВ на выбор (max), дальнобойная группа
 * (simple-ranged/martial-ranged) — ЛОВ, иначе СИЛ; метательное рукопашное оружие использует ту же
 * характеристику, что и рукопашная атака. Владение → +бонус мастерства. magicBonus магического оружия
 * (+1/+2/+3, шаблон «Weapon, +N») добавляется к бонусу попадания и урона, оружие помечается магическим.
 */
export function weaponAttackFor(ctx, entry) {
  const rec = resolveInventoryItem(entry);
  if (!rec) return null;
  const st = ctx?.stats || {};
  const strM = mod(st.str), dexM = mod(st.dex);
  const props = new Set((rec.properties || []).map(p => (typeof p === 'string' ? p : p.id)));
  const group = rec.group || '';
  let ability, abilityMod;
  if (props.has('finesse')) { ability = strM >= dexM ? 'str' : 'dex'; abilityMod = Math.max(strM, dexM); }
  else if (group.includes('ranged')) { ability = 'dex'; abilityMod = dexM; }
  else { ability = 'str'; abilityMod = strM; }
  const proficient = isProficient(rec, ctx?.profs);
  const pb = ctx?.pb || 0;
  const magicBonus = rec.magicBonus || 0;
  return {
    weapon: rec.name, ability, abilityMod, proficient: !!proficient, pb,
    attackBonus: abilityMod + (proficient ? pb : 0) + magicBonus,
    damageBonus: magicBonus,
    magic: magicBonus > 0, magicBonus,
  };
}

/**
 * Сессия 3: сопротивления урона от надетых предметов с choices.damageType
 * (Доспех сопротивления, Кольцо сопротивления) → { types, items, needsAttunement }.
 * Берётся только явный choices.damageType предмета (не damageType базы: у меча
 * «рубящий» — это тип урона оружием, а не сопротивление). Состояние «настройки»
 * в модели персонажа не хранится: предметам, требующим настройку, соответствие
 * считается по факту надевания, а сама настройка возвращается в needsAttunement.
 */
export function resistanceTypesFor(ctx) {
  const types = new Set();
  const items = [];
  let needsAttunement = false;
  for (const e of ctx?.items || []) {
    if (!e?.equipped || !e?.choices?.damageType) continue;
    const r = resolveInventoryItem(e);
    const type = e.choices.damageType;
    types.add(type);
    items.push({ name: r?.name || e.displayName || e.name || null, damageType: type, attunement: r?.attunement || null });
    if (r?.attunement) needsAttunement = true;
  }
  return { types: [...types], items, needsAttunement };
}

/**
 * Скорость → { value, base, penalty, note }: раса/подраса (dnd.su), −10 фт., если не хватает Силы для надетого
 * тяжёлого доспеха (кроме расы с «Ношение тяжёлых доспехов не снижает вашу скорость» — дварф, B-27).
 */
export function specialMovement(desc, walking, subrace, armorGroup) {
  function resolve(key) {
    const value = subrace?.[key] ?? desc?.[key];
    return value === 'walk' ? walking : Number.isFinite(value) && value > 0 ? value : null;
  }
  const grounded = (subrace?.flightArmorLimit ?? desc?.flightArmorLimit) && ['medium', 'heavy'].includes(armorGroup);
  return { climb: resolve('climb'), fly: grounded ? null : resolve('fly'), swim: resolve('swim') };
}

export function speedFor({ raceName, raceSource, raceVariant, subraceName, items, stats, profs, feats = [] }) {
  const desc = raceDescFor(raceName, raceSource, raceVariant);
  let base = desc?.speed || 30;
  const sub = subraceInfo(desc, subraceName);
  if (sub?.speed) base = sub.speed;
  const heavyIgnored = (desc?.traits || []).some(t => /не снижает вашу скорость/.test(t.text || ''));
  const armor = armorClass(items, stats, profs).armor;
  const short = !!(armor?.strReq && (stats?.str ?? 10) < armor.strReq);
  const penalty = short && !heavyIgnored;
  const featBonus = featSpeedBonus(feats); // П9: «Подвижный» — «Ваша скорость увеличивается на 10 футов.»
  const note = `Из расы: ${base} фт.${penalty ? ' −10 фт.: не хватает Силы для надетого тяжёлого доспеха.' : ''}`
    + (short && heavyIgnored ? ' Ношение тяжёлых доспехов не снижает вашу скорость.' : '')
    + (featBonus ? ` +${featBonus} фт.: «Подвижный» — «Ваша скорость увеличивается на 10 футов.»` : '');
  const value = (penalty ? base - 10 : base) + featBonus;
  return { value, base, penalty, note, ...specialMovement(desc, value, sub, armor?.group) };
}

/** Боевой стиль из реестра (слот fighting_style). */
const fightingStyleOf = grants => (grants || []).some(g => g.slot === 'fighting_style' && g.value === 'Оборона') ? 'Оборона' : (grants || []).find(g => g.slot === 'fighting_style')?.value || null;

/**
 * Числа листа по записи персонажа (B-04, B-05): { ac, speed, initiative, pb }.
 * ac/speed — те же функции, что на «Финале» мастера.
 */
export function deriveCharacter(record) {
  if (!record) return null;
  const items = record.equipment?.items || [];
  const stats = record.stats || {};
  const profs = equipProfs(record.grants);
  const level = record.level || (record.levels || []).length || 1;
  const pb = Math.ceil(level / 4) + 1;
  const ctx = {
    classId: record.classId, subclassId: record.subclassId, fightingStyle: fightingStyleOf(record.grants),
    items, stats, profs, raceName: record.labels?.race || null, raceSource: record.raceSource, raceVariant: record.raceVariant, subraceName: record.labels?.subrace || null,
    feats: (record.grants || []).filter(g => g.pool === 'feat').map(g => g.value), // П9
    pb, // Сессия 3: бонус мастерства для weaponAttackFor
  };
  const alert = (record.grants || []).some(g => g.pool === 'feat' && g.value === 'alert');
  const ac=armorClassFor(ctx), bonus=infusionArmorBonus(record), speed=speedFor(ctx);
  if(bonus){ac.ac+=bonus;ac.how+=' + инфузии ('+signNum(bonus)+')';}
  if(activeArcaneArmor(record)){
    if(speed.penalty){speed.value+=10;speed.penalty=false;speed.note='Мистический доспех: требования к Силе не применяются.';}
    if(armorModel(record)==='Лазутчик'){speed.value+=5;speed.note+=' +5 фт. (Лазутчик).';}
  }
  return {
    ac,
    speed,
    initiative: { value: mod(stats.dex) + (alert ? 5 : 0) + martialInitiativeBonus(record), alert },
    pb,
    resistances: resistanceTypesFor(ctx), // Сессия 3: сопротивления от надетых предметов
    ctx,
  };
}

/**
 * B-32/B-24: подписи «Финала» и листа.
 * raceLabel: полное название подрасы («Холмовой дварф», «Тёмный эльф (дроу)»), у драконорождённого — «Драконорождённый · <цвет>».
 * classLabel: «Жрец · Домен войны».
 */
export function subraceFullName(subraceName, raceName) {
  if (!subraceName) return raceName || '';
  if (!raceName) return subraceName;
  const stem = raceName.toLowerCase().replace(/\s*\(.*\)$/, '');
  return subraceName.toLowerCase().includes(stem) ? subraceName : `${subraceName} ${stem}`;
}
export function raceLabel(raceName, subraceName, dragonAncestry = null) {
  if (!raceName) return null;
  const base = raceName.replace(' (Чистокровный)', '');
  return subraceName ? subraceFullName(subraceName, base) : dragonAncestry ? `${base} · ${dragonAncestry}` : base;
}
export const classLabel = (className, subclassName) => [className, subclassName].filter(Boolean).join(' · ') || null;
/** Цвет наследия драконов из реестра grants (значение «Наследие драконов: <цвет>»). */
export const dragonAncestryOf = grants => (grants || []).find(g => g.pool === 'feature' && /^Наследие драконов: /.test(g.value || ''))?.value.replace(/^Наследие драконов: /, '') || null;



