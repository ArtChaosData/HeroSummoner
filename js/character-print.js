
// Экспорт «HeroSummoner»: печатный лист персонажа A4 (шаблон HeroSummoner).
// Страницы собираются как HTML в скрытом iframe (чтобы работала вёрстка и разбивка справочника),
// затем переносятся в векторный PDF средствами pdf-lib. Всё работает локально, без сети.
import * as PDFLib from './vendor/pdf-lib.js';
import fontkit from './vendor/fontkit.js';
import { loadAsset } from './pdf-common.js';
import { buildSheetBody } from './character-sheet-template.js';
import { paginateFlows, fitFixedPages, fillBagBlanks, numberPages } from './character-sheet-layout.js';

const nextFrame = (win) => new Promise((resolve) => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));

async function loadCss() {
  const response = await fetch(new URL('../css/character-sheet-print.css', import.meta.url));
  if (!response.ok) throw new Error('Не удалось загрузить оформление печатного листа.');
  return response.text();
}

function createFrame() {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('tabindex', '-1');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;opacity:0;pointer-events:none;';
  document.body.append(frame);
  return frame;
}

async function renderInFrame(frame, css, body) {
  const doc = frame.contentDocument;
  const base = new URL('.', import.meta.url).href;
  doc.open();
  doc.write('<!doctype html><html lang="ru"><head><meta charset="utf-8"><base href="' + base + '"><style>' + css + '</style></head><body>' + body + '</body></html>');
  doc.close();
  const fonts = doc.fonts;
  await Promise.all([
    fonts.load("400 10px 'Inter'"), fonts.load("600 10px 'Inter'"), fonts.load("700 10px 'Inter'"), fonts.load("700 12px 'Philosopher'"),
  ].map((p) => p.catch(() => null)));
  await fonts.ready;
  await nextFrame(frame.contentWindow);
  return doc;
}

export async function buildPrintableCharacterPdf(record, biography = {}) {
  if (typeof document === 'undefined') throw new Error('Экспорт PDF доступен только в браузере.');
  const { body } = buildSheetBody(record, biography);
  const css = await loadCss();
  const frame = createFrame();
  try {
    const doc = await renderInFrame(frame, css, body);
    paginateFlows(doc);
    fitFixedPages(doc);
    fillBagBlanks(doc);
    numberPages(doc);
    await nextFrame(frame.contentWindow);

    const pdf = await PDFLib.PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const [regular, semibold, bold, philosopher] = await Promise.all([
      loadAsset('Inter-Regular.ttf'), loadAsset('Inter-SemiBold.ttf'), loadAsset('Inter-Bold.ttf'), loadAsset('Philosopher-Bold.ttf'),
    ]);
    const fonts = {
      regular: await pdf.embedFont(regular, { subset: false }),
      semibold: await pdf.embedFont(semibold, { subset: false }),
      bold: await pdf.embedFont(bold, { subset: false }),
      philosopher: await pdf.embedFont(philosopher, { subset: false }),
    };
    const { createPainter } = await import('./character-sheet-paint.js');
    const paint = createPainter({ PDFLib, doc: pdf, fonts, win: frame.contentWindow });
    const pages = [...doc.querySelectorAll('.page')];
    if (!pages.length) throw new Error('Не удалось собрать страницы листа.');
    for (const page of pages) paint(page);
    addInternalLinks(pdf, pages);
    const name = record?.name || 'Персонаж';
    pdf.setCreator('HeroSummoner');
    pdf.setTitle([name, record?._gameName, 'Лист HeroSummoner'].filter(Boolean).join(' · '));
    return new Blob([await pdf.save()], { type: 'application/pdf' });
  } finally {
    frame.remove();
  }
}

// Внутренние ссылки: элементы с data-goto="ключ" ведут к элементу с data-dest="ключ" (начало описания в справочнике).
// Аннотации Link с Dest [страница /XYZ x y null] и Border [0 0 0] — без рамки, работают в обычных просмотрщиках PDF.
function addInternalLinks(pdf, pages) {
  const PT = 0.75;
  const pdfPages = pdf.getPages();
  const dests = new Map();
  pages.forEach((pageEl, i) => {
    const pr = pageEl.getBoundingClientRect();
    const pageH = pdfPages[i].getHeight();
    const targets = [...(pageEl.dataset.dest ? [pageEl] : []), ...pageEl.querySelectorAll('[data-dest]')];
    for (const t of targets) {
      const key = t.dataset.dest;
      if (dests.has(key)) continue;
      const r = t.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      dests.set(key, { page: pdfPages[i], x: Math.max(0, (r.left - pr.left) * PT - 6), y: Math.min(pageH, pageH - (r.top - pr.top) * PT + 8) });
    }
  });
  const { PDFName, PDFNull } = PDFLib;
  const ctx = pdf.context;
  let count = 0;
  pages.forEach((pageEl, i) => {
    const pr = pageEl.getBoundingClientRect();
    const pageH = pdfPages[i].getHeight();
    for (const el of pageEl.querySelectorAll('[data-goto]')) {
      const target = dests.get(el.dataset.goto);
      if (!target) continue;
      for (const r of el.getClientRects()) {
        if (!r.width || !r.height) continue;
        // пропускаем элементы, обрезанные краем страницы
        if (r.bottom > pr.bottom || r.top < pr.top) continue;
        const x1 = (r.left - pr.left) * PT, x2 = (r.right - pr.left) * PT;
        const y2 = pageH - (r.top - pr.top) * PT, y1 = pageH - (r.bottom - pr.top) * PT;
        const annot = ctx.obj({
          Type: PDFName.of('Annot'), Subtype: PDFName.of('Link'),
          Rect: [x1, y1, x2, y2],
          Border: [0, 0, 0],
          Dest: [target.page.ref, PDFName.of('XYZ'), target.x, target.y, PDFNull],
        });
        pdfPages[i].node.addAnnot(ctx.register(annot));
        count++;
      }
    }
  });
  return count;
}
