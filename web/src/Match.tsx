import { useEffect, useState } from "react";
import {
  ArrowRight,
  Pause,
  Play,
  FastForward,
  Shirt,
  Goal,
  Watch,
} from "lucide-react";
import {
  type Controls,
  type Moment,
  type Match,
  db,
  name,
  date,
} from "./model";
import { Flag } from "./ui";
function commentary(m: Match, e: Moment) {
  const t = m.teams[e.side];
  const who = (p: number | null) =>
    p === null ? "" : db.teams[t].players[p].short;
  const p = who(e.player);
  const texts: Record<string, string> = {
    goal:
      [
        "Гол! " + p + " пробивает точно в угол.",
        "Мяч в сетке! Отличился " + p + ".",
        "Гол! " + p + " переигрывает вратаря.",
      ][e.minute % 3] +
      (e.other !== null ? " Пас — " + who(e.other) + "." : ""),
    save:
      e.minute % 2
        ? "Вратарь парирует удар. Бил " + p + "."
        : p + " бьёт в створ, голкипер на месте.",
    wide:
      e.minute % 2 ? p + " отправляет мяч выше ворот." : p + " бьёт мимо цели.",
    yellow: "Жёлтая карточка. Предупреждён " + p + ".",
    second: "Вторая жёлтая! " + p + " покидает поле.",
    red: "Прямая красная карточка. Удалён " + p + ".",
    corner: "Угловой подаёт " + p + ".",
    injury: p + " получил повреждение и играет через боль.",
    sub: "Замена. " + p + " выходит вместо " + who(e.other) + ".",
    offside: "Атака прервана. Вне игры.",
    half: "Перерыв. Первый тайм завершён.",
    extra: "Ничья после 90 минут. Дополнительное время!",
    end: "Финальный свисток!",
    penalty: "Пенальти! К мячу подходит " + p + ".",
    converted: "Серия пенальти. " + p + " забивает!",
    missed: "Серия пенальти. " + p + " не забивает.",
  };
  return (
    <div className={"moment " + e.kind}>
      <b>{e.minute}′</b>
      <div>
        {!["half", "end", "extra"].includes(e.kind) && <small>{name(t)}</small>}
        {texts[e.kind]}
      </div>
      {e.kind === "goal" && <Goal />}
    </div>
  );
}

export function MatchView({
  g,
  go,
  send,
  open,
  busy,
  replay,
  speed,
  setSpeed,
  autoplay,
  settings,
}: {
  settings: boolean;
  replay?: Match;
  speed: number;
  setSpeed: (n: number) => void;
  autoplay: boolean;
} & Controls) {
  const [running, run] = useState(autoplay);
  const m = replay || g.live!;
  useEffect(() => {
    if (!running || replay || busy || settings) return;
    const timer = setTimeout(
      async () => {
        const v = await send("tick", { steps: speed === 8 ? 4 : 1 });
        if (!v) {
          run(false);
          return;
        }
        if (
          v.live?.events
            .slice(m.events.length)
            .some((e) => e.kind === "injury" && m.teams[e.side] === g.team)
        )
          run(false);
        if (!v.live) {
          run(false);
          open(v.results.find((x) => x.number === m.number)!);
        }
      },
      speed === 8 ? 440 : 900 / speed,
    );
    return () => clearTimeout(timer);
  }, [running, replay, busy, speed, g.rev, settings]);
  const labels = {
    possession: "Владение",
    shots: "Удары",
    onTarget: "В створ",
    xg: "Ожидаемые голы (xG)",
    corners: "Угловые",
    fouls: "Фолы",
    yellow: "Жёлтые карточки",
    red: "Удаления",
  };
  return (
    <>
      <div
        className="panel scorebox"
        style={{
          backgroundImage:
            "linear-gradient(#041613b8,#061615f5),url(/" +
            db.stadiums[m.stadium].image_path +
            ")",
        }}
      >
        <div className="meta">
          {m.stage} · {date(m)} · {db.stadiums[m.stadium].name}
        </div>
        <div className="scoreboard">
          {m.teams.map((t) => (
            <div key={t}>
              <Flag t={t} />
              {name(t)}
            </div>
          ))}
          <section>
            <div className="eyebrow">
              {replay
                ? "Матч завершён"
                : (running ? "В игре" : "Пауза") + " · " + m.minute + "′"}
            </div>
            <h1>{m.score.join(" : ")}</h1>
            {m.pens && <strong>пен. {m.pens.join(" : ")}</strong>}
          </section>
        </div>
        <div className="scorers">
          {m.teams.map((t, i) => (
            <div key={t}>
              {m.events
                .filter((e) => e.side === i && e.kind === "goal")
                .map(
                  (e) =>
                    db.teams[t].players[e.player!].short + " " + e.minute + "′",
                )
                .join(" · ")}
            </div>
          ))}
        </div>
        <div className="progress">
          <div
            style={{
              width:
                (100 * m.minute) /
                  (m.minute > 90 || m.events.some((e) => e.kind === "extra")
                    ? 120
                    : 90) +
                "%",
            }}
          />
        </div>
        <div className="actions">
          {replay ? (
            <button className="primary" onClick={() => go("hub")}>
              {g.champion ? "Итоги турнира" : "К обзору"}
              <ArrowRight />
            </button>
          ) : (
            <>
              <button className="primary" onClick={() => run(!running)}>
                {running ? (
                  <>
                    <Pause />
                    Пауза
                  </>
                ) : (
                  <>
                    <Play />
                    Продолжить
                  </>
                )}
              </button>
              {m.teams.includes(g.team) && (
                <button
                  className="secondary"
                  onClick={() => {
                    run(false);
                    go("squad");
                  }}
                >
                  <Shirt />
                  Замены и тактика
                </button>
              )}
              <button
                className="secondary"
                onClick={() => setSpeed(speed === 8 ? 1 : speed * 2)}
              >
                <Watch />×{speed}
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={async () => {
                  run(false);
                  const v = await send("skip");
                  if (v) open(v.results.find((x) => x.number === m.number)!);
                }}
              >
                <FastForward />
                До свистка
              </button>
            </>
          )}
        </div>
      </div>
      <div className="cols matchcols">
        <section className="panel pad">
          <h3>Трансляция</h3>
          <div className="feed">
            {[...m.events].reverse().map((e, i) => (
              <div key={m.events.length - i}>{commentary(m, e)}</div>
            ))}
            <div className="moment">
              <b>0′</b>Стартовый свисток!
            </div>
          </div>
        </section>
        <section className="panel pad">
          <h3>Статистика</h3>
          {Object.entries(labels).map(([k, label]) => {
            const [a, b] = m.stats.map((s) => s[k]);
            const percent = Math.round((100 * a) / (a + b || 1));
            const fmt = (n: number) =>
              k === "possession"
                ? (m.minute ? Math.round((n * 100) / m.minute) : 0) + "%"
                : k === "xg"
                  ? n.toFixed(2)
                  : n;
            return (
              <div className="stat" key={k}>
                <div className="between">
                  <b>{fmt(a)}</b>
                  {label}
                  <b>{fmt(b)}</b>
                </div>
                <div
                  className="meter"
                  style={{ background: a + b ? "#55baca" : undefined }}
                >
                  <i style={{ width: percent + "%" }} />
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </>
  );
}
