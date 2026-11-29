"""Одноразове перенесення нотаток із рецептів у notes/<id>.md.

Раніше нотатки жили в розділі «## Мої нотатки» наприкінці recipes/<id>.md. Тепер рецепт цього розділу не має:
текст користувачки лежить у notes/<id>.md, а технічний рядок «> КБЖВ частковий: …» став полем nutrition_missing.
Скрипт можна запускати повторно: рецепти без розділу він не чіпає. Після злиття гілки в main його можна видалити.

Запуск: python scripts/migrate_notes.py
"""
import json
import re

from recipe_lib import NOTES_DIR, recipe_files, split_frontmatter, utf8_stdout

SECTION_RE = re.compile(r"^## Мої нотатки[^\n]*\n?", re.M)
PARTIAL_RE = re.compile(r"^> КБЖВ частковий: не пораховано (.*?)\.?\s*$")


def migrate(path):
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    m = SECTION_RE.search(text)
    if not m:
        return None
    head, tail = text[:m.start()].rstrip("\n") + "\n", text[m.end():]
    missing, mine = [], []
    for line in tail.split("\n"):
        p = PARTIAL_RE.match(line)
        if p:
            missing += [x.strip() for x in p.group(1).split("; ") if x.strip()]
        else:
            mine.append(line)
    note = "\n".join(mine).strip()
    if missing:
        fm, body = split_frontmatter(head)
        line = "nutrition_missing: [" + ", ".join(json.dumps(x, ensure_ascii=False) for x in missing) + "]"
        fm = re.sub(r"^(nutrition_status:.*)$", lambda s: s.group(1) + "\n" + line, fm, count=1, flags=re.M)
        head = f"---\n{fm}\n---\n{body}"
    path.write_text(head, encoding="utf-8", newline="\n")
    if note:
        NOTES_DIR.mkdir(exist_ok=True)
        target = NOTES_DIR / path.name
        old = target.read_text(encoding="utf-8").strip() if target.exists() else ""
        target.write_text((old + "\n\n" if old else "") + note + "\n", encoding="utf-8", newline="\n")
    return bool(note), bool(missing)


def main():
    utf8_stdout()
    done = [r for r in (migrate(p) for p in recipe_files()) if r]
    print(f"Рецептів оновлено: {len(done)}, нотаток перенесено в notes/: {sum(n for n, _ in done)}, "
          f"позначок «КБЖВ частковий» стало полем nutrition_missing: {sum(m for _, m in done)}")


if __name__ == "__main__":
    main()
