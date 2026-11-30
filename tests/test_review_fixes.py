"""Помилки сторінки, знайдені рев'ю коду 2026-11-30: кроки на межі етапів, пошук, довідник у пошуку,
нотатка з іншого пристрою, позначки «куплено», кнопка «Назад», пробіл у режимі «готую»."""
from playwright.sync_api import expect

from conftest import DOUBLE_TAP_MS, card, open_recipe
from test_notes import FakeGitHub, connect_and_edit


def test_last_step_of_a_stage_does_not_swallow_the_next_stage_heading(page, small_book):
    open_recipe(page, small_book, "chyzkeik-testovyi")
    page.locator("#cookBtn").click()
    cook = page.locator("#cook.open")
    seen = []
    for _ in range(4):  # чотири кроки в трьох етапах
        seen.append(cook.locator(".step").inner_text())
        page.wait_for_timeout(DOUBLE_TAP_MS)
        cook.locator("#cookNext").click()
    assert seen[0].endswith("втрамбувати у форму.")
    assert seen[2].endswith("зʼєднати з шоколадною масою.")
    assert not any("#" in s or "Напередодні" in s or " · " in s for s in seen), seen


def test_search_does_not_match_by_a_fragment_of_an_ingredient_name(page, small_book):
    page.goto(small_book.url)
    # у слові «полісся» є «олі» з «олія», але це не пошук олії
    page.locator("#q").fill("полісся")
    expect(page.locator("#grid .card")).to_have_count(0)
    page.locator("#q").fill("олія")
    assert page.locator("#grid .card").count() >= 3
    # початок назви інгредієнта й далі працює
    page.locator("#q").fill("сочевиц")
    expect(page.locator("#grid .card")).to_have_count(1)


def test_search_shows_guide_articles_when_no_recipe_matches(page, small_book):
    page.goto(small_book.url)
    page.locator("#q").fill("замочування")  # слово є лише в статті довідника
    expect(page.locator("#grid .card")).to_have_count(0)
    link = page.locator("#grid a.guide-link", has_text="Варіння бобових тестове")
    expect(link).to_be_visible()
    expect(page.locator("#grid .empty")).to_have_count(0)
    link.click()
    expect(page.locator("#sheet h2").first).to_have_text("Варіння бобових тестове")


def test_note_changed_elsewhere_replaces_the_copy_kept_on_this_device(page, fresh_book):
    FakeGitHub(page, fresh_book)
    note = fresh_book.root / "notes" / "kasha-hrechana.md"
    open_recipe(page, fresh_book, "kasha-hrechana")
    connect_and_edit(page)
    page.locator("#notesText").fill("Води більше")
    page.locator("#notesSave").click()
    expect(page.locator("#notesSec .notes")).to_have_text("Води більше")
    fresh_book.build()

    # нотатку дописали з іншого пристрою чи командою /cooked, сайт перезібрано
    note.write_text("Води більше\n- 2026-11-30: вдалася\n", encoding="utf-8")
    fresh_book.build()
    page.reload()
    expect(page.locator("#notesSec .notes")).to_have_text("Води більше\n- 2026-11-30: вдалася")
    page.locator("#notesEdit").click()
    expect(page.locator("#notesText")).to_have_value("Води більше\n- 2026-11-30: вдалася")


def test_note_saved_here_is_shown_until_the_site_is_rebuilt(page, fresh_book):
    FakeGitHub(page, fresh_book)
    open_recipe(page, fresh_book, "kasha-hrechana")
    connect_and_edit(page)
    page.locator("#notesText").fill("Ще не опубліковано")
    page.locator("#notesSave").click()
    expect(page.locator("#notesSec .notes")).to_have_text("Ще не опубліковано")
    page.reload()  # сайт ще старий: показуємо збережене з цього пристрою
    expect(page.locator("#notesSec .notes")).to_have_text("Ще не опубліковано")
    expect(page.locator("#notesSec")).to_contain_text("Збережено в GitHub")


def test_bought_mark_disappears_with_the_recipe(page, small_book):
    page.goto(small_book.url)
    add = card(page, "Салат овочевий тестовий").get_by_role("button", name="Додати в кошик")
    add.click()
    page.locator("#cartBtn").click()
    feta = page.locator("#sheet ul.shop li", has_text="фета").locator("input")
    feta.check()
    page.locator('#sheet [data-del="salat-ovochevyi"]').click()
    page.locator("#backBtn").click()
    page.wait_for_timeout(DOUBLE_TAP_MS)
    card(page, "Салат овочевий тестовий").get_by_role("button", name="Додати в кошик").click()
    page.locator("#cartBtn").click()
    expect(page.locator("#sheet ul.shop li", has_text="фета").locator("input")).not_to_be_checked()


def test_back_from_a_deep_link_returns_to_the_catalogue(page, small_book):
    page.goto("about:blank")
    page.goto(small_book.url + "#sup-sochevychnyi")  # відкрили за посиланням ззовні
    page.locator("#sheet ul.tips a", has_text="Котлети курячі тестові").click()
    expect(page.locator("#sheet h2")).to_have_text("Котлети курячі тестові")
    page.locator("#backBtn").click()
    expect(page.locator("#sheet h2")).to_have_text("Суп сочевичний тестовий")
    page.wait_for_timeout(DOUBLE_TAP_MS)
    page.locator("#backBtn").click()
    # не на чужу сторінку й не «нічого»: каталог книги
    expect(page.locator("#sheet.open")).to_have_count(0)
    expect(page.locator("#grid .card")).to_have_count(7)
    assert page.url.startswith(small_book.url)


def test_space_presses_the_focused_button_in_cook_mode(page, small_book):
    open_recipe(page, small_book, "sup-sochevychnyi")
    page.locator("#cookBtn").click()
    cook = page.locator("#cook.open")
    page.keyboard.press("Space")  # фокус на «Далі»
    expect(cook.locator(".progress")).to_contain_text("Крок 2 з 3")
    page.wait_for_timeout(DOUBLE_TAP_MS)  # за цей час режим ще раз перемальовується, коли браузер дозволяє не гасити екран
    cook.locator("#cookPrev").focus()
    page.keyboard.press("Space")
    expect(cook.locator(".progress")).to_contain_text("Крок 1 з 3")


def test_cleared_goal_field_keeps_the_previous_value(page, small_book):
    page.goto(small_book.url + "#menu")
    protein = page.locator('[data-goal="protein"]')
    before = protein.input_value()
    protein.fill("")
    protein.press("Tab")
    expect(page.locator('[data-goal="protein"]')).to_have_value(before)
