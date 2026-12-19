/** D&D 5e 2014 caster feature choices and special casting. Independent of UI/persistence. */
import {SPELLS,getSpellById} from './data/spells.js';
import {ITEMS,equipProfs} from './equipment.js';
const level=r=>Math.max(1,r.levels?.length||r.level||1);
const norm=s=>String(s||'').toLowerCase();
const spellByEn=name=>SPELLS.find(s=>norm(s.nameEn)===norm(name));
const grants=r=>r.grants||[];
const hasSpell=(r,id)=>grants(r).some(g=>g.pool==='spell'&&Number(g.value)===id&&!['race','feat','subrace'].includes(g.source?.type));
const picked=(r,slot)=>grants(r).filter(g=>g.slot===slot).map(g=>g.value);
const autoTable={
 'Круг спор': ['blindness/deafness','gentle repose','animate dead','gaseous form','blight','confusion','cloudkill','contagion'],
 'Круг дикого огня': ['cure wounds','burning hands','scorching ray','flaming sphere','revivify','plant growth','aura of life','fire shield','mass cure wounds','flame strike'],
 'Аберрантный разум':['dissonant whispers','arms of hadar','detect thoughts','calm emotions','hunger of hadar','sending','summon aberration',"evard's black tentacles","rary's telepathic bond",'telekinesis'],
 'Заводная душа':['protection from evil and good','alarm','lesser restoration','aid','protection from energy','dispel magic','summon construct','freedom of movement','greater restoration','wall of force'],
 'Лунное чародейство':['shield','ray of sickness','color spray','lesser restoration','blindness/deafness','alter self','dispel magic','vampiric touch','phantom steed','death ward','confusion','hallucinatory terrain',"rary's telepathic bond",'hold monster','mislead']
};
const bonusTable={
 'Коллегия духов':[[3,'guidance','bonus']],
 'Круг спор':[[2,'chill touch','bonus']],
 'Наездник на дрейке':[[3,'thaumaturgy','bonus']],
 'Круг звёзд':[[2,'guidance','bonus'],[2,'guiding bolt','always_prepared']],
 'Аберрантный разум':[[1,'mind sliver','bonus']],
 'Теневая магия':[[3,'darkness','bonus']],
 'Лунное чародейство':[[1,'sacred flame','bonus']],
 'Школа Некромантии':[[6,'animate dead','book']]
};
const eligible=(cid,sub)=>cid==='druid'&&['Круг дикого огня','Круг звёзд','Круг спор'].includes(sub)||cid==='bard'&&sub==='Коллегия духов'||cid==='ranger'&&sub==='Наездник на дрейке'||cid==='wizard'&&sub==='Школа Некромантии'||cid==='sorcerer'&&['Аберрантный разум','Заводная душа','Теневая магия','Лунное чародейство'].includes(sub);
function autoSpellCount(sub, next, length) {
 return Math.min(length, sub==='Круг спор' ? Math.min(8, 2*Math.floor((next-1)/2))
   : Math.ceil(next/2)*(sub==='Лунное чародейство'?3:2));
}
export function casterAutomaticGrants(out,next,add){
 const cid=out.classId,sub=out.labels?.subclass;
 const clsType=cid==='wizard'?'class':'subclass';
 const clsId=cid==='wizard'?cid:out.subclassId;
 const spell=(en,slot)=>{
  const s=spellByEn(en);if(!s)return;
  const slotExists=grants(out).some(g=>g.pool==='spell'&&Number(g.value)===s.id&&(g.slot===slot||g.source?.type==='subclass'&&g.kind==='fixed'&&slot!=='always_prepared'));
  if(slotExists||(slot==='book'&&hasSpell(out,s.id)))return;
  // For always-prepared spells, keep the fixed grant distinct from previous preparation.
  add('spell',s.id,clsType,clsId,next,slot,'fixed');
 };
 if(eligible(cid,sub)){
  const table=autoTable[sub];
  if(table){
   const count=autoSpellCount(sub,next,table.length);
   for(const en of table.slice(0,count))spell(en,cid==='druid'?'always_prepared':'bonus');
  }
  for(const [at,en,slot] of bonusTable[sub]||[])if(next>=at)spell(en,slot);
 }
 if(cid==='wizard'&&sub==='Школа Иллюзии'&&next===2&&!picked(out,'illusion_bonus').length)spell('minor illusion','bonus');
 if(cid==='wizard'&&sub==='Песнь клинка'&&next>=2){if(!grants(out).some(g=>g.pool==='armor'&&g.value==='лёгкие'))add('armor','лёгкие','subclass',out.subclassId,next,null,'fixed');if(!grants(out).some(g=>g.pool==='skill'&&g.value==='Выступление'))add('skill','Выступление','subclass',out.subclassId,next,null,'fixed');}
}
export function casterChoices(record,sub,spellPicks={}){
 const next=level(record)+1,cid=record.classId,result=[];
 const push=(id,title,n,options,pool='feature')=>result.push({id,title,n,options:[...new Set(options)],pool});
 if(cid==='wizard'&&sub==='Школа Иллюзии'&&next===2){
  const minor=spellByEn('minor illusion');
  if(minor&&hasSpell(record,minor.id))push('illusion_bonus','Дополнительный заговор Иллюзиониста',1,SPELLS.filter(s=>s.level===0&&s.classes.includes('Волшебник')&&!hasSpell(record,s.id)).map(s=>s.name));
 }
 if(cid==='wizard'&&sub==='Песнь клинка'&&next===2){
  push('bladesinger_weapon','Владение одноручным рукопашным оружием',1,ITEMS.filter(i=>i.category==='weapon'&&/^(simple|martial)/.test(i.group)&&i.group.includes('melee')&&!equipProfs(grants(record)).weapons.has(i.id)&&i.id!=='lance'&&!i.properties?.some(p=>p.id==='two-handed')).map(i=>i.name),'weapon');
  
 }
  if(cid==='cleric'&&sub==='Домен магии'&&next===17){
  for(const n of [6,7,8,9])push('arcana_mastery_'+n,'Мастерство магии — '+n+' круг',1,SPELLS.filter(s=>s.level===n&&s.classes.includes('Волшебник')).map(s=>s.name));
 }
 if(cid==='wizard'&&next>=18){
  const ids=new Set([...grants(record).filter(g=>g.pool==='spell'&&g.source?.type==='class'&&['book','spellbook'].includes(g.slot)).map(g=>Number(g.value)),...(spellPicks.book||[]).map(Number)]);
  const books=k=>[...ids].map(getSpellById).filter(s=>s?.level===k).map(s=>s.name);
  if(!picked(record,'mastery_1').length)push('mastery_1','Мастерство заклинаний — 1 круг',1,books(1));if(!picked(record,'mastery_2').length)push('mastery_2','Мастерство заклинаний — 2 круг',1,books(2));
  if(next===20)push('signature','Фирменные заклинания — 3 круг',2,books(3));
 }
 return result;
}
/** Convert extra choices to typed grants or preserve feature grant labels. */
export function casterChoiceEffect(out,group,value,next,add){
 if(group.id.startsWith('arcana_mastery_')){const s=SPELLS.find(s=>s.name===value&&s.level===Number(group.id.split('_').at(-1)));if(s)add('spell',s.id,'subclass',out.subclassId,next,'always_prepared','fixed');}
 if(group.id==='illusion_bonus'){
  const s=SPELLS.find(s=>s.name===value&&s.level===0);if(s)add('spell',s.id,'subclass',out.subclassId,next,'bonus','fixed');
 }
}
/** Add these IDs to fixed prepared set; signature spells don't consume preparation capacity. */
export function casterFixedPrepared(record){
 if(record.classId!=='wizard')return [];
 return picked(record,'signature').map(v=>SPELLS.find(s=>s.name===v&&s.level===3)?.id).filter(Boolean);
}
export function casterResources(record){
 const sub=record.labels?.subclass,l=level(record),out=[];
 if(record.classId==='druid'&&sub==='Круг звёзд'&&l>=2)out.push({id:'caster:starmap',name:'Звёздная карта: Направляющий снаряд',max:Math.ceil(l/4)+1,rest:'long'});
 if(record.classId==='wizard'&&l>=20)for(const id of casterFixedPrepared(record))out.push({id:'caster:signature:'+id,name:'Фирменное заклинание: '+getSpellById(id).name,max:1,rest:'short'});
 return out;
}
export function casterSpellModes(record,id){
 const s=getSpellById(Number(id));if(!s)return [];
 const sub=record.labels?.subclass,l=level(record),p=record.play||{},used=p.resourcesUsed||{},out=[];
 if(record.classId==='wizard'){
  if(l>=18&&picked(record,'mastery_'+s.level).includes(s.name)&&((p.prepared||grants(record).filter(g=>g.slot==='prepared').map(g=>g.value)).map(Number).includes(s.id)||casterFixedPrepared(record).includes(s.id)))out.push({key:'caster:mastery',label:'Мастерство: без ячейки',disabled:false});
  if(l>=20&&casterFixedPrepared(record).includes(s.id)){let k='caster:signature:'+s.id;out.push({key:k,label:'Фирменное: без ячейки',disabled:(used[k]||0)>=1});}
 }
 if(record.classId==='druid'&&l>=2&&sub==='Круг звёзд'&&norm(s.nameEn)==='guiding bolt'){const k='caster:starmap';out.push({key:k,label:'Звёздная карта: без ячейки',disabled:(used[k]||0)>=Math.ceil(l/4)+1});}
 if(record.classId==='sorcerer'&&l>=3&&sub==='Теневая магия'&&norm(s.nameEn)==='darkness')out.push({key:'caster:shadow',label:'Тьма за 2 ед. чародейства',disabled:l-(used.sorcery||0)<2});
 return out;
}
export function castCasterSpell(record,id,key){
 const mode=casterSpellModes(record,id).find(m=>m.key===key);
 if(!mode||mode.disabled)return false;
 const p=record.play||=( {} );p.resourcesUsed||={};
 if(key==='caster:shadow')p.resourcesUsed.sorcery=(p.resourcesUsed.sorcery||0)+2;
 else if(key!=='caster:mastery')p.resourcesUsed[key]=(p.resourcesUsed[key]||0)+1;
 const s=getSpellById(Number(id));if(s.concentration)p.concentration=s.name;
 return true;
}

/** IDs becoming automatic this level; exclude from ordinary learning options. */
export function casterUpcomingIds(record,sub=record.labels?.subclass){
 const next=level(record)+1,cid=record.classId,ids=new Set();
 if(eligible(cid,sub)){
  const table=autoTable[sub]||[];
  for(const en of table.slice(0,autoSpellCount(sub,next,table.length))){const s=spellByEn(en);if(s)ids.add(s.id);}
  for(const [at,en] of bonusTable[sub]||[])if(next>=at){const s=spellByEn(en);if(s)ids.add(s.id);}
 }
 if(cid==='wizard'&&sub==='Школа Иллюзии'&&next===2){const s=spellByEn('minor illusion');if(s)ids.add(s.id);}
 return ids;
}


