/* ---------- сховище й дати ---------- */
// зламаний або старий формат: прибирається тільки цей ключ, решта даних лишається
function loadKey(key, def, valid) {
  var raw = store(key);
  if (raw == null) return def;
  try { var v = JSON.parse(raw); if (valid(v)) return v; } catch (e) {}
  dropKey(key);
  return def;
}
function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function clampInt(v, lo, hi, def) { if (v === '' || v == null) return def; v = Math.round(+v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; }
var ISO_RE = /^\d{4}-\d\d-\d\d$/;
// запасний варіант, коли буфер обміну недоступний: текст у панелі, виділити й скопіювати вручну
function showCopyPanel(text, title) {
  var p = $('copyPanel'), prev = document.activeElement;
  if (!p) {
    p = document.createElement('div'); p.id = 'copyPanel'; p.className = 'copy-panel';
    p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true');
    document.body.appendChild(p);
  }
  p.setAttribute('aria-label', title);
  p.innerHTML = '<div class="copy-box"><h3>' + esc(title) + '</h3><p class="meta">Буфер обміну недоступний. Виділи текст і скопіюй вручну.</p>' +
    '<textarea readonly rows="10" aria-label="' + esc(title) + '"></textarea>' +
    '<div class="log-save"><button type="button" class="primary" id="copySel">Виділити все</button><button type="button" class="link-btn" id="copyClose">Закрити</button></div></div>';
  var ta = p.querySelector('textarea');
  ta.value = text; p.hidden = false;
  var close = function () { p.hidden = true; if (prev && document.contains(prev)) prev.focus(); };
  $('copyClose').onclick = close;
  p.onclick = function (e) { if (e.target === p) close(); };
  $('copySel').onclick = function () {
    ta.focus(); ta.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    if (ok) this.textContent = 'Скопійовано ✓';
  };
  p.onkeydown = function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  ta.focus(); ta.select();
}
function pad(n) { return (n < 10 ? '0' : '') + n; }
function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function addDays(iso, n) { var p = iso.split('-'); return isoDate(new Date(+p[0], p[1] - 1, +p[2] + n)); }
function fmtDate(iso) { var p = String(iso).split('-'); return p.length === 3 ? p[2] + '.' + p[1] + '.' + p[0] : esc(iso); }
var MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
function copyText(text, btn, okLabel, title) {
  var old = btn.textContent;
  var done = function () { btn.textContent = okLabel; setTimeout(function () { btn.textContent = old; }, 1600); };
  var manual = function () { showCopyPanel(text, title || 'Скопіюй вручну'); };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, manual);
    else manual();
  } catch (e) { manual(); }
}
