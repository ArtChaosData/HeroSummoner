import { itemById, resolveInventoryItem } from './equipment.js';

export const INVENTORY_TYPES = [
  ['artifact', 'Артефакты'], ['trinket', 'Безделушки'], ['armor', 'Доспехи и щиты'],
  ['weapon', 'Оружие'], ['gear', 'Снаряжение'], ['tool', 'Инструменты'],
];

export function inventoryType(entry) {
  if (entry.custom) return INVENTORY_TYPES.some(([type]) => type === entry.custom.category) ? entry.custom.category : 'gear';
  // Резолв: собранные экземпляры (templateOriginalName) и каталожные записи (id) — категория
  // базового предмета или itemType; itemById — страховка для старых записей.
  const category = resolveInventoryItem(entry)?.category ?? itemById(entry.id)?.category;
  if (category === 'shield') return 'armor';
  if (INVENTORY_TYPES.some(([type]) => type === category)) return category;
  if (/^безделушка(?:[\s,]|$)/iu.test(entry.name || '')) return 'trinket';
  return 'gear';
}
