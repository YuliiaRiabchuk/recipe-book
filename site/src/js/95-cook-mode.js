/* ---------- режим «готую» ---------- */
var stepIdx = 0, showIngs = false, wakeLock = null, wakeMsg = '';

function requestWake() {
  if (!('wakeLock' in navigator)) { wakeMsg = 'екран може згаснути: браузер не вміє його втримати'; return; }
  navigator.wakeLock.request('screen').then(function (l) {
    // режим закрили, поки браузер відповідав: одразу відпускаємо екран
    if (!$('cook').classList.contains('open')) { l.release().catch(function () {}); return; }
    wakeLock = l; wakeMsg = 'екран не згасне';
    l.addEventListener('release', function () { wakeLock = null; });
    if ($('cook').classList.contains('open')) renderCook();
  }).catch(function () { wakeMsg = 'екран може згаснути'; if ($('cook').classList.contains('open')) renderCook(); });
}
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && $('cook').classList.contains('open') && !wakeLock) requestWake();
});

// інгредієнти, згадані в тексті кроку: основа будь-якого слова назви від 4 літер
function stepIngs(r, text, only) {
  var t = norm(text);
  return (only || (r.ingredients || []).map(function (i, n) { return n; })).filter(function (n) {
    return norm(r.ingredients[n].name).split(/[\s,()-]+/).some(function (w) { return w.length >= 4 && t.indexOf(stem(w)) !== -1; });
  });
}
function renderCook() {
  var r = current; if (!r) return;
  var steps = r.steps || [], total = steps.length, factor = scaleFactor(r);
  if (!total) showIngs = true;  // без кроків режим показує інгредієнти і «Готово»
  // етап із частиною: на першому кроці всі її інгредієнти, далі — згадані в кроці з цієї частини
  var at = showIngs ? null : stageOf(r, stepIdx), part = at && stagePart(r, at.stage), only = part ? partItems(r, part) : null;
  var hits = showIngs ? [] : at && part && at.local === 0 ? only : stepIngs(r, steps[stepIdx] || '', only);
  var amount = r.form_cm ? 'форма ' + formD + ' см' : portionsLabel(r);
  var row = function (n) {
    var i = r.ingredients[n];
    return '<li' + (hits.indexOf(n) !== -1 ? ' class="hit"' : '') + '><span>' + esc(i.name) + '</span><span class="q">' + ingQty(i, factor) + '</span></li>';
  };
  // на широкому екрані інгредієнти стоять поруч із кроком, на телефоні — ті, що потрібні саме зараз
  var aside = '<aside aria-label="Інгредієнти"><h4>Інгредієнти · ' + amount + '</h4>' + ingGroups(r).map(function (g) {
    return (g.part ? '<h5>' + esc(cap(g.part)) + '</h5>' : '') + '<ul>' + g.items.map(row).join('') + '</ul>';
  }).join('') + '</aside>';
  var main = showIngs
    ? '<div class="main ings-list">' + ingListHtml(r, factor, false) + '</div>'
    : '<div class="main">' + (at && at.local === 0 && at.stage.when ? '<p class="when">' + esc(at.stage.when) + '</p>' : '') +
      '<div class="step">' + stepText(steps[stepIdx] || '', factor) + '</div>' +
      (hits.length ? '<div class="here"><h4>' + (part && at.local === 0 ? 'Для етапу «' + esc(at.stage.title) + '»' : 'У цьому кроці') + '</h4><ul>' + hits.map(row).join('') + '</ul></div>' : '') + '</div>';
  $('cook').innerHTML =
    '<div class="bar"><button class="icon-btn" id="cookClose" aria-label="Закрити режим «готую»">✕</button>' +
    '<div class="progress">' + (!total ? 'Кроків немає · ' + amount : showIngs ? 'Інгредієнти · ' + amount
      : at ? 'Етап ' + (at.si + 1) + ' з ' + r.stages.length + ' · ' + esc(at.stage.title) + ' · крок ' + (at.local + 1) + ' з ' + at.count
      : 'Крок ' + (stepIdx + 1) + ' з ' + total) +
    '<div class="wake' + (wakeLock ? ' on' : wakeMsg ? ' off' : '') + '" role="status">' + (wakeLock ? '☀ ' : '') + esc(wakeMsg) + '</div></div>' +
    (total ? '<button class="icon-btn" id="cookIngs" aria-pressed="' + showIngs + '">Інгредієнти</button>' : '') +
    '<div class="track" aria-hidden="true"><span style="width:' + (total ? (stepIdx + 1) / total * 100 : 0) + '%"></span></div></div>' +
    '<div class="body" id="cookBody">' + aside + main + '</div>' +
    '<div class="nav"><button id="cookPrev"' + (stepIdx === 0 || showIngs ? ' disabled' : '') + '>← Назад</button>' +
    '<button class="next" id="cookNext">' + (!total ? 'Готово' : showIngs ? 'До кроків' : stepIdx >= total - 1 ? 'Готово' : 'Далі →') + '</button></div>';
  $('cookClose').onclick = function () { closeCook(true); };
  if ($('cookIngs')) $('cookIngs').onclick = function () { showIngs = !showIngs; renderCook(); };
  // браузер міг відмовити без жесту користувача: кожен дотик до кнопок пробує ще раз
  var rewake = function () { if (!wakeLock && 'wakeLock' in navigator) requestWake(); };
  $('cookPrev').onclick = function () { rewake(); if (stepIdx > 0) { stepIdx--; renderCook(); } };
  $('cookNext').onclick = function () {
    rewake();
    if (!total) { closeCook(); openLogForm(); return; }
    if (showIngs) { showIngs = false; renderCook(); return; }
    // останній крок: одразу пропонуємо відмітку «готувала»
    if (stepIdx < total - 1) { stepIdx++; renderCook(); } else { closeCook(); openLogForm(); }
  };
  // свайп мокрим пальцем: вліво — далі, вправо — назад; останній крок свайпом не закривається
  var sx = null, sy = 0, body = $('cookBody');
  body.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  body.addEventListener('touchend', function (e) {
    if (sx == null || showIngs) return;
    var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; sx = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > 50) return;
    if (dx < 0 && stepIdx < total - 1) { stepIdx++; renderCook(); }
    else if (dx > 0 && stepIdx > 0) { stepIdx--; renderCook(); }
  });
}
function openCook() {
  stepIdx = 0; showIngs = false; wakeMsg = '';
  $('cook').classList.add('open'); renderCook(); requestWake();
  $('sheet').inert = true; document.querySelector('.tabbar').inert = true;
  $('cookNext').focus({ preventScroll: true });
}
// restore: закрили кнопкою чи Esc — фокус повертається на «Готую»
function closeCook(restore) {
  if (!$('cook').classList.contains('open')) return;
  $('cook').classList.remove('open');
  $('sheet').inert = false; document.querySelector('.tabbar').inert = false;
  if (wakeLock) { wakeLock.release().catch(function () {}); wakeLock = null; }
  if (restore && $('cookBtn')) $('cookBtn').focus({ preventScroll: true });
}
document.addEventListener('keydown', function (e) {
  if ($('qv') && !$('qv').hidden) {
    if (e.key === 'Escape') closeQuick(true);
    return;
  }
  if ($('cook').classList.contains('open')) {
    // пробіл на іншій кнопці («Назад», «✕», «Інгредієнти») натискає її, а не «Далі»
    var onOther = e.key === ' ' && document.activeElement && document.activeElement.tagName === 'BUTTON' && document.activeElement.id !== 'cookNext';
    if (e.key === 'ArrowRight' || (e.key === ' ' && !onOther)) { e.preventDefault(); $('cookNext').click(); }
    else if (e.key === 'ArrowLeft') { $('cookPrev').click(); }
    else if (e.key === 'Escape') closeCook(true);
    return;
  }
  if (e.key !== 'Escape') return;
  if ($('sheet').classList.contains('open')) {
    // спершу закривається відкрита панель дій у меню, потім уся панель
    if (location.hash === '#menu' && menuUi.open) {
      var key = menuUi.open; menuUi = { open: null, mode: null, q: '', msg: '' }; renderMenu();
      var mm = $('sheet').querySelector('li[data-cell="' + key + '"] .mact'); if (mm) mm.focus();
      return;
    }
    location.hash = '';
  } else if ($('filters').classList.contains('open')) {
    $('filterBtn').click(); $('filterBtn').focus();
  }
});

// подвійний тап не повторює дію: та сама кнопка ігнорується 400 мс (крім кроків порцій, їх тиснуть поспіль)
var lastTapSig = '', lastTapAt = 0;
document.addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b || b.closest('.servings')) return;
  var sig = (b.id || '') + '|' + [].filter.call(b.attributes, function (x) { return x.name.indexOf('data-') === 0; }).map(function (x) { return x.name + '=' + x.value; }).join(',');
  if (sig === '|') return;
  var now = Date.now();
  if (sig === lastTapSig && now - lastTapAt < 400) { e.stopPropagation(); e.preventDefault(); return; }
  lastTapSig = sig; lastTapAt = now;
}, true);
