// D&D 5e 2014, Artificer (TCoE, pp. 9–23). Names below are IDs/display labels;
// situational effects and DM approval for custom common items remain explicit manual rules.
import {itemById, TOOL_NAMES, PICK_GROUPS} from './equipment.js';
import {SPELLS} from './data/spells.js';
import {norm} from './pools.js';
const level=r=>r.levels?.length||1;
const mod=n=>Math.floor(((n??10)-10)/2);
const pb=l=>Math.floor((l-1)/4)+2;
const sub=r=>r.labels?.subclass;
const infusion=(id,name,min,target,attune=false,replica=false)=>({id,name,min,target,attune,replica});
const replicaTable={
 2:[['alchemy-jug','Алхимический кувшин',false,'jug'],['bag-of-holding','Бездонная сумка',false,'bag'],['cap-of-water-breathing','Шапка подводного дыхания',false,'hat'],['goggles-of-night','Очки ночи',false,'goggles'],['rope-of-climbing','Верёвка лазания',false,'rope'],['sending-stones','Камни послания',false,'stone'],['wand-of-magic-detection','Жезл обнаружения магии',false,'wand'],['wand-of-secrets','Жезл секретов',false,'wand']],
 6:[['boots-of-elvenkind','Эльфийские сапоги',false,'boots'],['cloak-of-elvenkind','Эльфийский плащ',true,'cloak'],['cloak-of-the-manta-ray','Плащ ската',false,'cloak'],['eyes-of-charming','Очки очарования',true,'goggles'],['gloves-of-thievery','Перчатки воровства',false,'gloves'],['lantern-of-revealing','Фонарь обнаружения',false,'lantern'],['pipes-of-haunting','Дудки ужаса',false,'pipes'],['ring-of-water-walking','Кольцо хождения по воде',false,'ring']],
 10:[['boots-of-striding','Сапоги ходьбы и прыжков',true,'boots'],['boots-of-winterlands','Сапоги зимних земель',true,'boots'],['bracers-of-archery','Наручи стрельбы',true,'bracers'],['brooch-of-shielding','Брошь защиты',true,'brooch'],['cloak-of-protection','Плащ защиты',true,'cloak'],['eyes-of-eagle','Глаза орла',true,'goggles'],['gauntlets-of-ogre-power','Рукавицы силы огра',true,'gloves'],['gloves-of-missile-snaring','Перчатки ловли снарядов',true,'gloves'],['gloves-of-swimming','Перчатки плавания и лазания',true,'gloves'],['hat-of-disguise','Шляпа маскировки',true,'hat'],['headband-of-intellect','Повязка интеллекта',true,'headband'],['helm-of-telepathy','Шлем телепатии',true,'helmet'],['medallion-of-thoughts','Медальон мыслей',true,'pendant'],['necklace-of-adaptation','Ожерелье адаптации',true,'pendant'],['periapt-of-wound-closure','Амулет затягивания ран',true,'pendant'],['pipes-of-the-sewers','Дудки канализации',true,'pipes'],['quiver-of-ehlonna','Колчан Элонны',false,'quiver'],['ring-of-jumping','Кольцо прыжков',true,'ring'],['ring-of-mind-shielding','Кольцо защиты разума',true,'ring'],['slippers-of-spider-climbing','Тапочки паука',true,'boots'],['ventilating-lungs','Вентилирующие лёгкие',true,'lungs'],['winged-boots','Крылатые сапоги',true,'boots']],
 14:[['amulet-of-health','Амулет здоровья',true,'pendant'],['arcane-propulsion-arm','Рука мистического движения',true,'arm'],['belt-of-hill-giant-strength','Пояс силы холмового великана',true,'belt'],['boots-of-levitation','Сапоги левитации',true,'boots'],['boots-of-speed','Сапоги скорости',true,'boots'],['bracers-of-defense','Наручи защиты',true,'bracers'],['cloak-of-the-bat','Плащ летучей мыши',true,'cloak'],['dimensional-shackles','Пространственные кандалы',false,'shackles'],['gem-of-seeing','Камень видения',true,'gem'],['horn-of-blasting','Рог взрыва',false,'horn'],['ring-of-free-action','Кольцо свободы действий',true,'ring'],['ring-of-protection','Кольцо защиты',true,'ring'],['ring-of-the-ram','Кольцо тарана',true,'ring']]
};
export const INFUSIONS=[
 infusion('enhanced-defense','Улучшенная защита',2,'armor-shield'),
 infusion('enhanced-weapon','Улучшенное оружие',2,'weapon'),
 infusion('enhanced-focus','Улучшенная мистическая фокусировка',2,'focus',true),
 infusion('armor-strength','Доспех магической силы',2,'armor',true),
 infusion('homunculus','Слуга-гомункул',2,'gem'),
 infusion('mind-sharpener','Обострение разума',2,'armor-robes'),
 infusion('repeating-shot','Повторяющийся выстрел',2,'ammo-weapon',true),
 infusion('returning-weapon','Возвращающееся оружие',2,'thrown-weapon'),
 infusion('winding-path','Сапоги извилистого пути',6,'boots',true),
 infusion('radiant-weapon','Сияющее оружие',6,'weapon',true),
 infusion('repulsion-shield','Отталкивающий щит',6,'shield',true),
 infusion('resistant-armor','Доспех сопротивления',6,'armor',true),
 infusion('spell-refueling-ring','Кольцо восстановления заклинаний',6,'ring',true),
 infusion('helm-awareness','Шлем бдительности',10,'helmet',true),
 infusion('propulsion-armor','Доспех мистического движения',14,'armor',true),
 ...Object.entries(replicaTable).flatMap(([min,items])=>items.map(([id,name,a,t])=>infusion('replicate:'+id,'Копия: '+name,Number(min),t,a,true)))
];
export const infusionByName=v=>INFUSIONS.find(x=>x.name===v);
export const knownInfusions=r=>[...new Set((r.grants||[]).filter(g=>g.slot==='artificer_infusion'&&g.pool==='feature').map(g=>g.value))].map(infusionByName).filter(Boolean);
export const infusionKnownLimit=l=>l<2?0:4+2*Math.min(4,Math.floor((l-2)/4));
export const infusionActiveLimit=l=>l<2?0:2+Math.min(4,Math.floor((l-2)/4));
export const attunementLimit=l=>l>=18?6:l>=14?5:l>=10?4:3;
const NO='Не заменять';
const tools={
 'Алхимик':'Инструменты алхимика',
 'Артиллерист':'Инструменты резчика по дереву',
 'Боевой кузнец':'Инструменты кузнеца',
 'Бронник':'Инструменты кузнеца'
};
const group=(id,title,n,options,pool='feature')=>({id,title,n,options,pool,artificer:true});
export function artificerExtraChoices(r,s,picks={}){
 if(r.classId!=='artificer')return [];
 const l=level(r)+1, known=knownInfusions(r).map(i=>i.name),eligible=INFUSIONS.filter(i=>i.min<=l).map(i=>i.name);
 const add=infusionKnownLimit(l)-infusionKnownLimit(l-1);const out=[];
 if(known.length){
  out.push({...group('artificer_replace_from','Замена известной инфузии',1,[NO,...known]),optional:true});
  if(known.includes(picks.artificer_replace_from?.[0]))out.push(group('artificer_replace_to','Новая инфузия взамен',1,eligible.filter(x=>!known.includes(x)&&!(picks.artificer_infusion||[]).includes(x))));
 }
 if(add)out.push(group('artificer_infusion','Известные инфузии',add,eligible.filter(x=>!known.includes(x)&&x!==picks.artificer_replace_to?.[0])));
 if(l===3&&tools[s]){
  const owned=new Set((r.grants||[]).filter(g=>g.pool==='tool').map(g=>norm(g.value)));
  if(owned.has(norm(tools[s])))out.push(group('artificer_tool','Ремесленный инструмент специализации (замена имеющегося)',1,TOOL_NAMES.artisan.filter(x=>!owned.has(norm(x))),'tool'));
  if(s==='Бронник')out.push(group('artificer_armor_model','Модель мистического доспеха',1,['Страж','Лазутчик']));
 }
 return out;
}
function append(out,indexes,pool,value,slot,next,source='class'){
 const g={pool,value,source:{type:source,id:source==='class'?'artificer':out.subclassId},slot,level:next,kind:'choice',replaces:null};
 indexes.push(out.grants.push(g)-1);
}
export function applyArtificerLevelUp(r,out,next,s,picks={},indexes=[]){
 if(r.classId!=='artificer')return;
 const groups=artificerExtraChoices(r,s,picks);
 for(const g of groups){
  // Existing fixtures and legacy dialogs may omit the optional "no replacement" sentinel.
  const selected=g.id==='artificer_replace_from'&&!picks[g.id]?.length?[NO]:picks[g.id]||[];
  if(selected.length!==g.n||new Set(selected).size!==selected.length||selected.some(x=>!g.options.includes(x)))throw Error('Заполните выбор: '+g.title);
  if(g.id==='artificer_replace_from'||g.id==='artificer_replace_to')continue;
  if(g.id==='artificer_armor_model'){append(out,indexes,'feature',selected[0],g.id,next,'subclass');continue;}
  for(const v of selected)append(out,indexes,g.pool,v,g.id,next,g.id==='artificer_tool'?'subclass':'class');
 }
 const old=picks.artificer_replace_from?.[0],replacement=picks.artificer_replace_to?.[0];
 if(old&&old!==NO){
  const idx=out.grants.findIndex(g=>g.slot==='artificer_infusion'&&g.value===old);
  if(idx<0||!replacement||knownInfusions(out).some(x=>x.name===replacement))throw Error('Недопустимая замена инфузии.');
  out.grants[idx]={...out.grants[idx],value:replacement,kind:'replacement',replaces:old};
  if(out.play?.artificer)out.play.artificer.active=(out.play.artificer.active||[]).filter(a=>a.name!==old);
 }
 if(next===3&&tools[s]){
  if(!groups.some(g=>g.id==='artificer_tool'))append(out,indexes,'tool',tools[s],'artificer_tool',next,'subclass');
  if(s==='Бронник')append(out,indexes,'armor','тяжёлые','artificer_specialist_armor',next,'subclass');
    if(s==='Боевой кузнец'){
   append(out,indexes,'weapon','воинское оружие','artificer_specialist_weapon',next,'subclass');
   artificerState(out).defender={hp:Math.max(1,2+mod(out.stats?.int)+5*next),repair:0};
  }
 }
}
export function artificerState(r){
 r.play||={};r.play.artificer||={};const a=r.play.artificer;
 a.active=Array.isArray(a.active)?a.active:[];
 a.attuned=Array.isArray(a.attuned)?a.attuned:[];
 return a;
}
function itemKey(e){return e.artificerKey||null;}
function matchTarget(inf,e){
 const item=itemById(e.id), category=item?.category, id=item?.id||'', name=norm(e.name||item?.name);
 const prop=x=>item?.properties?.some(p=>p.id===x);
 const table={
  armor:category==='armor', shield:category==='shield', 'armor-shield':['armor','shield'].includes(category),
  weapon:category==='weapon','ammo-weapon':category==='weapon'&&prop('ammunition'),'thrown-weapon':category==='weapon'&&prop('thrown'),
  focus:['rod','staff','wand','quarterstaff'].includes(id)||/жезл|посох|палочк/.test(name),
  'armor-robes':category==='armor'||/ряса|мантия|роба/.test(name),
  gem: /самоцвет|кристалл|драгоценный камень/.test(name),
  boots:/сапог|ботин|туфл/.test(name),helmet:/шлем/.test(name),ring:/кольцо/.test(name),
  jug:/кувшин/.test(name),bag:/сумк|мешок/.test(name),hat:/шапк|шляп|колпак/.test(name),
  goggles:/очки|линз/.test(name),rope:/верёвк|веревк/.test(name),stone:/камн|камень/.test(name),
  wand:/жезл|палочк/.test(name),cloak:/плащ/.test(name),gloves:/перчатк|рукавиц/.test(name),
  lantern:/фонар/.test(name),pipes:/дудк|свирел|флейт/.test(name),bracers:/наруч/.test(name),
  brooch:/брош/.test(name),headband:/повязка|обод/.test(name),pendant:/амулет|медальон|ожерель/.test(name),
  quiver:/колчан/.test(name),lungs:/л[её]гкие/.test(name),arm:/протез|рука/.test(name),belt:/пояс/.test(name),
  shackles:/кандал/.test(name),horn:/рог/.test(name)
 };
 return !!table[inf.target];
}
export function activeInfusions(r){
 const known=new Set(knownInfusions(r).map(x=>x.name));
 const items=r.equipment?.items||[],state=r.play?.artificer;
 return (state?.active||[]).filter(a=>known.has(a.name)&&items.some(e=>itemKey(e)===a.key));
}
export function eligibleInfusionItems(r,name){
 const inf=infusionByName(name), active=activeInfusions(r);
 if(!inf||!knownInfusions(r).some(i=>i.name===name))return [];
 return (r.equipment?.items||[]).flatMap((entry,index)=>{
  if(entry.magical||entry.custom?.magical)return [];
  const validPart=p=>!active.some(a=>a.key===itemKey(entry)&&(a.armorPart||'chest')===p);
  if(level(r)>=9&&isArcaneArmor(r,entry)){
   const partTargets={chest:['armor','armor-shield','armor-robes'],boots:['boots'],helmet:['helmet'],weapon:['weapon']};
   return Object.entries(partTargets).filter(([part,targets])=>targets.includes(inf.target)&&validPart(part)).map(([part])=>({entry,index,part}));
  }
  return !active.some(a=>a.key===itemKey(entry))&&matchTarget(inf,entry)?[{entry,index,part:''}]:[];
 });
}
export function applyInfusion(r,name,index,{confirmed=false,damageType='',armorPart=''}={}){
 const a=artificerState(r), inf=infusionByName(name);
 if(r.classId!=='artificer'||!a.infusionWindow||!inf||!confirmed)throw Error('Инфузию накладывают после продолжительного отдыха на подтверждённый немагический предмет.');
 if(!eligibleInfusionItems(r,name).some(e=>e.index===index&&e.part===armorPart))throw Error('Выберите доступный подходящий предмет.');
 if(inf.id==='resistant-armor'&&!['кислота','холод','огонь','электричество','некротическая','яд','психическая','излучение','звук'].includes(damageType))throw Error('Выберите тип сопротивления.');
 const entry=r.equipment.items[index];
 if(inf.id==='homunculus'&&!confirmed)throw Error('Подтвердите самоцвет стоимостью от 100 зм.');
 const active=activeInfusions(r).filter(v=>v.name!==name);
  const cap=infusionActiveLimit(level(r)), extra=level(r)>=9&&sub(r)==='Бронник'?2:0;
 const armor=activeArcaneArmor(r),nonArmor=active.filter(v=>v.key!==itemKey(armor||{})).length+(!isArcaneArmor(r,entry)?1:0);
 if(active.length+1>cap+extra||nonArmor>cap)throw Error('Достигнут лимит активных инфузий. Дополнительные две у Бронника — только на части мистического доспеха.');
 entry.artificerKey ||= globalThis.crypto?.randomUUID?.()||('inf-'+Date.now()+'-'+Math.random());
 a.attuned=attunementKeys(r).filter(key=>!a.active.some(v=>v.name===name&&partKey(v)===key));
 a.active=[...active,{name,key:entry.artificerKey,damageType,armorPart}];
}
export function removeInfusion(r,name){
 const a=artificerState(r);
 a.attuned=attunementKeys(r).filter(key=>!a.active.some(v=>v.name===name&&partKey(v)===key));
 a.active=(a.active||[]).filter(x=>x.name!==name);
}
export const armorModel=r=>r.play?.artificer?.model||(r.grants||[]).find(g=>g.slot==='artificer_armor_model')?.value||null;
export function selectArmorModel(r,model,{confirmed=false}={}){
 const a=artificerState(r);
 if(r.classId!=='artificer'||sub(r)!=='Бронник'||!a.modelWindow||!confirmed||!['Страж','Лазутчик'].includes(model))throw Error('Модель меняют после отдыха с инструментами кузнеца.');
 a.model=model;a.modelWindow=false;
}
export function spellStoringOptions(r){
 if(level(r)<11)return [];
 return SPELLS.filter(s=>s.level>=1&&s.level<=2&&s.classes.includes('Изобретатель')&&String(s.time||s.castingTime||'').toLowerCase().match(/^1 действие/));
}
export function spellStoringTarget(r,entry){
 const item=itemById(entry.id);
 if(!item)return activeInfusions(r).some(x=>x.key===itemKey(entry));
 if(PICK_GROUPS.simple.ids.includes(item.id)||PICK_GROUPS.martial.ids.includes(item.id)||isArcaneArmor(r,entry)||activeInfusions(r).some(x=>x.key===itemKey(entry)))return true;
 if(sub(r)==='Артиллерист'&&level(r)>=5&&entry.arcaneFirearm&&['rod','staff','wand','quarterstaff'].includes(item.id))return true;
 return (item.id==='thieves-tools'||TOOL_NAMES.artisan.includes(item.name))&&(r.grants||[]).some(g=>g.pool==='tool'&&norm(g.value)===norm(item.name));
}
export function storeSpell(r,id,index,{confirmed=false}={}){
 const a=artificerState(r),entry=r.equipment?.items?.[index];
 if(r.classId!=='artificer'||!a.storeAvailable||!a.infusionWindow||!confirmed||!entry||!spellStoringOptions(r).some(s=>s.id===Number(id)))throw Error('Выберите допустимое заклинание и предмет после продолжительного отдыха.');
 // A weapon or a focus used by the artificer, including suitable tools/infused item.
 if(!spellStoringTarget(r,entry))throw Error('Нужны оружие или заклинательная фокусировка.');
 entry.artificerKey ||= globalThis.crypto?.randomUUID?.()||('stored-'+Date.now()+'-'+Math.random());
 a.storeAvailable=false;
 a.stored={id:Number(id),key:entry.artificerKey,max:Math.max(2,2*mod(r.stats?.int))};
 r.play.resourcesUsed||={};r.play.resourcesUsed['artificer:stored']=0;
}
export function artificerResources(r){
 if(r.classId!=='artificer')return [];
 const l=level(r), intelligence=Math.max(1,mod(r.stats?.int)),out=[];
 const add=(id,name,max,rest='long')=>out.push({id:'artificer:'+id,name,max,rest});
 if(l>=7)add('flash','Вспышка гениальности',intelligence);
 const stored=r.play?.artificer?.stored;
 if(l>=11&&stored&&(r.equipment?.items||[]).some(e=>itemKey(e)===stored.key))add('stored','Предмет с хранящимся заклинанием',stored.max,'manual');
 if(l>=3&&sub(r)==='Алхимик')add('elixir','Экспериментальные эликсиры (бесплатные)',l>=15?3:l>=6?2:1);
 if(l>=15&&sub(r)==='Алхимик')add('greater-restoration','Химическое мастерство: Высшее восстановление',1);
 if(l>=15&&sub(r)==='Алхимик')add('heal','Химическое мастерство: Лечение',1);
 if(l>=3&&sub(r)==='Артиллерист')add('cannon','Мистическая пушка (без ячейки)',1);
 if(l>=9&&sub(r)==='Боевой кузнец')add('jolt','Мистический толчок',intelligence);
 if(l>=3&&sub(r)==='Бронник'&&armorModel(r)==='Страж')add('field','Защитное поле',pb(l));
 if(l>=15&&sub(r)==='Бронник'&&armorModel(r)==='Страж')add('perfected','Совершенный доспех: притягивание',pb(l));
 return out;
}
export function artificerRest(r,long){
 if(r.classId!=='artificer')return;
 const a=artificerState(r);
 a.modelWindow=true;
 if(long){a.storeAvailable=level(r)>=11;a.infusionWindow=true;a.active=activeInfusions(r);a.elixirs=[];a.cannons=[];if(a.defender?.hp>0){a.defender.hp=defenderMax(r);a.defender.repair=0;}}
}
export function closeArtificerRest(r){const a=artificerState(r);a.infusionWindow=false;a.modelWindow=false;}
const partKey=v=>v.armorPart?JSON.stringify([v.key,v.armorPart]):v.key;
export function attunementKeys(r){
 const active=activeInfusions(r),items=r.equipment?.items||[];
 return [...new Set((r.play?.artificer?.attuned||[]).flatMap(key=>{
   if(active.some(v=>partKey(v)===key&&infusionByName(v.name)?.attune))return [key];
   const legacy=active.find(v=>v.key===key&&infusionByName(v.name)?.attune);
   if(legacy)return [partKey(legacy)];
   return items.some(e=>itemKey(e)===key&&(e.magical||e.custom?.magical))?[key]:[];
 }))];
}
export function isInfusionAttuned(r,v){return attunementKeys(r).includes(partKey(v));}
export function setAttuned(r,index,on,{confirmed=false,armorPart=''}={}){
 const a=artificerState(r),entry=r.equipment?.items?.[index];
 if(!entry||!confirmed)throw Error('Подтвердите завершение настройки по правилам.');
 const active=activeInfusions(r).find(v=>v.key===itemKey(entry)&&(v.armorPart||'')===armorPart);
 if(armorPart&&!active)throw Error('На части доспеха нет такой инфузии.');
 if(on&&!(entry.magical||entry.custom?.magical||infusionByName(active?.name)?.attune))throw Error('Укажите магический предмет, требующий настройки.');
 const keys=attunementKeys(r);
 if(on&&keys.length>=attunementLimit(level(r))&&!keys.includes(active?partKey(active):itemKey(entry)))throw Error('Исчерпан лимит настройки.');
 entry.artificerKey ||= globalThis.crypto?.randomUUID?.()||('attuned-'+Date.now()+'-'+Math.random());
 const key=active?partKey(active):itemKey(entry);
 a.attuned=on?[...new Set([...keys,key])]:keys.filter(x=>x!==key);
}
export function infusionArmorBonus(r){
 if(r.classId!=='artificer')return 0;
 const l=level(r), a=r.play?.artificer;
 return activeInfusions(r).reduce((bonus,v)=>{
  const e=r.equipment?.items?.find(x=>itemKey(x)===v.key),inf=infusionByName(v.name);
  if(!e?.equipped||!inf||inf.attune&&!isInfusionAttuned(r,v))return bonus;
  return bonus+(inf.id==='enhanced-defense'&&(!v.armorPart||v.armorPart==='chest')?(l>=10?2:1):inf.id==='repulsion-shield'?1:0);
 },0);
}
export function infusionWeaponEffects(r,item,entry){
 if(r.classId!=='artificer')return {bonus:0,magic:false};
 if(!entry)entry=(r.equipment?.items||[]).find(e=>e.id===item?.id&&e.equipped);
 const v=activeInfusions(r).find(x=>x.key===itemKey(entry||{})&&(!x.armorPart||x.armorPart==='weapon')),inf=infusionByName(v?.name);
 const magical=!!(inf||entry?.magical||entry?.custom?.magical);
 if(!inf||inf.attune&&!isInfusionAttuned(r,v))return {bonus:0,magic:magical};
 return {bonus:inf.id==='enhanced-weapon'?(level(r)>=10?2:1):['repeating-shot','returning-weapon','radiant-weapon'].includes(inf.id)?1:0,magic:magical};
}
export function infusionSpellAttackBonus(r){
 // A focus must be explicitly marked in hand; no automatic bonus from owning it.
 const a=r.play?.artificer;
 return activeInfusions(r).some(v=>infusionByName(v.name)?.id==='enhanced-focus'&&a?.attuned?.includes(v.key)&&a.focus===v.key)?(level(r)>=10?2:1):0;
}
export function chooseInfusedFocus(r,key){
 const a=artificerState(r);
 if(key&&!activeInfusions(r).some(v=>v.key===key&&infusionByName(v.name)?.id==='enhanced-focus'&&a.attuned.includes(key)))throw Error('Выберите настроенную мистическую фокусировку.');
 a.focus=key||null;
}
export function isArcaneArmor(r,e){
 return r.classId==='artificer'&&sub(r)==='Бронник'&&e?.equipped&&itemById(e.id)?.category==='armor'&&!!itemKey(e)&&r.play?.artificer?.arcaneArmor===itemKey(e);
}
export function setArcaneArmor(r,index,{confirmed=false}={}){
 const e=r.equipment?.items?.[index];
 if(r.classId!=='artificer'||sub(r)!=='Бронник'||!confirmed||!e?.equipped||itemById(e.id)?.category!=='armor')throw Error('Наденьте доспех и подтвердите наличие инструментов кузнеца.');
 e.artificerKey ||= globalThis.crypto?.randomUUID?.()||('armor-'+Date.now()+'-'+Math.random());
 artificerState(r).arcaneArmor=itemKey(e);
}
export function activeArcaneArmor(r){return (r.equipment?.items||[]).find(e=>isArcaneArmor(r,e))||null;}
const CANNONS=['Огнемёт','Силовая баллиста','Защитник'];
export const ELIXIRS=['Лечение','Быстрота','Стойкость','Смелость','Полёт','Трансформация'];
function spendSlot(r,n){
 const l=level(r), table=[[2],[2],[3],[3],[4,2],[4,2],[4,3],[4,3],[4,3,2],[4,3,2],[4,3,3],[4,3,3],[4,3,3,1],[4,3,3,1],[4,3,3,2],[4,3,3,2],[4,3,3,3,1],[4,3,3,3,1],[4,3,3,3,2],[4,3,3,3,2]];
 const limit=table[l-1]?.[n-1]||0;
 r.play.slotsUsed||={};const used=r.play.slotsUsed[n]||0;
 if(used>=limit)throw Error('Нет свободной ячейки этого уровня.');
 r.play.slotsUsed[n]=used+1;
}
export function makeCannon(r,type,slot=0){
 const a=artificerState(r),l=level(r);
 if(sub(r)!=='Артиллерист'||l<3||!CANNONS.includes(type))throw Error('Выберите вид пушки.');
 a.cannons||=[];
 if(a.cannons.length>=(l>=15?2:1))throw Error('Достигнут лимит пушек. Удалите исчезнувшую пушку.');
 r.play.resourcesUsed||={};
 if(slot)spendSlot(r,slot);
 else {if(r.play.resourcesUsed['artificer:cannon'])throw Error('Бесплатная пушка уже создана. Используйте ячейку.');r.play.resourcesUsed['artificer:cannon']=1;}
 a.cannons.push({type,hp:l*5});
}
export function makeElixir(r,type,slot=0){
 const a=artificerState(r),l=level(r);
 if(sub(r)!=='Алхимик'||l<3||!ELIXIRS.includes(type))throw Error('Выберите вид эликсира.');
 a.elixirs||=[];
 r.play.resourcesUsed||={};
 if(slot)spendSlot(r,slot);
 else{if(!a.infusionWindow)throw Error('Бесплатные эликсиры создаются после продолжительного отдыха.');
 const used=r.play.resourcesUsed['artificer:elixir']||0,max=l>=15?3:l>=6?2:1;
 if(used>=max)throw Error('Бесплатные эликсиры уже созданы. Используйте ячейку.');
 r.play.resourcesUsed['artificer:elixir']=used+1;}
 a.elixirs.push({type});
}
export function defenderMax(r){return Math.max(1,2+mod(r.stats?.int)+5*level(r));}
export function createDefender(r,{slot=0,confirmed=false}={}){
 const a=artificerState(r);
 if(level(r)<3||sub(r)!=='Боевой кузнец'||!confirmed)throw Error('Подтвердите выполнение условий умения.');
 if(slot){if(a.defender?.hp>0)throw Error('Защитник ещё жив.');spendSlot(r,slot);}
 else if(!a.infusionWindow&&!a.defender)throw Error('Создайте защитника в конце продолжительного отдыха.');
 else if(!a.infusionWindow)throw Error('Новый защитник создаётся в конце продолжительного отдыха.');
 a.defender={hp:defenderMax(r),repair:0};
}
export function adjustDefender(r,delta){const a=artificerState(r);if(a.defender)a.defender.hp=Math.max(0,Math.min(defenderMax(r),a.defender.hp+delta));}
export function adjustCannon(r,index,delta){const a=artificerState(r),c=a.cannons?.[index];if(c)c.hp=Math.max(0,Math.min(level(r)*5,c.hp+delta));}
export const CANNON_TYPES=CANNONS;


export function recoverKnownInfusion(r,name,{confirmed=false}={}){
 const inf=infusionByName(name),known=knownInfusions(r);
 if(r.classId!=='artificer'||!confirmed||!inf||level(r)<inf.min||known.length>=infusionKnownLimit(level(r))||known.some(x=>x.name===name))throw Error('Недопустимое восстановление известной инфузии.');
 r.grants||=[];r.grants.push({pool:'feature',value:name,slot:'artificer_infusion',source:{type:'class',id:'artificer'},level:level(r),kind:'choice',legacyRecovered:true});
}
