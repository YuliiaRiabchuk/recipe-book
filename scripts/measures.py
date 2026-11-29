"""Міри: назва інгредієнта, його вага в грамах, «є вдома».

Одна реалізація для розрахунку КБЖВ (nutrition.py) і для сторінки (build.py кладе готові грами в дані,
сторінка сама нічого не переводить). Список «є вдома» — у scripts/schema.json.
"""
import json
import re

from recipe_lib import DATA_DIR, SCHEMA

MAP_FILE = DATA_DIR / "ingredients_map.json"
PRODUCTS_FILE = DATA_DIR / "products.json"

# мл = г
WATER_LIKE = {"вода", "молоко", "кефір", "бульйон", "овочевий бульйон", "курячий бульйон",
              "мʼясний бульйон", "ряжанка", "йогурт питний"}
# одиниці обʼєму в мл і одиниці, які переводяться у вагу без словника (мл рахується як г)
ML_PER = {**{u: f for u, (base, f) in SCHEMA["unit_base"].items() if base == "мл"}, **SCHEMA["spoon_ml"]}
WEIGHT_ONLY_UNITS = {u: f for u, (_, f) in SCHEMA["unit_base"].items()}
NOTE_GRAMS_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*(г|мл)(?![а-яіїєґa-z])", re.I)


def norm(name):
    """Назва для порівняння: малі літери, один вид апострофа, одинарні пробіли."""
    return re.sub(r"\s+", " ", re.sub(r"[’‘'`ʹ′]", "ʼ", str(name or "").strip().lower()).replace("ё", "е"))


def load_map():
    try:
        return json.loads(MAP_FILE.read_text(encoding="utf-8") or "null") or {}
    except FileNotFoundError:
        return {}


def load_products():
    """Словник продуктів data/products.json {продукт: [варіанти назви]} → ({назва: продукт}, помилки)."""
    try:
        data = json.loads(PRODUCTS_FILE.read_text(encoding="utf-8") or "null") or {}
    except FileNotFoundError:
        return {}, []
    except json.JSONDecodeError as e:
        return {}, [f"помилка JSON: {e}"]
    lookup, errs = {}, []
    for product, variants in data.items():
        if norm(product) != product:
            errs.append(f"«{product}»: назва продукту малими літерами, з апострофом ʼ і без зайвих пробілів")
        if not isinstance(variants, list) or not all(isinstance(v, str) for v in variants):
            errs.append(f"«{product}»: варіанти — список назв")
            continue
        for name in [product] + variants:
            if name in lookup and lookup[name] != product:
                errs.append(f"«{name}» записано до двох продуктів: «{lookup[name]}» і «{product}»")
            lookup[norm(name)] = product
    return lookup, errs


def product_of(name, products):
    """Продукт, до якого зводиться назва інгредієнта; невідома назва — сама собі продукт."""
    n = norm(name)
    return products.get(n, n)


FAT_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")


def entry_for(ing, mapping):
    """Запис словника для інгредієнта. Жирність із примітки («33 %») шукається першою: «вершки 33%», потім «вершки»."""
    n = norm(ing["name"])
    m = FAT_RE.search(ing.get("note") or "")
    if m:
        fat = m.group(1).replace(",", ".").rstrip("0").rstrip(".") if "." in m.group(1).replace(",", ".") else m.group(1)
        entry = mapping.get(f"{n} {fat}%")
        if entry:
            return entry
    return mapping.get(n)


def to_grams(ing, entry, density=None, piece=None):
    """Вага інгредієнта за словником → (грами, None) або (None, причина).

    density (г/мл) і piece (г/шт) — запасні значення з порцій USDA, якщо їх немає у словнику.
    """
    qty, unit, name = ing["qty"], ing["unit"], norm(ing["name"])
    grams_per = entry.get("grams_per") or {}
    if unit == "г":
        return qty, None
    if unit == "кг":
        return qty * 1000, None
    if grams_per.get(unit):
        return qty * grams_per[unit], None
    if unit in ML_PER:
        ml = qty * ML_PER[unit]
        if name in WATER_LIKE:
            return ml, None
        density = entry.get("g_per_ml") or density
        if density:
            return ml * density, None
        return None, f"невідома густина для «{unit}»"
    if unit == "шт" and piece:
        return qty * piece, None
    return None, f"невідома вага одиниці «{unit}» (додай --per {unit}=<г> у confirm)"


def grams(ing, mapping):
    """Вага інгредієнта для сторінки (тарілка в меню): та сама, що йде в КБЖВ.

    Якщо продукту немає у словнику — вага з одиниці (г, кг, мл, л, склянка) або з примітки («0,5 шт», примітка «100 г»).
    """
    qty = ing.get("qty")
    if not isinstance(qty, (int, float)) or isinstance(qty, bool):
        return None
    entry = entry_for(ing, mapping)
    if entry and not entry.get("ignore"):
        g, _ = to_grams(ing, entry)
        if g is not None:
            return g
    if ing.get("unit") in WEIGHT_ONLY_UNITS:
        return qty * WEIGHT_ONLY_UNITS[ing["unit"]]
    m = NOTE_GRAMS_RE.search(ing.get("note") or "")
    return float(m.group(1).replace(",", ".")) if m else None


def is_home(name):
    """Вода, сіль і спеції: є вдома — у список покупок і на тарілку не йдуть."""
    n = norm(name)
    return n in SCHEMA["home"]["always"] or any(stem in n for stem in SCHEMA["home"]["spice_stems"])
