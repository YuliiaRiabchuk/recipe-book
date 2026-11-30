/* ---------- картка ---------- */
var current = null, servings = 1, formD = null, gotIngs = {};
var BY_ID = {}, GUIDE_BY_ID = {};
RECIPES.forEach(function (x) { BY_ID[x.id] = x; });
GUIDES.forEach(function (x) { GUIDE_BY_ID[x.id] = x; });

function itemFor(id) { return BY_ID[id] || GUIDE_BY_ID[id]; }
function hrefFor(id) { return GUIDE_BY_ID[id] && !BY_ID[id] ? '#g/' + id : '#' + id; }

// мінімальний markdown для статей довідника: заголовки, списки, таблиці, **жирний**, [[id]]
function inlineMd(text) {
  return linkify(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}
function mdToHtml(md) {
  var lines = md.split(/\r?\n/), out = [], i = 0;
  while (i < lines.length) {
    var line = lines[i], m;
    if (!line.trim()) { i++; continue; }
    if ((m = line.match(/^(#{2,4})\s+(.*)$/))) {
      var lvl = Math.min(m[1].length + 1, 5);
      out.push('<h' + lvl + '>' + inlineMd(m[2]) + '</h' + lvl + '>'); i++; continue;
    }
    if (/^\s*\|/.test(line)) {
      var rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
      var cells = function (r) { return r.trim().replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); }); };
      var body = rows.filter(function (r) { return !/^\s*\|[\s:|-]+\|\s*$/.test(r); });
      out.push('<div class="table-wrap"><table><thead><tr>' + cells(body[0]).map(function (c) { return '<th>' + inlineMd(c) + '</th>'; }).join('') +
        '</tr></thead><tbody>' + body.slice(1).map(function (r) {
          return '<tr>' + cells(r).map(function (c) { return '<td>' + inlineMd(c) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>');
      continue;
    }
    if (/^\s*([-*]|\d+[.)])\s+/.test(line)) {
      var ordered = /^\s*\d+[.)]\s+/.test(line), items = [];
      while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i])) {
        items.push('<li>' + inlineMd(lines[i].replace(/^\s*([-*]|\d+[.)])\s+/, '')) + '</li>'); i++;
      }
      out.push((ordered ? '<ol>' : '<ul>') + items.join('') + (ordered ? '</ol>' : '</ul>'));
      continue;
    }
    var para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,4}\s|\s*\||\s*([-*]|\d+[.)])\s+)/.test(lines[i])) { para.push(lines[i].trim()); i++; }
    out.push('<p>' + inlineMd(para.join(' ')) + '</p>');
  }
  return out.join('');
}

function renderGuide(g) {
  var related = (g.related || []).filter(itemFor);
  $('sheet').innerHTML =
    '<div class="bar"><div class="wrap row"><button class="icon-btn" id="backBtn">← Назад</button></div></div>' +
    '<article class="guide">' +
    '<div class="meta">Довідник · ' + esc(g.section) + '</div>' +
    '<h2>' + esc(g.title) + '</h2>' + mdToHtml(g.body) +
    (related.length ? '<div class="section"><h4>Де застосовується</h4><div class="chips">' + related.map(function (id) {
      return '<a class="chip" href="' + hrefFor(id) + '">' + esc(itemFor(id).title) + '</a>'; }).join('') + '</div></div>' : '') +
    '<div class="section"><h4>Джерело</h4><div>' + sourceHtml(g.source) + '</div></div>' +
    '</article>';
  $('backBtn').onclick = goBack;
}

// множник кількостей: від діаметра форми (площа) або від кількості порцій
// servings 0 чи відсутнє не дає NaN; межі порцій і форми
var SERV_MAX = 99;
function baseServ(r) { return r && r.servings > 0 ? r.servings : 1; }
function formMin(r) { return Math.min(10, r.form_cm); }
function formMax(r) { return Math.max(32, r.form_cm); }
function scaleFactor(r) {
  return r.form_cm > 0 && formD ? (formD * formD) / (r.form_cm * r.form_cm) : servings / baseServ(r);
}
function portionsLabel(r) {
  var n = Math.max(1, Math.round(baseServ(r) * scaleFactor(r)));
  return (r.form_cm ? '≈ ' : '') + n + ' ' + plural(n, 'порція', 'порції', 'порцій');
}
function linkify(text) {
  return esc(text).replace(/\[\[([a-z0-9-]+)\]\]/g, function (m, id) {
    return itemFor(id) ? '<a href="' + hrefFor(id) + '">' + esc(itemFor(id).title) + '</a>' : m;
  });
}
function tipsHtml(text) {
  var items = [], free = [];
  text.split(/\r?\n/).forEach(function (line) {
    var m = line.match(/^\s*[-*]\s+(.*)$/);
    if (m) items.push('<li>' + linkify(m[1]) + '</li>');
    else if (line.trim()) free.push('<p>' + linkify(line) + '</p>');
  });
  return free.join('') + (items.length ? '<ul class="tips">' + items.join('') + '</ul>' : '');
}

function sourceHtml(src) {
  if (!src) return '';
  var label = SOURCE_LABEL[src.type] || src.type, ref = String(src.ref || '');
  var name = src.name ? esc(src.name) : '';
  if (/^https?:\/\//.test(ref)) {
    return label + ': <a href="' + esc(ref) + '" target="_blank" rel="noopener">' + (name || esc(ref)) + '</a>';
  }
  return label + (name ? ': ' + name : '') + (ref ? ' · ' + esc(ref) : '');
}

function ingQty(i, factor) {
  var v = typeof i.qty === 'number' ? fmtNum(i.qty * factor) : '';
  return v ? (esc(v) + ' ' + esc(i.unit || '')).trim() : '';
}
// tick: рядки можна відмічати дотиком («вже відміряла»), стан живе, поки відкритий рецепт; only — індекси однієї частини
function ingRows(r, factor, tick, only) {
  return (r.ingredients || []).map(function (i, n) {
    if (only && only.indexOf(n) === -1) return '';
    var q = ingQty(i, factor);
    return '<li' + (tick ? ' data-i="' + n + '"' + (gotIngs[n] ? ' class="got"' : '') : '') + '><span>' + esc(i.name) + (i.note ? ' <span class="n">' + esc(i.note) + '</span>' : '') + '</span>' +
      '<span class="q">' + q + '</span></li>';
  }).join('');
}
