/* ---------- список ---------- */
function render() {
  var list = RECIPES.filter(passesFilters), q = norm(state.q), scores = {};
  // скільки фільтрів увімкнено: бейдж на кнопці, «Скинути» лише коли є що скидати
  var nf = ['category', 'status', 'time', 'kmin', 'kmax'].filter(function (k) { return state[k] !== ''; }).length + state.tags.length;
  $('filterN').textContent = nf; $('filterN').hidden = !nf; $('resetBtn').hidden = !nf;
  $('filterBtn').setAttribute('aria-label', 'Фільтри' + (nf ? ', увімкнено ' + nf : ''));
  if (state.fridge) {
    var have = state.q.split(/[,;\n]+/).map(norm).filter(Boolean);
    if (have.length) {
      list = list.map(function (r) { scores[r.id] = fridgeScore(r, have); return r; })
        .filter(function (r) { return scores[r.id].got.length > 0; })
        .sort(function (a, b) {
          return scores[b.id].ratio - scores[a.id].ratio || scores[a.id].miss.length - scores[b.id].miss.length;
        });
    }
  } else if (q) {
    var qp = PRODUCT_OF[q];  // запит — інша назва продукту («грецький горіх» знаходить «волоські горіхи»)
    list = list.filter(function (r) {
      return norm(r.title).indexOf(q) !== -1 ||
        (r.ingredients || []).some(function (i) { return norm(i.name).indexOf(q) !== -1 || productOf(i) === qp || productOf(i).indexOf(q) !== -1 || ingMatches(q, i.name); });
    });
  }

  $('count').textContent = RECIPES.length
    ? list.length + ' ' + plural(list.length, 'рецепт', 'рецепти', 'рецептів') + (list.length !== RECIPES.length ? ' з ' + RECIPES.length : '')
    : '';

  if (!RECIPES.length) {
    $('grid').innerHTML = '<div class="empty">Рецептів ще немає.<br>Додай файли в <code>recipes/</code> і запусти <code>python scripts/build.py</code>.</div>';
    return;
  }
  var guidesFound = q && !state.fridge ? guidesListHtml(q, false) : '';
  if (!list.length && guidesFound) {  // рецептів немає, але слово є в довіднику
    $('grid').innerHTML = guidesFound;
    syncNavFab();
    return;
  }
  if (!list.length) {
    var typed = state.q.trim();
    var msg = state.fridge
      ? 'Немає рецептів із цими продуктами. Перевір написання або додай інші через кому.'
      : 'Нічого не знайдено' + (typed ? ' за запитом «' + esc(typed) + '»' : '') + (nf ? ' з такими фільтрами' : '') + '.';
    $('grid').innerHTML = '<div class="empty"><p>' + msg + '</p><div class="empty-actions">' +
      (typed ? '<button type="button" class="icon-btn" data-empty="q">Очистити пошук</button>' : '') +
      (nf ? '<button type="button" class="icon-btn" data-empty="f">Скинути фільтри</button>' : '') + '</div></div>';
    syncNavFab();
    return;
  }
  var card = function (r) {
    var k = r.nutrition_per_serving && r.nutrition_per_serving.kcal, s = scores[r.id];
    var bits = [];
    if (totalTime(r)) bits.push(fmtTime(totalTime(r)));
    // «спробувати» стоїть на всіх нових рецептах, тож на картці показуємо лише відмінні статуси
    var status = r.status === 'улюблене' ? '<span class="badge fav">♥ улюблене</span>'
      : r.status !== 'спробувати' || r.rating ? '<span class="badge">' + esc(r.status) + (r.rating ? ' · ' + '★'.repeat(r.rating) : '') + '</span>' : '';
    var match = s ? '<div class="match"><b>є ' + s.got.length + ' з ' + (s.got.length + s.miss.length) + '</b>' +
      (s.miss.length ? ' · бракує: ' + esc(s.miss.slice(0, 4).join(', ')) + (s.miss.length > 4 ? '…' : '') : '') + '</div>' : '';
    // без фото — спокійна плашка з назвою розділу; позначка Healthy лежить на фото, щоб картки мали однакову будову
    var img = '<div class="thumb-wrap">' + (r.photo ? '<img class="thumb" loading="lazy" alt="" src="' + esc(r.photo) + '">'
      : '<span class="thumb-ph" aria-hidden="true">' + esc(r.category) + '</span>') +
      ((r.tags || []).indexOf('хелзі') !== -1 ? '<span class="card-flag">Healthy</span>' : '') + '</div>';
    var cooked = (cookLog[r.id] || []).length ? ' <span class="badge">готувала ' + cookLog[r.id].length + '×</span>' : '';
    var badges = status + cooked;
    return '<div class="card">' + img + '<div class="card-main">' +
      '<h3><button type="button" class="card-open" data-id="' + esc(r.id) + '">' + esc(r.title) + '</button></h3>' +
      (bits.length ? '<div class="meta">' + bits.join('<span>·</span>') + '</div>' : '') + nutCardHtml(r) + match + (badges ? '<div>' + badges + '</div>' : '') +
      '<div class="card-acts">' + cartChip(r) +
      '<button type="button" class="chip" data-qv="' + esc(r.id) + '" title="Швидкий перегляд" aria-label="Швидкий перегляд: ' + esc(r.title) + '">Огляд</button></div></div></div>';
  };
  // у режимі холодильника — один список за збігом, інакше розділи в порядку CATEGORIES
  if (state.fridge && Object.keys(scores).length) {
    $('grid').innerHTML = '<div class="grid">' + list.map(card).join('') + '</div>';
    syncNavFab();
    return;
  }
  var filtered = q || state.category || state.status || state.time || state.kmin !== '' || state.kmax !== '' || state.tags.length;
  $('grid').innerHTML = (filtered ? '' : tocHtml(list)) + CATEGORIES.map(function (c) {
    var items = list.filter(function (r) { return r.category === c; });
    if (!items.length) return '';
    // згортання діє лише без пошуку й фільтрів, щоб результати не ховались
    var sid = 'sec-' + CATEGORIES.indexOf(c);
    return '<section class="group sec' + (!filtered && isFolded(sid) ? ' folded' : '') + '" id="' + sid + '">' +
      secHead(TOC_EMOJI[c] || '🍴', cap(c), items.length, !filtered, null, filtered ? null : sid) +
      '<div class="fold-body">' +
      (CATEGORY_HINTS[c] ? '<p class="group-hint">' + CATEGORY_HINTS[c] + '</p>' : '') +
      subGroups(c, items).map(function (g) {
        if (!g.name) return '<div class="grid">' + g.items.map(card).join('') + '</div>';
        return '<div class="sub' + (!filtered && isFolded(g.anchor) ? ' folded' : '') + '">' +
          '<h3 class="sub-title" id="' + g.anchor + '"' + (filtered ? '' : ' data-fold="' + g.anchor + '"') + '>' + esc(cap(g.name)) + ' <span>' + g.items.length + '</span>' +
          (filtered ? '' : foldBtn(g.anchor, cap(g.name))) + '</h3>' +
          '<div class="grid fold-body">' + g.items.map(card).join('') + '</div></div>';
      }).join('') + '</div></section>';
  }).join('') + guidesListHtml(q, !filtered);
  syncNavFab();
}

// згорнуті розділи й підрозділи (id якоря) — лише до перезавантаження: щоразу книга відкривається розгорнутою
var folded = [];
dropKey('folded');
function isFolded(id) { return folded.indexOf(id) !== -1; }
function foldBtn(id, title) {
  return '<button type="button" class="fold-ico" data-fold-btn aria-expanded="' + !isFolded(id) + '" aria-label="Згорнути або розгорнути: ' + esc(title) + '">▾</button>';
}
function setFolded(id, on) {
  var i = folded.indexOf(id);
  if (on && i === -1) folded.push(id); else if (!on && i !== -1) folded.splice(i, 1);
  var el = $(id), box = el && (el.classList.contains('sub-title') ? el.parentNode : el);
  if (box) {
    box.classList.toggle('folded', on);
    var b = box.querySelector('.fold-ico'); if (b) b.setAttribute('aria-expanded', String(!on));
  }
}
// перехід до розділу чи підрозділу: спершу розгорнути його й батьківський розділ
function jumpTo(id) {
  var t = $(id); if (!t) return;
  var sec = t.closest('section.sec');
  if (sec && sec.classList.contains('folded')) setFolded(sec.id, false);
  if (t.classList.contains('sub-title') && isFolded(id)) setFolded(id, false);
  t.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// кнопка навігації: панель зі списком розділів і підрозділів, що зараз на сторінці
function syncNavFab() { $('navFab').hidden = !$('grid').querySelector('section.sec'); renderSide(); }

// бічне меню на широкому екрані: дерево розділів і підрозділів; поточний підсвічується під час прокрутки
function navModel() {
  return Array.prototype.map.call($('grid').querySelectorAll('section.sec'), function (s) {
    var h = s.querySelector('.sec-head');
    return {
      id: s.id, emoji: h.querySelector('.sec-emoji').textContent, title: h.querySelector('.group-title').textContent,
      n: h.querySelector('.sec-count').textContent.split(' ')[0],
      subs: Array.prototype.map.call(s.querySelectorAll('.sub-title'), function (t) {
        var n = t.querySelector('span');
        return { id: t.id, title: t.firstChild.textContent.trim(), n: n ? n.textContent : '' };
      })
    };
  });
}
var sideOpen = null;  // розділ, розгорнутий у бічному меню вручну
function renderSide() {
  var secs = navModel(), side = $('sideNav');
  document.querySelector('main').classList.toggle('has-side', secs.length > 0);
  if (!secs.length) { side.innerHTML = ''; return; }
  side.innerHTML = '<p class="side-h">Розділи</p><div class="side-top">' + ($('toc') ? '<button type="button" data-side-go="toc">Зміст</button>' : '') +
    (secs.some(function (s) { return s.subs.length; }) ? '<button type="button" data-side="fold" title="Згорнути всі розділи">Згорнути все</button><button type="button" data-side="unfold" title="Розгорнути всі розділи">Розгорнути</button>' : '') + '</div>' +
    '<ul class="side-list">' + secs.map(function (s) {
      return '<li data-side-sec="' + s.id + '"><div class="side-row"><button type="button" class="side-sec" data-side-go="' + s.id + '">' + esc(s.title) + '<span class="n">' + esc(s.n) + '</span></button>' +
        (s.subs.length ? '<button type="button" class="side-tw" data-side-tw="' + s.id + '" aria-label="Підрозділи: ' + esc(s.title) + '">▸</button>' : '') + '</div>' +
        (s.subs.length ? '<ul class="side-subs">' + s.subs.map(function (t) {
          return '<li><button type="button" class="side-sub" data-side-go="' + t.id + '">' + esc(t.title) + '<span class="n">' + esc(t.n) + '</span></button></li>';
        }).join('') + '</ul>' : '') + '</li>';
    }).join('') + '</ul>';
  syncHeaderH(); spySide();
}
// поточний розділ і підрозділ — останні, чий заголовок уже пройшов під шапку
function spySide() {
  var side = $('sideNav'); if (!side.firstChild || !side.offsetParent) return;
  // поточним вважається те, що вже у верхній третині екрана, а не лише те, що сховалось під шапку
  var top = document.querySelector('header.top').offsetHeight + window.innerHeight / 3, cur = null, curSub = null;
  $('grid').querySelectorAll('section.sec').forEach(function (s) { if (s.getBoundingClientRect().top <= top) cur = s.id; });
  if (cur) $(cur).querySelectorAll('.sub-title').forEach(function (t) { if (t.getBoundingClientRect().top <= top) curSub = t.id; });
  side.querySelectorAll('[data-side-sec]').forEach(function (li) {
    var id = li.getAttribute('data-side-sec'), open = id === cur || id === sideOpen;
    li.classList.toggle('cur', id === cur); li.classList.toggle('open', open);
    var tw = li.querySelector('.side-tw'); if (tw) tw.setAttribute('aria-expanded', String(open));
  });
  side.querySelectorAll('.side-sub').forEach(function (b) { b.classList.toggle('cur', b.getAttribute('data-side-go') === curSub); });
  var c = side.querySelector('.side-sub.cur') || side.querySelector('li.cur > .side-row');
  if (c) { var r = c.getBoundingClientRect(), sr = side.getBoundingClientRect(); if (r.top < sr.top || r.bottom > sr.bottom) c.scrollIntoView({ block: 'nearest' }); }
}
function syncHeaderH() { document.documentElement.style.setProperty('--hdr', document.querySelector('header.top').offsetHeight + 'px'); }
var spyQueued = false;
window.addEventListener('scroll', function () {
  if (spyQueued) return; spyQueued = true;
  requestAnimationFrame(function () { spyQueued = false; spySide(); });
}, { passive: true });
window.addEventListener('resize', function () { syncHeaderH(); spySide(); });
$('sideNav').addEventListener('click', function (e) {
  var go = e.target.closest('[data-side-go]'), tw = e.target.closest('[data-side-tw]'), a = e.target.closest('[data-side]');
  if (tw) { var id = tw.getAttribute('data-side-tw'); sideOpen = sideOpen === id ? null : id; spySide(); return; }
  if (go) { jumpTo(go.getAttribute('data-side-go')); return; }
  if (a) $('grid').querySelectorAll('[data-fold]').forEach(function (el) { setFolded(el.getAttribute('data-fold'), a.getAttribute('data-side') === 'fold'); });
});
function openNav() {
  var secs = Array.prototype.slice.call($('grid').querySelectorAll('section.sec'));
  $('navPanel').innerHTML = '<div class="nav-top"><button type="button" data-nav="top">↑ На початок</button>' +
    ($('toc') ? '<button type="button" data-nav="toc">Зміст</button>' : '') +
    (secs.some(function (s) { return s.querySelector('[data-fold]'); })
      ? '<button type="button" data-nav="fold">Згорнути все</button><button type="button" data-nav="unfold">Розгорнути все</button>' : '') + '</div>' +
    secs.map(function (s) {
      var h = s.querySelector('.sec-head'), subs = s.querySelectorAll('.sub-title');
      return '<button type="button" class="nav-sec" data-nav-go="' + s.id + '">' + h.querySelector('.sec-emoji').textContent + ' ' +
        esc(h.querySelector('.group-title').textContent) + '<span class="n">' + esc(h.querySelector('.sec-count').textContent.split(' ')[0]) + '</span></button>' +
        (subs.length ? '<div class="nav-subs">' + Array.prototype.map.call(subs, function (t) {
          var n = t.querySelector('span');
          return '<button type="button" class="nav-sub" data-nav-go="' + t.id + '">' + esc(t.firstChild.textContent.trim()) + ' <span>' + (n ? n.textContent : '') + '</span></button>';
        }).join('') + '</div>' : '');
    }).join('');
  $('navOv').hidden = false; $('navFab').setAttribute('aria-expanded', 'true');
  var f = $('navPanel').querySelector('button'); if (f) f.focus({ preventScroll: true });
}
function closeNav(restore) {
  if ($('navOv').hidden) return;
  $('navOv').hidden = true; $('navFab').setAttribute('aria-expanded', 'false');
  if (restore) $('navFab').focus({ preventScroll: true });
}
$('navFab').addEventListener('click', function () { $('navOv').hidden ? openNav() : closeNav(true); });
$('navOv').addEventListener('click', function (e) {
  if (e.target === this) { closeNav(true); return; }
  var go = e.target.closest('[data-nav-go]'), b = e.target.closest('[data-nav]');
  if (go) { closeNav(); jumpTo(go.getAttribute('data-nav-go')); return; }
  if (!b) return;
  var a = b.getAttribute('data-nav');
  if (a === 'top') { closeNav(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  else if (a === 'toc') { closeNav(); jumpTo('toc'); }
  else {
    $('grid').querySelectorAll('[data-fold]').forEach(function (el) { setFolded(el.getAttribute('data-fold'), a === 'fold'); });
    closeNav(); if (a === 'fold' && $('toc')) jumpTo('toc');
  }
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('navOv').hidden) closeNav(true); });

// заголовок розділу: плашка з емодзі, назвою й кількістю; «↑ Зміст» лише коли зміст показано
function secHead(emoji, title, n, withUp, forms, foldId) {
  forms = forms || ['рецепт', 'рецепти', 'рецептів'];
  return '<header class="sec-head"' + (foldId ? ' data-fold="' + foldId + '"' : '') + '><span class="sec-emoji" aria-hidden="true">' + emoji + '</span>' +
    '<h2 class="group-title">' + esc(title) + '</h2>' +
    '<span class="sec-count">' + n + ' ' + plural(n, forms[0], forms[1], forms[2]) + '</span>' +
    (withUp ? '<button type="button" class="sec-up" data-jump="toc" aria-label="Повернутися до змісту">↑ <span>Зміст</span></button>' : '') +
    (foldId ? foldBtn(foldId, title) : '') +
    '</header>';
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// Підрозділи категорії в порядку SUBCATEGORIES; без підрозділів — одна група без назви
function subGroups(c, items) {
  var subs = SUBCATEGORIES[c], ci = CATEGORIES.indexOf(c);
  if (!subs) return [{ name: null, items: items }];
  var names = subs.concat(['інше']);
  return names.map(function (name, j) {
    return {
      name: name, anchor: 'sec-' + ci + '-' + j,
      items: items.filter(function (r) { return (subs.indexOf(r.subcategory) === -1 ? 'інше' : r.subcategory) === name; })
    };
  }).filter(function (g) { return g.items.length; });
}

// Зміст: картка на розділ — фото страви з розділу, підрозділи, три приклади; без пошуку й фільтрів
var TOC_EMOJI = { 'сніданки': '🍳', 'супи': '🍲', 'салати': '🥗', 'закуски': '🧀', 'основні': '🍽️', 'соуси': '🥣',
  'випічка': '🥖', 'десерти': '🍰', 'напої': '🥤', 'заготовки': '🫙', 'основи': '🥄' };
var DAY_NO = Math.floor(Date.now() / 864e5);  // фото розділу змінюється раз на день
// зміст-мозаїка: розмір плитки за кількістю рецептів; великі показують найбільші підрозділи, решта — у бічному меню
function tocCard(o) {
  var size = o.count >= 200 ? 'big' : o.count >= 100 ? 'mid' : 'small';
  var cover = o.photo ? '<img src="' + esc(o.photo) + '" alt="" loading="lazy">' : '<span class="toc-emoji" aria-hidden="true">' + o.emoji + '</span>';
  var top = o.subs.slice().sort(function (x, y) { return y.count - x.count; }).slice(0, size === 'big' ? 6 : size === 'mid' ? 3 : 0);
  var rest = o.subs.length - top.length;
  return '<article class="toc-tile ' + size + '">' +
    '<button type="button" class="toc-cover" data-jump="' + o.jump + '" aria-label="До розділу «' + esc(o.title) + '»">' + cover + '</button>' +
    '<div class="toc-cap">' +
      '<button type="button" class="toc-title" data-jump="' + o.jump + '">' + esc(o.title) + ' <span class="n">' + o.count + '</span></button>' +
      (top.length ? '<p class="toc-line">' + top.map(function (s) {
        return '<button type="button" class="toc-link" data-jump="' + s.jump + '">' + esc(s.name) + '</button>';
      }).join('<span class="sep">·</span>') + (rest > 0 ? '<span class="sep">·</span><button type="button" class="toc-link more" data-jump="' + o.jump + '">ще ' + rest + '</button>' : '') + '</p>'
        : o.subs.length ? '<p class="toc-line">' + o.subs.length + ' ' + plural(o.subs.length, 'підрозділ', 'підрозділи', 'підрозділів') + '</p>' : '') +
    '</div></article>';
}
function tocHtml(list) {
  var cards = CATEGORIES.map(function (c) {
    var items = list.filter(function (r) { return r.category === c; });
    if (!items.length) return '';
    var groups = subGroups(c, items), withPhoto = items.filter(function (r) { return r.photo; });
    var cover = withPhoto.length ? withPhoto[DAY_NO % withPhoto.length] : null;
    // приклади: по одній страві з кожного підрозділу по черзі, обкладинка першою
    var pool = groups.map(function (g) { return g.items.slice(); }), ex = cover ? [cover] : [];
    for (var k = 0; ex.length < 3 && pool.some(function (p) { return p.length; }); k++) {
      var p = pool[k % pool.length], r = p.shift();
      if (r && ex.indexOf(r) === -1) ex.push(r);
    }
    return tocCard({
      title: cap(c), count: items.length, jump: 'sec-' + CATEGORIES.indexOf(c), emoji: TOC_EMOJI[c] || '🍴',
      photo: cover && cover.photo,
      subs: groups[0].name ? groups.map(function (g) { return { name: g.name, count: g.items.length, jump: g.anchor }; }) : [],
      examples: ex.map(function (r) { return { title: r.title, href: '#' + r.id }; })
    });
  }).join('');
  var sections = [];
  GUIDES.forEach(function (g) { if (sections.indexOf(g.section) === -1) sections.push(g.section); });
  cards += sections.map(function (s, i) {
    var items = GUIDES.filter(function (g) { return g.section === s; });
    var pic = null;  // обкладинка довідника — фото рецепта, на який посилаються статті
    items.some(function (g) { return (g.related || []).some(function (id) { if (BY_ID[id] && BY_ID[id].photo) { pic = BY_ID[id].photo; return true; } }); });
    return tocCard({
      title: 'Довідник: ' + s, count: items.length, jump: 'guides-' + i, emoji: '📖', photo: pic, subs: [],
      examples: items.slice(0, 3).map(function (g) { return { title: g.title, href: '#g/' + g.id }; })
    });
  }).join('');
  return '<nav class="toc" id="toc" aria-label="Зміст"><h2 class="group-title">Зміст</h2><div class="toc-grid">' + cards + '</div></nav>';
}

// Довідник: статті з теорії, групами за section, нижче рецептів
function guidesListHtml(q, withUp) {
  if (state.fridge) return '';
  var list = GUIDES.filter(function (g) {
    return !q || norm(g.title).indexOf(q) !== -1 || norm(g.body).indexOf(q) !== -1;
  });
  if (!list.length) return '';
  var sections = [];
  list.forEach(function (g) { if (sections.indexOf(g.section) === -1) sections.push(g.section); });
  return sections.map(function (s) {
    var items = list.filter(function (g) { return g.section === s; });
    return '<section class="group sec" id="guides-' + sections.indexOf(s) + '">' +
      secHead('📖', 'Довідник: ' + s, items.length, withUp, ['стаття', 'статті', 'статей']) +
      '<p class="group-hint">Теорія і техніки. Рецепти, де це застосовується, — у кожній статті</p>' +
      '<div class="guide-list">' + items.map(function (g) {
        return '<a class="guide-link" href="#g/' + esc(g.id) + '"><span class="n">' + g.order + '</span>' + esc(g.title) + '</a>';
      }).join('') + '</div></section>';
  }).join('');
}
$('grid').addEventListener('click', function (e) {
  var em = e.target.closest('[data-empty]');
  if (em) {
    if (em.getAttribute('data-empty') === 'q') { $('q').value = ''; state.q = ''; render(); $('q').focus(); }
    else { $('resetBtn').click(); }
    return;
  }
  var j = e.target.closest('[data-jump]');
  if (j) { jumpTo(j.getAttribute('data-jump')); return; }
  var fd = e.target.closest('[data-fold]');
  if (fd) { var fid = fd.getAttribute('data-fold'); setFolded(fid, !isFolded(fid)); return; }
  var b = e.target.closest('[data-cart]');
  if (b) { toggleCart(b.getAttribute('data-cart')); syncCartChips(); return; }
  var qv = e.target.closest('[data-qv]');
  if (qv) { openQuick(qv.getAttribute('data-qv'), qv); return; }
  var c = e.target.closest('.card-open'); if (c) location.hash = encodeURIComponent(c.getAttribute('data-id'));
});
