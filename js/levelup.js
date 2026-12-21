import { EXPANSION_BACKGROUNDS } from './data/background-expansion.js';
/** Single-class progression for D&D 5e (2014), levels 2–20.
 * Pure operations: projected game record in, new record out. No persistence or DOM.
 */
import { CLASS_DESCRIPTIONS } from './data/class_descriptions.js';
import { CLASS_FEATURES, featureName, isOptionalFeature } from './data/class_features.js';
import { SUBCLASS_FEATURES } from './data/subclass_features.js';
import { subclassVariants } from './data/subclass-variants.js';
import { FIND_FAMILIAR, hasChainPact, selectCompanion } from './companions.js';
import { SUBCLASS_LEVEL } from './data/class_lvl1_subclasses.js';
import { PROG_COLS, PROG_VALS, PROG_TCEPLAIN } from './data/class_progression.js';
import { FEATS } from './data/feats.js';
import { FEAT_MECH, FEAT_CHOICES, ABIL, ABIL_NAME, featRequirementWarning } from './feats-mech.js';
import { SPELLS, getSpellById } from './data/spells.js';
import { equipProfs, ITEMS } from './equipment.js';
import { FIGHTING_STYLES, MANEUVERS } from './data/class_lvl1.js';
import { METAMAGIC } from './data/metamagic.js';
import { INVOCATIONS } from './data/warlock_invocations.js';
import {casterChoices,casterAutomaticGrants,casterChoiceEffect,casterUpcomingIds} from './caster-fixes.js';
import {artificerExtraChoices,applyArtificerLevelUp} from './artificer.js';
import {hybridExtraChoices,hybridStyleNames,hybridSpellChoices,hybridFixedGrants,hybridFeatureNames,HYBRID_NO_LANGUAGE,invocationReplacementChoices,applyInvocationReplacement} from './hybrid-fixes.js';
import {martialChoices,martialFixedGrants,martialCantripFilter,martialChoiceGrant,martialReplaceChoices} from './martial-fixes.js';

export const XP_THRESHOLDS = [0,300,900,2700,6500,14000,23000,34000,48000,64000,85000,100000,120000,140000,165000,195000,225000,265000,305000,355000];
export const HIT_DICE = {barbarian:12, fighter:10, paladin:10, ranger:10, wizard:6, sorcerer:6, bard:8, cleric:8, druid:8, monk:8, rogue:8, warlock:8, artificer:8};
export const classNameFor = id => Object.keys(CLASS_DESCRIPTIONS).find(n => CLASS_DESCRIPTIONS[n].id === id) || id;
export const levelOf = r => Math.max(1, r.levels?.length || r.level || 1);
export const abilityMod = n => Math.floor(((n ?? 10)-10)/2);
export const proficiencyAt = l => Math.floor((l-1)/4)+2;
export const asiAt = (cid,l) => [4,8,12,16,19].includes(l) || cid==='fighter' && [6,14].includes(l) || cid==='rogue' && l===10;
export function progressionValue(cid,col,l) { return PROG_VALS[cid]?.[PROG_COLS[cid]?.indexOf(col)]?.[l-1] ?? '—'; }
const numeric = v => /^\d+$/.test(String(v)) ? +v : 0;
const countDelta = (cid,col,l) => Math.max(0,numeric(progressionValue(cid,col,l))-numeric(progressionValue(cid,col,l-1)));
const third = (cid,sub) => cid==='fighter' && /мистический рыцарь/i.test(sub||'') || cid==='rogue' && /мистический ловкач/i.test(sub||'');
const THIRD_KNOWN = [0,0,3,4,4,4,5,6,6,7,8,8,9,10,10,11,11,11,12,13];
const THIRD_SLOTS = [[],[],[2],[3],[3],[3],[4,2],[4,2],[4,2],[4,3],[4,3],[4,3],[4,3,2],[4,3,2],[4,3,2],[4,3,3],[4,3,3],[4,3,3],[4,3,3,1],[4,3,3,1]];

export function spellSlotsAt(cid,l,sub='') {
  if (third(cid,sub)) return THIRD_SLOTS[l-1]?.slice() || [];
  if(cid==='warlock') {
    const n=numeric(progressionValue(cid,'Ячейки заклинаний',l)), k=numeric(progressionValue(cid,'Уровень ячеек',l));
    return Array.from({length:k},(_,i)=>i===k-1?n:0);
  }
  const value=progressionValue(cid,'Ячейки заклинаний',l);
  return value==='—' ? [] : value.split('·').map(x=>numeric(x.trim())).filter(Boolean);
}
export function spellAbility(cid,sub='') {
 return ({bard:'cha',cleric:'wis',druid:'wis',wizard:'int',artificer:'int',warlock:'cha',sorcerer:'cha',paladin:'cha',ranger:'wis'})[cid] || (third(cid,sub)?'int':null);
}
export function prepareLimit(record) {
 const l=levelOf(record), cid=record.classId, a=spellAbility(cid,record.labels?.subclass);
 if (!['wizard','artificer','cleric','druid','paladin'].includes(cid) || !spellSlotsAt(cid,l).length) return 0;
 return Math.max(1,abilityMod(record.stats[a]) + (['artificer','paladin'].includes(cid)?Math.floor(l/2):l));
}
const SKILLS = ['Акробатика','Атлетика','Восприятие','Выживание','Выступление','Запугивание','История','Ловкость рук','Магия','Медицина','Обман','Природа','Проницательность','Религия','Расследование','Скрытность','Убеждение','Уход за животными'];
const allSubclassNames = cid => Object.keys(SUBCLASS_FEATURES[classNameFor(cid)] || {});
export function subclassChoices(record) { return levelOf(record)+1===SUBCLASS_LEVEL[record.classId] && !record.subclassId ? allSubclassNames(record.classId) : []; }
export function newFeatures(record, subclassName=record.labels?.subclass) {
 const l=levelOf(record)+1, cls=classNameFor(record.classId);
 const tce=record.classVariant==='tce';
 const base=(CLASS_FEATURES[cls]?.[l]||[]).filter(v=>tce||(!isOptionalFeature(v)&&!PROG_TCEPLAIN.includes(featureName(v)))).map(featureName);
 const sub=SUBCLASS_FEATURES[cls]?.[subclassName]?.features?.[l] || [];
 return hybridFeatureNames(record,l,[...base,...sub].filter(x=>typeof x==='string'),subclassName);
}
const known = record => new Set((record.grants||[]).filter(g=>g.pool==='spell'&&(!['race','subrace','feat'].includes(g.source?.type)||(g.source?.type==='feat'&&g.source.id==='magic-initiate'&&record.levels?.[0]?.choices?.spellFeatClass?.['magic-initiate']===record.classId))).map(g=>Number(g.value)));
export const GENIE_KINDS=['Дао','Джинн','Ифрит','Марид'];
const genieSpells={
 common:['detect evil and good','phantasmal force','create food and water','phantasmal killer','creation','wish'],
 'Дао':['sanctuary','spike growth','meld into stone','stone shape','wall of stone'],
 'Джинн':['thunderwave','gust of wind','wind wall','greater invisibility','seeming'],
 'Ифрит':['burning hands','scorching ray','fireball','fire shield','flame strike'],
 'Марид':['fog cloud','blur','sleet storm','control water','cone of cold']
};
function genieKind(record,picks={}){
 const raw=picks.genie_kind?.[0]||record.levels?.[0]?.choices?.subclass?.genie_kind?.[0]||record.subclassChoices?.genie_kind?.[0]||record._wizardState?.mecSubclassChoices?.genie_kind?.[0]||(record.grants||[]).find(g=>g.slot==='genie_kind')?.value||(record.grants||[]).find(g=>String(g.value).startsWith('Сосуд гения:'))?.value?.replace('Сосуд гения: ','');
 return GENIE_KINDS.find(k=>String(raw||'').startsWith(k));
}
// PHB 2014 Circle of the Land: pairs in druid levels 3, 5, 7 and 9.
export const LAND_SPELLS={
 'Арктика':['hold person','spike growth','sleet storm','slow','freedom of movement','ice storm','commune with nature','cone of cold'],
 'Побережье':['mirror image','misty step','water breathing','water walk','control water','freedom of movement','conjure elemental','scrying'],
 'Пустыня':['blur','silence','create food and water','protection from energy','blight','hallucinatory terrain','insect plague','wall of stone'],
 'Лес':['barkskin','spider climb','call lightning','plant growth','divination','freedom of movement','commune with nature','tree stride'],
 'Луга':['invisibility','pass without trace','daylight','haste','divination','freedom of movement','dream','insect plague'],
 'Горы':['spider climb','spike growth','lightning bolt','meld into stone','stone shape','stoneskin','passwall','wall of stone'],
 'Болото':['darkness',"melf's acid arrow",'water walk','stinking cloud','freedom of movement','locate creature','insect plague','scrying'],
 'Подземье':['spider climb','web','gaseous form','stinking cloud','greater invisibility','stone shape','cloudkill','insect plague']
};
export function landKind(record){return (record.grants||[]).find(g=>g.slot==='land_kind')?.value;}
const isLand=sub=>String(sub||'').toLowerCase()==='круг земли';
const spellOptions=(record,cid,max,min=1,schools=null,all=false,extraPicks={})=>{
 const cls=classNameFor(cid),sub=record.labels?.subclass,kind=genieKind(record,extraPicks);
 const applicable=s=>s.classes.includes(cls)||(record.classVariant==='tce'&&s.classesTce.includes(cls))||(cid==='sorcerer'&&(/божественная душа/i.test(sub||'')||record.subclassId==='sorcerer-divine-soul')&&s.classes.includes('Жрец'))||(cid==='warlock'&&(sub==='Гений'?[...genieSpells.common,...(genieSpells[kind]||[])].includes(s.nameEn.toLowerCase()):s.subclasses?.some(sc=>sc.class===cls&&sc.name===sub)));
 const traditions = ['Магия хронургии','Магия гравитургии'];
 const dunamancy = spell => spell.subclasses?.some(entry => entry.class === 'Волшебник' && traditions.includes(entry.name));
 const hasDunamancy = spell => cid === 'wizard' && traditions.includes(sub) &&
   spell.subclasses?.some(entry => entry.class === cls && entry.name === sub);
 const dimir=/димиров|dimir.operative/i.test(record.labels?.background||record.backgroundId||'')||/димиров|dimir.operative/i.test(record.backgroundId||'');
 const isCaster=!!spellAbility(record.classId,record.labels?.subclass)&&spellSlotsAt(record.classId,levelOf(record),record.labels?.subclass).length>0;
 const chain=cid==='warlock'&&(extraPicks.pact?.[0]==='Договор цепи'||hasChainPact(record));
 const permitted=s=>(!chain||s.id!==FIND_FAMILIAR)&&(s.id!==741||(dimir&&isCaster))&&(!dunamancy(s)||hasDunamancy(s));
 const guild = EXPANSION_BACKGROUNDS.find(bg => bg.id === record.backgroundId || bg.name === record.labels?.background);
 const guildList = new Set(guild?.spellIds || []);
 return SPELLS.filter(s=>permitted(s)&&s.level>=min&&s.level<=max&&(all||applicable(s)||hasDunamancy(s)||guildList.has(s.id)||(s.id===741&&dimir&&isCaster))&&(!schools||schools.includes(s.school))&&!known(record).has(s.id)).sort((a,b)=>a.level-b.level||a.name.localeCompare(b.name,'ru'));
};
/** Each group is a mandatory choice. IDs are stable across UI redraws. */
export function spellChoices(record,subclassName=record.labels?.subclass,extraPicks={}) {
 const l=levelOf(record)+1, cid=record.classId, slots=spellSlotsAt(cid,l,subclassName), max=slots.length, groups=[];
 const reserved=new Set([...hybridFixedGrants(record,subclassName,l).filter(g=>g.pool==='spell').map(g=>g.value),...casterUpcomingIds(record,subclassName)]);
 const options=(cid,max,min=1,schools=null,all=false)=>spellOptions({...record,labels:{...record.labels,subclass:subclassName}},cid,max,min,schools,all,extraPicks).filter(s=>!reserved.has(s.id));
 const group=(id,title,n,opts)=>{if(n>0) groups.push({id,title,n,options:opts});};
 if(third(cid,subclassName)) {
  const newCan=l===3?2:l===10?1:0;
  group('cantrip','Заговоры',newCan,martialCantripFilter(cid,l,options('wizard',0,0)));
  const n=THIRD_KNOWN[l-1]-THIRD_KNOWN[l-2], unrestricted=l===3?1:[8,14,20].includes(l)?n:0;
  const schools=cid==='fighter'?['Ограждение','Воплощение']:['Очарование','Иллюзия'];
  group('known','Заклинания выбранных школ',n-unrestricted,options('wizard',max,1,schools));
  group('any','Заклинания любых школ',unrestricted,options('wizard',max));
  return groups;
 }
 group('cantrip','Новые заговоры',countDelta(cid,'Известные заговоры',l)+(cid==='druid'&&isLand(subclassName)&&l===2?1:0),options(cid,0,0));
 let n=countDelta(cid,'Известные заклинания',l);
 if(cid==='bard' && [10,14,18].includes(l)) {
  group('secrets','Тайны магии',2,options(cid,max,0,null,true)); n=Math.max(0,n-2);
 }
 if(cid==='bard' && /знани/i.test(subclassName||'') && l===6) group('extra-secrets','Дополнительные тайны магии',2,options(cid,max,0,null,true));
 group('known','Новые известные заклинания',n,options(cid,max));
 if(cid==='wizard') group('book','Новые заклинания в книге',2,options(cid,max));
 if(cid==='warlock'&&l===3&&extraPicks.pact?.[0]==='Договор гримуара') group('tome','Заговоры Договора гримуара',3,options(cid,0,0,null,true));
 if(cid==='warlock' && [11,13,15,17].includes(l)) group('arcanum','Таинственный арканум',1,options(cid,(l+1)/2,(l+1)/2));
 groups.push(...hybridSpellChoices(record,subclassName,extraPicks));
 return groups;
}
/** High-frequency level choices with automatic grants. Rare nested choices use notes. */
export function extraChoices(record, subclassName=record.labels?.subclass, picks={}, spellPicks={}, replaceSpell={}) {
 const l=levelOf(record)+1,cid=record.classId, groups=[], grants=record.grants||[], tce=record.classVariant==='tce';
 const vals=(pool,slot)=>grants.filter(g=>g.pool===pool&&(!slot||g.slot===slot)).map(g=>g.value);
 const add=(id,title,n,options,pool='feature')=>{
   if(n>0)groups.push({id,title,n,options:[...new Set(options)].filter(v=>!vals(pool,id).includes(v)),pool});
 };
 if(cid==='druid'&&isLand(subclassName)&&l>=3&&!landKind(record))add('land_kind','Местность Круга земли',1,Object.keys(LAND_SPELLS));
 if(cid==='bard'&&subclassName==='Коллегия знаний'&&l===3)add('lore_skills','Дополнительные навыки',3,SKILLS.filter(v=>!vals('skill').includes(v)),'skill');
 if((cid==='bard' && [3,10].includes(l))||(cid==='rogue'&&l===6)){
   const lore=cid==='bard'&&subclassName==='Коллегия знаний'&&l===3?(picks.lore_skills||[]).filter(v=>SKILLS.includes(v)&&!vals('skill').includes(v)):[];
   const options=[...new Set([...vals('skill'),...lore])].filter(v=>!vals('expertise').includes(v));
   if(cid==='rogue'&&vals('tool').includes('Воровские инструменты')&&!vals('expertise').includes('Воровские инструменты'))options.push('Воровские инструменты');
   add('expertise','Компетентность',2,options,'expertise');
 }
 if(cid==='sorcerer'&&[3,10,17].includes(l)) add('metamagic','Метамагия',l===3?2:1,METAMAGIC.filter(x=>tce||!x.isOptional).map(x=>x.name));
 if(cid==='warlock'){
   if(subclassName==='Гений'&&!genieKind(record))add('genie_kind','Вид гения (уточните покровителя)',1,GENIE_KINDS);
   if(l===3)add('pact','Предмет договора',1,['Договор цепи','Договор клинка','Договор гримуара',...(tce?['Договор талисмана']:[])]);
   const pact=picks.pact?.[0]||vals('feature','pact')[0];
   const inc=countDelta(cid,'Известные воззвания',l);
   // Limit by level, pact and non-level requirements. Spell prerequisite is read from known spell names.
   const ids=new Set(known(record));
   if(replaceSpell.from&&replaceSpell.to){ids.delete(Number(replaceSpell.from));ids.add(Number(replaceSpell.to));}
   for(const list of Object.values(spellPicks||{}))for(const id of list||[])if(id)ids.add(Number(id));
   const ownSpells=[...ids].map(id=>getSpellById(id)?.name?.toLowerCase()).filter(Boolean);
   const curse=ownSpells.includes('сглаз')||/ведьмовской клинок/i.test(subclassName||'')||vals('feature','invocation').some(v=>/знак дурного предзнаменования/i.test(v))||(picks.invocation||[]).some(v=>/знак дурного предзнаменования/i.test(v))&&l>=5;
   const inv=INVOCATIONS.filter(x=>(x.minWarlockLevel||0)<=l&&(!x.pact||x.pact===pact))
    .filter(x=>{const req=String(x.prerequisite||'').toLowerCase();if(req.includes('способность колдуна к проклятию'))return curse;if(req.includes('заговор'))return ownSpells.some(n=>req.includes(n));return true;})
    .map(x=>x.name);
   add('invocation','Таинственные воззвания',inc,inv);
   groups.push(...invocationReplacementChoices(record,picks,inv));
 }
 if(cid==='fighter'&&subclassName==='Мастер боевых искусств'&&[3,7,10,15].includes(l))
   add('maneuver','Боевые приёмы',l===3?3:2,[...MANEUVERS.PHB,...(tce?MANEUVERS.TCE:[])]);
 let styleNames=null;
 if(cid==='paladin'&&l===2)styleNames=['Дуэлянт','Оборона','Защита','Сражение большим оружием'];
 if(cid==='ranger'&&l===2)styleNames=['Дуэлянт','Оборона','Стрельба','Сражение двумя оружиями'];
 if(cid==='fighter'&&subclassName==='Чемпион'&&l===10)styleNames=FIGHTING_STYLES.filter(x=>x.source==='PHB').map(x=>x.name);
 if(cid==='bard'&&subclassName==='Коллегия мечей'&&l===3)styleNames=['Дуэлянт','Сражение двумя оружиями'];
 if(styleNames)styleNames=hybridStyleNames(record,styleNames);
 if(styleNames)add('fighting_style','Боевой стиль',1,styleNames.filter(v=>!vals('feature','fighting_style').includes(v)));
 groups.push(...casterChoices(record,subclassName,spellPicks),...artificerExtraChoices(record,subclassName,picks),...hybridExtraChoices(record,subclassName,picks),...martialChoices(record,subclassName,picks));
 return groups;
}
/** Candidate lists for optional spell replacement. */
export function replacementChoices(record,subclassName=record.labels?.subclass,fromId=null,extraPicks={}){
 const cid=record.classId, t=third(cid,subclassName), l=levelOf(record)+1;
 if(cid==='artificer'){
  const from=(record.grants||[]).filter(g=>g.pool==='spell'&&g.source?.type==='class'&&g.source.id===cid).map(g=>getSpellById(g.value)).filter(s=>s?.level===0&&s.classes.includes('Изобретатель'));
  return {from,to:spellOptions(record,cid,0,0)};
 }
 if(!['warlock','bard','sorcerer','ranger'].includes(cid)&&!t)return {from:[],to:[]};
 const chain=cid==='warlock'&&(extraPicks.pact?.[0]==='Договор цепи'||hasChainPact(record));
 const grants=(record.grants||[]).filter(g=>g.pool==='spell'&&g.source?.type==='class'&&!['arcanum','tome','ranger_awareness','chain_familiar'].includes(g.slot)&&(!chain||Number(g.value)!==FIND_FAMILIAR)&&getSpellById(g.value)?.level>0);
 const old=grants.find(g=>Number(g.value)===Number(fromId));
 const schools=t&&old?.slot!=='any'?(cid==='fighter'?['Ограждение','Воплощение']:['Очарование','Иллюзия']):null;
 return {legacySchoolRestriction:!!(t&&old&&!old.slot),from:grants.map(g=>getSpellById(g.value)),to:spellOptions({...record,labels:{...record.labels,subclass:subclassName}},t?'wizard':cid,spellSlotsAt(cid,l,subclassName).length,1,schools,false,extraPicks)};
}
const FEAT_LANGUAGES=['Бездны','Великаний','Гномий','Гоблинский','Глубокая речь','Дварфийский','Драконий','Инфернальный','Небесный','Общий','Орочий','Первичный','Полуросликов','Сильван','Подземный','Эльфийский'];
export function featNestedChoices(record,id){
 const c=FEAT_CHOICES[id];if(!c)return [];
 const own=(pool,value)=>(record.grants||[]).some(g=>g.pool===pool&&String(g.value).toLowerCase()===String(value).toLowerCase());
 const prof=equipProfs(record.grants);
 const result=[];
 if(c.languages)result.push({id:'languages',title:'Языки',n:c.languages,options:FEAT_LANGUAGES.filter(v=>!own('language',v))});
 if(c.weapons)result.push({id:'weapons',title:'Оружие',n:c.weapons,options:ITEMS.filter(i=>i.category==='weapon'&&/^(simple|martial)/.test(i.group)&&!prof.weapons.has(i.id)).map(i=>i.name)});
 if(c.skillsOrTools)result.push({id:'skillsOrTools',title:'Навыки / инструменты',n:c.skillsOrTools,options:[...SKILLS.filter(v=>!own('skill',v)).map(v=>'skill::'+v),...[...ITEMS.filter(i=>i.category==='tool').map(i=>i.name),'Транспорт (наземный)','Транспорт (водный)'].filter(v=>!own('tool',v)).map(v=>'tool::'+v)]});
 if(c.maneuvers)result.push({id:'maneuvers',title:'Приёмы',n:c.maneuvers,options:[...MANEUVERS.PHB,...(record.classVariant==='tce'?MANEUVERS.TCE:[])].filter(v=>!own('feature',v))});
 if(c.dcStat)result.push({id:'dcStat',title:'Характеристика Сл приёмов',n:1,options:c.dcStat});
 if(c.damage)result.push({id:'damage',title:'Вид урона',n:1,options:c.damage.filter(v=>!own('feature','Стихийный адепт: '+v))});
 return result;
}
export function featChoices(record) {
 const own=new Set((record.grants||[]).filter(g=>g.pool==='feat').map(g=>g.value));
 const casting = !!spellSlotsAt(record.classId,levelOf(record),record.labels?.subclass).length || (record.grants||[]).some(g=>g.pool==='spell');
 return FEATS.filter(f=>!own.has(f.id) || f.id==='elemental-adept').filter(f=>!featRequirementWarning(f,{scores:record.stats,armor:equipProfs(record.grants).armor,canCast:casting}));
}
function hpPerLevel(record) {
 return Number(record.subraceId==='dwarf-hill') + Number(record.subclassId==='sorcerer-draconic') + ((record.grants||[]).some(g=>g.pool==='feat'&&g.value==='tough')?2:0);
}
function levelHitPoints(record, projected, value) {
 const con=abilityMod(projected.stats?.con), prevCon=abilityMod(record.stats?.con);
 const bonus=hpPerLevel(projected), old=levelOf(record), die=HIT_DICE[record.classId];
 let retro=(bonus-hpPerLevel(record))*old;
 for(let i=0;i<old;i++){
  const base=i===0?die:record.levels?.[i]?.hp?.die;
  retro+=Number.isInteger(base)?Math.max(1,base+con)-Math.max(1,base+prevCon):con-prevCon;
 }
 const atLevel=Math.max(1,value+con)+bonus;
 const increase=Math.max(0,atLevel+retro);
 return {value,con,bonus,retro,atLevel,increase,max:(record.hp?.max??1)+increase};
}
export function previewFixedHitPoints(record) {
 const projected=record.classId==='barbarian'&&levelOf(record)===19
  ? {...record,stats:{...record.stats,con:Math.min(24,(record.stats?.con??10)+4)}} : record;
 return levelHitPoints(record,projected,Math.floor(HIT_DICE[record.classId]/2)+1);
}
function automaticSpellGrants(out,next,add,strict=true) {
 const cid=out.classId, sub=out.labels?.subclass;
 casterAutomaticGrants(out,next,add);
 // Circle spells are always prepared, including catch-up for an older record whose land is newly selected.
 if(cid==='druid'&&isLand(sub)&&next>=3){
  const kind=landKind(out),names=LAND_SPELLS[kind];
  if(!names&&strict)fail('Выберите местность Круга земли.');
  const count=Math.min(8,2*Math.floor((next-1)/2));
  const fixed=new Set(out.grants.filter(g=>g.pool==='spell'&&g.source?.type==='subclass'&&(g.slot==='always_prepared'||g.kind==='fixed')).map(g=>Number(g.value)));
  for(const name of (names||[]).slice(0,count)){const spell=SPELLS.find(s=>s.nameEn.toLowerCase()===name);if(!spell)fail('Нет заклинания Круга земли: '+name);if(!fixed.has(spell.id)){add('spell',spell.id,'subclass',out.subclassId,next,'always_prepared');fixed.add(spell.id);}}
 }
 // Domain/oath/specialist spells are prepared automatically. They do not consume preparation slots.
 if(['cleric','paladin','artificer'].includes(cid)&&sub) {
  const max=spellSlotsAt(cid,next,sub).length, fixed=new Set(out.grants.filter(g=>g.pool==='spell'&&g.source?.type==='subclass'&&(g.slot==='always_prepared'||g.kind==='fixed')).map(g=>Number(g.value)));
  for(const s of SPELLS.filter(s=>s.level>0&&s.level<=max&&s.subclasses?.some(sc=>sc.class===classNameFor(cid)&&sc.name===sub)))
   if(!fixed.has(s.id))add('spell',s.id,'subclass',out.subclassId,next,'always_prepared');
 }
}
export function previewLevelGrants(record,sub=record.labels?.subclass) {
 const next=levelOf(record)+1, projected={...record,labels:{...record.labels,subclass:sub},grants:record.grants||[]};
 const gains=[...martialFixedGrants(projected,next,sub),...hybridFixedGrants(projected,sub,next)];
 automaticSpellGrants(projected,next,(pool,value)=>gains.push({pool,value}),false);
 return gains;
}
const addGrant=(out,pool,value,sourceType,sourceId,level,slot=null,kind='fixed')=>{
 out.grants.push({pool,value,source:{type:sourceType,id:sourceId},level,slot,kind,replaces:null});return out.grants.length-1;
};
const fail = message => { throw new Error(message); };
/** opts: { method:'average'|'roll', roll, subclass, asi:{mode:'scores', increases} OR
 * {mode:'feat',feat,ability}, spells:{group:[id]}, xp, advancement:'milestone'|'xp', notes }.
 */
export function applyLevelUp(record,opts={}) {
 const possible=subclassChoices(record);
 if(opts.subclassVariant && possible.length){
  if(!possible.includes(opts.subclass)||!subclassVariants(opts.subclass).some(v=>v.id===opts.subclassVariant)) fail('Выберите доступный источник подкласса.');
  record={...record,subclassVariant:opts.subclassVariant};
 }
 const old=levelOf(record), next=old+1, cid=record.classId, die=HIT_DICE[cid];
 if(!die||old>=20) fail('Повышение уровня недоступно.');
 const advancement=opts.advancement??record.play?.advancement??record.advancement??'milestone';
 const xp=opts.xp??record.play?.experience??record.xp??0;
 if(!['xp','milestone'].includes(advancement)) fail('Неизвестный способ прокачки.');
 if(advancement==='xp' && (!Number.isInteger(xp)||xp<XP_THRESHOLDS[next-1])) fail('Недостаточно опыта для нового уровня.');
 if(opts.xp!=null && (!Number.isInteger(opts.xp)||opts.xp<0)) fail('Некорректное количество опыта.');
 const out=structuredClone(record);
 out.levels ||= []; out.grants ||= []; out.labels ||= {}; out.stats ||= {};
 const indexes=[];
 if(possible.length) {
  if(!possible.includes(opts.subclass)) fail('Выберите подкласс.');
  out.labels.subclass=opts.subclass; out.subclassId=cid+'-levelup:'+opts.subclass;
 }
 const sub=out.labels.subclass;
 if(asiAt(cid,next)) {
  const a=opts.asi;
  if(a?.mode==='scores') {
   const changes=Object.entries(a.increases||{});
   if(changes.reduce((s,[,n])=>s+n,0)!==2 || changes.some(([k,n])=>!ABIL.includes(k)||![1,2].includes(n)||((out.stats[k]??10)+n>20))) fail('Распределите два очка характеристик, максимум 20.');
   for(const [k,n] of changes) out.stats[k]=(out.stats[k]??10)+n;
  } else if(a?.mode==='feat') {
   const f=featChoices(record).find(f=>f.id===a.feat); if(!f) fail('Выберите доступную черту.');
   const m=FEAT_MECH[f.id]||{}, k=m.asi?.fixed || a.ability;
   if(m.asi?.choice && !m.asi.choice.includes(k)) fail('Выберите характеристику черты.');
   if(m.asi && (out.stats[k]??10)<20) out.stats[k]=(out.stats[k]??10)+1;
   indexes.push(addGrant(out,'feat',f.id,'feat',f.id,next,'asi','choice'));
   for(const v of m.armor||[]) indexes.push(addGrant(out,'armor',v,'feat',f.id,next));
   for(const v of m.weapon||[]) indexes.push(addGrant(out,'weapon',v,'feat',f.id,next));
   if(m.saveFromAsi) indexes.push(addGrant(out,'save',ABIL_NAME[k],'feat',f.id,next));
   for(const group of featNestedChoices(record,f.id)){
    const picked=a.choices?.[group.id]||[];
    if(picked.length!==group.n||new Set(picked).size!==picked.length||picked.some(v=>!group.options.includes(v)))fail('Заполните выбор черты: '+group.title);
    for(const value of picked){
     let pool='feature',v=value,slot='feat_'+group.id;
     if(group.id==='languages')pool='language';
     if(group.id==='weapons')pool='weapon';
     if(group.id==='skillsOrTools'){[pool,v]=value.split('::');slot='feat_skilled';}
     if(group.id==='maneuvers')slot='feat_maneuver';
     if(group.id==='dcStat')slot='feat_maneuver_dc';
     if(group.id==='damage')v='Стихийный адепт: '+v;
     indexes.push(addGrant(out,pool,v,'feat',f.id,next,slot,'choice'));
    }
   }

  } else fail('Выберите повышение характеристик или черту.');
 }
 // Первобытный чемпион: постоянное повышение СИЛ и ТЕЛ с новым пределом 24.
 if(cid==='barbarian'&&next===20){for(const k of ['str','con'])out.stats[k]=Math.min(24,(out.stats[k]??10)+4);}
 if(cid==='bard'&&next===3){
  const profs=sub==='Коллегия доблести'?[['armor','средние'],['armor','щиты'],['weapon','воинское оружие']]:sub==='Коллегия мечей'?[['armor','средние'],['weapon','Скимитар']]:[];
  for(const [pool,value] of profs)if(!out.grants.some(g=>g.pool===pool&&g.value===value)) indexes.push(addGrant(out,pool,value,'subclass',out.subclassId,next));
 }
 const additions=new Set(), groups=spellChoices(record,sub,opts.extras);
 for(const g of groups) {
  const picks=(opts.spells?.[g.id]||[]).map(Number);
  if(picks.length!==g.n || picks.some(id=>!g.options.some(s=>s.id===id)||additions.has(id)) || new Set(picks).size!==picks.length) fail('Заполните выбор: '+g.title);
  for(const id of picks) {
   additions.add(id); indexes.push(addGrant(out,'spell',id,'class',cid,next,g.id,'choice'));
  }
 }
  // Optional replacement of a known spell (one-for-one, not a gain).
 if(opts.replaceSpell?.from || opts.replaceSpell?.to){
  const replaceAllowed=['artificer','warlock','bard','sorcerer','ranger'].includes(cid)||third(cid,sub);
  const f=Number(opts.replaceSpell.from),t=Number(opts.replaceSpell.to);
  const oldGrantIndex=(record.grants||[]).findIndex(g=>g.pool==='spell'&&g.source?.type==='class'&&Number(g.value)===f&&!['arcanum','tome','ranger_awareness'].includes(g.slot));
  const candidate=getSpellById(t),oldSpell=getSpellById(f);
  const max=spellSlotsAt(cid,next,sub).length;
  const targetClass=third(cid,sub)?'wizard':cid;
  const allowed=cid==='artificer'?replacementChoices(record,sub).from.some(s=>s.id===f)&&replacementChoices(record,sub).to.some(s=>s.id===t):spellOptions({...record,labels:{...record.labels,subclass:sub}},targetClass,max,1,null,false,opts.extras).some(s=>s.id===t);
  if(!replaceAllowed||oldGrantIndex<0||(cid!=='artificer'&&(!oldSpell?.level||!candidate?.level))||!allowed||additions.has(t))fail('Недопустимая замена заклинания.');
  if(third(cid,sub)){
    const schools=cid==='fighter'?['Ограждение','Воплощение']:['Очарование','Иллюзия'];
    const old=out.grants[oldGrantIndex];
    if(old.slot!=='any'&&!schools.includes(candidate.school))fail('Выберите заклинание допустимой школы.');
  }
  // Preserve grant indexes; replace the value in-place in the cloned record.
  const previous=out.grants[oldGrantIndex];
  out.grants[oldGrantIndex]={...previous,value:t,replaces:f,kind:'replacement'};
 }
 const choices=extraChoices(record,sub,opts.extras||{},opts.spells||{},opts.replaceSpell||{});
 for(const id of ['invocation_replace_from','invocation_replace_to']){
  if(opts.extras?.[id]?.some(Boolean)&&!choices.some(g=>g.id===id))fail('Недопустимая замена воззвания.');
 }
 for(const g of choices){
  if(g.artificer)continue;
  const picks=opts.extras?.[g.id]||[];
  if(g.optional&&!picks.filter(Boolean).length)continue;
  if(picks.length!==g.n||new Set(picks).size!==picks.length||picks.some(v=>!g.options.includes(v)))fail('Заполните выбор: '+g.title);
  for(const v of picks){if(g.id.startsWith('invocation_replace_')||v===HYBRID_NO_LANGUAGE)continue;const q=martialChoiceGrant(g,v);if(q){const type=q.sourceType||(g.id==='bladesinger_weapon'?'subclass':'class');indexes.push(addGrant(out,q.pool,q.value,type,type==='subclass'?out.subclassId:cid,next,q.slot||g.id,'choice'));}casterChoiceEffect(out,g,v,next,(...args)=>indexes.push(addGrant(out,...args)));}
 }
 applyInvocationReplacement(out,opts.extras||{});
 martialReplaceChoices(out,opts.extras||{},record);
 for(const g of martialFixedGrants(out,next,sub))indexes.push(addGrant(out,g.pool,g.value,'subclass',out.subclassId,next,g.slot||null));
 for(const g of hybridFixedGrants(out,sub,next))indexes.push(addGrant(out,g.pool,g.value,g.sourceType,g.sourceType==='subclass'?out.subclassId:cid,next,g.slot,g.kind));
 applyArtificerLevelUp(record,out,next,sub,opts.extras||{},indexes);
 automaticSpellGrants(out,next,(...args)=>indexes.push(addGrant(out,...args)));
 for(const f of newFeatures(record,sub)) if(f!=='Увеличение характеристик') indexes.push(addGrant(out,'feature',f,'class',cid,next));
 const method=opts.method||'average', value=method==='average'?Math.floor(die/2)+1:Number(opts.roll);
 if(!['roll','average'].includes(method)||!Number.isInteger(value)||value<1||value>die) fail('Недопустимый бросок кости хитов.');
 const hp=levelHitPoints(record,out,value), current=out.hp?.current??out.hp?.max??1;
 out.hp={...out.hp,max:Math.max(1,hp.max),current:current===0?0:Math.min(hp.max,current+hp.increase)};
 out.levels.push({level:next,classId:cid,hp:{method,value:hp.atLevel,die:value},choices:structuredClone(opts),grants:indexes});
 out.level=next;
 out.xp=xp; out.advancement=advancement;
 out.play={...out.play,experience:out.xp,advancement:out.advancement};
 if(opts.rangerCompanion && (cid!=='ranger'||next!==3||sub!=='Повелитель зверей'||out.subclassVariant==='tce'||!selectCompanion(out,'ranger',opts.rangerCompanion))) fail('Выберите допустимого спутника следопыта.');
 if(cid==='warlock'&&next===3&&hasChainPact(out)&&!out.grants.some(g=>g.pool==='spell'&&Number(g.value)===FIND_FAMILIAR)) {
  indexes.push(addGrant(out,'spell',FIND_FAMILIAR,'class',cid,next,'chain_familiar','fixed'));
 }
 if(cid==='warlock'){const prev=spellSlotsAt(cid,old,sub),after=spellSlotsAt(cid,next,sub);if(prev.length!==after.length&&prev.length&&after.length){const used=out.play.slotsUsed?.[prev.length]||0;out.play.slotsUsed={...out.play.slotsUsed,[after.length]:Math.min(used,after[after.length-1])};delete out.play.slotsUsed[prev.length];}}
 return out;
}












