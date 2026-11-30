/* ---------- підбір меню: чиста логіка, без DOM і без сховища ----------
   Правила з CLAUDE.md «Меню на тиждень» зібрані тут. Читає лише: RECIPES і BY_ID (книга), menu.goal, menu.people, menu.start
   (ціль, скільки людей, дата початку), effStatus(r) (статус рецепта з відміток). Нічого не зберігає й не малює.
     planWeek(cells)            → { cells, short }: новий тиждень; закріплені страви лишаються на місцях
     planCell(cells, d, m, used) → клітинка для одного прийому їжі під решту страв дня або null
     fitsSlot(r, d, m)          → чи підходить рецепт на день d, прийом m (0 сніданок, 1 обід, 2 вечеря)
   Випадковість — planRandom: звичайна або з зерном із адреси (?seed=42), тоді той самий тиждень підбирається щоразу. */
var planRandom = (function () {
  var m = /[?&]seed=(\d+)/.exec(location.search);
  if (!m) return Math.random;
  var a = +m[1] >>> 0;  // mulberry32
  return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
})();

var MEAL_CATS = [['сніданки'], ['супи', 'основні', 'салати'], ['основні', 'салати']];

// частка денних калорій на прийом їжі (SPEC.md, етап 2): сніданок ~30 %, обід ~40 %, вечеря ~30 %
var MEAL_SHARE = [0.3, 0.4, 0.3];

var WEEKEND_MAX = 90;  // хв у вихідні

var PLAN_SKIP_TAGS = ['святкове', 'на-вихідні', 'великдень'];

var PORTION_MIN = 0.75, PORTION_MAX = 1.5;

var WEEKDAY_MAX = 40;  // хв у будні; рецепти без указаного часу вважаються такими, що вкладаються

function isTry(r) { return effStatus(r) === 'спробувати'; }

// прості щоденні страви з повним КБЖВ: без святкових, багатоетапних і «не сподобалось», у будні до 40 хв, у вихідні до 90
// вечеря за книгою «Корисні та смачні вечері»: білок + овочі, легкий гарнір лише за потреби — вуглеводи до 40 % калорій страви
var DINNER_BOOK = 'Корисні та смачні вечері';

var DINNER_SKIP_CATS = ['десерти', 'випічка', 'напої', 'основи', 'соуси', 'заготовки'];

function isDinnerBook(r) { return ((r.source && r.source.name) || '').indexOf(DINNER_BOOK) === 0; }

// сніданки так само — передусім з книги «Корисні і смачні сніданки дієтолога»
var BREAKFAST_BOOK = 'Корисні і смачні сніданки дієтолога';

function isBreakfastBook(r) { return ((r.source && r.source.name) || '').indexOf(BREAKFAST_BOOK) === 0; }

function lightDinner(r) {
  var n = r.nutrition_per_serving;
  return n.carbs * 4 <= n.kcal * 0.4 && n.protein >= 18;
}

function fitsSlot(r, d, m) {
  var n = r.nutrition_per_serving;
  var cat = m === 2 ? (MEAL_CATS[2].indexOf(r.category) !== -1 || isDinnerBook(r)) && DINNER_SKIP_CATS.indexOf(r.category) === -1
    : MEAL_CATS[m].indexOf(r.category) !== -1;
  return cat && effStatus(r) !== 'не-сподобалось' &&
    totalTime(r) <= (wdOf(d) >= 5 ? WEEKEND_MAX : WEEKDAY_MAX) &&
    !(r.tags || []).some(function (x) { return PLAN_SKIP_TAGS.indexOf(x) !== -1; }) && !r.stages &&
    r.nutrition_status === 'повний' && n && n.kcal > 80 && typeof n.protein === 'number' &&
    (m !== 2 || lightDinner(r));
}

// КБЖВ однієї людини за страву з урахуванням порції
function cellNut(c) {
  var r = c && BY_ID[c.id], n = r && r.nutrition_per_serving;
  if (!n || typeof n.kcal !== 'number') return null;
  var p = c.portion || 1;
  return { kcal: n.kcal * p, protein: (n.protein || 0) * p, fat: (n.fat || 0) * p, carbs: (n.carbs || 0) * p, part: r.nutrition_status !== 'повний' };
}

function portionFor(r, m) {
  var want = menu.goal.kcal * MEAL_SHARE[m], k = r.nutrition_per_serving.kcal;
  return Math.min(PORTION_MAX, Math.max(PORTION_MIN, Math.round(want / k * 4) / 4));
}

function isFish(r) { return (r.tags || []).indexOf('з-рибою') !== -1; }

// оцінка дня: відхилення від цілі (менше — краще); білок не нижче цілі й рівномірно, жир не вище, без солодкого щодня
function dayScore(cells, fishNeed) {
  var g = menu.goal, T = { kcal: 0, protein: 0, fat: 0, carbs: 0 }, s = 0;
  cells.forEach(function (c) {
    var n = cellNut(c); if (!n) return;
    T.kcal += n.kcal; T.protein += n.protein; T.fat += n.fat; T.carbs += n.carbs;
    // білок від 25 г у кожному прийомі (тренування 2–3 рази на тиждень); ситість: менше ккал на 100 г — більший обʼєм за ті самі калорії
    if (n.protein < 25) s += 0.15 + (25 - n.protein) / 100;
    var ed = BY_ID[c.id].nutrition_per_100g && BY_ID[c.id].nutrition_per_100g.kcal;
    if (ed) s += Math.max(-0.08, Math.min(0.3, (ed - 140) / 400));
    var r = BY_ID[c.id];
    if ((r.tags || []).indexOf('хелзі') !== -1) s -= 0.03;
    if (effStatus(r) === 'улюблене') s -= 0.08; else if (effStatus(r) === 'приготовано') s -= 0.04;
    if (fishNeed && isFish(r)) s -= 0.1;
  });
  s += 3 * Math.abs(T.kcal - g.kcal) / g.kcal;
  if (g.protein) s += 2 * Math.max(0, g.protein - T.protein) / g.protein + 0.5 * Math.max(0, T.protein - g.protein * 1.3) / g.protein;
  if (g.fat) s += 1.5 * Math.max(0, T.fat - g.fat) / g.fat + 0.5 * Math.max(0, g.fat * 0.7 - T.fat) / g.fat;
  if (g.carbs) s += Math.abs(T.carbs - g.carbs) / g.carbs;
  return s;
}

function slotPool(d, m, used) {
  var pool = RECIPES.filter(function (r) { return used.indexOf(r.id) === -1 && fitsSlot(r, d, m); });
  // сніданки й вечері — передусім з книг дієтолога; решта страв, лише коли з книги вже майже все використано
  if (m === 2) { var book = pool.filter(isDinnerBook); if (book.length >= 5) return book; }
  if (m === 0) { var bb = pool.filter(isBreakfastBook); if (bb.length >= 5) return bb; }
  return pool;
}

function makeCell(r, m, pinned) {
  var pt = portionFor(r, m);
  return { id: r.id, portion: pt, servings: Math.max(1, Math.round(menu.people * pt)), pinned: !!pinned };
}

// день: кілька сотень випадкових комбінацій з пулів, береться найближча до цілі
function bestDay(d, fixed, used, fishNeed) {
  var pools = [0, 1, 2].map(function (m) { return fixed[m] ? null : slotPool(d, m, used); });
  var best = null, bestS = Infinity;
  for (var k = 0; k < 400; k++) {
    var cells = [], ids = [];
    for (var m = 0; m < 3; m++) {
      if (fixed[m]) { cells.push(fixed[m]); continue; }
      var pool = pools[m].filter(function (r) { return ids.indexOf(r.id) === -1; });
      if (!pool.length) { cells.push(null); continue; }
      var r = randomOf(pool); ids.push(r.id); cells.push(makeCell(r, m, false));
    }
    var sc = dayScore(cells.filter(Boolean), fishNeed) + cells.filter(function (c) { return !c; }).length * 5;
    if (sc < bestS) { bestS = sc; best = cells; }
  }
  return best || [null, null, null];
}

function randomOf(list) { return list[Math.floor(planRandom() * list.length)]; }

function shuffle(a) {
  for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(planRandom() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

// тиждень: будні першими, бо їм потрібні короткі рецепти; риба 2–3 рази на тиждень
function planWeek(cells) {
  var used = [], fish = 0, short = 0;
  cells.forEach(function (day) { day.forEach(function (c) { if (c && c.pinned && BY_ID[c.id]) { used.push(c.id); if (isFish(BY_ID[c.id])) fish++; } }); });
  var week = cells.map(function (day, d) {
    var fixed = day.map(function (c) { return c && c.pinned && BY_ID[c.id] ? c : null; });
    var best = bestDay(d, fixed, used, fish < 3);
    best.forEach(function (c, m) {
      if (!c) { short++; return; }
      if (!fixed[m]) { used.push(c.id); if (isFish(BY_ID[c.id])) fish++; }
    });
    return best;
  });
  return { cells: week, short: short };
}
// заміна однієї страви: найкраща під ціль разом з іншими двома стравами дня
function planCell(cells, d, m, used) {
  var pool = slotPool(d, m, used);
  if (!pool.length) return null;
  var others = cells[d].map(function (x, i) { return i === m ? null : x; }).filter(function (x) { return x && BY_ID[x.id]; });
  return shuffle(pool.slice()).slice(0, 60).map(function (r) {
    var cell = makeCell(r, m, false);
    return { cell: cell, s: dayScore(others.concat([cell]), false) + planRandom() * 0.05 };
  }).sort(function (a, b) { return a.s - b.s; })[0].cell;
}
