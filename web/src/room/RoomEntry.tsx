import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { api, db, name } from "../model";
import { local, savedRooms, type Connection } from "./useRoom";

export function RoomEntry({
  code,
  connecting,
  send,
  busy,
  warn,
}: Pick<Connection, "code" | "connecting" | "send" | "busy" | "warn">) {
  const [team, pick] = useState(code ? "Ecuador" : "Qatar");
  const [taken, occupy] = useState<string[]>([]);
  const previous = savedRooms().filter((r) =>
    code ? r.id === code && !r.host : r.host,
  );
  const [nickname, label] = useState(localStorage.getItem("coach") || "");
  const [roomId, setRoomId] = useState("");
  const [recovery, input] = useState("");
  const [started, inPlay] = useState(false);
  useEffect(() => {
    if (!code || connecting) return;
    let active = true;
    api<{ taken: string[]; started: boolean }>("room", {
      action: "preview",
      code,
    })
      .then((v) => {
        if (!active) return;
        inPlay(v.started);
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
  const [network, share] = useState("local");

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
            {previous.map((r) => (
              <button
                key={r.token}
                disabled={busy}
                className="secondary"
                onClick={() => send("recover", { code: r.id, token: r.token })}
              >
                Продолжить · {name(r.team)} · {r.date}{" "}
                {r.host ? "· ведущий" : ""}
              </button>
            ))}
            {!code && local && (
              <details>
                <summary>Восстановить турнир ведущего по ключу</summary>
                <label>
                  Код комнаты или прежняя ссылка
                  <input
                    className="full mt-2"
                    value={roomId}
                    onChange={(e) =>
                      setRoomId(
                        e.target.value.trim().split("#room=").pop() || "",
                      )
                    }
                  />
                </label>
                <label>
                  Ключ ведущего
                  <input
                    className="full mt-2"
                    type="password"
                    value={recovery}
                    onChange={(e) => input(e.target.value.trim())}
                  />
                </label>
                <button
                  disabled={busy || !roomId || !recovery}
                  className="link mt-3"
                  onClick={() =>
                    send("recover", { code: roomId, token: recovery })
                  }
                >
                  Открыть сохранение
                </button>
              </details>
            )}
            {code && (
              <details open={started}>
                <summary>Восстановить место по личному ключу</summary>
                <input
                  aria-label="Личный ключ"
                  className="full mt-2"
                  type="password"
                  value={recovery}
                  onChange={(e) => input(e.target.value.trim())}
                />
                <button
                  disabled={busy || !recovery}
                  className="link mt-3"
                  onClick={() => send("recover", { token: recovery })}
                >
                  Вернуться в турнир
                </button>
              </details>
            )}
            {started ? (
              <p>
                Турнир уже начался. Используйте личный ключ из предыдущей
                сессии.
              </p>
            ) : (
              <>
                <label>
                  Имя тренера
                  <input
                    className="full mt-2"
                    placeholder="Можно оставить пустым"
                    value={nickname}
                    maxLength={25}
                    onChange={(e) => label(e.target.value)}
                  />
                </label>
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
                  <label>
                    Подключение
                    <select
                      className="full mt-2"
                      value={network}
                      onChange={(e) => share(e.target.value)}
                    >
                      <option value="local">На этом компьютере</option>
                      <option value="lan">Локальная сеть</option>
                      <option value="internet">Интернет · HTTPS</option>
                    </select>
                    <small className="block mt-2">
                      {network === "internet"
                        ? "По умолчанию используется временная ссылка Cloudflare Quick Tunnel. Пока комната открыта, гостевая страница доступна извне. Отправьте приглашение только друзьям."
                        : network === "lan"
                          ? "Только для доверенной сети Wi-Fi. Трафик не шифруется."
                          : "Откройте приглашение во второй вкладке или другом браузере."}
                    </small>
                  </label>
                )}
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    localStorage.setItem("coach", nickname);
                    send(code ? "join" : "host", {
                      team,
                      nickname,
                      lan: network === "lan",
                      internet: network === "internet",
                    });
                  }}
                >
                  <Users />
                  {busy
                    ? "Подключение…"
                    : code
                      ? "Присоединиться"
                      : "Создать комнату"}
                </button>
              </>
            )}
            <small>
              Автосохранение на компьютере ведущего. Для входа с другого
              устройства сохраните личный ключ после подключения.
            </small>
          </>
        ) : (
          <p>Откройте ссылку от ведущего.</p>
        ))}
    </section>
  );
}
