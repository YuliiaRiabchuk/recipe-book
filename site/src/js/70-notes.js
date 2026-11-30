/* ---------- мої нотатки: зберігаються в notes/<id>.md через GitHub API ---------- */
// Токен (fine-grained, Contents: read/write лише на recipe-book) живе тільки в цьому браузері.
// Після коміту GitHub Action перезбирає сторінку; доки нова версія не опублікована, показуємо збережений текст із notesPending.
var GH = { owner: 'YuliiaRiabchuk', repo: 'recipe-book', branch: 'main' };
var GH_API = 'https://api.github.com/repos/' + GH.owner + '/' + GH.repo;
// шаблон fine-grained токена: GitHub підставляє назву, власника й право Contents: write; репозиторій обирають вручну
var GH_TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?' + [
  'name=' + encodeURIComponent('Книга рецептів: нотатки'),
  'description=' + encodeURIComponent('Збереження «Моїх нотаток» зі сторінки книги в репозиторій recipe-book'),
  'target_name=' + GH.owner, 'contents=write'
].join('&');
var notesUi = { editing: false, connecting: false, busy: false, msg: '', err: false };
var notesPending = {};
try { notesPending = JSON.parse(store('notesPending') || '{}') || {}; } catch (e) { notesPending = {}; }

function ghToken() { return store('ghToken') || ''; }
function notesOf(r) {
  // { text, base }: текст, збережений із цього пристрою, і нотатка в книзі на той момент. Книга оновилась
  // (текст збігся або нотатку змінили деінде) — показуємо книгу. Старий формат — просто рядок.
  var p = notesPending[r.id], pub = (r.notes || '').trim();
  if (p == null) return r.notes || '';
  var text = typeof p === 'string' ? p : String(p.text || ''), base = typeof p === 'string' ? null : p.base;
  if (text.trim() === pub || (base != null && base !== pub)) { delete notesPending[r.id]; store('notesPending', JSON.stringify(notesPending)); return r.notes || ''; }
  return text;
}
function utf8ToB64(text) {
  var bytes = new TextEncoder().encode(text), bin = '';
  for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function ghFetch(path, opts) {
  opts = opts || {};
  opts.headers = { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + ghToken(), 'X-GitHub-Api-Version': '2022-11-28' };
  if (opts.body) opts.headers['Content-Type'] = 'application/json';
  return fetch(GH_API + path, opts).then(function (res) {
    return res.json().catch(function () { return {}; }).then(function (data) { return { status: res.status, ok: res.ok, data: data }; });
  });
}
function ghError(res) {
  if (res.status === 401) return 'Токен не підходить або прострочений. Відключи GitHub і підключи новий.';
  if (res.status === 403 || res.status === 404) return 'У токена немає доступу на запис до recipe-book (Contents: Read and write).';
  if (res.status === 409) return 'Файл змінився паралельно. Спробуй зберегти ще раз.';
  return 'GitHub відповів ' + res.status + (res.data && res.data.message ? ': ' + res.data.message : '');
}
// нотатка рецепта — окремий файл notes/<id>.md: сторінка записує його цілком, порожня нотатка видаляє файл
function saveNotes(r, text) {
  var path = '/contents/notes/' + encodeURIComponent(r.id) + '.md';
  var body = text.replace(/\r\n/g, '\n').trim();
  var attempt = function (left) {
    return ghFetch(path + '?ref=' + GH.branch).then(function (got) {
      if (!got.ok && got.status !== 404) throw new Error(ghError(got));
      var sha = got.ok ? got.data.sha : null;
      if (!body && !sha) return;
      var req = { message: 'Нотатка: ' + r.title, branch: GH.branch };
      if (sha) req.sha = sha;
      if (body) req.content = utf8ToB64(body + '\n');
      return ghFetch(path, { method: body ? 'PUT' : 'DELETE', body: JSON.stringify(req) }).then(function (put) {
        // 409 і 422: файл змінився або зʼявився між читанням і записом
        if ((put.status === 409 || put.status === 422) && left > 0) return attempt(left - 1);
        if (!put.ok) throw new Error(ghError(put));
      });
    });
  };
  return attempt(1);
}
function connectGitHub(token) {
  store('ghToken', token);
  return ghFetch('').then(function (res) {
    if (!res.ok || !res.data.permissions || !res.data.permissions.push) {
      var msg = res.ok ? 'Токен бачить репозиторій, але не має права запису. Дай йому Contents: Read and write.'
        : res.status === 401 ? 'GitHub не прийняв токен. Перевір, що скопіювала його повністю, і встав ще раз.' : ghError(res);
      try { localStorage.removeItem('ghToken'); } catch (e) {}
      throw new Error(msg);
    }
  });
}

function notesSectionHtml(r) {
  var text = notesOf(r), pending = notesPending[r.id] != null, u = notesUi, body;
  if (u.connecting) {
    body = '<div class="notes-edit">' +
      '<p class="meta">Щоб нотатки зберігалися в книзі й були на всіх пристроях, підключи GitHub один раз на цьому пристрої:</p>' +
      '<ol class="gh-steps"><li>Відкрий <a href="' + GH_TOKEN_URL + '" target="_blank" rel="noopener">створення токена</a>: назва й право <b>Contents: Read and write</b> уже заповнені.</li>' +
      '<li>Repository access → Only select repositories → <b>recipe-book</b>. За бажанням зміни термін дії (за замовчуванням 30 днів).</li>' +
      '<li>Натисни <b>Generate token</b>, скопіюй токен і встав його сюди.</li></ol>' +
      '<input type="password" id="ghTokenIn" placeholder="github_pat_…" autocomplete="off" spellcheck="false">' +
      '<p class="meta">Токен зберігається лише в цьому браузері. Не підключай GitHub на чужому пристрої.</p>' +
      '<div class="log-save"><button type="button" class="primary" id="ghConnect"' + (u.busy ? ' disabled' : '') + '>' + (u.busy ? 'Перевіряю…' : 'Підключити') + '</button>' +
      '<button type="button" class="link-btn" id="notesCancel">Скасувати</button></div></div>';
  } else if (u.editing) {
    body = '<div class="notes-edit"><textarea id="notesText" rows="6" placeholder="Що змінила, що вийшло, що спробувати наступного разу">' + esc(text) + '</textarea>' +
      '<div class="log-save"><button type="button" class="primary" id="notesSave"' + (u.busy ? ' disabled' : '') + '>' + (u.busy ? 'Зберігаю…' : 'Зберегти') + '</button>' +
      '<button type="button" class="link-btn" id="notesCancel">Скасувати</button></div></div>';
  } else {
    body = (text ? '<div class="notes">' + esc(text) + '</div>' : '<p class="meta">Поки порожньо.</p>') +
      '<div class="log-save"><button type="button" class="log-btn" id="notesEdit">' + (text ? '✎ Редагувати' : '✎ Додати нотатку') + '</button>' +
      (ghToken() ? '<button type="button" class="link-btn" id="ghDisconnect">Відключити GitHub</button>' : '') + '</div>';
  }
  var status = u.msg ? '<p class="meta notes-msg' + (u.err ? ' err' : '') + '" role="status">' + esc(u.msg) + '</p>'
    : pending && !u.editing ? '<p class="meta notes-msg" role="status">Збережено в GitHub. На сайті для інших пристроїв зʼявиться за 1–2 хвилини.</p>' : '';
  return '<div class="section" id="notesSec"><h4>Мої нотатки</h4>' + body + status + '</div>';
}
function renderNotes() {
  var s = $('notesSec'); if (!s || !current) return;
  s.outerHTML = notesSectionHtml(current);
  bindNotes();
}
function bindNotes() {
  var s = $('notesSec'); if (!s) return;
  var r = current;
  if (notesUi.editing && $('notesText') && !notesUi.busy) { var ta = $('notesText'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  s.onclick = function (e) {
    var b = e.target.closest('button'); if (!b || notesUi.busy) return;
    if (b.id === 'notesEdit') {
      notesUi.msg = ''; notesUi.err = false;
      if (ghToken()) notesUi.editing = true; else notesUi.connecting = true;
      renderNotes(); return;
    }
    if (b.id === 'notesCancel') { notesUi.editing = notesUi.connecting = false; notesUi.msg = ''; renderNotes(); return; }
    if (b.id === 'ghDisconnect') {
      if (!confirm('Відключити GitHub на цьому пристрої? Нотатки в книзі лишаться.')) return;
      try { localStorage.removeItem('ghToken'); } catch (err) {}
      notesUi.msg = 'GitHub відключено на цьому пристрої.'; notesUi.err = false; renderNotes(); return;
    }
    if (b.id === 'ghConnect') {
      var tok = ($('ghTokenIn').value || '').trim(); if (!tok) return;
      notesUi.busy = true; notesUi.msg = ''; renderNotes();
      connectGitHub(tok).then(function () {
        notesUi.busy = false; notesUi.connecting = false; notesUi.editing = true; notesUi.msg = ''; renderNotes();
      }, function (err) {
        notesUi.busy = false; notesUi.msg = err.message; notesUi.err = true; renderNotes();
      });
      return;
    }
    if (b.id === 'notesSave') {
      var text = $('notesText').value;
      notesUi.busy = true; notesUi.msg = ''; renderNotes();
      $('notesText').value = text;
      saveNotes(r, text).then(function () {
        notesPending[r.id] = { text: text.trim(), base: (r.notes || '').trim() }; store('notesPending', JSON.stringify(notesPending));
        notesUi.busy = false; notesUi.editing = false; notesUi.msg = ''; renderNotes();
      }, function (err) {
        notesUi.busy = false; notesUi.msg = err.message || 'Не вдалося зберегти. Перевір інтернет.'; notesUi.err = true;
        renderNotes(); $('notesText').value = text;
      });
    }
  };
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
