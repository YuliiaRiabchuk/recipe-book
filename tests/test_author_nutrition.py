"""Дані автора книги — поле author_nutrition: сторінка показує їх поруч із розрахунком, а без розрахунку — замість нього."""
from playwright.sync_api import expect

from conftest import open_recipe, write_recipe

DISH = [("гречка", 60, "г", ""), ("вода", 140, "мл", "")]


def test_author_figures_per_serving_are_shown_and_rescaled_to_100g(page, fresh_book):
    write_recipe(fresh_book, "kasha-avtora", "Каша з даними автора тестова", DISH, category="сніданки", sub="вівсянка й каші",
                 extra="author_nutrition: { kcal: 220, protein: 8, fat: 2, carbs: 42, per: порція }")
    fresh_book.build()
    open_recipe(page, fresh_book, "kasha-avtora")
    expect(page.locator("#authorNut")).to_have_text("За даними автора: 220 ккал на порцію·Б 8·Ж 2·В 42 г")
    # розрахунку немає: на 100 г показано перераховані дані автора (220 ккал на 200 г інгредієнтів)
    box = page.locator("#sheet .kbzhv")
    expect(box.locator(".kb-kcal")).to_have_text("110 ккал")
    expect(box.locator(".kb-per")).to_have_text("≈ за автором")


def test_author_figures_per_100g_are_shown_as_given(page, fresh_book):
    write_recipe(fresh_book, "kasha-na-sto", "Каша з даними на сто грамів тестова", DISH, category="сніданки", sub="вівсянка й каші",
                 extra="author_nutrition: { kcal: 95, protein: 3.5, fat: 1, carbs: null, per: 100г }")
    fresh_book.build()
    open_recipe(page, fresh_book, "kasha-na-sto")
    expect(page.locator("#authorNut")).to_contain_text("За даними автора: 95 ккал на 100 г")
    box = page.locator("#sheet .kbzhv")
    expect(box.locator(".kb-kcal")).to_have_text("95 ккал")
    expect(box.locator(".kb-per")).to_have_text("за автором")


def test_author_figures_written_as_a_sentence_in_tips_are_rejected(fresh_book):
    write_recipe(fresh_book, "kasha-stara", "Каша зі старим записом тестова", DISH, category="сніданки", sub="вівсянка й каші",
                 tips="- За даними автора: 220 ккал на порцію, Б/Ж/В 8/2/42 г.")
    res = fresh_book.run("build")
    assert res.returncode != 0
    assert "kasha-stara" in res.stdout and "author_nutrition" in res.stdout


def test_wrong_author_field_is_rejected(fresh_book):
    write_recipe(fresh_book, "kasha-kryva", "Каша з кривим полем тестова", DISH, category="сніданки", sub="вівсянка й каші",
                 extra="author_nutrition: { kcal: 220, protein: 8, fat: 2, carbs: 42, per: тарілка }")
    res = fresh_book.run("build")
    assert res.returncode != 0 and "author_nutrition.per" in res.stdout
