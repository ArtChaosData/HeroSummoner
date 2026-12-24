import { defaultTextFieldAppearanceProvider, drawCheckMark, endPath, PDFDocument, PDFTextField, rgb } from './vendor/pdf-lib.js';
import fontkit from './vendor/fontkit.js';
import { ABILITIES, SKILLS, loadAsset, wrapText } from './pdf-common.js';
import { legacyView } from './character.js';
import { classLabel, deriveCharacter, dragonAncestryOf, raceLabel } from './derive.js';
import { entryName } from './equipment.js';
import { getSpellById } from './data/spells.js';
import { FIND_FAMILIAR, hasChainPact } from './companions.js';
import { BG_FEATURES } from './data/background_features.js';
import { SUBCLASS_FEATURES } from './data/subclass_features.js';
import { SUBCLASS_LVL1_FEATURES } from './data/subclass_lvl1_features.js';
import { infusionSpellAttackBonus } from './artificer.js';
import { hybridAbilityCheckBonus, isTceBeast } from './hybrid-fixes.js';
import * as P from './play.js';

const LABELS = {
  CharacterName: 'Имя персонажа', CharacterNamePage2: 'Имя персонажа',
  ClassLevel: 'Класс и уровень', Race: 'Раса', Background: 'Предыстория', PlayerName: 'Игрок',
  Alignment: 'Мировоззрение', PersonalityTraits: 'Черты характера', Ideals: 'Идеалы',
  Bonds: 'Привязанности', Flaws: 'Слабости', Equipment: 'Снаряжение', 'Features and Traits': 'Умения',
  ProficienciesLang: 'Владения и языки', AttacksSpellcasting: 'Атаки',
  Appearance: 'Внешность', Allies: 'Союзники', Backstory: 'Биография', Treasure: 'Сокровища',
  AdditionalFeatures: 'Дополнительные особенности', Age: 'Возраст', Height: 'Рост', Weight: 'Вес',
  Hair: 'Волосы', Skin: 'Кожа', Eyes: 'Глаза',
};
const block = (...parts) => parts.filter(Boolean).join('\n');
const distinct = list => [...new Set(list.filter(Boolean))];

function writeField(field, value, font, preferredSize, overflow, label) {
  const { width, height } = field.acroField.getWidgets()[0].getRectangle();
  const text = String(value ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').trim();
  const multiline = field.isMultiline();
  let size = Math.min(preferredSize, Math.max(5, Math.floor(height - 2)));
  const availableWidth = width - 4;
  const visibleLines = () => multiline ? Math.max(1, Math.floor((height - 5) / (1.4 * size))) : 1;
  const wrapped = () => wrapText(multiline ? text : text.replace(/\n/g, ' '), font, size, availableWidth);
  let lines = wrapped();
  while (lines.length > visibleLines() && size > (multiline ? 8 : 7)) { size--; lines = wrapped(); }
  if (lines.length > visibleLines()) {
    const rest = multiline ? lines.slice(visibleLines()-1).join('\n') : text;
    overflow.set(label, block(overflow.get(label), rest));
    lines = lines.slice(0, visibleLines());
    const letters = Array.from(multiline ? '' : lines.pop());
    while (letters.length && font.widthOfTextAtSize(letters.join('') + '…', size) > availableWidth) letters.pop();
    if (multiline) lines.pop();
    lines.push(letters.join('') + '…');
  }
  if (text) field.setText(lines.join('\n'));
  field.setFontSize(size);
  field.updateAppearances(font, (textField, widget, appearanceFont) =>
    defaultTextFieldAppearanceProvider(textField,widget,appearanceFont)
      .map(operator=>operator.name === 'S' ? endPath() : operator));
}

function checkboxAppearance(_field, widget) {
  const { width, height } = widget.getRectangle();
  const on = drawCheckMark({ x:width/2, y:height/2, size:Math.min(width,height)*0.55,
    thickness:1, color:rgb(0,0,0) });
  return { normal:{on,off:[]} };
}

function appendOverflow(doc, body, heading, record, sections) {
  if (!sections.size) return;
  let page, y;
  const nextPage = () => {
    page = doc.addPage([595.276, 841.89]);
    y = 790;
    page.drawText('Дополнение к листу персонажа', { x: 42, y, size: 18, font: heading });
    y -= 22;
    for (const line of wrapText([record.name, record._gameName].filter(Boolean).join(' · '), body, 10, 511)) {
      page.drawText(line, { x: 42, y, size: 10, font: body });
      y -= 14;
    }
    y -= 13;
  };
  nextPage();
  for (const [label, text] of sections) {
    if (y < 105) nextPage();
    page.drawText(label, { x: 42, y, size: 12, font: heading });
    y -= 18;
    for (const line of wrapText(text, body, 10, 511)) {
      if (y < 45) {
        nextPage();
        page.drawText(label + ' · продолжение', { x: 42, y, size: 12, font: heading });
        y -= 18;
      }
      page.drawText(line, { x: 42, y, size: 10, font: body });
      y -= 14;
    }
    y -= 13;
  }
}

async function addPortrait(doc, field, url, hasDescription) {
  if (!/^data:image\/(?:png|jpeg|webp);base64,/i.test(url || '')) return;
  try {
    const data = await (await fetch(url)).blob();
    const bitmap = await createImageBitmap(data);
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 680 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const portrait = await doc.embedPng(canvas.toDataURL('image/png'));
      const widget = field.acroField.getWidgets()[0];
      const rect = widget.getRectangle();
      const height = hasDescription ? 49 : 0;
      const dims = portrait.scaleToFit(rect.width - 8, rect.height - height - 9);
      doc.getPage(1).drawImage(portrait, {...dims, x: rect.x + (rect.width - dims.width) / 2,
        y: rect.y + height + (rect.height - height - dims.height) / 2});
      if (hasDescription) widget.setRectangle({ ...rect, height });
    } finally {
      bitmap.close();
    }
  } catch {
    // An unreadable portrait should not prevent export of the character.
  }
}

function spellFields(record, char, form, values, checks, extra, pb) {
  const { grants, classGrants, fixed, prepared } = P.spellPreparation(record);
  const profile = P.spellProfile(record.classId, char.subclass);
  const slots = P.spellSlots(record);
  const spells = new Map(grants.map(g=>[Number(g.value), getSpellById(Number(g.value))]).filter(([, spell])=>spell));
  const classIds = new Set(classGrants.map(g=>Number(g.value)));
  for (const id of [...fixed,...prepared]) {
    const spell = getSpellById(id);
    if (spell) { spells.set(id, spell); classIds.add(id); }
  }
  if (hasChainPact(record)) {
    spells.set(FIND_FAMILIAR, getSpellById(FIND_FAMILIAR));
    classIds.add(FIND_FAMILIAR);
  }
  const fullList = spells.size || Object.keys(slots).length;
  if (fullList) {
    const classAbility = profile?.[1];
    const sources = new Map();
    if (classAbility) sources.set(classAbility, 'Класс');
    for (const [id] of spells) {
      for (const mode of P.innateSpellModes(record, id)) {
        if (mode.ability && !sources.has(mode.ability)) sources.set(mode.ability, mode.label);
      }
    }
    const primary = sources.keys().next().value;
    values['Spellcasting Class 2'] = classAbility ? classLabel(char.class, char.subclass) : 'Расовые заклинания и черты';
    for (const [ability, source] of sources) {
      const label = ABILITIES.find(([key])=>ability===key)?.[2] || ability;
      const bonus = pb + P.mod(record.stats?.[ability]);
      if (ability === primary) {
        values['SpellcastingAbility 2'] = label;
        values['SpellSaveDC  2'] = 8 + bonus;
        values['SpellAtkBonus 2'] = P.sign(bonus + (classAbility ? infusionSpellAttackBonus(record) : 0));
      } else {
        values.AdditionalFeatures = block(values.AdditionalFeatures,
          'Магия · ' + source + ' (' + label + '): Сл ' + (8 + bonus) + ', атака ' + P.sign(bonus));
      }
    }
  }
  for (const [level, max] of Object.entries(slots)) {
    const index = 18 + Number(level);
    values['SlotsTotal ' + index] = max;
    values['SlotsRemaining ' + index] = Math.min(max, record.play.slotsUsed[level] || 0);
  }
  const ordered = [...spells.values()].filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
  const mustPrepare = profile && ['book','prepared'].includes(profile[0]);
  for (let level=0;level<10;level++) {
    const circle = ordered.filter(spell=>spell.level===level);
    circle.forEach(({id,name},i)=>{
      const ready = !classIds.has(id) || !mustPrepare || fixed.has(id) || prepared.includes(id);
      const key = 'Spell-' + level + '-' + i;
      if (form.getFieldMaybe(key)) {
        values[key] = name;
        if (ready) checks.add('Prepared-' + level + '-' + i);
      } else {
        const title = level ? 'Заклинания ' + level + '-го уровня' : 'Заговоры';
        extra.set(title, block(extra.get(title), name));
      }
    });
  }
}

export async function buildCharacterPdf(record, biography = {}) {
  const [template, regular, title] = await Promise.all([
    loadAsset('character-sheet.pdf'), loadAsset('Inter-Regular.ttf'), loadAsset('Philosopher-Bold.ttf'),
  ]);
  const doc = await PDFDocument.load(template);
  doc.registerFontkit(fontkit);
  const [body, heading] = await Promise.all([doc.embedFont(regular), doc.embedFont(title)]);
  const form = doc.getForm();
  const char = legacyView(record);
  const { pb, ac, initiative, speed } = deriveCharacter(record);
  const p = P.initPlay(record);
  const name = record.name || 'Безымянный';
  const values = {
    CharacterName: name, CharacterNamePage2: name, ClassLevel: [char.class, char.level].filter(Boolean).join(' · '),
    Background: char.background, PlayerName: record.playerName, Race: raceLabel(char.race,char.subrace,dragonAncestryOf(record.grants)),
    Alignment: record.alignment, XP: p.advancement === 'xp' ? p.experience : undefined,
    Inspiration: p.inspiration ? 'Да' : '', ProfBonus: P.sign(pb), AC: ac.ac,
    Initiative: P.sign(initiative.value + P.halfCheckBonus(record,'dex')),
    Speed: (speed.value + P.classSpeedBonus(record)) + ' фт.', HPMax: char.maxHp, HPCurrent: char.hp, HPTemp: p.tempHp,
    HDTotal: char.level + 'к' + (P.HIT_DICE[record.classId] || 8), HD: Math.max(0,char.level - p.usedHitDice),
    Age: biography.age, Height: biography.height, Weight: biography.weight,
    Eyes: biography.eyes, Skin: biography.skin, Hair: biography.hair,
    Appearance: biography.appearance, Backstory: biography.backstory, Allies: biography.allies,
    PersonalityTraits: biography.traits, Ideals: biography.ideals, Bonds: biography.bonds, Flaws: biography.flaws,
    AdditionalFeatures: block(biography.features, p.notes), Treasure: biography.treasure,
  };
  const proficiency = (record.grants || []).filter(g=>['armor','weapon','tool','language'].includes(g.pool));
  const list = (type, label) => {
    const entries = distinct(proficiency.filter(g=>g.pool===type).map(g=>g.value));
    return entries.length ? label + ': ' + entries.join(', ') : '';
  };
  values.ProficienciesLang = block(list('armor','Доспехи и щиты'),list('weapon','Оружие'),
    list('tool','Инструменты'),list('language','Языки'));
  const items = record.equipment?.items || [];
  values.Equipment = block(...items.map(item=>entryName(item) + ((item.qty ?? 1)>1 ? ' ×' + item.qty : '')));
  for (const [coin, amount] of Object.entries(record.equipment?.coins || {})) values[coin.toUpperCase()] = amount;

  const bg = record.backgroundFeature?.custom || BG_FEATURES[record.backgroundFeature?.from || char.background];
  const subclass = SUBCLASS_FEATURES[char.class]?.[char.subclass];
  const subclassNames = Array.from({length:char.level},(_,i)=>subclass?.features?.[i+1] || []).flat();
  if (record.classId === 'ranger' && char.subclass === 'Повелитель зверей') {
    const alternate = isTceBeast(record) ? 'СПУТНИК СЛЕДОПЫТА' : 'Первичный спутник';
    const index = subclassNames.indexOf(alternate);
    if (index >= 0) subclassNames.splice(index,1);
  }
  const resources = P.resources(record).map(({name,max,id})=>max === Infinity ? name + ' ∞'
    : name + ' ' + Math.max(0,max - (p.resourcesUsed[id] || 0)) + '/' + max);
  const manualFeatures = Array.isArray(p.manualFeatures) ? p.manualFeatures.map(f=>f?.name) : [];
  const mechanics = distinct([
    char.subclass, bg?.title || bg?.name, ...P.classFeatureNames(record,char.class),
    ...(SUBCLASS_LVL1_FEATURES[record.subclassId]?.features || []).map(f=>f.title), ...subclassNames,
    ...P.racialFeatures(record,char.subrace).map(f=>f.name), ...char.feats,
    ...P.chosenFeatureDescriptions(record).map(f=>f.name), ...manualFeatures, ...resources,
  ]);
  values['Features and Traits'] = block(...mechanics);
  const checks = new Set();
  for (const [key, english, , modifier, check] of ABILITIES) {
    const save = P.saveInfo(record,key);
    values[key.toUpperCase()] = record.stats?.[key] ?? 10;
    values[modifier] = P.sign(P.mod(record.stats?.[key]));
    values['ST ' + english] = P.sign(save.bonus);
    if (save.proficient) checks.add('Check Box ' + check);
  }
  SKILLS.forEach(([english,russian,key], i)=>{
    const norm = value => value.toLowerCase();
    const proficient = char.skills.some(s=>norm(s)===norm(russian));
    const expert = char.expertise.some(s=>norm(s)===norm(russian));
    const proficiencyBonus = proficient ? pb * (expert ? 2 : 1) : P.halfCheckBonus(record,key);
    const modifier = P.mod(record.stats?.[key]);
    values[english] = P.sign(modifier + hybridAbilityCheckBonus(record,key) + proficiencyBonus);
    if (proficient) checks.add('Check Box ' + (23+i));
    if (english === 'Perception') values.Passive = 10 + modifier + proficiencyBonus + P.passiveBonus(record,'perception');
  });
  for (let i=0;i<3;i++) {
    if (i<p.deathSuccess) checks.add('Check Box ' + (12+i));
    if (i<p.deathFailure) checks.add('Check Box ' + (15+i));
  }
  const attacks = items.flatMap(entry=>{
    const weapon = P.inventoryWeapon(entry);
    if (!weapon) return [];
    const { item } = weapon;
    const attack = P.weaponAttack(record,item,{entry});
    const damage = item.damage && item.damage !== '-' ? item.damage + (attack.damageBonus ? P.sign(attack.damageBonus) : '') : '—';
    return [{ name:weapon.name, bonus:P.sign(attack.bonus), damage:[damage,item.damageType].filter(Boolean).join(' ') }];
  });
  const unarmed = P.unarmedAttack(record);
  const unarmedDamage = unarmed.damage ? unarmed.damage + (unarmed.damageBonus ? P.sign(unarmed.damageBonus) : '')
    : String(Math.max(0,1 + unarmed.damageBonus));
  attacks.push({ name:'Безоружный удар', bonus:P.sign(unarmed.bonus), damage:unarmedDamage + ' дробящий' });
  attacks.slice(0,3).forEach(({name,bonus,damage},i)=>{
    values['Wpn Name' + (i ? ' ' + (i+1) : '')] = name;
    values['Wpn' + (i+1) + ' AtkBonus'] = bonus;
    values['Wpn' + (i+1) + ' Damage'] = damage;
  });
  values.AttacksSpellcasting = block(...attacks.slice(3).map(a=>a.name + ' · ' + a.bonus + ' · ' + a.damage));
  const overflow = new Map();
  spellFields(record,char,form,values,checks,overflow,pb);

  if (record.portrait) await addPortrait(doc,form.getTextField('Appearance'),record.portrait,!!biography.appearance);
  const coverNames = new Set(['CharacterName','CharacterNamePage2']);
  for (const field of form.getFields()) {
    const key = field.getName();
    if (field instanceof PDFTextField) {
      const size = coverNames.has(key) ? 17 : field.isMultiline() ? 9 : 10;
      const label = LABELS[key] || (key.startsWith('Spell-') ? 'Названия заклинаний' : key.startsWith('Wpn') ? 'Атаки' : key);
      writeField(field,values[key],coverNames.has(key) ? heading : body,size,overflow,label);
    } else {
      if (checks.has(key)) field.check();
      field.updateAppearances(checkboxAppearance);
    }
  }
  const first = doc.getPage(0);
  const game = (record._gameName || '').replace(/\s+/gu,' ').trim();
  if (game) {
    const line = wrapText('Игра · ' + game, body, 8, 500)[0];
    first.drawText(line, { x: 29, y: 805, size: 8, font: body });
  }
  appendOverflow(doc,body,heading,record,overflow);
  doc.setTitle([name,game].filter(Boolean).join(' · '));
  return new Blob([await doc.save()], { type:'application/pdf' });
}
