/* ---------- фільтри ---------- */
function fillSelect(el, values, allLabel) {
  el.innerHTML = '<option value="">' + allLabel + '</option>' + values.map(function (v) {
    var n = RECIPES.filter(function (r) { return r.category === v || r.status === v; }).length;
    return '<option value="' + esc(v) + '">' + esc(v) + ' (' + n + ')</option>';
  }).join('');
}
fillSelect($('fCategory'), CATEGORIES.filter(function (c) { return RECIPES.some(function (r) { return r.category === c; }); }), 'Категорія: усі');
fillSelect($('fStatus'), STATUSES, 'Статус: усі');

var allTags = {};
RECIPES.forEach(function (r) { (r.tags || []).forEach(function (t) { allTags[t] = (allTags[t] || 0) + 1; }); });
$('fTags').innerHTML = Object.keys(allTags).sort().map(function (t) {
  return '<button type="button" class="chip" aria-pressed="false" data-tag="' + esc(t) + '">' + esc(TAG_LABEL[t] || t) + '</button>';
}).join('');
$('fTags').addEventListener('click', function (e) {
  var b = e.target.closest('.chip'); if (!b) return;
  var t = b.getAttribute('data-tag'), i = state.tags.indexOf(t);
  if (i === -1) state.tags.push(t); else state.tags.splice(i, 1);
  b.setAttribute('aria-pressed', i === -1 ? 'true' : 'false');
  render();
});

[['fCategory', 'category'], ['fStatus', 'status'], ['fTime', 'time'], ['fKmin', 'kmin'], ['fKmax', 'kmax']].forEach(function (p) {
  $(p[0]).addEventListener('input', function () { state[p[1]] = this.value; render(); });
});
$('q').addEventListener('input', function () { state.q = this.value; render(); });
$('filterBtn').addEventListener('click', function () {
  var open = $('filters').classList.toggle('open');
  this.setAttribute('aria-pressed', open ? 'true' : 'false');
  this.setAttribute('aria-expanded', open ? 'true' : 'false');
});
$('fridgeBtn').addEventListener('click', function () {
  state.fridge = !state.fridge;
  this.setAttribute('aria-pressed', state.fridge ? 'true' : 'false');
  $('q').placeholder = state.fridge ? 'Що є: яйця, сир, борошно' : 'Пошук за назвою або інгредієнтом';
  $('hint').hidden = !state.fridge;
  $('q').focus();
  render();
});
$('resetBtn').addEventListener('click', function () {
  state.category = state.status = state.time = state.kmin = state.kmax = ''; state.tags = [];
  ['fCategory', 'fStatus', 'fTime', 'fKmin', 'fKmax'].forEach(function (id) { $(id).value = ''; });
  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (c) { c.setAttribute('aria-pressed', 'false'); });
  render();
});

function passesFilters(r) {
  if (state.category && r.category !== state.category) return false;
  if (state.status && r.status !== state.status) return false;
  if (state.time && totalTime(r) > +state.time) return false;
  var k = r.nutrition_per_serving && r.nutrition_per_serving.kcal;
  if ((state.kmin !== '' || state.kmax !== '') && k == null) return false;
  if (state.kmin !== '' && k < +state.kmin) return false;
  if (state.kmax !== '' && k > +state.kmax) return false;
  for (var i = 0; i < state.tags.length; i++) if ((r.tags || []).indexOf(state.tags[i]) === -1) return false;
  return true;
}

function fridgeScore(r, have) {
  var main = (r.ingredients || []).filter(function (i) { return i.qty != null && !i.home; });
  if (!main.length) main = r.ingredients || [];
  var got = [], miss = [];
  main.forEach(function (ing) {
    (have.some(function (h) { return PRODUCT_OF[h] === productOf(ing) || ingMatches(h, ing.name, true); }) ? got : miss).push(ing.name);
  });
  return { got: got, miss: miss, ratio: main.length ? got.length / main.length : 0 };
}
