"""Набір В: нотатка, записана на сторінці, потрапляє у файл notes/<id>.md і після перезбирання видна в книзі.

GitHub підмінено в браузері: запити до api.github.com перехоплюються, а «репозиторієм» служить тека тестової книги.
"""
import base64
import json
import re

from playwright.sync_api import expect

from conftest import DOUBLE_TAP_MS, open_recipe

TOKEN = "github_pat_TEST"
RECIPE = "kasha-hrechana"


class FakeGitHub:
    """Contents API поверх теки книги: GET віддає файл або 404, PUT записує, DELETE видаляє."""

    def __init__(self, page, book, write_statuses=(), read_status=None):
        self.book, self.writes, self.auth = book, [], set()
        self.write_statuses, self.read_status = list(write_statuses), read_status
        page.route(re.compile(r"^https://api\.github\.com/"), self.handle)

    def handle(self, route):
        req = route.request
        self.auth.add(req.headers.get("authorization"))
        m = re.search(r"/repos/[^/]+/[^/]+(?:/contents/([^?]+))?(?:\?.*)?$", req.url)
        path = m and m.group(1)
        if not path:  # перевірка токена під час підключення
            return self.reply(route, 200, {"permissions": {"push": True}})
        file = self.book.root / path
        if req.method == "GET":
            if self.read_status:
                return self.reply(route, self.read_status, {"message": "Bad credentials"})
            if not file.exists():
                return self.reply(route, 404, {"message": "Not Found"})
            return self.reply(route, 200, {"sha": "sha-1", "content": base64.encodebytes(file.read_bytes()).decode()})
        body = json.loads(req.post_data)
        self.writes.append((req.method, path, body))
        status = self.write_statuses.pop(0) if self.write_statuses else 200
        if status == 200 and req.method == "PUT":
            assert file.exists() == ("sha" in body), "sha передається тоді й лише тоді, коли файл уже є"
            file.parent.mkdir(exist_ok=True)
            file.write_bytes(base64.b64decode(body["content"]))
        elif status == 200 and req.method == "DELETE":
            file.unlink()
        return self.reply(route, status, {})

    @staticmethod
    def reply(route, status, data):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(data),
                      headers={"access-control-allow-origin": "*"})


def connect_and_edit(page):
    """Перша нотатка на пристрої: сторінка просить токен GitHub і відкриває редактор."""
    page.locator("#notesEdit").click()
    page.locator("#ghTokenIn").fill(TOKEN)
    page.locator("#ghConnect").click()
    page.locator("#notesText").wait_for()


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
