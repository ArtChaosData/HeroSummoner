// Compact play-sheet fields. Only manually verified effects expose dice formulas.
const exactEffects = {
  'acid splash': 'Выберите одно видимое существо или два в пределах 5 фт. друг от друга. Урон при провале.',
  'sword burst': 'Призрачные клинки задевают всех остальных существ в радиусе 5 фт.',
  'fire bolt': 'Атакуйте существо или предмет. Незанятые горючие предметы воспламеняются.',
  'ray of frost': 'При попадании скорость цели уменьшается на 10 фт. до начала вашего следующего хода.',
  'shocking grasp': 'Преимущество против цели в металлическом доспехе. При попадании цель не может совершать реакции до начала своего следующего хода.',
  'toll the dead': 'Урон при провале. Если цель уже потеряла хиты, используйте к12 вместо к8.',
  'eldritch blast': 'Лучи можно направлять в одну или разные цели. Для каждого луча свой бросок атаки.',
  'sacred flame': 'Урон при провале. Укрытие не помогает цели при этом спасброске.',
  'poison spray': 'Выберите видимое существо. Урон при провале.',
  'vicious mockery': 'Цель должна вас слышать. При провале получает урон и помеху на следующую атаку до конца своего следующего хода.',
  'magic missile': 'Дротики автоматически попадают в одну или несколько видимых целей.',
  'burning hands': 'Конус 15 фт.; при успешном спасброске половина урона. Незанятые горючие предметы воспламеняются.',
  thunderwave: 'Куб 15 фт.; при провале отталкивает на 10 фт. При успехе наносит половину урона.',
  'scorching ray': 'Распределите лучи по одной или нескольким целям. Для каждого луча свой бросок атаки.',
  'fireball': 'Взрыв радиусом 20 фт. в выбранной точке. Половина урона при успехе.',
  'lightning bolt': 'Линия длиной 100 и шириной 5 фт. Половина урона при успехе.',
  'hellish rebuke': 'Обожгите видимое существо, которое причинило вам урон. Половина урона при успехе.',
  shield: 'До начала вашего следующего хода +5 к КД, включая вызвавшую реакцию атаку, и иммунитет к «Волшебной стреле».',
  'healing word': 'Исцелите одно видимое существо. Не действует на нежить и конструктов.',
  'cure wounds': 'Исцелите одно существо касанием. Не действует на нежить и конструктов.',
  bless: 'Цели добавляют к4 к атакам и спасброскам, пока действует заклинание.',
  guidance: 'Согласное существо один раз добавляет к4 к проверке характеристики.',
  resistance: 'Согласное существо один раз добавляет к4 к спасброску.',
  'mage hand': 'Призрачная рука передвигает лёгкие предметы, открывает незапертое и управляется действием.',
  'mage armor': 'КД согласного существа без доспеха становится 13 + модификатор Ловкости.',
  'charm person': 'При провале гуманоид считает вас другом. У цели преимущество на спасбросок, если вы с ней сражаетесь.',
  light: 'Предмет излучает яркий свет на 20 фт. и тусклый ещё на 20 фт.',
};

const cantripDamage = {
  'acid splash': [6, 'кислотой'],
  'sword burst': [6, 'силовым полем'],
  'fire bolt': [10, 'огнём'],
  'ray of frost': [8, 'холодом'],
  'shocking grasp': [8, 'электричеством'],
  'sacred flame': [8, 'излучением'],
  'poison spray': [12, 'ядом'],
  'vicious mockery': [4, 'психической энергией'],
};

const slotDamage = {
  'burning hands': [3, 6, 'огнём'],
  thunderwave: [2, 8, 'звуком'],
  fireball: [8, 6, 'огнём'],
  'lightning bolt': [8, 6, 'электричеством'],
  'hellish rebuke': [2, 10, 'огнём'],
};
const savesWithoutDamage = new Set(['acid splash', 'sword burst', 'sacred flame', 'poison spray', 'vicious mockery', 'toll the dead']);
const savesWithHalfDamage = new Set(Object.keys(slotDamage));

const savePattern = /спасброс(?:ок|ке|ка|ки)\s+(Силы|Ловкости|Телосложения|Интеллекта|Мудрости|Харизмы)/giu;
const segmenter = new Intl.Segmenter('ru', { granularity: 'sentence' });

function compactTime(value = '') {
  const [time, ...trigger] = value.split(', ');
  const action = {
    '1 действие': 'Действие',
    '1 бонусное действие': 'Бонусное действие',
    '1 реакция': 'Реакция',
  }[time];
  return { action: action || value, trigger: action === 'Реакция' ? trigger.join(', ') : '' };
}

function spellResolution(text) {
  const saves = [...new Set([...text.matchAll(savePattern)].map(match => match[1]))];
  const attacks = [];
  if (/дальнобойн[а-яё]+ атак[а-яё]+ заклинанием/iu.test(text)) attacks.push('Дальнобойная атака');
  if (/рукопашн[а-яё]+ атак[а-яё]+ заклинанием/iu.test(text)) attacks.push('Рукопашная атака');
  return [...attacks, ...(saves.length ? ['Спасбросок ' + saves.join(' / ')] : [])].join(' · ');
}

function excerpt(description) {
  const text = description.replace(/\s*\[[^\]]+\]/g, '').trim();
  const sentences = Array.from(segmenter.segment(text), item => item.segment.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const isEffect = /(?:восстанавлив|получа|становится|превраща|уменьша|увеличива|создаё|создае|перемеща|можете|может |КД |спасброс|появля|цель|заклинание позволя)/iu;
  const isShort = candidate => candidate.length >= 24 && candidate.length <= 180;
  const clause = sentences.find(candidate => isShort(candidate) && isEffect.test(candidate))
    || sentences.find(isShort) || sentences[0] || '';
  return clause.length <= 180 ? clause : clause.slice(0, 177).replace(/\s+\S*$/u, '') + '…';
}

export function spellDisplay(spell, characterLevel, castLevel = spell.level) {
  const key = spell.nameEn?.trim().toLowerCase();
  const text = spell.description || '';
  const { action, trigger } = compactTime(spell.castingTime);
  const components = spell.components || {};
  const count = 1 + [5, 11, 17].filter(level => characterLevel >= level).length;
  const slot = Math.max(spell.level, Number(castLevel) || spell.level);
  const result = {
    action,
    trigger,
    range: (spell.range || '').replace(/(\d+) фут(?:ов|а)?(?=\W|$)/gu, '$1 фт.'),
    resolution: spellResolution(text),
    saveSuccess: savesWithoutDamage.has(key) ? 'нет урона' : savesWithHalfDamage.has(key) ? '½ урона' : '',
    damage: (spell.damageTypes || []).join(' / '),
    damageFormula: '',
    effect: exactEffects[key] || excerpt(text),
    components: [components.v && 'В', components.s && 'С', components.m && 'М', components.royalty && 'А'].filter(Boolean).join(', '),
    upcast: spell.higherLevels || '',
  };
  if (cantripDamage[key]) {
    const [die, type] = cantripDamage[key];
    result.damage = count + 'к' + die + ' ' + type;
    result.damageFormula = count + 'd' + die;
  } else if (slotDamage[key]) {
    const [dice, die, type] = slotDamage[key];
    const scaled = dice + slot - spell.level;
    result.damage = scaled + 'к' + die + ' ' + type;
    result.damageFormula = scaled + 'd' + die;
  } else if (key === 'toll the dead') {
    result.damage = count + 'к8 или ' + count + 'к12 некротической энергией';
  } else if (key === 'eldritch blast') {
    result.damage = '1к10 силовым полем за луч · лучей: ' + count;
  } else if (key === 'magic missile') {
    result.damage = '1к4 + 1 силовым полем за дротик · дротиков: ' + (slot + 2);
  } else if (key === 'scorching ray') {
    result.damage = '2к6 огнём за луч · лучей: ' + (slot + 1);
  } else if (key === 'healing word' || key === 'cure wounds') {
    result.damage = 'Лечение ' + slot + 'к' + (key === 'healing word' ? 4 : 8) + ' + мод. заклинателя';
  } else if (key === 'bless') {
    result.effect = 'Целей: до ' + (slot + 2) + '. ' + result.effect;
  }
  return result;
}
