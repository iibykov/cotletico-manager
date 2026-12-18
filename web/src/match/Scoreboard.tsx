import { type ReactNode } from "react";
import { Conditions } from "../Coaching";
import { clock, playerName, type Match, db, name, date } from "../model";
import { Flag } from "../ui";
import { StadiumSound, type AudioHandle } from "./StadiumSound";

type Props = {
  m: Match;
  running?: boolean;
  finished?: boolean;
  audio: AudioHandle;
  children: ReactNode;
};

export function Scoreboard({ m, running, finished, audio, children }: Props) {
  return (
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
        {m.stage} · {date(m)} · {db.stadiums[m.stadium].name}{" "}
        <Conditions w={m.weather} />
        {!finished && <StadiumSound audio={audio} events={m.events} />}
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
            {finished
              ? "Матч завершён"
              : m.halftime
                ? "Перерыв"
                : (running ? "В игре" : "Пауза") + " · " + clock(m)}
          </div>
          <h1>{m.score.join(" : ")}</h1>
          {m.pens && <strong>пен. {m.pens.join(" : ")}</strong>}
        </section>
      </div>
      <div className="scorers">
        {m.teams.map((t, i) => (
          <div key={t}>
            {m.events
              .filter((e) => e.side === i && ["goal", "own"].includes(e.kind))
              .map(
                (e) =>
                  playerName(m, e) +
                  (e.kind === "own" ? " (авт.) " : " ") +
                  clock(e),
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

      <div className="actions">{children}</div>
    </div>
  );
}
