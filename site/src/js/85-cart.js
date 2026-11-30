/* ---------- кошик і список покупок ---------- */
// кошик: [{ id, servings, formD }] у порядку додавання; відмічене куплене — { назва: true }
// cartMenu — меню на тиждень теж іде в список; cartManual — додане вручну
var cart = loadKey('cart', [], Array.isArray).filter(function (b) { return isObj(b) && typeof b.id === 'string'; }).map(function (b) {
  var r = BY_ID[b.id];
  return { id: b.id, servings: clampInt(b.servings, 1, SERV_MAX, r ? baseServ(r) : 1), formD: r && r.form_cm ? clampInt(b.formD, formMin(r), formMax(r), r.form_cm) : null };
});
var bought = loadKey('cartBought', {}, isObj);
var cartMenu = store('cartMenu') === '1';
var manual = loadKey('cartManual', [], Array.isArray).filter(function (x) { return isObj(x) && typeof x.name === 'string' && x.name.trim(); }).map(function (x) {
  return { name: x.name.trim(), qty: typeof x.qty === 'number' && isFinite(x.qty) && x.qty > 0 ? x.qty : null, unit: typeof x.unit === 'string' ? x.unit : '' };
});
function saveCart() {
  store('cart', JSON.stringify(cart)); store('cartBought', JSON.stringify(bought));
  store('cartMenu', cartMenu ? '1' : '0'); store('cartManual', JSON.stringify(manual));
  cartDirty = true; updateCartBtn();
}
function cartEntry(id) { return cart.filter(function (b) { return b.id === id; })[0]; }
function cartPut(id, s, d) {
  var b = cartEntry(id);
  if (b) { b.servings = s; b.formD = d; } else cart.push({ id: id, servings: s, formD: d });
  saveCart();
}
function cartRemove(id) { cart = cart.filter(function (b) { return b.id !== id; }); saveCart(); }
function updateCartBtn() {
  var n = cart.length + (cartMenu && menuIds().length ? 1 : 0);
  ['cartN', 'cartN2'].forEach(function (id) { $(id).textContent = n; $(id).hidden = !n; });
  $('cartBtn').setAttribute('aria-label', 'Кошик' + (n ? ', ' + n : ''));
}
$('cartBtn').addEventListener('click', function () { location.hash = 'cart'; });

function cartFactor(b) {
  var r = BY_ID[b.id];
  return r.form_cm > 0 && b.formD ? (b.formD * b.formD) / (r.form_cm * r.form_cm) : b.servings / baseServ(r);
}
function cartPortions(b) {
  var r = BY_ID[b.id];
  if (r.form_cm) return 'форма ' + b.formD + ' см';
  return b.servings + ' ' + plural(b.servings, 'порція', 'порції', 'порцій');
}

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

function shopItem(x, withQty, extra) {
  return '<li class="' + (bought[x.key] ? 'done ' : '') + (extra ? 'row-x' : '') + '"><label><input type="checkbox" data-key="' + esc(x.key) + '"' + (bought[x.key] ? ' checked' : '') + '>' +
    '<span class="what">' + esc(x.name) + '<span class="from">' + esc(x.from.join(', ')) + '</span></span>' +
    (withQty ? '<span class="q">' + esc(x.qty) + '</span>' : '') + '</label>' + (extra || '') + '</li>';
}
// групи за відділами; у кожній куплене опускається вниз і закреслюється
function shopRowsByDept(list) {
  return DEPT_ORDER.map(function (dep) {
    var items = list.filter(function (x) { return x.dept === dep; });
    if (!items.length) return '';
    items = items.filter(function (x) { return !bought[x.key]; }).concat(items.filter(function (x) { return bought[x.key]; }));
    return '<li class="shop-dept">' + esc(dep) + '</li>' + items.map(function (x) {
      return shopItem(x, true);
    }).join('');
  }).join('');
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

function renderCart() {
  var list = shoppingList(), mn = cartMenu ? menuIds().length : 0, menuAvail = menuIds().length, sig = focusSig();
  // позначка «куплено» живе, доки продукт є в списку: прибрали рецепт — зникла й позначка
  var live = {}, stale = false;
  list.buy.forEach(function (x) { live[x.key] = true; });
  Object.keys(bought).forEach(function (k) { if (!live[k]) { delete bought[k]; stale = true; } });
  if (stale) store('cartBought', JSON.stringify(bought));
  var any = cart.length || mn || manual.length;
  var back = '<div class="bar"><div class="wrap row"><button class="icon-btn" id="backBtn">← Назад</button><span style="flex:1"></span>' +
    (any ? '<button class="icon-btn" id="cartClear">Очистити</button>' : '') + '</div></div>';
  var html = '<article><h2>Кошик</h2>';
  if (!cart.length && !mn) {
    html += '<p class="meta">Відкрий рецепт і натисни «🛒 У кошик» або додай <a href="#menu">меню на тиждень</a>: інгредієнти зберуться в один список покупок.</p>';
  } else {
    html += '<div class="section"><h4>Що готуємо · ' + (cart.length + mn) + ' ' + plural(cart.length + mn, 'страва', 'страви', 'страв') + '</h4><ul class="cart-list">' +
      (mn ? '<li><a href="#menu">📅 Меню на тиждень</a><span class="meta">' + mn + ' ' + plural(mn, 'страва', 'страви', 'страв') + ', порції в меню</span>' +
        '<button class="link-btn" id="menuOff" aria-label="Прибрати меню зі списку">✕</button></li>' : '') +
      cart.map(function (b) {
        var r = BY_ID[b.id];
        if (!r) return '<li><span class="gone" style="flex:1 1 180px">Рецепт видалено</span><span class="meta">його вже немає в книзі, у список покупок не йде</span>' +
          '<button class="link-btn" data-del="' + esc(b.id) + '" aria-label="Прибрати видалений рецепт з кошика">✕</button></li>';
        var lo = r.form_cm ? b.formD <= formMin(r) : b.servings <= 1, hi = r.form_cm ? b.formD >= formMax(r) : b.servings >= SERV_MAX;
        return '<li><a href="#' + esc(b.id) + '">' + esc(r.title) + '</a>' +
          '<span class="servings"><button data-dec="' + esc(b.id) + '" aria-label="Менше: ' + esc(r.title) + '"' + (lo ? ' disabled' : '') + '>−</button><output>' + esc(cartPortions(b)) + '</output>' +
          '<button data-inc="' + esc(b.id) + '" aria-label="Більше: ' + esc(r.title) + '"' + (hi ? ' disabled' : '') + '>+</button></span>' +
          '<button class="link-btn" data-del="' + esc(b.id) + '" aria-label="Прибрати з кошика: ' + esc(r.title) + '">✕</button></li>';
      }).join('') + '</ul></div>';
  }
  if (!cartMenu && menuAvail) {
    // число — страви з вкладки «Меню», а не з кошика
    html += '<button class="icon-btn add-menu" id="menuOn">+ Додати страви з меню на тиждень (' + menuAvail + ') у покупки</button>';
  }
  var left = list.buy.filter(function (x) { return !bought[x.key]; }).length;
  html += '<div class="section"><h4>Купити' + (list.buy.length ? ' · ' + (left ? 'лишилось ' + left + ' з ' + list.buy.length : 'усе куплено') : '') + '</h4>' +
    (list.buy.length ? '<ul class="shop">' + shopRowsByDept(list.buy) + '</ul>' : '') +
    '<form class="shop-add" id="shopAdd" autocomplete="off"><input id="shopAddIn" placeholder="Додати своє: серветки, молоко 1 л" enterkeyhint="done" aria-label="Додати в список вручну">' +
    '<button class="icon-btn" type="submit">Додати</button></form>' +
    (manual.length ? '<div class="manual">' + manual.map(function (m, i) {
      return '<span class="chip">' + esc(m.name) + (m.qty != null ? ' · ' + esc(fmtNum(m.qty) + ' ' + m.unit) : '') +
        '<button type="button" data-mdel="' + i + '" aria-label="Прибрати «' + esc(m.name) + '»">✕</button></span>';
    }).join('') + '</div>' : '') + '</div>';
  if (list.buy.length) {
    html += '<div class="shop-actions"><button class="primary" id="shopShare">' + (navigator.share ? 'Поділитися списком' : 'Скопіювати список') + '</button>' +
      (list.buy.some(function (x) { return bought[x.key]; }) ? '<button class="icon-btn" id="shopReset">Зняти всі позначки</button>' : '') + '</div>';
  }
  $('sheet').innerHTML = back + html + '</article>';
  refocus(sig);
  $('backBtn').onclick = goBack;
  if ($('cartClear')) $('cartClear').onclick = function () {
    if (!confirm('Очистити кошик? Рецепти, меню і додане вручну зникнуть зі списку покупок (саме меню лишиться).')) return;
    cart = []; bought = {}; manual = []; cartMenu = false; saveCart(); renderCart(); render();
  };
  if ($('menuOn')) $('menuOn').onclick = function () { cartMenu = true; saveCart(); renderCart(); };
  if ($('menuOff')) $('menuOff').onclick = function () { cartMenu = false; saveCart(); renderCart(); };
  $('shopAdd').onsubmit = function (e) {
    e.preventDefault();
    var v = $('shopAddIn').value.trim();
    if (!v) { $('shopAddIn').value = ''; $('shopAddIn').focus(); return; }
    var p = parseManual(v);
    if (!p.name.trim()) p = { name: v, qty: null, unit: '' };
    manual.push(p); saveCart(); renderCart();
    if ($('shopAddIn')) $('shopAddIn').focus();
  };
  $('sheet').querySelector('article').onclick = function (e) {
    var t = e.target.closest('button'); if (!t) return;
    var id, v;
    if ((id = t.getAttribute('data-del'))) { cartRemove(id); renderCart(); render(); return; }
    if ((v = t.getAttribute('data-mdel')) != null) { manual.splice(+v, 1); saveCart(); renderCart(); return; }
    var inc = t.getAttribute('data-inc'), dec = t.getAttribute('data-dec');
    if (inc || dec) {
      var b = cartEntry(inc || dec), r = b && BY_ID[b.id], d = inc ? 1 : -1;
      if (!r) return;
      if (r.form_cm) b.formD = Math.min(formMax(r), Math.max(formMin(r), b.formD + 2 * d));
      else b.servings = Math.min(SERV_MAX, Math.max(1, b.servings + d));
      saveCart(); renderCart();
    }
  };
  $('sheet').querySelector('article').onchange = function (e) {
    var k = e.target.getAttribute('data-key'); if (!k) return;
    if (e.target.checked) bought[k] = true; else delete bought[k];
    saveCart(); renderCart();
  };
  if ($('shopReset')) $('shopReset').onclick = function () { bought = {}; saveCart(); renderCart(); };
  if ($('shopShare')) $('shopShare').onclick = function () {
    var text = shoppingText(list), btn = this;
    if (navigator.share) { navigator.share({ title: 'Список покупок', text: text }).catch(function () {}); return; }
    copyText(text, btn, 'Скопійовано ✓', 'Список покупок');
  };
}
