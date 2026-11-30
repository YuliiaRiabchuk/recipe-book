"""Правила розрахунку КБЖВ, знайдені дослідницьким тестуванням: стан продукту й жирність із примітки,
інгредієнт без кількості, вода, яку зливають, хрумка випічка, олія в маринаді. Потребує даних USDA."""
import pytest

from conftest import NEEDS_USDA, add_nutrition_inputs, open_recipe, write_recipe

pytestmark = NEEDS_USDA


def kcal_per_100g(page, book, title, ingredients, category="основні", sub="крупа + білок", tags="", cook=20):
    """Додає рецепт, рахує КБЖВ конвеєром і повертає те, що показує сторінка: (ккал на 100 г, позначка «неповне» або None)."""
    rid = "test-" + str(abs(hash((title, tuple(ingredients)))))[:10]
    write_recipe(book, rid, title, ingredients, category=category, sub=sub, tags=tags, cook=cook)
    res = book.run("nutrition", rid)
    assert res.returncode == 0, res.stdout + res.stderr
    book.build()
    open_recipe(page, book, rid)
    mark = page.locator("#sheet .kbzhv .kb-per")
    return int(page.locator("#sheet .kbzhv .kb-kcal b").inner_text()), (mark.get_attribute("title") if mark.count() else None)


@pytest.fixture
def book(fresh_book):
    add_nutrition_inputs(fresh_book)
    return fresh_book


def test_grain_marked_as_cooked_is_not_counted_as_dry(page, book):
    # 150 г вареної гречки — це 50 г сухої (173 ккал) і яйце (72 ккал) на 200 г страви
    cooked, _ = kcal_per_100g(page, book, "Гречка варена тестова", [("гречка", 150, "г", "варена"), ("яйце", 1, "шт", "")])
    assert 110 <= cooked <= 135
    # без примітки ті самі 150 г — суха крупа: калорій утричі більше, але й страва після варіння важча
    dry, _ = kcal_per_100g(page, book, "Гречка суха тестова", [("гречка", 150, "г", ""), ("яйце", 1, "шт", "")])
    assert 115 <= dry <= 140
    # «сире або запечене» означає сирий продукт
    raw, _ = kcal_per_100g(page, book, "Курка сира або запечена тестова", [("куряче філе", 150, "г", "сире, або запечене 110 г")], cook=0, category="салати", sub="з птицею")
    baked, _ = kcal_per_100g(page, book, "Курка запечена тестова", [("куряче філе", 150, "г", "запечене")], cook=0, category="салати", sub="з птицею")
    assert baked > raw * 1.25


def test_fat_content_from_the_note_selects_the_product(page, book):
    light, _ = kcal_per_100g(page, book, "Вершки десять тестові", [("вершки", 100, "г", "10 %")], category="соуси", sub="", cook=0)
    heavy, _ = kcal_per_100g(page, book, "Вершки тридцять три тестові", [("вершки", 100, "г", "33 %")], category="соуси", sub="", cook=0)
    assert light < 150 and heavy > 300


def test_same_product_in_another_word_order_counts_the_same(page, book):
    a, _ = kcal_per_100g(page, book, "Сир тестовий один", [("сир кисломолочний", 200, "г", "5 %")], category="закуски", sub="хумуси й намазки", cook=0)
    b, _ = kcal_per_100g(page, book, "Сир тестовий два", [("кисломолочний сир", 200, "г", "5 %")], category="закуски", sub="хумуси й намазки", cook=0)
    assert a == b


def test_caloric_ingredient_without_quantity_makes_the_result_incomplete(page, book):
    _, mark = kcal_per_100g(page, book, "Тост без кількості тестовий", [("яйце", 1, "шт", ""), ("житній хліб", None, "", "2 скибки")])
    assert mark == "не пораховано: житній хліб (немає кількості: «2 скибки»)"
    _, mark = kcal_per_100g(page, book, "Тост із зеленню тестовий", [("яйце", 1, "шт", ""), ("житній хліб", 2, "шт", "скибки"), ("зелень", None, "", ""), ("олія", None, "", "для смаження")])
    assert mark is None


def test_water_that_is_drained_does_not_dilute_the_dish(page, book):
    dish = [("рисова локшина", 50, "г", "суха"), ("креветки", 150, "г", "")]
    kept, _ = kcal_per_100g(page, book, "Локшина з водою тестова", dish + [("вода", 600, "мл", "")])
    drained, _ = kcal_per_100g(page, book, "Локшина зі злитою водою тестова", dish + [("вода", 600, "мл", "для локшини")])
    assert drained > kept * 1.8


def test_home_baked_crackers_are_weighed_dry(page, book):
    dough = [("борошно цільнозернове", 100, "г", ""), ("вода", 60, "мл", ""), ("оливкова олія", 10, "г", "")]
    crackers, _ = kcal_per_100g(page, book, "Крекери тестові", dough, category="випічка", sub="пироги, кекси, крекери", tags="в-духовці")
    bread, _ = kcal_per_100g(page, book, "Корж тестовий", dough, category="випічка", sub="пироги, кекси, крекери", tags="в-духовці")
    assert crackers > 400 and bread < 300


def test_oil_in_a_marinade_is_counted_in_full(page, book):
    base = [("печериці", 300, "г", ""), ("оливкова олія", 20, "г", "")]
    marinated, _ = kcal_per_100g(page, book, "Гриби мариновані тестові", base, category="закуски", sub="мариновані", cook=0)
    plain, _ = kcal_per_100g(page, book, "Гриби з олією тестові", base, category="закуски", sub="хумуси й намазки", cook=0)
    assert marinated == plain


def test_fresh_beans_marked_as_boiled_are_not_dry_legumes(page, book):
    boiled, _ = kcal_per_100g(page, book, "Боби відварені тестові", [("боби фава", 100, "г", "відварені")], category="салати", sub="легкі овочеві й сирні", cook=0)
    plain, _ = kcal_per_100g(page, book, "Боби тестові", [("боби фава", 100, "г", "")], category="салати", sub="легкі овочеві й сирні", cook=0)
    assert boiled == plain


def test_alternative_at_the_start_of_a_note_is_not_the_state_of_the_ingredient(page, book):
    alt, _ = kcal_per_100g(page, book, "Лосось з альтернативою тестовий", [("лосось слабосолоний", 100, "г", "або запечена телятина чи куряче філе")], category="салати", sub="з рибою й морепродуктами", cook=0)
    plain, _ = kcal_per_100g(page, book, "Лосось тестовий", [("лосось слабосолоний", 100, "г", "")], category="салати", sub="з рибою й морепродуктами", cook=0)
    assert alt == plain


def test_fish_canned_in_oil_is_not_frying_oil(page, book):
    dish = [("сардини консервовані", 110, "г", ""), ("кабачок", 250, "г", "")]
    pan, _ = kcal_per_100g(page, book, "Сардини на сковороді тестові", dish, sub="риба та морепродукти", tags="на-сковороді")
    oven, _ = kcal_per_100g(page, book, "Сардини в духовці тестові", dish, sub="риба та морепродукти", tags="в-духовці")
    assert pan >= oven * 0.95


def test_smoked_fish_keeps_its_weight_in_a_hot_dish(page, book):
    # сирий лосось у гарячій страві втрачає вагу, копчений — ні: та сама калорійність на більшу вагу
    raw, _ = kcal_per_100g(page, book, "Лосось сирий у гарячому тестовий", [("лосось", 200, "г", "")], sub="риба та морепродукти", tags="в-духовці")
    smoked, _ = kcal_per_100g(page, book, "Лосось копчений у гарячому тестовий", [("лосось", 200, "г", "копчений")], sub="риба та морепродукти", tags="в-духовці")
    assert smoked < raw * 0.9


def test_plate_and_nutrition_agree_on_what_is_already_cooked(page, book):
    from conftest import seed_storage
    import json
    write_recipe(book, "test-plate-state", "Курка для тарілки тестова",
                 [("куряче філе", 100, "г", "сире, або запечене 110 г"), ("філе індички", 100, "г", "готове"), ("лосось", 100, "г", "слабосолений або запечений")])
    book.build()
    cells = [[None, None, None] for _ in range(7)]
    cells[0][1] = {"id": "test-plate-state", "servings": 1, "pinned": True, "portion": 1}
    seed_storage(page, {"weekMenu": json.dumps({"start": "2026-11-23", "people": 1, "cells": cells, "short": 0})})
    page.goto(book.url + "#menu")
    page.locator('#sheet li[data-cell="0-1"] .mtitle').click()
    rows = dict(page.locator(".qv-plate li").evaluate_all("els => els.map(e => [e.firstChild.firstChild.textContent.trim(), e.innerText.replace(/\\s+/g, ' ')])"))
    assert rows["куряче філе"] == "куряче філе після готування ≈ 75 г"  # сире: на тарілці менше
    assert rows["філе індички"] == "філе індички ≈ 100 г"                # готове: як у рецепті
    assert rows["лосось"] == "лосось ≈ 100 г"                            # слабосолений: як у рецепті
