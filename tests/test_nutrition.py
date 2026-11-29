"""Набір Б, КБЖВ: новий рецепт без КБЖВ → конвеєр → числа на сторінці.

Еталон у tests/fixtures/expected_nutrition.json — те, що показує сторінка для шести типових страв
(суп, смажені котлети, запіканка, мариновані огірки, каша, салат). Після свідомої зміни розрахунку
еталон перезаписується: UPDATE_EXPECTED=1 pytest tests/test_nutrition.py
"""
import json
import os

import pytest

from conftest import FIXTURES, add_nutrition_inputs, open_recipe, usda_available

EXPECTED = FIXTURES / "expected_nutrition.json"
DISHES = ["sup-sochevychnyi", "kotlety-kuriachi", "zapikanka-syrna", "ohirky-marynovani", "kasha-hrechana", "salat-ovochevyi"]

pytestmark = [pytest.mark.usda,
              pytest.mark.skipif(not usda_available(), reason="немає даних USDA: ні data/fdc_cache/usda, ні FDC_API_KEY у .env")]


def shown_nutrition(page, book, recipe_id):
    """КБЖВ на 100 г, як його бачить людина у відкритому рецепті."""
    open_recipe(page, book, recipe_id)
    box = page.locator("#sheet .kbzhv")
    if not box.count():
        return None
    return {
        "label": box.locator(".kb-label").inner_text(),
        "values": [" ".join(t.split()) for t in box.locator(".kb").all_inner_texts()],
        "incomplete": box.locator(".kb-per").count() > 0,
    }


def test_new_recipes_get_nutrition_shown_on_the_page(page, fresh_book):
    add_nutrition_inputs(fresh_book)
    # до розрахунку сторінка КБЖВ не показує
    assert shown_nutrition(page, fresh_book, "kasha-hrechana") is None

    res = fresh_book.run("nutrition", *DISHES)
    assert res.returncode == 0, f"розрахунок КБЖВ не вдався:\n{res.stdout}\n{res.stderr}"
    fresh_book.build()

    shown = {rid: shown_nutrition(page, fresh_book, rid) for rid in DISHES}
    if os.environ.get("UPDATE_EXPECTED"):
        EXPECTED.write_text(json.dumps(shown, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    assert shown == json.loads(EXPECTED.read_text(encoding="utf-8"))
    # усі інгредієнти цих страв є у словнику, тож розрахунок повний
    assert not any(s["incomplete"] for s in shown.values())

    # картка в каталозі показує ті самі калорії, що й рецепт
    page.goto(fresh_book.url)
    for rid, s in shown.items():
        line = page.locator("#grid .card", has=page.locator(f'[data-id="{rid}"]')).locator(".nut-line").inner_text()
        assert line.startswith(s["values"][0].replace(" ккал", "") + " ккал/100 г"), (rid, line)


def test_recipe_with_unknown_ingredient_is_marked_incomplete_and_says_what_is_missing(page, fresh_book):
    add_nutrition_inputs(fresh_book)
    recipe = fresh_book.recipes / "kasha-hrechana.md"
    recipe.write_text(recipe.read_text(encoding="utf-8").replace(
        "  - { name: гречка,", '  - { name: невідомий тестовий продукт, qty: 50, unit: г, note: "" }\n  - { name: гречка,'), encoding="utf-8")
    res = fresh_book.run("nutrition", "kasha-hrechana")
    assert res.returncode == 0, res.stdout + res.stderr
    fresh_book.build()
    open_recipe(page, fresh_book, "kasha-hrechana")
    mark = page.locator("#sheet .kbzhv .kb-per")
    assert mark.inner_text() == "неповне"
    assert mark.get_attribute("title") == "не пораховано: невідомий тестовий продукт (немає у словнику)"
    # позначка технічна: у нотатки користувачки вона не потрапляє
    assert "Поки порожньо." in page.locator("#notesSec").inner_text()
