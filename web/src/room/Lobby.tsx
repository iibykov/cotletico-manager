import { useState, useRef } from "react";
import { Copy, Users, X } from "lucide-react";
import { name } from "../model";
import { Team } from "../ui";
import type { RoomState } from "./session";
import type { Connection } from "./useRoom";

type Props = { room: RoomState } & Pick<Connection, "send">;
export function Members({ room, send }: Props) {
  return (
    <div className="stack">
      {room.players.map((t) => (
        <div key={t} className="between">
          <Team t={t} />
          {t === room.team ? (
            <small>Вы</small>
          ) : (
            room.host &&
            room.mode !== "done" && (
              <button
                className="link"
                aria-label={"Исключить · " + name(t)}
                onClick={() => {
                  if (
                    window.confirm(
                      "Исключить участника? Сборную возглавит компьютер.",
                    )
                  )
                    send("remove", { team: t });
                }}
              >
                <X />
              </button>
            )
          )}
        </div>
      ))}
    </div>
  );
}

export function Lobby({
  room,
  send,
  busy,
  warn,
}: Props & Pick<Connection, "busy" | "warn">) {
  const [copied, confirmCopy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(room.invite);
    } catch {
      input.current?.select();
      if (!document.execCommand("copy")) {
        warn("Скопируйте выделенную ссылку вручную");
        return;
      }
    }
    confirmCopy(true);
  }
  return (
    <section className="panel pad lobby stack">
      <div className="eyebrow">
        <Users />В комнате · {room.players.length} / 8
      </div>
      <h2>Сборные турнира</h2>
      <Members room={room} send={send} />
      <label>
        Ссылка для друзей
        <input
          className="full mt-2"
          ref={input}
          readOnly
          onFocus={(e) => e.target.select()}
          value={room.invite}
        />
      </label>
      <button className="secondary" onClick={copy}>
        <Copy />
        {copied ? "Ссылка скопирована" : "Скопировать ссылку"}
      </button>
      {room.host ? (
        <button
          className="primary"
          disabled={busy || room.players.length < 2}
          onClick={() => send("begin")}
        >
          Начать турнир
        </button>
      ) : (
        <p>Ждём старта от ведущего</p>
      )}
    </section>
  );
}
