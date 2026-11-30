/* ---------- тема ---------- */
// сховище може бути вимкнене (приватний режим) або повне: сторінка працює, зміни живуть до закриття вкладки
var storageOk = (function () { try { localStorage.setItem('__probe', '1'); localStorage.removeItem('__probe'); return true; } catch (e) { return false; } })();
var storeWarned = false;
function store(key, val) {
  try {
    if (val === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, val);
  } catch (e) {
    if (val !== undefined && storageOk && !storeWarned) {
      storeWarned = true;
      toast('Не вдалося зберегти: сховище браузера переповнене. Зміни діють, доки сторінка відкрита.');
    }
    return null;
  }
}
function dropKey(key) { try { localStorage.removeItem(key); } catch (e) {} }
function toast(msg) {
  var t = $('toast');
  if (!t) {
    t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.innerHTML = '<span>' + esc(msg) + '</span><button type="button" class="link-btn" aria-label="Закрити повідомлення">✕</button>';
  t.hidden = false;
  t.querySelector('button').onclick = function () { t.hidden = true; };
  clearTimeout(toast.timer); toast.timer = setTimeout(function () { t.hidden = true; }, 9000);
}
function applyTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  else document.documentElement.removeAttribute('data-theme');
}
applyTheme(store('theme'));
$('themeBtn').addEventListener('click', function () {
  var dark = document.documentElement.getAttribute('data-theme') === 'dark' ||
    (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
  var next = dark ? 'light' : 'dark';
  applyTheme(next); store('theme', next);
});
