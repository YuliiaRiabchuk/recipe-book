/* ---------- порції, форма, тарілка: чиста логіка, без DOM і без сховища ----------
   factorFor(r, servings, formD) → у скільки разів змінюються кількості рецепта: за площею форми (торти) або за порціями.
   plateFor(r, portion)          → що лягає на тарілку одній людині: { total, veg, parts } у грамах готових продуктів.
   Вага інгредієнта (grams, plate_grams) і «є вдома» (home) приходять готовими з build.py. */
function factorFor(r, servings, formD) {
  return r.form_cm > 0 && formD ? (formD * formD) / (r.form_cm * r.form_cm) : servings / baseServ(r);
}
// множник кількостей: від діаметра форми (площа) або від кількості порцій
// servings 0 чи відсутнє не дає NaN; межі порцій і форми
var SERV_MAX = 99;

function baseServ(r) { return r && r.servings > 0 ? r.servings : 1; }

function formMin(r) { return Math.min(10, r.form_cm); }

function formMax(r) { return Math.max(32, r.form_cm); }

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
