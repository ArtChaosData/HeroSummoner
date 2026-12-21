import { classNameFor } from '../levelup.js';
import { CLASS_FEATURE_DESCRIPTIONS } from '../data/class_feature_descriptions.js';
import { LVL1_SUBCLASSES } from '../data/class_lvl1_subclasses.js';
import { RULES_LEVELS } from '../data/rules_levels.js';
import { RULES_SUBPREV } from '../data/rules_subprev.js';
import { RULES } from '../data/rules_text.js';
import { SOURCES } from '../data/sources.js';
import { SPELLS } from '../data/spells.js';
import { SUBCLASS_PREVIEWS } from '../data/subclass_descriptions.js';
import { SUBCLASS_FEATURES } from '../data/subclass_features.js';
import { subclassFeatureText, subclassPreviewKey, subclassVariants, versionedSubclassRule } from '../data/subclass-variants.js';
import { isTceBeast } from '../hybrid-fixes.js';

/** Сессия 14: у «Повелителя зверей» PHB и TCE правила в одной записи — режем по варианту. */
function sliceBeastRule(entry, record) {
  const cut = entry.full.findIndex(b => b.h === 'Первичный спутник');
  if (cut <= 0) return entry;
  return isTceBeast(record)
    ? { ...entry, full: [entry.full[0], ...entry.full.slice(cut)] }
    : { ...entry, full: entry.full.slice(0, cut) };
}

const aliases = {
  'ВАРИАНТ ДОГОВОРА': 'ПРЕДМЕТ ДОГОВОРА',
  'ВАРИАНТЫ БОЕВЫХ СТИЛЕЙ': 'БОЕВОЙ СТИЛЬ',
  'УЛУЧШЕНИЕ ДИКОГО ОБЛИКА': 'ДИКИЙ ОБЛИК',
  'УЛУЧШЕНИЕ ИЗБРАННОГО ВРАГА': 'ИЗБРАННЫЙ ВРАГ',
  'УЛУЧШЕНИЕ ИССЛЕДОВАТЕЛЯ ПРИРОДЫ': 'ИССЛЕДОВАТЕЛЬ ПРИРОДЫ',
  'УЛУЧШЕННОЕ ДВИЖЕНИЕ БЕЗ ДОСПЕХОВ': 'ДВИЖЕНИЕ БЕЗ ДОСПЕХОВ',
  'УЛУЧШЕНИЕ БОЖЕСТВЕННОГО ВМЕШАТЕЛЬСТВА': 'БОЖЕСТВЕННОЕ ВМЕШАТЕЛЬСТВО',
  'УЛУЧШЕНИЯ АУРЫ': 'АУРА ЗАЩИТЫ',
};

function normalize(name) {
  return String(name ?? '').replace(/\s*\([^()]*\)\s*$/, '').trim().toUpperCase().replace(/Ё/g, 'Е');
}

function displayName(name) {
  return name === name.toUpperCase()
    ? name.charAt(0) + name.slice(1).toLowerCase()
    : name;
}

function result(title, blocks, source) {
  return {
    title: displayName(title),
    paragraphs: blocks.flatMap(block => block.p ? [block.p] : []),
    blocks,
    source,
  };
}

function findSubclassRule(record, className, subclassName) {
  const firstLevel = LVL1_SUBCLASSES[record.classId]?.find(subclass => subclass.name === subclassName);
  const entry = RULES_SUBPREV[`subprev:${className}:${subclassName}`] || RULES[`sub:${firstLevel?.id}`];
  return subclassName === 'Повелитель зверей' && entry?.full
    ? sliceBeastRule(entry, record) : versionedSubclassRule(entry, className, subclassName, record.subclassVariant);
}

function specialistRuleBlocks(blocks, subclassName) {
  const tableIndex = blocks.findIndex(block => block.head?.[0] === 'Уровень изобретателя');
  if (tableIndex < 0) return blocks;

  const spellList = SPELLS.filter(spell => spell.subclasses.some(subclass =>
    subclass.class === 'Изобретатель' && subclass.name === subclassName));
  if (!spellList.length) return blocks;

  const rows = [3, 5, 9, 13, 17].map((level, index) => [
    level,
    spellList.filter(spell => spell.level === index + 1).map(spell => spell.name).join(', '),
  ]);
  return [...blocks.slice(0, tableIndex), { ...blocks[tableIndex], t: rows }];
}

export function levelupSubclass(record, name) {
  const className = classNameFor(record.classId);
  // Сессия 14: вариант спутника меняет карточку (описание/источник) и список умений 3-го уровня.
  const beast = name === 'Повелитель зверей';
  const tce = beast && isTceBeast(record);
  const variant = subclassVariants(name).find(v => v.id === (beast ? (tce ? 'tce' : 'phb') : record.subclassVariant));
  const display = SUBCLASS_PREVIEWS[subclassPreviewKey(name, variant)];
  const firstLevel = LVL1_SUBCLASSES[record.classId]?.find(subclass => subclass.name === name);
  const talents = SUBCLASS_FEATURES[className]?.[name]?.features || {};
  return {
    description: display?.description || firstLevel?.desc || '',
    source: variant?.label || display?.edition || display?.source || SOURCES.find(book => book.id === display?.sourceId)?.code || firstLevel?.source || '',
    levels: Object.entries(talents).map(([level, names]) => ({
      level: Number(level),
      names: names.filter(n => !beast || (tce ? n !== 'СПУТНИК СЛЕДОПЫТА' : n !== 'Первичный спутник')).map(displayName),
    })),
  };
}

export function levelupReference(record, name, subclassName = record.labels?.subclass) {
  const className = classNameFor(record.classId);
  const key = normalize(name);
  const subclass = SUBCLASS_FEATURES[className]?.[subclassName];
  const preview = findSubclassRule(record, className, subclassName);
  if (subclassName && key === normalize(subclassName)) {
    const { description, source } = levelupSubclass(record, subclassName);
    const intro = description ? [{ p: description }] : [];
    return result(subclassName, [...intro, ...(preview?.full || [])], source);
  }

  const descriptions = subclass?.descriptions || {};
  const subclassFeature = Object.keys(descriptions).find(title => normalize(title) === key);
  if (subclassFeature) {
    const headings = new Set(Object.keys(descriptions).map(normalize));
    const blocks = preview?.full || [];
    const start = blocks.findIndex(block => block.h && normalize(block.h) === key);
    if (start >= 0) {
      const end = blocks.findIndex((block, i) => i > start && block.h &&
        normalize(block.h) !== key && headings.has(normalize(block.h)));
      const matching = blocks.slice(start + 1, end < 0 ? undefined : end);
      if (matching.length) {
        const content = record.classId === 'artificer' ? specialistRuleBlocks(matching, subclassName) : matching;
        return result(subclassFeature, content, levelupSubclass(record, subclassName).source);
      }
    }
    return result(subclassFeature, subclassFeatureText(record, subclassName, subclassFeature, descriptions[subclassFeature]).split('\n').filter(Boolean).map(p => ({ p })),
      levelupSubclass(record, subclassName).source);
  }

  const baseKey = aliases[key] || key;
  const optional = record.classVariant === 'tce'
    ? Object.entries(RULES).find(([id]) => id.startsWith(`feat:${className}:`) && normalize(id.split(':').at(-1)) === key)?.[1]
    : null;
  const bonusSpells = key === 'ДОПОЛНИТЕЛЬНЫЕ ЗАКЛИНАНИЯ'
    ? Object.entries(RULES_LEVELS).find(([id]) => id.startsWith(`${className}:${key} `))?.[1]
    : null;
  const rule = optional || RULES_LEVELS[`${className}:${baseKey}`] || bonusSpells;
  const fallback = Object.entries(CLASS_FEATURE_DESCRIPTIONS[className] || {})
    .find(([title]) => normalize(title) === baseKey)?.[1];
  const blocks = rule?.full || (fallback || '').split('\n').filter(Boolean).map(p => ({ p }));
  return { ...result(rule?.title || String(name ?? ''), blocks, rule?.source), key: className + ':' + baseKey };
}
