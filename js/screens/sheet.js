import { expansionRaceEdition } from '../data/race-expansion.js';
import { DB } from '../db.js';
import { updateGame, exportPayload } from '../games.js';
import { el, toast, downloadBlob, heroExportFilename } from '../utils.js';
import { legacyView, characterLevel, makeAssembledItem, assembledDisplayName } from '../character.js';
import { deriveCharacter, classLabel, raceLabel } from '../derive.js';
import { ITEMS, INVENTORY_CATALOG, itemById, entryName, itemStats, ITEM_GROUPS, fmtWeight, totalWeight, carryCapacity, setEquipped, gpToCoins, spendCoins, resolveInventoryItem } from '../equipment.js';
import { CATALOG_ITEMS } from '../data/catalog-items.js';
import { showCompendiumEntry } from './compendium.js';
import { SPELLS, getSpellById } from '../data/spells.js';
import { spellDisplay } from '../spell-display.js';
import { openRuleDialog, openSpellRules } from '../rule-dialog.js';
import { CLASS_FEATURES, featureName, isOptionalFeature } from '../data/class_features.js';
import { CLASS_FEATURE_DESCRIPTIONS } from '../data/class_feature_descriptions.js';
import { SUBCLASS_FEATURES } from '../data/subclass_features.js';
import { SUBCLASS_LVL1_FEATURES } from '../data/subclass_lvl1_features.js';
import { RACE_TRAITS } from '../data/race_traits.js';
import { FEATS } from '../data/feats.js';
import { BG_FEATURES } from '../data/background_features.js';
import { REST_LABEL } from '../data/feature_resources.js';
import * as P from '../play.js';
import { prepareLimit } from '../levelup.js';
import { openLevelUp } from './levelup.js';
import {artificerPanel} from './artificer-panel.js';
import {infusionSpellAttackBonus,activeInfusions} from '../artificer.js';
import {validHexWeapon,selectedHexWeapon,hybridAbilityCheckBonus,isTceBeast} from '../hybrid-fixes.js';
import {subclassFeatureText,subclassVariants} from '../data/subclass-variants.js';
import { FIND_FAMILIAR, hasChainPact, familiarForms, hasRangerCompanion, rangerForms, rangerVariant,
  companionState, companionStats, selectCompanion, changeCompanionHp } from '../companions.js';
import { openCompanionPicker, companionStatBlock, companionHpControls, combatMetrics } from '../companion-view.js';
const stats={str:'Сила',dex:'Ловкость',con:'Телосложение',int:'Интеллект',wis:'Мудрость',cha:'Харизма'};
const short={str:'СИЛ',dex:'ЛОВ',con:'ТЕЛ',int:'ИНТ',wis:'МДР',cha:'ХАР'};
const skills={'Атлетика':'str','Акробатика':'dex','Ловкость рук':'dex','Скрытность':'dex','История':'int','Магия':'int','Природа':'int','Расследование':'int','Религия':'int','Восприятие':'wis','Выживание':'wis','Медицина':'wis','Проницательность':'wis','Уход за животными':'wis','Выступление':'cha','Запугивание':'cha','Обман':'cha','Убеждение':'cha'};
const saves={bard:['dex','cha'],barbarian:['str','con'],fighter:['str','con'],wizard:['int','wis'],druid:['int','wis'],cleric:['wis','cha'],artificer:['con','int'],warlock:['wis','cha'],monk:['str','dex'],paladin:['wis','cha'],rogue:['dex','int'],ranger:['str','dex'],sorcerer:['con','cha']};
const E=(tag,cls,...children)=>el(tag,{class:cls},...children);
const b=(label,fn,cls='hs-btn',attrs={})=>el('button',{class:cls,type:'button',onClick:fn,...attrs},label);
const num=(label,value,min=0,max=999999)=>el('input',{type:'number',min,max,value,'aria-label':label,class:'hs-input'});
const txt=(label,value='')=>el('input',{type:'text',value,placeholder:label,'aria-label':label,class:'hs-input'});
const field=(label,node)=>E('label','hs-field',E('span','hs-muted',label),node);
const row=(...children)=>E('div','hs-row',...children);
const card=(title,...children)=>E('section','hs-card',E('h2','hs-card-title',title),...children);
const details=(title,...children)=>el('details',{class:'hs-details'},el('summary',{},title),...children);
const select=(label,options,value)=>{const node=el('select',{'aria-label':label,class:'hs-input'},...options.map(([val,lab])=>el('option',{value:val},lab)));node.value=value;return node;};
const count=(x,max)=>Math.min(max,Math.max(0,Math.floor(Number(x)||0)));

// ─── Шаблоны magic-предметов (compendium/items.json, сессия 4): выбор базы/типа урона при добавлении ───
const catalogNameOf=originalName=>CATALOG_ITEMS.find(it=>it.originalName===originalName)?.name||originalName;
const originalByNameEn=new Map();
for(const it of CATALOG_ITEMS)if(it.nameEn&&it.originalName&&!originalByNameEn.has(it.nameEn))originalByNameEn.set(it.nameEn,it.originalName);
const TEMPLATES=CATALOG_ITEMS.filter(it=>it.isTemplate);
const templatesForBase=originalName=>TEMPLATES.filter(t=>(t.templateMeta?.allowedBaseOriginalNames||[]).includes(originalName));
/** Модальное окно шаблона: выбор базы/типа урона (mode), предпросмотр и правка имени, создание собранного экземпляра. */
function openTemplateDialog(template,opener,apply,preset={}){
  const { dialog, body } = openRuleDialog(template.name, opener);
  dialog.style.maxWidth = '32rem';
  const meta = template.templateMeta || {};
  const bases = (meta.mode === 'base_item' || meta.mode === 'base_item_and_damage_type') ? (meta.allowedBaseOriginalNames || []) : [];
  const types = (meta.mode === 'damage_type' || meta.mode === 'base_item_and_damage_type') ? (meta.damageTypes || []) : [];
  const baseSel = bases.length ? select('Базовый предмет', bases.map(bn => [bn, catalogNameOf(bn)]),
    preset.baseItemOriginalName && bases.includes(preset.baseItemOriginalName) ? preset.baseItemOriginalName : bases[0]) : null;
  const typeSel = types.length ? select('Тип урона', types.map(t => [t, t]),
    preset.damageType && types.includes(preset.damageType) ? preset.damageType : types[0]) : null;
  const nameInput = txt('Название');
  const qtyInput = num('Количество', Math.max(1, count(preset.qty || 1, 999)), 1, 999);
  const preview = () => { nameInput.value = assembledDisplayName({ templateOriginalName: template.originalName, baseItemOriginalName: baseSel?.value || null, choices: { damageType: typeSel?.value || null } }); };
  preview();
  baseSel?.addEventListener('change', preview);
  typeSel?.addEventListener('change', preview);
  const form = el('form', { class: 'hs-card' },
    ...(baseSel ? [field('Базовый предмет', baseSel)] : []),
    ...(typeSel ? [field('Тип урона', typeSel)] : []),
    field('Название', nameInput), field('Количество', qtyInput),
    el('small', 'hs-muted', 'Шаблон добавляется в сумку как собранный предмет; характеристики базового предмета применяются автоматически.'),
    el('button', { type: 'submit', class: 'hs-btn hs-primary' }, 'Добавить'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const entry = makeAssembledItem(template.originalName, {
      baseItemOriginalName: baseSel?.value || null,
      damageType: typeSel?.value || null,
      qty: Math.max(1, count(qtyInput.value, 999)),
      source: 'play',
    });
    const custom = nameInput.value.trim();
    if (custom && custom !== entry.displayName) { entry.displayName = custom; entry.name = custom; }
    apply(entry);
    dialog.close();
  });
  body.append(E('h2', 'cls-rules-title', template.name), form);
  (baseSel || typeSel || nameInput).focus();
}
/** Выбор шаблона для предмета: один шаблон — сразу диалог, несколько — список кнопок. */
function openTemplatePicker(templates, preset, opener, apply) {
  if (templates.length === 1) { openTemplateDialog(templates[0], opener, apply, preset); return; }
  const { dialog, body } = openRuleDialog('Применить шаблон', opener);
  dialog.style.maxWidth = '26rem';
  body.append(E('h2', 'cls-rules-title', 'Применить шаблон / зачаровать'),
    E('div', 'hs-card', ...templates.map(t => b(t.name, event => { dialog.close(); openTemplateDialog(t, opener, apply, preset); }))));
}
export async function renderSheet(container,router,{id}={}){
  document.querySelector('.create-header-id')?.remove();document.querySelector('.app-header')?.classList.remove('app-header--create');const a=document.getElementById('header-actions');if(a)a.innerHTML='';
  let record=await DB.get(id);if(!record){container.replaceChildren(card('Персонаж не найден',b('← К списку',()=>router.navigate('/'))));return;}
  let mobile='fight',actionTab = Object.keys(P.spellSlots(record)).length||['wizard','sorcerer','warlock','cleric','druid','bard'].includes(record.classId)?'magic':'weapons', defaultAction=['weapons','magic','companions'].includes(record.play?.defaultAction)?record.play.defaultAction:actionTab, overlay='',bagPinned=false,bagReturnFocus=null,undoRecord=null,overlayOpener=null,hpCompact=false,hpManual=false, lastRoll='',rollMode='normal',search='',spellSearch='',spellFilter='';let writeQueue=Promise.resolve(); actionTab=defaultAction; mobile=actionTab==='magic'?'magic':'fight';
  let revision=record._revision, sequence=0, dirty=false, problem=null;
  const sheetHash=location.hash;
  const status=el('div',{class:'hs-save-status',role:'status','aria-live':'polite'});
  const warn=event=>{if(dirty){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',warn);
  router.beforeEach(()=>{
    if(dirty && !window.confirm('В листе есть несохранённые изменения. Выйти и потерять черновик?')){
      history.replaceState(history.state,'',sheetHash);
      return false;
    }
    window.removeEventListener('beforeunload',warn);
    router.beforeEach(null);
    return true;
  });
  async function exportBranch(){
    try{
      await writeQueue.catch(()=>{});
      if(dirty&&!window.confirm('В файл попадёт только последняя запись в базе. Несохранённые изменения останутся на листе. Скачать?'))return;
      const blob=await DB.exportJSON(record._characterId,record.id);
      downloadBlob(blob, heroExportFilename(record.name, record._gameName ?? 'Игра'));
    }catch(e){toast(e.message,'error');}
  }
  async function exportDraft(){
    try {
      const base=await DB.get(record._characterId);
      const game=base.games.find(g=>g.id===record.id);
      updateGame(base,{...record,_revision:game.revision});
      base.games=[game];
      downloadBlob(new Blob([JSON.stringify(exportPayload([base]))],{type:'application/json'}),'hero-draft.json');
    } catch(e){toast(e.message,'error');}
  }
  function showStatus(){
    status.hidden = !problem;
    status.replaceChildren(document.createTextNode(problem?.message || (dirty ? 'Идёт запись…' : 'Сохранено')));
    if(problem?.name==='RevisionConflict') status.append(b('Скачать черновик',exportDraft),b('Открыть свежую версию',()=>location.reload()));
    else if(problem) status.append(b('Повторить запись',()=>save().catch(()=>{})));
  }
  function save(){
    const snap=structuredClone(record), ticket=++sequence;
    dirty=true;
    showStatus();
    writeQueue=writeQueue.catch(()=>{}).then(async()=>{
      try {
        snap._revision=revision;
        const saved=await DB.put(snap);
        revision=record._revision=saved._revision;
        if(sequence===ticket){dirty=false;problem=null;}
      } catch(e){
        problem=e.name==='RevisionConflict'?e:Error('Ошибка сохранения: '+e.message);
        throw e;
      } finally {showStatus();}
    });
    return writeQueue;
  }
  showStatus();
  const change=fn=>{undoRecord=structuredClone(record);fn(P.initPlay(record));save().catch(()=>{});render();};
  const undo=()=>{if(!undoRecord)return;record=undoRecord;defaultAction=record.play?.defaultAction||actionTab;undoRecord=null;save().catch(()=>{});render();};
  const desktop=()=>matchMedia('(min-width:901px)').matches;
  const focusButton=label=>{if(label)[...container.querySelectorAll('button')].find(x=>x.textContent===label&&x.offsetWidth&&!x.disabled)?.focus({preventScroll:true})};
  const bagVisible=()=>overlay==='bag'||bagPinned;
  const show=name=>{if(name==='bag'){bagReturnFocus=document.activeElement?.textContent;overlay='bag'}else{overlayOpener=document.activeElement?.textContent;overlay=name}render()};
  const closeBag=()=>{bagPinned=false;if(overlay==='bag')overlay='';render();focusButton(bagReturnFocus||'Сумка');bagReturnFocus=null};
  const hide=()=>{if(overlay==='bag'){closeBag();return}overlay=bagPinned?'bag':'';spellSearch='';render();focusButton(overlayOpener);overlayOpener=null};
  function addManualFeature(opener) {
    const { dialog, body } = openRuleDialog('Добавить умение', opener);
    dialog.style.maxWidth = '30rem';
    const title = el('input', { class: 'hs-input', type: 'text', maxlength: 120, required: '' });
    const description = el('textarea', { class: 'hs-input', rows: 4, maxlength: 4000, required: '' });
    const form = el('form', { class: 'hs-card' },
      field('Название', title), field('Описание', description),
      E('small', 'hs-muted', 'Умение появится на листе. Модификаторы и условия учитывайте вручную.'),
      el('button', { type: 'submit', class: 'hs-btn hs-primary' }, 'Сохранить умение'));
    form.addEventListener('submit', event => {
      event.preventDefault();
      const name = title.value.trim(), text = description.value.trim();
      if (!name || !text) { (name ? description : title).focus(); return; }
      change(play => {
        play.manualFeatures = [...(Array.isArray(play.manualFeatures) ? play.manualFeatures : []), { name, description: text }];
      });
      dialog.addEventListener('close', () => focusButton('Добавить умение'), { once: true });
      dialog.close();
    });
    body.append(E('h2', 'cls-rules-title', 'Добавить умение'), form);
    title.focus();
  }
  const startLevelUp=()=>{
    if(document.querySelector('.hs-level-dialog[open]')||characterLevel(record)>=20)return;
    const play=P.initPlay(record),fromProfile=overlay==='profile';
    if(fromProfile){overlay=bagPinned?'bag':'';render()}
    const dialog=openLevelUp(structuredClone({...record,xp:play.experience,advancement:'milestone'}), async next => {
      const updated = P.initPlay(next);
      updated.experience = next.xp ?? updated.experience;
      updated.advancement = next.advancement ?? updated.advancement;
      const commit = writeQueue.catch(() => {}).then(async () => {
        next._revision = revision;
        let saved;
        try {
          saved = await DB.put(next);
        } catch (error) {
          if (error.name === 'RevisionConflict') {
            problem = error;
            showStatus();
          }
          throw error;
        }
        revision = next._revision = saved._revision;
        record = next;
        dirty = false;
        problem = null;
        undoRecord = null;
        showStatus();
        render();
      });
      writeQueue = commit;
      await commit;
    });
    dialog?.addEventListener('close',()=>{const entry=container.querySelector('[data-testid="sheet-levelup"]');if(entry?.offsetWidth&&!entry.disabled)entry.focus({preventScroll:true});else focusButton('Владения')},{once:true});
  };
  function compactDialog(title, opener) {
    const popup = openRuleDialog(title, opener);
    popup.dialog.classList.add('hs-compact-dialog');
    popup.body.append(E('h2', 'cls-rules-title', title));
    return popup;
  }
  function applySpell(spell, opener, apply) {
    const run = () => {
      if (spell.concentration) spellCircles.set(String(spell.level), true);
      apply();
    };
    const active = P.initPlay(record).concentration;
    if (!spell.concentration || !active || active === spell.name) {
      run();
      return;
    }
    const { dialog, body } = compactDialog('Сменить концентрацию?', opener);
    const cancel = b('Отмена', () => dialog.close());
    body.append(E('p', 'cls-rules-p', 'Вы поддерживаете «' + active + '». Применение «' +
      spell.name + '» завершит эту концентрацию.'),
    row(cancel, b('Применить', () => { dialog.close(); run(); }, 'hs-btn hs-primary')));
    cancel.focus();
  }
  function chooseFamiliar(opener, perform) {
    const saved = companionState(record, 'familiar');
    openCompanionPicker({ record, kind: 'familiar', forms: familiarForms(record), opener,
      selectedId: saved?.formId, selectedSpirit: saved?.spirit, onSelect: (form, spirit) => perform({ formId: form.id, spirit }) });
  }
  function finishFamiliar(choice) {
    if (choice && selectCompanion(record, 'familiar', choice.formId, choice.spirit)) {
      actionTab = 'companions';
      mobile = 'fight';
    }
  }
  function companionCard(kind, forms) {
    const saved = companionState(record, kind);
    const form = forms.find(entry => entry.id === saved?.formId);
    const familiar = kind === 'familiar';
    if (!form) return familiar ? null : card('Спутник следопыта', b('Выбрать спутника', event => {
      openCompanionPicker({ record, kind, forms, opener: event.currentTarget,
        onSelect: selected => change(() => selectCompanion(record, kind, selected.id)) });
    }));
    const stats = companionStats(record, kind, form);
    const current = Math.min(saved.current ?? stats.hp, stats.hp);
    const absent = familiar && (current === 0 || saved.dismissed);
    const canAttack = current > 0 && (!familiar || (!absent && hasChainPact(record)));
    return card((familiar ? 'Фамильяр' : 'Спутник') + ' · ' + stats.name,
      companionHpControls(stats.name, current, stats.hp, saved.tempHp,
        (delta, temporary) => change(() => changeCompanionHp(record, kind, delta, temporary)), absent),
      familiar && current === 0 ? E('p','hs-muted','Фамильяр исчез. Примените «Поиск фамильяра» повторно.') : null,
      familiar && current > 0 ? b(saved.dismissed ? 'Вернуть фамильяра' : 'Временно отозвать', () =>
        change(() => { saved.dismissed = !saved.dismissed; })) : null,
      familiar ? E('p','hs-muted',hasChainPact(record)
        ? 'Договор цепи: пожертвуйте одной своей атакой, чтобы фамильяр совершил атаку реакцией.'
        : 'Фамильяр может выполнять другие действия. Заклинание не позволяет ему атаковать.') : null,
      companionStatBlock(stats, saved.spirit, {
        showHp: false,
        rollHintId: 'hs-companion-roll-hint-' + kind,
        rollCheck: current > 0 && !absent ? (name, bonus, event) =>
          d20(`${stats.name} · проверка «${name}»`, bonus, event) : null,
        rollAttack: canAttack ? (name, bonus, event) => d20(`${stats.name} · ${name} · атака`, bonus, event) : null,
        rollDamage: canAttack ? (name, formula, type) => {
          const result = /^-?\d+$/.test(formula) ? { total: Number(formula), rolls: [] } : P.rollDice(formula);
          if (result) displayRoll(`${stats.name} · ${name} · урон${type ? ` (${type})` : ''}`, { ...result, formula });
        } : null
      }));
  }
  const scrollPositions=new Map();
  const spellCircles = new Map();
  const amount=value=>{const raw=String(value).trim();if(!/^\d+(?:\s*[+-]\s*\d+)*$/.test(raw))return null;const parts=raw.match(/[+-]?\s*\d+/g);return Math.max(0,Math.min(99999,parts.reduce((a,x)=>a+Number(x.replace(/\s/g,'')),0)));};
  const displayRoll=(name,result)=>{if(!result)return;lastRoll=`${name}: ${result.total}`;if(result.rolls.length)lastRoll+=`  (${result.rolls.join(', ')}${result.bonus?` ${P.sign(result.bonus)}`:''})`;if(result.formula)lastRoll+=' · '+result.formula;const live=container.querySelector('.hs-roll-result');if(live){live.textContent=lastRoll;live.hidden=false;}toast(lastRoll);};
  const d20=(name,bonus=0,event,forcedDis=false,proficientCheck=false,forcedAdv=false)=>{let mode=event?.shiftKey&&!event?.altKey?'adv':event?.altKey&&!event?.shiftKey?'dis':event?.shiftKey&&event?.altKey?'normal':rollMode;const both=event?.shiftKey&&event?.altKey,adv=forcedAdv||mode==='adv'||both,dis=forcedDis||mode==='dis'||both;mode=adv===dis?'normal':adv?'adv':'dis';const rolls=[P.die(20)];if(mode!=='normal')rolls.push(P.die(20));const raw=mode==='adv'?Math.max(...rolls):mode==='dis'?Math.min(...rolls):rolls[0];const n=P.reliableRoll(record,raw,proficientCheck);displayRoll(n!==raw?name+' (Надёжный талант: '+raw+' → '+n+')':name,{rolls,bonus,total:n+bonus,formula:(mode==='adv'?'лучший из 2к20':mode==='dis'?'худший из 2к20':'1к20')+' '+P.sign(bonus)});return n;};
  const weaponRolls = new Map();
  function weaponRow({key, name, extras, modes, sideAction}) {
    const state = weaponRolls.get(key) || { mode: 0, damageNext: false };
    if (!modes[state.mode]) { state.mode = 0; state.damageNext = false; }
    weaponRolls.set(key, state);
    const metrics = E('div','');
    const miss = b('Промах', () => { state.damageNext = false; paint(); roll.focus(); }, 'cls-rule-link hs-weapon-miss');
    const roll = b('Атака', event => {
      const mode = modes[state.mode];
      if (state.damageNext && mode.damage != null) {
        const result = typeof mode.damage === 'number'
          ? { total: mode.damage, rolls: [], bonus: 0 }
          : P.rollDice(mode.damage);
        if (result && typeof mode.damage === 'string') result.formula = mode.damage.replace('d','к');
        displayRoll(name + ' — урон', result);
        state.damageNext = false;
      } else {
        d20(name + ' — атака', mode.attack, event, mode.disadvantage);
        state.damageNext = mode.damage != null;
      }
      paint();
    }, 'hs-btn hs-primary hs-weapon-roll', { 'data-testid': 'weapon-roll' });
    function paint() {
      const mode = modes[state.mode];
      const damage = mode.damage == null ? '—' : String(mode.damage).replace('d','к');
      metrics.replaceChildren(combatMetrics({ attack: P.sign(mode.attack), damage }));
      const label = state.damageNext && mode.damage != null ? 'Урон' : 'Атака';
      roll.textContent = label;
      roll.setAttribute('aria-label', label + ' · ' + name);
      miss.hidden = label === 'Атака';
    }
    const picker = modes.length > 1 ? select('Способ атаки · ' + name, modes.map(({label},index) => [String(index),label]), String(state.mode)) : null;
    picker?.addEventListener('change', () => { state.mode = Number(picker.value); state.damageNext = false; paint(); });
    paint();
    return E('div','hs-item hs-weapon-card',E('div','hs-weapon-info',E('strong','',name),extras ? E('small','hs-muted',extras) : null,
      picker || sideAction ? E('div','hs-weapon-options',picker,sideAction) : null, metrics, miss), roll);
  }
  const render=()=>{
    const p=P.initPlay(record),c=legacyView(record),lvl=characterLevel(record),d=deriveCharacter(record),pb=d.pb,m=k=>P.mod(record.stats?.[k]),hp=record.hp;
    const initiative=d.initiative.value+P.halfCheckBonus(record,'dex');const armor=P.armorRestrictions(record);const disadv=(key,skill)=>P.armorDisadvantage(record,key,skill);
    const edition = expansionRaceEdition(record.raceId, record.raceSource, record.raceVariant);
    const moveSpeed = d.speed.value + P.classSpeedBonus(record);
    const climb = edition?.climb === 'walk' ? moveSpeed : edition?.climb;
    const title=E('div','hs-identity',E('h1','hs-name',c.name||'Без имени'),E('div','hs-identity-chips',E('span','hs-chip hs-accent',`${classLabel(c.class,c.subclass)||'Класс не выбран'} · уровень ${lvl}`),E('span','hs-chip',raceLabel(c.race,c.subrace)||'Раса не выбрана'),c.background?E('span','hs-chip hs-optional-chip',c.background):null,c.alignment?E('span','hs-chip hs-optional-chip',c.alignment):null,E('span','hs-muted hs-game-name',record._gameName||'Игра')));
    const header=E('header','hs-top',E('div','hs-header-line',b(record._characterId?'← Игры':'← Герои',()=>router.navigate(record._characterId?'/games/'+record._characterId:'/')),title,E('div','hs-header-actions',b('Экспорт',exportBranch,'hs-btn',{'aria-label':'Экспорт текущей игры'}),lvl<20?b('↑ Уровень',startLevelUp,'hs-btn hs-primary hs-desktop-levelup',{'data-testid':'sheet-levelup','aria-label':'Повысить уровень',title:'Повысить уровень персонажа'}):null,b(p.inspiration?'★ Вдохновение':'☆ Вдохновение',()=>change(p=>p.inspiration=!p.inspiration),`hs-btn ${p.inspiration?'hs-positive':''}`,{'data-short':p.inspiration?'★':'☆','aria-label':'Вдохновение'}),b('Сумка',()=>bagVisible()?closeBag():show('bag'),'hs-btn',{'aria-pressed':String(bagVisible())}),b('Короткий отдых',()=>show('rest'),'hs-btn',{'data-short':'К. отдых','aria-label':'Короткий отдых'}),b('Продолжительный отдых',()=>{if(window.confirm('Подтвердите завершённый продолжительный отдых (не чаще одного за 24 часа). Восстановить хиты, ячейки и ресурсы?'))change(()=>{if(!P.rest(record,true,{nourished:!p.exhaustion||window.confirm('Персонаж ел и пил во время отдыха? Снять один уровень истощения?')}))toast('Для продолжительного отдыха нужен хотя бы 1 хит.','error')})},'hs-btn',{'data-short':'Д. отдых','aria-label':'Продолжительный отдых'}),b('Кубики',()=>show('dice'),'hs-btn',{'aria-haspopup':'dialog'}),b('Владения',()=>show('profile'),'hs-btn',{'data-short':'Профиль','aria-label':'Владения'}))),E('div','hs-strip',E('div','hs-strip-item',el('span',{class:'hs-muted',title:'Класс доспеха'},'КД'),el('strong',{title:d.ac.how},String(d.ac.ac))),E('div','hs-strip-item',E('span','hs-muted','Инициатива'),b(P.sign(initiative),e=>d20('Инициатива',initiative,e,disadv('dex')),'hs-roll-num',{'aria-label':'Бросок инициативы'})),E('div','hs-strip-item',E('span','hs-muted','Скорость'),el('strong', climb ? { title: `Лазание: ${climb} фт.` } : {}, `${moveSpeed} фт.`)),E('div','hs-strip-item',E('span','hs-muted','Бонус мастерства'),E('strong','',P.sign(pb)))));
    const strip = header.querySelector('.hs-strip');
    const toggleCondition = condition => change(play => {
      play.conditions = play.conditions.includes(condition)
        ? play.conditions.filter(value => value !== condition) : [...play.conditions, condition];
    });
    function openConditions(event) {
      const { dialog, body } = compactDialog('Состояния', event.currentTarget);
      dialog.classList.add('hs-conditions-dialog');
      const sync = () => {
        for (const button of tags.children) {
          const active = p.conditions.includes(button.textContent);
          button.classList.toggle('active', active);
          button.setAttribute('aria-pressed', String(active));
        }
      };
      const tags = E('div', 'hs-condition-options', ...P.CONDITIONS.map(condition =>
        b(condition, () => { toggleCondition(condition); sync(); }, 'hs-tag')));
      const exhaustion = select('Уровень истощения',
        Array.from({ length: 7 }, (_, level) => [level, String(level)]), p.exhaustion);
      exhaustion.addEventListener('change', () => change(play => play.exhaustion = count(exhaustion.value, 6)));
      sync();
      dialog.addEventListener('close', () => focusButton('Состояния'), { once: true });
      body.append(tags, field('Уровень истощения', exhaustion),
        E('p', 'hs-muted', 'Эффекты состояний и истощения учитывайте вручную.'));
    }
    const conditions = el('div', { class: 'hs-header-conditions', 'data-testid': 'sheet-conditions' },
      b('Состояния', openConditions, 'hs-btn', { 'aria-haspopup': 'dialog' }),
      ...p.conditions.map(condition => b(condition + ' ×', () => toggleCondition(condition), 'hs-tag active',
        { 'aria-label': 'Снять состояние «' + condition + '»' })),
      p.exhaustion ? b('Истощение ' + p.exhaustion, openConditions, 'hs-tag active', { 'aria-haspopup': 'dialog' }) : null);
    header.append(conditions);
    const hpPanel=E('section','hs-card hs-hp-panel');hpPanel.dataset.testid='sheet-hp';
    const current=E('div','hs-hp-current',E('span','hs-muted','Хиты'),E('strong',`hs-hp ${hp.current===0?'low':''}`,`${hp.current??hp.max} / ${hp.max}`),p.tempHp?E('span','hs-temp',`+${p.tempHp}`):null,b('↕',()=>{hpCompact=!hpCompact;hpManual=true;hpPanel.classList.toggle('hs-hp-compact',hpCompact)},'hs-btn hs-hp-toggle',{'aria-label':'Свернуть или развернуть управление хитами','title':'Управление хитами'}));hpPanel.classList.toggle('hs-hp-compact',hpCompact);
    const progress=el('progress',{class:'hs-hpbar',max:hp.max,value:hp.current??hp.max,'aria-label':'Хиты'});
    const hpInput=(label,aria,style,apply)=>{const field=txt(aria,'');field.inputMode='text';field.placeholder='3+3+1';const run=()=>{const n=amount(field.value);if(n===null){toast('Введите число или выражение 3+3+1','error');return;}apply(n)};field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();run()}});return E('div','hs-hp-input-row',el('label',{class:style,title:aria},label),field,b('✓',run,`hs-btn hs-hp-ok ${style}`,{'aria-label':label}));};
    const damage=n=>{const was=p.concentration;change(()=>P.damage(record,n));if(was&&record.hp.current>0&&n>0)toast(`Концентрация: спасбросок ТЕЛ со Сл ${Math.max(10,Math.floor(n/2))}`)};
    hpPanel.append(current,progress,E('div','hs-hp-fields',hpInput('Урон','Количество хитов','hs-danger',damage),hpInput('Лечение','Количество лечения','hs-positive',n=>change(()=>P.heal(record,n))),hpInput('Врем.','Временные хиты','hs-temp',n=>change(p=>p.tempHp=n===0?0:Math.max(p.tempHp,n)))),E('div','hs-hp-foot',b('−1',()=>damage(1)),b('+1',()=>change(()=>P.heal(record,1))),b(`Кости ${Math.max(0,lvl-p.usedHitDice)}/${lvl} ›`,()=>show('rest')),b('↶',undo,'hs-btn',undoRecord?{'aria-label':'Отменить последнее действие'}:{disabled:true,'aria-label':'Отменить последнее действие'})),hp.current===0?b(p.dead?'Персонаж погиб':p.stable?'Стабилизирован':'Закончил ход на 0',()=>show('death'),'hs-btn hs-danger'):document.createDocumentFragment());
    const nav=E('nav','hs-nav hs-mobile-nav',...Object.entries({fight:'Бой',magic:'Заклинания',feats:'Умения',skills:'Навыки'}).map(([key,label])=>b(label,()=>{
      mobile=key;
      if(key==='fight')actionTab='weapons';
      if(key==='magic')actionTab='magic';
      render();
      if(matchMedia('(max-width:374px)').matches) {
        const panel=key==='skills'?'sheet-skills':key==='feats'?'sheet-center':'sheet-right';
        container.querySelector(`[data-testid="${panel}"]`)?.scrollIntoView({block:'start'});
      }
    },`hs-tab ${mobile===key?'active':''}`,{'data-mobile':key,'aria-pressed':String(mobile===key)})));
    const rollSelector=()=>{const mode=select('Режим броска',[['normal','Обычный'],['adv','Преимущество'],['dis','Помеха']],rollMode);mode.addEventListener('change',()=>{rollMode=mode.value;for(const other of container.querySelectorAll('select[aria-label=\"Режим броска\"]'))other.value=rollMode});return mode};
    const custom=txt('2к6+3','1к20');const roller=card('Кубики',row(rollSelector(),...[4,6,8,10,12,20,100].map(n=>b(`к${n}`,()=>displayRoll(`к${n}`,P.rollDice(`1d${n}`))))),row(custom,b('Бросить',()=>{const r=P.rollDice(custom.value);if(r)displayRoll(custom.value,r);else toast('Формат: 2к6+3','error')})));
    let body=[],battle=[],ability=[],magic=[],feature=[],inventory=[],profileBody=[];
    {
      const death=hp.current===0?card(p.dead?'Персонаж погиб':p.stable?'Стабилизирован':'Спасброски от смерти',row(E('span','hs-positive-label',`Успехи ${p.deathSuccess}/3`),E('span','hs-danger-label',`Провалы ${p.deathFailure}/3`)),!p.dead&&!p.stable?row(b('Бросить к20',()=>{const n=P.die(20);displayRoll('Спасбросок от смерти',{rolls:[n],bonus:0,total:n});change(()=>P.deathSave(record,n))}),b('Успех',()=>change(()=>P.deathSave(record,10))),b('Провал',()=>change(()=>P.deathSave(record,9))),b('Крит. урон',()=>change(()=>P.damage(record,1,true)))):null,b('Сбросить статус (решение мастера)',()=>{if(window.confirm('Сбросить смерть/стабилизацию?'))change(p=>{p.dead=p.stable=false;p.deathFailure=p.deathSuccess=0;})})):null;
      const attacks=(record.equipment?.items||[]).map(entry=>P.inventoryWeapon(entry)).filter(Boolean);
      const unarmed=P.unarmedAttack(record);
      const withBonus = (dice, bonus) => dice && dice !== '-' ? dice + (bonus ? P.sign(bonus) : '') : null;
      const unarmedDamage = withBonus(unarmed.damage, unarmed.damageBonus) ?? Math.max(0,1+unarmed.damageBonus);
      const unarmedAbility = record.classId==='monk'&&m('dex')>m('str')&&!armor.untrained?'dex':'str';
      const atkRows=[weaponRow({ key:'unarmed', name:'Безоружный удар', extras:'Дробящий урон',
        modes:[{ attack:unarmed.bonus, damage:unarmedDamage, disadvantage:disadv(unarmedAbility) }] })];
      const naturalAttack = edition?.naturalAttack;
      if (naturalAttack) {
        const die = Number(String(unarmed.damage || '').match(/[dк](\d+)/i)?.[1]) || 0;
        const racialDie = Number(naturalAttack.damage.slice(2));
        const damage = withBonus(`1к${Math.max(die, racialDie)}`, unarmed.damageBonus);
        atkRows.push(weaponRow({ key:'natural', name:naturalAttack.name, extras:naturalAttack.type,
          modes:[{ attack:unarmed.bonus, damage, disadvantage:disadv(unarmedAbility) }] }));
      }
      for(const [index,w] of attacks.filter((x,n,a)=>record.classId==='artificer'||a.findIndex(y=>y.key===x.key)===n).entries()){
        const {entry}=w,i=w.item;
        const atk=P.weaponAttack(record,i,{entry}),base=P.weaponAttack(record,i,{otherWeapon:true,entry}),two=P.weaponAttack(record,i,{hands:2,entry});
        const mode = (label, stats, dice) => ({label, attack:stats.bonus, damage:withBonus(dice,stats.damageBonus), disadvantage:disadv(stats.abilityKey)});
        const modes = [mode('Обычная атака',base,i.damage)];
        if (atk.dueling && i.damage && i.damage !== '-') modes.push(mode('Дуэлянт (одно оружие)',atk,i.damage));
        const versatile = i.properties?.find(prop=>prop.id==='versatile')?.damage;
        if (versatile) modes.push(mode('Двумя руками',two,versatile));
        const hex=validHexWeapon(record,i),selectedHex=hex&&(w.key.startsWith('template:')?[w.key]:[i.id,i.name]).includes(selectedHexWeapon(record));
        const extras = [i.damageType, i.propertiesText, atk.proficient ? 'Владение' : 'Без владения',
          disadv(atk.abilityKey) ? 'Помеха' : null, activeInfusions(record).some(x=>x.key===entry.artificerKey) ? 'Инфузия' : null].filter(Boolean).join(' · ');
        const sideAction = hex ? b(selectedHex?'Оружие проклятия ✓':'Назначить оружием проклятия',()=>{if(selectedHex||window.confirm('Смена выбранного оружия возможна после продолжительного отдыха. Подтверждаете?'))change(p=>p.hexWeapon=selectedHex?'':w.key)},'hs-btn',{'aria-pressed':String(selectedHex)}) : null;
        atkRows.push(weaponRow({ key:'weapon:'+w.key+(record.classId==='artificer' ? ':'+(entry.artificerKey || index) : ''), name:w.name, extras, modes, sideAction }));
      }
      const hitDice=P.HIT_DICE[record.classId]||8;
      body=[card('Боевые проверки',row(b(`Инициатива ${P.sign(initiative)}`,()=>d20('Инициатива',initiative)),b(p.inspiration?'Вдохновение ✓':'Вдохновение',()=>change(p=>p.inspiration=!p.inspiration),`hs-btn ${p.inspiration?'hs-positive':''}`))),death,card('Атаки',...atkRows),card('Отдых и кости хитов',row(E('span','',`${Math.max(0,lvl-p.usedHitDice)} / ${lvl} к${hitDice}`),b('Потратить кость',()=>{if(p.usedHitDice>=lvl||!P.canSpendHitDie(record))return;const r=P.rollDice(`1d${hitDice}${P.sign(m('con'))}`);r.total=P.hitDieHealing(record,r.rolls[0]);r.bonus=r.total-r.rolls[0];change(q=>{q.usedHitDice++;P.heal(record,r.total)});displayRoll('Кость хитов',r)},'hs-btn',p.usedHitDice>=lvl||!P.canSpendHitDie(record)?{disabled:true}:{})),row(b('Короткий отдых',()=>change(()=>{if(!P.rest(record))toast('Для отдыха на 0 хитах сначала стабилизируйте персонажа.','error')})),b('Продолжительный отдых',()=>{if(window.confirm('Подтвердите завершённый продолжительный отдых (не чаще одного за 24 часа). Восстановить хиты, ячейки и ресурсы?'))change(()=>{if(!P.rest(record,true,{nourished:!p.exhaustion||window.confirm('Персонаж ел и пил во время отдыха? Снять один уровень истощения?')}))toast('Для продолжительного отдыха нужен хотя бы 1 хит.','error')})}))),roller];
      battle=body;
    }
    {
      const passive=10+m('wis')+(c.skills.includes('Восприятие')?pb*(c.expertise?.some(x=>x.toLowerCase()==='восприятие')?2:1):P.halfCheckBonus(record,'wis'))+P.passiveBonus(record,'perception');
      const list=Object.entries(stats).map(([key,label])=>{
        const raw=m(key)+hybridAbilityCheckBonus(record,key),half=P.halfCheckBonus(record,key);
        const {proficient:prof,bonus:saveBonus}=P.saveInfo(record,key);
        const group=E('section',`hs-ability hs-ability-group hs-ability-${key}`,E('div','hs-ability-head',E('div','hs-ability-name',el('span',{title:label},key==='con'?'ТЕЛ':label),E('small','hs-muted',String(record.stats?.[key]??10))),b(P.sign(raw+half),e=>d20(label,raw+half,e,disadv(key)),'hs-roll-num',{'aria-label':`Проверка ${label}`,title:disadv(key)?'Помеха от доспеха':`Модификатор ${P.sign(raw)}${half?' + половина мастерства '+half:''}`}),b(`спас ${P.sign(saveBonus)}`,e=>d20(`Спасбросок: ${label}`,saveBonus,e,disadv(key)),`hs-save ${prof?'is-prof':''}`,{'aria-label':`Спасбросок ${label}`,title:disadv(key)?'Помеха от доспеха':undefined})));
        for(const [name,k] of Object.entries(skills).filter(([,k])=>k===key)){
          const isProf=c.skills.includes(name),exp=c.expertise?.some(x=>x.toLowerCase()===name.toLowerCase()),bonus=raw+(isProf?pb*(exp?2:1):half),display=name==='Расследование'?'Анализ':name;
          group.append(E('div','hs-skill-row',el('span',{class:`hs-dot ${isProf?'filled':''}`,title:isProf?'Владение':'Без владения'},''),E('span','hs-grow',display+(exp?' ×2':'')),b(P.sign(bonus),e=>d20(display,bonus,e,disadv(key,name),isProf,P.infiltratorAdvantage(record,name)),`hs-roll-num ${isProf?'is-prof':''}`,{'aria-label':`Бросок ${display}`,title:disadv(key,name)?'Помеха от доспеха':''})));
        }return group;
      });
      ability=[armor.untrained?E('p','hs-danger-label','Доспех без владения: помеха проверкам, атакам и спасброскам СИЛ/ЛОВ; колдовать нельзя.'):null,armor.stealth?E('p','hs-danger-label','Доспех: помеха Скрытности.'):null,E('div','hs-roll-hint',E('span','hs-muted','Число — к20 · Shift — преимущество · Alt — помеха'),rollSelector()),...list,E('div','hs-ability hs-passive',E('span','','Пассивное восприятие'),E('strong','',String(passive)))];
    }
    {
      const profile=P.spellProfile(record.classId,record.labels?.subclass),slots=P.spellSlots(record),classStat=profile?.[1];const spellState=P.spellPreparation(record);const spellGrants=spellState.grants.map(g=>({...g,value:Number(g.value)}));const fixed=spellState.fixed;
      const known=new Map(spellGrants.map(g=>[g.value,getSpellById(g.value)]).filter(([,s])=>s));const preparedClass=profile&&['prepared','book'].includes(profile[0]);const innate=new Set(spellGrants.filter(g=>['race','subrace','feat'].includes(g.source?.type)).map(g=>g.value));const classKnown=new Set(spellState.classGrants.filter(g=>g.slot!=='ranger_awareness').map(g=>Number(g.value)));let prepared=spellState.prepared;const maxLevel=Math.max(0,...Object.keys(slots).map(Number));const preparationMax=prepareLimit(record);
      if(preparedClass&&profile[0]==='prepared')for(const s of SPELLS.filter(s=>s.level>0&&s.level<=maxLevel&&(s.classes?.includes(c.class)||(record.classVariant==='tce'&&s.classesTce?.includes(c.class))))){known.set(s.id,s);classKnown.add(s.id);}
      if (hasChainPact(record)) {
        const familiar = getSpellById(FIND_FAMILIAR);
        if (familiar) { known.set(familiar.id, familiar); classKnown.add(familiar.id); }
      }
      prepared=prepared.filter(id=>classKnown.has(id));
      const slotRows=Object.entries(slots).map(([k,max])=>{const used=count(p.slotsUsed[k],max);return E('div','hs-slot-chip',E('span','hs-muted',`Круг ${k}: ${max-used} / ${max}${record.classId==='warlock'?' · короткий отдых':''}`),E('div','hs-slot-dots',...Array.from({length:max},(_,i)=>b(i<max-used?'◆':'◇',()=>change(p=>p.slotsUsed[k]=i<max-used?Math.min(max,used+1):Math.max(0,used-1)),'hs-slot-dot',{'aria-label':`${i<max-used?'Потратить':'Вернуть'} ячейку ${k} круга`}))));});
      const srch=txt('Поиск заклинаний',spellSearch);srch.addEventListener('change',()=>{spellSearch=srch.value;render()});
      const spells = [...known.values()].filter(spell =>
        !spellSearch || spell.name.toLowerCase().includes(spellSearch.toLowerCase()));
      const ritualClasses = new Set(['bard', 'cleric', 'druid', 'artificer', 'wizard']);
      function renderSpell(spell, preparing) {
        const finding = spell.id === FIND_FAMILIAR;
        const castWithForm = (opener, run) => finding ? chooseFamiliar(opener, run) : run();
        const eligible = classKnown.has(spell.id);
        const ready = eligible && (!preparedClass || spell.level === 0 || fixed.has(spell.id) || prepared.includes(spell.id));
        const options = Object.keys(slots).filter(circle =>
          Number(circle) >= spell.level && slots[circle] > count(p.slotsUsed[circle], slots[circle]));
        const arcanum = record.classId === 'warlock' && spellState.classGrants.some(g =>
          Number(g.value) === spell.id && g.slot === 'arcanum');
        const innateModes = !preparing && innate.has(spell.id) ? P.innateSpellModes(record, spell.id) : [];
        const accessibleName = action => action + ': ' + spell.name;
        const cast = (circle, choice) => {
          if (!P.armorRestrictions(record).canCast || !ready || !options.includes(String(circle)) ||
              (P.initPlay(record).slotsUsed[circle] ?? 0) >= (P.spellSlots(record)[circle] ?? 0)) return;
          const { damageFormula } = spellDisplay(spell, lvl, Number(circle));
          change(play => {
            play.slotsUsed[circle] = count(play.slotsUsed[circle], slots[circle]) + 1;
            if (spell.concentration) play.concentration = spell.name;
            finishFamiliar(choice);
          });
          if (p.spellDice === 'digital' && damageFormula) {
            displayRoll(spell.name + ' · урон', P.rollDice(damageFormula));
          } else {
            toast(spell.name + ' · потрачена ячейка ' + circle + '-го круга');
          }
        };
        const canRitual = eligible && spell.ritual && ((ritualClasses.has(record.classId) && (ready || profile?.[0] === 'book')) || (finding && hasChainPact(record)));
        const ritual = choice => {
          if (!P.armorRestrictions(record).canCast) return;
          if (choice || spell.concentration) change(play => {
            if (spell.concentration) play.concentration = spell.name;
            finishFamiliar(choice);
          });
          toast(spell.name + ' · ритуал');
        };
        function openDetails(opener) {
          const actions = [];
          const addAction = (label, run, disabled = false) => actions.push(b(label, event => {
            applySpell(spell, event.currentTarget, () => {
              castWithForm(event.currentTarget, choice => {
                run(choice);
                if (!opener.isConnected && dialog.open) dialog.close();
              });
            });
          }, 'hs-btn', disabled ? { disabled: true } : {}));
          if (!preparing) {
            if (arcanum) addAction(p.resourcesUsed['arcanum:' + spell.id] ? 'Таинство использовано' : 'Мистическое таинство',
              () => change(play => {
                play.resourcesUsed['arcanum:' + spell.id] = 1;
                if (spell.concentration) play.concentration = spell.name;
              }), !armor.canCast || p.resourcesUsed['arcanum:' + spell.id]);
            const awareKey = 'ranger-awareness:' + spell.id;
            if (spellState.classGrants.some(g => Number(g.value) === spell.id && g.slot === 'ranger_awareness')) {
              addAction(p.resourcesUsed[awareKey] ? 'Первозданная осведомлённость: израсходовано' : 'Первозданная осведомлённость: без ячейки',
                () => change(play => {
                  play.resourcesUsed[awareKey] = 1;
                  if (spell.concentration) play.concentration = spell.name;
                }), !armor.canCast || p.resourcesUsed[awareKey]);
            }
            for (const mode of P.casterSpellModes(record, spell.id)) {
              addAction(mode.label, choice => change(() => {
                if (P.armorRestrictions(record).canCast && P.castCasterSpell(record, spell.id, mode.key)) finishFamiliar(choice);
              }), !armor.canCast || mode.disabled);
            }
            for (const mode of innateModes) {
              if (spell.level === 0 && !spell.concentration) continue;
              const label = mode.ritual ? 'Ритуал' : mode.manual ? 'Применить вручную'
                : spell.level === 0 ? 'Отметить концентрацию'
                  : mode.used ? 'Израсходовано' : 'Применить без ячейки (' + mode.castLevel + ' круг)';
              addAction(mode.label + ': ' + label, choice => {
                if (mode.manual && !window.confirm('Проверьте условия применения по описанию источника.')) return;
                change(() => { if (P.castInnate(record, spell.id, mode.key)) finishFamiliar(choice); });
              }, !armor.canCast || mode.limited && mode.used);
            }
            if (canRitual) addAction('Ритуал', ritual, !armor.canCast);
          }
          const dialog = openSpellRules(spell, opener, { actions });
        }
        const metrics = E('div', 'hs-spell-pills');
        const effect = E('p', 'hs-spell-effect');
        const pill = (text, kind, title = '') => el('span', { class: 'hs-spell-pill is-' + kind, title }, text);
        const updateBrief = circle => {
          const info = spellDisplay(spell, lvl, circle ? Number(circle) : spell.level);
          const isSave = info.resolution.includes('Спасбросок');
          const attack = !isSave && info.resolution && info.damage;
          const time = info.action === 'Бонусное действие' ? 'Бонус' : info.action;
          metrics.replaceChildren(...[
            time ? pill(time, info.action === 'Реакция' ? 'reaction' : info.action === 'Бонусное действие' ? 'bonus' : 'time', info.action) : null,
            spell.concentration ? pill('Концентрация', 'concentration') : null,
            info.range ? pill(info.range, 'range', 'Дальность') : null,
            info.components ? el('span', { class: 'hs-spell-pill is-components', title: 'Компоненты: ' + info.components },
              E('span', 'hs-spell-sr', 'Компоненты: '), info.components) : null,
            info.damage && !attack ? pill(info.damage, 'damage', 'Урон или лечение') : null,
            isSave || attack ? pill(attack ? info.resolution + ' · ' + info.damage
              : info.resolution + (info.saveSuccess ? ' · успех: ' + info.saveSuccess : ''), 'resolution') : null,
          ].filter(Boolean));
          effect.textContent = [info.trigger, info.effect].filter(Boolean).join(' · ');
          effect.hidden = !effect.textContent;
        };
        updateBrief();
        const actions = [];
        if (preparing && eligible && spell.level > 0) {
          if (fixed.has(spell.id)) actions.push(E('span', 'hs-muted', 'Всегда подготовлено'));
          else {
            const label = ready ? 'Снять подготовку' : 'Подготовить';
            actions.push(b(label, () => change(play => {
              play.prepared = ready ? prepared.filter(id => id !== spell.id) : [...prepared, spell.id];
            }), 'hs-btn', { 'aria-label': accessibleName(label), ...(!ready && prepared.length >= preparationMax ? { disabled: true } : {}) }));
          }
        } else if (!preparing && spell.level > 0 && ready && !arcanum) {
          const slot = select('Круг ячейки для ' + spell.name, options.map(k => [k, k + '-й круг']), options[0]);
          slot.addEventListener('change', () => updateBrief(slot.value));
          if (options.length > 1) actions.push(slot);
          updateBrief(options[0]);
          actions.push(b('Применить заклинание', event => applySpell(spell, event.currentTarget,
            () => castWithForm(event.currentTarget, choice => cast(slot.value, choice))), 'hs-btn hs-primary hs-spell-apply', {
            'aria-label': accessibleName('Применить заклинание'),
            ...(!armor.canCast || !options.length ? { disabled: true } : {}),
          }));
        }
        if (!preparing && finding && canRitual) actions.push(b('Призвать ритуалом', event => castWithForm(event.currentTarget, ritual), 'hs-btn',
          { 'aria-label': accessibleName('Призвать ритуалом'), ...(!armor.canCast ? { disabled: true } : {}) }));
        if (!preparing && spell.level === 0 && ready && spell.concentration) {
          actions.push(b('Применить заклинание', event => applySpell(spell, event.currentTarget,
            () => change(play => play.concentration = spell.name)), 'hs-btn hs-primary hs-spell-apply', {
              'aria-label': accessibleName('Применить заклинание'),
              ...(!armor.canCast ? { disabled: true } : {}),
            }));
        }
        const concentrating = !preparing && spell.concentration && p.concentration === spell.name;
        const badges = [
          spell.ritual ? 'Ритуал' : '',
          finding && hasChainPact(record) ? 'Договор цепи' : '',
          innateModes.length ? 'Расовое умение или черта' : '',
        ].filter(Boolean);
        if (!preparing && innateModes.length && spell.level > 0 && !ready) {
          actions.push(E('span', 'hs-muted', 'Применение через «Подробнее»'));
        }
        return E('article', 'hs-spell-row' + (concentrating ? ' is-concentrating' : ''),
          E('div', 'hs-spell-heading',
            E('strong', '', spell.name),
            E('div', 'hs-spell-actions',
              b('Подробнее', event => openDetails(event.currentTarget), 'cls-rule-link',
                { 'aria-label': accessibleName('Подробнее'), 'aria-haspopup': 'dialog' }), ...actions)),
          metrics,
          concentrating || badges.length ? E('div', 'hs-spell-status',
            concentrating ? pill('Концентрация активна', 'active-concentration') : null,
            concentrating ? b('Снять концентрацию', () => change(play => play.concentration = ''),
              'cls-rule-link', { 'aria-label': accessibleName('Снять концентрацию') }) : null,
            ...badges.map(text => pill(text, 'status'))) : null,
          effect);
      }
      const shown = [...known.values()].filter(spell => innate.has(spell.id) || !preparedClass || spell.level === 0 ||
        fixed.has(spell.id) || prepared.includes(spell.id) || classKnown.has(spell.id) && profile?.[0] === 'book' && spell.ritual);
      function groupSpells(list, preparing = false) {
        return [...new Set(list.map(spell => spell.level))].sort((a, b) => a - b).map(level => {
          const group = list.filter(spell => spell.level === level).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
          const title = level === 0 ? 'Заговоры' : level + '-й круг';
          const header = [E('span', '', title), E('small', 'hs-spell-count', String(group.length))];
          const contents = E('div', 'hs-spell-list', ...group.map(spell => {
            const spellRow = renderSpell(spell, preparing);
            spellRow.dataset.spellName = spell.name;
            return spellRow;
          }));
          const style = 'hs-spell-group ' + (level === 0 ? 'is-cantrips' : 'is-circle');
          if (preparing) return E('section', style, E('h3', 'hs-spell-group-title', ...header), contents);
          const circle = E('details', style, E('summary', 'hs-spell-group-title', ...header), contents);
          circle.dataset.circle = String(level);
          circle.open = spellCircles.get(circle.dataset.circle) ?? true;
          function rememberToggle() {
            if (circle.isConnected && !spellFilter.trim()) spellCircles.set(circle.dataset.circle, circle.open);
          }
          circle.addEventListener('toggle', rememberToggle);
          return circle;
        });
      }
      const spellLookup = el('input', { class: 'hs-input hs-spell-lookup', type: 'search',
        'aria-label': 'Поиск по названию заклинания', placeholder: 'Поиск по названию заклинания', value: spellFilter });
      const activeSpell = shown.find(spell => spell.concentration && spell.name === p.concentration);
      const concentrationStatus = p.concentration ? E('div', 'hs-spell-status',
        E('span', 'hs-spell-pill is-active-concentration', p.concentration + ' · концентрация активна'),
        b('Снять концентрацию', () => change(play => play.concentration = ''), 'cls-rule-link')) : null;
      const playSpellGroups = groupSpells(shown);
      const noMatches = E('p', 'hs-muted', 'Заклинания не найдены.');
      const searchKey = text => text.trim().toLocaleLowerCase('ru').replace(/ё/gu, 'е');
      function filterSpellRows() {
        const query = searchKey(spellFilter);
        if (concentrationStatus) {
          concentrationStatus.hidden = !!activeSpell && searchKey(activeSpell.name).includes(query);
        }
        let matches = 0;
        for (const circle of playSpellGroups) {
          let count = 0;
          for (const spellRow of circle.querySelectorAll('[data-spell-name]')) {
            spellRow.hidden = !searchKey(spellRow.dataset.spellName).includes(query);
            if (!spellRow.hidden) count++;
          }
          circle.hidden = !count;
          circle.open = query ? !!count : spellCircles.get(circle.dataset.circle) ?? true;
          circle.querySelector('.hs-spell-count').textContent = String(count);
          matches += count;
        }
        noMatches.hidden = matches > 0;
      }
      spellLookup.addEventListener('input', () => { spellFilter = spellLookup.value; filterSpellRows(); });
      filterSpellRows();
      const innateAbilities = new Set(shown.filter(s=>innate.has(s.id))
        .flatMap(s=>P.innateSpellModes(record,s.id).map(mode=>mode.ability)).filter(Boolean));
      const hasClassMagic = classStat && shown.some(s=>classKnown.has(s.id));
      const magicStats = [];
      function addMagicStats(stat, label, attackBonus = 0) {
        const bonus = m(stat) + pb + attackBonus;
        magicStats.push(row(E('span','hs-muted',label),
          b(`Атака ${P.sign(bonus)}`,e=>d20('Атака заклинанием',bonus,e)),
          E('span','hs-muted',`Сл спасброска ${8+m(stat)+pb}`)));
      }
      const infusionBonus = hasClassMagic ? infusionSpellAttackBonus(record) : 0;
      if (hasClassMagic) addMagicStats(classStat, stats[classStat], infusionBonus);
      for (const stat of innateAbilities) {
        if (hasClassMagic && stat === classStat && !infusionBonus) continue;
        addMagicStats(stat, stats[stat] + (hasClassMagic && stat === classStat ? ' · раса или черта' : ''));
      }
      const spellDice = select('Кубики заклинаний', [['physical', 'Физические'], ['digital', 'Электронные']], p.spellDice || 'physical');
      spellDice.addEventListener('change', () => change(play => play.spellDice = spellDice.value));
      magic = [card('Заклинания',
        armor.untrained ? E('p','hs-danger-label','Доспех без владения: колдовать нельзя. Снимите его в сумке.') : null,
        ...magicStats,
        slotRows.length ? E('div', 'hs-slot-grid', ...slotRows) : null,
        slotRows.length ? E('small', 'hs-muted', '◆ свободна · ◇ потрачена · нажмите, чтобы потратить или вернуть ячейку') : null,
        slotRows.length ? E('div', 'hs-spell-settings', field('Кубики заклинаний', spellDice)) : null,
        preparedClass ? row(E('span', 'hs-muted', `Подготовлено ${prepared.length} / ${preparationMax}`),
          b('Подготовить заклинания', () => show('prepare'))) : null,
        concentrationStatus,
        shown.length ? spellLookup : null, ...playSpellGroups,
        shown.length ? noMatches : E('p', 'hs-muted', 'Нет заклинаний.'))];
      if (overlay === 'prepare') {
        profileBody = [card(profile?.[0] === 'book' ? 'Книга заклинаний' : 'Подготовить заклинания',
          E('p', 'hs-muted', `Подготовлено ${prepared.length} / ${preparationMax}`),
          srch, b('Поиск', () => { spellSearch = srch.value; render(); }),
          ...groupSpells(spells.filter(spell => spell.level > 0 && classKnown.has(spell.id)), true))];
      }
    }
    {
      const resources = P.resources(record);
      const resourceTexts = new Map(), features = new Map();
      const norm = name => String(name || '').toLocaleLowerCase('ru').replace(/\s*\([^)]*\)\s*/g, '').replace(/\s+к\d+$/, '').trim();
      const referenceOnly = new Set(['происхождение чародея', 'использование заклинаний', 'магия договора',
        'божественный домен', 'потусторонний покровитель', 'расширенный список заклинаний']);
      const briefRules = {
        'волна дикой магии': 'После заклинания от 1-го круга Мастер может попросить к20. На 1 бросьте по таблице Дикой магии.',
        'поток хаоса': 'Преимущество на одну атаку, проверку или спасбросок. Возврат после продолжительного отдыха или волны по решению Мастера.',
        'адское сопротивление': 'Сопротивление урону огнём.',
        'дьявольское наследие': 'Даёт расовые заклинания. Доступные применения видны в списке заклинаний.',
      };
      function addFeature(name, desc, source = 'Класс') {
        const key = norm(name);
        if (!key || features.has(key)) return;
        const text = Array.isArray(desc) ? desc.map(part => typeof part === 'string' ? part : part?.p || part?.h).filter(Boolean).join('\n') : String(desc || '');
        const match = resources.find(resource => norm(resource.name) === key);
        if (match && text) resourceTexts.set(match.id, text);
        const brief = briefRules[key] || text.match(/^.*?[.!?](?=\s|$)/)?.[0] || text.split('\n')[0];
        const summary = brief.length <= 165 ? brief : brief.slice(0, 164).replace(/\s+\S*$/u, '') + '…';
        const capitalized = name === name.toUpperCase() ? name[0].toUpperCase() + name.slice(1).toLowerCase() : name;
        const priority = briefRules[key] || match ? 0 : source === 'Предыстория' ? 3 : key === 'тёмное зрение' ? 2 : 1;
        features.set(key, { name: capitalized, key, text, brief: summary, priority, source });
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
      const bg = BG_FEATURES[record.backgroundFeature?.from || c.background];
      if (bg) addFeature(bg.title, bg.paras || bg.text, 'Предыстория');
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
      const sourceStyle = {'Класс':'class','Подкласс':'class','Раса':'race','Черта':'race','Предыстория':'background'};
      function featureText(feature) {
        return E('div', 'cls-rules-full', ...(feature.text || 'Нет описания в локальном справочнике.').split('\n')
          .filter(Boolean).map(line => E('p', 'cls-rules-p', line)));
      }
      function featureRow(feature) {
        return E('article', 'hs-feature-row is-' + (sourceStyle[feature.source] || 'class'),
          E('div', 'hs-feature-head',
            b(feature.name, event => {
              const { body } = openRuleDialog(feature.name, event.currentTarget);
              body.append(E('h2', 'cls-rules-title', feature.name), E('p', 'cls-rules-meta', feature.source), featureText(feature));
            }, 'cls-rule-link', { 'aria-haspopup': 'dialog' }),
            E('span', 'hs-source', feature.source)),
          feature.brief ? E('p', 'hs-muted', feature.brief) : null);
      }
      const visibleFeatures = orderedFeatures.filter(feature => !referenceOnly.has(feature.key));
      const featurePanel = card('Умения и особенности', row(b('Все умения', event => {
        const { body } = openRuleDialog('Все умения и особенности', event.currentTarget);
        body.append(E('h2', 'cls-rules-title', 'Все умения и особенности'));
        const bySource = new Map();
        for (const feature of orderedFeatures) {
          if (!bySource.has(feature.source)) bySource.set(feature.source, []);
          bySource.get(feature.source).push(feature);
        }
        for (const [source, entries] of bySource) body.append(E('section', 'hs-feature-list',
          E('h3', 'cls-rules-h', source),
          ...entries.map(feature => details(feature.name, featureText(feature)))));
      }, 'hs-btn', { 'aria-haspopup': 'dialog' }),
      b('Добавить умение', event => addManualFeature(event.currentTarget), 'cls-rule-link', { 'aria-haspopup': 'dialog' })),
      E('div', 'hs-feature-list', ...visibleFeatures.map(featureRow)));
      const resourceBar = el('div', { class: 'hs-resource-strip', 'data-testid': 'sheet-resources',
        role: 'group', 'aria-label': 'Ресурсы класса' });
      for (const resource of resources) {
        const { id, name, max, rest } = resource;
        const used = count(p.resourcesUsed[id], max);
        const manual = id.startsWith('custom:');
        const recovery = rest === 'day' ? 'Восстанавливается вручную кнопкой +'
          : REST_LABEL[rest] || rest;
        const description = resourceTexts.get(id);
        const remaining = max === Infinity ? '∞' : (max - used) + '/' + max;
        const label = name + ' · ' + remaining;
        const read = b(label, event => {
          const { dialog, body } = compactDialog(name, event.currentTarget);
          if (recovery) body.append(E('p', 'cls-rules-meta', recovery));
          if (description) body.append(E('p', 'hs-description', description));
          if (manual) body.append(b('Удалить счётчик', () => {
            change(play => {
              play.manualResources = play.manualResources.filter(entry => entry.id !== id);
              delete play.resourcesUsed[id];
            });
            dialog.addEventListener('close', () => focusButton('Добавить ручной счётчик'), { once: true });
            dialog.close();
          }, 'hs-btn hs-danger'));
        }, 'hs-btn hs-resource-name', { 'aria-haspopup': 'dialog' });
        resourceBar.append(E('div', 'hs-resource-chip', read,
          max === Infinity ? null : b('−', () => change(play => play.resourcesUsed[id] = used + 1), 'hs-btn',
            { ...(used >= max ? { disabled: true } : {}), 'aria-label': 'Потратить: ' + name }),
          max === Infinity ? null : b('+', () => change(play => play.resourcesUsed[id] = used - 1), 'hs-btn',
            { ...(used === 0 ? { disabled: true } : {}), 'aria-label': 'Вернуть: ' + name })));
      }
      resourceBar.append(b('Добавить ручной счётчик', event => {
        const { dialog, body } = compactDialog('Добавить ручной счётчик', event.currentTarget);
        const name = txt('Название ресурса');
        name.required = true;
        const max = num('Максимум', 1, 1, 999);
        const rest = select('Восстановление', [['short', 'Короткий отдых'], ['long', 'Продолжительный отдых']], 'long');
        const form = el('form', { class: 'hs-compact-form' }, field('Название', name),
          field('Максимум', max), field('Восстановление', rest),
          el('button', { type: 'submit', class: 'hs-btn hs-primary' }, 'Добавить'));
        form.addEventListener('submit', event => {
          event.preventDefault();
          if (!name.value.trim()) { name.focus(); return; }
          change(play => play.manualResources.push({
            id: 'custom:' + Date.now(), name: name.value.trim(),
            max: Math.max(1, count(max.value, 999)), rest: rest.value,
          }));
          dialog.addEventListener('close', () => focusButton('Добавить ручной счётчик'), { once: true });
          dialog.close();
        });
        body.append(form);
        name.focus();
      }, 'hs-btn', { 'aria-haspopup': 'dialog' }));
      strip.append(resourceBar);
      body=[featurePanel,card('Выборы и владения',...['feature','feat','language','tool','weapon','armor'].map(pool=>details(({feature:'Умения',feat:'Черты',language:'Языки',tool:'Инструменты',weapon:'Оружие',armor:'Доспехи'})[pool],...((record.grants||[]).filter(g=>g.pool===pool).map(g=>E('div','hs-item',String(g.value)))))))];
      feature=body;
    }
    {
      record.equipment ||= {items:[],coins:{gp:0,sp:0,cp:0}};record.equipment.items ||= [];record.equipment.coins ||= {gp:0,sp:0,cp:0};const eq=record.equipment,items=eq.items,coins=eq.coins;
      const searchInput = txt('Поиск каталога', search);
       const normalize = value => String(value || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');
       const query = normalize(search).trim();
       const matches = item => normalize(item.name + ' ' + (item.nameEn || '') + ' ' + (item.book || '')).includes(query);
       const seen = new Set();
       const cat = (query ? [...ITEMS, ...INVENTORY_CATALOG] : ITEMS)
         .filter(item => {
           if (!matches(item) || seen.has(item.id)) return false;
           seen.add(item.id);
           return true;
         }).slice(0, 60);
       const picker = select('Предмет', cat.map(item => [
         item.id, item.catalogId ? `${item.name} · ${item.book}` : `${item.name} · ${item.cost}`,
       ]), cat[0]?.id);
       const qty = num('Количество', 1, 1, 999), customName = txt('Свой предмет'), customWeight = num('Вес единицы', 0, 0, 10000);
       customWeight.step = '0.1';
      const addItem = (purchase, opener) => {
        const tpl = TEMPLATES.find(t => t.id === picker.value);
        if (tpl) { openTemplateDialog(tpl, opener, entry => change(() => items.push(entry))); return; }
        const item = itemById(picker.value);
        if (!item) return;
        const n = Math.max(1, count(qty.value, 999));
        const price = item.costGp * n;
        const after = purchase && Number.isFinite(item.costGp) ? spendCoins(coins, gpToCoins(price)) : null;
        if (purchase && !after) { toast('Недостаточно денег или нет цены', 'error'); return; }
        change(() => {
          const old = items.find(entry => !entry.custom && entry.id === item.id);
          if (old) old.qty += n;
          else items.push({ id: item.id, qty: n, source: 'play', equipped: false });
          if (purchase) eq.coins = after;
        });
      };
      const denominations = [['pp','пм','Платиновые'], ['gp','зм','Золотые'], ['ep','эм','Электрумовые'],
        ['sp','см','Серебряные'], ['cp','мм','Медные']];
      const inputs = denominations.map(([key, abbr, label]) => {
        const input = txt(label);
        input.placeholder = '0';
        input.addEventListener('keydown', event => {
          if (event.key === 'Enter') { event.preventDefault(); calculateCoins(false); }
        });
        return { key, input, field: field(abbr, input) };
      });
      function calculateCoins(add) {
        const quantities = Object.fromEntries(inputs.map(({ key, input }) => [key, input.value.trim() ? amount(input.value) : 0]));
        if (Object.values(quantities).includes(null)) { toast('Введите количество монет или выражение, например 2+3', 'error'); return; }
        if (!Object.values(quantities).some(Boolean)) return;
        const next = add ? Object.fromEntries(denominations.map(([key]) => [key, (coins[key] || 0) + quantities[key]]))
          : spendCoins(coins, quantities);
        if (!next) { toast('Недостаточно монет', 'error'); return; }
        change(() => eq.coins = next);
      }
      body=[card('Монеты',
        E('div', 'hs-coin-inputs', ...inputs.map(entry => entry.field)),
        row(b('− Потратить', () => calculateCoins(false)), b('+ Добавить', () => calculateCoins(true))),
        E('div', 'hs-coin-balances', ...denominations.map(([key, abbr]) => E('span', '', String(coins[key] || 0) + ' ' + abbr)))),
        card(`Снаряжение · ${fmtWeight(totalWeight(items)+P.coinWeight(coins))} / ${fmtWeight(carryCapacity(record.stats?.str, record.raceId))}`,...items.map((entry,i)=>{const item=itemById(entry.id);const baseOrig=entry.templateOriginalName?null:(item?.originalName||originalByNameEn.get(item?.nameEn)||null);const tpls=baseOrig?templatesForBase(baseOrig):[];const resolved=resolveInventoryItem(entry);const status=[resolved?itemStats(resolved):'',resolved?.group?ITEM_GROUPS[resolved.group]?.name:null,resolved?.damageType?`тип урона: ${resolved.damageType}`:null,resolved?.magicBonus&&resolved.category!=='shield'?`+${resolved.magicBonus}`:null,resolved?.attunement].filter(Boolean).join(' · ');return E('div','hs-item',E('div','hs-grow',E('strong','',entryName(entry)),E('small','hs-muted',status||(resolved?(resolved.catalogId?resolved.book:''):'Свой предмет')),resolved?.templateMeta?.appliesTo?E('small','hs-muted','Шаблон: '+resolved.templateMeta.appliesTo):null,
           resolved?.catalogId ? b('Правила', event => showCompendiumEntry('items', resolved.catalogId, event.currentTarget)) : null),E('span','',`×${entry.qty}`),row(b('−',()=>change(()=>{entry.qty-=1;if(entry.qty<=0)items.splice(i,1); })),b('+',()=>change(()=>entry.qty+=1)),['armor','shield'].includes(resolved?.category)?b(entry.equipped?'Снять':'Надеть',()=>change(()=>eq.items=setEquipped(items,entry,!entry.equipped))):null,tpls.length?b('Применить шаблон / зачаровать',event=>openTemplatePicker(tpls,{baseItemOriginalName:baseOrig,qty:entry.qty},event.currentTarget,neu=>change(()=>{items[i]={...neu,equipped:entry.equipped};}))):null));})),card('Добавить предмет',row(searchInput,b('Искать',()=>{search=searchInput.value;render()})),picker,row(qty,b('Добавить',event=>addItem(false,event.currentTarget)),b('Купить',event=>addItem(true,event.currentTarget))),details('Свой предмет',row(customName,customWeight,b('Добавить',()=>{if(customName.value.trim())change(()=>items.push({id:null,custom:{weightLb:Math.max(0,Number(customWeight.value)||0)},name:customName.value.trim(),qty:1,source:'play'}))}))))];
      inventory=body;
    }
    if(overlay==='profile'){
      const note=el('textarea',{class:'hs-input hs-textarea','aria-label':'Заметки',placeholder:'Запишите события приключения...'},p.notes);note.addEventListener('change',()=>{P.initPlay(record).notes=note.value;save().catch(()=>{});});
      body=[card('Прокачка',
        E('p','hs-muted',lvl===20?'Достигнут 20 уровень':`Уровень ${lvl} → ${lvl+1} · по вехам`),
        lvl<20?b('Повысить уровень',startLevelUp,'hs-btn hs-primary'):null),card('История уровней',...(record.levels||[]).map((entry,i)=>details(`Уровень ${i+1}`,entry.hp?E('p','hs-muted',`Хиты: ${entry.hp.value??'—'}`):null,entry.choices?.notes?E('p','hs-description',String(entry.choices.notes)):null,...((record.grants||[]).filter(g=>g.level===i+1&&i>0).map(g=>E('p','hs-muted',g.pool==='spell'?(getSpellById(g.value)?.name||String(g.value)):g.pool==='feat'?(FEATS.find(f=>f.id===g.value)?.name||String(g.value)):String(g.value))))))),card('Биография',E('p','',c.background||'Предыстория не указана'),E('p','hs-muted',c.alignment||'')),card('Заметки',note,b('Сохранить заметки',()=>change(p=>p.notes=note.value)))];
      profileBody=[feature[1],...body];
    }
    const keyFor=x=>`${x.closest('[data-testid]')?.dataset.testid||''}:${x.querySelector('summary')?.textContent?.replace(/ ✓/g,'')}`;
    const oldDetails=new Map([...container.querySelectorAll('.hs-details')].map(x=>[keyFor(x),x.open]));
    const previousOverlay=(container.querySelector('.hs-modal')||container.querySelector('.hs-drawer'))?.dataset.testid;
    const active=document.activeElement;const focusZone=active?.closest('[data-testid]')?.dataset.testid,focusLabel=active?.getAttribute('aria-label')||active?.textContent;
    for(const x of container.querySelectorAll('[data-scroll-zone]'))if(x.offsetWidth&&x.offsetHeight)scrollPositions.set(x.dataset.scrollZone,x.scrollTop);
    const marked=(node,id)=>{if(node)node.dataset.testid=id;return node};
    const column=(name,id,...nodes)=>{const x=E('section',`hs-col hs-${name}`,...nodes.filter(Boolean));x.dataset.testid=id;x.dataset.scrollZone=name;return x};
    const skillsPane=marked(E('div','hs-skill-group',...ability),'sheet-skills');skillsPane.dataset.scrollZone='skills';const left=column('left','sheet-left',hpPanel,skillsPane);
    const middle=column('center','sheet-center',marked(feature[0],'sheet-features'),
      artificerPanel(record,{E,b,num,select,card,row,details,change,rollDice:P.rollDice}));
    const rangerCard = hasRangerCompanion(record) ? companionCard('ranger', rangerForms(rangerVariant(record))) : null;
    const familiarCard = companionCard('familiar', familiarForms(record));
    const hasCompanions = Boolean(rangerCard || familiarCard);
    if (!hasCompanions && actionTab === 'companions') actionTab = 'weapons';
    const actionTabs = [['weapons','Оружие'], ['magic','Заклинания'], ...(hasCompanions ? [['companions','Фамильяр']] : [])];
    const rightTabs=E('div','hs-action-tabs',...actionTabs.map(([key,label])=>b(label,()=>{actionTab=key;mobile=key==='magic'?'magic':'fight';render()},`hs-action-tab ${actionTab===key?'active':''}`,{'aria-pressed':String(actionTab===key)})),b(defaultAction===actionTab?'★':'☆',()=>{defaultAction=actionTab;change(p=>p.defaultAction=actionTab)},'hs-btn hs-default',{'aria-pressed':String(defaultAction===actionTab),'aria-label':defaultAction===actionTab?'Эта вкладка открывается первой':'Открывать эту вкладку первой',title:defaultAction===actionTab?'Эта вкладка открывается первой':'Нажмите, чтобы открывать эту вкладку первой'}));
    const weapons=marked(battle[2],'sheet-weapons');weapons.hidden=actionTab!=='weapons';const spells=marked(magic[0],'sheet-magic');spells.hidden=actionTab!=='magic';
    const companions = hasCompanions ? marked(E('section', 'hs-companions', ...[rangerCard,familiarCard].filter(Boolean)), 'sheet-companions') : null;
    if (companions) companions.hidden = actionTab !== 'companions';
    const right = column('right', 'sheet-right', rightTabs, weapons, spells, companions);
    const inlineInventory = bagVisible() ? [] : inventory;
    const equipment = column('equipment', 'sheet-equipment', ...inlineInventory);
    const grid=E('div','hs-body hs-workspace',left,middle,right,equipment);grid.dataset.mobile=mobile;
    const page=E('div','hs-sheet',header,status,el('div',{class:'hs-roll-result','aria-live':'polite',...(!lastRoll ? { hidden: true } : {})},lastRoll),grid,nav);page.dataset.mobile=mobile;
    if(bagVisible()){
      const pane=E('aside','hs-drawer',E('div','hs-overlay-head',E('h2','','Сумка'),b(bagPinned?'Открепить':'Закрепить',()=>{bagPinned=!bagPinned;render()},'hs-btn',{'aria-pressed':String(bagPinned),title:bagPinned?'Открепить сумку от рабочего пространства':'Оставлять сумку открытой при открытии других окон'}),b('Закрыть',closeBag,'hs-btn',{'aria-label':'Закрыть'})),...inventory.filter(Boolean));pane.setAttribute('role','dialog');pane.setAttribute('aria-label','Сумка');pane.setAttribute('aria-modal',String(!desktop()));pane.dataset.testid='sheet-bag';pane.dataset.scrollZone='bag';
      const layer=E('div','hs-overlay hs-bag-layer',pane);page.classList.add('hs-bag-open');if(bagPinned)page.classList.add('hs-bag-docked');grid.append(layer);
    }
    if(overlay&&overlay!=='bag'){
      const labels={profile:'Персонаж и владения',rest:'Короткий отдых',death:'Спасброски от смерти',prepare:'Подготовка заклинаний',dice:'Кубики'};
      const content=overlay==='rest'?[battle[3]]:overlay==='death'?[battle[1]]:overlay==='dice'?[roller]:profileBody;
      const pane=E('aside','hs-modal',E('div','hs-overlay-head',E('h2','',labels[overlay]),b('Закрыть',hide,'hs-btn',{'aria-label':'Закрыть'})),...content.filter(Boolean));pane.setAttribute('role','dialog');pane.setAttribute('aria-label',labels[overlay]);pane.dataset.testid=`sheet-${overlay}`;pane.dataset.scrollZone=overlay;
      const layer=E('div','hs-overlay',pane);layer.addEventListener('click',e=>{if(e.target===layer)hide()});pane.setAttribute('aria-modal','true');page.append(layer);
    }
    page.addEventListener('keydown',e=>{if(e.key==='Escape'&&(overlay||bagVisible())){e.preventDefault();hide();return}if(e.key==='Tab'&&overlay&&(overlay!=='bag'||!desktop())){const pane=page.querySelector(`[data-testid="sheet-${overlay}"]`);const items=[...(pane?.querySelectorAll('button:not([disabled]),input,select,textarea,summary')||[])].filter(x=>x.offsetWidth>0);if(!items.length)return;const first=items[0],last=items.at(-1);if(e.shiftKey&&(document.activeElement===first||!pane.contains(document.activeElement))){e.preventDefault();last.focus()}else if(!e.shiftKey&&(document.activeElement===last||!pane.contains(document.activeElement))){e.preventDefault();first.focus()}}});
    container.replaceChildren(page);for(const d of container.querySelectorAll('.hs-details')){const key=keyFor(d);if(oldDetails.has(key))d.open=oldDetails.get(key)}
    if(overlay&&previousOverlay!==`sheet-${overlay}`)page.querySelector(`[data-testid="sheet-${overlay}"] .hs-overlay-head .hs-btn:last-child`)?.focus();else if(focusZone&&focusLabel&&active?.tagName==='BUTTON'){const zone=[...page.querySelectorAll('[data-testid]')].find(x=>x.dataset.testid===focusZone);[...(zone?.querySelectorAll('button')||[])].find(x=>(x.getAttribute('aria-label')||x.textContent)===focusLabel&&x.offsetWidth>0&&!x.disabled)?.focus({preventScroll:true})}
    for(const x of container.querySelectorAll('[data-scroll-zone]'))if(scrollPositions.has(x.dataset.scrollZone)&&x.offsetWidth&&x.offsetHeight)x.scrollTop=scrollPositions.get(x.dataset.scrollZone);
    const bagLayer=page.querySelector('.hs-bag-layer');if(bagLayer)bagLayer.classList.toggle('hs-bag-behind-modal',overlay!=='bag');
    const updateBagMode=()=>{if(!bagLayer)return;const bag=bagLayer.querySelector('.hs-drawer');bag.setAttribute('aria-modal',String(!desktop()));bag.setAttribute('aria-hidden',String(!desktop()&&overlay!=='bag'))};
    updateBagMode();

    for(const scroll of [skillsPane,middle,right])scroll.addEventListener('scroll',()=>{if(!matchMedia('(max-width:900px)').matches)return;if(scroll.scrollTop<10){hpManual=false;if(hpCompact){hpCompact=false;hpPanel.classList.remove('hs-hp-compact')}}else if(scroll.scrollTop>80&&!hpManual&&!hpCompact){hpCompact=true;hpPanel.classList.add('hs-hp-compact')}},{passive:true});
  };render();
}






