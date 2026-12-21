import { useState } from "react";
import {
  db,
  name,
  type Controls,
  type TournamentState,
  type Match,
} from "./model";
import { FixtureRow, Team } from "./ui";

const answers: Record<string, string> = {
  credit: "Всё решили ребята. Завтра у всей команды выходной.",
  calm: "Давайте сначала посмотрим запись. У меня с последним повтором ещё есть вопросы.",
  blame: "На тренировке у нас другой футбол. Кто-нибудь видел, куда он делся?",
};
function quantity(n: number, forms: [string, string, string]) {
  const i = new Intl.PluralRules("ru-RU").select(n);
  return n + " " + forms[i === "one" ? 0 : i === "few" ? 1 : 2];
}
function reaction(m: Match) {
  const kinds = m.events.map((e) => e.kind);
  if (kinds.includes("disallowed"))
    return "Повтор посмотрели все, кроме соседа. Он до сих пор празднует.";
  if (kinds.includes("woodwork"))
    return "В следующем матче попрошу место подальше от штанги. До сих пор звенит.";
  if (kinds.includes("forward"))
    return "Когда вратарь побежал на угловой, я уже встал у своих ворот. На всякий случай.";
  if (kinds.includes("own"))
    return "Самая точная передача вечера, и ведь никто не просил!";
  if (m.pens) return "Пенальти закончились. Где мой пульсометр?";
  if (m.score[0] === m.score[1])
    return "Ничья. У каждого тренера теперь своя версия, кто потерял два очка.";
  return (
    name(m.winner!) +
    " сегодня в порядке. С таким составом я бы тоже справился!"
  );
}
function headline(m: Match) {
  const [a, b] = m.teams.map(name),
    w = m.winner && name(m.winner);
  const late = m.events.some((e) => e.kind === "goal" && e.minute >= 88);
  const hero = m.events.find(
    (e) => e.kind === "goal" && m.teams[e.side] === m.winner,
  );
  const star = hero && db.teams[m.teams[hero.side]].players[hero.player!].short;
  if (m.number === 64) return w + " — чемпион мира! Кубок нашёл хозяина";
  if (m.pens)
    return "Лотерея без билетов. " + w + " проходит дальше по пенальти";
  if (!w && !m.score[0]) return a + " и " + b + " оставили сетки чистыми";
  if (!w) return "Поровну! " + a + " и " + b + " делят очки";
  if (m.teams.some((t) => db.teams[t].rating > db.teams[m.winner!].rating + 5))
    return w + " удивляет фаворита. Букмекеры закрыли ноутбуки";
  if (late) return "Развязка под занавес. " + w + " забирает победу";
  if (Math.abs(m.score[0] - m.score[1]) >= 3)
    return w + " устраивает голевое пиршество";
  return star
    ? star + " забивает, " + w + " побеждает"
    : w + " берёт верх в упорной борьбе";
}
function Achievements({ g }: { g: TournamentState }) {
  const team = g.team || g.champion;
  if (!team) return null;
  const ms = g.results.filter((m) => m.teams.includes(team)),
    won = g.champion === team;
  const bottom = Object.keys(db.teams)
    .sort((a, b) => db.teams[a].rating - db.teams[b].rating)
    .slice(0, 5);
  const awards = [
    ["🥩", "Золотая котлета", "Выиграть чемпионат мира", won],
    [
      "🚌",
      "Автобус припаркован",
      "Победить с владением менее 25%",
      ms.some(
        (m) =>
          m.winner === team &&
          m.stats[m.teams.indexOf(team)].possession * 4 <
            m.stats[0].possession + m.stats[1].possession,
      ),
    ],
    [
      "🧤",
      "Последняя надежда",
      "Забить вратарём",
      ms.some((m) =>
        m.events.some(
          (e) =>
            e.kind === "goal" &&
            e.context === "keeper" &&
            m.teams[e.side] === team,
        ),
      ),
    ],
    [
      "🎩",
      "Тактический гений",
      "Три разных игрока забили после выхода на замену в одном матче",
      ms.some((m) => {
        const subs = new Set<number | null>(),
          scored = new Set<number | null>();
        for (const e of m.events)
          if (m.teams[e.side] === team) {
            if (e.kind === "sub") subs.add(e.player);
            if (e.kind === "goal" && subs.has(e.player)) scored.add(e.player);
          }
        return scored.size >= 3;
      }),
    ],
    [
      "🧱",
      "Бетон",
      "Взять кубок без пропущенных голов",
      won && ms.every((m) => !m.score[1 - m.teams.indexOf(team)]),
    ],
    [
      "🫀",
      "Валидол",
      "Выиграть три серии пенальти",
      ms.filter((m) => m.pens && m.winner === team).length >= 3,
    ],
    [
      "🐐",
      "Сказка",
      "Победить одной из пяти слабейших сборных",
      won && bottom.includes(team),
    ],
  ] as const;
  return (
    <section className="panel pad">
      <h3>Достижения · {awards.filter((x) => x[3]).length}/7</h3>
      <small>
        {name(team)} · {g.team ? "Ваша карьера" : "Сборная чемпиона"}
      </small>
      {awards.map(([icon, title, desc, yes]) => (
        <div key={title} className={"row medal " + (yes ? "earned" : "")}>
          <span>{icon}</span>
          <div>
            <b>{title}</b>
            <small>{desc}</small>
          </div>
          {yes && <b className="lime ml-auto">✓</b>}
        </div>
      ))}
    </section>
  );
}
export function News({ g, open, send, busy }: Controls) {
  const days = Array.from(new Set(g.results.map((m) => m.date))).reverse();
  const [selected, pick] = useState("");
  const day = selected || days[0];
  const issue = g.results.filter((m) => m.date === day);
  const lead = issue.find((m) => m.teams.includes(g.team)) || issue.at(-1);
  const next = g.live || g.pending[0];
  const cover = lead || next;
  const recent = g.results.filter((m) => m.teams.includes(g.team)).at(-1);
  const key = recent && recent.number + "/" + g.team;
  const upcoming = (day && g.results.find((m) => m.date > day)) || next;
  const prediction =
    upcoming &&
    upcoming.teams
      .slice()
      .sort((a, b) => db.teams[b].rating - db.teams[a].rating);
  const drama = issue
    .flatMap((m) => m.events.map((e) => ({ m, e })))
    .find(({ e }) =>
      ["disallowed", "coach", "red", "second", "bench", "own"].includes(e.kind),
    );
  const star = g.ranking[0];
  const top = lead && lead.stats[0].shots > lead.stats[1].shots ? 0 : 1;
  return (
    <>
      <div className="paperHead">
        <div>
          <div className="eyebrow">
            Катар 2022 · Спецвыпуск №{day ? days.length - days.indexOf(day) : 0}
          </div>
          <h1>Котлетико Спорт</h1>
        </div>
        {day && (
          <select
            aria-label="Номер газеты"
            value={day}
            onChange={(e) => pick(e.target.value)}
          >
            {days.map((d) => (
              <option key={d} value={d}>
                {new Date(d + "T12:00:00").toLocaleDateString("ru-RU", {
                  day: "numeric",
                  month: "long",
                })}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="cols newspaper">
        <div className="stack">
          <article className="paper">
            <img
              src={"/" + db.stadiums[cover.stadium].image_path}
              alt={db.stadiums[cover.stadium].name}
            />
            <div className="pad">
              <small>
                {db.stadiums[cover.stadium].name}　/　{cover.stage}
              </small>
              <h2>
                {lead
                  ? headline(lead)
                  : "Мяч в центре. Кто увезёт кубок из Катара?"}
              </h2>
              {lead && (
                <p>
                  {name(lead.teams[0])} — {name(lead.teams[1])} ·{" "}
                  {lead.score.join(" – ")}
                  {lead.pens && " (пен. " + lead.pens.join(" – ") + ")"}. Удары{" "}
                  {lead.stats.map((a) => a.shots).join(" – ")}. В створ{" "}
                  {lead.stats.map((a) => a.onTarget).join(" – ")}.
                </p>
              )}
              {drama && (
                <div className="controversy">
                  <b>Разбор на повышенных тонах · {drama.e.minute}′</b>
                  <p>
                    {drama.m.teams.map(name).join(" — ")}.{" "}
                    {drama.e.kind === "disallowed"
                      ? "VAR отменил гол. В студии уже четвёртый раз ставят на паузу один и тот же кадр."
                      : drama.e.kind === "own"
                        ? "После автогола защитники попросили перепроверить, в какую сторону атакует команда."
                        : drama.e.kind === "coach" || drama.e.kind === "bench"
                          ? "После гола на скамейке закипели страсти. Четвёртый арбитр оказался в центре внимания."
                          : "После удаления тренер и судья разошлись во взглядах на правила."}
                  </p>
                </div>
              )}
            </div>
          </article>
          <section className="panel pad">
            <h3>Матчи выпуска</h3>
            {issue.length ? (
              issue.map((m) => (
                <FixtureRow key={m.number} m={m} open={open} me={g.team} />
              ))
            ) : (
              <p>Первый номер выйдет после стартовой встречи.</p>
            )}
          </section>
          {prediction && (
            <section className="panel pad">
              <h3>Прогноз · Лев Бровкин</h3>
              <p className="mt-3">
                {upcoming.teams.map(name).join(" — ")}.{" "}
                {Math.abs(
                  db.teams[prediction[0]].rating -
                    db.teams[prediction[1]].rating,
                ) < 2
                  ? "По составам почти равны. Ставлю на 1–1 в основное время."
                  : "Мой фаворит — " +
                    name(prediction[0]) +
                    ". По силе состава жду победу в один мяч."}
              </p>
              <small>Колонка перед ближайшим матчем</small>
            </section>
          )}
          {g.champion && star && (
            <section className="panel pad">
              <div className="eyebrow">Премия года · 2022</div>
              <h2 className="my-3">🥩 Золотая котлета</h2>
              <Team t={star.team} />
              <p>
                {db.teams[star.team].players[star.id].name} · Лучший игрок
                турнира · {quantity(star.goals, ["гол", "гола", "голов"])},{" "}
                {quantity(star.assists, ["передача", "передачи", "передач"])}
              </p>
            </section>
          )}
        </div>
        <aside className="stack">
          {recent && key && (
            <section className="panel pad">
              <h3>Микрофон · Вера Пасова</h3>
              <p className="my-3">
                {recent.teams.map(name).join(" — ")}.{" "}
                {recent.winner === g.team
                  ? "Кого похвалите за эту победу?"
                  : "Что скажете болельщикам после этого матча?"}
              </p>
              {g.interviews?.[key] ? (
                <blockquote>«{answers[g.interviews[key]]}»</blockquote>
              ) : (
                <>
                  {Object.entries(answers).map(([answer, text]) => (
                    <button
                      className="quote"
                      key={answer}
                      disabled={busy}
                      onClick={() =>
                        send("interview", { number: recent.number, answer })
                      }
                    >
                      {text}
                    </button>
                  ))}
                  <small>
                    Один ответ попадёт в газету
                    {!g.champion && " и повлияет на мораль команды"}.
                  </small>
                </>
              )}
            </section>
          )}
          <section className="panel pad">
            <h3>Голос трибун</h3>
            {lead ? (
              <>
                <p className="post">
                  <b>@у_углового</b>
                  {quantity(lead.stats[top].shots, [
                    "удар",
                    "удара",
                    "ударов",
                  ])}{" "}
                  у сборной «{name(lead.teams[top])}»!{" "}
                  {lead.score[top]
                    ? "Ещё пару повторов, и я сам научусь так бить."
                    : "Может, пора проверить размер ворот?"}
                </p>
                <p className="post">
                  <b>@диванный_мистер</b>
                  {reaction(lead)}
                </p>
              </>
            ) : (
              <p className="post">
                <b>@сектор_Б</b>Билеты есть. Голос пока тоже. Начинаем?
              </p>
            )}
            {issue.flatMap((m) =>
              m.teams.map((t) => {
                const a = g.interviews?.[m.number + "/" + t];
                return (
                  a && (
                    <p className="post" key={m.number + t}>
                      <b>Тренер · {name(t)}</b>«{answers[a]}»
                    </p>
                  )
                );
              }),
            )}
            <small>Журналисты, реплики и болельщики вымышлены.</small>
          </section>
          <Achievements g={g} />
        </aside>
      </div>
    </>
  );
}
