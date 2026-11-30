"""Набір Б: мала книга з відомими відповідями — рецепт, порції, форма, частини, посилання, кошик."""
import re

from playwright.sync_api import expect

from conftest import DOUBLE_TAP_MS, card, ingredient, open_recipe


def test_catalogue_lists_every_recipe_of_the_book(page, small_book):
    page.goto(small_book.url)
    expect(page.locator("#count")).to_have_text("7 рецептів")
    expect(page.locator("#grid .card")).to_have_count(7)
    expect(page.locator("#grid")).to_contain_text("Варіння бобових тестове")  # стаття довідника


def test_search_finds_recipe_by_ingredient(page, small_book):
    page.goto(small_book.url)
    page.locator("#q").fill("сочевиця")
    expect(page.locator("#grid .card")).to_have_count(1)
    expect(card(page, "Суп сочевичний тестовий")).to_be_visible()
    expect(page.locator("#count")).to_have_text("1 рецепт з 7")


def test_search_without_matches_offers_to_clear(page, small_book):
    page.goto(small_book.url)
    page.locator("#q").fill("ананас")
    expect(page.locator("#grid")).to_contain_text("Нічого не знайдено за запитом «ананас»")
    page.get_by_role("button", name="Очистити пошук").click()
    expect(page.locator("#grid .card")).to_have_count(7)


def test_recipe_shows_title_ingredients_and_steps(page, small_book):
    open_recipe(page, small_book, "sup-sochevychnyi")
    expect(page.locator("#sheet h2")).to_have_text("Суп сочевичний тестовий")
    expect(page.locator("#ingList li")).to_have_count(6)
    assert ingredient(page, "сочевиця червона") == "200 г"
    assert ingredient(page, "олія") == "1 ст.л."
    assert ingredient(page, "сіль") == ""
    expect(page.locator("#ingList li", has_text="сіль")).to_contain_text("за смаком")
    expect(page.locator("#sheet ol.steps li")).to_have_count(3)


def test_doubling_servings_doubles_ingredients_and_quantities_in_steps(page, small_book):
    open_recipe(page, small_book, "sup-sochevychnyi")
    expect(page.locator("#sheet .servings output")).to_have_text("4 порції")
    for _ in range(4):
        page.locator("#sPlus").click()
    expect(page.locator("#sheet .servings output")).to_have_text("8 порцій")
    assert ingredient(page, "сочевиця червона") == "400 г"
    assert ingredient(page, "морква") == "300 г"
    assert ingredient(page, "вода") == "3\u00a0000 мл"
    assert ingredient(page, "олія") == "2 ст.л."
    step = page.locator("#sheet ol.steps li").nth(1)
    expect(step).to_contain_text("Всипати 400 г сочевиці, влити 3\u00a0000 мл води")


def test_servings_cannot_go_below_one(page, small_book):
    open_recipe(page, small_book, "kasha-hrechana")
    page.locator("#sMinus").click()
    expect(page.locator("#sheet .servings output")).to_have_text("1 порція")
    expect(page.locator("#sMinus")).to_be_disabled()
    assert ingredient(page, "гречка") == "100 г"


def test_bigger_form_rescales_cake_by_area(page, small_book):
    open_recipe(page, small_book, "chyzkeik-testovyi")
    expect(page.locator("#sheet .servings output")).to_have_text("18 см")
    page.locator("#sPlus").click()
    expect(page.locator("#sheet .servings output")).to_have_text("20 см")
    # площа: 20² / 18² = 1,23
    expect(page.locator("#sheet")).to_contain_text("коефіцієнт 1,23")
    assert ingredient(page, "печиво") == "247 г"
    assert ingredient(page, "маскарпоне") == "309 г"


def test_recipe_with_parts_shows_totals_and_ingredients_per_stage(page, small_book):
    open_recipe(page, small_book, "chyzkeik-testovyi")
    # загальний список: вершки з двох рядків зведено в один
    expect(page.locator("#ingList li")).to_have_count(5)
    assert ingredient(page, "вершки") == "210 г"
    stages = page.locator("#sheet section.stage")
    expect(stages).to_have_count(3)
    cream = stages.filter(has=page.locator(".stage-title", has_text="Крем"))
    expect(cream.locator(".stage-time")).to_have_text("15 хв + 10–12 год")
    expect(cream.locator(".stage-when")).to_have_text("Напередодні: крем має стабілізуватися.")
    names = cream.locator(".stage-ings li > span:first-child").all_inner_texts()
    assert [re.split(r"\s", n)[0] for n in names] == ["вершки", "білий", "вершки", "маскарпоне"]
    base = stages.filter(has=page.locator(".stage-title", has_text="Основа"))
    expect(base.locator(".stage-ings li")).to_have_count(2)
    expect(base.locator(".stage-ings")).to_contain_text("печиво")
    # етап без частини інгредієнтів не показує
    assembly = stages.filter(has=page.locator(".stage-title", has_text="Збирання"))
    expect(assembly.locator(".stage-ings")).to_have_count(0)


def test_link_in_tips_opens_the_other_recipe(page, small_book):
    open_recipe(page, small_book, "sup-sochevychnyi")
    page.locator("#sheet ul.tips a", has_text="Котлети курячі тестові").click()
    expect(page.locator("#sheet h2")).to_have_text("Котлети курячі тестові")


def test_related_guide_opens_and_links_back(page, small_book):
    open_recipe(page, small_book, "sup-sochevychnyi")
    page.locator("#sheet a.chip", has_text="Варіння бобових тестове").click()
    expect(page.locator("#sheet h2").first).to_have_text("Варіння бобових тестове")
    expect(page.locator("#sheet")).to_contain_text("вариться 20–25 хвилин")
    page.locator("#sheet a.chip", has_text="Суп сочевичний тестовий").click()
    expect(page.locator("#sheet h2")).to_have_text("Суп сочевичний тестовий")


def test_cook_mode_walks_through_steps_and_offers_to_log(page, small_book):
    open_recipe(page, small_book, "kasha-hrechana")
    page.locator("#cookBtn").click()
    cook = page.locator("#cook.open")
    expect(cook.locator(".progress")).to_contain_text("Крок 1 з 2")
    expect(cook.locator(".step")).to_contain_text("Залити гречку водою")
    cook.locator("#cookNext").click()
    expect(cook.locator(".progress")).to_contain_text("Крок 2 з 2")
    expect(cook.locator("#cookNext")).to_have_text("Готово")
    page.wait_for_timeout(DOUBLE_TAP_MS)
    cook.locator("#cookNext").click()
    expect(page.locator("#cook.open")).to_have_count(0)
    expect(page.locator("#logSec #logSave")).to_be_visible()


def test_shopping_list_sums_same_product_and_groups_by_department(page, small_book):
    page.goto(small_book.url)
    card(page, "Салат овочевий тестовий").get_by_role("button", name="Додати в кошик").click()
    card(page, "Огірки мариновані тестові").get_by_role("button", name="Додати в кошик").click()
    expect(page.locator("#cartN")).to_have_text("2")
    page.locator("#cartBtn").click()
    shop = page.locator("#sheet ul.shop")
    row = lambda name: shop.locator("li:not(.shop-dept)").filter(has=page.locator(".what", has_text=re.compile("^" + name)))
    # огірок: 200 г у салаті + 1 кг у маринаді
    expect(row("огірок")).to_have_count(1)
    expect(row("огірок").locator(".q")).to_have_text("1,2 кг")
    expect(row("огірок").locator(".from")).to_have_text("Салат овочевий тестовий, Огірки мариновані тестові")
    expect(row("фета").locator(".q")).to_have_text("100 г")
    expect(row("часник").locator(".q")).to_have_text("3 зубчик")
    # вода й сіль вважаються наявними вдома
    expect(row("вода")).to_have_count(0)
    expect(row("сіль")).to_have_count(0)
    # кожен продукт стоїть під своїм відділом
    under, current = {}, None
    for cls, text in shop.locator("li").evaluate_all(
            "els => els.map(e => [e.className, (e.querySelector('.what') || e).firstChild.textContent.trim()])"):
        if "shop-dept" in cls:
            current = text
        else:
            under.setdefault(current, []).append(text)
    assert list(under) == ["Овочі, фрукти, зелень", "Молочне та яйця", "Бакалія", "Олія та оцет"]
    assert under["Овочі, фрукти, зелень"] == ["огірок", "помідори", "часник"]
    assert under["Молочне та яйця"] == ["фета"]
    assert under["Бакалія"] == ["цукор"]
    assert under["Олія та оцет"] == ["оливкова олія"]


def test_changing_servings_in_cart_changes_amounts_to_buy(page, small_book):
    page.goto(small_book.url)
    card(page, "Каша гречана тестова").get_by_role("button", name="Додати в кошик").click()
    page.locator("#cartBtn").click()
    q = page.locator("#sheet ul.shop li", has_text="гречка").locator(".q")
    expect(q).to_have_text("200 г")
    page.get_by_role("button", name="Більше: Каша гречана тестова").click()
    expect(page.locator("#sheet .cart-list output")).to_have_text("3 порції")
    expect(q).to_have_text("300 г")
