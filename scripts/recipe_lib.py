"""Спільне для скриптів: шляхи, читання рецептів, константи схеми."""
import json
import os
import re
import sys
from pathlib import Path

import yaml

# Корінь книги: за замовчуванням тека репозиторію; змінна RECIPE_BOOK_ROOT спрямовує всі скрипти
# на іншу теку з тією самою структурою (recipes/, guides/, data/, site/, sources/, .env) — так працюють тести.
ROOT = Path(os.environ.get("RECIPE_BOOK_ROOT") or Path(__file__).resolve().parent.parent).resolve()
RECIPES_DIR = ROOT / "recipes"
GUIDES_DIR = ROOT / "guides"
NOTES_DIR = ROOT / "notes"  # нотатки користувачки: notes/<id рецепта>.md, їх пише сторінка через GitHub API
DATA_DIR = ROOT / "data"
SOURCES_DIR = ROOT / "sources"
SITE_FILE = ROOT / "site" / "index.html"

# Схема книги — один файл для скриптів і сторінки: build.py вставляє його в site/index.html поруч із рецептами.
SCHEMA = json.loads((Path(__file__).resolve().parent / "schema.json").read_text(encoding="utf-8"))
CATEGORIES = SCHEMA["categories"]
SUBCATEGORIES = SCHEMA["subcategories"]  # для цих категорій поле subcategory обовʼязкове, порядок = порядок на сторінці
SOURCE_TYPES = SCHEMA["source_types"]
STATUSES = SCHEMA["statuses"]
NUTRITION_STATUSES = SCHEMA["nutrition_statuses"]
UNITS = SCHEMA["units"]
NUTRIENT_KEYS = SCHEMA["nutrient_keys"]

# libyaml у десять разів швидший за чистий Python; результат той самий
YAML_LOADER = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
FRONTMATTER_RE = re.compile(r"\A---\r?\n(.*?)\r?\n---\r?\n?(.*)\Z", re.S)


def utf8_stdout():
    # Windows-консоль за замовчуванням не UTF-8
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except AttributeError:
            pass


def load_env():
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def split_frontmatter(text):
    """Повертає (сирий yaml, тіло) або None, якщо frontmatter немає."""
    m = FRONTMATTER_RE.match(text)
    return (m.group(1), m.group(2)) if m else None


def read_recipe(path):
    """Повертає (meta, body). Кидає ValueError з поясненням."""
    text = Path(path).read_text(encoding="utf-8")
    parts = split_frontmatter(text)
    if not parts:
        raise ValueError("немає YAML frontmatter між рядками '---'")
    try:
        meta = yaml.load(parts[0], Loader=YAML_LOADER)
    except yaml.YAMLError as e:
        raise ValueError(f"помилка YAML: {e}") from None
    if not isinstance(meta, dict):
        raise ValueError("frontmatter має бути словником полів")
    return meta, parts[1]


def recipe_files():
    return sorted(RECIPES_DIR.glob("*.md"))


def find_recipe(ref):
    """Шукає рецепт за id, назвою файлу або шляхом."""
    p = Path(ref)
    if p.exists():
        return p
    candidate = RECIPES_DIR / (ref if ref.endswith(".md") else ref + ".md")
    return candidate if candidate.exists() else None


def sections(body):
    """Розбиває markdown-тіло на {заголовок ## : текст}."""
    result, current, buf = {}, None, []
    for line in body.splitlines():
        m = re.match(r"^##\s+(.+?)\s*$", line)
        if m:
            if current is not None:
                result[current] = "\n".join(buf).strip()
            current, buf = m.group(1), []
        elif current is not None:
            buf.append(line)
    if current is not None:
        result[current] = "\n".join(buf).strip()
    return result


def parse_stages(text):
    """Етапи розділу «Кроки»: підзаголовки ### «Назва · час», під ними необовʼязковий рядок «> коли» і нумеровані кроки.

    Повертає [{title, time, when, steps}] або [], якщо підзаголовків немає (рецепт без етапів).
    """
    stages, cur = [], None
    for line in (text or "").splitlines():
        m = re.match(r"^###\s+(.+?)\s*$", line)
        if m:
            title, _, time = m.group(1).partition(" · ")
            cur = {"title": title.strip(), "time": time.strip(), "when": "", "body": []}
            stages.append(cur)
            continue
        if cur is None:
            continue
        w = re.match(r"^\s*>\s?(.*)$", line)
        if w and not cur["body"]:
            cur["when"] = (cur["when"] + " " + w.group(1)).strip()
        else:
            cur["body"].append(line)
    for s in stages:
        s["steps"] = parse_steps("\n".join(s.pop("body")))
    return stages


def parse_steps(text):
    steps, cur = [], None
    for line in (text or "").splitlines():
        m = re.match(r"^\s*\d+[.)]\s+(.*)$", line)
        if m:
            if cur is not None:
                steps.append(cur.strip())
            cur = m.group(1)
        elif cur is not None and re.match(r"^\s*(#|>)", line):
            # заголовок наступного етапу або його рядок «коли»: крок закінчився
            steps.append(cur.strip())
            cur = None
        elif cur is not None and line.strip():
            cur += " " + line.strip()
    if cur is not None:
        steps.append(cur.strip())
    return steps
