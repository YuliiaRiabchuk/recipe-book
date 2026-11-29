"""Набір Г: стан у браузері — кошик, меню, журнал готування — переживає перезавантаження і зміну версій сторінки."""
import json

import pytest
from playwright.sync_api import expect

from conftest import FIXTURES, card, open_recipe

SNAPSHOTS = sorted((FIXTURES / "storage").glob("*.json"))


def seed_storage(page, values):
    """Кладе значення в localStorage до першого скрипта сторінки, один раз (перезавантаження їх не перезаписує)."""
    page.add_init_script("""(values => {
        if (sessionStorage.getItem('__seeded')) return;
        sessionStorage.setItem('__seeded', '1');
        for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
    })(%s)""" % json.dumps(values))


def shop_row(page, name):
    return page.locator("#sheet ul.shop li:not(.shop-dept)").filter(has=page.locator(".what", has_text=name))


# ---------- перезавантаження ----------

def test_cart_and_shopping_marks_survive_reload(page, small_book):
    page.goto(small_book.url)
    card(page, "Салат овочевий тестовий").get_by_role("button", name="Додати в кошик").click()
    page.locator("#cartBtn").click()
    page.locator("#shopAddIn").fill("молоко 1 л")
    page.locator("#shopAddIn").press("Enter")
    shop_row(page, "фета").locator("input").check()
    expect(page.locator("#sheet")).to_contain_text("лишилось 4 з 5")

    page.reload()
    expect(page.locator("#cartN")).to_have_text("1")
    expect(page.locator("#sheet .cart-list")).to_contain_text("Салат овочевий тестовий")
    expect(shop_row(page, "фета").locator("input")).to_be_checked()
    expect(shop_row(page, "молоко").locator(".q")).to_have_text("1 л")
    expect(page.locator("#sheet")).to_contain_text("лишилось 4 з 5")
    page.locator("#backBtn").click()
    expect(card(page, "Салат овочевий тестовий").get_by_role("button", name="Прибрати з кошика")).to_be_visible()


def test_cooking_log_survives_reload_and_shows_on_the_card(page, small_book):
    open_recipe(page, small_book, "kasha-hrechana")
    page.locator('[data-quick="вдався"]').click()
    page.locator('[data-star="4"]').click()
    page.locator("#logTag").fill("на сніданок")
    page.locator("#logComment").fill("Більше масла")
    page.locator("#logSave").click()
    expect(page.locator("#logSec h4")).to_have_text("Готувала · 1")

    page.reload()
    entry = page.locator("#logSec ul.log li")
    expect(entry).to_have_count(1)
    expect(entry.locator(".log-res")).to_have_text("вдався")
    expect(entry.locator(".stars")).to_have_attribute("aria-label", "оцінка 4 з 5")
    expect(entry.locator(".badge")).to_have_text("на-сніданок")
    expect(entry.locator(".log-comment")).to_have_text("Більше масла")
    page.locator("#backBtn").click()
    expect(card(page, "Каша гречана тестова")).to_contain_text("готувала 1×")


def test_theme_survives_reload(page, small_book):
    page.goto(small_book.url)
    before = page.locator("html").get_attribute("data-theme")
    page.locator("#themeBtn").click()
    chosen = page.locator("html").get_attribute("data-theme")
    assert chosen != before
    page.reload()
    assert page.locator("html").get_attribute("data-theme") == chosen


# ---------- дані, збережені попередніми версіями сторінки ----------

@pytest.mark.parametrize("snapshot", SNAPSHOTS, ids=lambda p: p.stem)
def test_page_opens_state_saved_by_an_earlier_version(page, small_book, snapshot):
    state = json.loads(snapshot.read_text(encoding="utf-8"))
    seed_storage(page, state)
    # позначки «куплено» до переходу на продукти записані за старими ключами: вони зникають, решта стану лишається
    bought_survives = "фета|u:г" in state["cartBought"]

    # кошик: три рецепти, один видалений і меню на тиждень
    page.goto(small_book.url + "#cart")
    cart = page.locator("#sheet .cart-list")
    expect(cart.locator("li")).to_have_count(5)
    expect(cart.locator("li", has_text="Каша гречана тестова").locator("output")).to_have_text("3 порції")
    expect(cart.locator("li", has_text="Чизкейк тестовий").locator("output")).to_have_text("форма 20 см")
    expect(cart.locator("li", has_text="Меню на тиждень")).to_contain_text("6 страв")
    expect(cart.locator(".gone")).to_have_text("Рецепт видалено")
    expect(shop_row(page, "фета").locator("input")).to_be_checked(checked=bought_survives)
    expect(shop_row(page, "серветки")).to_contain_text("додано вручну")
    expect(shop_row(page, "молоко").locator(".q")).to_have_text("1 л")
    # гречка: 3 порції з кошика (300 г) + сніданок у меню на 4 порції (400 г)
    expect(shop_row(page, "гречка").locator(".q")).to_have_text("700 г")

    # меню: ціль, люди, дати й страви на своїх місцях
    page.locator("#sheet a", has_text="Меню на тиждень").click()
    expect(page.locator('[data-goal="kcal"]')).to_have_value("1800")
    expect(page.locator('[data-goal="protein"]')).to_have_value("120")
    expect(page.locator('[data-goal="weight"]')).to_have_value("70")
    expect(page.locator("#goalPeople")).to_have_value("3")
    expect(page.locator("#goalStart")).to_have_value("2026-11-23")
    days = page.locator("#sheet section.day")
    expect(days).to_have_count(7)
    expect(days.nth(0).locator("h3")).to_contain_text("Понеділок")
    expect(days.nth(0).locator("h3")).to_contain_text("23.11")
    assert days.nth(0).locator(".mtitle").all_inner_texts() == [
        "Каша гречана тестова", "Суп сочевичний тестовий", "Котлети курячі тестові"]
    # порція 1¼ зі знімка видна як вага тарілки
    expect(days.nth(0).locator("li").nth(0)).to_contain_text("тарілка ≈ 390 г")
    expect(days.nth(1).locator(".gone")).to_have_text("Рецепт видалено")
    expect(days.nth(6).locator(".mtitle")).to_have_text("Котлети курячі тестові")
    expect(days.nth(2).locator(".mempty")).to_have_count(3)

    # журнал готування
    open_recipe(page, small_book, "kasha-hrechana")
    entry = page.locator("#logSec ul.log li")
    expect(entry).to_have_count(1)
    expect(entry).to_contain_text("27.11.2026")
    expect(entry.locator(".stars")).to_have_attribute("aria-label", "оцінка 5 з 5")
    expect(entry.locator(".badge")).to_have_text("швидко-вийшло")
    expect(entry.locator(".log-comment")).to_have_text("Води взяти трохи більше")
    expect(page.locator("#logSec")).to_contain_text("1 — до видалених рецептів")
    assert page.locator("html").get_attribute("data-theme") == "dark"


def test_one_damaged_value_does_not_take_the_rest_with_it(page, small_book):
    state = json.loads((FIXTURES / "storage" / "2026-11-products.json").read_text(encoding="utf-8"))
    state["weekMenu"] = '{"start":"2026-11-23","cells":[[{"id":'  # обірваний запис
    state["cookLog"] = "[1, 2, 3]"
    seed_storage(page, state)
    page.goto(small_book.url + "#menu")
    expect(page.locator("#sheet")).to_contain_text("Меню ще не складене")
    page.goto(small_book.url + "#cart")
    expect(page.locator("#sheet .cart-list li", has_text="Каша гречана тестова").locator("output")).to_have_text("3 порції")
    expect(shop_row(page, "фета").locator("input")).to_be_checked()
    expect(shop_row(page, "серветки")).to_contain_text("додано вручну")


def test_page_works_when_browser_refuses_storage(page, small_book):
    page.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } })")
    page.goto(small_book.url)
    expect(page.locator("#grid .card")).to_have_count(7)
    expect(page.locator("#toast")).to_contain_text("Браузер не дає зберігати дані")
    card(page, "Салат овочевий тестовий").get_by_role("button", name="Додати в кошик").click()
    expect(page.locator("#cartN")).to_have_text("1")
    page.locator("#cartBtn").click()
    expect(shop_row(page, "фета").locator(".q")).to_have_text("100 г")
