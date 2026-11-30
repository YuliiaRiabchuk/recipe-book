/* ---------- частини й етапи ---------- */
// частини в порядку першої появи; інгредієнти без part — група без назви
function ingGroups(r) {
  var groups = [], by = {};
  (r.ingredients || []).forEach(function (i, n) {
    var p = typeof i.part === 'string' ? i.part : '';
    if (!by[p]) { by[p] = { part: p, items: [] }; groups.push(by[p]); }
    by[p].items.push(n);
  });
  return groups;
}
function hasParts(r) { return ingGroups(r).some(function (g) { return g.part; }); }
// етап, названий як частина, показує її інгредієнти
function stagePart(r, s) {
  var t = String(s.title || '').toLowerCase();
  return (r.ingredients || []).some(function (i) { return i.part === t; }) ? t : null;
}
function partItems(r, part) {
  return (r.ingredients || []).map(function (i, n) { return i.part === part ? n : -1; }).filter(function (n) { return n !== -1; });
}
// {100 г} у тексті кроку перераховується разом із порціями й формою
function stepText(s, factor) {
  return esc(s).replace(/\{(\d+(?:[.,]\d+)?)(?:\s+([^}]*))?\}/g, function (m, n, u) {
    var v = fmtNum(parseFloat(n.replace(',', '.')) * factor);
    return '<b class="sq">' + esc(v) + (u ? ' ' + u.trim() : '') + '</b>';
  });
}
function ingListHtml(r, factor, tick) {
  if (!hasParts(r)) return '<ul class="ings' + (tick ? ' tick' : '') + '">' + ingRows(r, factor, tick) + '</ul>';
  return ingGroups(r).map(function (g) {
    return '<div class="ing-group">' + (g.part ? '<h5>' + esc(cap(g.part)) + ' <span>' + g.items.length + '</span></h5>' : '') +
      '<ul class="ings' + (tick ? ' tick' : '') + '">' + ingRows(r, factor, tick, g.items) + '</ul></div>';
  }).join('');
}
// «Усього на рецепт»: однаковий продукт з різних частин зведено в один рядок
// tick: рядки загального списку відмічаються дотиком, як і звичайні інгредієнти
function ingTotalHtml(r, factor, tick) {
  var rows = {}, order = [];
  (r.ingredients || []).forEach(function (i) {
    var hasQ = typeof i.qty === 'number' && isFinite(i.qty);
    var b = hasQ ? (UNIT_BASE[i.unit] || [i.unit || '', 1]) : null;
    var key = productOf(i) + '|' + (b ? b[0] : '-');
    if (!rows[key]) { rows[key] = { name: i.name, unit: b ? b[0] : null, amt: 0, parts: [] }; order.push(key); }
    if (b) rows[key].amt += i.qty * b[1] * factor;
    if (i.part && rows[key].parts.indexOf(i.part) === -1) rows[key].parts.push(i.part);
  });
  return '<ul class="ings' + (tick ? ' tick' : '') + '">' + order.map(function (k, n) {
    var x = rows[k], q = '', id = 't' + n;
    if (x.unit != null) q = (x.unit === 'г' || x.unit === 'мл') && x.amt >= 1000 ? fmtNum(x.amt / 1000) + (x.unit === 'г' ? ' кг' : ' л') : (fmtNum(x.amt) + ' ' + x.unit).trim();
    return '<li' + (tick ? ' data-i="' + id + '"' + (gotIngs[id] ? ' class="got"' : '') : '') + '><span>' + esc(x.name) +
      (x.parts.length ? ' <span class="n' + (x.parts.length > 1 ? ' many' : '') + '">' + esc(x.parts.join(', ')) + '</span>' : '') + '</span><span class="q">' + esc(q) + '</span></li>';
  }).join('') + '</ul>';
}
function stepsHtml(r, factor) {
  var steps = r.steps || [];
  if (!steps.length) return '<p class="meta">Кроків у рецепті немає.</p>';
  if (!r.stages) return '<ol class="steps">' + steps.map(function (s) { return '<li>' + stepText(s, factor) + '</li>'; }).join('') + '</ol>';
  var plan = '<ol class="plan" aria-label="План роботи">' + r.stages.map(function (s, i) {
    return '<li><button type="button" data-stage="' + i + '">' + esc(s.title) + (s.time ? '<span>' + esc(s.time) + '</span>' : '') + '</button></li>';
  }).join('') + '</ol>';
  return plan + r.stages.map(function (s, i) {
    var part = stagePart(r, s), idx = part ? partItems(r, part) : [];
    return '<section class="stage" id="stage-' + i + '"><h5 class="stage-title"><span class="stage-n">' + (i + 1) + '</span>' + esc(s.title) +
      (s.time ? '<span class="stage-time">' + esc(s.time) + '</span>' : '') + '</h5>' +
      (s.when ? '<p class="stage-when">' + esc(s.when) + '</p>' : '') +
      (idx.length ? '<details class="stage-ings" open><summary>Для етапу «' + esc(s.title) + '» · ' + idx.length + '</summary><ul class="ings">' + ingRows(r, factor, false, idx) + '</ul></details>' : '') +
      '<ol class="steps">' + s.steps.map(function (t) { return '<li>' + stepText(t, factor) + '</li>'; }).join('') + '</ol></section>';
  }).join('');
}
// місце кроку з загальної нумерації в етапах
function stageOf(r, idx) {
  if (!r.stages) return null;
  for (var i = 0, base = 0; i < r.stages.length; i++) {
    var n = r.stages[i].steps.length;
    if (idx < base + n) return { si: i, local: idx - base, count: n, stage: r.stages[i] };
    base += n;
  }
  return null;
}

function renderSheet() {
  var r = current, factor = scaleFactor(r);
  var t = r.time || {};
  // КБЖВ лише на 100 г готової страви
  var h = r.nutrition_shown || {}, nutHtml = '', an = r.author_nutrition;
  if (h.kcal != null) {
    var chip = function (label, v) { return '<span class="kb"><b>' + (v == null ? '—' : fmtNum(v)) + '</b> ' + label + '</span>'; };
    nutHtml = '<div class="kbzhv"><span class="kb-label">КБЖУ на 100 г</span><span class="kb kb-kcal"><b>' + Math.round(h.kcal) + '</b> ккал</span>' +
      chip('білки', h.protein) + chip('жири', h.fat) + chip('вуглеводи', h.carbs) + (h.src === 'partial' ? '<span class="kb-per" title="не пораховано: ' + esc((r.nutrition_missing || []).join('; ') || 'частину інгредієнтів') + '">неповне</span>' : h.src === 'author-est' ? '<span class="kb-per" title="дані автора на порцію, перераховані на вагу страви">≈ за автором</span>' : h.src === 'author' ? '<span class="kb-per">за автором</span>' : '') + '</div>';
  }
  // дані автора книги (поле author_nutrition) показуємо завжди: поруч із розрахунком видно, наскільки вони сходяться
  if (an) nutHtml += '<div class="meta" id="authorNut" style="margin:-4px 0 10px">За даними автора: ' + fmtNum(an.kcal) + ' ккал на ' + (an.per === '100г' ? '100 г' : 'порцію') +
    (an.protein != null ? '<span>·</span>Б ' + fmtNum(an.protein) + '<span>·</span>Ж ' + fmtNum(an.fat) + '<span>·</span>В ' + fmtNum(an.carbs) + ' г' : '') + '</div>';
  $('sheet').innerHTML =
    '<div class="bar"><div class="wrap row"><button class="icon-btn" id="backBtn">← Назад</button><span style="flex:1"></span>' +
    '<button class="icon-btn" id="toCartBtn" aria-pressed="' + (cartEntry(r.id) ? 'true' : 'false') + '">' + (cartEntry(r.id) ? '✓ У кошику' : '🛒 У кошик') + '</button>' +
    '<button class="primary" id="cookBtn">Готую</button></div></div>' +
    '<article>' + (r.photo ? '<img class="hero" alt="" src="' + esc(r.photo) + '">' : '') +
    '<div class="meta">' + esc(r.category) + (t.prep ? '<span>·</span>підготовка ' + fmtTime(t.prep) : '') + (t.cook ? '<span>·</span>готування ' + fmtTime(t.cook) : '') + '</div>' +
    '<h2>' + esc(r.title) + '</h2>' + (healthyBadge(r) ? '<div style="margin:-2px 0 8px">' + healthyBadge(r) + '</div>' : '') +
    nutHtml +
    (r.form_cm
      ? '<div class="section"><h4>Форма</h4><div class="servings"><button id="sMinus" aria-label="Менша форма"' + (formD <= formMin(r) ? ' disabled' : '') + '>−</button><output>' + formD + ' см</output><button id="sPlus" aria-label="Більша форма"' + (formD >= formMax(r) ? ' disabled' : '') + '>+</button></div>' +
        '<div class="meta" style="margin-top:6px">у рецепті ' + r.form_cm + ' см · коефіцієнт ' + factor.toFixed(2).replace('.', ',') + ' · ' + portionsLabel(r) + '</div></div>'
      : '<div class="section"><h4>Порції</h4><div class="servings"><button id="sMinus" aria-label="Менше порцій"' + (servings <= 1 ? ' disabled' : '') + '>−</button><output>' + portionsLabel(r) + '</output><button id="sPlus" aria-label="Більше порцій"' + (servings >= SERV_MAX ? ' disabled' : '') + '>+</button></div></div>') +
    // рецепт із частинами: тут загальна кількість на весь рецепт, розбивка за частинами — в етапах
    '<div class="section"><h4>Інгредієнти' + (hasParts(r) ? ' · усього на рецепт' : '') + '</h4>' +
      ((r.ingredients || []).length ? '<div id="ingList">' + (hasParts(r) ? ingTotalHtml(r, factor, true) : ingListHtml(r, factor, true)) + '</div>' +
        (hasParts(r) ? '<p class="meta" style="margin-top:8px">Скільки чого на кожну частину — в етапах нижче.</p>' : '')
        : '<p class="meta">Інгредієнтів у рецепті немає.</p>') + '</div>' +
    '<div class="section"><h4>' + (r.stages ? 'Етапи · ' + r.stages.length : 'Кроки') + '</h4>' + stepsHtml(r, factor) + '</div>' +
    (r.tips ? '<div class="section"><h4>Поради</h4>' + tipsHtml(r.tips) + '</div>' : '') +
    ((r.related || []).filter(itemFor).length ? '<div class="section"><h4>Повʼязане</h4><div class="chips">' + r.related.filter(itemFor).map(function (id) {
      return '<a class="chip" href="' + hrefFor(id) + '">' + (GUIDE_BY_ID[id] && !BY_ID[id] ? '📖 ' : '') + esc(itemFor(id).title) + '</a>'; }).join('') + '</div></div>' : '') +
    ((r.videos || []).length ? '<div class="section"><h4>Відеоуроки</h4><ul class="videos">' + r.videos.map(function (v) {
      // url (Google Drive) працює звідусіль; локальний файл — тільки на компʼютері з копією sources/
      var href = v.url || (IS_LOCAL ? '../' + encodeURI(v.file) : '');
      return '<li>' + (href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(v.title) + '</a>'
        : esc(v.title) + ' <span class="meta">· відео лише на компʼютері</span>') + '</li>'; }).join('') +
      '</ul></div>' : '') +
    notesSectionHtml(r) +
    logSectionHtml(r) +
    '<div class="section"><h4>Джерело</h4><div>' + sourceHtml(r.source) + '</div><div class="meta" style="margin-top:4px">додано ' + esc(r.added) + '</div></div>' +
    '</article>';
  bindNotes();
  bindLog();
  var plan = $('sheet').querySelector('ol.plan');
  if (plan) plan.onclick = function (e) {
    var b = e.target.closest('[data-stage]'); if (!b) return;
    var st = $('stage-' + b.getAttribute('data-stage')); if (st) st.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  if ($('ingList')) $('ingList').onclick = function (e) {
    var li = e.target.closest('li[data-i]'); if (!li) return;
    var n = li.getAttribute('data-i');
    if (gotIngs[n]) delete gotIngs[n]; else gotIngs[n] = true;
    li.classList.toggle('got', !!gotIngs[n]);
  };
  $('backBtn').onclick = goBack;
  // рецепт у кошику: зміна порцій чи форми одразу оновлює кількість у списку покупок
  var resize = function () { if (cartEntry(r.id)) cartPut(r.id, servings, formD); renderSheet(); };
  $('sMinus').onclick = function () {
    if (r.form_cm) { if (formD > formMin(r)) { formD = Math.max(formMin(r), formD - 2); resize(); } } else if (servings > 1) { servings--; resize(); }
  };
  $('sPlus').onclick = function () {
    if (r.form_cm) { if (formD < formMax(r)) { formD = Math.min(formMax(r), formD + 2); resize(); } } else if (servings < SERV_MAX) { servings++; resize(); }
  };
  $('toCartBtn').onclick = function () {
    if (cartEntry(r.id)) cartRemove(r.id); else cartPut(r.id, servings, formD);
    renderSheet();
  };
  $('cookBtn').onclick = openCook;
}
