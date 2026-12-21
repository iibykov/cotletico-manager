import {
  clock,
  db,
  name,
  playerName,
  type Match,
  type Moment,
  type Fixture,
} from "./model";

// An edition is reproducible even when the reader switches name language.
function editor(m: Fixture, column: string) {
  let seed = m.number;
  for (const c of [
    column,
    ...m.teams,
    ...("score" in m ? (m as Match).score : []),
  ].join("/"))
    seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  return (...lines: string[]) =>
    lines[((seed ^ (seed >>> 16)) >>> 0) % lines.length];
}

function subject(team: string, initial = true) {
  const prefix = initial ? "Сборная " : "сборная ";
  return team === "USA"
    ? prefix + "США"
    : team === "Netherlands"
      ? prefix + "Нидерландов"
      : name(team);
}

export function matchStory(m: Match) {
  const title = editor(m, "title"),
    copy = editor(m, "copy");
  const [a, b] = m.teams.map(name),
    w = m.winner && subject(m.winner);
  const goals = m.events.filter((e) => e.kind === "goal" || e.kind === "own");
  const diff = Math.abs(m.score[0] - m.score[1]);
  const win = m.teams.indexOf(m.winner || "");
  const tally = [0, 0];
  let comeback = false;
  const sequence = goals.map((e) => {
    tally[e.side]++;
    if (win >= 0 && tally[win] < tally[1 - win]) comeback = true;
    return {
      e,
      margin: tally[e.side] - tally[1 - e.side],
      score: tally.join("–"),
    };
  });
  const key = w
    ? sequence.filter(({ e, margin }) => e.side === win && margin === 1).at(-1)
    : sequence.at(-1);
  const hit = key?.e;
  const superSub =
    hit?.kind === "goal" &&
    m.events.find(
      (e) =>
        e.side === hit.side &&
        e.kind === "sub" &&
        e.player === hit.player &&
        m.events.indexOf(e) < m.events.indexOf(hit),
    );
  const scorers = goals.filter(
    (e) => e.kind === "goal" && (!w || e.side === win),
  );
  const totals = scorers
    .map((e) => ({
      e,
      n: scorers.filter((x) => x.side === e.side && x.player === e.player)
        .length,
    }))
    .sort((u, v) => v.n - u.n);
  const star = totals[0],
    hero = star && playerName(m, star.e);
  const saves = m.events.filter((e) => e.kind === "save");
  const busy = [0, 1].map((side) => saves.filter((e) => e.side !== side));
  const keeperSide = busy[0].length >= busy[1].length ? 0 : 1;
  const stops = busy[keeperSide],
    id = stops[0]?.keeper;
  const keeper =
    id != null && stops.every((e) => e.keeper === id)
      ? db.teams[m.teams[keeperSide]].players[id].short
      : undefined;
  const late = hit && hit.minute >= 85;
  const total = m.score[0] + m.score[1];
  function headline() {
    if (m.number === 64 && w)
      return title(
        w + " — чемпион мира! Последнее слово в Катаре",
        "Кубок нашёл хозяина! Весь вечер на сцене — " + w,
        "Путь к титулу пройден. " + w + " на вершине",
      );
    if (m.pens)
      return title(
        "До последнего удара. Серию выигрывает " + subject(m.winner!, false),
        "Нервы крепче стали! " + w + " побеждает по пенальти",
        "120 минут на равных, а с точки точнее " + w,
      );
    if (star?.n >= 3)
      return star.n === 3
        ? hero + " оформляет хет-трик за один вечер"
        : hero + " неудержим! Голов за матч — " + star.n;
    if (!w) {
      if (!total)
        return keeper && stops.length >= 4
          ? keeper + " закрывает ворота на замок"
          : title(
              a + " и " + b + " не распечатали ворота",
              "Два сухих матча в одном. " + a + " и " + b + " делят очки",
              "Без голов. Вратари забирают по очку",
            );
      if (late)
        return title(
          "В последний момент! " +
            subject(m.teams[hit.side]) +
            " спасает ничью",
          clock(hit) +
            " на часах! " +
            subject(m.teams[hit.side]) +
            " сравнивает счёт",
        );
      if (total >= 4)
        return title(
          "Голевая перестрелка без победителя",
          a + " и " + b + " устроили праздник для нейтральных зрителей",
        );
      return title(
        "По голу, по очку. " + a + " и " + b + " расходятся миром",
        "На двоих два гола. Ничья устраивает всех?",
        a + " и " + b + " обменялись голами",
      );
    }
    if (comeback && hit && hit.kind === "goal")
      return w + " отыгрывается! Решающий гол забил " + playerName(m, hit);
    if (comeback)
      return title(
        "Сначала пропустили, потом победили. " + w + " переворачивает матч",
        w + " отыгрывается и забирает победу",
      );
    if (superSub)
      return (
        playerName(m, hit!) + " выходит со скамейки и выводит команду вперёд"
      );
    if (star?.n === 2)
      return title(
        hero + " оформляет дубль, " + subject(m.winner!, false) + " побеждает",
        "Дважды в цель! " + hero + " приносит команде победу",
      );
    if (late)
      return title(
        "Развязка на финише! " + w + " вырывает победу",
        clock(hit) + " на часах. " + w + " выходит вперёд",
      );
    if (db.teams[m.teams[1 - win]].rating > db.teams[m.winner!].rating + 5)
      return title(
        "Сенсация дня! " + w + " оставляет фаворита ни с чем",
        w + " ломает все прогнозы",
      );
    if (diff >= 3)
      return title(
        w + " громит соперника. Разница в счёте — " + diff,
        w + " выигрывает с запасом",
        "Крупная победа! " + w + " показывает класс",
      );
    if (!m.score[1 - win] && stops.length >= 4 && keeper && win === keeperSide)
      return (
        keeper + " выручает, " + subject(m.winner!, false) + " побеждает всухую"
      );
    if (hit?.kind === "own")
      return (
        "Чужая ошибка на вес победы. " + w + " выходит вперёд после автогола"
      );
    if (total === 1 && hit && hit.kind === "goal") {
      if (hit.combo === "wall")
        return "Стенка на вес победы. " + hero + " забивает единственный мяч";
      if (hit.combo === "rebound")
        return hero + " решил судьбу матча на добивании";
      if (hit.context === "free")
        return hero + " приносит победу ударом со штрафного";
      if (hit.context === "penalty")
        return "Всё решил пенальти. С точки безупречен " + hero;
      if (hit.context === "corner")
        return "Угловой, гол, победа! Подачу замкнул " + hero;
    }
    if (total === 1)
      return title(
        w + " решает всё одним ударом",
        "Одного гола хватило. " + w + " удерживает перевес",
        hero + " забивает единственный мяч встречи",
      );
    return title(
      w +
        " празднует победу! На двоих — " +
        total +
        " " +
        plural(total, ["гол", "гола", "голов"]),
      w + " сильнее в атаке. Итог — " + m.score.join("–"),
      "Финальный свисток! Победу празднует " + subject(m.winner!, false),
    );
  }
  const lines: string[] = [];
  if (m.pens) {
    const kick = m.events
      .filter((e) => ["converted", "missed"].includes(e.kind))
      .at(-1);
    lines.push(
      "После двух часов игры — " +
        m.score.join("–") +
        ". Серия пенальти закончилась со счётом " +
        m.pens.join("–") +
        ".",
    );
    if (kick)
      lines.push(
        playerName(m, kick) +
          (kick.kind === "converted"
            ? " реализовал решающий удар."
            : " не забил последний пенальти в серии."),
      );
  } else if (hit && key) {
    if (comeback || (!w && sequence.length > 2))
      lines.push(
        "Как менялся счёт — " + sequence.map((g) => g.score).join(" → ") + ".",
      );
    if (superSub)
      lines.push(
        "На " +
          clock(superSub) +
          " тренер выпустил свежего игрока. Замена сработала.",
      );
    const actor = playerName(m, hit);
    const origin =
      hit.kind === "own"
        ? " срезал мяч в свои ворота"
        : hit.context === "free"
          ? " забил прямым ударом со штрафного"
          : hit.context === "penalty"
            ? " реализовал пенальти"
            : hit.context === "corner"
              ? " отличился после углового"
              : hit.context === "keeper"
                ? " пришёл на угловой и забил"
                : hit.combo === "rebound"
                  ? " оказался первым на добивании"
                  : hit.combo === "wall"
                    ? " завершил стенку точным ударом"
                    : hit.combo === "through"
                      ? " замкнул передачу вразрез"
                      : hit.combo === "cutback"
                        ? " забил после паса назад с края штрафной"
                        : copy(
                            " отправил мяч в сетку",
                            " пробил точно в цель",
                            " переиграл вратаря",
                          );
    lines.push(clock(hit) + " · " + actor + origin + " — " + key.score + ".");
    if (hit.kind === "goal" && hit.other != null) {
      const assister = db.teams[m.teams[hit.side]].players[hit.other].short;
      lines.push(
        editor(m, "assist")(
          "Голевой пас отдал " + assister + ".",
          "Ещё один автор гола — " +
            assister +
            ". Именно он отдал последний пас.",
          "В графе «передачи» отметился " + assister + ".",
        ),
      );
    }
  }
  const close = m.events
    .filter(
      (e) =>
        e.xg != null &&
        ["save", "wide", "woodwork", "clearance"].includes(e.kind),
    )
    .sort((x, y) => y.xg! - x.xg!)[0];
  if (!total && !close && !stops.length && m.stats.every((s) => !s.onTarget))
    lines.push("За всю встречу ни одна из команд не попала в створ.");
  if (keeper && stops.length >= 4)
    lines.push(
      keeper.charAt(0).toUpperCase() +
        keeper.slice(1) +
        " отразил " +
        stops.length +
        " " +
        plural(stops.length, ["удар", "удара", "ударов"]) +
        ".",
    );
  else if (close && (!total || close.xg! >= 0.25)) {
    lines.push(
      "Шанс у сборной «" +
        name(m.teams[close.side]) +
        "» на " +
        clock(close) +
        ". " +
        playerName(m, close) +
        (
          {
            wide: " пробил мимо.",
            save: " не смог переиграть вратаря.",
            woodwork: " попал в каркас ворот.",
            clearance: " пробил, но мяч вынесли с линии.",
          } as Record<string, string>
        )[close.kind],
    );
  } else if (w && !m.pens && m.stats[win].shots < m.stats[1 - win].shots)
    lines.push("Проиграли по ударам, зато точнее распорядились моментами.");
  if (!lines.length && stops.length)
    lines.push(
      "На счету вратаря сборной «" +
        name(m.teams[keeperSide]) +
        "» " +
        stops.length +
        " " +
        plural(stops.length, ["сейв", "сейва", "сейвов"]) +
        ".",
    );
  const notes: string[] = [];
  for (const [side, team] of m.teams.entries()) {
    const events = m.events.filter((e) => e.side === side);
    const plays = (kind: string) => events.filter((e) => e.kind === kind);
    const sweep = plays("sweep").at(-1);
    const error = plays("mistake").at(-1);
    const through = plays("through").at(-1);
    if (sweep)
      notes.push(
        clock(sweep) +
          " · " +
          playerName(m, sweep) +
          " прочитал рывок и успел первым к мячу. На этот раз вратарь сыграл за всю линию защиты.",
      );
    if (error && error.rival != null)
      notes.push(
        clock(error) +
          " · " +
          playerName(m, error) +
          " замешкался на своей половине. За такую потерю на разборе наверняка спросят. Мяч перехватил " +
          db.teams[m.teams[1 - side]].players[error.rival].short +
          ".",
      );
    if (through && through.other != null)
      notes.push(
        clock(through) +
          " · " +
          playerName(m, through) +
          " нашёл щель между защитниками. На пас вразрез открылся " +
          db.teams[team].players[through.other].short +
          ".",
      );
    if (
      m.stats[side].corners >= 6 &&
      !plays("goal").some(
        (e) => e.context === "corner" || e.context === "keeper",
      ) &&
      !plays("corner").some((e) => e.routine === "short")
    )
      notes.push(
        "Сборная «" +
          name(team) +
          "» подала " +
          m.stats[side].corners +
          " " +
          plural(m.stats[side].corners, ["угловой", "угловых", "угловых"]) +
          ". Ни одного гола первым же ударом после подачи.",
      );
    const runs = events.filter((e) => e.xg != null && e.receive).length;
    if (runs >= 4)
      notes.push(
        "Игроки сборной «" +
          name(team) +
          "» часто шли вперёд с мячом. Ударов после прохода — " +
          runs +
          " из " +
          m.stats[side].shots +
          ".",
      );
  }
  return {
    headline: headline(),
    body: lines.join(" "),
    note: notes.length ? editor(m, "analyst")(...notes) : undefined,
  };
}

export function controversy(m: Match, e: Moment) {
  const pick = editor(m, "dispute");
  const hero = playerName(m, e);
  if (e.kind === "disallowed")
    return pick(
      "VAR отменил гол. В студии уже четвёртый раз ставят на паузу один и тот же кадр.",
      e.reason === "offside"
        ? hero + " успел отпраздновать гол. Линии на экране показали офсайд."
        : hero +
            " забил после углового. При просмотре судья увидел нарушение в атаке.",
      "Пока судья смотрел повтор, трибуны разделились на два лагеря. Гол в итоге отменили.",
    );
  if (e.kind === "own")
    return pick(
      "После автогола защитники попросили перепроверить, в какую сторону атакует команда.",
      hero +
        " срезал мяч в собственные ворота. Вопрос о том, кто должен был страховать, оставим тренеру.",
      hero + " меньше всех захочет пересматривать этот автогол.",
    );
  if (e.kind === "bench" || e.kind === "coach")
    return pick(
      "После гола на скамейке закипели страсти. Четвёртый арбитр оказался в центре внимания.",
      "Мяч уже в сетке, а у кромки поля своя драма. Скамейка до сих пор не может успокоиться.",
    );
  return pick(
    hero +
      (e.kind === "second"
        ? " получил второе предупреждение. Больше всех удивился он сам."
        : " увидел перед собой прямую красную. Цена одного стыка — весь остаток матча."),
    "После удаления тренер и судья разошлись во взглядах на правила.",
    "Сократился состав сборной «" +
      name(m.teams[e.side]) +
      "». Раньше времени в раздевалку отправился " +
      hero +
      ".",
  );
}
function plural(n: number, forms: string[]) {
  const k = new Intl.PluralRules("ru").select(n);
  return forms[k === "one" ? 0 : k === "few" ? 1 : 2];
}

export function fans(m: Match) {
  const has = (kind: string) => m.events.some((e) => e.kind === kind);
  const choice = editor(m, "stands");
  const top = m.stats[0].shots > m.stats[1].shots ? 0 : 1;
  const shots = m.stats[top].shots,
    club = name(m.teams[top]);
  const exclaim = m.pens
    ? choice(
        "На третьем пенальти выключил звук. На четвёртом понял, что кричу сам.",
        "Серию слушал из коридора. Как там наши?",
      )
    : has("disallowed")
      ? choice(
          "Повтор посмотрели все, кроме соседа. Он до сих пор празднует.",
          "Когда отменили гол, пришлось отменить и объятия с незнакомцем.",
        )
      : has("forward")
        ? "Когда вратарь побежал на угловой, я уже встал у своих ворот. На всякий случай."
        : has("woodwork")
          ? choice(
              "В следующий раз сяду подальше от штанги. До сих пор звенит.",
              "По звуку штанги определяю стадион. Ещё пару матчей — и буду угадывать минуту.",
            )
          : has("own")
            ? "Вот зачем папа всегда говорил мне сначала посмотреть, где наши ворота."
            : has("rebound")
              ? choice(
                  "Пока я искал, куда отскочил мяч, они уже успели его подобрать.",
                  "Меня на подбор! Я в первом ряду!",
                  "На отскоке я чуть было не выбил из рук соседа его ужин.",
                  "Как только мяч отскочил, весь наш ряд синхронно пробил по воздуху.",
                  "Мяч отскочил. Дальше ничего не видел, весь сектор вскочил.",
                )
              : has("wall")
                ? "Вот бы мы по воскресеньям так в стенку играли. У нас пока только в забор."
                : choice(
                    "Голос остался на стадионе. Если найдёте, я в секторе Б.",
                    "Объяснял сыну офсайд на котлетах. К перерыву съели всю защиту.",
                    "Кто забрал мой шарф? Я его минуте на пятой вверх подбросил.",
                  );
  return [
    [
      editor(m, "reporter")(
        "@у_углового",
        "@цифры_на_шарфе",
        "@левый_край",
        "@второй_ярус",
      ),
      club +
        " — " +
        shots +
        " " +
        plural(shots, ["удар", "удара", "ударов"]) +
        ". " +
        (!m.score[top]
          ? choice(
              "Может, пора проверить размер ворот?",
              "А гол так и не увидел.",
            )
          : m.winner === m.teams[1 - top]
            ? "Кто там говорил, что количество перейдёт в качество?"
            : choice(
                "А я ведь каждый раз вставал!",
                "Передайте гостям из следующего ряда мои извинения.",
                "Кажется, пора менять сетку за воротами.",
              )),
    ],
    [
      editor(m, "fan")(
        "@диванный_мистер",
        "@сектор_Б",
        "@батя_на_варе",
        "@голос_сорван",
        "@котлета_в_булке",
      ),
      exclaim,
    ],
  ];
}

export function forecast(f: Fixture) {
  const [a, b] = f.teams
    .slice()
    .sort((x, y) => db.teams[y].rating - db.teams[x].rating);
  const delta = db.teams[a].rating - db.teams[b].rating;
  const pick = editor(f, "preview");
  if (delta < 2)
    return f.group
      ? pick(
          "Составы равны. Запишу в блокнот 1–1.",
          "Мой прогноз — ничья. Здесь я бы поберёг силы до перерыва.",
          "Сложно выбрать фаворита. Рискну поставить на 2–2.",
        )
      : pick(
          "Жду дополнительного времени. Думаю, стоит потренировать пенальти.",
          "Равная пара. Один стандарт может решить, кто победит.",
        );
  if (f.weather?.kind === "rain")
    return (
      "По составу впереди " +
      name(a) +
      ". Но в дождь я бы особенно опасался ударов с отскоком."
    );
  if (f.weather?.kind === "hot")
    return (
      "Мой фаворит — " +
      name(a) +
      ". В такую жару я бы оставил пару замен на последние двадцать минут."
    );
  return pick(
    "Мой выбор — " +
      name(a) +
      ". Жду победу " +
      (delta > 6 ? "в два мяча." : "с минимальным перевесом."),
    name(a) +
      " сильнее по именам. Интересно, что будет, если первой забьёт сборная «" +
      name(b) +
      "».",
    "Думаю, победит " +
      subject(a, false) +
      ". Сопернику я бы посоветовал поискать счастья на стандартах.",
  );
}

export function interview(m: Match, team: string) {
  const win = m.winner === team;
  const pick = editor(m, team);
  const q = m.pens
    ? "Как выбирали тех, кто пойдёт бить пенальти?"
    : m.events.some((e) => e.kind === "disallowed")
      ? "Что успели подумать, пока судья смотрел повтор?"
      : m.events.some((e) => e.kind === "goal" && e.minute >= 85)
        ? "Что происходило на скамейке в концовке?"
        : win
          ? pick(
              "Кого похвалите за эту победу?",
              "Какой момент пересмотрите с командой?",
            )
          : m.winner
            ? "Что скажете болельщикам после поражения?"
            : "Эта ничья для вас — очко в плюс или два потерянных?";
  const answers: Record<string, string> = {
    credit:
      "Всё решили ребята. " +
      (m.pens
        ? "Сами назвали тех, кто готов пробить."
        : win
          ? pick(
              "С такой самоотдачей можно мечтать о многом.",
              "Победу принесли и те, кто готовил команду всю неделю.",
              "Хвалю всю команду, от первого до последнего номера.",
            )
          : "Они отдали все силы. Я по-прежнему верю в каждого."),
    calm: pick(
      "Пока эмоции слишком свежи. Сначала пересмотрим ключевые эпизоды.",
      "В раздевалке уже говорили об этом. Пусть разговор останется между нами.",
      "Дайте мне десять минут и стакан воды. Хотя лучше два.",
    ),
    blame: pick(
      "На тренировке у нас другой футбол. Кто-нибудь видел, куда он делся?",
      "Кое-кто забыл установку ещё в коридоре. Поговорим на разборе.",
      "Слишком много самодеятельности. Мы договаривались играть иначе.",
    ),
  };
  if (m.pens) {
    answers.calm =
      "Смотрели, у кого остались силы. Окончательный порядок определили перед серией.";
    answers.blame =
      "Список у меня был. Жаль, что не все вызвались бить, когда дошло до дела.";
  } else if (m.events.some((e) => e.kind === "disallowed")) {
    answers.credit =
      "Пока шла проверка, капитан собрал ребят. Горжусь тем, что никто не потерял голову.";
    answers.calm = "Думал, как будем играть при обоих вариантах счёта.";
    answers.blame =
      "Думал о том, сколько раз просил не спорить с арбитром. Видимо, зря.";
  } else if (m.events.some((e) => e.kind === "goal" && e.minute >= 85)) {
    answers.credit =
      "Всё решили ребята. На бровке у нас уже не осталось голоса.";
    answers.calm =
      "Признаюсь, не сразу понял, сколько ещё играть. Спросил у помощника.";
    answers.blame =
      "На скамейке было слишком шумно. Пора научиться держать себя в руках.";
  }
  return { q, answers };
}
