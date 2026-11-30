"""Набір В: нотатка, записана на сторінці, потрапляє у файл notes/<id>.md і після перезбирання видна в книзі.

GitHub підмінено в браузері: запити до api.github.com перехоплюються, а «репозиторієм» служить тека тестової книги.
"""

from playwright.sync_api import expect

from conftest import DOUBLE_TAP_MS, TOKEN, FakeGitHub, connect_and_edit, open_recipe

RECIPE = "kasha-hrechana"


def sheet_without_notes(page):
    """Усе, що людина бачить у рецепті, крім розділів нотаток і журналу."""
    return page.locator("#sheet article").evaluate(
        "a => [...a.children].filter(e => !['notesSec', 'logSec'].includes(e.id)).map(e => e.innerText).join('\\n')")


def test_note_saved_on_the_page_is_in_the_book_after_rebuild(page, fresh_book, browser):
    github = FakeGitHub(page, fresh_book)
    recipe_file = fresh_book.recipes / f"{RECIPE}.md"
    recipe_before = recipe_file.read_bytes()
    open_recipe(page, fresh_book, RECIPE)
    before = sheet_without_notes(page)
    expect(page.locator("#notesSec")).to_contain_text("Поки порожньо.")

    connect_and_edit(page)
    note = "Води треба 450 мл.\nНаступного разу — з грибами й «зеленню»."
    page.locator("#notesText").fill(note)
    page.locator("#notesSave").click()
    expect(page.locator("#notesSec .notes")).to_have_text(note)
    expect(page.locator("#notesSec")).to_contain_text("Збережено в GitHub")
    assert github.auth == {"Bearer " + TOKEN}
    method, path, body = github.writes[0]
    assert (method, path, body["branch"]) == ("PUT", f"notes/{RECIPE}.md", "main") and "Каша гречана тестова" in body["message"]
    # нотатка — окремий файл із самим текстом; файл рецепта сторінка не чіпає
    assert (fresh_book.root / "notes" / f"{RECIPE}.md").read_text(encoding="utf-8") == note + "\n"
    assert recipe_file.read_bytes() == recipe_before

    # GitHub Actions після коміту перезбирає сторінку; інший пристрій бачить нотатку вже з книги
    fresh_book.build()
    other = browser.new_page()
    open_recipe(other, fresh_book, RECIPE)
    expect(other.locator("#notesSec .notes")).to_have_text(note)
    expect(other.locator("#notesSec")).not_to_contain_text("Збережено в GitHub")
    assert sheet_without_notes(other) == before, "збереження нотатки змінило решту рецепта"
    other.close()


def test_note_can_be_edited_and_cleared(page, fresh_book, browser):
    FakeGitHub(page, fresh_book)
    open_recipe(page, fresh_book, RECIPE)
    connect_and_edit(page)
    page.locator("#notesText").fill("Перша версія")
    page.locator("#notesSave").click()
    expect(page.locator("#notesSec .notes")).to_have_text("Перша версія")

    page.locator("#notesEdit").click()  # токен уже є, редактор відкривається одразу
    expect(page.locator("#notesText")).to_have_value("Перша версія")
    page.locator("#notesText").fill("Друга версія")
    page.wait_for_timeout(DOUBLE_TAP_MS)
    page.locator("#notesSave").click()
    expect(page.locator("#notesSec .notes")).to_have_text("Друга версія")
    fresh_book.build()
    other = browser.new_page()
    open_recipe(other, fresh_book, RECIPE)
    expect(other.locator("#notesSec .notes")).to_have_text("Друга версія")
    other.close()

    page.locator("#notesEdit").click()
    page.locator("#notesText").fill("")
    page.wait_for_timeout(DOUBLE_TAP_MS)
    page.locator("#notesSave").click()
    expect(page.locator("#notesSec")).to_contain_text("Поки порожньо.")
    assert not (fresh_book.root / "notes" / f"{RECIPE}.md").exists(), "порожня нотатка має видаляти файл"
    fresh_book.build()
    other = browser.new_page()
    open_recipe(other, fresh_book, RECIPE)
    expect(other.locator("#notesSec")).to_contain_text("Поки порожньо.")
    other.close()


def test_save_is_retried_when_file_changed_in_parallel(page, fresh_book):
    github = FakeGitHub(page, fresh_book, write_statuses=[409])
    open_recipe(page, fresh_book, RECIPE)
    connect_and_edit(page)
    page.locator("#notesText").fill("Зберегти з другої спроби")
    page.locator("#notesSave").click()
    expect(page.locator("#notesSec .notes")).to_have_text("Зберегти з другої спроби")
    assert len(github.writes) == 2


def test_rejected_token_is_explained_and_text_is_not_lost(page, fresh_book):
    FakeGitHub(page, fresh_book, read_status=401)
    open_recipe(page, fresh_book, RECIPE)
    connect_and_edit(page)
    page.locator("#notesText").fill("Не має загубитися")
    page.locator("#notesSave").click()
    expect(page.locator("#notesSec .notes-msg.err")).to_contain_text("Токен не підходить або прострочений")
    expect(page.locator("#notesText")).to_have_value("Не має загубитися")
    # нічого не записано: книга збирається, нотаток немає
    fresh_book.build()
    page.reload()
    expect(page.locator("#notesSec")).to_contain_text("Поки порожньо.")


def test_note_written_by_hand_in_the_repository_shows_on_the_page(page, fresh_book):
    (fresh_book.root / "notes").mkdir()
    (fresh_book.root / "notes" / f"{RECIPE}.md").write_text("- 2026-11-29: вдалася, 5 з 5\n", encoding="utf-8")
    fresh_book.build()
    open_recipe(page, fresh_book, RECIPE)
    expect(page.locator("#notesSec .notes")).to_have_text("- 2026-11-29: вдалася, 5 з 5")
