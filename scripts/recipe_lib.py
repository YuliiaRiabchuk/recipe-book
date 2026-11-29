"""Спільне для скриптів: шляхи, читання рецептів, константи схеми."""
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
DATA_DIR = ROOT / "data"
SOURCES_DIR = ROOT / "sources"
SITE_FILE = ROOT / "site" / "index.html"

CATEGORIES = ["сніданки", "супи", "салати", "закуски", "основні", "соуси", "випічка", "десерти", "напої", "заготовки", "основи"]
# Підрозділи: для цих категорій поле subcategory обовʼязкове, порядок = порядок на сторінці
SUBCATEGORIES = {
    "сніданки": ["вівсянка й каші", "сирники й запіканки", "млинці, панкейки й вафлі", "йогурт, боули й гранола", "пудинги й чіа", "солодкі тости й фрукти", "омлети й фрітати", "яєчні сніданки", "тости й сендвічі з яйцем", "тости й сендвічі з рибою", "тости й сендвічі з мʼясом", "овочеві й сирні тости", "лаваш, роли й тортильї", "боули й крупи", "сніданкові тарілки"],
    "основи": ["тісто", "креми й топінги"],
    "закуски": ["мариновані", "мʼясні й рибні", "хумуси й намазки", "бутерброди й канапки", "хрумкі снеки"],
    "салати": ["легкі овочеві й сирні", "з птицею", "з рибою й морепродуктами", "теплі салати", "боули й салатні човники", "класичні й шарові"],
    "супи": ["білкові супи", "крем-супи", "супи й рагу"],
    "основні": ["курка та індичка", "яловичина, телятина й свинина", "риба та морепродукти", "котлети й фрикадельки", "wok і азійська локшина", "паста й локшина з білком", "крупа + білок", "бобові та зернові", "вегетаріанські білкові", "овочеві запіканки з білком", "ситні запечені обіди", "середземноморські та «кафешні»", "салати-боули", "млинці, роли й бургери", "ситні перекуси"],
    "десерти": ["чизкейки", "пана-кота, пудинги, муси", "десерти в чашці", "протеїнові десерти", "батончики й цукерки", "морозиво", "кекси й печиво", "швидкі перекуси"],
    "випічка": ["закваска", "хліб", "булочки й бейгли", "піца й фокача", "пироги, кекси, крекери", "кіші й тарти", "фітнес-випічка", "великодні паски"],
}
SOURCE_TYPES =["book", "pdf", "video", "link", "telegram", "own"]
STATUSES = ["спробувати", "приготовано", "улюблене", "не-сподобалось"]
NUTRITION_STATUSES = ["повний", "частковий", "немає"]
UNITS = ["г", "кг", "мл", "л", "шт", "ч.л.", "ст.л.", "склянка", "зубчик", "пучок", "дрібка"]
NUTRIENT_KEYS = ["kcal", "protein", "fat", "carbs"]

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
        meta = yaml.safe_load(parts[0])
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
        elif cur is not None and line.strip():
            cur += " " + line.strip()
    if cur is not None:
        steps.append(cur.strip())
    return steps
