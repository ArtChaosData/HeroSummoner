import { SUBCLASS_FEATURES } from './subclass_features.js';

const tasha = { id: 'tce', source: 'TCE', label: 'Таша' };
const eberron = { id: 'erlw-2019', source: 'ERLW', label: 'Эберрон (2019)' };
const variants = {
  'Повелитель зверей': [{ id: 'phb', source: 'PHB', label: 'Книга игрока' }, tasha],
  'Песнь клинка': [{ id: 'scag-2015', source: 'SCAG', label: 'Берег Мечей (первый тираж)' }, tasha],
  'Круг спор': [{ id: 'ggr', source: 'GGR', label: 'Равника' }, tasha],
  'Артиллерист': [eberron, tasha],
  'Боевой кузнец': [eberron, tasha],
};

export const subclassVariants = name => Object.hasOwn(variants, name) ? variants[name] : [];
export function subclassPreviewKey(name, variant) {
  // Сохраняем ключ ранее выпущенного предпросмотра Следопыта для черновиков.
  if (name === 'Повелитель зверей') return variant?.id === 'tce' ? `${name} (Таша)` : name;
  return variant && variant.id !== 'tce' ? `${name} (${variant.id})` : name;
}

const normalize = name => name?.trim().toLowerCase().replace(/ё/g, 'е');

const originalDefender = [
  'На 3-м уровне вы создаёте дружественного Стального защитника. Число его ног и внешний вид на характеристики не влияют.',
  'Защитник ходит сразу после вас с той же инициативой. Самостоятельно он может двигаться, реагировать и уклоняться. Бонусным действием можно приказать ему использовать действие из статблока, Рывок, Отход, Помощь, Засаду или Поиск.',
  'Средний конструкт, нейтральный. КД 15, скорость 40 футов, хиты: 2 + ваш модификатор Интеллекта + 5 × уровень изобретателя. СИЛ 14, ЛОВ 12, ТЕЛ 14, ИНТ 4, МДР 10, ХАР 6. Спасброски Ловкости +3 и Телосложения +4, Атлетика и Восприятие +4. Тёмное зрение 60 футов, пассивное Восприятие 14. Понимает ваши языки, его нельзя застать врасплох. Иммунитет к урону ядом и состояниям очарования, истощения и отравления.',
  'Силовой разрыв: +4 к попаданию, досягаемость 5 футов, урон 1к8 + 2 силовым полем. Починка (3 раза в день): 2к8 + 2 хита себе или конструкту либо предмету в пределах 5 футов. Когда ваш бонус мастерства растёт, на ту же величину увеличиваются его бонусы навыков и спасбросков, попадания и урона, а также хиты, восстанавливаемые этим действием.',
  'Защитник реакцией даёт помеху атаке видимого существа в пределах 5 футов от него, если цель атаки — другое существо. Заговор «Починка» восстанавливает ему 2к6 хитов. В течение часа после гибели можно оживить его инструментами кузнеца и ячейкой 1-го уровня или выше, находясь в 5 футах: через минуту он вернётся с полными хитами. Нового защитника можно создать после продолжительного отдыха при наличии инструментов кузнеца; предыдущий при этом погибает.',
].join('\n');

const updatedDefenderStats = 'Стальной защитник: КД 15, скорость 40 футов, хиты — 2 + ваш модификатор Интеллекта + 5 × уровень изобретателя. Бонус атаки равен вашему модификатору атаки заклинанием; урон — 1к8 + ваш бонус мастерства силовым полем. Починка (3 раза в день) восстанавливает 2к8 + ваш бонус мастерства хитов.';

export function subclassFeatureText(record, subclass, feature, text = '') {
  const variant = record.subclassVariant;
  const title = normalize(feature);
  if (subclass === 'Песнь клинка' && variant === 'scag-2015') {
    if (title === 'тренировка войны и песни') {
      return text + '\nТрадиция этого издания предназначена для эльфов и полуэльфов; Мастер может снять ограничение.';
    }
    if (title === 'песнь клинка') {
      return text.replace(/Вы можете использовать это умение количество раз, равное вашему бонусу мастерства\.[\s\S]*$/, 'Песнь клинка доступна дважды; оба применения восстанавливаются после короткого или продолжительного отдыха.');
    }
    if (title === 'дополнительная атака') {
      return 'Начиная с 6-го уровня, совершая действие «Атака» в свой ход, вы можете сделать две атаки.';
    }
  }
  if (subclass === 'Круг спор' && variant === 'ggr' && title === 'симбиотическая сущность') {
    return text.replace('1к6 некротического урона', '1к6 урона ядом');
  }
  if (subclass === 'Артиллерист' && title === 'мистическая пушка') {
    const slot = variant === 'erlw-2019' ? 'не потратите ячейку заклинаний 1-го уровня или выше' : 'не потратите ячейку заклинаний на создание новой пушки';
    const immunity = variant === 'erlw-2019' ? 'Пушка имеет иммунитет к урону ядом и психической энергией, а также ко всем состояниям.' : 'Пушка имеет иммунитет к урону ядом и психической энергией.';
    return text.replace('не потратите ячейку заклинаний.', slot + '.')
      .replace('Пушка имеет иммунитет к урону ядом и психической энергией.', immunity);
  }
  if (subclass === 'Боевой кузнец' && title === 'стальной защитник') {
    return variant === 'erlw-2019' ? originalDefender : `${text}\n${updatedDefenderStats}`;
  }
  return text;
}

export function versionedSubclassRule(entry, className, subclass, variant) {
  if (!entry?.full || subclass === 'Повелитель зверей' || !subclassVariants(subclass).length) return entry;
  const descriptions = SUBCLASS_FEATURES[className]?.[subclass]?.descriptions;
  if (!descriptions) return entry;
  const headings = new Map(Object.keys(descriptions).map(name => [normalize(name), name]));
  const rendered = new Set();
  const full = [];
  for (let i = 0; i < entry.full.length; i++) {
    const block = entry.full[i];
    const title = headings.get(normalize(block.h));
    if (!title) { full.push(block); continue; }
    rendered.add(title);
    const description = descriptions[title];
    const text = subclassFeatureText({ subclassVariant: variant }, subclass, title, description);
    if (text === description) { full.push(block); continue; }
    const end = entry.full.findIndex((next, n) => n > i && headings.has(normalize(next.h)));
    const stop = end < 0 ? entry.full.length : end;
    if (subclass === 'Артиллерист') {
      full.push(...entry.full.slice(i, stop).map(b => b.p ? { ...b, p: subclassFeatureText({ subclassVariant: variant }, subclass, title, b.p) } : b));
    } else {
      full.push(block, ...text.split('\n').filter(Boolean).map(p => ({ p })));
    }
    i = stop - 1;
  }
  for (const [title, description] of Object.entries(descriptions)) {
    if (rendered.has(title)) continue;
    const text = subclassFeatureText({ subclassVariant: variant }, subclass, title, description);
    full.push({ h: title }, ...text.split('\n').filter(Boolean).map(p => ({ p })));
  }
  return { ...entry, full };
}
