import { characterLevel } from './character.js';
import { COMPANION_SRD } from './data/companion-srd.js';
import { COMPANION_SUPPLEMENTS } from './data/companion-supplements.js';

export const FIND_FAMILIAR = 248;
export const SPIRITS = ['Небожитель', 'Фея', 'Исчадие'];
const familiarIds = 'bat cat crab frog hawk lizard octopus owl poisonous-snake quipper rat raven sea-horse spider weasel'.split(' ');
const chainIds = ['imp', 'pseudodragon', 'quasit', 'sprite'];
const byId = new Map(COMPANION_SRD.map(form => [form.id, form]));
const beasts = [...COMPANION_SRD, ...COMPANION_SUPPLEMENTS]
  .filter(form => form.type === 'beast' && ['Tiny', 'Small', 'Medium'].includes(form.size) && form.cr <= 0.25)
  .sort((a,b) => a.name.localeCompare(b.name,'ru'));

const primalForms = [
  { id: 'primal-land', name: 'Земной зверь', grant: 'Зверь земли', size: 'Medium', speed: { walk: '40 ft.', climb: '40 ft.' }, die: 8, hpFactor: 5, damageMod: 2,
    attackName: 'Растерзание', damageType: 'рубящий', note: 'После разбега по прямой на 20 футов попадание наносит ещё 1к6 рубящего урона. Цель сбита с ног, если провалит спасбросок Силы.', stats: [14, 14, 15, 8, 14, 11] },
  { id: 'primal-sea', name: 'Морской зверь', grant: 'Зверь моря', size: 'Medium', speed: { walk: '5 ft.', swim: '60 ft.' }, die: 6, hitDie: 8, hpFactor: 5, damageMod: 2,
    attackName: 'Опутывающий удар', damageType: 'колющий или дробящий', note: 'Дышит на суше и под водой. При попадании цель схвачена; пока она схвачена, этой атакой нельзя выбрать другую цель.', stats: [14, 14, 15, 8, 14, 11] },
  { id: 'primal-sky', name: 'Небесный зверь', grant: 'Зверь неба', size: 'Small', speed: { walk: '10 ft.', fly: '60 ft.' }, die: 4, hitDie: 6, hpFactor: 4, damageMod: 3,
    attackName: 'Кромсание', damageType: 'рубящий', note: 'Облёт: при вылете из зоны досягаемости врага не провоцирует атаку.', stats: [6, 16, 13, 8, 14, 11] },
];

export function hasChainPact(record) {
  if (record.classId !== 'warlock') return false;
  const pact = record.grants?.findLast(g => g.slot === 'pact')?.value ??
    record.levels?.findLast(l => l.choices?.extras?.pact?.length)?.choices.extras.pact[0];
  return pact === 'Договор цепи';
}

export const familiarForms = record => [...familiarIds, ...(hasChainPact(record) ? chainIds : [])].map(id => byId.get(id));
export const rangerForms = variant => variant === 'tce' ? primalForms : beasts;
export const primalFormId = grant => primalForms.find(form => form.grant === grant)?.id;
export const rangerVariant = record => record.subclassVariant === 'tce' || record.grants?.some(g => g.slot === 'ranger_primal_companion') ? 'tce' : 'phb';
export const hasRangerCompanion = record => record.classId === 'ranger' && record.labels?.subclass === 'Повелитель зверей' && characterLevel(record) >= 3;

export function companionState(record, kind) {
  const saved = record.play?.companions?.[kind];
  if (kind !== 'ranger' || saved) return saved;
  const grant = record.grants?.find(g => g.slot === 'ranger_primal_companion');
  const formId = primalFormId(grant?.value);
  return formId ? { formId } : undefined;
}

export function companionStats(record, kind, form) {
  const level = characterLevel(record);
  const pb = Math.ceil(level / 4) + 1;
  if (kind === 'familiar') return { ...form, source: 'SRD 5.1' };
  if (!form.hpFactor) {
    return { ...form, source: form.source || 'SRD 5.1', ac: form.ac + pb, hp: Math.max(form.hp, 4 * level),
      profs: form.profs?.map(([name, value]) => [name, value + pb]),
      actions: form.actions.map(action => ({ ...action, rangerBonus: Number.isFinite(action.attack) ? pb : 0 })) };
  }
  const spellAttack = pb + Math.floor(((record.stats?.wis ?? 10) - 10) / 2);
  return { ...form, type: 'beast', source: 'TCE', ac: 13 + pb, hp: form.hpFactor * (1 + level), abilityCheckBonus: pb,
    hitDice: `${level}к${form.hitDie || 8}`, senses: { darkvision: '60 ft.', passive_perception: 12 },
    traits: [['Первичная связь', `К проверкам характеристик и спасброскам зверя добавляется ваш бонус мастерства (+${pb}).`]],
    actions: [{ name: form.attackName, reach: '5 фт.', attack: spellAttack, damage: [[`1к${form.die}+${form.damageMod + pb}`, form.damageType]],
      text: `${form.note}${form.id === 'primal-sky' ? '' : ` Сл спасброска или высвобождения: ${8 + spellAttack}.`}` }] };
}

export function selectCompanion(record, kind, formId, spirit) {
  const forms = kind === 'ranger' ? rangerForms(rangerVariant(record)) : familiarForms(record);
  const form = forms.find(option => option.id === formId);
  if (!form || (kind === 'familiar' && !SPIRITS.includes(spirit))) return false;
  record.play ||= {};
  record.play.companions ||= {};
  const latest = companionState(record, kind);
  const max = companionStats(record, kind, form).hp;
  const current = kind === 'familiar' && latest?.current > 0 ? Math.min(latest.current, max) : max;
  const tempHp = kind === 'familiar' && latest?.current > 0 ? latest.tempHp || 0 : 0;
  record.play.companions[kind] = { formId, current, ...(tempHp ? { tempHp } : {}), ...(kind === 'familiar' ? { spirit } : {}) };
  return true;
}

export function changeCompanionHp(record, kind, delta, temporary = false) {
  const state = companionState(record, kind);
  const form = (kind === 'ranger' ? rangerForms(rangerVariant(record)) : familiarForms(record)).find(f => f.id === state?.formId);
  if (!form || !Number.isSafeInteger(delta) || (temporary && delta < 0)) return;
  const max = companionStats(record, kind, form).hp;
  const current = Math.min(state.current ?? max, max);
  if (kind === 'familiar' && (current === 0 || state.dismissed)) return;
  const tempHp = Number.isSafeInteger(state.tempHp) ? Math.max(0, state.tempHp) : 0;
  const absorbed = temporary ? 0 : Math.min(tempHp, Math.max(0, -delta));
  record.play ||= {};
  record.play.companions ||= {};
  record.play.companions[kind] = { ...state,
    current: temporary ? current : Math.max(0, Math.min(max, current + delta + absorbed)),
    tempHp: temporary ? delta : tempHp - absorbed };
}
