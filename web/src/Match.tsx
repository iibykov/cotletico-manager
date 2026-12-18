import { useEffect, useState } from "react";
import {
  ArrowRight,
  Pause,
  Play,
  FastForward,
  Shirt,
  Goal,
  Watch,
  MonitorPlay,
  MessageSquareWarning,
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
import { describe } from "./commentary";

function commentary(m: Match, e: Moment, index: number) {
  const t = m.teams[e.side];
  return (
    <div className={"moment " + e.kind}>
      <b>{e.minute}′</b>
      <div>
        {!["half", "end", "extra"].includes(e.kind) && <small>{name(t)}</small>}
        {describe(m, e, index)}
      </div>
      {e.kind === "goal" && <Goal />}
      {e.kind === "var" && <MonitorPlay />}
      {["coach", "bench"].includes(e.kind) && <MessageSquareWarning />}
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
  // Delay only the broadcast. The saved match already contains the referee's decision.
  const [review, setReview] = useState<Match>();
  const m = review || replay || g.live!;
  useEffect(() => {
    if (!review || settings) return;
    const timeout = setTimeout(() => setReview(undefined), 2200);
    return () => clearTimeout(timeout);
  }, [review, settings]);
  useEffect(() => {
    if (!running || replay || busy || settings || review) return;
    const timer = setTimeout(
      async () => {
        const v = await send("tick", { steps: speed === 8 ? 4 : 1 });
        if (!v) {
          run(false);
          return;
        }
        if (v.live) {
          const index = v.live.events.findIndex(
            (e, j) => j >= m.events.length && e.kind === "var",
          );
          if (index >= 0) {
            const events = v.live.events.slice(0, index + 1);
            const score = [0, 0];
            for (const e of events) if (e.kind === "goal") score[e.side]++;
            setReview({ ...m, minute: events[index].minute, events, score });
          }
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
  }, [running, replay, busy, speed, g.rev, settings, review]);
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
          {review ? (
            <div className="review" role="status">
              <MonitorPlay />
              VAR · Проверка гола
            </div>
          ) : replay ? (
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
              <div key={m.events.length - i}>
                {commentary(m, e, m.events.length - 1 - i)}
              </div>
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
            const fmt = (n: number, away = false) =>
              k === "possession"
                ? (a + b ? (away ? 100 - percent : percent) : 0) + "%"
                : k === "xg"
                  ? n.toFixed(2)
                  : n;
            return (
              <div className="stat" key={k}>
                <div className="between">
                  <b>{fmt(a)}</b>
                  {label}
                  <b>{fmt(b, true)}</b>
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
