/* ---------- відмітки «готувала» ---------- */
// { id рецепта: [{ ts, date: 'YYYY-MM-DD', result: 'вдався' | 'не вдався', rating: 1–5 | null, tags: [], comment }] }
var cookLog = loadKey('cookLog', {}, isObj);
// старі чи пошкоджені записи нормалізуються; запис без коректної дати відкидається
Object.keys(cookLog).forEach(function (id) {
  var list = Array.isArray(cookLog[id]) ? cookLog[id].filter(function (e) { return isObj(e) && ISO_RE.test(e.date); }).map(function (e, i) {
    return {
      ts: +e.ts || i + 1, date: e.date, result: e.result === 'не вдався' ? 'не вдався' : 'вдався',
      rating: e.rating >= 1 && e.rating <= 5 ? Math.round(e.rating) : null,
      tags: Array.isArray(e.tags) ? e.tags.filter(function (t) { return typeof t === 'string' && t.trim(); }) : [],
      comment: typeof e.comment === 'string' ? e.comment : ''
    };
  }) : [];
  if (list.length) cookLog[id] = list; else delete cookLog[id];
});
var logDraft = null;  // відкрита форма нової відмітки для поточного рецепта
var cartDirty = false;  // список на головній треба перемалювати (бейджі кошика й відміток)
function saveLog() { store('cookLog', JSON.stringify(cookLog)); cartDirty = true; }
function logOf(id) {
  return (Array.isArray(cookLog[id]) ? cookLog[id] : []).slice().sort(function (a, b) {
    return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || 0) - (a.ts || 0);
  });
}
// свої теги з усіх відміток, найчастіші першими
function knownLogTags() {
  var n = {};
  Object.keys(cookLog).forEach(function (id) { logOf(id).forEach(function (e) { (e.tags || []).forEach(function (t) { n[t] = (n[t] || 0) + 1; }); }); });
  return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || a.localeCompare(b, 'uk'); });
}
// статус для меню: явний з картки рецепта сильніший, інакше виводиться з відміток
function effStatus(r) {
  if (r.status === 'улюблене' || r.status === 'не-сподобалось') return r.status;
  var log = logOf(r.id);
  if (!log.length) return r.status;
  var rated = log.filter(function (e) { return e.rating; });
  var avg = rated.length ? rated.reduce(function (s, e) { return s + e.rating; }, 0) / rated.length : null;
  var wins = log.filter(function (e) { return e.result === 'вдався'; }).length;
  if (avg != null ? avg < 2.5 : !wins) return 'не-сподобалось';
  if (avg != null && (avg >= 4.5 || (avg >= 4 && wins >= 2))) return 'улюблене';
  return 'приготовано';
}
function newDraft(result) {
  return { date: isoDate(new Date()), result: result || 'вдався', rating: null, tags: [], comment: '' };
}
var focusLog = false;
function openLogForm() {
  if (!current) return;
  if (!logDraft) logDraft = newDraft();
  focusLog = true;
  renderLog();
  var s = $('logSec'); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function logSectionHtml(r) {
  var log = logOf(r.id), d = logDraft, today = isoDate(new Date()), yest = addDays(today, -1);
  var total = 0, orphan = 0;
  Object.keys(cookLog).forEach(function (id) { total += cookLog[id].length; if (!BY_ID[id]) orphan += cookLog[id].length; });
  var form;
  if (!d) {
    form = '<div class="log-quick"><span>' + (log.length ? 'Приготувала ще раз?' : 'Приготувала? Відміть, як вийшло') + '</span>' +
      '<button type="button" class="log-btn" data-quick="вдався">👍 Вдався</button>' +
      '<button type="button" class="log-btn" data-quick="не вдався">👎 Не вдався</button></div>';
  } else {
    var tags = knownLogTags();
    d.tags.forEach(function (t) { if (tags.indexOf(t) === -1) tags.unshift(t); });
    var chip = function (attr, val, label, on) {
      return '<button type="button" class="chip" ' + attr + '="' + esc(val) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>';
    };
    form = '<div class="log-form">' +
      '<div class="seg" role="group" aria-label="Результат">' +
        '<button type="button" data-res="вдався" aria-pressed="' + (d.result === 'вдався') + '">👍 Вдався</button>' +
        '<button type="button" data-res="не вдався" aria-pressed="' + (d.result === 'не вдався') + '">👎 Не вдався</button></div>' +
      '<div class="log-row"><span class="log-lbl">Оцінка</span><div class="star-input" role="group" aria-label="Оцінка від 1 до 5">' +
        [1, 2, 3, 4, 5].map(function (i) {
          return '<button type="button" data-star="' + i + '" aria-pressed="' + (d.rating >= i) + '" aria-label="' + i + ' з 5">★</button>';
        }).join('') + '</div></div>' +
      '<div class="log-row"><span class="log-lbl">Коли</span>' +
        chip('data-date', today, 'Сьогодні', d.date === today) + chip('data-date', yest, 'Вчора', d.date === yest) +
        '<input type="date" id="logDate" aria-label="Інша дата" max="' + today + '" value="' + esc(d.date) + '"></div>' +
      '<div class="log-row"><span class="log-lbl">Теги</span>' +
        tags.slice(0, 10).map(function (t) { return chip('data-ltag', t, esc(t), d.tags.indexOf(t) !== -1); }).join('') +
        '<input class="tag-in" id="logTag" placeholder="+ свій тег" enterkeyhint="done" autocomplete="off"></div>' +
      '<textarea id="logComment" rows="2" placeholder="Коментар: що змінити наступного разу">' + esc(d.comment) + '</textarea>' +
      '<div class="log-save"><button type="button" class="primary" id="logSave">Зберегти</button>' +
        '<button type="button" class="link-btn" id="logCancel">Скасувати</button></div></div>';
  }
  var entries = log.map(function (e) {
    return '<li><div class="log-head"><span>' + fmtDate(e.date) + '</span>' +
      '<span class="log-res ' + (e.result === 'вдався' ? 'ok">вдався' : 'bad">не вдався') + '</span>' +
      (e.rating ? '<span class="stars" aria-label="оцінка ' + e.rating + ' з 5">' + '★'.repeat(e.rating) + '<span>' + '★'.repeat(5 - e.rating) + '</span></span>' : '') +
      '<button type="button" class="link-btn" data-logdel="' + esc(e.ts) + '" aria-label="Видалити відмітку">✕</button></div>' +
      ((e.tags || []).length ? '<div class="chips">' + e.tags.map(function (t) { return '<span class="badge">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      (e.comment ? '<p class="log-comment">' + esc(e.comment) + '</p>' : '') + '</li>';
  }).join('');
  return '<div class="section" id="logSec"><h4>Готувала' + (log.length ? ' · ' + log.length : '') + '</h4>' + form +
    (log.length ? '<ul class="log">' + entries + '</ul>' : '') +
    (total ? '<div class="log-export"><button type="button" class="link-btn" id="logExport">Експортувати відмітки</button>' +
      '<span class="meta">JSON усіх рецептів, ' + total + ' ' + plural(total, 'запис', 'записи', 'записів') + '</span>' +
      (orphan ? '<span class="meta"><span class="gone">' + orphan + ' — до видалених рецептів</span></span><button type="button" class="link-btn" id="logPrune">Прибрати їх</button>' : '') +
      '</div>' : '') +
    '</div>';
}
function renderLog() {
  var s = $('logSec'); if (!s || !current) return;
  var sig = focusSig();
  s.outerHTML = logSectionHtml(current);
  bindLog(); refocus(sig);
}
function bindLog() {
  var s = $('logSec'); if (!s) return;
  var r = current;
  s.onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var v;
    if ((v = b.getAttribute('data-quick'))) { logDraft = newDraft(v); renderLog(); return; }
    if ((v = b.getAttribute('data-res'))) { logDraft.result = v; renderLog(); return; }
    if ((v = b.getAttribute('data-star'))) { logDraft.rating = logDraft.rating === +v ? null : +v; renderLog(); return; }
    if ((v = b.getAttribute('data-date'))) { logDraft.date = v; renderLog(); return; }
    if ((v = b.getAttribute('data-ltag'))) {
      var i = logDraft.tags.indexOf(v);
      if (i === -1) logDraft.tags.push(v); else logDraft.tags.splice(i, 1);
      renderLog(); return;
    }
    if ((v = b.getAttribute('data-logdel'))) {
      if (!confirm('Видалити цю відмітку?')) return;
      cookLog[r.id] = (cookLog[r.id] || []).filter(function (x) { return String(x.ts) !== v; });
      if (!cookLog[r.id].length) delete cookLog[r.id];
      saveLog(); renderLog(); return;
    }
    if (b.id === 'logCancel') { logDraft = null; renderLog(); return; }
    if (b.id === 'logSave') {
      addPendingTag();
      (cookLog[r.id] = cookLog[r.id] || []).push({
        ts: Date.now(), date: logDraft.date || isoDate(new Date()), result: logDraft.result,
        rating: logDraft.rating, tags: logDraft.tags.slice(), comment: logDraft.comment.trim()
      });
      logDraft = null; saveLog(); renderLog(); return;
    }
    if (b.id === 'logExport') exportLog(b);
    if (b.id === 'logPrune') {
      if (!confirm('Прибрати відмітки рецептів, яких уже немає в книзі?')) return;
      Object.keys(cookLog).forEach(function (id) { if (!BY_ID[id]) delete cookLog[id]; });
      saveLog(); renderLog();
    }
  };
  var addPendingTag = function () {
    var inp = $('logTag'); if (!inp || !logDraft) return;
    inp.value.split(',').map(function (t) { return t.trim().toLowerCase().replace(/\s+/g, '-'); }).filter(Boolean).forEach(function (t) {
      if (logDraft.tags.indexOf(t) === -1) logDraft.tags.push(t);
    });
    inp.value = '';
  };
  var f0 = s.querySelector('[data-res][aria-pressed="true"]');
  if (focusLog && f0) { f0.focus({ preventScroll: true }); focusLog = false; }
  if ($('logComment')) $('logComment').oninput = function () { logDraft.comment = this.value; };
  if ($('logDate')) $('logDate').onchange = function () { if (this.value) { logDraft.date = this.value; renderLog(); } };
  if ($('logTag')) $('logTag').onkeydown = function (e) {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addPendingTag(); renderLog(); var t = $('logTag'); if (t) t.focus(); }
  };
}
function exportLog(btn) {
  var out = [];
  Object.keys(cookLog).forEach(function (id) {
    (cookLog[id] || []).forEach(function (e) {
      out.push({ id: id, date: e.date, result: e.result, rating: e.rating == null ? null : e.rating, tags: e.tags || [], comment: e.comment || '' });
    });
  });
  out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  copyText(JSON.stringify(out, null, 2), btn, 'Скопійовано ✓', 'Відмітки «готувала», JSON');
}
