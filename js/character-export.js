import { DB } from './db.js';
import { characterLevel } from './character.js';
import { projectGame } from './games.js';
import { openRuleDialog } from './rule-dialog.js';
import { downloadBlob, el, heroExportFilename } from './utils.js';

export function openCharacterExport(characterId, { opener, gameId, beforeDownload } = {}) {
  const { dialog, body } = openRuleDialog('Экспорт персонажа', opener);
  dialog.classList.add('hs-compact-dialog', 'character-export-dialog');
  const heading = el('h2', { class: 'cls-rules-title' }, 'Экспорт персонажа');
  const info = el('p', { class: 'cls-rules-p' });
  const status = el('p', { class: 'character-export-status', role: 'status' }, 'Загружаем игры…');
  const gameOptions = el('div', { class: 'character-export-games' });
  const gameField = el('fieldset', { class: 'character-export-game', hidden: true },
    el('legend', {}, 'Игра для PDF'), gameOptions);
  const printLayout = el('input', { type:'radio', name:'export-pdf-layout', value:'print', checked:'' });
  const classicLayout = el('input', { type:'radio', name:'export-pdf-layout', value:'classic' });
  const layoutField = el('fieldset', { class:'character-export-game character-export-layout', hidden:true },
    el('legend', {}, 'Макет PDF'),
    el('div', { class:'character-export-options' },
      el('label', {}, printLayout, 'HeroSummoner'), el('label', {}, classicLayout, 'Классический D&D')));
  let character, format = 'json', busy = false;

  const formats = ['json', 'pdf'].map(kind=>el('button', {
    type: 'button', class: 'btn btn-ghost btn-sm', onClick: ()=>{ format = kind; status.textContent = ''; refresh(); },
  }, kind.toUpperCase()));
  const all = el('button', { type: 'button', class: 'btn btn-primary', onClick: ()=>save() });
  const single = gameId ? el('button', {
    type: 'button', class: 'btn btn-ghost', onClick: ()=>save(gameId),
  }, 'Скачать только текущую игру') : null;

  function refresh() {
    formats.forEach((button,index)=>button.setAttribute('aria-pressed', String(index === (format === 'json' ? 0 : 1))));
    formats.forEach(button=>{ button.disabled = !character || busy; });
    gameField.hidden = format !== 'pdf';
    layoutField.hidden = gameField.hidden;
    layoutField.disabled = gameField.disabled = !character || busy;
    all.disabled = !character || busy || (format === 'pdf' && !gameOptions.querySelector(':checked'));
    all.textContent = format === 'pdf' ? 'Скачать PDF' : 'Скачать JSON';
    if (single) {
      single.hidden = format !== 'json';
      single.disabled = !character || busy;
    }
    info.textContent = format === 'pdf'
      ? 'Лист персонажа с уровнем, снаряжением и заклинаниями выбранной игры.'
      : 'Один файл с персонажем и всеми его играми для импорта в HeroSummoner.';
  }

  async function save(jsonGameId = null) {
    if (busy || !character) return;
    busy = true;
    status.textContent = 'Готовим файл…';
    refresh();
    try {
      if (beforeDownload && !await beforeDownload()) { status.textContent = ''; return; }
      const latest = await DB.get(characterId);
      if (!latest) throw new Error('Персонаж не найден.');
      const selected = format === 'pdf' ? gameOptions.querySelector(':checked')?.value : jsonGameId;
      const game = selected ? latest.games.find(item=>item.id===selected) : null;
      if (selected && !game) throw new Error('Игра не найдена. Откройте экспорт заново.');
      const filename = heroExportFilename(latest.name, game?.name, format);
      if (format === 'pdf') {
        if (!game) throw new Error('Выберите игру для PDF.');
        const record = projectGame(latest,game);
        const printable = printLayout.checked;
        const buildPdf = printable ? (await import('./character-print.js')).buildPrintableCharacterPdf
          : (await import('./character-pdf.js')).buildCharacterPdf;
        const pdf = await buildPdf(record,latest._wizardState);
        if (dialog.open) downloadBlob(pdf, printable ? filename.replace(/\.pdf$/, ' - HeroSummoner.pdf') : filename);
      } else {
        const json = await DB.exportJSON(characterId, jsonGameId);
        if (dialog.open) downloadBlob(json, filename);
      }
      dialog.close();
    } catch (error) {
      status.textContent = error?.message || String(error);
    } finally {
      busy = false;
      refresh();
    }
  }

  body.append(heading, el('div', { class: 'character-export-options', role: 'group', 'aria-label': 'Формат' }, ...formats),
    info, gameField, layoutField, el('div', { class: 'character-export-actions' }, all, single), status);
  gameOptions.addEventListener('change', refresh);
  refresh();
  DB.get(characterId).then(base=>{
    if (!base?.games?.length) throw new Error('Нет доступных игр.');
    character = base;
    const selected = base.games.some(game=>game.id===gameId) ? gameId : base.games.length===1 ? base.games[0].id : '';
    for (const game of base.games) {
      const radio = el('input', { type: 'radio', name: 'export-game', value: game.id });
      radio.checked = game.id === selected;
      gameOptions.append(el('label', { class: 'character-export-game-option' }, radio,
        el('span', { class: 'character-export-game-name' }, game.name),
        el('span', { class: 'character-export-game-level' }, 'Ур. ' + characterLevel(game.state))));
    }
    status.textContent = '';
    refresh();
  }).catch(error=>{ status.textContent = error?.message || String(error); });
}
