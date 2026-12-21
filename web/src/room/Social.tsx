import { useEffect, useRef, useState } from "react";
import { name } from "../model";
import type { RoomState } from "./session";
import type { Connection } from "./useRoom";
import { Team } from "../ui";

export function Social({
  room,
  connection,
}: {
  room: RoomState;
  connection: Connection;
}) {
  const { token, send, busy } = connection;
  const [text, set] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bottom.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [room.messages.at(-1)?.id]);
  const games = room.game?.results || [];
  const direct = games.filter((m) =>
    m.teams.every((t) => room.players.includes(t)),
  );
  const coach = (t: string) => room.names[t] || name(t);
  return (
    <div className="cols mt-5">
      <section className="panel pad chat">
        <h3>Раздевалка · Чат</h3>
        <div className="chatStream" ref={bottom} aria-live="polite">
          {!room.messages.length && (
            <small>
              Здесь можно обсудить тактику или отпраздновать гол с друзьями.
            </small>
          )}
          {room.messages.map((x) => (
            <p key={x.id}>
              <b className={x.team === room.team ? "lime" : ""}>
                {coach(x.team)} {x.minute ? x.minute + "′" : ""}
              </b>{" "}
              {x.text}
            </p>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && text.trim()) {
              send("chat", { text });
              set("");
            }
          }}
        >
          <input
            placeholder="Сообщение друзьям"
            aria-label="Сообщение друзьям"
            value={text}
            maxLength={240}
            onChange={(e) => set(e.target.value)}
          />
          <button className="link" disabled={!text.trim() || busy}>
            Отправить
          </button>
        </form>
        <div className="reactions">
          {["🔥", "👏", "🥩", "😱", "⚽", "🚌"].map((x) => (
            <button
              key={x}
              disabled={busy}
              onClick={() => send("chat", { text: x })}
            >
              {x}
            </button>
          ))}
        </div>
      </section>
      <div className="stack">
        <details className="panel pad recovery">
          <summary>Личный ключ и продолжение</summary>
          <p className="muted mt-2">
            {room.host
              ? "Сохраните ссылку комнаты и ключ у себя."
              : "Сохраните ключ у себя."}{" "}
            Он даёт доступ к вашей сборной. После перезапуска ведущий открывает
            сохранённый турнир и передаёт новую ссылку. На странице приглашения
            введите свой ключ.
          </p>
          <input
            aria-label="Ключ тренера"
            className="full mt-2"
            readOnly
            type="password"
            value={token}
          />
          <button
            className="link mt-3"
            onClick={async (e) => {
              const b = e.currentTarget;
              try {
                await navigator.clipboard.writeText(token);
                b.textContent = "Скопировано";
              } catch {
                const input = b.previousElementSibling as HTMLInputElement;
                input.type = "text";
                input.select();
              }
            }}
          >
            Скопировать личный ключ
          </button>
          {room.host && room.game && (
            <label className="block mt-4">
              Приглашение для возврата
              <input
                className="full"
                aria-label="Адрес комнаты"
                value={room.invite}
                onClick={(e) => e.currentTarget.select()}
                readOnly
              />
            </label>
          )}
        </details>
        <section className="panel pad">
          <h3>Тренеры турнира</h3>
          <small>Победы · Ничьи · Поражения · Голы</small>
          {room.players.map((t) => {
            const ms = games.filter((m) => m.teams.includes(t));
            const won = ms.filter((m) => m.winner === t).length,
              draw = ms.filter((m) => !m.winner).length;
            const goals = [0, 1].map((n) =>
              ms.reduce((a, m) => a + m.score[(m.teams.indexOf(t) + n) % 2], 0),
            );
            return (
              <div className="row" key={t}>
                <Team t={t} />
                <small>{room.names[t]}</small>
                <b className="ml-auto">
                  {won} · {draw} · {ms.length - won - draw}　{goals.join("–")}
                </b>
              </div>
            );
          })}
          <h4 className="mt-4">Личные встречи</h4>
          {!direct.length && <small>Очные матчи друзей появятся здесь.</small>}
          {direct.map((m) => (
            <div key={m.number} className="between row">
              <span>{coach(m.teams[0])}</span>
              <b className="lime">
                {m.score.join(" – ")}
                {m.pens && " (" + m.pens.join("–") + ")"}
              </b>
              <span>{coach(m.teams[1])}</span>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
