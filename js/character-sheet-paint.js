
// Перенос готовых страниц (.page) из DOM в векторный PDF: фоны, рамки, скругления и текст
// рисуются по измеренным позициям, поэтому текст остаётся настоящим (выделяется и ищется).
const PT = 0.75; // 1 CSS px = 0.75 pt

function parseColor(str) {
  if (!str) return null;
  const m = str.match(/rgba?\(([^)]+)\)/);
  if (!m) return str === 'transparent' ? null : null;
  const parts = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
  const a = parts.length > 3 ? parts[3] : 1;
  if (!a) return null;
  return { r: parts[0] / 255, g: parts[1] / 255, b: parts[2] / 255, a };
}

function roundedRectPath(w, h, radii) {
  // radii: [tl, tr, br, bl] in the same units as w/h; SVG path with y down
  const k = 0.5523;
  let [tl, tr, br, bl] = radii.map((r) => Math.max(0, Math.min(r, w / 2, h / 2)));
  const f = (n) => Math.round(n * 1000) / 1000;
  let d = 'M ' + f(tl) + ' 0 H ' + f(w - tr);
  if (tr) d += ' C ' + f(w - tr + tr * k) + ' 0 ' + f(w) + ' ' + f(tr - tr * k) + ' ' + f(w) + ' ' + f(tr);
  d += ' V ' + f(h - br);
  if (br) d += ' C ' + f(w) + ' ' + f(h - br + br * k) + ' ' + f(w - br + br * k) + ' ' + f(h) + ' ' + f(w - br) + ' ' + f(h);
  d += ' H ' + f(bl);
  if (bl) d += ' C ' + f(bl - bl * k) + ' ' + f(h) + ' 0 ' + f(h - bl + bl * k) + ' 0 ' + f(h - bl);
  d += ' V ' + f(tl);
  if (tl) d += ' C 0 ' + f(tl - tl * k) + ' ' + f(tl - tl * k) + ' 0 ' + f(tl) + ' 0';
  return d + ' Z';
}

const radiusPx = (value, size) => {
  const v = String(value || '0').trim().split(' ')[0];
  if (v.endsWith('%')) return parseFloat(v) / 100 * size;
  return parseFloat(v) || 0;
};

export function createPainter({ PDFLib, doc, fonts, win }) {
  const { rgb, pushGraphicsState, popGraphicsState, moveTo, lineTo, closePath, clip, endPath, rectangle } = PDFLib;
  const col = (c) => rgb(c.r, c.g, c.b);

  function pickFont(cs) {
    const fam = cs.fontFamily.toLowerCase();
    const weight = parseInt(cs.fontWeight, 10) || (cs.fontWeight === 'bold' ? 700 : 400);
    if (fam.includes('philosopher')) return fonts.philosopher;
    if (weight >= 700) return fonts.bold;
    if (weight >= 500) return fonts.semibold;
    return fonts.regular;
  }

  // baseline offset from the top of the font box, in px
  const baselineCache = new Map();
  function baselineOffset(font, sizePx, fontKey) {
    const key = fontKey + ':' + sizePx;
    if (baselineCache.has(key)) return baselineCache.get(key);
    const span = win.document.createElement('span');
    span.style.cssText = 'display:inline-block;padding:0;margin:0;border:0;line-height:normal;font-size:' + sizePx + 'px;font-family:' + fontKey + ';vertical-align:baseline;';
    span.textContent = 'x';
    const probe = win.document.createElement('div');
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;line-height:normal;font-size:' + sizePx + 'px;';
    const img = win.document.createElement('span');
    img.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
    probe.style.fontFamily = fontKey;
    probe.append(span, img);
    win.document.body.append(probe);
    const top = span.getBoundingClientRect().top;
    const base = img.getBoundingClientRect().top;
    probe.remove();
    baselineCache.set(key, base - top);
    return base - top;
  }

  function drawBox(page, el, cs, pr, pageH) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = (r.left - pr.left) * PT, yTop = (r.top - pr.top) * PT;
    const w = r.width * PT, h = r.height * PT;
    const y = pageH - yTop - h;
    const radii = [
      radiusPx(cs.borderTopLeftRadius, r.width), radiusPx(cs.borderTopRightRadius, r.width),
      radiusPx(cs.borderBottomRightRadius, r.width), radiusPx(cs.borderBottomLeftRadius, r.width),
    ].map((v) => v * PT);
    const bg = cs.backgroundColor !== undefined ? parseColor(cs.backgroundColor) : null;
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => ({
      w: cs['border' + s + 'Style'] === 'none' || cs['border' + s + 'Style'] === 'hidden' ? 0 : (parseFloat(cs['border' + s + 'Width']) || 0) * PT,
      c: parseColor(cs['border' + s + 'Color']),
      style: cs['border' + s + 'Style'],
    }));
    const anyBorder = sides.some((s) => s.w > 0 && s.c);
    if (!bg && !anyBorder) return;
    const rounded = radii.some((v) => v > 0.2);
    const uniform = sides.every((s) => Math.abs(s.w - sides[0].w) < 0.01 && (!s.c || !sides[0].c || (s.c.r === sides[0].c.r && s.c.g === sides[0].c.g && s.c.b === sides[0].c.b)));
    if (rounded || uniform) {
      const opts = { x, y: y + h };
      if (bg) { opts.color = col(bg); if (bg.a < 1) opts.opacity = bg.a; }
      if (anyBorder && uniform) {
        opts.borderColor = col(sides[0].c); opts.borderWidth = sides[0].w;
        if (sides[0].c.a < 1) opts.borderOpacity = sides[0].c.a;
        if (sides[0].style === 'dashed') opts.borderDashArray = [3, 2];
      }
      if (rounded) page.drawSvgPath(roundedRectPath(w, h, radii), opts);
      else page.drawRectangle({ ...opts, width: w, height: h });
      return;
    }
    if (bg) page.drawRectangle({ x, y, width: w, height: h, color: col(bg), ...(bg.a < 1 ? { opacity: bg.a } : {}) });
    const [t, rt, b, l] = sides;
    if (t.w && t.c) page.drawLine({ start: { x, y: y + h - t.w / 2 }, end: { x: x + w, y: y + h - t.w / 2 }, thickness: t.w, color: col(t.c) });
    if (b.w && b.c) page.drawLine({ start: { x, y: y + b.w / 2 }, end: { x: x + w, y: y + b.w / 2 }, thickness: b.w, color: col(b.c) });
    if (l.w && l.c) page.drawLine({ start: { x: x + l.w / 2, y }, end: { x: x + l.w / 2, y: y + h }, thickness: l.w, color: col(l.c) });
    if (rt.w && rt.c) page.drawLine({ start: { x: x + w - rt.w / 2, y }, end: { x: x + w - rt.w / 2, y: y + h }, thickness: rt.w, color: col(rt.c) });
  }

  function drawLines(page, el, cs, pr, pageH) {
    const r = el.getBoundingClientRect();
    const color = parseColor(cs.borderTopColor) || { r: 0.85, g: 0.86, b: 0.91 };
    const step = 5.85 * 96 / 25.4; // 5.85mm
    const x1 = (r.left - pr.left) * PT, x2 = (r.right - pr.left) * PT;
    for (let yy = step; yy <= r.height + 0.5; yy += step) {
      const y = pageH - ((r.top - pr.top) + yy) * PT;
      page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: 0.25 * 96 / 25.4 * PT, color: col(color) });
    }
  }

  function clipTo(page, rect, pr, pageH) {
    page.pushOperators(pushGraphicsState(), rectangle((rect.left - pr.left) * PT, pageH - (rect.bottom - pr.top) * PT, rect.width * PT, rect.height * PT), clip(), endPath());
  }

  function textTransform(text, cs) {
    if (cs.textTransform === 'uppercase') return text.toLocaleUpperCase('ru');
    if (cs.textTransform === 'lowercase') return text.toLocaleLowerCase('ru');
    return text;
  }

  function drawTextNode(page, node, pr, pageH, clipRect) {
    const parent = node.parentElement;
    const cs = win.getComputedStyle(parent);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const raw = node.nodeValue;
    if (!raw || !raw.trim()) return;
    const font = pickFont(cs);
    const sizePx = parseFloat(cs.fontSize);
    const size = sizePx * PT;
    const color = parseColor(cs.color) || { r: 0, g: 0, b: 0 };
    const fam = cs.fontFamily.toLowerCase();
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const fontKey = fam.includes('philosopher') ? "'Philosopher'" : "'Inter'";
    const spacing = cs.letterSpacing === 'normal' ? 0 : (parseFloat(cs.letterSpacing) || 0);
    // group characters into lines
    const range = win.document.createRange();
    const lines = [];
    let cur = null;
    for (let i = 0; i < raw.length; i++) {
      range.setStart(node, i); range.setEnd(node, i + 1);
      const rects = range.getClientRects();
      const r = rects[0];
      if (!r || (!r.width && !r.height)) { if (cur) cur.end = i + 1; continue; }
      if (clipRect && (r.bottom < clipRect.top || r.top > clipRect.bottom)) {
        // Символ вне области обрезки: дописываем его к текущей строке, только если он на той же строке.
        // Иначе (продолжение на следующей, обрезанной снизу строке) общий прямоугольник диапазона
        // растягивался до левого края и строка рисовалась поверх предыдущего фрагмента.
        if (cur && Math.abs(r.top - cur.top) <= 1.5) cur.end = i + 1;
        continue;
      }
      if (!cur || Math.abs(r.top - cur.top) > 1.5) {
        cur = { start: i, end: i + 1, top: r.top, left: r.left, right: r.right };
        lines.push(cur);
      } else { cur.end = i + 1; cur.right = Math.max(cur.right, r.right); cur.left = Math.min(cur.left, r.left); }
    }
    for (const ln of lines) {
      let text = raw.slice(ln.start, ln.end).replace(/\s+/g, ' ');
      if (ln === lines[0] && /^\s/.test(raw)) {
        // drop a leading space only if it is collapsed at the start of a line or block,
        // not the space that separates this run from a preceding inline element (e.g. </b> text)
        let prev = node.previousSibling, prevText = null;
        while (prev && prev.nodeType === 3 && !prev.nodeValue.trim() && prev.nodeValue === '') prev = prev.previousSibling;
        const pcs = prev && prev.nodeType === 1 ? win.getComputedStyle(prev) : null;
        const prevIsInline = prev && ((prev.nodeType === 3 && prev.nodeValue.length) || (pcs && pcs.display.startsWith('inline')));
        const prevEndsSpace = prev && prev.nodeType === 3 && /\s$/.test(prev.nodeValue);
        let atLineStart = false;
        if (prevIsInline) {
          const pr2 = win.document.createRange();
          if (prev.nodeType === 3) pr2.selectNodeContents(prev); else pr2.selectNode(prev);
          const rects = [...pr2.getClientRects()].filter((q) => q.width || q.height);
          const last = rects[rects.length - 1];
          atLineStart = !!last && ln.top - last.top > 1.5;
        }
        if (!prevIsInline || prevEndsSpace || atLineStart) text = text.replace(/^ /, '');
      }
      text = textTransform(text, cs).replace(/[\u0000-\u001f]/g, '');
      if (!text.trim()) continue;
      range.setStart(node, ln.start); range.setEnd(node, ln.end);
      const lr = range.getBoundingClientRect();
      const base = baselineOffset(font, sizePx, fontKey + (weight >= 700 ? '' : weight >= 500 ? '' : ''));
      const x = (lr.left - pr.left) * PT;
      const y = pageH - (lr.top - pr.top + base) * PT;
      try {
        page.drawText(text.replace(/\u00ad/g, ''), { x, y, size, font, color: col(color), ...(spacing ? { characterSpacing: spacing * PT } : {}) });
      } catch (e) {
        // unsupported glyph: drop it and retry once
        const cleaned = [...text].filter((ch) => { try { font.encodeText(ch); return true; } catch { return false; } }).join('');
        if (cleaned.trim()) page.drawText(cleaned, { x, y, size, font, color: col(color) });
      }
      if (cs.fontStyle === 'italic') { /* italic is not embedded; drawn upright */ }
    }
  }

  function paintElement(page, el, pr, pageH, clipRect) {
    if (el.nodeType !== 1) return;
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    if (el.tagName === 'TEMPLATE') return;
    drawBox(page, el, cs, pr, pageH);
    if (el.classList.contains('lines')) drawLines(page, el, cs, pr, pageH);
    const clipped = cs.overflow === 'hidden' || cs.overflowX === 'hidden' || cs.overflowY === 'hidden';
    let childClip = clipRect;
    if (clipped) {
      clipTo(page, el.getBoundingClientRect(), pr, pageH);
      childClip = el.getBoundingClientRect();
    }
    for (const child of el.childNodes) {
      if (child.nodeType === 3) drawTextNode(page, child, pr, pageH, childClip);
      else if (child.nodeType === 1) paintElement(page, child, pr, pageH, childClip);
    }
    // pseudo divider
    const before = win.getComputedStyle(el, '::before');
    if (before && before.content && before.content !== 'none' && before.borderLeftWidth && parseFloat(before.borderLeftWidth) > 0) {
      const br = el.getBoundingClientRect();
      const x = (br.left + br.width / 2 - pr.left) * PT;
      const c = parseColor(before.borderLeftColor) || { r: 0.9, g: 0.9, b: 0.94 };
      page.drawLine({ start: { x, y: pageH - (br.top - pr.top) * PT }, end: { x, y: pageH - (br.bottom - pr.top) * PT }, thickness: parseFloat(before.borderLeftWidth) * PT, color: col(c) });
    }
    if (clipped) page.pushOperators(popGraphicsState());
  }

  return function paintPage(pageEl) {
    const pr = pageEl.getBoundingClientRect();
    const page = doc.addPage([pr.width * PT, pr.height * PT]);
    const pageH = pr.height * PT;
    page.drawRectangle({ x: 0, y: 0, width: pr.width * PT, height: pageH, color: rgb(1, 1, 1) });
    paintElement(page, pageEl, pr, pageH, null);
    return page;
  };
}
