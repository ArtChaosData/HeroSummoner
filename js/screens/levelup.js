import {
  applyLevelUp, asiAt, classNameFor, extraChoices, featChoices, featNestedChoices, HIT_DICE,
  levelOf, newFeatures, prepareLimit, previewFixedHitPoints, previewLevelGrants, proficiencyAt,
  progressionValue, replacementChoices, spellChoices, spellSlotsAt, subclassChoices,
} from '../levelup.js';
import { ABIL, ABIL_NAME, FEAT_MECH } from '../feats-mech.js';
import { PROG_COLS } from '../data/class_progression.js';
import { getSpellById } from '../data/spells.js';
import { METAMAGIC } from '../data/metamagic.js';
import { INVOCATIONS } from '../data/warlock_invocations.js';
import { infusionByName } from '../artificer.js';
import { resources } from '../play.js';
import { openRuleDialog, openSpellRules, renderClassRule, renderRuleBlocks, spellChoiceCard, spellReaction } from '../rule-dialog.js';
import { el } from '../utils.js';
import { levelupReference, levelupSubclass } from './levelup-reference.js';
import { SUBCLASS_PREVIEWS } from '../data/subclass_descriptions.js';
import { subclassVariants } from '../data/subclass-variants.js';
import { primalFormId, rangerForms } from '../companions.js';
import { openCompanionPicker } from '../companion-view.js';

const beforeSpells = new Set(['pact', 'genie_kind', 'fighting_style']);
const catalogChoices = new Set(['pact', 'invocation', 'invocation_replace_from', 'invocation_replace_to', 'fighting_style', 'metamagic']);
const chainNote = '«Поиск фамильяра» добавится автоматически. Фамильяра можно призвать ритуалом. Заклинание не занимает место в лимите известных заклинаний.';
const grantLabels = {
  armor: 'Доспехи', weapon: 'Оружие', language: 'Язык', tool: 'Инструменты', skill: 'Навык',
  expertise: 'Компетентность', save: 'Владение спасброском',
};
const cleanName = name => name.length && name === name.toUpperCase() && /[А-ЯЁ]/u.test(name)
  ? name[0] + name.slice(1).toLowerCase() : name;
const signed = value => value < 0 ? '−' + -value : '+' + value;
const labelChoice = value => value.includes('::') ? value.split('::')[1] : ABIL_NAME[value] || cleanName(value);
const button = (label, action, attrs = {}) =>
  el('button', { type: 'button', class: 'hs-upgrade-option', ...attrs, onClick: action }, label);
const summaryList = lines => el('ul', { class: 'hs-upgrade-list' }, lines.map(text => el('li', {}, text)));

function selectField(label, options, value, change, id, empty = 'Выберите вариант') {
  const select = el('select', { id, onChange: event => change(event.target.value) },
    empty ? el('option', { value: '' }, empty) : null,
    options.map(([key, text]) => el('option', { value: key }, text)));
  select.value = value ?? '';
  return el('label', { class: 'hs-field' }, el('span', {}, label), select);
}

function spellBadges(spell) {
  return [
    spell.ritual ? el('span', { class: 'spl-badge spl-badge--ritual' }, '🕯 Ритуал') : null,
    spell.concentration ? el('span', { class: 'spl-badge' }, 'Концентрация') : null,
    (spell.sourceAbbr || []).map(source => el('span', { class: 'spl-src' }, source)),
  ].flat().filter(Boolean);
}

function paintReference(target, reference) {
  const blocks = reference.blocks?.length ? reference.blocks : (reference.paragraphs || []).map(p => ({ p }));
  target.replaceChildren(
    el('h3', {}, reference.title),
    ...(renderClassRule(reference.key, blocks) || renderRuleBlocks(blocks)),
    reference.source ? el('p', { class: 'cls-rules-src' }, 'Источник · ' + reference.source) : '',
  );
}

export function openLevelUp(record, onSave) {
  const old = levelOf(record), next = old + 1, cid = record.classId, die = HIT_DICE[cid];
  if (!die || next > 20) return;

  const originalFocus = document.activeElement;
  const subclasses = subclassChoices(record);
  const previewKey = record._wizardState?.mecSubclassPreview;
  const preferredSubclass = SUBCLASS_PREVIEWS[previewKey]?.subclass || previewKey;
  const opts = { method: 'average', advancement: 'milestone', spells: {}, extras: {}, replaceSpell: {} };
  const choicePreviews = new Map();
  if (subclasses.includes(preferredSubclass)) opts.subclass = preferredSubclass;
  const asi = { scores: { mode: 'scores', increases: {} }, feat: { mode: 'feat', feat: '', ability: '', choices: {} } };
  if (asiAt(cid, next)) opts.asi = asi.scores;

  let current = 'overview', referenceKey = 'hp', query = '', school = '', saving = false;
  const manual = { name: '', description: '' };
  const dialog = el('dialog', { class: 'hs-level-dialog', 'aria-labelledby': 'hs-level-title' });
  const title = el('h2', { id: 'hs-level-title' }, classNameFor(cid) + ' · уровень ' + old + ' → ' + next);
  const nav = el('ol', { class: 'hs-upgrade-nav', 'aria-label': 'Шаги повышения' });
  const stage = el('section', { class: 'hs-upgrade-stage' });
  const error = el('p', { role: 'alert', class: 'hs-danger hs-upgrade-error' });
  const actions = el('footer', { class: 'hs-upgrade-actions' });
  const form = el('form', {},
    el('header', { class: 'hs-upgrade-head' }, title, el('p', {}, 'Повышение по вехам · фиксированные хиты')),
    nav, stage, actions);
  dialog.append(form);

  const subclass = () => opts.subclass || record.labels?.subclass;
  // Правила повышения читают выбранную версию до записи подкласса в персонажа.
  const rec = () => opts.subclassVariant ? { ...record, subclassVariant: opts.subclassVariant } : record;
  const choices = () => extraChoices(rec(), subclass(), opts.extras, opts.spells, opts.replaceSpell);
  const spells = () => spellChoices(rec(), subclass(), opts.extras);
  const replace = () => replacementChoices(rec(), subclass(), opts.replaceSpell.from, opts.extras);
  const isBeast = () => cid === 'ranger' && next === 3 && opts.subclass === 'Повелитель зверей';
  const choiceStages = () => choices().filter(group => group.id !== 'ranger_primal_companion');
  const steps = () => {
    const groups = choiceStages();
    return [
      ['overview', 'Что получаешь'],
      ...(subclasses.length ? [['subclass', 'Подкласс']] : []),
      ...(groups.some(g => beforeSpells.has(g.id)) ? [['early', 'Выборы класса']] : []),
      ...(spells().length || replace().from.length ? [['spells', 'Заклинания']] : []),
      ...(groups.some(g => !beforeSpells.has(g.id)) || opts.asi ? [['choices', 'Умения и черты']] : []),
      ['review', 'Итог'],
    ];
  };

  function normalizeChoices() {
    const from = opts.replaceSpell.from;
    if (from && !replace().from.some(spell => spell.id === from)) opts.replaceSpell = {};
    if (opts.replaceSpell.to && !replace().to.some(spell => spell.id === opts.replaceSpell.to)) delete opts.replaceSpell.to;
    const groups = spells();
    opts.spells = Object.fromEntries(groups.map(g => [g.id,
      (opts.spells[g.id] || []).filter(id => g.options.some(spell => spell.id === id)).slice(0, g.n)]));
    for (const [id, picks] of Object.entries(opts.extras)) {
      const group = choices().find(g => g.id === id);
      if (!group) delete opts.extras[id];
      else opts.extras[id] = picks.slice(0, group.n).map(v => group.options.includes(v) ? v : '');
      if (!opts.extras[id]?.some(Boolean)) delete opts.extras[id];
    }
  }

  function go(id) {
    current = id;
    draw();
    stage.scrollTop = 0;
    stage.querySelector('h3')?.focus({ preventScroll: true });
  }

  function heading(text) {
    stage.append(el('h3', { tabindex: '-1' }, text));
  }

  function drawOverview() {
    heading('Что получаешь');
    const chosen = subclass();
    const hp = previewFixedHitPoints(record);
    const oldMax = record.hp?.max ?? 1;
    const hpChange = 'Хиты · ' + oldMax + ' → ' + hp.max + ' (' + signed(hp.increase) + ')';
    const oldProficiency = proficiencyAt(old), newProficiency = proficiencyAt(next);
    const slotLabel = slots => slots.flatMap((count, i) => count ? [(i + 1) + ' круг ×' + count] : []).join(' · ') || '—';
    const between = (label, a, b) => label + ' · ' + a + ' → ' + b;
    const beforeSlots = slotLabel(spellSlotsAt(cid, old, record.labels?.subclass));
    const afterSlots = slotLabel(spellSlotsAt(cid, next, chosen));
    const projected = level => ({ ...structuredClone(record), level, levels: Array.from({ length: level }, (_, i) =>
      record.levels?.[i] || {}) });
    const future = projected(next);
    future.labels = { ...future.labels, subclass: chosen };
    const pastPrep = prepareLimit(record);
    const newPrep = prepareLimit(future);
    const previousResources = new Map(resources(projected(old)).map(r => [r.id, r]));
    const classResources = resources(future).filter(r => {
      const previous = previousResources.get(r.id);
      return previous?.max !== r.max || previous?.rest !== r.rest;
    });
    const resourceLabel = resource => {
      if (!resource) return '—';
      const rest = { short: 'короткий или продолжительный отдых', long: 'продолжительный отдых',
        longOrSlot: 'продолжительный отдых или ячейка' }[resource.rest];
      return [Number.isFinite(resource.max) ? resource.max : 'без ограничений', rest].filter(Boolean).join(' · ');
    };
    const deltas = [
      'Кости хитов · +1к' + die,
      oldProficiency !== newProficiency && between('Бонус мастерства', signed(oldProficiency), signed(newProficiency)),
      beforeSlots !== afterSlots && between('Ячейки заклинаний', beforeSlots, afterSlots),
      pastPrep !== newPrep && between('Можно подготовить заклинаний', pastPrep, newPrep),
      ...PROG_COLS[cid].filter(name => !['Ячейки заклинаний', 'Уровень ячеек'].includes(name) &&
          !classResources.some(resource => resource.name === name))
        .map(name => [name, progressionValue(cid, name, old), progressionValue(cid, name, next)])
        .filter(([, a, b]) => a !== b).map(([name, a, b]) => between(name, a, b)),
      ...classResources.map(r => between(r.name, resourceLabel(previousResources.get(r.id)), resourceLabel(r))),
    ].filter(Boolean);
    const features = [...new Set(newFeatures(rec(), chosen))].filter(name =>
      !/^увеличение характеристик$/i.test(name) &&
      !/^умени[ея] (?:подкласса|круга|домена|архетипа|специальности)/i.test(name));
    const gains = previewLevelGrants(record, chosen);
    const fixedSpells = [...new Set(gains.filter(g => g.pool === 'spell').map(g => g.value))].map(getSpellById).filter(Boolean);
    const otherGrants = gains.flatMap(g => g.pool === 'spell' ? [] : [(grantLabels[g.pool] || 'Умение') + ' · ' + g.value]);
    const reference = el('article', { class: 'hs-upgrade-reference', 'aria-live': 'polite' });
    const refs = new Map([
      ['hp', () => paintReference(reference, {
        title: 'Как растут хиты',
        paragraphs: [
          'к' + die + ' даёт фиксированные ' + hp.value + ' хита. Модификатор Телосложения ' + signed(hp.con) +
            (hp.bonus ? '. Дополнительные хиты за уровень ' + signed(hp.bonus) : '') +
            '. За новый уровень ' + signed(hp.atLevel) + ', с учётом минимума одного хита.',
          ...(hp.retro ? ['Пересчёт предыдущих уровней ' + signed(hp.retro) + ' хитов.'] : []),
          ...(opts.asi ? ['Если выбор характеристики или черты изменит хиты, точное значение появится в итоге.'] : []),
        ],
      })],
      ...features.map(name => [name, () => {
        const rule = levelupReference(rec(), name, chosen);
        if (!rule.blocks?.length) rule.paragraphs = ['Описание этого умения ищите в таблице развития класса или подкласса.'];
        paintReference(reference, rule);
      }]),
    ]);
    if (!refs.has(referenceKey)) referenceKey = 'hp';
    const list = [...refs.keys()].map(id => button(id === 'hp' ? hpChange : cleanName(id), event => {
      referenceKey = id;
      list.forEach(item => item.setAttribute('aria-pressed', String(item === event.currentTarget)));
      refs.get(id)();
    }, { 'aria-pressed': String(id === referenceKey) }));
    refs.get(referenceKey)();
    stage.append(el('div', { class: 'hs-upgrade-overview' },
      el('section', { class: 'hs-upgrade-gains' },
        el('h4', {}, 'На ' + next + '-м уровне'),
        ...list, deltas.length ? summaryList(deltas) : null,
        otherGrants.length ? summaryList(otherGrants) : null,
        ...(fixedSpells.length ? [el('h4', {}, 'Автоматические заклинания'),
          el('div', { class: 'hs-upgrade-inline' }, fixedSpells.map(spell =>
            button(spell.name, event => openSpellRules(spell, event.currentTarget), { 'aria-haspopup': 'dialog' })))] : []),
        subclasses.length ? el('p', { class: 'hs-muted' }, 'Умения подкласса покажем на следующем шаге.') : null,
        opts.asi ? el('p', {}, 'Можно улучшить характеристики или взять черту.') : null),
      reference));
  }

  function drawSubclass() {
    heading('Подкласс');
    const picked = opts.subclass;
    const variants = subclassVariants(picked);
    let reference = el('p', { class: 'hs-muted' }, 'Выберите подкласс, чтобы увидеть его умения сейчас и на следующих уровнях.');
    if (picked) {
      const detail = levelupSubclass(rec(), picked);
      const sourcePick = variants.length ? el('div', { class: 'hs-upgrade-inline', role: 'group', 'aria-label': 'Источник подкласса' },
        ...variants.map(({ id: v, label }) =>
          button(label, () => {
            if (opts.subclassVariant !== v) {
              delete opts.rangerCompanion;
              delete opts.extras.ranger_primal_companion;
            }
            opts.subclassVariant = v;
            normalizeChoices();
            draw('hs-subclass-source-' + v);
          }, { 'aria-pressed': String(opts.subclassVariant === v), id: 'hs-subclass-source-' + v }))) : null;
      let companion = null;
      if (isBeast() && opts.subclassVariant) {
        const primal = opts.subclassVariant === 'tce';
        const forms = rangerForms(opts.subclassVariant);
        const selectedId = primal ? primalFormId(opts.extras.ranger_primal_companion?.[0]) : opts.rangerCompanion;
        const selected = forms.find(form => form.id === selectedId);
        const pick = (form, opener) => openCompanionPicker({ record: { ...rec(), level: next, levels: [...(record.levels || []), { level: next }] },
          kind: 'ranger', forms, opener, selectedId: form?.id || selectedId, onSelect: chosen => {
            if (primal) opts.extras.ranger_primal_companion = [chosen.grant];
            else opts.rangerCompanion = chosen.id;
            draw('hs-companion-picker');
          } });
        companion = el('section', { class: 'hs-card', 'data-testid': 'levelup-companion' },
          el('h5', {}, primal ? 'Первичный спутник' : 'Спутник следопыта'),
          el('p', {}, selected ? `Выбран: ${selected.name}` : 'Выберите существо. Его карточка появится на листе.'),
          el('div', { class: 'hs-upgrade-inline' }, ...(primal ? forms.map(form => button(form.name, event => pick(form, event.currentTarget),
            { 'aria-pressed': String(selectedId === form.id) })) : [button('Выбрать зверя', event => pick(null, event.currentTarget), { id: 'hs-companion-picker' })])));
      }
      reference = el('div', { class: 'hs-upgrade-subclasses' },
        el('h4', {}, picked), sourcePick, el('p', {}, detail.description),
        detail.source ? el('p', { class: 'cls-rules-src' }, 'Источник · ' + detail.source) : null,
        companion,
        detail.levels.filter(row => row.level >= next).map(({ level, names }) =>
          el('details', { class: 'hs-details', ...(level === next ? { open: '' } : {}) },
            el('summary', {}, level === next ? 'На этом уровне · ' + level : 'Уровень ' + level),
            names.map(name => el('details', { class: 'cls-reference-entry' },
              el('summary', {}, name), ...renderRuleBlocks(levelupReference(rec(), name, picked).blocks))))));
    }
    stage.append(el('div', { class: 'hs-upgrade-overview' },
      el('div', { class: 'hs-upgrade-gains' }, subclasses.map((name, i) =>
        button(name, () => {
          if (picked !== name) {
            delete opts.subclassVariant;
            delete opts.rangerCompanion;
            delete opts.extras.ranger_primal_companion;
          }
          opts.subclass = name;
          normalizeChoices();
          draw('hs-subclass-' + i);
        }, { 'aria-pressed': String(picked === name), id: 'hs-subclass-' + i }))),
      el('article', { class: 'hs-upgrade-reference' }, reference)));
  }

  function choiceReference(group, value) {
    const catalog = group.id === 'metamagic' ? METAMAGIC : group.id.includes('invocation') ? INVOCATIONS : [];
    const detail = catalog.find(entry => entry.name === value);
    const infusion = group.artificer ? infusionByName(value) : null;
    const rule = levelupReference(rec(), value, subclass());
    const groupRule = rule.blocks?.length ? rule : levelupReference(rec(), group.title, subclass());
    return detail ? {
      title: cleanName(value), paragraphs: [detail.prerequisite, ...detail.text].filter(Boolean), source: detail.source,
    } : infusion ? {
      title: infusion.name,
      paragraphs: [infusion.min + '-й уровень изобретателя. ' + (infusion.attune ? 'Требуется настройка.' : 'Настройка не нужна.'),
        'Варианты предметов и ограничения перечислены в правиле «Инфузирование предмета».'],
      blocks: levelupReference(rec(), 'Инфузирование предмета', subclass()).blocks,
    } : groupRule.blocks?.length ? groupRule : null;
  }

  function drawGroup(group, values, update, showDetails) {
    const chosen = values[group.id] || [];
    if (showDetails && catalogChoices.has(group.id)) {
      const picked = chosen.filter(Boolean);
      const options = group.options.filter(Boolean);
      const lastPreview = choicePreviews.get(group.id);
      const active = options.includes(lastPreview) ? lastPreview : picked[0] || options[0];
      const info = el('article', { class: 'hs-upgrade-reference hs-upgrade-choice-preview' });
      const selected = picked.includes(active);
      const saveId = 'hs-choice-save-' + group.id;
      const optionId = index => 'hs-choice-preview-' + group.id + '-' + index;
      const reference = active && choiceReference(group, active);
      if (reference) paintReference(info, reference);
      else if (active) info.append(el('h3', {}, labelChoice(active)));
      else info.append(el('p', { class: 'hs-muted' }, 'Доступных вариантов нет.'));
      if (active && group.id === 'pact' && active === 'Договор цепи')
        info.querySelector('h3')?.after(el('p', { class: 'hs-upgrade-chain-note' }, chainNote));
      if (active) info.append(button(selected ? 'Убрать из выбора' : group.n === 1 ? 'Выбрать' : 'Добавить к выбору', () => {
        values[group.id] = selected ? picked.filter(value => value !== active) : group.n === 1 ? [active] : [...picked, active];
        update(optionId(options.indexOf(active)));
      }, { id: saveId, class: 'btn btn-primary', ...(!selected && group.n > 1 && picked.length >= group.n ? { disabled: true } : {}) }));
      return el('section', { class: 'hs-upgrade-choice' },
        el('div', { class: 'hs-upgrade-catalog-heading' },
          el('h4', {}, group.title + (group.optional ? ' · необязательно' : '')),
          el('span', { class: 'hs-muted' }, picked.length + ' / ' + group.n)),
        el('div', { class: 'hs-upgrade-catalog' },
          el('div', { class: 'hs-upgrade-catalog-list', 'aria-label': group.title }, options.map((value, index) =>
            button(labelChoice(value) + (picked.includes(value) ? ' ✓' : ''), () => {
              choicePreviews.set(group.id, value);
              update(optionId(index));
            }, { id: optionId(index), 'aria-pressed': String(active === value) }))),
          info));
    }
    return el('section', { class: 'hs-upgrade-choice' },
      el('h4', {}, group.title + (group.optional ? ' · необязательно' : '')),
      Array.from({ length: group.n }, (_, i) => {
        const id = 'hs-choice-' + group.id + '-' + i;
        const options = group.options.filter(value => !chosen.some((other, index) => index !== i && other === value) &&
          !(group.id === 'artificer_replace_from' && value === 'Не заменять'));
        const reference = chosen[i] && showDetails ? choiceReference(group, chosen[i]) : null;
        return el('div', { class: 'hs-upgrade-field-row' },
          selectField(group.n === 1 ? group.title : 'Выбор ' + (i + 1) + ' из ' + group.n,
            options.map(value => [value, labelChoice(value)]), chosen[i], value => {
              values[group.id] ||= [];
              values[group.id][i] = value;
              update(id);
            }, id, group.optional ? 'Пропустить' : 'Выберите вариант'),
          reference ? el('button', {
            type: 'button', class: 'btn btn-ghost btn-sm', 'aria-haspopup': 'dialog',
            onClick: event => paintReference(openRuleDialog(reference.title, event.currentTarget).body, reference),
          }, 'Подробнее') : null);
      }));
  }

  function drawAsi() {
    const mode = opts.asi.mode;
    const box = el('section', { class: 'hs-upgrade-choice' },
      el('h4', {}, 'Увеличение характеристик или черта'),
      selectField('Награда за уровень', [['scores', 'Распределить +2 к характеристикам'], ['feat', 'Получить черту']],
        mode, value => { opts.asi = asi[value]; draw('hs-asi'); }, 'hs-asi', null));
    if (mode === 'scores') {
      const total = Object.values(asi.scores.increases).reduce((a, b) => a + b, 0);
      box.append(el('p', { class: 'hs-muted' }, 'Распределено ' + total + ' из 2. Предел характеристики 20.'),
        el('div', { class: 'hs-upgrade-abilities' }, ABIL.map(key => {
          const base = record.stats?.[key] ?? 10, value = asi.scores.increases[key] || 0;
          const options = [0, 1, 2].filter(amount => amount <= Math.max(value, 2 - total + value) && (amount === 0 || base + amount <= 20));
          return selectField(ABIL_NAME[key] + ' · ' + base + (value ? ' → ' + (base + value) : ''),
            options.map(amount => [amount, amount ? '+' + amount : 'Без изменений']), value, amount => {
              asi.scores.increases[key] = Number(amount);
              draw('hs-asi-' + key);
            }, 'hs-asi-' + key, null);
        })));
    } else {
      const feats = featChoices(record), feat = feats.find(entry => entry.id === asi.feat.feat);
      box.append(selectField('Черта', feats.map(entry => [entry.id, entry.name]), feat?.id, value => {
        Object.assign(asi.feat, { feat: value, ability: '', choices: {} });
        draw('hs-feat');
      }, 'hs-feat'));
      if (feat) {
        box.append(el('details', { class: 'hs-details' }, el('summary', {}, 'Описание черты'),
          feat.prerequisite ? el('p', {}, 'Требование · ' + feat.prerequisite) : null,
          (feat.text || []).map(text => el('p', { class: 'cls-rules-p' }, text))));
        const ability = FEAT_MECH[feat.id]?.asi?.choice;
        if (ability) box.append(selectField('Характеристика +1', ability.map(key => [key, ABIL_NAME[key]]),
          asi.feat.ability, value => { asi.feat.ability = value; }, 'hs-feat-ability'));
        for (const group of featNestedChoices(record, feat.id))
          box.append(drawGroup(group, asi.feat.choices, draw, false));
        if (['magic-initiate', 'ritual-caster', 'spell-sniper'].includes(feat.id))
          box.append(el('p', { class: 'hs-muted' }, 'Заклинания этой черты согласуйте с мастером. Выбор можно записать как ручное умение на шаге «Итог».'));
      }
    }
    return box;
  }

  function drawChoices(early) {
    heading(early ? 'Выборы класса' : 'Умения и черты');
    const groups = choiceStages().filter(g => beforeSpells.has(g.id) === early);
    stage.append(...groups.map(group => drawGroup(group, opts.extras, id => {
      normalizeChoices();
      draw(id);
    }, true)));
    if (!early && opts.asi) stage.append(drawAsi());
  }

  function drawSpells() {
    heading('Заклинания');
    if (opts.extras.pact?.[0] === 'Договор цепи')
      stage.append(el('p', { class: 'hs-upgrade-chain-note' }, chainNote));
    const groups = spells();
    const replacements = replace();
    const search = el('input', { type: 'search', placeholder: 'Название заклинания', 'aria-label': 'Поиск по названию',
      onInput: event => { query = event.target.value; paintCards(); } });
    search.value = query;
    const schools = [...new Set([...groups.flatMap(g => g.options), ...replacements.to].map(s => s.school).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'ru'));
    if (!schools.includes(school)) school = '';
    const cards = el('div', { class: 'hs-upgrade-spells' });
    stage.append(el('div', { class: 'hs-upgrade-filters' },
      el('label', { class: 'hs-field' }, el('span', {}, 'Поиск'), search),
      selectField('Школа', schools.map(name => [name, name]), school, value => { school = value; paintCards(); },
        'hs-spell-school', 'Все школы')), cards);
    const matches = spell => {
      const term = query.trim().toLocaleLowerCase('ru').replace(/ё/g, 'е');
      return (!school || school === spell.school) &&
        [spell.name, spell.nameEn].some(name => (name || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').includes(term));
    };
    function groupCards(group, picked, toggle, blocked) {
      const shown = group.options.filter(spell => matches(spell) || picked.includes(spell.id));
      return el('section', { class: 'spl-group' },
        el('div', { class: 'spl-group-hd' }, el('h4', { class: 'spl-group-title' }, group.title),
          el('span', { class: 'spl-count' + (picked.length === group.n ? ' is-done' : '') }, picked.length + ' / ' + group.n)),
        shown.length ? el('div', { class: 'spl-grid' }, shown.map(spell => {
          const selected = picked.includes(spell.id);
          const card = spellChoiceCard(spell, {
            selected, disabled: !selected && (picked.length >= group.n || blocked(spell.id)),
            badges: spellBadges(spell),
            params: [el('div', { class: 'spl-params' }, [
              spell.level ? 'Круг ' + spell.level : 'Заговор', spellReaction(spell)?.[1] || spell.castingTime,
              spell.range, spell.duration,
            ].filter(Boolean).join(' · '))],
            onToggle: () => { toggle(spell.id); paintCards(); document.getElementById(card.id)?.focus({ preventScroll: true }); },
          });
          card.id = 'hs-spell-' + group.id + '-' + spell.id;
          card.tabIndex = card.hasAttribute('role') ? 0 : -1;
          return card;
        })) : el('p', { class: 'mech-spell-empty' }, 'Нет подходящих заклинаний.'));
    }

    function paintCards() {
      const otherNew = id => Object.entries(opts.spells).flatMap(([key, list]) => key === id ? [] : list);
      cards.replaceChildren(...groups.map(group => groupCards(group, opts.spells[group.id] || [], id => {
        const picks = opts.spells[group.id] || [];
        opts.spells[group.id] = picks.includes(id) ? picks.filter(value => value !== id) : [...picks, id];
        normalizeChoices();
      }, id => otherNew(group.id).includes(id) || opts.replaceSpell.to === id)));
      if (replacements.from.length) cards.append(el('section', { class: 'hs-upgrade-choice' },
        el('h4', {}, 'Замена заклинания · необязательно'),
        selectField('Какое заклинание заменить', replacements.from.map(spell => [spell.id, spell.name]),
          opts.replaceSpell.from, value => {
            opts.replaceSpell = value ? { from: Number(value) } : {};
            normalizeChoices();
            draw('hs-spell-from');
          }, 'hs-spell-from', 'Без замены'),
        opts.replaceSpell.from ? groupCards({ id: 'replacement', title: 'Новое заклинание взамен', n: 1, options: replacements.to },
          opts.replaceSpell.to ? [opts.replaceSpell.to] : [], id => {
            if (opts.replaceSpell.to === id) delete opts.replaceSpell.to;
            else opts.replaceSpell.to = id;
            normalizeChoices();
          }, id => otherNew('replacement').includes(id)) : null));
    }
    paintCards();
  }

  function project() {
    return applyLevelUp(record, opts);
  }

  function drawReview() {
    heading('Итог повышения');
    try {
      const result = project();
      const names = result.levels.at(-1).grants.map(index => result.grants[index]).filter(Boolean)
        .map(g => g.pool === 'spell' ? getSpellById(Number(g.value))?.name :
          g.pool === 'feat' ? featChoices(record).find(entry => entry.id === g.value)?.name : String(g.value));
      const increases = ABIL.filter(key => record.stats?.[key] !== result.stats[key])
        .map(key => ABIL_NAME[key] + ' · ' + (record.stats?.[key] ?? 10) + ' → ' + result.stats[key]);
      const oldSpell = getSpellById(opts.replaceSpell.from), newSpell = getSpellById(opts.replaceSpell.to);
      const replacements = [
        ['artificer_replace', 'Инфузия'],
        ['invocation_replace', 'Воззвание'],
      ].flatMap(([key, title]) => {
        const from = opts.extras[key + '_from']?.[0], to = opts.extras[key + '_to']?.[0];
        return from && to ? [title + ' · ' + cleanName(from) + ' → ' + cleanName(to)] : [];
      });
      stage.append(summaryList([
        'Максимум хитов · ' + (record.hp?.max ?? 1) + ' → ' + result.hp.max,
        ...(opts.subclass ? ['Подкласс · ' + opts.subclass + (opts.subclassVariant ? ' · ' + levelupSubclass(rec(), opts.subclass).source : '')] : []),
        ...increases, ...new Set(names.filter(Boolean).map(cleanName)),
        ...replacements,
        ...(oldSpell && newSpell ? ['Замена · ' + oldSpell.name + ' → ' + newSpell.name] : []),
      ]));
    } catch (issue) {
      error.textContent = issue.message;
    }
    const manualField = (label, key, tag) => {
      const control = el(tag, { maxlength: key === 'name' ? 120 : 4000,
        onInput: event => { manual[key] = event.target.value; } });
      control.value = manual[key];
      return el('label', { class: 'hs-field' }, el('span', {}, label), control);
    };
    stage.append(el('details', { class: 'hs-details', ...(manual.name || manual.description ? { open: '' } : {}) },
      el('summary', {}, 'Добавить ручное умение'),
      el('p', { class: 'hs-muted' }, 'Запишите особенность, которую дал мастер. Она появится в умениях игрового листа.'),
      manualField('Название', 'name', 'input'), manualField('Описание', 'description', 'textarea')));
  }

  function draw(focusId) {
    const scroll = stage.scrollTop;
    const route = steps(), index = route.findIndex(([id]) => id === current);
    const label = route[index][1];
    nav.replaceChildren(...route.map(([id, name], i) => el('li', {},
      i < index ? button(name, () => go(id)) : el('span', { class: 'hs-upgrade-step',
        ...(i === index ? { 'aria-current': 'step' } : {}) }, name))));
    stage.replaceChildren();
    error.textContent = '';
    ({
      overview: drawOverview, subclass: drawSubclass, early: () => drawChoices(true), spells: drawSpells,
      choices: () => drawChoices(false), review: drawReview,
    })[current]();
    stage.setAttribute('aria-label', label);
    actions.replaceChildren(error, button('Отмена', () => dialog.close()),
      index > 0 ? button('Назад', () => go(route[index - 1][0])) : '',
      el('button', { type: 'submit', class: 'btn btn-primary' }, current === 'review' ? 'Повысить уровень' : 'Далее'));
    stage.scrollTop = scroll;
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  }

  function stepError() {
    if (current === 'subclass' && !opts.subclass) return 'Выберите подкласс.';
    if (current === 'subclass' && subclassVariants(opts.subclass).length && !opts.subclassVariant)
      return 'Выберите источник умений.';
    if (current === 'subclass' && isBeast() && !(opts.subclassVariant === 'tce' ? opts.extras.ranger_primal_companion?.[0] : opts.rangerCompanion))
      return 'Выберите спутника следопыта.';
    if (current === 'spells') {
      const missing = spells().find(group => (opts.spells[group.id]?.length || 0) !== group.n);
      if (missing) return 'Заполните выбор: ' + missing.title;
      if (opts.replaceSpell.from && !opts.replaceSpell.to) return 'Выберите новое заклинание или отключите замену.';
    }
    if (current === 'early' || current === 'choices') {
      const missing = choiceStages().filter(g => beforeSpells.has(g.id) === (current === 'early')).find(group => {
        const picked = (opts.extras[group.id] || []).filter(Boolean);
        return (picked.length > 0 || !group.optional) && picked.length !== group.n;
      });
      if (missing) return 'Заполните выбор: ' + missing.title;
      if (current === 'choices' && opts.asi?.mode === 'scores' &&
          Object.values(opts.asi.increases).reduce((a, b) => a + b, 0) !== 2) return 'Распределите два очка характеристик.';
      if (current === 'choices' && opts.asi?.mode === 'feat' && !opts.asi.feat) return 'Выберите черту.';
    }
    return '';
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving) return;
    if (current !== 'review') {
      error.textContent = stepError();
      if (error.textContent) return;
      const route = steps();
      go(route[route.findIndex(([id]) => id === current) + 1][0]);
      return;
    }
    try {
      const result = project();
      const name = manual.name.trim(), description = manual.description.trim();
      if (!name && description) throw Error('Введите название ручного умения.');
      if (name) {
        const before = result.play.manualFeatures;
        result.play.manualFeatures = [...(Array.isArray(before) ? before : []), { name, description }];
      }
      saving = true;
      actions.querySelectorAll('button').forEach(button => { button.disabled = true; });
      await onSave(result);
      dialog.close();
    } catch (issue) {
      error.textContent = issue.message;
    } finally {
      saving = false;
      actions.querySelectorAll('button').forEach(button => { button.disabled = false; });
    }
  });
  form.addEventListener('click', event => { if (saving) event.preventDefault(); }, { capture: true });
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    originalFocus?.focus({ preventScroll: true });
  }, { once: true });
  draw();
  document.body.append(dialog);
  dialog.showModal();
  stage.querySelector('h3')?.focus({ preventScroll: true });
  return dialog;
}
