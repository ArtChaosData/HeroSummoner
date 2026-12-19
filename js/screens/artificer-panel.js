import * as A from '../artificer.js';
import {getSpellById} from '../data/spells.js';
import {itemById,entryName} from '../equipment.js';
import {toast} from '../utils.js';
const partName={chest:'нагрудник',boots:'сапоги',helmet:'шлем',weapon:'оружие доспеха'};
export function artificerPanel(r,{E,b,num,select,card,row,details,change,rollDice}){
 if(r.classId!=='artificer'||r.levels.length<2)return null;
 const l=r.levels.length, sub=r.labels?.subclass, a=A.artificerState(r), items=r.equipment?.items||[], known=A.knownInfusions(r), active=A.activeInfusions(r);
 const p=(text)=>E('p','hs-muted',text);
 const safe=(fn)=>{try{change(()=>fn())}catch(e){toast(e.message,'error')}};
 const confirm=(question,fn)=>{if(window.confirm(question))safe(fn)};
 const contents=[p('Известные: '+known.length+' / '+A.infusionKnownLimit(l)+' · активные: '+active.length+' / '+A.infusionActiveLimit(l)+(sub==='Бронник'&&l>=9?' (+2 только на частях мистического доспеха)':'')),
  known.length<A.infusionKnownLimit(l)?p('В старых сохранениях часть известных инфузий могла отсутствовать. Не меняйте их автоматически; учитывайте ранее выбранные с Мастером.'):null,
  p(a.infusionWindow?'Можно наложить инфузии после завершённого продолжительного отдыха.':'Накладывайте инфузии после продолжительного отдыха.'),
  ...known.map(i=>{
    const assigned=active.find(x=>x.name===i.name),entry=items.find(e=>e.artificerKey===assigned?.key);
    const options=A.eligibleInfusionItems(r,i.name);
    const target=select('Предмет для '+i.name,options.map(({entry,index,part})=>[index+':'+part,entryName(entry)+(part?' · '+partName[part]:'')]),options.length?options[0].index+':'+options[0].part:'');
    const damage=select('Тип сопротивления',['кислота','холод','огонь','электричество','некротическая','яд','психическая','излучение','звук'].map(v=>[v,v]),'огонь');
    return E('div','hs-resource-block',E('strong','',i.name),p(assigned?'Активна: '+entryName(entry)+(assigned.armorPart?' · '+partName[assigned.armorPart]:'')+(assigned.damageType?' · '+assigned.damageType:''):'Не наложена'),
     i.attune?p('Требует настройки.'):null,
     a.infusionWindow&&options.length?row(target,i.id==='resistant-armor'?damage:null,b('Наложить',()=>confirm('Подтвердите немагический предмет, его соответствие инфузии, стоимость материалов и условия умения.',()=>{const [index,part]=target.value.split(':');A.applyInfusion(r,i.name,+index,{confirmed:true,armorPart:part,damageType:i.id==='resistant-armor'?damage.value:''})}))):null,
     a.infusionWindow&&!options.length?p('Нет подходящих свободных предметов. Добавьте нужную основу в сумку.'):null,
     assigned?b('Снять / исправить',()=>confirm('Подтвердите прекращение инфузии по правилам или исправление с Мастером.',()=>A.removeInfusion(r,i.name))):null);
  }),
  p('Магические копии и ситуационные эффекты ведите с Мастером; каталог содержит табличные варианты TCoE. Другие обычные магические предметы, разрешённые Мастером, фиксируйте вручную.'),
 ];
 if(known.length<A.infusionKnownLimit(l)){
  const recover=A.INFUSIONS.filter(i=>i.min<=l&&!known.some(k=>k.name===i.name));
  const sel=select('Восстановить инфузию',recover.map(i=>[i.name,i.name]),recover[0]?.name);
  contents.push(details('Восстановление старой записи',p('Выберите действительно известную ранее инфузию. История автоматически не пересчитывается.'),row(sel,b('Восстановить',()=>confirm('Подтвердите ранее выбранную инфузию с Мастером.',()=>A.recoverKnownInfusion(r,sel.value,{confirmed:true}))))));
 }
 const attune=details('Настройка предметов · '+A.attunementKeys(r).length+' / '+A.attunementLimit(l),p('Подтвердите при настройке выполненные условия и время.'),
  ...items.map((e,i)=>{
   const attuned=a.attuned.includes(e.artificerKey),infused=active.some(x=>x.key===e.artificerKey),requires=active.some(x=>x.key===e.artificerKey&&A.infusionByName(x.name)?.attune);
   const parts=active.filter(x=>x.key===e.artificerKey&&x.armorPart&&A.infusionByName(x.name)?.attune);
   if(parts.length)return E('div','',...parts.map(x=>{
    const on=A.isInfusionAttuned(r,x);
    return row(E('span','hs-grow',entryName(e)+' · '+partName[x.armorPart]+' · '+x.name),b(on?'Прекратить настройку':'Настроить',()=>confirm('Подтвердите настройку части доспеха.',()=>A.setAttuned(r,i,!on,{confirmed:true,armorPart:x.armorPart}))));
   }));
   return row(E('span','hs-grow',entryName(e)),!infused?b(e.magical?'Магический ✓':'Отметить магическим',()=>confirm('Подтвердите статус предмета.',()=>{e.magical=!e.magical;if(!e.magical&&attuned)A.setAttuned(r,i,false,{confirmed:true})})):null,
    (requires||e.magical||attuned)?b(attuned?'Прекратить настройку':'Настроить',()=>confirm('Подтвердите настройку или прекращение настройки.',()=>A.setAttuned(r,i,!attuned,{confirmed:true}))):null);
  }));
 contents.push(attune);
 const focus=active.filter(x=>A.infusionByName(x.name)?.id==='enhanced-focus'&&a.attuned.includes(x.key));
 if(focus.length){const f=select('Фокусировка в руке',[['','Нет'],...focus.map(x=>[x.key,entryName(items.find(e=>e.artificerKey===x.key))])],a.focus||'');contents.push(row(f,b('Фокус в руке',()=>safe(()=>A.chooseInfusedFocus(r,f.value)))));}
 if(sub==='Бронник'&&l>=3){
  const armors=items.map((e,i)=>[e,i]).filter(([e])=>e.equipped&&itemById(e.id)?.category==='armor');
  const armor=armors[0];
  const model=select('Модель доспеха',[['Страж','Страж'],['Лазутчик','Лазутчик']],A.armorModel(r)||'Страж');
  contents.push(details('Мистический доспех',p('Модель: '+(A.armorModel(r)||'не выбрана')+' · '+(A.activeArcaneArmor(r)?'надет и активен':'не обозначен')),
   armor?b('Сделать надетый доспех мистическим',()=>confirm('Подтвердите наличие инструментов кузнеца.',()=>A.setArcaneArmor(r,armor[1],{confirmed:true}))):p('Сначала наденьте доспех в сумке.'),
   a.modelWindow?row(model,b('Изменить модель',()=>confirm('Подтвердите завершённый отдых и наличие инструментов кузнеца.',()=>A.selectArmorModel(r,model.value,{confirmed:true})))):p('Смена модели после короткого или продолжительного отдыха.'),
   p(A.armorModel(r)==='Страж'?'Громовые перчатки 1к8 звуком, простое рукопашное оружие; при свободной руке.':'Молниемёт 1к6 электричеством, простое дальнобойное оружие; +1к6 один раз в ход.'),
   p('Эффекты по цели и условные дополнительные атаки применяются вручную.')));
 }
 if(l>=11){
  const spells=A.spellStoringOptions(r),spell=select('Заклинание для хранения',spells.map(s=>[s.id,s.name]),spells[0]?.id);
  if(sub==='Артиллерист'&&a.storeAvailable){
   const foci=items.map((e,i)=>[e,i]).filter(([e])=>['rod','staff','wand','quarterstaff'].includes(e.id));
   if(foci.length){
    const picked=select('Магическое огнестрельное оружие',[['','Нет'],...foci.map(([e,i])=>[i,entryName(e)])],foci.find(([e])=>e.arcaneFirearm)?.[1]??'');
    contents.push(row(picked,b('Указать фокусировку Артиллериста',()=>confirm('Подтвердите нанесение знаков на предмет в конце отдыха.',()=>{
     for(const [e,i] of foci)e.arcaneFirearm=String(i)===picked.value;
    }))));
   }
  }
  const candidates=items.map((e,i)=>[e,i]).filter(([e])=>A.spellStoringTarget(r,e));
  const storedItem=select('Предмет для хранения',candidates.map(([e,i])=>[i,entryName(e)]),candidates[0]?.[1]);
  contents.push(details('Предмет с хранящимся заклинанием',p(a.stored?getSpellById(a.stored.id)?.name||'Заклинание не найдено':'Не создан'),
   a.storeAvailable&&a.infusionWindow&&candidates.length&&spells.length?row(spell,storedItem,b('Сохранить заклинание',()=>confirm('Подтвердите подходящую фокусировку или оружие после продолжительного отдыха.',()=>A.storeSpell(r,spell.value,+storedItem.value,{confirmed:true})))):p('Нужны подходящие предмет и законченное продолжительное время отдыха.')));
 }
 const slot=()=>select('Ячейка',[['0','Бесплатно'],...Array.from({length:Math.min(5,Math.ceil((l-1)/4)+1)},(_,i)=>[i+1,'Ячейка '+(i+1)])],'0');
 if(sub==='Алхимик'&&l>=3){
  const s=slot(),kind=select('Эликсир',A.ELIXIRS.map(v=>[v,v]),A.ELIXIRS[0]);
  contents.push(details('Эликсиры',p('Бесплатные эликсиры после отдыха определяются броском к6. За ячейку выбирается эффект.'),
   ...((a.elixirs||[]).map((e,i)=>row(E('span','hs-grow',e.type),b('Выпит',()=>safe(()=>a.elixirs.splice(i,1)))))),
   row(s,kind,b('Создать эликсир',()=>safe(()=>A.makeElixir(r,+s.value?kind.value:A.ELIXIRS[rollDice('1к6').total-1],+s.value))))));
 }
 if(sub==='Артиллерист'&&l>=3){
  const s=slot(),type=select('Вид пушки',A.CANNON_TYPES.map(v=>[v,v]),A.CANNON_TYPES[0]);
  contents.push(details('Мистические пушки',p('Пушка существует до 1 часа; управляйте временем и исчезновением вручную.'),
   ...(a.cannons||[]).map((c,i)=>row(E('span','hs-grow',c.type+' · '+c.hp+'/'+l*5+' хитов'),b('−1',()=>safe(()=>A.adjustCannon(r,i,-1))),b('+1',()=>safe(()=>A.adjustCannon(r,i,1))),b('Убрать',()=>safe(()=>a.cannons.splice(i,1))))),
   row(s,type,b('Создать пушку',()=>safe(()=>A.makeCannon(r,type.value,+s.value))))));
 }
 if(sub==='Боевой кузнец'&&l>=3){
  const s=slot();
  contents.push(details('Стальной защитник',p('Хиты: '+(a.defender?.hp??'не создан')+' / '+A.defenderMax(r)+' · Сл/атака и особые эффекты сверяются с описанием.'),
   a.defender?row(b('−1 хит',()=>safe(()=>A.adjustDefender(r,-1))),b('+1 хит',()=>safe(()=>A.adjustDefender(r,1)))):null,
   row(s,b('Создать / оживить',()=>confirm('Подтвердите инструменты, время, расстояние и условия умения.',()=>A.createDefender(r,{slot:+s.value,confirmed:true}))))));
 }
 if(a.infusionWindow||a.modelWindow)contents.push(b('Завершить выборы после отдыха',()=>safe(()=>A.closeArtificerRest(r))));
 return card('Изобретатель · инфузии и специализация',...contents);
}

