import { useState } from "react";
import {
  db,
  clock,
  name,
  type Controls,
  type TournamentState,
  type Match,
} from "./model";
import { FixtureRow, Team } from "./ui";

import {
  fans,
  forecast,
  interview,
  matchStory,
  controversy,
} from "./newspaper";

const legacy: Record<string, string> = {
  credit: "Всё решили ребята. Завтра у всей команды выходной.",
  calm: "Давайте сначала посмотрим запись. У меня с последним повтором ещё есть вопросы.",
  blame: "На тренировке у нас другой футбол. Кто-нибудь видел, куда он делся?",
};
function quantity(n: number, forms: [string, string, string]) {
  const i = new Intl.PluralRules("ru-RU").select(n);
  return n + " " + forms[i === "one" ? 0 : i === "few" ? 1 : 2];
}
function published(g: TournamentState, m: Match, team: string, option: string) {
  return (
    g.interviewEdition?.includes(m.number + "/" + team)
      ? interview(m, team).answers
      : legacy
  )[option];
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
  const recent = g.results.filter((m) => m.teams.includes(g.team)).at(-1);
  const day = selected || (!g.champion && recent?.date) || days[0];
  const [feature, choose] = useState<number>();
  const issue = g.results.filter((m) => m.date === day);
  const lead =
    issue.find((m) => m.number === feature) ||
    issue.find((m) => m.teams.includes(g.team)) ||
    issue.at(-1);
  const next = g.live || g.pending[0];
  const cover = lead || next;

  const key = recent && recent.number + "/" + g.team;
  const upcoming = (day && g.results.find((m) => m.date > day)) || next;
  const story = lead && matchStory(lead);
  const conference = recent && interview(recent, g.team);
  const drama = issue
    .slice()
    .sort((a, b) => Number(b === lead) - Number(a === lead))
    .flatMap((m) => m.events.map((e) => ({ m, e })))
    .find(({ e }) =>
      ["disallowed", "coach", "red", "second", "bench", "own"].includes(e.kind),
    );
  const star = g.ranking[0];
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
            onChange={(e) => {
              pick(e.target.value);
              choose(undefined);
            }}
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
                {story?.headline ?? "Мяч в центре. Кто увезёт кубок из Катара?"}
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
              {story?.body && <p className="story">{story.body}</p>}
              {story?.note && (
                <div className="mt-4">
                  <small>Тактический блокнот</small>
                  <p>{story.note}</p>
                </div>
              )}
              {drama && (
                <div className="controversy">
                  <b>Разбор на повышенных тонах · {clock(drama.e)}</b>
                  <p>
                    {drama.m.teams.map(name).join(" — ")}.{" "}
                    {controversy(drama.m, drama.e)}
                  </p>
                </div>
              )}
            </div>
          </article>
          <section className="panel pad">
            <h3>Матчи выпуска</h3>
            {issue.length ? (
              issue.map((m) => (
                <div key={m.number}>
                  <FixtureRow m={m} open={open} me={g.team} />
                  {m !== lead && (
                    <button
                      className="brief"
                      onClick={() => {
                        choose(m.number);
                        document
                          .querySelector(".paper")
                          ?.scrollIntoView({ block: "start" });
                      }}
                    >
                      {matchStory(m).headline} →
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p>Первый номер выйдет после стартовой встречи.</p>
            )}
          </section>
          {upcoming && (
            <section className="panel pad">
              <h3>Прогноз · Лев Бровкин</h3>
              <p className="mt-3">
                {upcoming.teams.map(name).join(" — ")}.{" "}
                {forecast(upcoming)}{" "}
              </p>
              <small>Колонка перед ближайшим матчем</small>
            </section>
          )}
          {g.champion && day === days[0] && star && (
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
          {recent && key && conference && (
            <section className="panel pad">
              <h3>Микрофон · Вера Пасова</h3>
              <small>
                После вашей последней игры ·{" "}
                {recent.date.split("-").reverse().join(".")}
              </small>
              <p className="my-3">
                {recent.teams.map(name).join(" — ")}. {conference.q}{" "}
              </p>
              {g.interviews?.[key] ? (
                <blockquote>
                  «{published(g, recent, g.team, g.interviews[key])}»
                </blockquote>
              ) : (
                <>
                  {Object.entries(conference.answers).map(([answer, text]) => (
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
              fans(lead).map(([handle, text]) => (
                <p className="post" key={handle}>
                  <b>{handle}</b>
                  {text}
                </p>
              ))
            ) : (
              <p className="post">
                <b>@сектор_Б</b>Билеты есть. Голос пока тоже. Начинаем?
              </p>
            )}
            {issue.flatMap((m) =>
              m.teams.map((t) => {
                const a = g.interviews?.[m.number + "/" + t];
                return (
                  a &&
                  (m !== recent || t !== g.team) && (
                    <p className="post" key={m.number + t}>
                      <b>Тренер · {name(t)}</b>«{published(g, m, t, a)}»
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
