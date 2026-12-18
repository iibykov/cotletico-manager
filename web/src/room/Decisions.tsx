import { Play, Pause, FastForward } from "lucide-react";
import { Talks } from "../Coaching";
import { name, type Talk, type Controls } from "../model";
import type { RoomState } from "./session";

type Props = Pick<Controls, "g" | "send" | "busy" | "go"> & {
  room: RoomState;
  talk: Talk;
  choose: (choice: Talk) => void;
};

export function Decisions({ room, g, send, busy, go, talk, choose }: Props) {
  const active = room.actors.includes(room.team);
  const fixture = g.live || g.pending[0];
  const own = fixture?.teams.includes(room.team);
  const ready = room.ready.includes(room.team);
  const skip = room.skips.includes(room.team);
  const live = room.mode === "live";
  return (
    <div className="interval">
      {!active ? (
        <p>
          За матч отвечают {room.actors.map(name).join(", ")}. Вы смотрите
          трансляцию.
        </p>
      ) : (
        <>
          {!live && !ready && !skip && own && room.mode !== "paused" && (
            <>
              <h3>{g.live ? "Разговор в раздевалке" : "Установка на матч"}</h3>
              <Talks choice={talk} onChoose={choose} busy={busy} />
            </>
          )}
          <div className="actions">
            {live ? (
              <button
                className="primary"
                disabled={busy}
                onClick={() => send("pause")}
              >
                <Pause />
                Пауза
              </button>
            ) : (
              <>
                {own && !ready && !skip && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => go("squad")}
                  >
                    {g.live ? "Замены и тактика" : "Состав и тактика"}
                  </button>
                )}
                {!ready && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => send("ready", { talk })}
                  >
                    <Play />
                    {g.live ? "Продолжить" : "Готов к матчу"}
                  </button>
                )}
              </>
            )}
            {!skip && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => send("skip", { talk })}
              >
                <FastForward />
                До свистка
              </button>
            )}
            {(ready || skip) && (
              <button
                className="link"
                disabled={busy}
                onClick={() => send("withdraw")}
              >
                Отменить выбор
              </button>
            )}
          </div>
          {room.ready.length > 0 && (
            <p>Готовы к игре · {room.ready.map(name).join(", ")}</p>
          )}
          {room.skips.length > 0 && (
            <p>За симуляцию · {room.skips.map(name).join(", ")}</p>
          )}
          {room.actors.length > 1 && !live && (
            <small>Оба тренера должны выбрать один режим.</small>
          )}
        </>
      )}
    </div>
  );
}
