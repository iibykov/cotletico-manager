import { Scouting } from "./analysis/Center";
import { MarketTotal } from "./PlayerProfile";
import { Conditions, Talks, Mood } from "./Coaching";
import { useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  FastForward,
  Play,
  Shirt,
  Trophy,
  MapPin,
  CalendarDays,
  Target,
  Medal,
} from "lucide-react";
import {
  type Controls,
  type Fixture,
  type Match,
  type Result,
  db,
  name,
  group,
  date,
  expectation,
} from "./model";
import { Flag, Team, Table, FixtureRow, Versus } from "./ui";

export function Choose({
  start,
  busy,
}: {
  start: (t: string) => void;
  busy: boolean;
}) {
  const [team, set] = useState("Argentina");
  const t = db.teams[team];
  const stars = [...t.players].sort((a, b) => b.rating - a.rating).slice(0, 3);
  return (
    <>
      <div className="eyebrow">Катар 2022 · Новая игра</div>
      <h1>Выберите сборную</h1>
      <div className="choose">
        <div className="groups">
          {Object.entries(db.groups).map(([k, teams]) => (
            <section key={k}>
              <h4>Группа {k}</h4>
              {teams.map((x) => (
                <button
                  key={x}
                  className={x === team ? "selected" : ""}
                  onClick={() => set(x)}
                >
                  <Team t={x} />
                  <b>{Math.round(db.teams[x].rating)}</b>
                </button>
              ))}
            </section>
          ))}
        </div>
        <aside className="panel profile">
          <div className="profiletop">
            <Flag t={team} />
            <h2>{name(team)}</h2>
            <span>
              Группа {group(team)} · Рейтинг {t.rating.toFixed(1)}
            </span>
          </div>
          <div className="pad">
            <MarketTotal players={t.players} label="Вся заявка" />
            <h4>Лидеры команды</h4>
            {stars.map((p) => (
              <div key={p.name} className="row">
                <small>{p.pos}</small>
                <b>{p.name}</b>
                <strong className="lime ml-auto">{p.rating}</strong>
              </div>
            ))}
            <div className="goal">
              <Target size={19} />
              {expectation(team)}
            </div>
            <button
              className="primary full"
              disabled={busy}
              onClick={() => start(team)}
            >
              Возглавить сборную <ArrowRight />
            </button>
          </div>
        </aside>
      </div>
    </>
  );
}

function Star({ r }: { r: Result }) {
  const p = db.teams[r.team].players[r.id];
  return (
    <div className="row">
      <Flag t={r.team} />
      <b>{p.name}</b>
      <small className="ml-auto">{p.pos}</small>
    </div>
  );
}
export function Hub({ g, go, send, open, busy }: Controls) {
  const m = g.live || g.pending[0];
  if (g.champion) {
    const top = [...g.ranking].sort((a, b) => b.goals - a.goals)[0];
    const third = g.results[62].winner!;
    const rounds = g.results.filter((m) => m.teams.includes(g.team)).length;
    const aim = g.team ? expectation(g.team) : "";
    const achieved =
      aim === "Выиграть чемпионат"
        ? g.champion === g.team
        : rounds >=
          ({
            "": 8,
            "Выйти в полуфинал": 6,
            "Выйти в четвертьфинал": 5,
            "Выйти из группы": 4,
          }[aim] ?? 8);
    return (
      <>
        <div className="panel champion">
          <div className="eyebrow">
            <Trophy size={18} /> Чемпион мира · Катар 2022
          </div>
          <h1>
            <Team t={g.champion} />
          </h1>
          <p>
            {g.team === g.champion
              ? "Вы привели сборную к победе!"
              : g.team
                ? "Ваша сборная — " + name(g.team)
                : "Быстрая симуляция"}{" "}
            · 64 матча
          </p>
          {g.team && (
            <p className={achieved ? "lime" : ""}>
              {achieved ? "Цель выполнена" : "Цель не выполнена"} · {aim}
            </p>
          )}
          <button className="primary" onClick={() => open(g.results[63])}>
            Обзор финала <ArrowRight />
          </button>
        </div>
        <div className="cols">
          <div className="panel pad">
            <h3>
              <Medal /> Призёры
            </h3>
            {[
              g.champion,
              g.results[63].teams.find((t) => t !== g.champion)!,
              third,
            ].map((t, i) => (
              <div className="row" key={t}>
                <b className="lime">{i + 1}</b>
                <Team t={t} />
              </div>
            ))}
            <button className="link" onClick={() => go("bracket")}>
              Сетка плей-офф <ChevronRight />
            </button>
          </div>
          <div className="panel pad">
            <h4>Игрок турнира</h4>
            <Star r={g.ranking[0]} />
            <h4 className="mt-4">Лучший бомбардир · {top.goals} гол.</h4>
            <Star r={top} />
            <button className="link" onClick={() => go("leaders")}>
              Символическая сборная <ChevronRight />
            </button>
          </div>
        </div>
      </>
    );
  }
  const own = m.teams.includes(g.team),
    stadium = db.stadiums[m.stadium];
  const last = g.results.filter((x) => x.teams.includes(g.team));
  return (
    <>
      <div className="heading">
        <div>
          <div className="eyebrow">
            {own ? "Ваша сборная" : "Сборная завершила выступление"}
          </div>
          <h1>
            <Team t={g.team} />
          </h1>
        </div>
        <div className="pill">
          <Target size={17} />
          {expectation(g.team)}
        </div>
      </div>
      <div className="hub">
        <div>
          <section
            className="panel stadium"
            style={{
              backgroundImage:
                "linear-gradient(#0416139c,#031312ef),url(/" +
                stadium.image_path +
                ")",
            }}
          >
            <div className="eyebrow">
              {own ? m.stage : "Финал · Режим зрителя"}
            </div>
            <div className="meta">
              <CalendarDays />
              {date(m)} <MapPin />
              {stadium.name} <Conditions w={m.weather} />
            </div>
            <Versus m={m} />
            <div className="actions">
              {own && (
                <button className="secondary" onClick={() => go("squad")}>
                  <Shirt />
                  Состав
                </button>
              )}
              <button
                className="primary"
                disabled={busy}
                onClick={async () => {
                  if (g.live || (await send("start"))) go("match");
                }}
              >
                <Play fill="currentColor" />
                {g.live
                  ? "Продолжить матч"
                  : own
                    ? "Играть матч"
                    : "Смотреть финал"}
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={async () => {
                  const v = await send("skip");
                  if (v) open(v.results.find((x) => x.number === m.number)!);
                }}
              >
                <FastForward />
                Симуляция
              </button>
            </div>
          </section>
          {own && !g.live && (
            <div className="panel pad briefing">
              <h3>Перед матчем</h3>
              <Mood s={g.squad} />
              {g.engine === "spatial" && (
                <details className="briefScout">
                  <summary>Анализ соперника</summary>
                  <Scouting m={m} team={g.team} results={g.results} />
                </details>
              )}
              <Talks
                choice={g.squad.talk}
                onChoose={(talk) => send("talk", { talk })}
                busy={busy}
              />
            </div>
          )}
          <div className="between mt-5">
            <span className="muted">
              {g.results.length} из 64 матчей сыграно
            </span>
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "Симулировать все оставшиеся матчи до конца чемпионата?",
                  )
                )
                  send("finish");
              }}
            >
              До конца турнира <FastForward />
            </button>
          </div>
        </div>
        <div className="stack">
          <Table g={g} k={group(g.team)} />
          <div className="panel">
            <div className="between pad">
              <h3>Мои матчи</h3>
              <button className="link" onClick={() => go("calendar")}>
                Все <ChevronRight />
              </button>
            </div>
            {[
              ...last,
              ...(g.live && own ? [g.live] : []),
              ...g.pending.filter((m) => m.teams.includes(g.team)),
            ].map((x) => (
              <FixtureRow
                key={x.number}
                m={x}
                me={g.team}
                open={(m) => (m === g.live ? go("match") : open(m))}
              />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

export function Calendar({ g, open, go }: Controls) {
  const [only, set] = useState(false);
  const matches = [
    ...g.results,
    ...(g.live ? [g.live] : []),
    ...g.pending,
  ].filter((m) => !only || m.teams.includes(g.team));
  const days = [...new Set(matches.map((m) => m.date))];
  return (
    <>
      <div className="heading">
        <h1>Календарь</h1>
        {g.team && (
          <button className="secondary" onClick={() => set(!only)}>
            {only ? "Все сборные" : "Мои матчи"}
          </button>
        )}
      </div>
      <div className="cols">
        {days.map((day) => (
          <div className="panel" key={day}>
            <h3 className="pad">
              {new Date(day + "T12:00:00").toLocaleDateString("ru-RU", {
                day: "numeric",
                month: "long",
              })}
            </h3>
            {matches
              .filter((m) => m.date === day)
              .map((m) => (
                <FixtureRow
                  key={m.number}
                  m={m}
                  me={g.team}
                  open={(x) => (x === g.live ? go("match") : open(x))}
                />
              ))}
          </div>
        ))}
      </div>
    </>
  );
}

export function Bracket({ g, open, go }: Controls) {
  const games: Fixture[] = [
    ...g.results,
    ...(g.live ? [g.live] : []),
    ...g.pending,
  ];
  const rounds = [
    [49, 50, 53, 54, 51, 52, 55, 56],
    [57, 58, 59, 60],
    [61, 62],
    [64, 63],
  ];
  return (
    <>
      <h1>Плей-офф</h1>
      <p className="muted mb-5">
        Выберите сыгранный матч, чтобы открыть его трансляцию и статистику.
      </p>
      <div className="bracket">
        {rounds.map((list, i) => (
          <section key={i}>
            <h4>
              {["1/8 финала", "Четвертьфиналы", "Полуфиналы", "Финал"][i]}
            </h4>
            <div>
              {list.map((n) => {
                const m = games.find((x) => x.number === n);
                const result = m && "score" in m ? (m as Match) : null;
                return (
                  <div key={n}>
                    {n === 63 && <h4 className="mt-5">За 3-е место</h4>}
                    <button
                      disabled={!result}
                      className="panel tie"
                      onClick={() =>
                        result &&
                        (result === g.live ? go("match") : open(result))
                      }
                    >
                      {m ? (
                        m.teams.map((t, j) => (
                          <div
                            className={
                              "between " + (result?.winner === t ? "lime" : "")
                            }
                            key={t}
                          >
                            <Team t={t} />
                            <b>
                              {result?.score[j]}{" "}
                              {result?.pens && "(" + result.pens[j] + ")"}
                            </b>
                          </div>
                        ))
                      ) : (
                        <span className="muted">Матч №{n}</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

export function Leaders({ g }: Controls) {
  const [tab, set] = useState<"goals" | "assists" | "best">("goals");
  const rows =
    tab === "best"
      ? g.best
      : [...g.ranking]
          .filter((r) => r[tab])
          .sort((a, b) => b[tab] - a[tab])
          .slice(0, 40);
  return (
    <>
      <h1>Лидеры турнира</h1>
      <div className="actions start mb-6">
        {(["goals", "assists", "best"] as const).map((k, i) => (
          <button
            key={k}
            className={tab === k ? "primary" : "secondary"}
            onClick={() => set(k)}
          >
            {["Бомбардиры", "Ассистенты", "Сборная турнира"][i]}
          </button>
        ))}
      </div>
      <div className="panel tablewrap">
        <table>
          <thead>
            <tr>
              {["#", "Футболист", "И", "Голы", "Пасы"].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                className={g.team === r.team ? "mine" : ""}
                key={r.team + r.id}
              >
                <td>{i + 1}</td>
                <td>
                  <Star r={r} />
                </td>
                <td>{r.played}</td>
                <td>{r.goals}</td>
                <td>{r.assists}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="pad muted">
            Здесь появятся результаты после первых игровых событий.
          </p>
        )}
      </div>
    </>
  );
}
