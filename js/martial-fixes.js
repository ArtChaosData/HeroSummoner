import {ITEMS,TOOL_NAMES} from './equipment.js';
import {SPELLS} from './data/spells.js';
import {SUBCLASS_FEATURES} from './data/subclass_features.js';

const LANG=['Бездны','Великаний','Гномий','Гоблинский','Глубокая речь','Дварфийский','Драконий','Инфернальный','Небесный','Общий','Орочий','Первичный','Полуросликов','Сильван','Подземный','Эльфийский'];
const SKILL=['Акробатика','Атлетика','Внимательность','Выживание','Выступление','Запугивание','История','Ловкость рук','Магия','Медицина','Обман','Природа','Проницательность','Расследование','Религия','Скрытность','Убеждение','Уход за животными'].map(s=>s==='Внимательность'?'Восприятие':s);
const NO='Не заменять';
const TOTEM=['Медведь','Орёл','Волк','Лось (SCAG)','Тигр (SCAG)'];
const RUNES=['Каменная руна','Ледяная руна','Облачная руна','Огненная руна','Холмовая руна','Штормовая руна'];
const SHOTS=['Взрывная стрела','Изгоняющая стрела','Ищущая стрела','Обманная стрела','Ослабляющая стрела','Пронзающая стрела','Сжимающая стрела','Теневая стрела'];
const DISC={
 'Водяной кнут':3,'Зубы огненной змеи':3,'Испепеляющий удар':3,'Кулак четырёх громов':3,'Натиск штормовых духов':3,'Несокрушимый воздушный кулак':3,'Родство со стихией':3,'Формирование текущей реки':3,
 'Гонг на вершине горы':6,'Объятья северного ветра':6,'Осёдланный ветер':11,'Пламя феникса':11,'Туманная стойка':11,'Дыхание зимы':17,'Земляной вал':17,'Прочность вечных гор':17,'Река голодного пламени':17
};
const kWeapons=ITEMS.filter(x=>x.category==='weapon'&&/^(simple|martial)/.test(x.group)&&(x.id==='longbow'||!x.properties?.some(p=>p.id==='heavy'||p.id==='special')));
const norm=x=>String(x||'').toLowerCase().replace(/ё/g,'е');
const lvl=r=>r.levels?.length||1;
const mod=n=>Math.floor(((n??10)-10)/2);
const has=(r,pool,value)=>(r.grants||[]).some(g=>g.pool===pool&&norm(g.value)===norm(value));
const values=(r,slot)=>(r.grants||[]).filter(g=>g.slot===slot).map(g=>g.value);
const spell=en=>SPELLS.find(s=>norm(s.nameEn)===norm(en));
const unowned=(r,pool,list)=>list.filter(x=>!has(r,pool,x));

/** Mandatory selections under PHB/XGE/TCE (5e 2014). Options never rely on UI labels alone. **/
export function martialChoices(record,sub,picks={}){
 const l=lvl(record)+1,cid=record.classId, groups=[];
 const add=(id,title,n,options,pool='feature')=>{if(n>0)groups.push({id:'martial_'+id,title,n,options:[...new Set(options)],pool});};
 const prof=(id,title,options)=>add(id,title,1,options,'mixed');
 const opt=(pool,items)=>unowned(record,pool,items).map(v=>pool+'::'+v);
 const lang=opt('language',LANG);
 if(l===3&&cid==='barbarian'&&sub==='Путь великана'){
  if(has(record,'language','Великаний'))prof('giant_language','Дополнительный язык',lang);
  add('giant_cantrip','Заговор великана',1,['Искусство друидов','Чудотворство'],'martialSpell');
 }
 if(l===3&&(cid==='monk'&&sub==='Путь восходящего дракона'||cid==='ranger'&&sub==='Наездник на дрейке'))
  prof('dragon_language','Драконий или другой язык',lang);
 if(l===7&&cid==='fighter'&&sub==='Рыцарь Пурпурного дракона'&&has(record,'skill','Убеждение')){
  const skills=opt('skill',['Уход за животными','Проницательность','Запугивание','Выступление']);
  if(skills.length)prof('envoy_skill','Дополнительное владение королевского посланника',skills);
 }
 const tool=(id,title,options=TOOL_NAMES.artisan)=>add(id,title,1,unowned(record,'tool',options),'tool');
 const extraToolIfOwned=(value,id,exclude=[])=>{if(has(record,'tool',value))tool(id,'Замена дублирующегося владения инструментом',ITEMS.filter(x=>x.category==='tool'&&!exclude.includes(x.name)).map(x=>x.name));};
 const replacement=(id,title,known,candidates,reserved=[])=>{
  if(known.length)add(id+'_replace',title,1,[NO,...known.flatMap(old=>candidates.filter(v=>!known.includes(v)&&!reserved.includes(v)).map(v=>old+' → '+v))]);
 };
 if(cid==='barbarian'){
  if(record.classVariant==='tce'&&[3,10].includes(l)){const own=unowned(record,'skill',['Атлетика','Уход за животными','Запугивание','Выживание','Восприятие','Природа']);add('primal_knowledge','Первобытное знание: дополнительный навык',1,own.length?own:unowned(record,'skill',SKILL),'skill');}
  if(sub==='Путь тотемного воина'&&[3,6,14].includes(l))add('totem_'+l,'Тотемное животное (ур. '+l+')',1,TOTEM);
  if(sub==='Путь буревестника'&&l>=3)add('storm_'+l,l===3?'Среда ауры бури':'Среда ауры бури (можно изменить)',1,l===3?['Пустыня','Море','Тундра']:[NO,'Пустыня','Море','Тундра']);
  if(sub==='Путь фанатика'&&l===3)add('zealot_damage','Божественный гнев: вид урона',1,['Излучение','Некротическая энергия']);
 }
 if(cid==='fighter'){
  if(sub==='Мастер боевых искусств'&&l===3)tool('student_war','Ученик войны: ремесленный инструмент');
  if(['Кавалерист','Самурай'].includes(sub)&&l===3)prof('courtier_proficiency','Дополнительный навык или язык',[...opt('skill',['Выступление','История','Проницательность','Убеждение',...(sub==='Кавалерист'?['Уход за животными']:[])]),...lang]);
  if(sub==='Самурай'&&l===7&&has(record,'save','Мудрость'))add('samurai_save','Изящный придворный: спасбросок',1,unowned(record,'save',['Интеллект','Харизма']),'save');
  if(sub==='Рунный рыцарь'){
   if(l===3)extraToolIfOwned('Инструменты кузнеца','smith_tool');
   const options=RUNES.filter((v,i)=>i<4||l>=7),known=values(record,'martial_rune'),newCount=l===3?2:[7,10,15].includes(l)?1:0;
   add('rune','Резчик рун: известные руны',newCount,options.filter(v=>!known.includes(v)));
   if(l>3)replacement('rune','Замена известной руны',known,options,picks.martial_rune||[]);
  }
  if(sub==='Мистический лучник'){
   if(l===3){
    const available=unowned(record,'skill',['Магия','Природа']);add('arcane_archer_skill','Знания лучника: навык',1,available.length?available:unowned(record,'skill',SKILL),'skill');
    add('arcane_archer_cantrip','Знания лучника: заговор',1,['Prestidigitation','Druidcraft'].map(en=>spell(en)).filter(Boolean).map(s=>s.name),'martialSpell');
   }
   if([3,7,10,15,18].includes(l))add('arcane_shot','Варианты магического выстрела',l===3?2:1,SHOTS.filter(v=>!values(record,'martial_arcane_shot').includes(v)));
  }
 }
 if(cid==='monk'){
  if(sub==='Путь четырёх стихий'){
   if([3,6,11,17].includes(l)){
    const known=values(record,'martial_discipline'),options=Object.keys(DISC).filter(v=>DISC[v]<=l);
    add('discipline','Стихийная дисциплина',1,options.filter(v=>v!=='Родство со стихией'&&!known.includes(v)));
    if(l>3)replacement('discipline','Замена известной стихийной дисциплины',known,options,picks.martial_discipline||[]);
   }
  }
  if(sub==='Путь кэнсэя'){
   const known=(record.grants||[]).filter(g=>g.slot?.startsWith('martial_kensei_')&&g.pool==='weapon').map(g=>g.value);
   const available=kWeapons.filter(x=>!known.some(v=>norm(v)===norm(x.name)));
   if(l===3){
    add('kensei_melee','Оружие кэнсэя: рукопашное',1,available.filter(x=>x.group.endsWith('melee')).map(x=>x.name),'weapon');
    add('kensei_ranged','Оружие кэнсэя: дальнобойное',1,available.filter(x=>x.group.endsWith('ranged')).map(x=>x.name),'weapon');
    const art=unowned(record,'tool',['Инструменты каллиграфа','Инструменты художника']);tool('kensei_art','Путь кэнсэя: инструмент',art.length?art:TOOL_NAMES.artisan);
   } else if([6,11,17].includes(l))add('kensei_more','Новое оружие кэнсэя',1,available.map(x=>x.name),'weapon');
  }
  if(sub==='Путь пьяного мастера'&&l===3){
   if(has(record,'skill','Выступление'))add('drunken_skill','Замена владения Выступлением',1,unowned(record,'skill',SKILL),'skill');
   extraToolIfOwned('Инструменты пивовара','drunken_tool');
  }
 }
 if(cid==='rogue'&&sub==='Комбинатор'&&l===3){
  add('mastermind_gaming','Интриган: игровой набор',1,unowned(record,'tool',TOOL_NAMES.gaming),'tool');
  add('mastermind_languages','Интриган: языки',2,unowned(record,'language',LANG),'language');
  extraToolIfOwned('Набор для грима','mastermind_disguise',['Набор для фальсификации']);extraToolIfOwned('Набор для фальсификации','mastermind_forgery',['Набор для грима']);
 }
 // A multi-tool duplicate can offer multiple groups; exclude sibling selections to avoid duplicate grants.
 const replacements=groups.filter(g=>g.pool==='tool');
 for(const g of replacements){
  const chosen=new Set(replacements.filter(x=>x.id!==g.id).flatMap(x=>picks[x.id]||[]));
  g.options=g.options.filter(v=>!chosen.has(v));
 }
 return groups;
}
export function martialChoiceGrant(g,value){
 if(!g.id.startsWith('martial_'))return {pool:g.pool,value,slot:g.id};
 if(value===NO||g.id.endsWith('_replace')||/^martial_storm_(?!3$)/.test(g.id))return null;
 if(g.pool==='mixed'){const [pool,...v]=value.split('::');return {pool,value:v.join('::'),slot:g.id,sourceType:'subclass'};}
 if(g.pool==='martialSpell'){const s=SPELLS.find(x=>x.name===value);if(!s)throw Error('Неизвестный заговор: '+value);return {pool:'spell',value:s.id,slot:'cantrip',sourceType:'subclass'};}
 return {pool:g.pool,value,slot:g.id,sourceType:g.id==='martial_primal_knowledge'?'class':'subclass'};
}
export function martialReplaceChoices(out,extras={},original=structuredClone(out)){
 const eligible=new Map(martialChoices(original,out.labels?.subclass,extras).map(g=>[g.id,g]));
 for(const [id,picks] of Object.entries(extras)){if(!/^martial_(?:rune_replace|discipline_replace|storm_(?!3$)\d+)$/.test(id))continue;const group=eligible.get(id);if(!group||picks?.length!==1||!group.options.includes(picks[0]))throw Error('Недопустимая замена особенности: '+id);}
 for(const [id,picks] of Object.entries(extras)){if(/^martial_storm_(?!3$)/.test(id)&&picks?.[0]&&picks[0]!==NO){const previous=(out.grants||[]).find(g=>g.slot==='martial_storm_3');if(previous){previous.replaces=previous.value;previous.value=picks[0];previous.kind='replacement';}else out.grants.push({pool:'feature',value:picks[0],source:{type:'subclass',id:out.subclassId},level:lvl(out)+1,slot:'martial_storm_3',kind:'choice'});}}
 for(const key of ['rune','discipline']){
  const choice=extras['martial_'+key+'_replace']?.[0];if(!choice||choice===NO)continue;
  const [old,next]=choice.split(' → '),g=(out.grants||[]).find(g=>g.slot==='martial_'+key&&g.value===old);
  if(!g||!next)throw Error('Недопустимая замена: '+choice);
  g.replaces=old;g.value=next;g.kind='replacement';
 }
}
/** Fixed gains (including skills/expertise, not duplicate bonuses). **/
export function martialFixedGrants(out,l,sub){
 const grants=[],cid=out.classId;
 const add=(pool,value,slot=null)=>{if(!has(out,pool,value)&&!grants.some(g=>g.pool===pool&&norm(g.value)===norm(value)))grants.push({pool,value,slot});};
 if(cid==='fighter'&&sub==='Самурай'&&l===7){
  if(!has(out,'save','Интеллект')&&!has(out,'save','Харизма'))add('save','Мудрость');
  else if(!has(out,'save','Мудрость'))add('save','Мудрость');
 }
 if(cid==='fighter'&&sub==='Рунный рыцарь'&&l===3){add('tool','Инструменты кузнеца');add('language','Великаний');}
 if(cid==='barbarian'&&sub==='Путь великана'&&l===3)add('language','Великаний');
 if(cid==='fighter'&&sub==='Рыцарь Пурпурного дракона'&&l===7){
  add('skill','Убеждение');
  add('expertise','Убеждение');
 }
 if(cid==='rogue'&&sub==='Комбинатор'&&l===3){add('tool','Набор для грима');add('tool','Набор для фальсификации');}
 if(cid==='rogue'&&sub==='Скаут'&&l===3){for(const s of ['Природа','Выживание']){add('skill',s);add('expertise',s);}}
 if(cid==='rogue'&&sub==='Мистический ловкач'&&l===3){const s=spell('Mage Hand');if(s&&!out.grants?.some(g=>g.pool==='spell'&&g.value===s.id&&g.source?.type==='subclass'))grants.push({pool:'spell',value:s.id,slot:'cantrip'});}
 if(cid==='monk'&&sub==='Путь четырёх стихий'&&l===3)add('feature','Родство со стихией','martial_discipline');
 if(cid==='monk'&&sub==='Путь пьяного мастера'&&l===3){add('skill','Выступление');add('tool','Инструменты пивовара');}
 return grants;
}
export function martialCantripFilter(cid,l,options){return cid==='rogue'&&l===3?options.filter(s=>norm(s.nameEn)!=='mage hand'):options;}
export function martialSpeedBonus(record){return record.classId==='rogue'&&record.labels?.subclass==='Скаут'&&lvl(record)>=9?10:0;}
export function martialInitiativeBonus(record){
 const { classId, labels }=record;
 if(classId==='wizard'&&labels?.subclass==='Магия хронургии'&&lvl(record)>=2)return mod(record.stats?.int);
 return classId==='rogue'&&labels?.subclass==='Дуэлянт'&&lvl(record)>=3?mod(record.stats?.cha):0;
}
export function isKenseiWeapon(record,item){return record.classId==='monk'&&record.labels?.subclass==='Путь кэнсэя'&&(record.grants||[]).some(g=>g.pool==='weapon'&&g.slot?.startsWith('martial_kensei_')&&norm(g.value)===norm(item?.name));}
export function martialResources(record){
 const l=lvl(record),sub=record.labels?.subclass,items=[];
 const add=(id,name,max,rest)=>items.push({id,name,max,rest});
 if(record.classId==='fighter'&&sub==='Рунный рыцарь'){
  for(const rune of values(record,'martial_rune'))add('martial-rune:'+rune,rune,l>=15?2:1,'short');
  if(l>=3)add('martial-giant-might','Мощь великана',Math.ceil(l/4)+1,'long');
  if(l>=7)add('martial-runic-shield','Рунический щит',Math.ceil(l/4)+1,'long');
 }
 if(record.classId==='fighter'&&sub==='Мистический лучник'&&l>=3)add('martial-arcane-shot','Магический выстрел',2,'short');
 if(record.classId==='fighter'&&sub==='Самурай'&&l>=3)add('martial-fighting-spirit','Боевой дух',3,'long');
 return items;
}




/** Structured selections are visible in the sheet with local rules, without pretending to automate situational effects. */
export function martialChosenFeatures(record){
 const cid=record.classId, sub=record.labels?.subclass, className={barbarian:'Варвар',fighter:'Воин',monk:'Монах',rogue:'Плут'}[cid];
 const entry=SUBCLASS_FEATURES[className]?.[sub], desc=entry?.descriptions||{};
 const manual='Ситуативные эффекты, дистанция, цели и условия применения учитываются вручную.';
 const result=[], seen=new Set();
 const add=(name,text,source='Выбор подкласса')=>{if(!seen.has(name)){seen.add(name);result.push({name,text:[text||'Проверьте условия выбранной особенности по описанию подкласса.',manual].join('\n\n'),source});}};
 const section=(text,heading,others)=>{
  const lines=String(text||'').split('\n'), match=(line,v)=>line.startsWith(v+'.')||line.startsWith(v+' (')||line.startsWith(v+' —');
  const at=lines.findIndex(line=>match(line,heading));if(at<0)return '';
  const stop=lines.findIndex((line,i)=>i>at&&others.some(v=>match(line,v)));
  return lines.slice(at,stop<0?undefined:stop).join('\n').trim();
 };
 const selectedText=(value,others)=>Object.values(desc).map(text=>section(text,value,others)).find(Boolean)||'';
 for(const g of record.grants||[]){
  const slot=g.slot||'', value=String(g.value);
  if(!slot.startsWith('martial_'))continue;
  if(slot.startsWith('martial_totem_')){
   const level=Number(slot.split('_').at(-1)), key={3:'ТОТЕМНЫЙ ДУХ',6:'АСПЕКТ ЗВЕРЯ',14:'ГАРМОНИЯ ТОТЕМА'}[level];
   const animal=value.replace(/ \(SCAG\)$/,'');
   add('Тотем '+level+' ур. — '+value,section(desc[key],animal,TOTEM.map(v=>v.replace(/ \(SCAG\)$/,''))), 'Путь тотемного воина');
  }else if(slot==='martial_storm_3'){
   const features=Object.entries(entry?.features||{}).filter(([l])=>Number(l)<=lvl(record)).flatMap(([,f])=>f);
   const text=features.map(k=>section(desc[k],value,['Пустыня','Море','Тундра'])).filter(Boolean).join('\n\n');
   add('Среда ауры — '+value,text,'Путь буревестника');
  }else if(slot==='martial_zealot_damage')add('Божественный гнев — '+value,desc['БОЖЕСТВЕННЫЙ ГНЕВ'],'Путь фанатика');
  else if(slot==='martial_rune')add(value,selectedText(value,RUNES),'Рунный рыцарь');
  else if(slot==='martial_arcane_shot')add(value,selectedText(value,SHOTS),'Мистический лучник');
  else if(slot==='martial_discipline')add(value,selectedText(value,Object.keys(DISC)),'Путь четырёх стихий');
  else if(slot.startsWith('martial_kensei_')&&g.pool==='weapon')add('Оружие кэнсэя — '+value,'Выбранное оружие считается монашеским; владение сохранено. Особенности пути применяются при соблюдении ограничений.', 'Путь кэнсэя');
  else if(g.pool==='tool'||g.pool==='skill'||g.pool==='language'||g.pool==='save')add('Владение — '+value,'Владение получено в результате выбора и внесено в лист.',g.source?.type==='class'?'Выбор класса':'Выбор подкласса');
 }
 return result;
}


