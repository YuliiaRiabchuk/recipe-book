/* ---------- «у кошик» з картки і швидкий перегляд ---------- */
function cartChip(r) {
  var on = !!cartEntry(r.id);
  return '<button type="button" class="chip" data-cart="' + esc(r.id) + '" aria-pressed="' + on + '" title="' + (on ? 'У кошику' : 'У кошик') + '" aria-label="' +
    (on ? 'Прибрати з кошика: ' : 'Додати в кошик: ') + esc(r.title) + '">' + (on ? '✓ У кошику' : 'У кошик') + '</button>';
}
// з картки рецепт іде в кошик з порціями й формою з рецепта; повторний дотик прибирає
function toggleCart(id) {
  var r = BY_ID[id]; if (!r) return;
  if (cartEntry(id)) cartRemove(id); else cartPut(id, baseServ(r), r.form_cm > 0 ? r.form_cm : null);
}
// кнопки оновлюються на місці, без перемальовування списку: фокус і прокрутка лишаються
function syncCartChips() {
  Array.prototype.forEach.call(document.querySelectorAll('[data-cart]'), function (b) {
    var r = BY_ID[b.getAttribute('data-cart')]; if (!r) return;
    var tmp = document.createElement('div'); tmp.innerHTML = cartChip(r);
    var n = tmp.firstChild;
    b.setAttribute('aria-pressed', n.getAttribute('aria-pressed'));
    b.setAttribute('aria-label', n.getAttribute('aria-label'));
    b.setAttribute('title', n.getAttribute('title'));
    b.textContent = n.textContent;
  });
}
var qvReturn = null;
function quickHtml(r) {
  var t = r.time || {}, bits = [];
  if (t.prep) bits.push('підготовка ' + fmtTime(t.prep));
  if (t.cook) bits.push('готування ' + fmtTime(t.cook));
  bits.push(r.form_cm > 0 ? 'форма ' + r.form_cm + ' см' : baseServ(r) + ' ' + plural(baseServ(r), 'порція', 'порції', 'порцій'));
  var n = r.nutrition_shown;
  var kc = n ? (n.src === 'author-est' ? '≈ ' : '') + Math.round(n.kcal) + ' ккал на 100 г' + (n.src === 'partial' ? ' (неповне)' : n.src === 'calc' ? '' : ' (за автором)') : 'КБЖВ не пораховано';
  var steps = (r.steps || []).length;
  return (r.photo ? '<img class="qv-img" alt="" src="' + esc(r.photo) + '">' : '') +
    '<div class="meta">' + esc(r.category) + '<span>·</span>' + bits.join('<span>·</span>') + '</div>' +
    '<div class="meta" style="margin-top:4px">' + kc + '<span>·</span>' + (steps ? steps + ' ' + plural(steps, 'крок', 'кроки', 'кроків') : 'без кроків') + '</div>' +
    (r.stages ? '<div class="meta" style="margin-top:4px">Етапи: ' + r.stages.map(function (s) { return esc(s.title); }).join(' → ') + '</div>' : '') +
    '<div class="section"><h4>Інгредієнти' + (hasParts(r) ? ' · усього' : '') + '</h4>' + ((r.ingredients || []).length ? (hasParts(r) ? ingTotalHtml(r, 1) : ingListHtml(r, 1, false)) : '<p class="meta">Інгредієнтів у рецепті немає.</p>') + '</div>';
}
var qvHook = null;  // обробник кнопок, які додає меню у вікно перегляду
function openQuick(id, trigger, extra) {
  var r = BY_ID[id]; if (!r) return;
  var p = $('qv');
  if (!p) {
    p = document.createElement('div'); p.id = 'qv'; p.className = 'qv'; p.hidden = true;
    p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); p.setAttribute('aria-labelledby', 'qvTitle');
    document.body.appendChild(p);
    p.addEventListener('click', function (e) {
      if (e.target === p || e.target.closest('#qvClose')) { closeQuick(true); return; }
      if (qvHook && qvHook(e)) return;
      var b = e.target.closest('#qvCart');
      if (b) { toggleCart(p.getAttribute('data-id')); syncCartChips(); fillQuickCart(); return; }
      if (e.target.closest('#qvOpen')) { var rid = p.getAttribute('data-id'); closeQuick(true); location.hash = encodeURIComponent(rid); }
    });
  }
  qvReturn = trigger || document.activeElement;
  p.setAttribute('data-id', id);
  p.innerHTML = '<div class="qv-box"><div class="qv-head"><h3 id="qvTitle">' + esc(r.title) + '</h3>' +
    '<button type="button" class="icon-btn" id="qvClose" aria-label="Закрити швидкий перегляд">✕</button></div>' +
    '<div class="qv-body">' + (extra || '') + quickHtml(r) + '</div>' +
    '<div class="qv-foot"><button type="button" class="icon-btn" id="qvCart"></button><button type="button" class="primary" id="qvOpen">Відкрити рецепт</button></div></div>';
  fillQuickCart();
  p.hidden = false;
  document.body.style.overflow = 'hidden';
  document.querySelector('header.top').inert = true; document.querySelector('main').inert = true; document.querySelector('.tabbar').inert = true; $('sheet').inert = true;
  $('qvOpen').focus({ preventScroll: true });
}
function fillQuickCart() {
  var b = $('qvCart'), on = !!cartEntry($('qv').getAttribute('data-id'));
  b.setAttribute('aria-pressed', on); b.textContent = on ? '✓ У кошику' : '🛒 У кошик';
}
function closeQuick(restore) {
  var p = $('qv'); if (!p || p.hidden) return;
  p.hidden = true;
  document.body.style.overflow = $('sheet').classList.contains('open') ? 'hidden' : '';
  document.querySelector('header.top').inert = false; document.querySelector('main').inert = false; document.querySelector('.tabbar').inert = false; $('sheet').inert = false;
  if (restore && qvReturn && document.contains(qvReturn)) qvReturn.focus({ preventScroll: true });
  qvReturn = null; qvHook = null;
}
