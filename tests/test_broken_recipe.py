"""Набір Б: зламаний рецепт не потрапляє на сторінку й не псує вже зібрану книгу."""
import pytest
from playwright.sync_api import expect

BROKEN = {
    "без обовʼязкового поля": lambda text: text.replace("servings: 2\n", ""),
    "невідома категорія": lambda text: text.replace("category: сніданки", "category: вечері"),
    "невідома одиниця": lambda text: text.replace("unit: мл", "unit: відро"),
    "зіпсований YAML": lambda text: text.replace("tags: [швидко]", "tags: [швидко"),
    "без кроків": lambda text: text.replace("1. Залити гречку", "Залити гречку").replace("2. Додати масло", "Додати масло"),
    "id не збігається з файлом": lambda text: text.replace("id: kasha-hrechana", "id: kasha"),
    "нотатки в рецепті (старий формат)": lambda text: text + "\n## Мої нотатки\nВоди більше\n",
    "посилання на рецепт, якого немає": lambda text: text.replace("rating: null", "rating: null\nrelated: [nemaie-takoho]"),
}


@pytest.mark.parametrize("case", list(BROKEN))
def test_broken_recipe_stops_the_pipeline_and_keeps_the_old_page(page, fresh_book, case):
    path = fresh_book.recipes / "kasha-hrechana.md"
    good = path.read_text(encoding="utf-8")
    broken = BROKEN[case](good)
    assert broken != good, "тест не зламав рецепт"
    path.write_text(broken, encoding="utf-8")

    res = fresh_book.run("build")
    assert res.returncode != 0, "конвеєр прийняв зламаний рецепт"
    assert "kasha-hrechana" in res.stdout + res.stderr, "у повідомленні немає назви зламаного файлу"

    # сторінка лишилась такою, якою була до зламу
    page.goto(fresh_book.url)
    expect(page.locator("#count")).to_have_text("7 рецептів")
    expect(page.locator("#grid")).to_contain_text("Каша гречана тестова")

    # після виправлення книга знову збирається
    path.write_text(good, encoding="utf-8")
    fresh_book.build()


def test_two_recipes_with_the_same_title_are_rejected(fresh_book):
    twin = (fresh_book.recipes / "kasha-hrechana.md").read_text(encoding="utf-8").replace("id: kasha-hrechana", "id: kasha-druha")
    (fresh_book.recipes / "kasha-druha.md").write_text(twin, encoding="utf-8")
    assert fresh_book.run("build").returncode != 0


def test_new_recipe_appears_on_the_page_after_rebuild(page, fresh_book):
    new = (fresh_book.recipes / "kasha-hrechana.md").read_text(encoding="utf-8")
    new = new.replace("id: kasha-hrechana", "id: kasha-pshoniana").replace("Каша гречана тестова", "Каша пшоняна тестова")
    (fresh_book.recipes / "kasha-pshoniana.md").write_text(new, encoding="utf-8")
    fresh_book.build()
    page.goto(fresh_book.url)
    expect(page.locator("#count")).to_have_text("8 рецептів")
    page.get_by_role("button", name="Каша пшоняна тестова", exact=True).click()
    expect(page.locator("#sheet h2")).to_have_text("Каша пшоняна тестова")
