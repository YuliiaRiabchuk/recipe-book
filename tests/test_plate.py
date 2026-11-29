"""Тарілка в меню: вага кожного продукту береться зі словника інгредієнтів (та сама, що йде в КБЖВ)
і показується в готовому вигляді — суха сочевиця після варіння, сире мʼясо після готування."""
import json

from playwright.sync_api import expect

from test_storage import seed_storage

CELL = lambda rid, portion=1: {"id": rid, "servings": 2, "pinned": True, "portion": portion}


def open_menu(page, book, monday):
    cells = [[None, None, None] for _ in range(7)]
    cells[0] = monday
    seed_storage(page, {"weekMenu": json.dumps({"start": "2026-11-23", "people": 2, "cells": cells, "fallback": 0, "short": 0})})
    page.goto(book.url + "#menu")
    page.locator("#sheet section.day").first.wait_for()


def plate(page):
    """Рядки «Накласти одній людині» у перегляді страви з меню: {продукт: текст рядка}."""
    rows = page.locator(".qv-plate li").evaluate_all("els => els.map(e => [e.firstChild.firstChild.textContent.trim(), e.innerText.replace(/\\s+/g, ' ')])")
    return dict(rows)


def test_dry_lentils_are_shown_cooked_and_water_is_not_on_the_plate(page, small_book):
    open_menu(page, small_book, [None, CELL("sup-sochevychnyi"), None])
    cell = page.locator('#sheet li[data-cell="0-1"]')
    # на порцію (рецепт на 4): сочевиця 50 г × 2,5 = 125, морква 37,5, цибуля 25, олія 1 ст.л. = 14 г / 4
    expect(cell).to_contain_text("тарілка ≈ 190 г, з них овочі ≈ 60 г")
    cell.locator(".mtitle").click()
    rows = plate(page)
    assert rows["сочевиця червона"] == "сочевиця червона після варіння ≈ 130 г"
    assert rows["морква"] == "морква ≈ 38 г"
    assert "вода" not in rows and "сіль" not in rows
    expect(page.locator(".qv-plate")).to_contain_text("+ олія — для смаку й заправки")


def test_raw_meat_shrinks_and_piece_weight_comes_from_the_dictionary(page, small_book):
    open_menu(page, small_book, [None, None, CELL("kotlety-kuriachi", 2)])
    cell = page.locator('#sheet li[data-cell="0-2"]')
    cell.locator(".mtitle").click()
    rows = plate(page)
    # дві порції з чотирьох: фарш 250 г × 0,75; яйце — пів штуки по 50 г зі словника; олія 2 ст.л. по 14 г
    assert rows["курячий фарш"] == "курячий фарш після готування ≈ 190 г"
    assert rows["яйце"] == "яйце ≈ 25 г"
    assert rows["цибуля"] == "цибуля ≈ 50 г"
    expect(page.locator(".qv-plate")).to_contain_text("+ олія — для смаку й заправки")
    expect(cell).to_contain_text("тарілка ≈ 280 г")


def test_spices_and_salt_never_reach_the_shopping_list(page, small_book):
    open_menu(page, small_book, [None, CELL("sup-sochevychnyi"), CELL("kotlety-kuriachi")])
    page.locator("#menuShop").click()
    page.locator("#sheet ul.shop").wait_for()
    names = page.locator("#sheet ul.shop li:not(.shop-dept) .what").evaluate_all("els => els.map(e => e.firstChild.textContent.trim())")
    assert sorted(names) == ["курячий фарш", "морква", "олія", "сочевиця червона", "цибуля", "яйця"]
