"""Одноразове перенесення даних автора з «Порад» у поле author_nutrition.

Раніше калорійність від автора жила реченням у «## Поради»: «За даними автора: 250 ккал на порцію, Б/Ж/В 20/10/15 г.»
Тепер це поле frontmatter: author_nutrition: { kcal: 250, protein: 20, fat: 10, carbs: 15, per: порція }.
Речення з «Порад» прибирається; решта рядка («Вага страви 590 г.», «на 100 г філе») лишається порадою.
Скрипт можна запускати повторно. Після злиття гілки в main його можна видалити.

Запуск: python scripts/migrate_author_nutrition.py
"""
import re

from recipe_lib import recipe_files, split_frontmatter, utf8_stdout

NUM = r"[0-9]+(?:[.,][0-9]+)?"
LINE_RE = re.compile(
    rf"^(?P<lead>\s*[-*]\s+)?За даними автора: (?P<kcal>{NUM}) ккал на (?P<per>порцію|100 г)(?P<of> [^,.]+?)?"
    rf"(?:, Б/Ж/В (?P<p>{NUM}|—)/(?P<f>{NUM}|—)/(?P<c>{NUM}|—) г(?: на 100 г)?)?(?:\.|,)\s*(?P<rest>.*)$")


def num(text):
    if text in (None, "—"):
        return "null"
    v = float(text.replace(",", "."))
    return str(int(v)) if v == int(v) else str(v)


def migrate(path):
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    fm, body = split_frontmatter(text)
    if re.search(r"^author_nutrition:", fm, re.M):
        return False
    lines, field = [], None
    for line in body.split("\n"):
        m = LINE_RE.match(line) if field is None else None
        if not m:
            lines.append(line)
            continue
        per = "порція" if m["per"] == "порцію" else "100г"
        field = (f"author_nutrition: {{ kcal: {num(m['kcal'])}, protein: {num(m['p'])}, fat: {num(m['f'])}, "
                 f"carbs: {num(m['c'])}, per: {per} }}")
        rest = [m["rest"].strip()] if m["rest"].strip() else []
        if m["of"]:
            rest.insert(0, f"Дані автора — на 100 г{m['of']}.")
        if rest:
            lines.append((m["lead"] or "") + " ".join(rest))
    if field is None:
        return False
    body = "\n".join(lines)
    # розділ «Поради», у якому більше нічого немає, прибираємо
    body = re.sub(r"^## Поради[ \t]*\n(?=\s*(## |\Z))", "", body, flags=re.M).rstrip("\n") + "\n"
    fm = re.sub(r"^(nutrition_status:.*)$", lambda s: s.group(1) + "\n" + field, fm, count=1, flags=re.M)
    path.write_text(f"---\n{fm}\n---\n{body}", encoding="utf-8", newline="\n")
    return True


def main():
    utf8_stdout()
    print(f"Рецептів оновлено: {sum(migrate(p) for p in recipe_files())}")


if __name__ == "__main__":
    main()
