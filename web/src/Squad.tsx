import { Assistant, Board } from "./Coach";
import { MarketTotal, PlayerProfile } from "./PlayerProfile";
import { useState } from "react";
import { Check, WandSparkles, Shirt, Undo2 } from "lucide-react";
import { type Controls, db, name, type Squad } from "./model";

const sliders = {
  style: ["Стиль игры", "Оборона", "Баланс", "Атака"],
  press: ["Прессинг", "Низкий", "Средний", "Высокий"],
  tempo: ["Темп", "Медленный", "Средний", "Быстрый"],
  passing: ["Передачи", "Короткие", "Смешанные", "Длинные"],
  width: ["Атака", "Центр", "Смешанная", "Фланги"],
  line: ["Линия обороны", "Низкая", "Средняя", "Высокая"],
};
const roles = ["captain", "penalty", "setpiece"] as const;
const positions: Record<string, string> = {
  G: "ВР",
  D: "ЗАЩ",
  M: "ПЗ",
  F: "НАП",
};
export function SquadView({ g, go, send, busy }: Controls) {
  const [board, openBoard] = useState(false);
  const [s, set] = useState<Squad>(() => ({
    ...g.squad,
    marking: Object.fromEntries(
      Object.entries(g.squad.marking || {}).filter(([id]) =>
        g.squad.xi.slice(1).includes(+id),
      ),
    ),
  }));
  const [pick, select] = useState<number | null>(null);
  const [tab, change] = useState(0);
  const players = db.teams[g.team].players;
  const modern = !!players[0].skills;
  const [detail, inspect] = useState(s.captain);
  const side = g.live?.teams.indexOf(g.team) ?? 0;
  const out = g.live?.out[side] || [];
  const injured =
    g.live?.events
      .filter((e) => e.kind === "injury" && e.side === side)
      .map((e) => e.player) || [];
  const subs =
    (g.live?.subs[side] || 0) +
    s.xi.filter((id) => !g.squad.xi.includes(id)).length;
  const limit = (g.live?.period || 0) >= 2 ? 6 : 5;
  const enabled = (p: number) => !s.ban[p] && !s.injury[p] && !out.includes(p);
  const counts = [1, ...s.formation.split("-").map(Number)];
  function eligible(role: (typeof roles)[number], id: number, xi: Squad["xi"]) {
    return role === "captain" || (xi[0] !== id && players[id].role !== "G");
  }
  function reassign(xi: Squad["xi"]) {
    const next = {
      ...s,
      xi,
      marking: Object.fromEntries(
        Object.entries(s.marking || {}).filter(([id]) =>
          xi.slice(1).includes(+id),
        ),
      ),
    };
    for (const k of roles) {
      const ids = xi.filter(
        (id): id is number => id !== null && eligible(k, id, xi),
      );
      const weight = (id: number) =>
        players[id].skills && k !== "captain"
          ? players[id].skills![k === "penalty" ? "finish" : "pass"]
          : players[id].rating +
            ((k === "penalty" && players[id].role === "F") ||
            (k === "setpiece" && players[id].role === "M")
              ? 5
              : 0);
      if (!ids.includes(s[k]))
        next[k] = ids.reduce((a, b) => (weight(a) >= weight(b) ? a : b));
    }
    set(next);
    select(null);
  }
  function swap(a: number, b: number) {
    if (!enabled(a) || !enabled(b)) return;
    const xi = s.xi.map((p) => (p === a ? b : p === b ? a : p));
    reassign(xi);
  }
  function interact(i: number) {
    return {
      draggable: enabled(i),
      onClick: () => {
        inspect(i);
        if (tab === 3) return;
        if (pick === null) select(i);
        else swap(pick, i);
      },
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.setData("text/plain", String(i));
        select(i);
      },
      onDragOver: (e: React.DragEvent) => e.preventDefault(),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        if (pick !== null) swap(pick, i);
      },
    };
  }
  function energy(i: number) {
    return (
      <span className="energy">
        <i
          style={{
            width: s.energy[i] + "%",
            background: s.energy[i] < 50 ? "#fb9364" : undefined,
          }}
        />
      </span>
    );
  }
  const ids = players
    .map((_, i) => i)
    .filter((i) => !s.xi.includes(i))
    .sort(
      (a, b) =>
        +enabled(b) - +enabled(a) || players[b].rating - players[a].rating,
    );
  const back = () => go(g.live ? "match" : "hub");
  return (
    <>
      <div className="heading">
        <div>
          <div className="eyebrow">
            {name(g.team)} ·{" "}
            {g.live ? "Замены " + subs + " / " + limit : "Стартовый состав"}
          </div>
          <h1>Состав и тактика</h1>
        </div>
        <div className="actions">
          <button className="secondary" onClick={back}>
            <Undo2 />
            Назад
          </button>
          <button
            className="primary"
            disabled={busy || (!!g.live && subs > limit)}
            onClick={async () => {
              if (await send("lineup", { lineup: s })) back();
            }}
          >
            <Check />
            Применить
          </button>
        </div>
      </div>
      {g.engine === "spatial" && db.shapes && (
        <div className="tabs tacticsMode">
          <button
            className={!board ? "active" : ""}
            onClick={() => openBoard(false)}
          >
            Состав и роли
          </button>
          <button
            className={board ? "active" : ""}
            onClick={() => openBoard(true)}
          >
            Тактическая доска
          </button>
        </div>
      )}
      {g.live && <Assistant m={g.live} g={g} />}
      {board ? (
        <Board g={g} s={s} set={set} />
      ) : (
        <div className="cols lineup">
          <section className="panel pad">
            <div className="between mb-4">
              <select
                aria-label="Схема"
                value={s.formation}
                onChange={(e) => set({ ...s, formation: e.target.value })}
              >
                {db.formations.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              {!g.live && (
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => {
                    const pool = players.map((_, i) => i).filter(enabled);
                    let slot = 0;
                    const xi = counts.flatMap((n, j) =>
                      Array.from({ length: n }, () => {
                        const preferred =
                          g.engine === "spatial"
                            ? (db.preferences?.[s.formation]?.[slot++] ?? [])
                            : [];
                        const score = (i: number) =>
                          players[i].rating -
                          0.22 * (100 - s.energy[i]) +
                          (preferred.includes(players[i].pos) ? 8 : 0) +
                          (players[i].role === "GDMF"[j] ? 100 : 0);
                        pool.sort((a, b) => score(b) - score(a));
                        return pool.shift()!;
                      }),
                    );
                    reassign(xi);
                  }}
                >
                  <WandSparkles />
                  Автоподбор
                </button>
              )}
            </div>
            {modern && (
              <div className="valuation">
                <MarketTotal players={players} label="Заявка" />
                <MarketTotal
                  players={s.xi.flatMap((i) =>
                    i === null ? [] : [players[i]],
                  )}
                  label="На поле"
                />
              </div>
            )}
            <div className="pitch">
              <div className="markings">
                <i />
                <i />
              </div>
              {counts.map((n, j) => {
                const offset = counts.slice(0, j).reduce((a, b) => a + b, 0);
                return (
                  <div key={j} className="pitchline">
                    {s.xi.slice(offset, offset + n).map((id, k) => {
                      if (id === null)
                        return (
                          <div className="sent" key={"empty" + k}>
                            Удалён
                          </div>
                        );
                      const p = players[id],
                        bad = p.role !== "GDMF"[j];
                      return (
                        <button
                          key={id}
                          {...interact(id)}
                          className={
                            "footballer " +
                            (pick === id ? "picked " : "") +
                            (bad ? "bad" : "")
                          }
                          title={
                            p.name +
                            " · " +
                            p.pos +
                            " · " +
                            Math.round(s.energy[id]) +
                            "%" +
                            (bad ? " · Не на своей позиции" : "")
                          }
                        >
                          <Shirt fill="currentColor" />
                          <b>{p.rating}</b>
                          <span>
                            {injured.includes(id)
                              ? "✚ "
                              : s.yellows[id]
                                ? "🟨 "
                                : ""}
                            {p.short}
                          </span>
                          {energy(id)}
                          {s.captain === id && <em>К</em>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            {injured.some((i) => s.xi.includes(i)) && (
              <p className="warning mt-4">
                Повреждение ·{" "}
                {injured
                  .filter((i) => i !== null && s.xi.includes(i))
                  .map((i) => players[i!].short)
                  .join(", ")}
                . Силы снижены, рекомендуется замена.
              </p>
            )}
            <p className="muted mt-4">
              {tab === 3
                ? "Нажмите на футболиста, чтобы открыть его профиль."
                : "Выберите двух игроков или перетащите одного на другого."}{" "}
              Оранжевый цвет означает игру вне позиции.
            </p>
            {pick !== null && (
              <div className="goal">
                {players[pick].name} · {players[pick].pos} · Форма{" "}
                {Math.round(s.energy[pick])}%
                {modern && (
                  <button
                    className="link ml-auto"
                    onClick={() => {
                      select(null);
                      change(3);
                    }}
                  >
                    Профиль
                  </button>
                )}
              </div>
            )}
          </section>
          <div className="panel pad">
            <div className="tabs">
              {["Запас", "Тактика", "Роли", ...(modern ? ["Игроки"] : [])].map(
                (t, i) => (
                  <button
                    key={i}
                    className={tab === i ? "active" : ""}
                    onClick={() => {
                      select(null);
                      change(i);
                    }}
                  >
                    {t}
                  </button>
                ),
              )}
            </div>
            {tab === 3 && (
              <PlayerProfile
                players={players}
                index={detail}
                inspect={inspect}
              />
            )}
            {tab === 0 && (
              <div className="bench">
                {ids.map((i) => {
                  const p = players[i];
                  return (
                    <button
                      key={i}
                      {...interact(i)}
                      disabled={!enabled(i)}
                      className={"row " + (pick === i ? "picked" : "")}
                    >
                      <small>{positions[p.role]}</small>
                      <b>{p.name}</b>
                      <small className="ml-auto">
                        {s.ban[i]
                          ? "Дискв."
                          : s.injury[i]
                            ? "Травма"
                            : out.includes(i)
                              ? "Ушёл"
                              : Math.round(s.energy[i]) + "%"}
                        {s.yellows[i] ? " 🟨" : ""}
                      </small>
                      <strong className="lime">{p.rating}</strong>
                    </button>
                  );
                })}
              </div>
            )}
            {tab === 1 && (
              <>
                {Object.entries(sliders).map(([k, [label, ...items]]) => (
                  <div className="slider" key={k}>
                    <h4>{label}</h4>
                    <div>
                      {items.map((item, i) => (
                        <button
                          key={item}
                          className={s.tactic[k] === i - 1 ? "active" : ""}
                          onClick={() =>
                            set({ ...s, tactic: { ...s.tactic, [k]: i - 1 } })
                          }
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <p className="muted">
                  Высокий прессинг и быстрый темп отнимают больше сил. Высокая
                  линия обороны мешает сопернику продвигать мяч, но оставляет
                  пространство за спинами защитников.
                </p>
              </>
            )}
            {tab === 2 &&
              roles.map((k, i) => (
                <label className="slider block" key={k}>
                  <h4>{["Капитан", "Пенальти", "Угловые и штрафные"][i]}</h4>
                  <select
                    value={s[k]}
                    onChange={(e) => set({ ...s, [k]: Number(e.target.value) })}
                  >
                    {s.xi.map(
                      (id) =>
                        id !== null &&
                        eligible(k, id, s.xi) && (
                          <option key={id} value={id}>
                            {players[id].name}
                          </option>
                        ),
                    )}
                  </select>
                </label>
              ))}
            {tab === 2 && g.engine === "spatial" && db.shapes && (
              <div className="orders">
                <h3>Персональные установки</h3>
                <p className="muted">
                  Действуют в выбранной схеме и сохраняются за игроком при
                  заменах.
                </p>
                {s.xi.slice(1).map(
                  (id) =>
                    id !== null && (
                      <label key={id} className="between row">
                        <b>{players[id].short}</b>
                        <select
                          aria-label={"Установка · " + players[id].short}
                          value={s.orders?.[id] || "auto"}
                          onChange={(e) =>
                            set({
                              ...s,
                              orders: { ...s.orders, [id]: e.target.value },
                            })
                          }
                        >
                          {Object.entries({
                            auto: "По позиции",
                            hold: "Держать позицию",
                            playmaker: "Плеймейкер",
                            screen: "Опорник",
                            wing: "Играть по бровке",
                            false9: "Ложная девятка",
                            run: "Забегать за спину",
                            press: "Прессинговать",
                          }).map(([v, k]) => (
                            <option key={v} value={v}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </label>
                    ),
                )}
              </div>
            )}
            {g.live && subs > limit && (
              <p className="warning">
                Превышен лимит замен. Верните одного из игроков на поле.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
