import { expect, test, type Page } from "@playwright/test";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).first();
}
async function career(page: Page, classic = false) {
  await page.goto("/");
  await button(page, "Настройки").click();
  if (classic)
    await page.getByLabel("Движок новых турниров").selectOption("classic");
  await page.getByPlaceholder("Случайный").fill("11");
  await button(page, "Готово").click();
  await button(page, "Новая игра").click();
  await button(page, "Возглавить сборную").click();
  await expect(page.locator("h1")).toHaveText("Аргентина");
}
test("seven matches to the trophy, reports and saved history", async ({
  page,
}) => {
  await career(page, true);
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
  await page.getByLabel("Движок новых турниров").selectOption("classic");
  await page.getByPlaceholder("Случайный").fill("37");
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
  await expect(page.locator(".scoreboard h1")).toHaveText("1 : 0");
});

test("friends share the same broadcast, pause and report", async ({
  page,
  browser,
}) => {
  const friend = await browser.newPage({
    viewport: { width: 390, height: 844 },
    locale: "ru-RU",
  });
  try {
    await page.goto("/");
    await button(page, "Играть с друзьями").click();
    await button(page, "Создать комнату").click();
    const link = await page.getByLabel("Ссылка для друзей").inputValue();
    await friend.goto(link);
    await button(friend, "Присоединиться").click();
    await button(page, "Начать турнир").click();
    await button(page, "Состав и тактика").click();
    await button(page, "Применить").click();
    await button(page, "Зажечь команду").click();
    await button(page, "Готов к матчу").click();
    await button(friend, "Готов к матчу").click();
    await expect(page.locator(".scoreboard")).toContainText("В игре");
    await button(friend, "Пауза").click();
    await expect(page.locator(".scoreboard")).toContainText("Пауза");
    await friend.reload();
    await expect(friend.locator(".scoreboard")).toHaveText(
      (await page.locator(".scoreboard").textContent()) || "",
    );
    await button(friend, "Продолжить").click();
    await button(page, "Продолжить").click();
    await expect(page.getByText("Разговор в раздевалке")).toBeVisible({
      timeout: 17000,
    });
    await button(page, "До свистка").click();
    await expect(friend.getByText("За симуляцию · Катар")).toBeVisible();
    await button(friend, "До свистка").click();
    await page.locator(".fixture").first().click();
    await friend.locator(".fixture").first().click();
    await expect(page.locator(".scoreboard")).toContainText("Матч завершён");
    await expect(friend.locator(".scoreboard h1")).toHaveText(
      await page.locator(".scoreboard h1").innerText(),
    );
    expect(
      await friend.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    page.once("dialog", (dialog) => dialog.accept());
    await button(page, "Закрыть комнату").click();
    await expect(friend.locator("h1")).toHaveText("Комната закрыта");
  } finally {
    await friend.close();
  }
});

test("team talk, sound and interactive shot replay", async ({ page }) => {
  await career(page);
  await button(page, "Сосредоточиться").click();
  await expect(button(page, "Сосредоточиться")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(page, "Настройки").click();
  await page.getByLabel("Скорость трансляции").selectOption("8");
  await button(page, "Готово").click();
  await button(page, "Играть матч").click();
  await button(page, "Звук стадиона").click();
  await expect(page.getByLabel("Громкость")).toBeVisible();
  await expect(button(page, "Начать второй тайм")).toBeVisible({
    timeout: 18000,
  });
  await expect(page.locator(".feed")).toContainText("45+");
  await button(page, "Зажечь команду").click();
  await button(page, "Начать второй тайм").click();
  await button(page, "До свистка").click();
  await button(page, "Удары").click();
  await page.locator(".shotdot").first().click();
  await expect(page.getByLabel("Выбрать момент")).toBeVisible();
  await button(page, "Повторить").click();
  await button(page, "Тепловая карта").click();
  await expect(page.locator('circle[fill="url(#warm)"]').first()).toBeVisible();
});

test("historic price, attributes and source credits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await career(page);
  await button(page, "Состав").click();
  await button(page, "Игроки").click();
  await page.getByLabel("Профиль игрока").selectOption("9");
  await expect(page.locator(".scout")).toContainText("02.11.2022");
  await expect(page.locator(".scout")).toContainText("€50 млн");
  await expect(page.locator(".skillGrid b")).toHaveCount(12);
  await expect(page.locator(".valuation")).toContainText("11/11");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await button(page, "Настройки").click();
  await page.locator(".credits summary").click();
  await expect(page.locator(".credits")).toContainText("Kaggle");
});

test("individual instructions, match film, analysis and the daily paper", async ({
  page,
}) => {
  await career(page);
  await page.getByText("Анализ соперника", { exact: true }).click();
  await expect(page.locator(".scouting")).toContainText("Саудовская Аравия");
  await button(page, "Состав").click();
  await button(page, "Роли").click();
  const order = page.locator(".orders select").last();
  await order.selectOption("false9");
  await button(page, "Применить").click();
  await button(page, "Состав").click();
  await button(page, "Роли").click();
  await expect(order).toHaveValue("false9");
  await button(page, "Обзор").click();
  await button(page, "Симуляция").click();
  await expect(page.locator(".film .grass > g[transform]")).toHaveCount(22);
  const player = page.getByLabel("Режим просмотра");
  await player.selectOption("1");
  await page.getByLabel("Скорость повтора").selectOption("4");
  await player.selectOption("2");
  await expect(page.locator(".filmLabel")).toBeVisible();
  await expect(page.locator(".statList button").first()).toBeVisible();
  await button(page, "Передачи").click();
  await expect(page.locator(".laboratory .grass line").first()).toBeVisible();
  await page.locator(".statList button").first().click();
  await button(page, "Движение").click();
  await expect(
    page.locator('.laboratory circle[fill="url(#warm)"]').first(),
  ).toBeVisible();
  await button(page, "Аналитика").click();
  await page.getByLabel("Сборная 2").selectOption("France");
  await expect(page.locator(".compareSkill")).toHaveCount(12);
  await expect(page.getByText("Сборная тура", { exact: true })).toBeVisible();
  await button(page, "Газета").click();
  await expect(page.locator(".medal")).toHaveCount(7);
  await page.locator(".quote").first().click();
  await expect(page.locator("blockquote")).toContainText("Всё решили ребята");
  await page.getByLabel("Номер газеты").selectOption({ index: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".paper h2")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await button(page, "Главное меню").click();
  await page.getByRole("button", { name: /Продолжить · Аргентина/ }).click();
  await button(page, "Газета").click();
  await expect(page.locator("blockquote")).toContainText("Всё решили ребята");
});

test("friends resume with their private keys, retaining the chat", async ({
  page,
  browser,
}) => {
  const friend = await browser.newPage();
  try {
    await page.goto("/");
    await button(page, "Играть с друзьями").click();
    await page.getByLabel("Имя тренера").fill("Тренер");
    await button(page, "Создать комнату").click();
    const link = await page.getByLabel("Ссылка для друзей").inputValue();
    await friend.goto(link);
    await button(friend, "Присоединиться").click();
    await friend.locator(".recovery summary").click();
    const privateKey = await friend.getByLabel("Ключ тренера").inputValue();
    await friend.getByLabel("Сообщение друзьям").fill("Удачи!");
    await button(friend, "Отправить").click();
    await expect(page.locator(".chatStream")).toContainText("Удачи!");
    await button(page, "Начать турнир").click();
    await expect(page.getByText("Установка на матч")).toBeVisible();
    await button(page, "Сохранить и выйти всем").click();
    await expect(friend.locator("h1")).toHaveText("Комната закрыта");
    await page.goto("/#friends");
    await page.getByRole("button", { name: /Продолжить · Катар/ }).click();
    await expect(page.locator(".chatStream")).toContainText("Удачи!");
    await friend.goto(link);
    await friend.reload();
    await friend.getByLabel("Личный ключ", { exact: true }).fill(privateKey);
    await button(friend, "Вернуться в турнир").click();
    await expect(friend.locator(".chatStream")).toContainText("Удачи!");
    await button(friend, "🥩").click();
    await expect(page.locator(".chatStream")).toContainText("🥩");
    page.once("dialog", (dialog) => dialog.accept());
    await button(page, "Закрыть комнату").click();
    await expect(friend.locator("h1")).toHaveText("Комната закрыта");
  } finally {
    await friend.close();
  }
});

test("coach moves a fullback, saves both phases and watches the match from behind goal", async ({
  page,
}) => {
  await career(page);
  await button(page, "Состав").click();
  await button(page, "Тактическая доска").click();
  const fullback = page.locator(".boardField button").nth(1);
  const pos = await fullback.boundingBox();
  await page.mouse.move(pos!.x + pos!.width / 2, pos!.y + pos!.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    pos!.x + pos!.width / 2 + 40,
    pos!.y + pos!.height / 2 + 45,
    { steps: 6 },
  );
  await page.mouse.up();
  expect((await fullback.boundingBox())!.x).toBeGreaterThan(pos!.x + 30);
  const coords = await fullback.getAttribute("style");
  await page.getByRole("button", { name: /^Без мяча/ }).click();
  await page.getByLabel("Схема фазы").selectOption("5-4-1");
  await page.getByLabel("Кого опекать").selectOption({ index: 1 });
  await button(page, "Давить при приёме").click();
  await page.getByLabel("Угловой", { exact: true }).selectOption("far");
  await page.getByLabel("Штрафной", { exact: true }).selectOption("layoff");
  await button(page, "Применить").click();
  await expect(page.locator("h1")).toHaveText("Аргентина");
  await page.reload();
  await page.getByRole("button", { name: /Продолжить · Аргентина/ }).click();
  await button(page, "Состав").click();
  await button(page, "Тактическая доска").click();
  await expect(fullback).toHaveAttribute("style", coords!);
  await expect(page.getByRole("button", { name: /^Без мяча/ })).toContainText(
    "5-4-1",
  );
  await expect(button(page, "Давить при приёме")).toHaveClass(/active/);
  await expect(page.getByLabel("Угловой", { exact: true })).toHaveValue("far");
  await expect(page.getByLabel("Штрафной", { exact: true })).toHaveValue(
    "layoff",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await button(page, "Обзор").click();
  await button(page, "Симуляция").click();
  await page.getByLabel("Камера").selectOption("1");
  await button(page, "Во весь экран").click();
  await expect(page.locator(".theatreScore")).toContainText("Аргентина");
  await page.getByLabel("Камера").selectOption("2");
  await expect(page.locator(".expanded .grass > g").first()).toHaveAttribute(
    "transform",
    /matrix/,
  );
  await button(page, "Свернуть").click();
  await button(page, "Повторы").click();
  await page.getByLabel("Камера").selectOption("2");
  await expect(page.getByLabel("Замедлять голы")).toBeChecked();
  await expect(page.locator(".filmLabel")).toBeVisible();
  await button(page, "Газета").click();
  await expect(page.locator(".paper .story")).toBeVisible();
  const issue = page.getByLabel("Номер газеты");
  const day = await issue.inputValue();
  const article = await page.locator(".paper").innerText();
  await issue.selectOption({ index: 0 });
  await issue.selectOption(day);
  await expect(page.locator(".paper")).toHaveText(article, {
    useInnerText: true,
  });
});
