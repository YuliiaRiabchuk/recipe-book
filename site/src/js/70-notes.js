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
var notesPending = loadKey('notesPending', {}, isObj);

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
      dropKey('ghToken');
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
      dropKey('ghToken');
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
