/* ---------- список покупок: чиста логіка, без DOM і без сховища ----------
   Читає лише: cart (рецепти в кошику з порціями), manual (додане вручну), bought (куплене), menu.cells і cartMenu
   (страви з меню на тиждень), BY_ID (книга). Продукт рядка (product) і «є вдома» (home) приходять готовими з build.py.
     shoppingList()       → { buy: [{ key, name, qty, unit, amount, dept, from }] }: один рядок на продукт і одиницю
     shoppingText(list)   → текст списку за відділами без уже купленого
     parseManual(text)    → { name, qty, unit } з рядка «молоко 1 л»
     deptOf(name)         → відділ магазину */
// одиниці однієї природи сумуються: кг → г, л і склянка → мл; решта складається тільки з такою ж одиницею
var UNIT_BASE = SCHEMA.unit_base || {};

function fmtAmount(unit, v) {
  if (unit === 'г' && v >= 1000) return fmtNum(v / 1000) + ' кг';
  if (unit === 'мл' && v >= 1000) return fmtNum(v / 1000) + ' л';
  if (unit === 'г' || unit === 'мл') v = v >= 100 ? Math.round(v / 5) * 5 : Math.round(v);
  if (unit === 'шт' || unit === 'пучок' || unit === 'зубчик') v = Math.ceil(v - 0.05);  // купуються цілими
  return fmtNum(v) + (unit ? ' ' + unit : '');
}

// сіль і спеції вважаються наявними вдома: у список покупок не йдуть, навіть із кількістю
// відділи магазину в порядку обходу; перший збіг виграє, тому вузькі правила стоять раніше
var DEPT_ORDER = ['Овочі, фрукти, зелень', 'Мʼясо й птиця', 'Риба й морепродукти', 'Молочне та яйця', 'Хліб', 'Бакалія',
  'Горіхи, насіння, сухофрукти', 'Консерви й соуси', 'Олія та оцет', 'Заморожене', 'Інше'];

var DEPT_RULES = [
  ['Заморожене', ['заморож']],
  ['Олія та оцет', ['олія', 'оцет', 'бальзамік', 'бальзамічн']],
  ['Риба й морепродукти', ['риб', 'лосос', 'тунець', 'оселед', 'сардин', 'креветк', 'морепродукт', 'крабов', 'анчоус', 'норі', 'водорост']],
  ['Мʼясо й птиця', ['філе', 'фарш', 'куряч', 'курин', 'індич', 'телят', 'свин', 'яловичин', 'бекон', 'шинк', 'печінк', 'мʼяс']],
  ['Консерви й соуси', ['консерв', 'маринован', 'соус', 'томатна паста', 'майонез', 'гірчиц', 'каперс', 'оливки', 'хумус', 'тахіні',
    'кокосове молоко', 'згущ', 'песто', 'пюре ']],
  ['Бакалія', ['борошн', 'крохмал', 'рис', 'гречк', 'гречан', 'кускус', 'вівсян', 'пластівц', 'крупа', 'сочевиц', 'нут', 'квасол', 'горох сух',
    'макарон', 'спагеті', 'лапш', 'фунчоз', 'цукор', 'пудра', 'мед', 'сироп', 'какао', 'шоколад', 'желатин', 'пектин', 'солод', 'дріждж',
    'кава', 'еспресо', 'печиво', 'хлібці', 'савоярді', 'барвник', 'псиліум', 'кульки']],
  ['Хліб', ['хліб', 'лаваш', 'тортиль']],
  ['Молочне та яйця', ['яйц', 'яєчн', 'жовт', 'молок', 'вершк', 'масло', 'сметан', 'йогурт', 'кефір', 'сир', 'маскарпоне', 'моцарел', 'пармезан', 'фета', 'тофу']],
  ['Горіхи, насіння, сухофрукти', ['горіх', 'мигдал', 'кешʼю', 'арахіс', 'фундук', 'фісташ', 'насіння', 'кунжут', 'чіа', 'мак', 'журавлин',
    'родзин', 'курага', 'чорнослив', 'фінік', 'сухофрукт', 'цукат', 'вʼялен', 'кокосова стружка']],
  ['Овочі, фрукти, зелень', ['морк', 'цибул', 'часник', 'картопл', 'буряк', 'огір', 'помідор', 'томат', 'авокадо', 'лимон', 'лайм', 'яблук',
    'банан', 'капуст', 'броколі', 'шпинат', 'рукол', 'салат', 'зелен', 'кріп', 'петруш', 'кінза', 'базилік', 'мʼят', 'гарбуз', 'шампіньйон',
    'гриб', 'перець', 'кукурудз', 'апельсин', 'полуниц', 'малин', 'ягод', 'вишн', 'лохин', 'чорниц', 'манго', 'ківі', 'груш', 'ананас',
    'хурм', 'айва', 'грейпфрут', 'обліпих', 'імбир', 'редис', 'спарж', 'селер', 'едамаме', 'горошок', 'овоч', 'мікрогрін', 'щавель', 'папая']]
];

function deptOf(key) {
  var words = ' ' + key.replace(/-/g, ' ') + ' ';  // стем збігається з початком слова: «гриби» не «риба»
  for (var i = 0; i < DEPT_RULES.length; i++) {
    if (DEPT_RULES[i][1].some(function (s) { return words.indexOf(' ' + s) !== -1; })) return DEPT_RULES[i][0];
  }
  return 'Інше';
}

// «2 л молоко», «молоко 2 л», «серветки» → { name, qty, unit }
var MANUAL_UNITS = 'кг|г|мл|л|шт|уп|пучок|зубчик';

function parseManual(text) {
  text = text.trim().replace(/\s+/g, ' ');
  var m = text.match(new RegExp('^(.+?)\\s+(\\d+(?:[.,]\\d+)?)\\s*(' + MANUAL_UNITS + ')?\\.?$')) ||
    text.match(new RegExp('^(\\d+(?:[.,]\\d+)?)\\s*(' + MANUAL_UNITS + ')?\\.?\\s+(.+)$'));
  if (!m) return { name: text, qty: null, unit: '' };
  var front = /^\d/.test(text);
  return { name: front ? m[3] : m[1], qty: parseFloat((front ? m[1] : m[2]).replace(',', '.')), unit: (front ? m[2] : m[3]) || 'шт' };
}

function cartFactor(b) { return factorFor(BY_ID[b.id], b.servings, b.formD); }

// джерела списку: рецепти з кошика + меню на тиждень (кожна страва з її порціями)
function shopSources() {
  var src = cart.filter(function (b) { return BY_ID[b.id]; });
  if (cartMenu) menu.cells.forEach(function (day) {
    day.forEach(function (c) { if (c && BY_ID[c.id]) src.push({ id: c.id, servings: c.servings, formD: BY_ID[c.id].form_cm || null }); });
  });
  return src;
}

// рядок списку = продукт + одиниця: г і кг, мл і л сумуються, а шт і г того самого продукту йдуть окремими рядками
function shoppingList() {
  var buy = {};
  var addBuy = function (pk, nm, name, from, qty, unit) {
    var base = typeof qty === 'number' && isFinite(qty) ? (UNIT_BASE[unit] || [unit || '', 1]) : null;
    var key = pk + '|' + (base ? 'u:' + base[0] : '-');
    // рядок називається продуктом; своє, чого в книзі немає, — як ввела людина
    var x = buy[key] || (buy[key] = { key: key, pk: pk, name: PRODUCT_OF[pk] === pk ? pk : name, amount: 0, unit: base ? base[0] : null, from: [], dept: deptOf(pk) });
    if (base) x.amount += qty * base[1];
    if (from && x.from.indexOf(from) === -1) x.from.push(from);
    return x;
  };
  shopSources().forEach(function (b) {
    var r = BY_ID[b.id], f = cartFactor(b);
    (r.ingredients || []).forEach(function (i) {
      if (!i || !i.name) return;
      var nm = norm(i.name), pk = productOf(i);
      // вода, сіль і спеції вважаються наявними вдома й у список не йдуть
      if (i.home) return;
      addBuy(pk, nm, i.name, r.title, typeof i.qty === 'number' ? i.qty * f : null, i.unit);
    });
  });
  manual.forEach(function (m) { addBuy(productKey(m.name), norm(m.name), m.name, 'додано вручну', m.qty, m.unit); });
  // рядок без кількості зливається з рядком того самого продукту, де кількість є
  Object.keys(buy).forEach(function (k) {
    var x = buy[k]; if (x.unit != null) return;
    var twin = Object.keys(buy).filter(function (j) { return j !== k && buy[j].pk === x.pk && buy[j].unit != null; })[0];
    if (twin) { x.from.forEach(function (s) { if (buy[twin].from.indexOf(s) === -1) buy[twin].from.push(s); }); delete buy[k]; }
  });
  var byName = function (a, b) { return a.name.localeCompare(b.name, 'uk') || String(a.unit).localeCompare(String(b.unit)); };
  var toList = function (o) { return Object.keys(o).map(function (k) { return o[k]; }).sort(byName); };
  var items = toList(buy).map(function (x) {
    x.qty = x.unit != null ? fmtAmount(x.unit, x.amount) : '';
    return x;
  });
  return { buy: items };
}

function shoppingText(list) {
  var lines = ['Список покупок'];
  DEPT_ORDER.forEach(function (dep) {
    var items = list.buy.filter(function (x) { return x.dept === dep && !bought[x.key]; });
    if (!items.length) return;
    lines.push('', dep + ':');
    items.forEach(function (x) { lines.push('• ' + x.name + (x.qty ? ' — ' + x.qty : '')); });
  });
  return lines.join('\n');
}
