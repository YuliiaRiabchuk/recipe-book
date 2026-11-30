/* ---------- меню на тиждень ---------- */
var DAYS = ['Понеділок', 'Вівторок', 'Середа', 'Четвер', 'Пʼятниця', 'Субота', 'Неділя'];
var DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
var MEALS = ['Сніданок', 'Обід', 'Вечеря'];
var MEAL_CATS = [['сніданки'], ['супи', 'основні', 'салати'], ['основні', 'салати']];
// частка денних калорій на прийом їжі (SPEC.md, етап 2): сніданок ~30 %, обід ~40 %, вечеря ~30 %
var MEAL_SHARE = [0.3, 0.4, 0.3];
var WEEKEND_MAX = 90;  // хв у вихідні
var PLAN_SKIP_TAGS = ['святкове', 'на-вихідні', 'великдень'];
var PORTION_MIN = 0.75, PORTION_MAX = 1.5;
var WEEKDAY_MAX = 40;  // хв у будні; рецепти без указаного часу вважаються такими, що вкладаються
function mondayOf(d) {
  var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - (x.getDay() + 6) % 7);
  return isoDate(x);
}
function emptyCells() { return DAYS.map(function () { return [null, null, null]; }); }
// день плану d → день тижня (0 = понеділок): план може починатися з будь-якої дати
function wdOf(d) { var p = addDays(menu.start, d).split('-'); return (new Date(+p[0], p[1] - 1, +p[2]).getDay() + 6) % 7; }
function dayName(d) { return DAYS[wdOf(d)]; }
function dayShort(d) { var dp = addDays(menu.start, d).split('-'); return DAYS_SHORT[wdOf(d)] + ' ' + dp[2] + '.' + dp[1]; }
var DAYS_ACC = ['понеділок', 'вівторок', 'середу', 'четвер', 'пʼятницю', 'суботу', 'неділю'];
var menu = loadKey('weekMenu', null, function (v) { return isObj(v) && Array.isArray(v.cells) && v.cells.length === 7; });
if (!menu) menu = { start: mondayOf(new Date()), people: 2, cells: emptyCells(), fallback: 0, short: 0 };
// ціль на одну людину на день; за замовчуванням — SPEC.md (60 кг, 1500 ккал, білок 1,2–1,4 г/кг)
var GOAL_DEF = { kcal: 1500, protein: 100, fat: 50, carbs: 162, weight: 60 };
if (!isObj(menu.goal)) menu.goal = {};
['kcal', 'protein', 'fat', 'carbs', 'weight'].forEach(function (k) { menu.goal[k] = clampInt(menu.goal[k], 0, 9999, GOAL_DEF[k]); });
if (!menu.goal.kcal) menu.goal.kcal = GOAL_DEF.kcal;
if (!ISO_RE.test(menu.start)) menu.start = mondayOf(new Date());
menu.people = clampInt(menu.people, 1, SERV_MAX, 2);
menu.fallback = 0; menu.short = clampInt(menu.short, 0, 21, 0);  // fallback був у старому випадковому підборі
// страви, яких уже немає в книзі, лишаються з позначкою «рецепт видалено», щоб їх можна було прибрати
menu.cells = menu.cells.map(function (day) {
  return [0, 1, 2].map(function (m) {
    var c = Array.isArray(day) ? day[m] : null;
    if (!isObj(c) || typeof c.id !== 'string') return null;
    var pt = Math.min(2, Math.max(0.5, Math.round((+c.portion || 1) * 4) / 4));
    return { id: c.id, servings: clampInt(c.servings, 1, SERV_MAX, menu.people), pinned: !!c.pinned, portion: pt };
  });
});
var menuUi = { open: null, mode: null, q: '', msg: '' };
function saveMenu() { store('weekMenu', JSON.stringify(menu)); }
function menuIds() {  // тільки живі рецепти
  var ids = [];
  menu.cells.forEach(function (day) { day.forEach(function (c) { if (c && BY_ID[c.id]) ids.push(c.id); }); });
  return ids;
}
function menuFilled() {  // разом із видаленими
  var n = 0;
  menu.cells.forEach(function (day) { day.forEach(function (c) { if (c) n++; }); });
  return n;
}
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
function fmtPortion(x) {  // 0.75 → ¾, 1.25 → 1¼
  var w = Math.floor(x + 1e-9), f = Math.round((x - w) * 4), fr = ['', '¼', '½', '¾'][f] || '';
  return (w ? String(w) : (fr ? '' : '0')) + fr;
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
function randomOf(list) { return list[Math.floor(Math.random() * list.length)]; }
function shuffle(a) {
  for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
function generateMenu() {
  var used = [], fish = 0, short = 0;
  menu.cells.forEach(function (day) { day.forEach(function (c) { if (c && c.pinned && BY_ID[c.id]) { used.push(c.id); if (isFish(BY_ID[c.id])) fish++; } }); });
  // будні першими: їм потрібні короткі рецепти; риба 2–3 рази на тиждень
  menu.cells.forEach(function (day, d) {
    var fixed = day.map(function (c) { return c && c.pinned && BY_ID[c.id] ? c : null; });
    var cells = bestDay(d, fixed, used, fish < 3);
    cells.forEach(function (c, m) {
      if (!c) { short++; menu.cells[d][m] = null; return; }
      menu.cells[d][m] = c;
      if (!fixed[m]) { used.push(c.id); if (isFish(BY_ID[c.id])) fish++; }
    });
  });
  menu.fallback = 0; menu.short = short;
  saveMenu();
  // новий тиждень — нові закупи: позначки «куплено» з минулого меню не переносяться
  if (cartMenu && Object.keys(bought).length) { bought = {}; saveCart(); }
}
// заміна однієї страви: найкраща під ціль разом з іншими двома стравами дня
function regenCell(d, m) {
  var c = menu.cells[d][m], used = menuIds();
  var pool = slotPool(d, m, used);
  if (!pool.length) { menuUi.msg = 'Більше немає рецептів, що підходять сюди. Спробуй «Знайти».'; return; }
  var others = menu.cells[d].map(function (x, i) { return i === m ? null : x; }).filter(function (x) { return x && BY_ID[x.id]; });
  var cand = shuffle(pool.slice()).slice(0, 60).map(function (r) {
    var cell = makeCell(r, m, false);
    return { cell: cell, s: dayScore(others.concat([cell]), false) + Math.random() * 0.05 };
  }).sort(function (a, b) { return a.s - b.s; });
  menu.cells[d][m] = cand[0].cell;
  menuUi.msg = ''; saveMenu();
}
// підсумок дня на одну людину проти цілі: ккал ±5 %, білок не нижче 95 %, жир не вище 105 %, вуглеводи ±15 %
function dayKcal(day) {
  var T = { kcal: 0, protein: 0, fat: 0, carbs: 0 }, has = 0, miss = 0, part = 0, g = menu.goal;
  day.forEach(function (c) {
    if (!c || !BY_ID[c.id]) return;
    var n = cellNut(c);
    if (!n) { miss++; return; }
    has++; if (n.part) part++;
    T.kcal += n.kcal; T.protein += n.protein; T.fat += n.fat; T.carbs += n.carbs;
  });
  if (!has && !miss) return '';
  if (!has) return '<span class="nokcal">без КБЖВ</span>';
  var mark = function (ok, txt, why) { return '<span class="' + (ok ? 'ok' : 'off') + '"' + (ok ? '' : ' title="' + why + '"') + '>' + txt + '</span>'; };
  var html = mark(Math.abs(T.kcal - g.kcal) <= g.kcal * 0.05, '<b>' + Math.round(T.kcal) + '</b> ккал', 'ціль ' + g.kcal + ' ккал ±5 %') +
    ' · ' + mark(!g.protein || T.protein >= g.protein * 0.95, 'Б ' + Math.round(T.protein), 'ціль ≥ ' + g.protein + ' г') +
    ' · ' + mark(!g.fat || T.fat <= g.fat * 1.05, 'Ж ' + Math.round(T.fat), 'ціль ≤ ' + g.fat + ' г') +
    ' · ' + mark(!g.carbs || Math.abs(T.carbs - g.carbs) <= g.carbs * 0.15, 'В ' + Math.round(T.carbs), 'ціль ≈ ' + g.carbs + ' г');
  var gaps = [];
  if (miss) gaps.push(miss + ' без КБЖВ');
  if (part) gaps.push(part + ' частково');
  return html + ' на людину' + (gaps.length ? ' · <span class="nokcal">неповне: ' + gaps.join(', ') + '</span>' : '');
}
function weekRange() {
  var p = menu.start.split('-'), a = new Date(+p[0], p[1] - 1, +p[2]), b = new Date(+p[0], p[1] - 1, +p[2] + 6);
  return a.getMonth() === b.getMonth()
    ? a.getDate() + '–' + b.getDate() + ' ' + MONTHS_GEN[b.getMonth()]
    : a.getDate() + ' ' + MONTHS_GEN[a.getMonth()] + ' – ' + b.getDate() + ' ' + MONTHS_GEN[b.getMonth()];
}
// дні тижня, де ця страва стоїть у тому самому прийомі їжі
function repeatDays(id, m) {
  var out = [];
  menu.cells.forEach(function (day, t) { if (day[m] && day[m].id === id) out.push(t); });
  return out;
}
// перегляд страви з меню: що й скільки накласти + «готую на кілька днів» (та сама страва в той самий прийом їжі; закріплюється, щоб не змінилась при перескладанні)
function openMenuQuick(d, m, trigger) {
  var c = menu.cells[d][m]; if (!c || !BY_ID[c.id]) return;
  var id = c.id, pl = plateFor(BY_ID[id], c.portion), cn = cellNut(c), days = repeatDays(id, m);
  var extra = '<p class="qv-plan">У меню: ' + dayName(d).toLowerCase() + ' ' + dayShort(d).split(' ')[1] + ', ' + MEALS[m].toLowerCase() + ' · ' + fmtPortion(c.portion || 1) + ((c.portion || 1) === 1 ? ' порція' : ' порції') + ' на людину' +
    (pl ? ' · ' + plateLine(pl).replace(/<\/?b>/g, '') : '') + (cn ? ' · ' + Math.round(cn.kcal) + ' ккал, Б ' + Math.round(cn.protein) + ' · Ж ' + Math.round(cn.fat) + ' · В ' + Math.round(cn.carbs) : '') + '</p>' + plateList(pl) +
    '<div class="qv-rep"><p class="lbl3">Готую на кілька днів (' + MEALS[m].toLowerCase() + '):</p><div class="days7">' +
    DAYS.map(function (x, t) {
      var on = days.indexOf(t) !== -1, n = dayShort(t);
      return '<button type="button" class="chip" data-rep="' + t + '" aria-pressed="' + on + '"' + (t === d ? ' disabled title="цей день"' : '') + ' aria-label="' + dayName(t) + '">' + n + '</button>';
    }).join('') + '</div></div>';
  openQuick(id, trigger, extra);
  qvHook = function (e) {
    var b = e.target.closest('[data-rep]'); if (!b || b.disabled) return false;
    var t = +b.getAttribute('data-rep'), cur = menu.cells[t][m], src = menu.cells[d][m];
    if (cur && cur.id === id) {  // зняти повтор: день отримує нову страву
      menu.cells[t][m] = null; regenCell(t, m);
      if (repeatDays(id, m).length < 2) src.pinned = false;
    } else {
      src.pinned = true;
      menu.cells[t][m] = { id: id, portion: src.portion, servings: src.servings, pinned: true };
    }
    saveMenu(); renderMenu(); openMenuQuick(d, m, trigger);
    return true;
  };
}
// тарілка в меню — грамовка на одну людину: кожен продукт у готовому вигляді
// вага інгредієнта (grams — та сама, що в КБЖВ), вага після готування (plate_grams) і «є вдома» (home) приходять з build.py
function platePart(i) {
  if (!i || !i.grams || i.home) return null;
  return { name: i.name, g: i.plate_grams || i.grams, how: i.plate_how || '', veg: deptOf(norm(i.name)) === 'Овочі, фрукти, зелень' };
}
// тарілка на одну людину з урахуванням порції в меню
function plateFor(r, portion) {
  var k = (portion || 1) / (r.servings || 1), parts = [];
  (r.ingredients || []).forEach(function (i) { var p = platePart(i); if (p) { p.g *= k; parts.push(p); } });
  var total = parts.reduce(function (s, p) { return s + p.g; }, 0), veg = parts.reduce(function (s, p) { return s + (p.veg ? p.g : 0); }, 0);
  var r10 = function (x) { return Math.round(x / 10) * 10; };
  return total ? { total: r10(total), veg: r10(veg), parts: parts.sort(function (a, b) { return b.g - a.g; }) } : null;
}
function plateLine(pl) {
  if (!pl) return '';
  return 'тарілка <b>≈ ' + pl.total + ' г</b>' + (pl.veg >= 40 && pl.veg < pl.total ? ', з них овочі ≈ ' + pl.veg + ' г' : '');
}
function plateList(pl) {
  if (!pl) return '';
  var big = pl.parts.filter(function (p) { return p.g >= 15; }), small = pl.parts.filter(function (p) { return p.g < 15; });
  return '<div class="qv-plate"><p class="lbl3">Накласти одній людині (готові продукти):</p><ul>' + big.map(function (p) {
    return '<li><span>' + esc(p.name) + (p.how ? ' <span class="meta">' + p.how + '</span>' : '') + '</span><b>≈ ' + (p.g >= 100 ? Math.round(p.g / 10) * 10 : Math.round(p.g)) + ' г</b></li>';
  }).join('') + '</ul>' + (small.length ? '<p class="meta">+ ' + esc(small.map(function (p) { return p.name; }).join(', ')) + ' — для смаку й заправки</p>' : '') + '</div>';
}
function cellHtml(d, m) {
  var c = menu.cells[d][m], key = d + '-' + m, r = c && BY_ID[c.id], open = menuUi.open === key;
  var body;
  if (r) {
    var cn = cellNut(c), pl = plateFor(r, c.portion), t = totalTime(r);
    var rep = repeatDays(c.id, m).length;
    var line1 = (pl ? plateLine(pl) : fmtPortion(c.portion || 1) + ' порц.') + (t ? ' · ' + fmtTime(t) : '') + (rep > 1 ? ' · ' + rep + ' ' + plural(rep, 'день', 'дні', 'днів') : '');
    var line2 = cn ? '<b>' + Math.round(cn.kcal) + ' ккал</b> · Б ' + Math.round(cn.protein) + ' · Ж ' + Math.round(cn.fat) + ' · В ' + Math.round(cn.carbs) : 'без КБЖВ';
    body = '<button type="button" class="mtitle" data-view="' + esc(r.id) + '">' + esc(r.title) + '</button>' +
      '<div class="mnut">' + line1 + '</div><div class="mnut">' + line2 + '</div>';
  } else if (c) {
    body = '<span class="gone">Рецепт видалено</span><div class="mnut">заміни його або обери іншу страву</div>';
  } else body = '<span class="mempty">порожньо</span>';
  // дії під стравою: інша страва з підбору, будь-яка страва з книги, копія на інший день
  var acts = '<div class="macts-row">' +
    '<button type="button" class="mact" data-act="regen" aria-label="Інша страва: ' + dayName(d).toLowerCase() + ', ' + MEALS[m].toLowerCase() + '">↻ Інша</button>' +
    '<button type="button" class="mact" data-act="pick" aria-expanded="' + (open && menuUi.mode === 'pick') + '">Обрати</button>' +
    (r ? '<button type="button" class="mact" data-act="copy" aria-expanded="' + (open && menuUi.mode === 'copy') + '">На інший день</button>' : '') + '</div>';
  var panel = '';
  if (open && menuUi.mode === 'copy' && r) {
    panel = '<div class="mpanel"><p class="mp-lbl">Скопіювати «' + esc(r.title) + '» на ' + MEALS[m].toLowerCase() + ':</p><div class="days7">' +
      DAYS.map(function (x, t) {
        var same = menu.cells[t][m] && menu.cells[t][m].id === c.id, n = dayShort(t);
        return '<button type="button" class="chip" data-copy="' + t + '" aria-pressed="' + same + '"' + (t === d ? ' disabled title="цей день"' : '') + ' aria-label="' + dayName(t) + '">' + n + '</button>';
      }).join('') + '</div></div>';
  } else if (open && menuUi.mode === 'pick') {
    panel = '<div class="mpanel"><input id="mSearch" type="search" placeholder="Назва або інгредієнт" autocomplete="off" value="' + esc(menuUi.q) + '">' +
      '<ul class="mres" id="mRes">' + pickResults(d, m) + '</ul></div>';
  }
  // мініфото теж відкриває перегляд; без фото — спокійна плашка
  var thumb = r && r.photo ? '<img class="mthumb" loading="lazy" alt="" src="' + esc(r.photo) + '" data-view-img="1">' : '<span class="mthumb-ph" aria-hidden="true"></span>';
  var msg = open && menuUi.msg ? '<div class="mnut" style="color:var(--warn)">' + esc(menuUi.msg) + '</div>' : '';
  return '<li data-cell="' + key + '"' + (open && menuUi.mode ? ' class="open"' : '') + '>' + thumb +
    '<div class="mbody"><span class="meal">' + MEALS[m] + '</span>' + body + msg + acts + '</div>' + panel + '</li>';
}
// ручний вибір: спершу страви, що підходять сюди, далі решта книги за пошуком
function pickResults(d, m) {
  var q = norm(menuUi.q);
  var list = RECIPES.filter(function (r) {
    if (!q) return fitsSlot(r, d, m);
    return norm(r.title).indexOf(q) !== -1 || (r.ingredients || []).some(function (i) { return norm(i.name).indexOf(q) !== -1 || productOf(i) === PRODUCT_OF[q] || productOf(i).indexOf(q) !== -1; });
  });
  list.sort(function (a, b) { return (fitsSlot(b, d, m) ? 1 : 0) - (fitsSlot(a, d, m) ? 1 : 0) || a.title.localeCompare(b.title, 'uk'); });
  if (!list.length) return '<li class="meta">Нічого не знайдено</li>';
  return list.slice(0, 10).map(function (r) {
    var h = r.nutrition_per_100g, t = totalTime(r);
    return '<li><button type="button" data-pick="' + esc(r.id) + '"><span class="t">' + esc(r.title) + '</span><span class="meta">' + esc(r.category) +
      (t ? ' · ' + fmtTime(t) : '') + (h && h.kcal != null ? ' · ' + Math.round(h.kcal) + ' ккал/100 г' : '') + '</span></button></li>';
  }).join('');
}
function renderMenu() {
  var n = menuIds().length, nAll = menuFilled(), today = isoDate(new Date()), sig = focusSig();
  var empty = 21 - nAll;
  var bar = '<div class="bar"><div class="wrap row"><button class="icon-btn" id="backBtn">← Назад</button><span style="flex:1"></span>' +
    (n ? '<button class="icon-btn" id="menuShop" aria-pressed="' + cartMenu + '">' + (cartMenu ? '✓ Додано в покупки' : '🛒 Додати в покупки') + '</button>' : '') + '</div></div>';
  var g = menu.goal, mk = g.protein * 4 + g.fat * 9 + g.carbs * 4, fatPct = g.kcal ? Math.round(g.fat * 9 / g.kcal * 100) : 0;
  var goalHtml = '<div class="goal" id="goal">' +
    '<label>Калорії на день<input type="number" inputmode="numeric" min="800" max="5000" step="50" data-goal="kcal" value="' + g.kcal + '"></label>' +
    '<label>Білки, г<input type="number" inputmode="numeric" min="0" max="400" data-goal="protein" value="' + g.protein + '"></label>' +
    '<label>Жири, г<input type="number" inputmode="numeric" min="0" max="300" data-goal="fat" value="' + g.fat + '"></label>' +
    '<label>Вуглеводи, г<input type="number" inputmode="numeric" min="0" max="800" data-goal="carbs" value="' + g.carbs + '"></label>' +
    '<label>Вага, кг<input type="number" inputmode="numeric" min="30" max="250" data-goal="weight" value="' + g.weight + '"></label>' +
    '<label>Людей<input type="number" inputmode="numeric" min="1" max="20" id="goalPeople" value="' + menu.people + '"></label>' +
    '<label class="goal-start">Починаю з<input type="date" id="goalStart" value="' + menu.start + '"></label>' +
    '<button type="button" class="primary goal-go" id="goalGen">' + (menuIds().length ? '↻ Підібрати заново' : 'Підібрати меню') + '</button>' +
    '<p class="goal-hint">Ціль на одну людину. Б·Ж·В дають ' + Math.round(mk) + ' ккал' +
    (Math.abs(mk - g.kcal) > g.kcal * 0.05 ? ' <span class="off">(не збігається з калоріями більш ніж на 5 %)</span>' : '') +
    ' · жири ' + fatPct + ' % калорій' + (fatPct > 30 ? ' <span class="off">(ВООЗ радить до 30 %)</span>' : '') +
    (g.weight ? ' · білок ' + (Math.round(g.protein / g.weight * 10) / 10).toString().replace('.', ',') + ' г/кг' +
      (g.protein < g.weight * 1.6 ? ' <span class="off">(для силових тренувань у дефіциті радять 1,6–2,2 г/кг: ' + Math.round(g.weight * 1.6) + '–' + Math.round(g.weight * 2.2) + ' г)</span>' : '') : '') +
    ' · <button type="button" class="link-btn" id="goalCarbs" style="padding:0;min-height:0" title="Вуглеводи = (калорії − білки×4 − жири×9) / 4">розрахувати вуглеводи</button></p></div>';
  var html = '<article style="max-width:1100px"><h2>Меню на тиждень</h2>' + goalHtml;
  if (!nAll) {
    html += '<div class="menu-empty"><p style="margin:0">Меню ще не складене. Вкажи ціль вище й натисни «Підібрати меню»: прості щоденні страви з книги, сніданок, обід і вечеря на 7 днів, порції підганяються під ціль.</p>' +
      '<p class="menu-note">Тільки страви з повним КБЖВ, без святкових і багатоетапних; у будні до 40 хв, у вихідні до 90. Білок рівномірно (від 25 г у кожному прийомі), риба 2–3 рази на тиждень, без повторів за тиждень; улюблене й приготоване мають перевагу, «не сподобалось» не потрапляє.</p>' +
      '</div>';
  } else {
    html += '<div class="meta">' + weekRange() + ' · ' + n + ' ' + plural(n, 'страва', 'страви', 'страв') + '</div>' +
      '<p class="menu-note">Натисни на страву, щоб переглянути рецепт. Під кожною: «Інша» — підібрати іншу, «Обрати» — будь-яка страва з книги, «На інший день» — готуєш раз, їси двічі. Обрані й скопійовані страви лишаються, коли підбираєш меню заново.</p>' +
      (menu.short && empty ? '<p class="menu-note warn">' + menu.short + ' ' + plural(menu.short, 'клітинка лишилася', 'клітинки лишилися', 'клітинок лишилося') +
        ' порожніми: у книзі бракує рецептів, що підходять (у будні до 40 хв, без повторів за тиждень). Додай страву вручну кнопкою «Обрати».</p>' : '') +
      (nAll > n ? '<p class="menu-note warn">Страв, яких уже немає в книзі: ' + (nAll - n) + '. Вони позначені «Рецепт видалено»: прибери або заміни.</p>' : '') +
      '<div class="days">' + DAYS.map(function (x, d) {
        var date = addDays(menu.start, d), dp = date.split('-'), name = dayName(d);
        return '<section class="day' + (date === today ? ' today' : '') + '"><h3><span>' + name + '</span><span class="d">' + dp[2] + '.' + dp[1] +
          (date === today ? ' · сьогодні' : '') + '</span><span class="k">' + dayKcal(menu.cells[d]) + '</span></h3>' +
          '<ul class="mday">' + [0, 1, 2].map(function (m) { return cellHtml(d, m); }).join('') + '</ul></section>';
      }).join('') + '</div>';
  }
  $('sheet').innerHTML = bar + html + '</article>';
  refocus(sig);
  $('backBtn').onclick = goBack;
  var gen = function () {
    var free = 0;
    menu.cells.forEach(function (day) { day.forEach(function (c) { if (!c || !c.pinned || !BY_ID[c.id]) free++; }); });
    if (!free) { toast('Усі страви закріплені, перескладати нічого. Зніми 📌 з тих, які хочеш замінити.'); return; }
    if (menuIds().length && !confirm('Підібрати меню заново? Страви, які готуєш на кілька днів, лишаться.')) return;
    generateMenu(); menuUi = { open: null, mode: null, q: '', msg: '' }; renderMenu();
  };
  $('goalGen').onclick = gen;
  // ціль і кількість людей зберігаються одразу; підсумки днів перераховуються, страви лишаються
  $('goal').onchange = function (e) {
    var el = e.target, k = el.getAttribute('data-goal');
    if (k) menu.goal[k] = clampInt(el.value, k === 'kcal' ? 800 : 0, 9999, menu.goal[k]);
    else if (el.id === 'goalStart') {
      // страви лишаються на своїх місцях; змінюються дати й дні тижня
      if (ISO_RE.test(el.value)) menu.start = el.value;
    }
    else if (el.id === 'goalPeople') {
      menu.people = clampInt(el.value, 1, 20, menu.people);
      menu.cells.forEach(function (day) { day.forEach(function (c) { if (c) c.servings = Math.max(1, Math.round(menu.people * (c.portion || 1))); }); });
    }
    saveMenu(); renderMenu();
  };
  $('goalCarbs').onclick = function () {
    var g = menu.goal; g.carbs = Math.max(0, Math.round((g.kcal - g.protein * 4 - g.fat * 9) / 4)); saveMenu(); renderMenu();
  };
  if ($('menuShop')) $('menuShop').onclick = function () {
    cartMenu = !cartMenu; saveCart();
    if (cartMenu) location.hash = 'cart'; else renderMenu();
  };
  if (!nAll) return;
  var days = $('sheet').querySelector('.days');
  days.onclick = function (e) {
    var b = e.target.closest('button'), li = e.target.closest('li[data-cell]');
    if (!li) return;
    var dm = li.getAttribute('data-cell').split('-'), d = +dm[0], m = +dm[1], key = d + '-' + m, c = menu.cells[d][m], v;
    if (!b && e.target.closest('[data-view-img]')) { openMenuQuick(d, m, li.querySelector('.mtitle')); return; }
    if (!b) return;
    if ((v = b.getAttribute('data-view'))) { openMenuQuick(d, m, b); return; }
    if ((v = b.getAttribute('data-pick'))) {
      var pr = BY_ID[v];
      menu.cells[d][m] = pr.nutrition_per_serving && pr.nutrition_per_serving.kcal ? makeCell(pr, m, true) : { id: v, portion: 1, servings: menu.people, pinned: true };
      menuUi = { open: null, mode: null, q: '', msg: '' }; saveMenu(); renderMenu(); return;
    }
    if ((v = b.getAttribute('data-copy')) != null && !b.disabled) {
      var t = +v, src = menu.cells[d][m];
      // копія закріплена: «Підібрати заново» її не замінить
      src.pinned = true;
      menu.cells[t][m] = { id: src.id, portion: src.portion, servings: src.servings, pinned: true };
      saveMenu(); toast('«' + BY_ID[src.id].title + '» — ще й на ' + DAYS_ACC[wdOf(t)] + ', ' + dayShort(t).split(' ')[1]); renderMenu(); return;
    }
    var act = b.getAttribute('data-act');
    if (act === 'regen') {
      menuUi = { open: key, mode: null, q: '', msg: '' };
      if (c && !BY_ID[c.id]) menu.cells[d][m] = null;
      regenCell(d, m); renderMenu();
      var again = $('sheet').querySelector('li[data-cell="' + key + '"] [data-act="regen"]'); if (again) again.focus({ preventScroll: true });
    } else if (act === 'pick' || act === 'copy') {
      var same = menuUi.open === key && menuUi.mode === act;
      menuUi = { open: same ? null : key, mode: same ? null : act, q: '', msg: '' }; renderMenu();
      if (!same && act === 'pick' && $('mSearch')) $('mSearch').focus();
    }
  };
  var s = $('mSearch');
  if (s) s.oninput = function () {
    menuUi.q = this.value;
    var dm = menuUi.open.split('-');
    $('mRes').innerHTML = pickResults(+dm[0], +dm[1]);
  };
}
$('menuBtn').addEventListener('click', function () { location.hash = 'menu'; });
