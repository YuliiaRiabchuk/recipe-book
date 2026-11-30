"""Набір А: справжня книга з репозиторію, зібрана конвеєром, — каталог, усі рецепти, меню на тиждень, покупки."""
import re

import pytest
from playwright.sync_api import expect

from conftest import REPO, card

TOTAL = len(list((REPO / "recipes").glob("*.md")))
GOAL = {"kcal": 1500, "protein": 100, "fat": 50}  # ціль за замовчуванням на сторінці


@pytest.fixture
def book_page(page, real_book):
    page.goto(real_book.url)
    page.locator("#grid .card").first.wait_for()
    return page


def shown_count(page):
    """Скільки рецептів показано: число з рядка «N рецептів з M»."""
    return int(re.match(r"\d+", page.locator("#count").inner_text()).group())


# ---------- каталог ----------

def test_page_shows_every_recipe_from_the_repository(book_page):
    assert shown_count(book_page) == TOTAL
    expect(book_page.locator("#grid .card")).to_have_count(TOTAL)
    titles = book_page.locator("#grid .card-open").all_inner_texts()
    assert len(set(titles)) == TOTAL, "на сторінці є рецепти з однаковою назвою"


def test_photos_of_dishes_load(book_page):
    broken = book_page.locator("#grid img.thumb").evaluate_all("""async imgs => {
        const bad = [];
        for (const src of [...new Set(imgs.map(i => i.getAttribute('src')))]) {
            const r = await fetch(src, { method: 'HEAD' });
            if (!r.ok) bad.push(src);
        }
        return bad;
    }""")
    assert not broken, f"фото не відкриваються: {broken[:10]}"


def test_search_by_title_and_by_ingredient(book_page):
    page = book_page
    title = page.locator("#grid .card-open").nth(TOTAL // 2).inner_text()
    page.locator("#grid .card-open").nth(TOTAL // 2).click()
    ingredient = page.locator("#ingList li > span:first-child").first.evaluate("e => e.firstChild.textContent.trim()")
    page.locator("#backBtn").click()

    page.locator("#q").fill(title)
    expect(card(page, title)).to_be_visible()
    assert shown_count(page) < TOTAL

    page.locator("#q").fill(ingredient)
    expect(card(page, title)).to_be_visible()
    page.locator("#q").fill("")
    assert shown_count(page) == TOTAL


def test_category_filter_shows_only_that_category(book_page):
    page = book_page
    page.locator("#filterBtn").click()
    option = page.locator("#fCategory option", has_text="супи")
    expected = int(re.search(r"\((\d+)\)", option.inner_text()).group(1))
    page.locator("#fCategory").select_option("супи")
    assert shown_count(page) == expected
    expect(page.locator("#grid .card")).to_have_count(expected)
    expect(page.locator("#grid section.sec:has(.card)")).to_have_count(1)
    page.locator("#resetBtn").click()
    assert shown_count(page) == TOTAL


def test_time_and_calorie_filters_narrow_the_list(book_page):
    page = book_page
    page.locator("#filterBtn").click()
    page.locator("#fTime").select_option("15")
    quick = shown_count(page)
    assert 0 < quick < TOTAL
    page.locator("#fKmin").fill("300")
    page.locator("#fKmax").fill("400")
    both = shown_count(page)
    assert 0 < both < quick
    expect(page.locator("#filterN")).to_have_text("3")
    page.locator("#resetBtn").click()
    assert shown_count(page) == TOTAL


def test_fridge_mode_ranks_recipes_by_products_at_hand(book_page):
    page = book_page
    page.locator("#fridgeBtn").click()
    page.locator("#q").fill("яйця, сир кисломолочний, борошно")
    first = page.locator("#grid .card").first
    expect(first.locator(".match")).to_contain_text("є ")
    got = [int(re.search(r"є (\d+) з (\d+)", t).group(1)) / int(re.search(r"є (\d+) з (\d+)", t).group(2))
           for t in page.locator("#grid .card .match").all_inner_texts()]
    assert 0 < len(got) < TOTAL
    assert got == sorted(got, reverse=True), "рецепти не впорядковані за часткою наявних продуктів"


# ---------- кожен рецепт ----------

def test_every_recipe_opens_by_its_link_with_ingredients_and_steps(book_page):
    problems = book_page.evaluate("""async () => {
        const cards = [...document.querySelectorAll('#grid .card-open')].map(b => [b.dataset.id, b.textContent]);
        const ids = new Set(cards.map(c => c[0])), bad = [], guides = new Set();
        const go = hash => new Promise(done => {
            addEventListener('hashchange', () => setTimeout(done, 0), { once: true });
            location.hash = hash;
        });
        const sheet = document.getElementById('sheet');
        for (const [id, title] of cards) {
            await go(id);
            const h2 = sheet.querySelector('h2');
            if (!sheet.classList.contains('open') || !h2 || h2.textContent !== title) { bad.push(id + ': не відкрився'); continue; }
            if (!sheet.querySelector('#ingList li')) bad.push(id + ': немає інгредієнтів');
            if (!sheet.querySelector('ol.steps li')) bad.push(id + ': немає кроків');
            if (!sheet.querySelector('#notesSec') || !sheet.querySelector('#logSec')) bad.push(id + ': немає нотаток або журналу');
            for (const a of sheet.querySelectorAll('article a[href^="#"]')) {
                const target = decodeURIComponent(a.getAttribute('href').slice(1));
                if (target.startsWith('g/')) guides.add(target);
                else if (!ids.has(target)) bad.push(id + ': посилання на рецепт, якого немає: ' + target);
            }
        }
        for (const g of guides) {
            await go(g);
            if (!sheet.querySelector('article.guide h2')) bad.push(g + ': стаття довідника не відкрилась');
        }
        return bad;
    }""")
    assert not problems, f"{len(problems)} проблем:\n" + "\n".join(problems[:30])


def test_every_guide_article_opens_from_the_catalogue(book_page):
    page = book_page
    links = page.locator('#grid a[href^="#g/"]').evaluate_all("els => els.map(e => [e.getAttribute('href'), e.textContent.trim()])")
    assert len(links) == len(list((REPO / "guides").glob("*.md")))
    for href, _ in links:
        page.goto(page.url.split("#")[0] + href)
        expect(page.locator("#sheet article.guide h2").first).not_to_be_empty()


# ---------- меню на тиждень ----------

def read_menu(page):
    """Меню так, як його видно: по днях — підсумок і назви страв."""
    return page.locator("#sheet section.day").evaluate_all("""days => days.map(d => ({
        total: d.querySelector('h3 .k').innerText,
        dishes: [...d.querySelectorAll('li[data-cell]')].map(li => (li.querySelector('.mtitle') || {}).innerText || null)
    }))""")


def day_totals(text):
    m = re.search(r"(\d+) ккал · Б (\d+) · Ж (\d+) · В (\d+)", text)
    assert m, f"у підсумку дня немає КБЖВ: {text!r}"
    return dict(zip(("kcal", "protein", "fat", "carbs"), map(int, m.groups())))


def generate(page):
    page.locator("#goalGen").click()
    page.locator("#sheet section.day").first.wait_for()
    page.wait_for_timeout(450)  # та сама кнопка не спрацьовує двічі за 400 мс
    return read_menu(page)


@pytest.fixture
def menu_page(page, real_book):
    page.goto(real_book.url + "#menu")
    page.locator("#goalGen").wait_for()
    return page


def test_generated_week_is_full_varied_and_close_to_the_goal(menu_page):
    for _ in range(3):
        days = generate(menu_page)
        dishes = [t for d in days for t in d["dishes"]]
        assert len(days) == 7 and all(dishes), "у меню є порожні клітинки"
        assert len(set(dishes)) == 21, "страва повторюється протягом тижня"
        totals = [day_totals(d["total"]) for d in days]
        # межі взято з 30 генерацій на книзі листопада 2026: калорії відхилялись до 72 ккал, білок був не нижче 100 г,
        # жир доходив до 54 г (ціль 50), найменший білок прийому їжі — 24 г
        off = [t["kcal"] for t in totals if abs(t["kcal"] - GOAL["kcal"]) > GOAL["kcal"] * 0.05]
        assert len(off) <= 1, f"калорії більш ніж одного дня поза ціллю ±5 %: {off}"
        assert all(abs(t["kcal"] - GOAL["kcal"]) <= GOAL["kcal"] * 0.08 for t in totals), [t["kcal"] for t in totals]
        assert all(t["protein"] >= GOAL["protein"] * 0.95 for t in totals), [t["protein"] for t in totals]
        assert all(t["fat"] <= GOAL["fat"] * 1.12 for t in totals), [t["fat"] for t in totals]
        # білок рівномірно: у кожному прийомі їжі, а не лише разом за день
        per_meal = [int(x) for x in re.findall(r"Б (\d+)", " ".join(menu_page.locator("#sheet li[data-cell] .mnut").all_inner_texts()))]
        assert len(per_meal) == 21 and min(per_meal) >= 20, sorted(per_meal)[:5]


def test_changed_goal_moves_the_week_to_the_new_calories(menu_page):
    page = menu_page
    for key, value in {"kcal": "2000", "protein": "130", "fat": "65", "carbs": "220"}.items():
        page.locator(f'[data-goal="{key}"]').fill(value)
        page.locator(f'[data-goal="{key}"]').press("Tab")
    totals = [day_totals(d["total"]) for d in generate(page)]
    assert all(abs(t["kcal"] - 2000) <= 200 for t in totals), [t["kcal"] for t in totals]


def test_disliked_dishes_are_not_offered(menu_page, real_book):
    page = menu_page
    first = [t for d in generate(page) for t in d["dishes"]]
    ids = page.locator("#sheet .mtitle").evaluate_all("els => els.map(e => e.dataset.view)")
    # кожну страву цього тижня відмічено в журналі як невдалу з оцінкою 1
    log = {i: [{"ts": n + 1, "date": "2026-11-01", "result": "не вдався", "rating": 1, "tags": [], "comment": ""}] for n, i in enumerate(ids)}
    page.evaluate("log => localStorage.setItem('cookLog', JSON.stringify(log))", log)
    page.reload()
    page.locator("#goalGen").wait_for()
    for _ in range(2):
        again = [t for d in generate(page) for t in d["dishes"]]
        assert not set(again) & set(first), "у меню потрапила страва, яка не сподобалась"


def test_dish_chosen_by_hand_stays_when_the_week_is_regenerated(menu_page):
    page = menu_page
    generate(page)
    cell = page.locator('#sheet li[data-cell="2-1"]')
    cell.locator('[data-act="pick"]').click()
    page.locator("#mSearch").fill("борщ")
    choice = page.locator("#mRes [data-pick]").first
    title = choice.locator(".t").inner_text()
    choice.click()
    expect(cell.locator(".mtitle")).to_have_text(title)
    for _ in range(2):
        days = generate(page)
        assert days[2]["dishes"][1] == title


def test_menu_survives_reload(menu_page):
    before = generate(menu_page)
    menu_page.reload()
    menu_page.locator("#sheet section.day").first.wait_for()
    assert read_menu(menu_page) == before


def test_replacing_one_dish_keeps_the_others(menu_page):
    page = menu_page
    before = [t for d in generate(page) for t in d["dishes"]]
    page.locator('#sheet li[data-cell="0-0"] [data-act="regen"]').click()
    after = [t for d in read_menu(page) for t in d["dishes"]]
    assert after[1:] == before[1:]
    assert after[0] and after[0] != before[0]


# ---------- покупки з меню ----------

def test_week_menu_becomes_one_shopping_list(menu_page):
    page = menu_page
    generate(page)
    page.locator("#menuShop").click()
    expect(page.locator("#sheet .cart-list")).to_contain_text("21 страва, порції в меню")
    rows = page.locator("#sheet ul.shop li").evaluate_all(
        "els => els.map(e => [e.className.includes('shop-dept'), e.querySelector('.what') ? e.querySelector('.what').firstChild.textContent.trim() : e.textContent.trim(),"
        " e.querySelector('.q') ? e.querySelector('.q').textContent.trim() : ''])")
    depts = [name for is_dept, name, _ in rows if is_dept]
    items = [(name, qty) for is_dept, name, qty in rows if not is_dept]
    assert len(depts) >= 4 and len(depts) == len(set(depts)), depts
    assert len(items) >= 30
    assert rows[0][0], "список не починається з назви відділу"
    # один продукт в одній одиниці — один рядок
    unit = lambda q: re.sub(r"^[<\d\s,. ]+", "", q).replace("кг", "г").replace(" л", " мл")
    keys = [(name, unit(qty)) for name, qty in items]
    dup = {k for k in keys if keys.count(k) > 1}
    assert not dup, f"продукт повторюється у списку: {dup}"
    names = {name for name, _ in items}
    assert not names & {"вода", "сіль"}, "у списку покупок є вода або сіль"


def test_new_week_starts_with_no_items_marked_as_bought(menu_page):
    page = menu_page
    generate(page)
    page.locator("#menuShop").click()
    page.locator("#sheet ul.shop").wait_for()
    for i in range(3):
        page.locator("#sheet ul.shop li:not(.done) input").first.click()  # рядок після позначки переїжджає вниз
        expect(page.locator("#sheet ul.shop li.done")).to_have_count(i + 1)
    expect(page.locator("#sheet ul.shop li.done")).to_have_count(3)
    page.locator("#sheet a", has_text="Меню на тиждень").click()
    generate(page)
    page.goto(page.url.split("#")[0] + "#cart")
    page.locator("#sheet ul.shop").wait_for()
    expect(page.locator("#sheet ul.shop li.done")).to_have_count(0)


def test_same_seed_gives_the_same_week(page, real_book, browser):
    def week(target, seed):
        target.goto(real_book.url + f"?seed={seed}#menu")
        target.locator("#goalGen").wait_for()
        return generate(target)
    first = week(page, 7)
    other = browser.new_page()
    other.on("dialog", lambda d: d.accept())  # «Підібрати меню заново?»
    assert week(other, 7) == first
    assert week(other, 8) != first
    other.close()
