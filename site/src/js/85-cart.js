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

function cartPortions(b) {
  var r = BY_ID[b.id];
  if (r.form_cm) return 'форма ' + b.formD + ' см';
  return b.servings + ' ' + plural(b.servings, 'порція', 'порції', 'порцій');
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
