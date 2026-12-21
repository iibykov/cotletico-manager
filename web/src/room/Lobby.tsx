import { useState, useRef, useEffect } from "react";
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
          <span>{room.names[t]}</span>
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

export function LinkCheck({ invite }: { invite: string }) {
  const [status, set] = useState("checking");
  useEffect(() => {
    let active = true,
      timer = 0,
      successes = 0;
    const start = Date.now();
    async function verify() {
      try {
        const r = await fetch(new URL("/api/health", invite), {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          cache: "no-store",
          signal: AbortSignal.timeout(6000),
        });
        if (!r.ok || !(await r.json()).guest) throw Error();
        successes++;
      } catch {
        successes = 0;
      }
      if (!active) return;
      set(
        successes >= 2
          ? "ready"
          : Date.now() - start > 95000
            ? "unavailable"
            : "checking",
      );
      timer = window.setTimeout(verify, successes >= 2 ? 30000 : 4500);
    }
    verify();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [invite]);
  return (
    <p
      role="status"
      className={status === "ready" ? "lime mt-2" : "muted mt-2"}
    >
      {status === "ready"
        ? "✓ Гостевая страница отвечает по HTTPS. Можно отправить ссылку."
        : status === "checking"
          ? "Проверяем ссылку через интернет. Обновление DNS может занять пару минут."
          : "Ссылка пока не отвечает. Проверка продолжится. Если связи нет, сохраните комнату и откройте её снова для новой ссылки."}
    </p>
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
      {room.host && room.internet && <LinkCheck invite={room.invite} />}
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
