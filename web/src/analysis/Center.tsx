import { useState } from "react";
import { db, name, type Controls, type Fixture, type Match } from "../model";
import { Flag, FixtureRow } from "../ui";
import { labels } from "../PlayerProfile";
import { eleven, rounds } from "./metrics";

function forecast(team: string) {
  const players = db.teams[team].players;
  return ["G", "D", "M", "F"].flatMap((role, i) =>
    players
      .filter((p) => p.role === role)
      .sort((a, b) => b.rating - a.rating)
      .slice(0, [1, 4, 4, 2][i]),
  );
}
export function Scouting({
  m,
  team,
  results,
}: {
  m: Fixture;
  team: string;
  results: Match[];
}) {
  const t = m.teams.find((x) => x !== team)!;
  const ps = forecast(t);
  const past = results.filter((a) => a.teams.includes(t));
  const skills = ["speed", "vision", "finish", "tackle", "stamina", "pass"]
    .map((k) => ({
      k,
      v: Math.round(ps.slice(1).reduce((a, p) => a + p.skills![k], 0) / 10),
    }))
    .sort((a, b) => b.v - a.v);
  const best = skills[0];
  const advice: Record<string, string> = {
    speed: "Оставьте меньше пространства за спинами защитников.",
    vision: "Поручите опорнику закрывать центр перед штрафной.",
    finish: "Держите линию компактной и ограничьте приём мяча в штрафной.",
    tackle: "Растяните оборону через фланги и играйте в пас.",
    stamina: "Оставьте свежих игроков на последние полчаса.",
    pass: "Усильте прессинг и перекройте передачи через центр.",
  };
  return (
    <div className="scouting">
      <h3>Досье · {name(t)}</h3>
      <p className="mt-3">
        Сильная сторона — {labels[best.k].toLowerCase()} ({best.v}).{" "}
        {advice[best.k]} Слабее всего выглядит{" "}
        {labels[skills.at(-1)!.k].toLowerCase()} ({skills.at(-1)!.v}).
      </p>
      {past.length > 0 && (
        <p className="muted mt-2">
          Форма ·{" "}
          {past
            .map((a) => (a.winner === t ? "В" : a.winner ? "П" : "Н"))
            .join("  ")}{" "}
          · Средний xG{" "}
          {(
            past.reduce((a, b) => a + b.stats[b.teams.indexOf(t)].xg, 0) /
            past.length
          ).toFixed(2)}
        </p>
      )}
      <details className="mt-3">
        <summary>Вероятный состав · 4-4-2</summary>
        {ps.map((p) => (
          <div key={p.name} className="row">
            <small>{p.pos}</small>
            {p.name}
            <b className="ml-auto lime">{p.rating}</b>
          </div>
        ))}
        <small>Прогноз по рейтингу без доступа к установкам соперника.</small>
      </details>
    </div>
  );
}
export function Center({ g, open }: Controls) {
  const fixture =
    (g.live?.teams.includes(g.team)
      ? g.live
      : g.pending.find((m) => m.teams.includes(g.team))) ||
    g.live ||
    g.pending[0] ||
    g.results.at(-1);
  const teams = Object.keys(db.teams).sort((a, b) =>
    name(a).localeCompare(name(b), "ru"),
  );
  const first = g.team || fixture.teams[0];
  const [a, setA] = useState(first),
    [b, setB] = useState(fixture.teams.find((t) => t !== first)!);
  const [i, pickA] = useState(top(a)),
    [j, pickB] = useState(top(b));
  function top(t: string) {
    const ps = db.teams[t].players;
    return ps.indexOf(ps.reduce((x, y) => (x.rating > y.rating ? x : y)));
  }
  const [selected, select] = useState("");
  const groups = rounds(g.results);
  const round = selected || Object.keys(groups).at(-1);
  const [filter, show] = useState(g.team || "");
  const x = db.teams[a].players[i],
    y = db.teams[b].players[j];
  return (
    <>
      <div className="eyebrow">Катар 2022 · Штаб</div>
      <h1>Аналитика</h1>
      <div className="cols">
        <section className="panel pad">
          <h3>Сравнение игроков</h3>
          <div className="compare">
            {[a, b].map((t, k) => (
              <div key={k}>
                <select
                  aria-label={"Сборная " + (k + 1)}
                  value={t}
                  onChange={(e) => {
                    (k ? setB : setA)(e.target.value);
                    (k ? pickB : pickA)(top(e.target.value));
                  }}
                >
                  {teams.map((v) => (
                    <option key={v} value={v}>
                      {name(v)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={"Футболист " + (k + 1)}
                  value={k ? j : i}
                  onChange={(e) => (k ? pickB : pickA)(+e.target.value)}
                >
                  {db.teams[t].players.map((v, id) => (
                    <option key={id} value={id}>
                      {v.name} · {v.pos}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          {Object.entries(labels).map(([k, label]) => {
            const l = x.skills![k],
              r = y.skills![k];
            return (
              <div className="compareSkill" key={k}>
                <b className={l > r ? "lime" : ""}>{l}</b>
                <div>
                  <i style={{ width: l + "%" }} />
                </div>
                <span>{label}</span>
                <div>
                  <i style={{ width: r + "%" }} />
                </div>
                <b style={{ color: r > l ? "#6aceff" : "" }}>{r}</b>
              </div>
            );
          })}
        </section>
        <div className="stack">
          {!g.champion && fixture.teams.includes(first) && (
            <section className="panel pad">
              <Scouting m={fixture} team={first} results={g.results} />
            </section>
          )}
          <section className="panel pad">
            <h3>Сборная тура</h3>
            {round ? (
              <>
                <select
                  className="mt-3 full"
                  aria-label="Тур"
                  value={round}
                  onChange={(e) => select(e.target.value)}
                >
                  {Object.keys(groups).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                {eleven(groups[round]).map((r) => (
                  <div key={r.team + r.id} className="row">
                    <Flag t={r.team} />
                    {db.teams[r.team].players[r.id].name}
                    <b className="lime ml-auto">{r.rating.toFixed(1)}</b>
                  </div>
                ))}
                <small>По оценкам в сыгранных встречах · 4-3-3</small>
              </>
            ) : (
              <p className="muted">Появится после первого матча.</p>
            )}
          </section>
        </div>
      </div>
      <section className="panel pad mt-5">
        <div className="between">
          <h3>Отчёты матчей</h3>
          <select value={filter} onChange={(e) => show(e.target.value)}>
            <option value="">Все сборные</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                {name(t)}
              </option>
            ))}
          </select>
        </div>
        {g.results
          .filter((m) => !filter || m.teams.includes(filter))
          .reverse()
          .map((m) => (
            <FixtureRow key={m.number} m={m} open={open} me={g.team} />
          ))}
      </section>
    </>
  );
}
