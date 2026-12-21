import { useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Pause,
  Play,
  FastForward,
  Shirt,
  Watch,
  MonitorPlay,
} from "lucide-react";
import { type Controls, type Talk, type Match } from "./model";
import { Talks } from "./Coaching";
import type { StadiumAudio } from "./sound";
import { Assistant } from "./Coach";
import { Report } from "./match/Report";
import { Scoreboard } from "./match/Scoreboard";
import { useBroadcast, type SoloProps } from "./match/useBroadcast";

type MatchProps = { replay?: Match } & (
  | Omit<SoloProps, "audio">
  | (Pick<Controls, "go" | "g"> & { room: ReactNode; paused: boolean })
);

export function MatchView(props: MatchProps) {
  const audio = useRef<StadiumAudio | null>(null);
  const { replay, g, go } = props;
  if (!replay && !("room" in props))
    return <SoloMatch {...props} audio={audio} />;
  const m = replay || g.live!;
  return (
    <>
      <Scoreboard
        m={m}
        audio={audio}
        finished={!!replay}
        running={"room" in props && !props.paused}
      >
        {replay ? (
          <button className="primary" onClick={() => go("hub")}>
            {g.champion ? "Итоги турнира" : "К обзору"}
            <ArrowRight />
          </button>
        ) : (
          "room" in props && props.room
        )}
      </Scoreboard>
      <Report m={m} advice={!replay && <Assistant m={m} g={g} />} />
    </>
  );
}

function SoloMatch(props: SoloProps) {
  const { g, send, busy, go, open, speed, setSpeed, audio } = props;
  const { m, running, run, review } = useBroadcast(props);
  const [talk, setTalk] = useState<Talk>("trust");
  const own = m.teams.includes(g.team);
  return (
    <>
      <Scoreboard m={m} running={running} audio={audio}>
        {review ? (
          <div className="review" role="status">
            <MonitorPlay />
            VAR · Проверка гола
          </div>
        ) : m.halftime && own ? (
          <div className="interval">
            <h3>Разговор в раздевалке</h3>
            <Talks choice={talk} onChoose={setTalk} busy={busy} />
            <div className="actions">
              <button className="secondary" onClick={() => go("squad")}>
                Замены и тактика
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={async () => {
                  if (await send("talk", { talk })) run(true);
                }}
              >
                Начать второй тайм <Play />
              </button>
            </div>
          </div>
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
            {own && (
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
      </Scoreboard>
      <Report
        advice={<Assistant m={m} g={g} />}
        m={m}
        pace={speed}
        control={!review && !m.halftime ? () => run(!running) : undefined}
      />
    </>
  );
}
