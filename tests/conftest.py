"""E2E-тести книги: на вході тека з рецептами, на виході — сторінка в браузері.

Тести не читають проміжних файлів конвеєра (data/*.json, DATA-блок, поля frontmatter, які пише nutrition.py).
Єдине, що вони знають про конвеєр, — команди в PIPELINE нижче. Після рефакторингу конвеєра міняється лише цей блок.
"""
import functools
import itertools
import http.server
import os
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
PAGE = "site/index.html"  # сторінка відносно кореня книги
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

    def page_bytes(self):
        return (self.root / PAGE).read_bytes()


def make_book(root, base_url, recipes, guides):
    root = Path(root)
    shutil.copytree(recipes, root / "recipes")
    shutil.copytree(guides, root / "guides")
    (root / "data").mkdir()
    for name in ("ingredients_map.json", "products.json"):  # словники ваг і продуктів — вхідні дані книги
        shutil.copy(REPO / "data" / name, root / "data" / name)
    (root / "sources").mkdir()
    (root / "site").mkdir()
    shutil.copy(REPO / PAGE, root / PAGE)  # шаблон сторінки — той, що в репозиторії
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
