import { legacyView } from './character.js';
import * as P from './play.js';
import { CLASS_FEATURE_DESCRIPTIONS } from './data/class_feature_descriptions.js';
import { SUBCLASS_FEATURES } from './data/subclass_features.js';
import { SUBCLASS_LVL1_FEATURES } from './data/subclass_lvl1_features.js';
import { FEATS } from './data/feats.js';
import { BG_FEATURES } from './data/background_features.js';
import { subclassFeatureText, subclassVariants } from './data/subclass-variants.js';
import { isTceBeast } from './hybrid-fixes.js';

export function characterFeatures(record, resources = P.resources(record)) {
  const c = legacyView(record);
  const lvl = c.level;
  const p = record.play || {};
  const resourceTexts = new Map(), features = new Map();
  const norm = name => String(name || '').toLocaleLowerCase('ru').replace(/\s*\([^)]*\)\s*/g, '').replace(/\s+к\d+$/, '').trim();
  const briefRules = {
    'волна дикой магии': 'После заклинания от 1-го круга Мастер может попросить к20. На 1 бросьте по таблице Дикой магии.',
    'поток хаоса': 'Преимущество на одну атаку, проверку или спасбросок. Возврат после продолжительного отдыха или волны по решению Мастера.',
    'адское сопротивление': 'Сопротивление урону огнём.',
    'дьявольское наследие': 'Даёт расовые заклинания. Доступные применения видны в списке заклинаний.',
  };
  function addFeature(name, desc, source = 'Класс', sourceDetail = '') {
    const key = norm(name);
    if (!key || features.has(key)) return;
    const text = Array.isArray(desc) ? desc.map(part => typeof part === 'string' ? part : part?.p || part?.h).filter(Boolean).join('\n') : String(desc || '');
    const match = resources.find(resource => norm(resource.name) === key);
    if (match && text) resourceTexts.set(match.id, text);
    const brief = briefRules[key] || text.match(/^.*?[.!?](?=\s|$)/)?.[0] || text.split('\n')[0];
    const summary = brief.length <= 165 ? brief : brief.slice(0, 164).replace(/\s+\S*$/u, '') + '…';
    const capitalized = name === name.toUpperCase() ? name[0].toUpperCase() + name.slice(1).toLowerCase() : name;
    const priority = briefRules[key] || match ? 0 : source === 'Предыстория' ? 3 : key === 'тёмное зрение' ? 2 : 1;
    features.set(key, { name: capitalized, key, text, brief: summary, priority, source, sourceDetail });
  }
  const classDesc = CLASS_FEATURE_DESCRIPTIONS[c.class] || {};
  for (const name of P.classFeatureNames(record, c.class)) addFeature(name, classDesc[name] || classDesc[name.toUpperCase()]);
  const levelOneSub = SUBCLASS_LVL1_FEATURES[record.subclassId];
  for (const entry of levelOneSub?.features || []) addFeature(entry.title, entry.paras, 'Подкласс');
  const sub = SUBCLASS_FEATURES[c.class]?.[c.subclass];
  // Сессия 14: «Повелитель зверей» показывает умение только своего варианта спутника.
  const beast = record.classId === 'ranger' && c.subclass === 'Повелитель зверей';
  const edition = subclassVariants(c.subclass).find(v => v.id === record.subclassVariant);
  if (sub) for (let l = 1; l <= lvl; l++) for (const name of sub.features?.[l] || []) {
    if (beast && (isTceBeast(record) ? name === 'СПУТНИК СЛЕДОПЫТА' : name === 'Первичный спутник')) continue;
    const description = subclassFeatureText(record, c.subclass, name, sub.descriptions?.[name]);
    const text = sub.summary && description
      ? description + '\nСитуативные условия, цели и эффекты учитываются вручную.' : description;
    addFeature(name, text, edition ? 'Подкласс · ' + edition.label : 'Подкласс');
  }
  const background = record.backgroundFeature?.from || c.background;
  const bg = record.backgroundFeature?.custom || BG_FEATURES[background];
  if (bg) addFeature(bg.title, bg.paras || bg.text, 'Предыстория', background);
  for (const f of P.racialFeatures(record, c.subrace)) addFeature(f.name, f.text, 'Раса');
  for (const f of P.chosenFeatureDescriptions(record)) addFeature(f.name, f.text, f.source);
  for (const g of (record.grants || []).filter(g => g.pool === 'feat')) {
    const f = FEATS.find(f => f.id === g.value);
    if (f) addFeature(f.name, f.text, 'Черта');
  }
  const manualFeatures = (Array.isArray(p.manualFeatures) ? p.manualFeatures : [])
    .filter(feature => typeof feature?.name === 'string' && feature.name.trim())
    .map((feature, i) => {
      const text = typeof feature.description === 'string' ? feature.description : '';
      const line = text.split('\n')[0];
      const brief = line.length > 165 ? line.slice(0, 164).replace(/\s+\S*$/u, '') + '…' : line;
      return { name: feature.name, key: 'manual:' + i, text, brief, priority: 1, source: 'Мастер' };
    });
  const orderedFeatures = [...features.values(), ...manualFeatures].sort((a, b) => a.priority - b.priority);
  return { orderedFeatures, resourceTexts };
}
