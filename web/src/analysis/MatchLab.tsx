import { useState } from "react";
import { db, name, type Match } from "../model";
import { Ground, home, away } from "../pitch/Ground";
import { HeatMap } from "../pitch/Maps";
import { analyse, attackX, type Stats } from "./metrics";

function Charts({ m }: { m: Match }) {
  const { threat } = analyse(m);
  const max = Math.max(1, ...m.stats.map((s) => s.xg));
  const end = Math.max(1, m.minute);
  return (
    <div className="labCharts">
      <div>
        <h4>Накопленный xG</h4>
        <svg viewBox="0 0 300 116" aria-label="График xG">
          {[10, 55, 100].map((y) => (
            <path key={y} d={"M4 " + y + " H296"} stroke="#ffffff25" />
          ))}
          {[0, 1].map((side) => {
            let xg = 0,
              d = "M4 100";
            for (const e of m.events)
              if (e.side === side && e.xg) {
                xg += e.xg;
                d +=
                  " H" +
                  (4 + (292 * e.minute) / end) +
                  " V" +
                  (100 - (90 * xg) / max);
              }
            return (
              <path
                key={side}
                d={d + " H296"}
                stroke={side ? away : home}
                strokeWidth="2"
                fill="none"
              />
            );
          })}
        </svg>
        <small className="between">
          <b>0′</b>
          <span>{m.stats.map((s) => s.xg.toFixed(2)).join(" / ")}</span>
          {end}′
        </small>
      </div>
      <div>
        <h4>Инициатива · по 5 минут</h4>
        <svg viewBox="0 0 300 116" aria-label="Игровое преимущество">
          <path d="M0 56 H300" stroke="#ffffff38" />
          {threat.map(([a, b], i) => {
            const h = ((a - b) / (a + b || 1)) * 50,
              w = 300 / threat.length;
            return (
              <rect
                key={i}
                x={i * w + 1}
                width={w - 2}
                y={56 - Math.max(0, h)}
                height={Math.abs(h)}
                fill={h > 0 ? home : away}
              >
                <title>
                  {i * 5 + 1}–{Math.min(end, i * 5 + 5)}′ ·{" "}
                  {name(m.teams[h > 0 ? 0 : 1])}
                </title>
              </rect>
            );
          })}
        </svg>
        <small>
          Действия на чужой половине с учётом глубины продвижения и ударов
        </small>
      </div>
    </div>
  );
}
function percent(n: number, d: number) {
  return d ? Math.round((n * 100) / d) + "%" : "—";
}
export function MatchLab({ m }: { m: Match }) {
  const [side, set] = useState(0),
    [pick, choose] = useState(-1),
    [mode, change] = useState(0);
  const { list, passes, pressing } = analyse(m);
  const rows = list
    .filter((a) => a.side === side)
    .sort((a, b) => b.rating - a.rating);
  const team = db.teams[m.teams[side]];
  const selected = rows.find((a) => a.id === pick);
  const pressure = pressing[side];
  const links = new Map<string, number>();
  for (const { f } of passes)
    if (
      f.side === side &&
      [1, 10].includes(f.kind) &&
      (pick < 0 || pick === f.p || pick === f.q)
    ) {
      const k = [f.p, f.q].sort((a, b) => a - b).join("-");
      links.set(k, (links.get(k) || 0) + 1);
    }
  const player = (a: Stats) => team.players[a.id];
  return (
    <section className="panel pad laboratory">
      <div className="between">
        <h3>Разбор матча</h3>
        <div className="teamselect">
          {m.teams.map((t, i) => (
            <button
              key={i}
              className={side === i ? "active" : ""}
              style={{ color: i ? away : home }}
              onClick={() => {
                set(i);
                choose(-1);
              }}
            >
              {name(t)}
            </button>
          ))}
        </div>
      </div>
      <Charts m={m} />
      <div className="labColumns">
        <div>
          <div className="tabs">
            {["Связи", "Передачи", "Движение"].map((x, i) => (
              <button
                key={i}
                className={i === mode ? "active" : ""}
                onClick={() => change(i)}
              >
                {x}
              </button>
            ))}
          </div>
          <select
            className="full"
            aria-label="Игрок на карте"
            value={pick}
            onChange={(e) => choose(+e.target.value)}
          >
            <option value="-1">Вся сборная</option>
            {rows.map((a) => (
              <option key={a.id} value={a.id}>
                {player(a).name}
              </option>
            ))}
          </select>
          <Ground>
            {mode === 0 &&
              Array.from(links.entries()).map(([k, n]) => {
                const [a, b] = k
                  .split("-")
                  .map((id) => rows.find((r) => r.id === +id));
                return (
                  a &&
                  b && (
                    <line
                      key={k}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#ffffff88"
                      strokeWidth={Math.min(1.6, 0.19 * n)}
                    >
                      <title>
                        {player(a).short} — {player(b).short} · {n}
                      </title>
                    </line>
                  )
                );
              })}
            {mode === 0 &&
              rows.map(
                (a) =>
                  a.played > 0 && (
                    <g
                      key={a.id}
                      transform={`translate(${a.x} ${a.y})`}
                      onClick={() => choose(a.id)}
                      className="cursor-pointer"
                    >
                      <title>{player(a).name}</title>
                      <circle
                        r={3.25}
                        fill={a.id === pick ? "white" : side ? away : home}
                        stroke="#0a251b"
                        strokeWidth=".45"
                      />
                      <text
                        y="1"
                        textAnchor="middle"
                        fill="#06241a"
                        fontSize="3.1"
                        fontWeight="bold"
                      >
                        {player(a).number}
                      </text>
                    </g>
                  ),
              )}
            {mode === 1 &&
              passes
                .filter(
                  ({ f }) => f.side === side && (pick < 0 || f.p === pick),
                )
                .map(({ f, x, y }) => (
                  <g
                    key={f.index}
                    stroke={[1, 10].includes(f.kind) ? home : "#ff977d"}
                    opacity={pick < 0 ? 0.39 : 0.89}
                  >
                    <line
                      x1={x}
                      y1={y}
                      x2={attackX(side, f.x)}
                      y2={f.y}
                      strokeWidth=".36"
                    />
                    <circle cx={attackX(side, f.x)} cy={f.y} r=".55" />
                  </g>
                ))}
            {mode === 2 && (
              <HeatMap
                side={side}
                touches={
                  selected
                    ? selected.heat
                    : rows.flatMap((a) => a.heat.filter((_, k) => k % 9 === 0))
                }
              />
            )}
          </Ground>
          <small>
            {
              [
                "Средние позиции и число точных передач между игроками",
                "Точные передачи зелёным, потери оранжевым. Точка отмечает конец передачи",
                "Позиции с мячом и без него",
              ][mode]
            }{" "}
            · Атака →
          </small>
          <h4 className="mt-4">
            Высокий прессинг · {percent(pressure.won, pressure.attempts)}
          </h4>
          <small>
            {pressure.won} возвратов владения в {pressure.attempts} эпизодах
            борьбы, перехватов и фолов в 42 м от ворот соперника
          </small>
        </div>
        <div className="statList">
          <div>
            <span>Игрок</span>
            <span>Пас</span>
            <span>Борьба</span>
            <span>Г + П</span>
            <span>Балл</span>
          </div>
          {rows.map((a) => (
            <button
              key={a.id}
              className={pick === a.id ? "selected" : ""}
              onClick={() => choose(a.id)}
            >
              <b>{player(a).short}</b>
              <span>
                {a.ok}/{a.passes}
              </span>
              <span>{percent(a.won, a.duels)}</span>
              <span>
                {a.goals} + {a.assists}
              </span>
              <strong>{a.rating.toFixed(1)}</strong>
            </button>
          ))}
          <small>
            Выберите строку для карты игрока. Оценки от 1 до 10 учитывают голы,
            передачи, сейвы, единоборства и карточки.
          </small>
        </div>
      </div>
    </section>
  );
}
