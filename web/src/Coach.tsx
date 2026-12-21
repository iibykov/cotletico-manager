import { useRef, useState } from "react";
import { Ground } from "./pitch/Ground";
import {
  db,
  name,
  type Squad,
  type TournamentState,
  type Match,
} from "./model";
import { analyse } from "./analysis/metrics";
import { Lightbulb, RotateCcw } from "lucide-react";

export function Assistant({ m, g }: { m: Match; g: TournamentState }) {
  const side = m.teams.indexOf(g.team);
  if (side < 0 || !m.track || m.minute < 5) return null;
  const s = g.squad,
    other = 1 - side;
  const rival = db.teams[m.teams[other]];
  const { list, pressing } = analyse(m);
  const threat = list
    .filter((a) => a.side === other)
    .sort((a, b) => b.shots - a.shots)[0];
  const tired = s.xi
    .filter((id): id is number => id != null && s.energy[id] < 53)
    .sort((a, b) => s.energy[a] - s.energy[b])[0];
  const recent = m.events.filter((e) => e.minute > m.minute - 15);
  const deep = recent.filter(
    (e) => e.side === other && e.kind === "through",
  ).length;
  const risks = recent.filter(
    (e) => e.side === side && e.kind === "mistake",
  ).length;
  const created = recent.filter((e) => e.side === side && e.xg).length;
  const recommendations: string[] = [];
  if (deep >= 2)
    recommendations.push(
      "За последние 15 минут соперник проходил оборону пасом вразрез. Таких передач уже " +
        deep +
        ". Опустите линию или оставьте одного опорника перед защитой.",
    );
  if (tired != null && m.subs[side] < (m.minute > 90 ? 6 : 5))
    recommendations.push(
      db.teams[g.team].players[tired].short +
        " заметно устал. Осталось " +
        Math.round(s.energy[tired]) +
        "% сил, можно готовить замену.",
    );
  if (risks || (pressing[other].won >= 5 && m.minute < 36))
    recommendations.push(
      "Теряем мяч при выходе из обороны. Попробуйте пропустить первую линию прессинга длинным пасом на фланг.",
    );
  if (
    threat?.shots >= 3 &&
    !Object.values(s.marking || {}).some((r) => r.target === threat.id) &&
    !m.events.some(
      (e) =>
        e.side === other &&
        ((e.kind === "sub" && e.other === threat.id) ||
          (["red", "second"].includes(e.kind) && e.player === threat.id)),
    )
  )
    recommendations.push(
      rival.players[threat.id].short +
        " часто бьёт по воротам. Ударов уже " +
        threat.shots +
        ". На доске можно назначить персональную опеку.",
    );
  if (m.minute >= 15 && !created)
    recommendations.push(
      "За последние 15 минут мы ни разу не пробили. Добавьте ширины и поручите форварду открываться за спиной защитников.",
    );
  if (m.minute >= 72 && m.score[side] > m.score[other])
    recommendations.push(
      "Ведём в счёте. Пусть один крайний защитник держит позицию и страхует потери.",
    );
  if (!recommendations.length) return null;
  return (
    <aside className="tip">
      <h4>
        <Lightbulb /> Помощник · {m.minute}′
      </h4>
      {recommendations.slice(0, 2).map((t) => (
        <p key={t}>{t}</p>
      ))}
    </aside>
  );
}

export function Board({
  g,
  s,
  set,
}: {
  g: TournamentState;
  s: Squad;
  set: (s: Squad) => void;
}) {
  const [phase, choose] = useState<"attack" | "defend">("attack");
  const [slot, pick] = useState(() =>
    s.xi.findIndex((v, i) => i > 0 && v != null),
  );
  const drag = useRef<number | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const teams = (g.live || g.pending[0]).teams;
  const other = teams.find((t) => t !== g.team)!;
  const ps = db.teams[g.team].players;
  const targets = db.teams[other].players;
  const current = s.board?.[phase];
  const scheme = current?.formation || s.formation;
  const points = current?.points || db.shapes[scheme][phase];
  const selected = s.xi[slot]!,
    mark = s.marking?.[selected];
  function reset(formation: string) {
    set({
      ...s,
      board: {
        ...s.board,
        [phase]: { formation, points: db.shapes[formation][phase] },
      },
    });
  }
  function move(j: number, x: number, y: number) {
    const next = points.slice();
    next[j] = [
      Math.min(101, Math.max(4, Math.round(x))),
      Math.min(64, Math.max(4, Math.round(y))),
    ];
    set({
      ...s,
      board: { ...s.board, [phase]: { formation: scheme, points: next } },
    });
  }
  function at(x: number, y: number) {
    const bounds = field.current!.getBoundingClientRect();
    return [
      ((x - bounds.left) / bounds.width) * 113 - 4,
      ((y - bounds.top) / bounds.height) * 76 - 4,
    ];
  }
  const close = points.some(
    ([x, y], j) =>
      s.xi[j] != null &&
      points.some(
        ([a, b], k) => k < j && s.xi[k] != null && Math.hypot(x - a, y - b) < 6,
      ),
  );
  return (
    <div className="cols whiteboard">
      <section className="panel pad">
        <div className="between">
          <h3>Тактическая доска</h3>
          <button className="link" onClick={() => reset(scheme)}>
            <RotateCcw /> Сбросить
          </button>
        </div>
        <div className="tabs my-4">
          {(["attack", "defend"] as const).map((part, i) => (
            <button
              key={part}
              className={phase === part ? "active" : ""}
              aria-pressed={phase === part}
              onClick={() => choose(part)}
            >
              {i ? "Без мяча" : "С мячом"} ·{" "}
              {s.board?.[part]?.formation || s.formation}
            </button>
          ))}
        </div>
        <div className="between mb-3">
          <select
            aria-label="Схема фазы"
            value={scheme}
            onChange={(e) => reset(e.target.value)}
          >
            {db.formations.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <small>Направление атаки →</small>
        </div>
        <div
          className="boardField"
          ref={field}
          onPointerMove={(e) => {
            if (drag.current !== null) {
              const [x, y] = at(e.clientX, e.clientY);
              move(drag.current, x, y);
            }
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onPointerDown={(e) => {
            if (e.target instanceof HTMLButtonElement) return;
            const [x, y] = at(e.clientX, e.clientY);
            move(slot, x, y);
          }}
        >
          <Ground>
            {points.map(([x, y], j) => {
              const a = db.shapes[scheme][phase][j];
              return (
                s.xi[j] != null && (
                  <line
                    key={j}
                    stroke="#ffffff8a"
                    strokeWidth=".45"
                    strokeDasharray="1 1"
                    x1={a[0]}
                    y1={a[1]}
                    x2={x}
                    y2={y}
                  />
                )
              );
            })}
          </Ground>
          {points.map(([x, y], j) => {
            const id = s.xi[j];
            if (id == null) return null;
            const player = ps[id];
            return (
              <button
                key={j}
                disabled={!j}
                title={player.name}
                aria-label={"Позиция · " + player.short}
                className={slot === j ? "chosen" : ""}
                style={{
                  left: ((x + 4) * 100) / 113 + "%",
                  top: ((y + 4) * 100) / 76 + "%",
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = j;
                  pick(j);
                }}
                onClick={() => pick(j)}
                onKeyDown={(e) => {
                  const delta: Record<string, [number, number]> = {
                    ArrowLeft: [-1, 0],
                    ArrowRight: [1, 0],
                    ArrowUp: [0, -1],
                    ArrowDown: [0, 1],
                  };
                  if (delta[e.key]) {
                    e.preventDefault();
                    pick(j);
                    move(j, x + delta[e.key][0], y + delta[e.key][1]);
                  }
                }}
              >
                {player.number}
              </button>
            );
          })}
        </div>
        <div className="between mt-3">
          <b className="lime">{ps[selected].name}</b>
          <small>{points[slot].join(" × ")} м</small>
        </div>
        <p className="muted mt-2">
          Перетащите номер, нажмите на свободное место или используйте стрелки.
          Это базовая позиция при мяче в центре поля. Вратарь выбирает позицию
          сам.
        </p>
        {close && (
          <p className="warning mt-2">
            Игроки слишком близко друг к другу. Стоит увеличить расстояние.
          </p>
        )}
      </section>
      <div className="stack">
        <section className="panel pad">
          <h3>Опека · {name(other)}</h3>
          <label className="slider block">
            Ваш игрок
            <select value={slot} onChange={(e) => pick(+e.target.value)}>
              {s.xi.map(
                (id, j) =>
                  id != null &&
                  j > 0 && (
                    <option key={j} value={j}>
                      {ps[id].name}
                    </option>
                  ),
              )}
            </select>
          </label>
          <label className="slider block">
            Соперник
            <select
              aria-label="Кого опекать"
              value={mark?.target ?? -1}
              onChange={(e) => {
                const marking = { ...s.marking };
                if (+e.target.value < 0) delete marking[selected];
                else
                  marking[selected] = {
                    target: +e.target.value,
                    mode: mark?.mode || "tight",
                  };
                set({ ...s, marking });
              }}
            >
              <option value="-1">Зонная защита</option>
              {targets.map(
                (p, id) =>
                  p.role !== "G" && (
                    <option value={id} key={id}>
                      №{p.number} · {p.name} · {p.pos}
                    </option>
                  ),
              )}
            </select>
          </label>
          {mark && (
            <div className="tabs mb-3">
              {(["tight", "press"] as const).map((mode, i) => (
                <button
                  key={mode}
                  className={mark.mode === mode ? "active" : ""}
                  onClick={() =>
                    set({
                      ...s,
                      marking: { ...s.marking, [selected]: { ...mark, mode } },
                    })
                  }
                >
                  {i ? "Давить при приёме" : "Играть плотно"}
                </button>
              ))}
            </div>
          )}
          <small>
            Задание действует только в этой встрече, пока оба игрока на поле.
          </small>
          {Object.entries(s.marking || {}).map(([id, r]) => (
            <button
              key={id}
              className="row"
              onClick={() => pick(s.xi.indexOf(+id))}
            >
              {ps[+id].short} → {targets[r.target].short}{" "}
              <small className="ml-auto">
                {r.mode === "press" ? "Давление" : "Плотно"}
              </small>
            </button>
          ))}
        </section>
        <section className="panel pad">
          <h3>Розыгрыш стандартов</h3>
          <label className="slider block">
            Угловой
            <select
              aria-label="Угловой"
              value={s.corner || "auto"}
              onChange={(e) => set({ ...s, corner: e.target.value })}
            >
              <option value="auto">На усмотрение подающего</option>
              <option value="short">Короткий пас</option>
              <option value="near">На ближнюю штангу</option>
              <option value="far">На дальнюю штангу</option>
            </select>
          </label>
          <label className="slider block">
            Штрафной
            <select
              aria-label="Штрафной"
              value={s.free || "auto"}
              onChange={(e) => set({ ...s, free: e.target.value })}
            >
              <option value="auto">По ситуации</option>
              <option value="direct">Прямой удар</option>
              <option value="layoff">Пас под удар</option>
            </select>
          </label>
          <small>Исполнители выбираются на вкладке «Роли».</small>
        </section>
      </div>
    </div>
  );
}
