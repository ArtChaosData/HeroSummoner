/** Game branches, schema v6. Base character stays at level 1; game snapshots own all mutable mechanical state. */
import { migrateCharacter, normalizeInventoryItem } from './character.js';
const clone = x => structuredClone(x);
export const newId = () => globalThis.crypto.randomUUID();
const object = o => !!o && typeof o === 'object' && !Array.isArray(o);
const texts = v => typeof v === 'string';
const optionalText = v => v == null || texts(v);
const int = (v,min,max) => Number.isSafeInteger(v) && v >= min && v <= max;
const classes = new Set(['artificer','barbarian','bard','cleric','druid','fighter','monk','paladin','ranger','rogue','sorcerer','warlock','wizard']);
const statuses = new Set(['draft','active','dead','archive']);
const strip = record => {
  const {games,id,createdAt,updatedAt,name,playerName,portrait,alignment,favorite,status,_revision,_wizardState,_characterId,_gameName,_gameType,_legacy,...mechanics} = record;
  return clone(mechanics);
};
export function normalizeCharacter(raw) {
  const rec=migrateCharacter(clone(raw));
  if (!rec) return rec;
  rec.schemaVersion=6;
  // Сессия 1: собранные экземпляры предметов из шаблонов — нормализация базы и снимков игр
  // (старые записи без новых полей normalizeInventoryItem не трогает; идемпотентно).
  if (rec.equipment?.items) rec.equipment.items=rec.equipment.items.map(normalizeInventoryItem);
  for (const g of rec.games||[]) if (g?.state?.equipment?.items) g.state.equipment.items=g.state.equipment.items.map(normalizeInventoryItem);
  if (!Array.isArray(rec.games)) {
    rec.games=[];
    if (rec.status !== 'draft') rec.games.push(makeGame(rec,{name:'Основная',preserve:true,id:`game-${rec.id || newId()}`}));
  }
  return rec;
}
export function makeGame(base,{name='Новая игра',type='campaign',advancement='milestone',preserve=false,id=newId()}={}) {
  if (!preserve && (base.levels||[]).length!==1) throw Error('Невозможно создать игру: отсутствует снимок 1-го уровня.');
  if (!['campaign','oneshot'].includes(type) || !['milestone','xp'].includes(advancement)) throw Error('Некорректные параметры игры.');
  if (!texts(name) || !name.trim() || name.trim().length > 500) throw Error('Введите название игры до 500 символов.');
  const state=strip(base);
  if (!preserve) {
    state.hp.current=state.hp.max;
    state.play={experience:0,advancement};
    state.xp=0; state.advancement=advancement;
  } else {
    state.play ||= {};
    state.play.advancement ||= state.advancement || advancement;
    state.play.experience ??= state.xp || 0;
  }
  return {id,name:String(name).trim()||'Новая игра',type,createdAt:Date.now(),updatedAt:Date.now(),state};
}
export function projectGame(base,game) {
  if (!base||!game) return undefined;
  return {...clone(game.state),id:game.id,_characterId:base.id,_revision:game.revision??null,_gameName:game.name,_gameType:game.type,
    name:base.name,portrait:base.portrait,alignment:base.alignment,playerName:base.playerName,
    favorite:base.favorite,status:base.status,createdAt:game.createdAt,updatedAt:game.updatedAt,schemaVersion:6};
}
export function updateGame(base,projection) {
  const game=base.games.find(g=>g.id===projection.id);
  if (!game || projection._characterId!==base.id) throw Error('Игра не найдена.');
  if ((projection._revision ?? null) !== (game.revision ?? null)) {
    const error = Error('Игра уже изменена в другой вкладке. Ваши изменения остались в этом листе.');
    error.name = 'RevisionConflict';
    throw error;
  }
  game.revision = newId();
  game.state=strip(projection);
  game.updatedAt=base.updatedAt=Date.now();
  return base;
}
export const exportPayload = chars => ({format:'HeroSummoner',version:3,characters:chars});
export const portraitTypes = ['image/png','image/jpeg','image/webp','image/gif','image/bmp','image/avif','image/svg+xml'];
export function validateImport(input, {skipPortraits=false}={}) {
  const parsed=typeof input==='string'?JSON.parse(input,(k,v)=>['__proto__','constructor','prototype'].includes(k)?undefined:v):clone(input);
  let chars=Array.isArray(parsed)?parsed:parsed?.characters;
  if (!Array.isArray(chars) && object(parsed) && (parsed.classId||parsed.class||parsed.status==='draft')) chars=[parsed];
  if (!Array.isArray(chars)||!chars.length||chars.length>1000) throw Error('Не найден список персонажей либо он слишком большой.');
  const numbers = x => object(x) && Object.values(x).every(n=>int(n,0,999999999));
  const validGrants = a => Array.isArray(a) && a.every(g=>object(g)&&object(g.source)&&texts(g.source.type)&&texts(g.pool)&&(texts(g.value)||Number.isFinite(g.value)));
  const validCompanions = entries => entries == null || object(entries) && Object.entries(entries).every(([kind, entry]) =>
    ['ranger','familiar'].includes(kind) && object(entry) && texts(entry.formId) && int(entry.current,0,999999999)
    && optionalText(entry.spirit) && (entry.dismissed == null || typeof entry.dismissed === 'boolean'));
  const validPlay = p => object(p)
    && validCompanions(p.companions)
    && ['tempHp','deathSuccess','deathFailure','usedHitDice','exhaustion','experience'].every(k=>p[k]==null||int(p[k],0,999999999))
    && ['notes','concentration'].every(k=>optionalText(p[k]))
    && ['stable','dead','inspiration'].every(k=>p[k]==null||typeof p[k]==='boolean')
    && (p.advancement==null||['milestone','xp'].includes(p.advancement))
    && ['slotsUsed','resourcesUsed'].every(k=>p[k]==null||numbers(p[k]))
    && (p.conditions==null||Array.isArray(p.conditions)&&p.conditions.every(texts))
    && (p.prepared==null||Array.isArray(p.prepared)&&p.prepared.every(Number.isFinite))
    && (p.customSpells==null||Array.isArray(p.customSpells))
    && (p.manualFeatures==null||Array.isArray(p.manualFeatures)&&p.manualFeatures.every(f=>object(f)&&texts(f.name)&&texts(f.description)))
    && (p.manualResources==null||Array.isArray(p.manualResources)&&p.manualResources.every(r=>object(r)&&texts(r.id)&&texts(r.name)&&int(r.max,1,999999999)&&optionalText(r.rest)));
  const validLabels = labels => labels==null||object(labels)&&Object.values(labels).every(optionalText);
  // Сессия 1: новые поля собранных экземпляров (templateOriginalName/baseItemOriginalName/choices/displayName)
  // допускаются у любой записи инвентаря; битые типы — отбраковка импорта.
  const validItem = i => object(i)&&optionalText(i.name)&&int(i.qty,1,999999999)
    &&optionalText(i.templateOriginalName)&&optionalText(i.baseItemOriginalName)&&optionalText(i.displayName)
    &&(i.choices==null||(object(i.choices)&&optionalText(i.choices.damageType)));
  const stateValid=(s,label) => {
    if(!object(s)||!classes.has(s.classId)||!validLabels(s.labels)||!Array.isArray(s.levels)||!s.levels.length||s.levels.length>20||!s.levels.every((l,i)=>object(l)&&l.level===i+1&&(!l.classId||l.classId===s.classId))||!validGrants(s.grants)) throw Error(`${label}: повреждены уровни или владения.`);
    if(!object(s.stats)||!['str','dex','con','int','wis','cha'].every(k=>int(s.stats[k],1,30))) throw Error(`${label}: некорректные характеристики.`);
    if(!object(s.hp)||!int(s.hp.max,1,999999999)||!int(s.hp.current,0,s.hp.max)) throw Error(`${label}: некорректные хиты.`);
    if(s.equipment!=null&&(!object(s.equipment)||!Array.isArray(s.equipment.items)||s.equipment.items.some(i=>!validItem(i))||(s.equipment.coins!=null&&!numbers(s.equipment.coins)))) throw Error(`${label}: повреждено снаряжение.`);
    const art=s.play?.artificer;
    if (art != null && (!object(art) || (art.active !== undefined && (!Array.isArray(art.active) || !art.active.every(x=>object(x)&&texts(x.name)&&texts(x.key)))))) throw Error(label+': повреждены данные инфузий Изобретателя.');
    if(s.play!=null&&!validPlay(s.play)) throw Error(`${label}: повреждён игровой прогресс.`);
  };
  return chars.map((raw,i)=>{
    const label=`Персонаж ${i+1}`;
    if(!object(raw)||typeof raw.name!=='string'||raw.schemaVersion>6||raw._characterId||(!raw.classId&&!raw.class&&raw.status!=='draft')) throw Error(`${label}: неизвестный формат.`);
    if(raw.id!=null&&(typeof raw.id!=='string'||raw.id.length>200)) throw Error(`${label}: неверный идентификатор.`);
    if (raw.portrait != null && !portraitTypes.some(type => typeof raw.portrait === 'string' && raw.portrait.toLowerCase().startsWith('data:'+type+';base64,'))) {
      if (!skipPortraits) { const error=Error(label+': неподдерживаемый портрет.'); error.name='UnsupportedPortrait'; throw error; }
      raw.portrait=null;
      if(object(raw._wizardState)) raw._wizardState.portrait=null;
    }
    let rec;
    try {rec=normalizeCharacter({...raw,id:raw.id||newId()});} catch {throw Error(`${label}: не удалось восстановить запись.`);}
    rec.status ||= 'active';
    if (!statuses.has(rec.status)||!optionalText(rec.playerName)||!optionalText(rec.alignment)||!validLabels(rec.labels)) throw Error(`${label}: повреждены основные сведения.`);
    // Draft snapshots may have incomplete mechanics but never expose a game.
    if(rec.status==='draft') {if(rec.games.length||!validGrants(rec.grants)||!Array.isArray(rec.levels)||!object(rec.stats)||(rec._wizardState!=null&&!object(rec._wizardState)))throw Error(`${label}: повреждён черновик.`);return rec;}
    stateValid(rec,label);
    if(!rec.games.length||rec.games.length>1000)throw Error(`${label}: нет игр или их слишком много.`);
    rec.games.forEach(g=>{if(!object(g)||typeof g.id!=='string'||!g.id||g.id.length>200||typeof g.name!=='string'||!g.name.trim()||g.name.length>500||!['oneshot','campaign'].includes(g.type))throw Error(`${label}: повреждена игра.`);stateValid(g.state,`${label}, игра «${g.name}»`);});
    return rec;
  });
}
export function avoidCollisions(imported,existing) {
  const ids=new Set(existing.flatMap(c=>[c.id,...(c.games||[]).map(g=>g.id)]));
  const unique=id=>{if(!id||ids.has(id)||! /^[\w.-]+$/.test(id)) id=newId(); ids.add(id);return id;};
  return imported.map(source=>{const rec=clone(source),old=rec.id;rec.id=unique(rec.id);if(old!==rec.id&&rec._wizardState)rec._wizardState._charId=rec.id;for(const game of rec.games)game.id=unique(game.id);return rec;});
}
