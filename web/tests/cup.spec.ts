import { expect, test, type Page } from "@playwright/test";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).first();
}
async function career(page: Page) {
  await page.goto("/");
  await button(page, "Настройки").click();
  await page.getByPlaceholder("Случайный").fill("25");
  await button(page, "Готово").click();
  await button(page, "Новая игра").click();
  await button(page, "Возглавить сборную").click();
  await expect(page.locator("h1")).toHaveText("Аргентина");
}
test("seven matches to the trophy, reports and saved history", async ({
  page,
}) => {
  await career(page);
  for (let i = 0; i < 7; i++) {
    await button(page, "Симуляция").click();
    await expect(page.locator(".scoreboard")).toContainText("Матч завершён");
    await button(page, i === 6 ? "Итоги турнира" : "К обзору").click();
  }
  await expect(page.locator(".champion")).toContainText(
    "Вы привели сборную к победе",
  );
  await button(page, "Плей-офф").click();
  await expect(page.locator(".tie:enabled")).toHaveCount(16);
  await button(page, "Группы").click();
  await expect(page.locator("tbody tr")).toHaveCount(32);
  await button(page, "Лидеры").click();
  await button(page, "Сборная турнира").click();
  await expect(page.locator("tbody tr")).toHaveCount(11);
  await button(page, "Главное меню").click();
  await button(page, "История").click();
  await page.locator(".save").first().click();
  await button(page, "Обзор финала").click();
  await expect(page.locator(".scorebox")).toContainText("Финал");
});
test("lineup, tempo, live substitution and reload", async ({ page }) => {
  await career(page);
  await button(page, "Состав").click();
  await page.getByLabel("Схема").selectOption("4-3-3");
  await button(page, "Автоподбор").click();
  await button(page, "Тактика").click();
  await button(page, "Быстрый").click();
  await button(page, "Применить").click();
  await button(page, "Играть матч").click();
  await expect(page.locator(".scoreboard")).toContainText("В игре · 1′");
  await button(page, "Пауза").click();
  await button(page, "Замены и тактика").click();
  await expect(page.getByLabel("Схема")).toHaveValue("4-3-3");
  await page.locator(".footballer").last().click();
  await page.locator(".bench button").first().click();
  await button(page, "Применить").click();
  await expect(page.locator(".feed")).toContainText("Замена.");
  await page.reload();
  await page.getByRole("button", { name: /Продолжить · Аргентина/ }).click();
  await expect(page.locator(".feed")).toContainText("Замена.");
  await button(page, "До свистка").click();
  await button(page, "К обзору").click();
  await expect(page.locator(".error")).toHaveCount(0);
});
test("mobile quick simulation and calendar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "Быстрая симуляция").click();
  await expect(page.locator(".champion")).toContainText("64 матча");
  await button(page, "Календарь").click();
  await expect(page.locator(".fixture:enabled")).toHaveCount(64);
  await page.locator(".fixture").last().click();
  await expect(page.locator(".scorebox")).toContainText("Финал");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test("player names follow the locale and can be changed without restarting", async ({
  browser,
}) => {
  const page = await browser.newPage({ locale: "ru-RU" });
  await career(page);
  await button(page, "Состав").click();
  await expect(page.locator(".pitch")).toContainText("Месси");
  await button(page, "Роли").click();
  await expect(page.getByLabel("Пенальти")).not.toContainText(
    "Эмилиано Мартинес",
  );
  await button(page, "Настройки").click();
  await page.getByLabel("Имена футболистов").selectOption("original");
  await button(page, "Готово").click();
  await expect(page.locator(".pitch")).toContainText("Messi");
  await page.reload();
  await button(page, "Настройки").click();
  await expect(page.getByLabel("Имена футболистов")).toHaveValue("original");
  await page.close();
});
test("VAR temporarily holds the score and displays the referee decision", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, "Настройки").click();
  await page.getByPlaceholder("Случайный").fill("25");
  await page.getByLabel("Скорость трансляции").selectOption("8");
  await button(page, "Готово").click();
  await button(page, "Новая игра").click();
  await page.locator(".groups button").filter({ hasText: "Катар" }).click();
  await button(page, "Возглавить сборную").click();
  await button(page, "Играть матч").click();
  await expect(page.getByRole("status")).toContainText("VAR");
  await expect(page.locator(".scoreboard h1")).toHaveText("0 : 0");
  const possession = await page
    .locator(".stat")
    .first()
    .locator("b")
    .allTextContents();
  expect(possession.map((s) => parseInt(s)).reduce((a, b) => a + b)).toBe(100);
  await expect(page.locator(".confirmed")).toBeVisible();
  await expect(page.locator(".scoreboard h1")).toHaveText("0 : 1");
});
