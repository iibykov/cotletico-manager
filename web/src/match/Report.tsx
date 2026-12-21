import { Goal, MonitorPlay, MessageSquareWarning } from "lucide-react";
import { clock, name, type Match, type Moment } from "../model";
import { describe } from "../commentary";
import { MatchLab } from "../analysis/MatchLab";
import { Pitch } from "../Pitch";

function commentary(m: Match, e: Moment, index: number) {
  const t = m.teams[e.kind === "own" ? 1 - e.side : e.side];
  return (
    <div className={"moment " + e.kind}>
      <b>{clock(e)}</b>
      <div>
        {!["half", "end", "extra", "switch", "added"].includes(e.kind) && (
          <small>{name(t)}</small>
        )}
        {describe(m, e, index)}
      </div>
      {["goal", "own"].includes(e.kind) && <Goal />}
      {e.kind === "var" && <MonitorPlay />}
      {["coach", "bench"].includes(e.kind) && <MessageSquareWarning />}
    </div>
  );
}

export function Report({
  m,
  control,
  pace,
  advice,
}: {
  m: Match;
  control?: () => void;
  pace?: number;
  advice?: React.ReactNode;
}) {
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
      <div className="cols matchcols">
        <Pitch m={m} control={control} pace={pace} />

        <section className="panel pad">
          {advice}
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
          {m.spirit && (
            <div className="between mental">
              <b>{m.spirit[0]}</b>Уверенность<b>{m.spirit[1]}</b>
            </div>
          )}
          {m.chemistry && (
            <div className="between mental">
              <b>{m.chemistry[0]}</b>Сыгранность<b>{m.chemistry[1]}</b>
            </div>
          )}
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
      {m.track && <MatchLab m={m} />}
    </>
  );
}
