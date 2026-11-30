// «Назад» веде по історії лише всередині книги; відкрили посиланням ззовні — на головну, а не на чужий сайт
// trail — шлях усередині книги: «Назад» іде по історії, доки є куди, інакше на головну, а не на чужий сайт
var trail = [location.hash], lastFocus = null, lastFocusId = null;
function goBack() { if (trail.length > 1) history.back(); else location.hash = ''; }
function focusSig() {
  var el = document.activeElement;
  if (!el || !$('sheet').contains(el)) return null;
  if (el.id) return '#' + CSS.escape(el.id);
  var cell = el.closest('li[data-cell]'), pre = cell ? 'li[data-cell="' + cell.getAttribute('data-cell') + '"] ' : '';
  var a = [].filter.call(el.attributes, function (x) { return x.name.indexOf('data-') === 0; })[0];
  return a ? pre + el.tagName.toLowerCase() + '[' + a.name + '="' + CSS.escape(a.value) + '"]' : null;
}
function refocus(sig) {
  if (!sig) return;
  var el = $('sheet').querySelector(sig);
  if (el && !el.disabled) el.focus({ preventScroll: true });
}
var LABELS = { menu: 'Меню на тиждень', cart: 'Кошик' };
function openSheet(label) {
  var s = $('sheet');
  if (!s.classList.contains('open')) {
    lastFocus = document.activeElement;
    // після перемальовування списку фокус шукається за атрибутом: відкриття, швидкий перегляд чи кошик
    lastFocusId = null;
    if (lastFocus && lastFocus.getAttribute) ['data-id', 'data-qv', 'data-cart'].some(function (a) {
      var v = lastFocus.getAttribute(a);
      if (v) lastFocusId = '#grid [' + a + '="' + CSS.escape(v) + '"]';
      return !!v;
    });
  }
  s.setAttribute('aria-label', label);
  s.classList.add('open'); s.scrollTop = 0;
  document.body.style.overflow = 'hidden';
  document.querySelector('header.top').inert = true; document.querySelector('main').inert = true;
  var b = $('backBtn'); if (b) b.focus({ preventScroll: true });
}
function closeSheet() {
  var s = $('sheet'); if (!s.classList.contains('open')) return;
  s.classList.remove('open'); document.body.style.overflow = '';
  document.querySelector('header.top').inert = false; document.querySelector('main').inert = false;
  var el = lastFocusId ? document.querySelector(lastFocusId) : lastFocus;
  if (el && document.contains(el)) el.focus({ preventScroll: true });
  lastFocus = lastFocusId = null;
}
function route() {
  var id = decodeURIComponent(location.hash.slice(1));
  var tab = id === 'menu' || id === 'cart' ? id : '';
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
    if (t.getAttribute('data-tab') === tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  if (id === 'menu' || id === 'cart') {
    closeCook(); current = null;
    if (id === 'menu') renderMenu(); else renderCart();
    openSheet(LABELS[id]);
    return;
  }
  if (id.indexOf('g/') === 0 && GUIDE_BY_ID[id.slice(2)]) {
    closeCook(); current = null;
    renderGuide(GUIDE_BY_ID[id.slice(2)]);
    openSheet(GUIDE_BY_ID[id.slice(2)].title);
    return;
  }
  var r = BY_ID[id];
  if (r) {
    if (!current || current.id !== r.id) { current = r; servings = baseServ(r); formD = r.form_cm > 0 ? r.form_cm : null; logDraft = null; gotIngs = {}; notesUi = { editing: false, connecting: false, busy: false, msg: '', err: false }; }
    closeCook();
    renderSheet();
    openSheet(r.title);
  } else {
    closeCook();
    current = null;
    if (cartDirty) { cartDirty = false; render(); }  // бейджі «у кошику» на картках
    closeSheet();
  }
}
window.addEventListener('hashchange', function () {
  if (trail.length > 1 && trail[trail.length - 2] === location.hash) trail.pop(); else trail.push(location.hash);
  route();
});
