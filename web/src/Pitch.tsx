import { useState } from "react";
import { Film } from "./pitch/Film";
import { Ground, away } from "./pitch/Ground";
import { Replay } from "./pitch/Replay";
import { HeatMap, ShotMap, result } from "./pitch/Maps";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { clock, name, playerName, type Match } from "./model";
import { Flag } from "./ui";
export function Pitch({
  m,
  control,
  pace,
}: {
  m: Match;
  control?: () => void;
  pace?: number;
}) {
  const [tab, view] = useState(m.track !== undefined ? 3 : 0),
    [side, change] = useState(0),
    [pick, select] = useState<number | null>(null),
    [version, restart] = useState(0);
  const clips = m.events.filter((e) => e.x != null);
  const goals = clips
    .map((e) => ["goal", "own"].includes(e.kind))
    .lastIndexOf(true);
  const index =
    pick ??
    (!m.pens && m.events.at(-1)?.kind === "end" && goals >= 0
      ? goals
      : clips.length - 1);
  const e = clips[index];
  const shots = clips.filter((x) => x.side === side && x.xg != null);
  if (!m.touches) return null;
  return (
    <section className="panel pad pitchview">
      <div className="tabs">
        {[
          "Повторы",
          "Удары",
          "Тепловая карта",
          ...(m.track !== undefined ? ["Весь матч"] : []),
        ].map((x, i) => (
          <button
            key={x}
            className={tab === i ? "active" : ""}
            onClick={() => view(i)}
          >
            {x}
          </button>
        ))}
      </div>
      {tab === 3 ? (
        <Film m={m} control={control} pace={pace} />
      ) : (
        <>
          {tab === 0 ? (
            <div className="between playname">
              <button
                aria-label="Предыдущий момент"
                disabled={index <= 0}
                onClick={() => select(index - 1)}
              >
                <ChevronLeft />
              </button>
              {e ? (
                <>
                  <Flag t={m.teams[e.kind === "own" ? 1 - e.side : e.side]} />
                  <select
                    aria-label="Выбрать момент"
                    value={index}
                    onChange={(ev) => select(+ev.target.value)}
                  >
                    {clips.map((x, j) => (
                      <option key={j} value={j}>
                        {clock(x)} · {playerName(m, x)} · {result[x.kind]}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <small>Ожидаем первый удар</small>
              )}
              <button
                aria-label="Следующий момент"
                disabled={index >= clips.length - 1}
                onClick={() => select(index + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          ) : (
            <div className="teamselect">
              {m.teams.map((t, i) => (
                <button
                  className={side === i ? "active" : ""}
                  key={t}
                  onClick={() => change(i)}
                >
                  <Flag t={t} />
                  {name(t)}
                </button>
              ))}
            </div>
          )}
          {tab === 0 && e?.frame != null && m.track ? (
            <Film m={m} focus={e.frame} key={version + "-" + index} />
          ) : (
            <Ground>
              {tab === 0 &&
                (e ? (
                  <Replay
                    key={m.number + "-" + index + "-" + version}
                    e={e}
                    missing={[0, 1].map(
                      (side) =>
                        m.events
                          .slice(0, m.events.indexOf(e))
                          .filter(
                            (x) =>
                              x.side === side &&
                              ["red", "second"].includes(x.kind),
                          ).length,
                    )}
                  />
                ) : (
                  <circle cx="52.5" cy="34" r="1" fill="white" />
                ))}

              {tab === 1 && (
                <ShotMap
                  m={m}
                  shots={shots}
                  open={(shot) => {
                    select(clips.indexOf(shot));
                    view(0);
                  }}
                />
              )}
              {tab === 2 && <HeatMap touches={m.touches} side={side} />}
            </Ground>
          )}
          {tab === 0 ? (
            <div className="between pitchinfo">
              <small>
                {e
                  ? name(m.teams[e.side]) +
                    (e.xg ? " · " + e.xg.toFixed(2) + " xG" : "")
                  : "Атака слева направо →"}
              </small>
              {pick !== null && (
                <button className="link" onClick={() => select(null)}>
                  Авто
                </button>
              )}
              <button
                disabled={!e}
                className="link"
                onClick={() => restart(version + 1)}
              >
                <RotateCcw /> Повторить
              </button>
            </div>
          ) : tab === 1 ? (
            <p className="pitchinfo">
              <span className="lime">Голы</span> ·{" "}
              <span style={{ color: away }}>В створ</span> ·{" "}
              <span style={{ color: "#ffb06a" }}>Мимо</span> · Нажмите на удар
              для повтора
            </p>
          ) : (
            <p className="pitchinfo">Зоны владения и ударов · Атака →</p>
          )}
        </>
      )}
    </section>
  );
}
