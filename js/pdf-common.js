export const ABILITIES = [
  ['str', 'Strength', 'Сила', 'STRmod', 11], ['dex', 'Dexterity', 'Ловкость', 'DEXmod', 18],
  ['con', 'Constitution', 'Телосложение', 'CONmod', 19], ['int', 'Intelligence', 'Интеллект', 'INTmod', 20],
  ['wis', 'Wisdom', 'Мудрость', 'WISmod', 21], ['cha', 'Charisma', 'Харизма', 'CHamod', 22],
];
export const SKILLS = [
  ['Acrobatics', 'Акробатика', 'dex'], ['Athletics', 'Атлетика', 'str'],
  ['Perception', 'Восприятие', 'wis'], ['Survival', 'Выживание', 'wis'],
  ['Performance', 'Выступление', 'cha'], ['Intimidation', 'Запугивание', 'cha'],
  ['History', 'История', 'int'], ['SleightofHand', 'Ловкость рук', 'dex'],
  ['Arcana', 'Магия', 'int'], ['Medicine', 'Медицина', 'wis'],
  ['Deception', 'Обман', 'cha'], ['Nature', 'Природа', 'int'],
  ['Insight', 'Проницательность', 'wis'], ['Investigation', 'Расследование', 'int'],
  ['Religion', 'Религия', 'int'], ['Stealth', 'Скрытность', 'dex'],
  ['Persuasion', 'Убеждение', 'cha'], ['Animal', 'Уход за животными', 'wis'],
];
export async function loadAsset(name) {
  const response = await fetch(new URL('../assets/pdf/' + name, import.meta.url));
  if (!response.ok) throw new Error('Не удалось загрузить шаблон или шрифты PDF.');
  return response.arrayBuffer();
}

export function wrapText(text, font, size, width) {
  return text.split('\n').flatMap(paragraph => {
    const lines = [];
    let line = '';
    const fits = value => font.widthOfTextAtSize(value, size) <= width;
    for (const word of paragraph.split(/\s+/u).filter(Boolean)) {
      const next = line ? line + ' ' + word : word;
      if (fits(next)) { line = next; continue; }
      if (line) lines.push(line);
      line = '';
      for (const letter of word) {
        if (line && !fits(line + letter)) { lines.push(line); line = ''; }
        line += letter;
      }
    }
    return [...lines, line];
  });
}
