"""Продукти: різні назви одного продукту (data/products.json) зводяться разом у покупках, пошуку й «холодильнику»."""
import json

from playwright.sync_api import expect

from conftest import card

RECIPE = """---
id: {id}
title: {title}
source:
  type: own
  name: тестова книга
  ref: ""
category: салати
subcategory: легкі овочеві й сирні
tags: []
servings: 2
time: {{ prep: 10, cook: 0 }}
ingredients:
{ingredients}
nutrition_per_serving: {{ kcal: null, protein: null, fat: null, carbs: null }}
nutrition_status: немає
status: спробувати
rating: null
added: 2026-11-01
---
## Кроки
1. Змішати все.
"""


def add_recipe(book, rid, title, ingredients):
    lines = "\n".join(f'  - {{ name: {n}, qty: {q}, unit: {u}, note: "" }}' for n, q, u in ingredients)
    (book.recipes / f"{rid}.md").write_text(RECIPE.format(id=rid, title=title, ingredients=lines), encoding="utf-8")


def shop(page):
    """Список покупок: {назва рядка: кількість}."""
    page.locator("#sheet ul.shop").wait_for()
    rows = page.locator("#sheet ul.shop li:not(.shop-dept)").evaluate_all(
        "els => els.map(e => [e.querySelector('.what').firstChild.textContent.trim(), e.querySelector('.q').textContent.trim()])")
    return dict(rows)


def book_with_synonyms(book):
    add_recipe(book, "salat-pershyi", "Салат перший тестовий", [("помідори", 300, "г"), ("яйце варене", 2, "шт"), ("грецький горіх", 30, "г"), ("олія соняшникова", 10, "г")])
    add_recipe(book, "salat-druhyi", "Салат другий тестовий", [("томати свіжі", 200, "г"), ("яйця", 1, "шт"), ("волоські горіхи", 20, "г"), ("олія для смаження", 15, "г")])
    book.build()


def test_shopping_list_merges_different_names_of_one_product(page, fresh_book):
    book_with_synonyms(fresh_book)
    page.goto(fresh_book.url)
    for title in ("Салат перший тестовий", "Салат другий тестовий"):
        card(page, title).get_by_role("button", name="Додати в кошик").click()
    page.locator("#cartBtn").click()
    # один рядок на продукт, названий канонічною назвою, кількості складено
    assert shop(page) == {"помідори": "500 г", "яйця": "3 шт", "волоські горіхи": "50 г", "олія": "25 г"}
    walnuts = page.locator("#sheet ul.shop li", has_text="волоські горіхи")
    expect(walnuts.locator(".from")).to_have_text("Салат перший тестовий, Салат другий тестовий")


def test_item_typed_by_hand_joins_the_same_product(page, fresh_book):
    book_with_synonyms(fresh_book)
    page.goto(fresh_book.url)
    card(page, "Салат перший тестовий").get_by_role("button", name="Додати в кошик").click()
    page.locator("#cartBtn").click()
    for text in ("томат 100 г", "серветки"):
        page.locator("#shopAddIn").fill(text)
        page.locator("#shopAddIn").press("Enter")
    rows = shop(page)
    assert rows["помідори"] == "400 г" and "томат" not in rows
    assert rows["серветки"] == ""  # чого в книзі немає, лишається як введено


def test_search_and_fridge_find_recipes_by_another_name_of_the_product(page, fresh_book):
    book_with_synonyms(fresh_book)
    page.goto(fresh_book.url)
    # у другому салаті записано «волоські горіхи» і «томати свіжі»
    page.locator("#q").fill("грецький горіх")
    expect(card(page, "Салат другий тестовий")).to_be_visible()
    expect(page.locator("#grid .card")).to_have_count(2)
    page.locator("#q").fill("помідор")
    expect(card(page, "Салат другий тестовий")).to_be_visible()

    page.locator("#q").fill("")
    page.locator("#fridgeBtn").click()
    page.locator("#q").fill("грецький горіх, помідори, яйце, соняшникова олія")
    expect(card(page, "Салат другий тестовий").locator(".match")).to_contain_text("є 4 з 4")


def test_recipe_still_shows_the_name_written_by_the_author(page, fresh_book):
    book_with_synonyms(fresh_book)
    page.goto(fresh_book.url + "#salat-druhyi")
    names = page.locator("#ingList li > span:first-child").all_inner_texts()
    assert names == ["томати свіжі", "яйця", "волоські горіхи", "олія для смаження"]


def test_new_name_is_reported_and_stays_its_own_product(page, fresh_book):
    add_recipe(fresh_book, "salat-novyi", "Салат новий тестовий", [("тестовий небачений продукт", 100, "г")])
    res = fresh_book.run("build")
    assert res.returncode == 0
    assert "тестовий небачений продукт" in res.stdout and "products.json" in res.stdout
    page.goto(fresh_book.url)
    card(page, "Салат новий тестовий").get_by_role("button", name="Додати в кошик").click()
    page.locator("#cartBtn").click()
    assert shop(page) == {"тестовий небачений продукт": "100 г"}


def test_name_listed_under_two_products_stops_the_build(fresh_book):
    path = fresh_book.root / "data" / "products.json"
    products = json.loads(path.read_text(encoding="utf-8"))
    products["яйця"].append("помідор")
    path.write_text(json.dumps(products, ensure_ascii=False), encoding="utf-8")
    res = fresh_book.run("build")
    assert res.returncode != 0 and "помідор" in res.stdout and "products.json" in res.stdout
