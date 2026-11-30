"""E2E-тести книги: на вході тека з рецептами, на виході — сторінка в браузері.

Тести не читають проміжних файлів конвеєра (data/*.json, DATA-блок, поля frontmatter, які пише nutrition.py).
Єдине, що вони знають про конвеєр, — команди в PIPELINE нижче. Після рефакторингу конвеєра міняється лише цей блок.
"""
import base64
import functools
import itertools
import json
import http.server
import os
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).resolve().parent / "fixtures"

# ---------- конвеєр: єдине місце, де тести знають, як книга стає сторінкою ----------
PIPELINE = {
    "build": [sys.executable, str(REPO / "scripts" / "build.py")],
    "nutrition": [sys.executable, str(REPO / "scripts" / "nutrition.py")],
}
# сторінка ігнорує повторний дотик до тієї самої кнопки протягом 400 мс; тест чекає трохи довше
DOUBLE_TAP_MS = 450


class Book:
    """Окрема копія книги в тимчасовій теці: рецепти, довідник, сторінка. Репозиторій тести не змінюють."""

    def __init__(self, root, base_url):
        self.root, self.base_url = Path(root), base_url

    @property
    def url(self):
        return f"{self.base_url}/{self.root.name}/site/"

    @property
    def recipes(self):
        return self.root / "recipes"

    def run(self, step, *args):
        env = dict(os.environ, RECIPE_BOOK_ROOT=str(self.root), PYTHONIOENCODING="utf-8")
        return subprocess.run(PIPELINE[step] + list(args), cwd=REPO, env=env, capture_output=True, text=True, encoding="utf-8")

    def build(self):
        """Збирає сторінку; падає з виводом конвеєра, якщо збирання не вдалося."""
        res = self.run("build")
        assert res.returncode == 0, f"конвеєр не зібрав сторінку:\n{res.stdout}\n{res.stderr}"
        return res



def make_book(root, base_url, recipes, guides):
    root = Path(root)
    shutil.copytree(recipes, root / "recipes")
    shutil.copytree(guides, root / "guides")
    (root / "data").mkdir()
    for name in ("ingredients_map.json", "products.json"):  # словники ваг і продуктів — вхідні дані книги
        shutil.copy(REPO / "data" / name, root / "data" / name)
    (root / "sources").mkdir()
    (root / "site").mkdir()
    shutil.copy(REPO / "index.html", root / "index.html")
    (root / "site" / "img").symlink_to(REPO / "site" / "img", target_is_directory=True)
    return Book(root, base_url)


def usda_available():
    """Чи є звідки брати нутрієнти: локальна база USDA або ключ API в .env."""
    env = REPO / ".env"
    has_key = env.exists() and any(
        line.strip().startswith("FDC_API_KEY=") and line.strip().split("=", 1)[1].strip(" \"'") not in ("", "DEMO_KEY")
        for line in env.read_text(encoding="utf-8").splitlines())
    return has_key or bool(os.environ.get("FDC_API_KEY")) or (REPO / "data" / "fdc_cache" / "usda" / "index.json").exists()


def add_nutrition_inputs(book):
    """Те, що конвеєр КБЖВ бере ззовні: підказки пошуку, ключ і кеш USDA (спільні з репозиторієм)."""
    shutil.copy(REPO / "data" / "search_hints.json", book.root / "data" / "search_hints.json")
    (REPO / "data" / "fdc_cache").mkdir(exist_ok=True)
    (book.root / "data" / "fdc_cache").symlink_to(REPO / "data" / "fdc_cache", target_is_directory=True)
    if (REPO / ".env").exists():
        (book.root / ".env").symlink_to(REPO / ".env")


_counter = itertools.count(1)


class _Quiet(http.server.SimpleHTTPRequestHandler):
    """Без журналу й без кешу: після перезбирання браузер має отримати нову сторінку, навіть у ту саму секунду."""

    def log_message(self, *args):
        pass

    def send_head(self):
        del self.headers["If-Modified-Since"]
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


@pytest.fixture(scope="session")
def served(tmp_path_factory):
    """Тека, яку роздає локальний HTTP-сервер (як GitHub Pages роздає репозиторій), і її адреса."""
    base = tmp_path_factory.mktemp("books")
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Quiet, directory=str(base)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield base, f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


@pytest.fixture(scope="session")
def real_book(served):
    """Справжня книга з репозиторію, зібрана конвеєром у тимчасовій теці."""
    base, url = served
    book = make_book(base / "real", url, REPO / "recipes", REPO / "guides")
    book.build()
    return book


@pytest.fixture(scope="session")
def small_book(served):
    """Мала тестова книга з tests/fixtures/book: сім рецептів і стаття довідника. Тільки для читання."""
    base, url = served
    book = make_book(base / "small", url, FIXTURES / "book" / "recipes", FIXTURES / "book" / "guides")
    book.build()
    return book


@pytest.fixture
def fresh_book(served):
    """Мала тестова книга для тестів, які її змінюють: окрема копія на кожен тест."""
    base, url = served
    book = make_book(base / f"fresh-{next(_counter)}", url, FIXTURES / "book" / "recipes", FIXTURES / "book" / "guides")
    book.build()
    return book


# ---------- браузер ----------

@pytest.fixture(scope="session")
def browser_type_launch_args(browser_type_launch_args, playwright):
    """Немає завантаженого Chromium від Playwright — беремо встановлений Chrome."""
    args = dict(browser_type_launch_args)
    if "channel" not in args and not Path(playwright.chromium.executable_path).exists():
        args["channel"] = "chrome"
    return args


@pytest.fixture
def page(page):
    """Сторінка, яка валить тест на будь-якій помилці JavaScript."""
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())  # confirm() у меню, кошику й журналі
    yield page
    assert not errors, "помилки JavaScript на сторінці:\n" + "\n".join(errors)


def open_recipe(page, book, recipe_id):
    """Відкриває рецепт за посиланням, завжди зі свіжо завантаженої сторінки (після перезбирання дані нові)."""
    same_document = page.url.split("#")[0] == book.url
    page.goto(book.url + "#" + recipe_id)
    if same_document:
        page.reload()
    page.locator("#sheet.open h2").wait_for()


def card(page, title):
    return page.locator("#grid .card", has=page.get_by_role("button", name=title, exact=True))


def ingredient(page, name, scope="#ingList"):
    """Кількість навпроти інгредієнта у відкритому рецепті."""
    row = page.locator(f"{scope} li").filter(has=page.locator("span:not(.q)", has_text=name)).first
    return row.locator(".q").inner_text().strip()


# ---------- спільні помічники тестів ----------

NEEDS_USDA = [pytest.mark.usda,
              pytest.mark.skipif(not usda_available(), reason="немає даних USDA: ні data/fdc_cache/usda, ні FDC_API_KEY у .env")]

RECIPE_TEMPLATE = """---
id: {id}
title: {title}
source:
  type: own
  name: тестова книга
  ref: ""
category: {category}
{subcategory}tags: [{tags}]
servings: {servings}
time: {{ prep: 5, cook: {cook} }}
ingredients:
{ingredients}
nutrition_per_serving: {{ kcal: null, protein: null, fat: null, carbs: null }}
nutrition_status: немає
status: спробувати
rating: null
added: 2026-11-01
{extra}---
## Кроки
1. Приготувати.
{tips}"""


def write_recipe(book, rid, title, ingredients, category="салати", sub="легкі овочеві й сирні", tags="", cook=0, servings=1,
                 extra="", tips=""):
    """Кладе в книгу новий рецепт. ingredients: [(назва, кількість або None, одиниця, примітка)];
    extra — додаткові рядки frontmatter, tips — рядки розділу «Поради»."""
    lines = "\n".join(f'  - {{ name: {n}, qty: {"null" if q is None else q}, unit: {u or chr(34) * 2}, note: "{note}" }}'
                      for n, q, u, note in ingredients)
    (book.recipes / f"{rid}.md").write_text(RECIPE_TEMPLATE.format(
        id=rid, title=title, category=category, subcategory=f"subcategory: {sub}\n" if sub else "", tags=tags,
        servings=servings, cook=cook, ingredients=lines, extra=extra + "\n" if extra else "",
        tips=f"## Поради\n{tips}\n" if tips else ""), encoding="utf-8")


def seed_storage(page, values):
    """Кладе значення в localStorage до першого скрипта сторінки, один раз (перезавантаження їх не перезаписує)."""
    page.add_init_script("""(values => {
        if (sessionStorage.getItem('__seeded')) return;
        sessionStorage.setItem('__seeded', '1');
        for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
    })(%s)""" % json.dumps(values))


def shop_row(page, name):
    return page.locator("#sheet ul.shop li:not(.shop-dept)").filter(has=page.locator(".what", has_text=name))


TOKEN = "github_pat_TEST"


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


def shop(page):
    """Список покупок: {назва рядка: кількість}."""
    page.locator("#sheet ul.shop").wait_for()
    rows = page.locator("#sheet ul.shop li:not(.shop-dept)").evaluate_all(
        "els => els.map(e => [e.querySelector('.what').firstChild.textContent.trim(), e.querySelector('.q').textContent.trim()])")
    return dict(rows)
