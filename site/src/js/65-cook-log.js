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
