
// Раскладка справочных страниц в две колонки с разбиением по абзацам.
// Работает с документом скрытого iframe; возвращает число созданных страниц для каждого блока.
export function paginateFlows(doc) {
  const flowCheck = (flow) => {
    const fr = flow.getBoundingClientRect();
    for (const elm of flow.querySelectorAll('*')) for (const r of elm.getClientRects()) {
      if (r.width && (r.right > fr.right + 1 || r.bottom > fr.bottom + 1 || r.left < fr.left - 1)) return true;
    }
    return false;
  };
  const counts = {};
  for (const ph of [...doc.querySelectorAll('.flowpage')]) {
    const tpl = ph.querySelector('template');
    const units = [];
    for (const sec of [...tpl.content.children]) {
      const h = sec.querySelector('h2');
      const gcls = [...sec.classList].filter((c) => c !== 'rgroup' && c !== 'sgroup').join(' ');
      const items = [...sec.children].filter((x) => x !== h);
      items.forEach((it, i) => {
        [...it.children].forEach((k, j) => units.push({ head: h, gcls, it, kid: k, secStart: i === 0 && j === 0, itemStart: j === 0 }));
      });
    }
    const pages = [];
    const mkPage = () => {
      const pg = doc.createElement('div'); pg.className = 'page'; pg.dataset.flow = ph.dataset.flow;
      pg.innerHTML = '<div class="ref-head"><h1>' + ph.dataset.title + '</h1><div class="who"><b>' + ph.dataset.who + '</b></div></div><div class="flow flow2"><div class="col"></div><div class="col"></div></div><div class="foot"><span>HeroSummoner · ' + ph.dataset.who + ' · ' + ph.dataset.foot + '</span><span class="pn"></span></div>';
      ph.before(pg); pages.push(pg);
      if (!pages.length || pages.length === 1) pg.dataset.dest = ph.dataset.flow + '-start';
      return { flow: pg.querySelector('.flow'), cols: [...pg.querySelectorAll('.col')] };
    };
    let Pg = mkPage();
    let ci = 0;
    const titleOf = (b) => b?.querySelector(':scope > h3')?.textContent.replace('продолжение', '').replace(/\s+/g, ' ').trim();
    const contTitle = (u) => { const h3 = u.it.querySelector('h3'); if (!h3) return null; const c = h3.cloneNode(true); c.insertAdjacentHTML('beforeend', ' <span class="src">продолжение</span>'); return c; };
    let n = 0, guardAll = 0;
    while (n < units.length && guardAll++ < 50000) {
      const col = Pg.cols[ci];
      let cur = null;
      let placed = 0;
      let headShown = null;
      while (n < units.length) {
        const u = units[n];
        const snap = col.innerHTML;
        let a = null;
        if (!cur || u.itemStart) {
          const w = doc.createElement('div'); w.className = 'blk ' + u.gcls;
          if (u.secStart || (placed === 0 && headShown !== u.head)) { w.append(u.head.cloneNode(true)); headShown = u.head; }
          a = u.it.cloneNode(false);
          if (!u.itemStart) { const c = contTitle(u); if (c) a.append(c); }
          w.append(a); col.append(w);
          cur = a;
        } else a = cur;
        a.append(u.kid.cloneNode(true));
        let bad = flowCheck(Pg.flow);
        if (!bad && u.kid.tagName === 'H3' && n + 1 < units.length) {
          let added = 0;
          for (let k = n + 1; k < units.length && k <= n + 2; k++) {
            const nx = units[k];
            if (k > n + 1 && nx.itemStart) break;
            a.append(nx.kid.cloneNode(true)); added++;
            if (!/^\s*(\d+-й уровень|Заговор|\d+-й круг)/.test(nx.kid.textContent)) break;
          }
          bad = flowCheck(Pg.flow);
          for (let q = 0; q < added; q++) a.removeChild(a.lastElementChild);
        }
        if (bad) { col.innerHTML = snap; break; }
        placed++; n++;
      }
      if (n >= units.length) break;
      if (placed === 0) {
        const u = units[n];
        const w = doc.createElement('div'); w.className = 'blk ' + u.gcls;
        if (u.secStart) w.append(u.head.cloneNode(true));
        const a = u.it.cloneNode(false);
        if (!u.itemStart) { const c = contTitle(u); if (c) a.append(c); }
        a.append(u.kid.cloneNode(true)); w.append(a); col.append(w);
        n++;
      }
      ci++;
      if (ci >= Pg.cols.length) { Pg = mkPage(); ci = 0; }
    }
    // Карточка, продолжение которой занимает почти пустую последнюю страницу:
    // переносим её целиком на эту страницу, если она там помещается.
    if (pages.length >= 2) {
      const last = pages[pages.length - 1], prev = pages[pages.length - 2];
      const fr = last.querySelector('.flow').getBoundingClientRect();
      let bottom = fr.top;
      for (const elm of last.querySelectorAll('.flow article, .flow article *')) for (const r of elm.getClientRects()) if (r.height) bottom = Math.max(bottom, r.bottom);
      const first = last.querySelector('.flow article');
      const title = titleOf(first);
      if (title && bottom - fr.top < fr.height * 0.3) {
        const snap = { prev: prev.querySelector('.flow').innerHTML, last: last.querySelector('.flow').innerHTML };
        const pc = [...prev.querySelectorAll('.col')];
        const blks = [...prev.querySelectorAll('.blk > *')];
        const start = blks.find((b) => titleOf(b) === title && !b.querySelector('.src'));
        if (start) {
          const moved = [];
          let on = false;
          let grpHead = start.parentElement.querySelector(':scope > h2');
          if (!grpHead) { for (const h of prev.querySelectorAll('.flow h2')) if (h.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING) grpHead = h; }
          const headClone = grpHead ? grpHead.cloneNode(true) : null;
          for (const blk of [...prev.querySelectorAll('.blk')]) {
            const keep = [];
            for (const b of [...blk.children]) {
              if (b === start) on = true;
              if (on && b.tagName !== 'H2') moved.push(b); else keep.push(b);
            }
            if (on) { for (const b of [...blk.children]) if (!keep.includes(b)) b.remove(); if (!blk.querySelector(':scope > :not(h2)')) blk.remove(); }
          }
          const lc = last.querySelector('.col');
          lc.innerHTML = '';
          const w = doc.createElement('div'); w.className = start.parentElement?.className || 'blk';
          if (headClone) w.append(headClone);
          for (const b of moved) w.append(b);
          lc.append(w);
          const cont = [...last.querySelectorAll('.blk > *')].find((b) => b !== start && b.querySelector('.src'));
          if (cont) {
            for (const k of [...cont.children]) if (!k.matches('h3')) start.append(k);
            cont.remove();
          }
          for (const blk of [...last.querySelectorAll('.blk')]) if (!blk.querySelector(':scope > :not(h2)')) blk.remove();
          if (flowCheck(last.querySelector('.flow')) || !moved.length) {
          }
        }
      }
    }
    counts[ph.dataset.flow] = pages.length;
    ph.remove();
  }
  return counts;
}

// Если содержимое карточки не помещается в колонку фиксированной страницы,
// убираем последние элементы списка и пишем, сколько осталось в справочнике.
export function fitFixedPages(doc) {
  const overflows = (page) => {
    const pr = page.getBoundingClientRect();
    const foot = page.querySelector('.foot');
    // Нижняя граница — верх колонтитула, но не ниже низа области содержимого страницы:
    // при переполнении колонтитул уезжает вниз за край страницы и сам по себе переполнение не показывает.
    const padBottom = parseFloat(doc.defaultView.getComputedStyle(page).paddingBottom) || 0;
    const contentBottom = pr.bottom - padBottom;
    const limit = foot ? (foot.getBoundingClientRect().bottom <= pr.bottom - 3 ? foot.getBoundingClientRect().top - 2 : pr.bottom - 3) : pr.bottom - 3; // колонтитул за краем страницы не ограничивает
    for (const elm of page.querySelectorAll('*')) {
      if (elm.closest('.foot')) continue;
      for (const r of elm.getClientRects()) if (r.width && (r.bottom > limit + 3 || r.right > pr.right + 1)) return true;
    }
    return false;
  };
  // Переполнение самой карточки: её низ или низ её содержимого ниже границы.
  const cardOverflows = (card, limit) => {
    if (card.getBoundingClientRect().bottom > limit + 1) return true;
    for (const elm of card.querySelectorAll('*')) for (const r of elm.getClientRects()) if (r.width && r.bottom > limit + 1) return true;
    return false;
  };
  const limitOf = (page) => {
    const pr = page.getBoundingClientRect();
    const foot = page.querySelector('.foot');
    const padBottom = parseFloat(doc.defaultView.getComputedStyle(page).paddingBottom) || 0;
    const contentBottom = pr.bottom - padBottom;
    return foot ? (foot.getBoundingClientRect().bottom <= pr.bottom - 3 ? foot.getBoundingClientRect().top - 2 : pr.bottom - 3) : pr.bottom - 3; // колонтитул за краем страницы не ограничивает
  };
  const rules = [
    ['.fit-features', '.feat', (n) => '… и ещё ' + n + ' — полные тексты в справочнике умений.'],
    ['.fit-spells', '.sp-group, .sp', null],
    ['.fit-bag', 'tbody tr:not(.blank), tr:not(.blank)', (n) => '… и ещё предметов: ' + n + '.'],
    ['.fit-profile', 'table tr:not(:first-child)', (n) => '…'],
  ];
  const report = [];
  for (const page of doc.querySelectorAll('.page')) {
    if (!overflows(page)) continue;
    for (const [cardSel, itemSel, msg] of rules) {
      const card = page.querySelector(cardSel);
      if (!card) continue;
      let removed = 0, guard = 0;
      const lim = limitOf(page);
      while ((overflows(page) || cardOverflows(card, lim)) && cardOverflows(card, lim) && guard++ < 500) {
        const items = [...card.querySelectorAll(itemSel)].filter((x) => x.tagName !== 'TR' || !x.querySelector('th'));
        const last = items[items.length - 1];
        if (!last) break;
        if (last.classList.contains('sp-group') && last.querySelectorAll('.sp').length > 1) {
          const sp = last.querySelectorAll('.sp');
          sp[sp.length - 1].remove();
        } else if (last.classList.contains('sp')) {
          const group = last.closest('.sp-group');
          last.remove();
          if (group && !group.querySelector('.sp')) group.remove();
        } else last.remove();
        removed++;
        const more = card.querySelector('.fit-more');
        if (more) { more.hidden = false; more.textContent = msg ? msg(removed) : '… и ещё ' + removed + ' — полный список в справочнике заклинаний.'; }
      }
      if (removed) report.push(cardSel + ':' + removed);
    }
  }
  return report;
}

// Пустые разлинованные строки в таблице сумки — чтобы дописывать предметы от руки.
// Строки идут до нижнего внутреннего края карточки, высота как у прежних пустых строк.
export function fillBagBlanks(doc) {
  for (const card of doc.querySelectorAll('.fit-bag')) {
    const table = card.querySelector('table.bag-table');
    if (!table) continue;
    const cols = table.querySelector('tr')?.children.length || 4;
    const cs = doc.defaultView.getComputedStyle(card);
    const innerBottom = card.getBoundingClientRect().bottom - (parseFloat(cs.paddingBottom) || 0) - (parseFloat(cs.borderBottomWidth) || 0);
    const mk = () => { const tr = doc.createElement('tr'); tr.className = 'blank'; for (let k = 0; k < cols; k++) tr.appendChild(doc.createElement('td')); return tr; };
    let guard = 0;
    while (guard++ < 200) {
      const tr = mk();
      table.appendChild(tr);
      // строка остаётся, только если целиком помещается внутри карточки
      if (tr.getBoundingClientRect().bottom > innerBottom + 0.5) { tr.remove(); break; }
    }
  }
}

export function numberPages(doc) {
  const pages = [...doc.querySelectorAll('.page')];
  const total = pages.length;
  const first = {};
  pages.forEach((p, i) => { if (p.dataset.flow && !(p.dataset.flow in first)) first[p.dataset.flow] = i + 1; });
  const minis = {};
  pages.forEach((p, i) => { if (p.dataset.mini !== undefined) { const start = Number(p.dataset.mini); minis[start] = i + 1; minis[start + 1] = i + 1; } });
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (!node.nodeValue.includes('{{')) continue;
    node.nodeValue = node.nodeValue.replace(/\{\{(\w+)\}\}/g, (m, key) => {
      if (key in first) return String(first[key]);
      const mm = key.match(/^mini(\d+)$/);
      if (mm && minis[Number(mm[1])]) return String(minis[Number(mm[1])]);
      return '';
    });
  }
  pages.forEach((p, i) => { const pn = p.querySelector('.foot .pn'); if (pn) pn.textContent = (i + 1) + ' / ' + total; });
  return { total, first, minis };
}

// Карточка спутника/фамильяра с атаками стоит на 1-й странице.
// 1) Если в правой колонке (под оружием) она не помещается или вытесняет заклинания за нижний край —
//    переносим её в низ средней колонки, под «Умения и особенности».
// 2) Если и там не хватает места, убираем последние умения из списка на 1-й странице
//    (они остаются в справочнике, счётчик «… и ещё N» обновляется), пока карточка не поместится.
// 3) Если места всё равно нет, карточка уходит на 2-ю страницу (в запасное место), где атаки тоже перечислены.
// Вызывать после fitFixedPages.
export function placeCompanionCards(doc) {
  const moved = [];
  const limitOf = (page) => {
    const pr = page.getBoundingClientRect();
    const foot = page.querySelector('.foot');
    return foot && foot.getBoundingClientRect().bottom <= pr.bottom - 3 ? foot.getBoundingClientRect().top - 2 : pr.bottom - 3;
  };
  // Переполнение колонки: смотрим только её содержимое (сама колонка сетки может растягиваться).
  const over = (col, limit) => {
    for (const k of col.querySelectorAll('*')) for (const r of k.getClientRects()) if (r.width && r.bottom > limit + 3) return true;
    return false;
  };
  for (const card of [...doc.querySelectorAll('[data-comp-card]')]) {
    const page = card.closest('.page');
    const col = card.parentElement;
    const limit = limitOf(page);
    if (!over(col, limit)) continue;
    const mid = page.querySelector('.cols3 > .col:nth-child(2)');
    if (mid) {
      mid.append(card);
      card.classList.add('comp-mid');
      if (!over(mid, limit)) continue;
      const featCard = mid.querySelector('.fit-features');
      let guard = 0;
      while (featCard && over(mid, limit) && guard++ < 200) {
        const feats = [...featCard.querySelectorAll('.feat')];
        if (feats.length <= 3) break;
        feats[feats.length - 1].remove();
        featCard.dataset.compTrimmed = String(Number(featCard.dataset.compTrimmed || 0) + 1);
      }
      if (featCard && featCard.dataset.compTrimmed) {
        const prev = featCard.querySelector('.fit-more');
        const m = prev && !prev.hidden ? (prev.textContent.match(/ещё (\d+)/) || [])[1] : null;
        const n = Number(featCard.dataset.compTrimmed) + (m ? Number(m) : 0);
        if (prev) { prev.hidden = false; prev.textContent = '… и ещё ' + n + ' — полные тексты в справочнике умений.'; }
      }
      if (!over(mid, limit)) continue;
      card.classList.remove('comp-mid');
    }
    const slot = doc.querySelector('[data-comp-slot="' + card.dataset.compCard + '"]');
    if (!slot) continue;
    slot.append(card);
    const sum = doc.querySelector('[data-comp-sum="' + card.dataset.compCard + '"]');
    if (sum) sum.remove();
    card.classList.add('comp-p2');
    moved.push(card.dataset.compCard);
  }
  return moved;
}
