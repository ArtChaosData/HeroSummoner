import { progressionValue, spellSlotsAt, spellAbility, HIT_DICE, XP_THRESHOLDS, abilityMod } from './levelup.js';
export { HIT_DICE, XP_THRESHOLDS as XP };
import { expansionResources } from './data/subclass-expansion.js';
import { FEATURE_RESOURCES, resourceCount } from './data/feature_resources.js';
import { equipProfs, equippedArmor, isProficient, itemById, resolveInventoryItem } from './equipment.js';
import { characterLevel } from './character.js';
import { SPELLS, getSpellById } from './data/spells.js';
import { CLASS_FEATURES, featureName, isOptionalFeature } from './data/class_features.js';
import { PROG_TCEPLAIN } from './data/class_progression.js';
import { CLASS_FEATURE_DESCRIPTIONS } from './data/class_feature_descriptions.js';
import { expansionRaceEdition } from './data/race-expansion.js';
import { RACE_TRAITS } from './data/race_traits.js';
import { INVOCATIONS } from './data/warlock_invocations.js';
import { METAMAGIC } from './data/metamagic.js';
import { RULES } from './data/rules_text.js';
import { featPassive } from './feats-mech.js';
import { racialSpellAbility } from './spell-groups.js';
import {casterResources,casterFixedPrepared,casterSpellModes,castCasterSpell} from './caster-fixes.js';
export {casterSpellModes,castCasterSpell};
import {artificerResources,artificerRest,infusionWeaponEffects,activeArcaneArmor,armorModel} from './artificer.js';
import {hybridAttackAbility,hybridSpeedBonus,hybridResources,hybridFeatureNames,hybridChosenFeatures} from './hybrid-fixes.js';
import {martialResources,martialSpeedBonus,isKenseiWeapon,martialInitiativeBonus,martialChosenFeatures} from './martial-fixes.js';
export {martialInitiativeBonus};
export const mod = abilityMod;
export const sign = n => n>=0 ? `+${n}` : String(n);
export const CONDITIONS = ['Ослеплённый','Очарованный','Оглохший','Испуганный','Схваченный','Недееспособный','Невидимый','Парализованный','Окаменевший','Отравленный','Сбитый с ног','Опутанный','Ошеломлённый','Бессознательный'];
export const spellProfile = (id,sub) => ({bard:['known','cha'],wizard:['book','int'],cleric:['prepared','wis'],druid:['prepared','wis'],artificer:['prepared','int'],paladin:['prepared','cha'],ranger:['known','wis'],sorcerer:['known','cha'],warlock:['pact','cha']})[id] || (spellAbility(id,sub)?['known',spellAbility(id,sub)]:null);
export function initPlay(record) {
  const p = record.play ||= {};
  for (const [k,v] of Object.entries({tempHp:0,deathSuccess:0,deathFailure:0,stable:false,dead:false,usedHitDice:0,slotsUsed:{},resourcesUsed:{},manualResources:[],conditions:[],concentration:'',exhaustion:0,inspiration:false,experience:0,advancement:'milestone',notes:'',prepared:null,customSpells:[]})) if(p[k] == null && k!=='prepared') p[k]=v;
  record.hp ||= {max:1,current:1};
  return p;
}
export function damage(record, amount, critical=false) {
  const p=initPlay(record); let n=Math.max(0,Math.floor(Number(amount)||0)); if(!n||p.dead) return;
  const absorbed=Math.min(p.tempHp,n); p.tempHp-=absorbed;n-=absorbed;
  const old=record.hp.current??record.hp.max;
  if(n>=old+record.hp.max){record.hp.current=0;p.dead=true;p.stable=false;p.concentration='';return;}
  if(old===0&&n>0){if(p.stable){p.stable=false;p.deathSuccess=p.deathFailure=0;} p.deathFailure=Math.min(3,p.deathFailure+(critical?2:1)); if(p.deathFailure>=3)p.dead=true;}
  record.hp.current=Math.max(0,old-n);
  if(record.hp.current===0)p.concentration='';
}
export function heal(record, amount){const p=initPlay(record);if(p.dead)return;record.hp.current=Math.min(record.hp.max,(record.hp.current??record.hp.max)+Math.max(0,Math.floor(Number(amount)||0)));if(record.hp.current>0){p.deathSuccess=p.deathFailure=0;p.stable=false;}}
export function deathSave(record, roll){const p=initPlay(record);if(record.hp.current>0||p.dead||p.stable)return;if(roll===20){heal(record,1);return;}if(roll===1)p.deathFailure+=2;else if(roll>=10)p.deathSuccess++;else p.deathFailure++;if(p.deathFailure>=3){p.deathFailure=3;p.dead=true;}else if(p.deathSuccess>=3){p.stable=true;p.deathSuccess=p.deathFailure=0;}}
export const die = (sides,rnd=Math.random)=>Math.floor(rnd()*sides)+1;
export function rollDice(notation,rnd=Math.random){const m=String(notation).trim().replace(/к/gi,'d').match(/^(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?$/i);if(!m)return null;let n=Number(m[1]||1),s=Number(m[2]);if(n<1||n>100||s<2||s>1000)return null;const rolls=Array.from({length:n},()=>die(s,rnd));const bonus=Number(m[4]||0)*(m[3]==='-'?-1:1);return {rolls,bonus,total:rolls.reduce((a,b)=>a+b,bonus)};}
function col(record,name){return progressionValue(record.classId,name,characterLevel(record));}
export function spellSlots(record){return Object.fromEntries(spellSlotsAt(record.classId,characterLevel(record),record.labels?.subclass).map((n,i)=>[i+1,n]).filter(([,n])=>n>0));}
export function resources(record){const level=characterLevel(record);const p=initPlay(record);const env={level,pb:Math.ceil(level/4)+1,mods:Object.fromEntries(Object.entries(record.stats||{}).map(([k,v])=>[k,mod(v)])),colVal:n=>col(record,n)};
const list=Object.entries(FEATURE_RESOURCES).filter(([id,r])=>{const [type,key]=id.split(':');if(type==='class')return key===record.classId && (key!=='ranger'||(record.grants||[]).some(g=>String(g.value).includes('Предпочтительный противник')));if(type==='subclass')return key===record.subclassId;if(type==='race')return key===record.raceId;if(type==='feat')return (record.grants||[]).some(g=>g.pool==='feat'&&g.value===key);return false;}).map(([id,r])=>({id,name:id.split(':').at(-1)==='lucky'?'Везунчик':id.split(':').at(-1)==='martial-adept'?'Воинский адепт':id.split(':').at(-1),max:Number(resourceCount(r,env)?.value),rest:r.rest})).filter(r=>Number.isFinite(r.max)&&r.max>0);
if (record.raceId === 'goliath' && record.raceSource === 'MPMM') {
 const stone = list.find(resource => resource.id === 'race:goliath:Выносливость камня');
 if (stone) Object.assign(stone, { max: env.pb, rest: 'long' });
}
const add=(id,name,max,rest)=>{if(max>0)list.push({id,name,max,rest});};
if (record.raceId === 'kenku' && record.raceSource === 'MPMM') add('race:kenku:Память кенку','Память кенку',env.pb,'long');
if(record.classId==='monk')add('ki','Очки ци',level>=2?level:0,'short');
if(record.classId==='sorcerer')add('sorcery','Единицы чародейства',level>=2?level:0,'long');
if(record.classId==='fighter'){add('surge','Всплеск действий',level>=17?2:level>=2?1:0,'short');add('indomitable','Упорный',level>=17?3:level>=13?2:level>=9?1:0,'long');}
if(record.classId==='rogue'&&level>=20)add('stroke-of-luck','Удача',1,'short');
if(record.classId==='cleric')add('channel','Божественный канал',level>=18?3:level>=6?2:level>=2?1:0,'short');
if(record.classId==='paladin')add('channel','Божественный канал',level>=3?1:0,'short');
if(record.classId==='druid') { if(level===20)list.push({id:'wildshape',name:'Дикий облик',max:Infinity,rest:'short'}); else add('wildshape','Дикий облик',level>=2?2:0,'short'); }
if(record.classId==='barbarian'&&level===20)list.push({id:'class:barbarian:Ярость',name:'Ярость',max:Infinity,rest:'long'});
if(record.classId==='fighter'&&/мастер боевых искусств|мастер битвы|мастер боевых манёвров/i.test(record.labels?.subclass||'')&&level>=3)add('superiority',`Кости превосходства к${level>=18?12:level>=10?10:8}`,level>=15?6:level>=7?5:4,'short');
if(record.classId==='bard'&&level>=5){const b=list.find(r=>r.id.includes('Вдохновение'));if(b)b.rest='short';}
const entries=[...list,...casterResources(record),...artificerResources(record),...hybridResources(record),...martialResources(record),...expansionResources(record,level,env.pb),...p.manualResources];return entries.filter((r,i)=>!entries.slice(i+1).some(x=>x.id===r.id));}
export function rest(record,long=false,{nourished=false}={}){const p=initPlay(record);if(p.dead||((record.hp.current??0)<1&&(long||!p.stable)))return false;if(!long&&record.classId==='ranger'&&record.classVariant==='tce'&&characterLevel(record)>=10)p.exhaustion=Math.max(0,p.exhaustion-1);for(const r of resources(record)) if((long&&['short','long','longOrSlot'].includes(r.rest))||r.rest==='short')p.resourcesUsed[r.id]=0;if(!long&&record.classId==='sorcerer'&&characterLevel(record)>=20)p.resourcesUsed.sorcery=Math.max(0,(p.resourcesUsed.sorcery||0)-4);if(long||record.classId==='warlock')p.slotsUsed={};if(long){for(const key of Object.keys(p.resourcesUsed))if(key.startsWith('arcanum:')||key.startsWith('innate:'))delete p.resourcesUsed[key];record.hp.current=record.hp.max;p.tempHp=0;p.deathSuccess=p.deathFailure=0;p.stable=false;p.usedHitDice=Math.max(0,p.usedHitDice-Math.max(1,Math.floor(characterLevel(record)/2)));if(nourished)p.exhaustion=Math.max(0,p.exhaustion-1);p.concentration='';}artificerRest(record,long);return true;}
export const hasFeat=(record,id)=>(record.grants||[]).some(g=>g.pool==='feat'&&g.value===id);
export const pbFor=record=>Math.ceil(characterLevel(record)/4)+1;
const classSaves={bard:['dex','cha'],barbarian:['str','con'],fighter:['str','con'],wizard:['int','wis'],druid:['int','wis'],cleric:['wis','cha'],artificer:['con','int'],warlock:['wis','cha'],monk:['str','dex'],paladin:['wis','cha'],rogue:['dex','int'],ranger:['str','dex'],sorcerer:['con','cha']};
const abilityLabels={str:'Сила',dex:'Ловкость',con:'Телосложение',int:'Интеллект',wis:'Мудрость',cha:'Харизма'};
export function saveInfo(record,key){
 const lvl=characterLevel(record),p=record.play||{};
 const proficient=(classSaves[record.classId]||[]).includes(key)||(record.grants||[]).some(g=>g.pool==='save'&&[key,abilityLabels[key]].includes(g.value))||(record.classId==='monk'&&lvl>=14)||(record.classId==='rogue'&&lvl>=15&&key==='wis');
 const conscious=(record.hp?.current??1)>0&&!p.dead&&!p.conditions?.includes('Бессознательный');
 const aura=record.classId==='paladin'&&lvl>=6&&conscious?Math.max(1,mod(record.stats?.cha)):0;
 return {proficient,bonus:mod(record.stats?.[key])+(proficient?pbFor(record):0)+aura,aura};
}
export function halfCheckBonus(record,key){
 const lvl=characterLevel(record),pb=pbFor(record);
 if(record.classId==='bard'&&lvl>=2)return Math.floor(pb/2);
 if(record.classId==='fighter'&&lvl>=7&&['str','dex','con'].includes(key)&&(/champion/i.test(record.subclassId||'')||/чемпион/i.test(record.labels?.subclass||'')))return Math.ceil(pb/2);
 return 0;
}
export function passiveBonus(record,kind){return featPassive((record.grants||[]).filter(g=>g.pool==='feat').map(g=>g.value),kind);}
export function hitDieHealing(record,roll){const con=mod(record.stats?.con);return Math.max(hasFeat(record,'durable')?Math.max(2,2*con):0,roll+con);}
export function armorRestrictions(record){
 const profs=equipProfs(record.grants);
 const {armor,shield}=equippedArmor(record.equipment?.items);
 const equipped=[armor,shield].filter(Boolean);
 const untrained=equipped.some(i=>!isProficient(i,profs));
 const stealth=equipped.some(i=>i.stealthDisadv&&!(i.group==='medium'&&profs.mediumArmorMaster));
 return {untrained,stealth,canCast:!untrained};
}
export function infiltratorAdvantage(record,skill){
 return skill==='Скрытность'&&armorModel(record)==='Лазутчик'&&!!activeArcaneArmor(record);
}
export function armorDisadvantage(record,key,skill){const a=armorRestrictions(record);return (a.untrained&&['str','dex'].includes(key))||(a.stealth&&skill==='Скрытность');}

const assembledWeaponKey = entry => entry?.templateOriginalName
  ? `template:${JSON.stringify([entry.templateOriginalName, entry.baseItemOriginalName, entry.choices?.damageType])}`
  : null;

export function inventoryWeapon(entry) {
  const key = assembledWeaponKey(entry);
  const resolved = key ? resolveInventoryItem(entry) : itemById(entry.id);
  if (resolved?.category !== 'weapon') return null;
  const base = key ? itemById(resolved.id) : resolved;
  if (!base) return null;
  const item = key ? { ...base, magicBonus: resolved.magicBonus } : base;
  return { entry, item, name: (key && (entry.displayName || entry.name)) || item.name, key: key || item.id };
}

export function weaponAttack(record,item,{hands=1,otherWeapon=false,entry=null}={}){
 const stats=record.stats||{},str=mod(stats.str),dex=mod(stats.dex);
 const ranged=item.group?.includes('ranged'),finesse=item.properties?.some(p=>p.id==='finesse');
 const {armor,shield}=equippedArmor(record.equipment?.items);
 const monkWeapon=record.classId==='monk'&&!armor&&!shield&&(isKenseiWeapon(record,item)||item.name==='Короткий меч'||item.group==='simple-melee'&&!item.properties?.some(p=>['heavy','two-handed','two_handed'].includes(p.id)));
 const effect=infusionWeaponEffects(record,item,entry);
 const magicBonus=item.magicBonus ?? 0;
 const weaponBonus=magicBonus+effect.bonus;
 let abilityKey=hybridAttackAbility(record,item,(finesse||monkWeapon)?(str>=dex?'str':'dex'):ranged?'dex':'str',assembledWeaponKey(entry));
 if(record.classId==='artificer'&&record.labels?.subclass==='Боевой кузнец'&&characterLevel(record)>=3&&(effect.magic||magicBonus>0)&&mod(stats.int)>mod(stats[abilityKey]))abilityKey='int';
 const ability=mod(stats[abilityKey]);
 const proficient=isProficient(item,equipProfs(record.grants))===true;
 const style=name=>(record.grants||[]).some(g=>g.slot==='fighting_style'&&g.value===name);
 const dueling=style('Дуэлянт')&&!ranged&&hands===1&&!otherWeapon&&!item.properties?.some(p=>['two-handed','two_handed'].includes(p.id));
 return {bonus:ability+weaponBonus+(proficient?pbFor(record):0)+(style('Стрельба')&&ranged?2:0),damageBonus:ability+weaponBonus+(dueling?2:0),proficient,abilityKey,dueling};
}


/** Existing spell grants distinguish prepared choices, spellbook entries and fixed grants.
 * Legacy wizard gives automatic domain spells as a fixed subclass grant, without a slot.
 */
const innateTypes=['race','subrace','feat'];
const racialProgression={
 'tiefling':[['Thaumaturgy',1,0],['Hellish rebuke',3,2],['Darkness',5,2]],
 'elf-drow':[['Dancing lights',1,0],['Faerie fire',3,1],['Darkness',5,2]],
 'gnome-forest':[['Minor illusion',1,0]]
};
export function spellPreparation(record) {
 const p=initPlay(record),grants=(record.grants||[]).filter(g=>g.pool==='spell'&&Number.isFinite(Number(g.value))).slice();
 const raceKey=record.subraceId||record.raceId;
 for(const [name,start,castLevel] of racialProgression[raceKey]||[]){
  const spell=SPELLS.find(s=>s.nameEn.toLowerCase()===name.toLowerCase());
  if(spell&&characterLevel(record)>=start&&!grants.some(g=>Number(g.value)===spell.id&&innateTypes.includes(g.source?.type)))grants.push({pool:'spell',value:spell.id,source:{type:record.subraceId?'subrace':'race',id:raceKey},kind:'fixed'});
 }
 const featClass=record.levels?.[0]?.choices?.spellFeatClass?.['magic-initiate'];
 const classGrants=grants.filter(g=>!innateTypes.includes(g.source?.type)||(g.source?.type==='feat'&&g.source.id==='magic-initiate'&&featClass===record.classId));
 const fixed=new Set([...classGrants.filter(g=>['always_prepared','domain'].includes(g.slot)||(g.source?.type==='subclass'&&g.kind==='fixed')).map(g=>Number(g.value)),...casterFixedPrepared(record)]);
 const prepared=[...new Set((Array.isArray(p.prepared)?p.prepared:classGrants.filter(g=>g.slot==='prepared').map(g=>g.value)).map(Number))].filter(id=>Number.isFinite(id)&&!fixed.has(id));
 return {grants,classGrants,fixed,prepared};
}
export function innateSpellModes(record,id){
 const spell=getSpellById(Number(id));if(!spell)return [];
 const grants=spellPreparation(record).grants.filter(g=>Number(g.value)===Number(id)&&innateTypes.includes(g.source?.type));
 const modes=new Map();
 for(const g of grants){
  const source=g.source.id||g.source.type,key='innate:'+source+':'+id;
  const race= racialProgression[source]?.find(([n])=>n.toLowerCase()===spell.nameEn.toLowerCase());
  if(race&&characterLevel(record)<race[1])continue;
  const ritual=g.source.type==='feat'&&source==='ritual-caster';
  const limited=spell.level>0&&!ritual&&(!!race||source==='magic-initiate');
  const manual=spell.level>0&&!ritual&&!limited;
  const featClass=record.levels?.[0]?.choices?.spellFeatClass?.[source];
  const ability=g.source.type==='feat'?spellAbility(featClass):racialSpellAbility(source);
  modes.set(key,{key,source,label:g.source.type==='feat'?'Черта':'Раса',ability,ritual,limited,manual,castLevel:race?.[2]??spell.level,used:!!record.play?.resourcesUsed?.[key]});
 }
 return [...modes.values()];
}
export function castInnate(record,id,key){
 const mode=innateSpellModes(record,id).find(m=>m.key===key);
 if(!mode||mode.limited&&mode.used||!armorRestrictions(record).canCast)return false;
 const p=initPlay(record);if(mode.limited)p.resourcesUsed[key]=1;
 if(getSpellById(Number(id))?.concentration)p.concentration=getSpellById(Number(id)).name;
 return true;
}
export function unarmedAttack(record) {
  const str=mod(record.stats?.str),dex=mod(record.stats?.dex),level=characterLevel(record),pb=Math.ceil(level/4)+1;
  const {armor,shield}=equippedArmor(record.equipment?.items);
  const martial=record.classId==='monk'&&!armor&&!shield;
  const ability=martial?Math.max(str,dex):str;
  return {bonus:ability+pb,damage:martial?progressionValue('monk','Боевые искусства',level):hasFeat(record,'tavern-brawler')?'к4':null,damageBonus:ability};
}

/** Class movement bonuses are applied only while compatible armor is equipped. */
export function classSpeedBonus(record) {
 const level=characterLevel(record);
 const {armor,shield}=equippedArmor(record.equipment?.items);
 if(record.classId==='monk'&&!armor&&!shield)
   return Number.parseInt(progressionValue('monk','Скорость без доспехов',level),10)||0;
 if(record.classId==='barbarian'&&level>=5&&armor?.group!=='heavy')return 10;
 return hybridSpeedBonus(record)+martialSpeedBonus(record)+(record.classId==='paladin'&&record.labels?.subclass==='Клятва славы'&&level>=7?10:0);
}

export function classFeatureNames(record,className){
 return Array.from({length:characterLevel(record)},(_,i)=>hybridFeatureNames(record,i+1,(CLASS_FEATURES[className]?.[i+1]||[]).filter(f=>record.classVariant==='tce'||(!isOptionalFeature(f)&&!PROG_TCEPLAIN.includes(featureName(f)))).map(featureName))).flat();
}
export function racialFeatures(record,subraceLabel){
 const expansion = expansionRaceEdition(record.raceId, record.raceSource, record.raceVariant);
 if (expansion) {
   const selected = expansion.subraces?.find(subrace => subrace.name === (record.raceVariant || subraceLabel));
   return [...expansion.traits, ...(selected?.traits || [])].map(trait => ({ name: trait.title, text: [trait.text] }));
 }
 const race=RACE_TRAITS[record.raceId];if(!race)return [];
 const canonical={'elf-high':'Высший эльф','elf-wood':'Лесной эльф','elf-drow':'Тёмный эльф (дроу)','dwarf-hill':'Холмовой дварф','dwarf-mountain':'Горный дварф','gnome-forest':'Лесной гном','gnome-rock':'Скальный гном','halfling-lightfoot':'Легконогий полурослик','halfling-stout':'Коренастый полурослик'}[record.subraceId];
 const sub=race.subraces?.[canonical]||race.subraces?.[subraceLabel]||Object.entries(race.subraces||{}).find(([k])=>subraceLabel&&k.toLowerCase().startsWith(subraceLabel.toLowerCase()))?.[1]||[];
 return [...(race.traits||[]),...sub];
}
export function chosenFeatureDescriptions(record){
 const norm=v=>String(v||'').toLowerCase();
 const result=new Map();
 for(const g of record.grants||[]){
  if(g.pool!=='feature')continue;
  const name=String(g.value),slot=g.slot;
  let text,source;
  if(slot==='invocation'){text=INVOCATIONS.find(x=>norm(x.name)===norm(name))?.text;source='Воззвание';}
  else if(slot==='metamagic'){text=METAMAGIC.find(x=>norm(x.name)===norm(name))?.text;source='Метамагия';}
  else if(slot==='maneuver'||slot==='feat_maneuver'){text=RULES['maneuver:'+name]?.full?.map(x=>x.p).filter(Boolean);source='Приём';}
  else if(slot==='feat_maneuver_dc'&&['str','dex'].includes(name)){const ability=name==='str'?'Сила':'Ловкость';const dc=8+pbFor(record)+mod(record.stats?.[name]);result.set('feat_maneuver_dc',{name:'Сл приёмов Воинского адепта',text:ability+' · Сл '+dc,source:'Черта'});continue;}
  else if(slot==='pact'){
   const full=CLASS_FEATURE_DESCRIPTIONS['Колдун']?.['ПРЕДМЕТ ДОГОВОРА']||'';
   const lines=full.split('\n'),i=lines.findIndex(x=>x===name);
   if(i>=0){const end=lines.findIndex((x,j)=>j>i&&/^Договор (гримуара|клинка|цепи|талисмана)$/.test(x));text=lines.slice(i+1,end<0?undefined:end).join('\n');}source='Предмет договора';
  }
  if(source)result.set(norm(name),{name,text:text||'Описание отсутствует: проверьте источник правил.',source});
 }
 return [...result.values(),...hybridChosenFeatures(record),...martialChosenFeatures(record)];
}

export const reliableRoll=(record,roll,proficient=false)=>record.classId==='rogue'&&characterLevel(record)>=11&&proficient?Math.max(10,roll):roll;
export const coinWeight=coins=>['cp','sp','ep','gp','pp'].reduce((sum,k)=>sum+Math.max(0,Number(coins?.[k])||0),0)/50;
export const canSpendHitDie=record=>!record.play?.dead&&((record.hp?.current??0)>0||!!record.play?.stable);






