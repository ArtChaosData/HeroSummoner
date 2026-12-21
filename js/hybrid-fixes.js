/** D&D 5e (2014) ranger/warlock/paladin level-up extensions. No DOM or persistence. */
import { FAVORED_ENEMY_TYPES, FAVORED_TERRAINS } from './data/class_lvl1.js';
import { SPELLS } from './data/spells.js';
import { INVOCATIONS } from './data/warlock_invocations.js';
import { equipProfs, isProficient } from './equipment.js';

export const HYBRID_NO_LANGUAGE='Не изучать (не говорит / решение Мастера)';
const HUMANOID_MODE='Два вида гуманоидов';
const HUMANOIDS=['Люди','Эльфы','Дварфы','Гномы','Полурослики','Орки','Полуорки','Полуэльфы','Тифлинги','Драконорождённые','Гоблины','Хобгоблины','Багбиры','Гноллы','Кобольды','Ящеролюды','Сахуагины','Куо-тоа','Дроу','Гитъянки','Гитцераи','Кенку','Табакси','Ааракокра','Тритоны','Юань-ти','Фирболги','Голиафы','Другой вид (указать в заметках)','Ещё один другой вид (указать в заметках)'];
const LANGUAGES=['Общий','Дварфийский','Эльфийский','Великаний','Гномий','Гоблинский','Орочий','Полуросликов','Бездны','Небесный','Драконий','Глубокая речь','Инфернальный','Первичный','Сильван','Подземный'];
const SKILLS=['Акробатика','Атлетика','Восприятие','Выживание','Выступление','Запугивание','История','Ловкость рук','Магия','Медицина','Обман','Природа','Проницательность','Религия','Расследование','Скрытность','Убеждение','Уход за животными'];
const HUNTER={
 3:['Добыча охотника',['Сокрушитель орд','Убийца великанов','Убийца колоссов']],
 7:['Оборонительная тактика охотника',['Защита от мультиатаки','Побег от орды','Стальная воля']],
 11:['Мультиатака охотника',['Вихревая атака','Залп']],
 15:['Улучшенная защита охотника',['Невероятное уклонение','Стоять против течения','Увёртливость']]
};
const RANGER_SPELLS={
 'Странник горизонта':['protection from evil and good','misty step','haste','banishment','teleportation circle'],
 'Сумрачный охотник':['disguise self','rope trick','fear','greater invisibility','seeming'],
 'Убийца чудовищ':['protection from evil and good','zone of truth','magic circle','banishment','hold monster'],
 'Странник фей':['charm person','misty step','dispel magic','dimension door','mislead'],
 'Хранитель роя':['faerie fire','web','gaseous form','arcane eye','insect plague']
};
const mod=x=>Math.floor(((x??10)-10)/2), level=r=>r.levels?.length||r.level||1;
const norm=x=>String(x||'').trim().toLowerCase();
const has=(r,pool,v)=>(r.grants||[]).some(g=>g.pool===pool&&norm(g.value)===norm(v));

function pastPicks(record,slot){return [
 ...(record.grants||[]).filter(g=>g.slot===slot).map(g=>g.value),
 ...Object.values(record.levels||[]).flatMap(x=>x?.choices?.extras?.[slot]||[])
];}
const optsGroup=(id,title,n,options,pool='feature',optional=false)=>({id,title,n,options:[...new Set(options)],pool,optional});

export function hybridExtraChoices(record,sub,picks={}) {
 const next=level(record)+1,tce=record.classVariant==='tce',groups=[];
 if(record.classId!=='ranger')return groups;
 const add=(...args)=>groups.push(optsGroup(...args));
 const oldClass=record.levels?.[0]?.choices?.class||record._wizardState?.mecClassChoices||{};
 if(!tce&&[6,14].includes(next)){
   const old=oldClass.favored_enemy||{},previous=new Set([old.type,...pastPicks(record,'ranger_enemy')]);
   const type=FAVORED_ENEMY_TYPES.find(x=>x.name===picks.ranger_enemy?.[0]);
   add('ranger_enemy','Дополнительный избранный враг',1,[...FAVORED_ENEMY_TYPES.map(x=>x.name).filter(v=>!previous.has(v)),HUMANOID_MODE]);
   if(picks.ranger_enemy?.[0]===HUMANOID_MODE){
     const own=new Set([...(old.races||[]),...pastPicks(record,'ranger_humanoids')].map(norm));
     add('ranger_humanoids','Два дополнительных вида гуманоидов',2,HUMANOIDS.filter(v=>!own.has(norm(v))));
   }
   if(type&&type.speaks!=='no'||picks.ranger_enemy?.[0]===HUMANOID_MODE){
     add('ranger_enemy_language','Язык избранного врага (если он говорит)',1,[...LANGUAGES.filter(v=>!has(record,'language',v)),HYBRID_NO_LANGUAGE],'language');
   }
 }
 if(!tce&&[6,10].includes(next)){
   const old=new Set([oldClass.favored_terrain,...pastPicks(record,'ranger_terrain')]);
   add('ranger_terrain','Дополнительная избранная местность',1,FAVORED_TERRAINS.filter(v=>!old.has(v)));
 }
 if(sub==='Охотник'&&HUNTER[next]){
   const [title,options]=HUNTER[next];add('ranger_hunter_'+next,title,1,options);
 }
 if(sub==='Повелитель зверей'&&isTceBeast(record)&&next===3)add('ranger_primal_companion','Первичный спутник',1,['Зверь земли','Зверь моря','Зверь неба']);
 if(sub==='Странник фей'&&next===3){
   const options=['Выступление','Обман','Убеждение'].filter(v=>!has(record,'skill',v));
   add('ranger_fey_skill','Потустороннее очарование: владение навыком',1,options.length?options:SKILLS.filter(v=>!has(record,'skill',v)),'skill');
 }
 if(sub==='Сумрачный охотник'&&next===7&&has(record,'save','Мудрость')){
   add('ranger_iron_mind','Железный разум: владение спасброском',1,['Интеллект','Харизма'].filter(v=>!has(record,'save',v)),'save');
 }
 return groups;
}

/** Add TCE styles only in the corresponding available class list. */
export function hybridStyleNames(record,names){
 if(!names||record.classVariant!=='tce')return names;
 if(record.classId==='paladin')return [...names,'Благословенный воин','Перехват','Сражение вслепую'];
 if(record.classId==='ranger')return [...names,'Воин-друид','Сражение вслепую','Сражение метательным оружием'];
 return names;
}

export function hybridSpellChoices(record,sub,picks={}){
 if(level(record)+1!==2||record.classVariant!=='tce')return [];
 const style=picks.fighting_style?.[0];
 const cls=record.classId==='paladin'&&style==='Благословенный воин'?'Жрец':record.classId==='ranger'&&style==='Воин-друид'?'Друид':null;
 if(!cls)return [];
 return [{id:'style_cantrip',title:'Два заговора: '+style,n:2,options:SPELLS.filter(s=>s.level===0&&(s.classes.includes(cls)||s.classesTce?.includes(cls))&&!has(record,'spell',s.id)).sort((a,b)=>a.name.localeCompare(b.name,'ru'))}];
}

/** Fixed ranger spells are always known, separate from the base class known-spell quota. */
export function hybridFixedGrants(record,sub,next){
 if(record.classId!=='ranger')return [];
 const result=[];
 const fixed=(pool,value,slot,sourceType='subclass')=>{
   if(!has(record,pool,value)||pool==='spell'&&!(record.grants||[]).some(g=>g.pool==='spell'&&Number(g.value)===Number(value)&&g.source?.type===sourceType&&g.slot===slot))
     result.push({pool,value,slot,sourceType,kind:'fixed'});
 };
 const names=RANGER_SPELLS[sub]||[],thresholds=[3,5,9,13,17];
 if(record.classVariant==='tce')for(const [i,name] of ['speak with animals','beast sense','speak with plants','locate creature','commune with nature'].entries())if(next>=thresholds[i]){const spell=SPELLS.find(s=>norm(s.nameEn)===name);if(spell)fixed('spell',spell.id,'ranger_awareness','class');}
 for(let i=0;i<names.length;i++)if(next>=thresholds[i]){
   const spell=SPELLS.find(s=>norm(s.nameEn)===names[i]);if(spell)fixed('spell',spell.id,'subclass_known');
 }
 if(sub==='Хранитель роя'&&next>=3){
   const spell=SPELLS.find(s=>norm(s.nameEn)==='mage hand');if(spell)fixed('spell',spell.id,'subclass_known');
 }
 if(sub==='Сумрачный охотник'&&next===7&&!has(record,'save','Мудрость'))fixed('save','Мудрость','ranger_iron_mind');
 return result;
}

/** Disambiguate the roll-up names in the supplied PHB/TCE table. */
export function hybridFeatureNames(record,next,base,subclassName=record.labels?.subclass){
 if(record.classId!=='ranger')return base;
 const tce=record.classVariant==='tce';
 let names=base.filter(n=>!/^Улучшение избранного врага|^Улучшение исследователя природы/.test(n));
 // Сессия 14: на 3-м уровне «Повелитель зверей» даёт умение ровно одного варианта спутника.
 const beast=subclassName==='Повелитель зверей';
 if(beast){
   const t=isTceBeast(record);
   names=names.filter(n=>t?!/СПУТНИК СЛЕДОПЫТА/.test(n):!/Первичный спутник/.test(n));
 }
 if(tce){
   names=names.filter(n=>!['Избранный враг','Исследователь природы','Первозданная осведомлённость','Маскировка на виду'].includes(n));
   if(next===6)names.push('Бродяга (Искусный исследователь)');
   if(next===10)names.push('Неутомимый (Искусный исследователь)');
 }else{
   if(!beast||!isTceBeast(record))names=names.filter(n=>!/Первичный спутник/.test(n));
   if([6,14].includes(next))names.push('Улучшение избранного врага');
   if([6,10].includes(next))names.push('Улучшение исследователя природы');
 }
 return [...new Set(names)];
}

export const isHexblade=record=>record.classId==='warlock'&&(record.subclassId==='warlock-hexblade'||record.labels?.subclass==='Ведьмовской клинок');
/** Сессия 14: вариант «Повелителя зверей» хранится отдельно от classVariant; legacy-герой с
 *  грантом ranger_primal_companion остаётся TCE. Общая настройка класса вариант НЕ определяет.
 *  Вызовы фильтруют по «Повелителю зверей» сами (labels.subclass/sub/subclassName). */
export const isTceBeast=record=>record?.classId==='ranger'
  &&(record.subclassVariant==='tce'||(record.grants||[]).some(g=>g.slot==='ranger_primal_companion'));
/** Legacy wizard persisted the chosen weapon under level-one subclass choices; new games can switch it after rest. */
export function selectedHexWeapon(record){
 const explicit=record.play?.hexWeapon;
 if(explicit!==undefined)return explicit;
 const legacy=record.levels?.[0]?.choices?.subclass?.hex_weapon??record._wizardState?.mecSubclassChoices?.hex_weapon;
 return (Array.isArray(legacy)?legacy[0]:legacy)||(record.grants||[]).find(g=>g.slot==='hex_weapon')?.value||'';
}
export function validHexWeapon(record,item){
 return isHexblade(record)&&item?.category==='weapon'&&!item.properties?.some(p=>['two-handed','two_handed'].includes(p.id))&&isProficient(item,equipProfs(record.grants))===true;
}
export function hybridAttackAbility(record,item,defaultKey,weaponKey=null){
 const selected=selectedHexWeapon(record);
 const keys=weaponKey?[weaponKey]:[item.id,item.name];
 if(validHexWeapon(record,item)&&keys.some(v=>norm(v)===norm(selected))){
   return mod(record.stats?.cha)>mod(record.stats?.[defaultKey])?'cha':defaultKey;
 }
 return defaultKey;
}
export const hybridSpeedBonus=record=>record.classId==='ranger'&&record.classVariant==='tce'&&level(record)>=6?5:0;
export function hybridResources(record){
 if(record.classId!=='ranger'||record.classVariant!=='tce')return [];
 const pb=2+Math.floor((level(record)-1)/4),list=[];
 for(const g of record.grants||[])if(g.pool==='spell'&&g.slot==='ranger_awareness'){const spell=SPELLS.find(s=>s.id===Number(g.value));if(spell)list.push({id:'ranger-awareness:'+spell.id,name:spell.name+' (Изначальная осведомлённость: без ячейки)',max:1,rest:'long'});}
 if(level(record)>=10)list.push({id:'ranger-nature-veil',name:'Природная завеса',max:pb,rest:'long'},{id:'ranger-tireless',name:'Неутомимый: временные хиты',max:pb,rest:'long'});
 return list;
}

/** Optional one-for-one 2014 invocation replacement. Existing source grants remain in-place; no count inflation. */
export const INVOCATION_KEEP='Не менять';
export function invocationReplacementChoices(record,picks={},validNames=[]){
 if(record.classId!=='warlock'||level(record)<2)return [];
 const own=(record.grants||[]).filter(g=>g.slot==='invocation').map(g=>g.value);
 const newInv=(picks.invocation||[]).filter(Boolean);
 const available=validNames.filter(n=>!own.includes(n)&&!newInv.includes(n));
 if(!available.length)return [];
 const groups=[optsGroup('invocation_replace_from','Заменить известное воззвание (необязательно)',1,[INVOCATION_KEEP,...own],'feature',true)];
 const from=picks.invocation_replace_from?.[0];
 if(from&&from!==INVOCATION_KEEP)groups.push(optsGroup('invocation_replace_to','Новое воззвание взамен',1,available));
 return groups;
}
export function applyInvocationReplacement(out,picks={}){
 const from=picks.invocation_replace_from?.[0],to=picks.invocation_replace_to?.[0];
 if(!from||from===INVOCATION_KEEP){if(to)throw Error('Сначала выберите заменяемое воззвание.');return;}
 if(!to||from===to||out.grants.some(g=>g.slot==='invocation'&&g.value===to))throw Error('Недопустимая замена воззвания.');
 const i=out.grants.findIndex(g=>g.slot==='invocation'&&g.value===from);if(i<0)throw Error('Заменяемое воззвание неизвестно.');
 const old=out.grants[i];out.grants[i]={...old,value:to,replaces:old.value,kind:'replacement'};
 // A dependent curse invocation remains legal only with an actual curse ability.
 const hasCurse=(out.grants||[]).some(g=>g.slot==='invocation'&&/знак дурного предзнаменования/i.test(g.value)||g.pool==='spell'&&SPELLS.some(s=>s.id===Number(g.value)&&norm(s.nameEn)==='hex'))||isHexblade(out);
 if(!hasCurse&&out.grants.some(g=>g.slot==='invocation'&&/способность колдуна к проклятию/i.test(INVOCATIONS.find(x=>x.name===g.value)?.prerequisite||'')))throw Error('Нельзя удалить единственный источник проклятия для другого известного воззвания.');
}

/** Card descriptions for selected PHB/TCE ranger choices, not a generic list of all options. */
export function hybridChosenFeatures(record){
 const result=[];
 for(const g of record.grants||[]){
   if(g.pool!=='feature')continue;
   const v=String(g.value);
   if(g.slot==='ranger_enemy')result.push({name:'Избранный враг: '+v,text:'Преимущество на проверках Выживания для выслеживания и Интеллекта для сведений о выбранных противниках.',source:'Следопыт'});
   if(g.slot==='ranger_humanoids')result.push({name:'Избранный гуманоид: '+v,text:'Ведите выбор вида с Мастером; преимущества избранного врага действуют на этот вид.',source:'Следопыт'});
   if(g.slot==='ranger_terrain')result.push({name:'Избранная местность: '+v,text:'В выбранной местности удваивается мастерство в применимых проверках Интеллекта или Мудрости; действуют преимущества Исследователя природы при путешествии.',source:'Следопыт'});
   if(g.slot?.startsWith('ranger_hunter_'))result.push({name:v,text:'Выбрано из умения Охотника. Ситуативные эффекты и реакцию применяйте по описанию подкласса.',source:'Охотник'});
   if(g.slot==='ranger_primal_companion')result.push({name:v,text:'Первичный спутник; характеристики и управление существом ведите по таблице TCoE и решению Мастера.',source:'Повелитель зверей'});
   if(g.slot==='style_cantrip')result.push({name:v,text:'Заговор боевого стиля.',source:'Боевой стиль'});
 }
 if(record.classId==='ranger'&&record.classVariant==='tce'&&level(record)>=6){
   result.push({name:'Бродяга (Искусный исследователь)',text:'Скорость ходьбы выше на 5 футов, скорость лазания и плавания равны скорости ходьбы.',source:'Следопыт'});
   if(level(record)>=10)result.push({name:'Неутомимый (Искусный исследователь)',text:'Действием получаете 1к8 + модификатор Мудрости временных хитов, минимум 1. Число применений равно бонусу мастерства; восстановление на продолжительном отдыхе. Короткий отдых снимает одну степень истощения.',source:'Следопыт'});
 }
 return result;
}
/** Otherworldly Glamour adds WIS to every CHA check, even with skill proficiency. */
export const hybridAbilityCheckBonus=(record,key)=>record.classId==='ranger'&&record.labels?.subclass==='Странник фей'&&level(record)>=3&&key==='cha'?Math.max(1,mod(record.stats?.wis)):0;
