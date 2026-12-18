import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { api, db, name } from "../model";
import { local, key, type Connection } from "./useRoom";

export function RoomEntry({
  code,
  connecting,
  send,
  busy,
  warn,
}: Pick<Connection, "code" | "connecting" | "send" | "busy" | "warn">) {
  const [team, pick] = useState(code ? "Ecuador" : "Qatar");
  const [taken, occupy] = useState<string[]>([]);
  const lastRoom = sessionStorage.getItem("recent-room");
  useEffect(() => {
    if (!code || connecting) return;
    let active = true;
    api<{ taken: string[] }>("room", { action: "preview", code })
      .then((v) => {
        if (!active) return;
        occupy(v.taken);
        pick((t) =>
          v.taken.includes(t)
            ? Object.keys(db.teams).find((x) => !v.taken.includes(x))!
            : t,
        );
      })
      .catch((e) => {
        if (active) warn(e.message);
      });
    return () => {
      active = false;
    };
  }, [code, connecting, warn]);
  const [lan, share] = useState(false);

  return (
    <section className="panel pad lobby stack">
      <div className="eyebrow">
        <Users />
        Катар 2022 · 2–8 участников
      </div>
      <h2>
        {connecting
          ? "Подключение…"
          : code
            ? "Войти в турнир"
            : "Игра с друзьями"}
      </h2>
      {!connecting &&
        (local || code ? (
          <>
            {!code && lastRoom && sessionStorage.getItem(key(lastRoom)) && (
              <button
                className="secondary"
                onClick={() => (location.hash = "room=" + lastRoom)}
              >
                Вернуться в комнату
              </button>
            )}
            <label>
              Ваша сборная
              <select
                className="full mt-2"
                value={team}
                onChange={(e) => pick(e.target.value)}
              >
                {Object.keys(db.teams)
                  .sort((a, b) => name(a).localeCompare(name(b), "ru"))
                  .map((t) => (
                    <option key={t} value={t} disabled={taken.includes(t)}>
                      {name(t)}
                      {taken.includes(t) ? " · занято" : ""}
                    </option>
                  ))}
              </select>
            </label>
            {!code && (
              <>
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={lan}
                    onChange={(e) => share(e.target.checked)}
                  />
                  Разрешить подключение по локальной сети
                </label>
                <small>
                  {lan
                    ? "Только для доверенной сети Wi-Fi. Ссылка откроет доступ к комнате без шифрования."
                    : "На одном компьютере откройте приглашение в другой вкладке или браузере."}
                </small>
              </>
            )}
            <button
              className="primary"
              disabled={busy}
              onClick={() => send(code ? "join" : "host", { team, lan })}
            >
              <Users />
              {code ? "Присоединиться" : "Создать комнату"}
            </button>
            <small>
              Турнир хранится в памяти ведущего. Перезапуск сервера или два часа
              без связи со всеми игроками закроют комнату.
            </small>
          </>
        ) : (
          <p>Откройте ссылку от ведущего.</p>
        ))}
    </section>
  );
}
