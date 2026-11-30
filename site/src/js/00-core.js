var RECIPES = [];
try { RECIPES = JSON.parse(document.getElementById('recipes-data').textContent || '[]'); } catch (e) {}
var IS_LOCAL = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
var GUIDES = [];
try { GUIDES = JSON.parse((document.getElementById('guides-data') || {}).textContent || '[]'); } catch (e) {}

// схема книги (категорії, підрозділи, статуси, одиниці) — scripts/schema.json, її вставляє build.py; на сторінці копії немає
var SCHEMA = {};
try { SCHEMA = JSON.parse(document.getElementById('schema-data').textContent || '{}'); } catch (e) {}
var CATEGORIES = SCHEMA.categories || [], SUBCATEGORIES = SCHEMA.subcategories || {}, STATUSES = SCHEMA.statuses || [];
var CATEGORY_HINTS ={ 'основи': 'Тісто, креми й топінги: готуються окремо і йдуть в інші страви', 'заготовки': 'Консервація й маринади на запас' };
// тег «хелзі» — рецепти, адаптовані дієтологом під корисне харчування; на сторінці це позначка Healthy
var TAG_LABEL = { 'хелзі': '🌿 Healthy' };
// КБЖУ на 100 г: повний розрахунок USDA; інакше дані автора книги з «Порад» (на порцію → на 100 г через вагу страви); інакше неповний розрахунок
// КБЖВ на 100 г (nutrition_shown: розрахунок USDA, дані автора або неповний розрахунок) і дані автора книги рахує build.py
function authorNut(r) { return r.author_nutrition || null; }
function nut100(r) { return r.nutrition_shown || null; }
function nutCardHtml(r) {
  var n = nut100(r); if (!n) return '';
  var mark = n.src === 'author-est' ? '≈ ' : '', star = n.src === 'partial' ? '*' : '';
  var f = function (v) { return v == null ? '—' : fmtNum(v); };
  return '<div class="meta nut-line" title="' + (n.src === 'calc' ? 'пораховано за USDA' : n.src === 'partial' ? 'пораховано не все' : 'за даними автора книги') + '">' +
    mark + Math.round(n.kcal) + star + ' ккал/100 г<span>·</span>Б ' + f(n.protein) + '<span>·</span>Ж ' + f(n.fat) + '<span>·</span>В ' + f(n.carbs) + '</div>';
}
function healthyBadge(r) { return (r.tags || []).indexOf('хелзі') !== -1 ? '<span class="badge healthy">🌿 Healthy</span>' : ''; }
var SOURCE_LABEL = { book: 'Книга', pdf: 'PDF', video: 'Відео', link: 'Сайт', telegram: 'Telegram', own: 'Свій рецепт' };

var state = { q: '', category: '', status: '', time: '', kmin: '', kmax: '', tags: [], fridge: false };
var $ = function (id) { return document.getElementById(id); };

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function norm(s) { return String(s || '').toLowerCase().replace(/[’‘'`ʹ′]/g, 'ʼ').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
function stem(w) { w = norm(w); return w.length > 5 ? w.slice(0, w.length - 2) : w.slice(0, Math.max(3, w.length - 1)); }
// loose — режим «холодильник»: «яйця курячі» в мене підходять до «яйце» в рецепті; у пошуку лише назва інгредієнта містить запит
function ingMatches(have, ingName, loose) {
  var a = norm(have), b = norm(ingName);
  if (!a || !b) return false;
  return b.indexOf(stem(a)) !== -1 || (!!loose && a.indexOf(stem(b)) !== -1);
}
// продукт інгредієнта (канонічна назва) призначає build.py за data/products.json; PRODUCT_OF — той самий словник «назва → продукт»
// для тексту, який вводить людина: пошук, «холодильник», додане вручну в покупки
function productOf(i) { return i.product || norm(i.name); }
var PRODUCT_OF = {};
try { PRODUCT_OF = JSON.parse(document.getElementById('products-data').textContent || '{}'); } catch (e) {}
RECIPES.forEach(function (r) { (r.ingredients || []).forEach(function (i) { var p = productOf(i); PRODUCT_OF[norm(i.name)] = p; PRODUCT_OF[p] = p; }); });
function productKey(name) { var n = norm(name); return PRODUCT_OF[n] || n; }
function totalTime(r) { return (r.time && (r.time.prep || 0) + (r.time.cook || 0)) || 0; }
// 0,25 ч.л. не стає «0», 12000 г — «12 000», NaN і нескінченність не показуються
function fmtNum(n) {
  if (n == null || typeof n !== 'number' || !isFinite(n)) return '';
  var a = Math.abs(n), v = a >= 10 ? Math.round(n) : a >= 1 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
  if (v === 0 && n !== 0) return '<0,01';
  return v.toLocaleString('uk-UA', { maximumFractionDigits: 2 });
}
function fmtTime(min) {
  if (!min) return '';
  if (min < 60) return min + ' хв';
  var h = Math.floor(min / 60), m = min % 60;
  return h + ' год' + (m ? ' ' + m + ' хв' : '');
}
function plural(n, one, few, many) {
  var m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
