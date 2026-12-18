import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Users,
  ArrowLeft,
  Play,
  Pause,
  FastForward,
  X,
} from "lucide-react";
import {
  api,
  db,
  name,
  date,
  type Game,
  type Match,
  type Screen,
  type Talk,
} from "./model";
import { Conditions, Mood, Talks } from "./Coaching";
import { MatchView } from "./Match";
import { SquadView } from "./Squad";
import { Hub, Leaders, Calendar, Bracket } from "./Tournament";
import { Versus, Team, FixtureRow, Table } from "./ui";

type State = {
  invite: string;
  players: string[];
  team: string;
  host: boolean;
  actors: string[];
  ready: string[];
  skips: string[];
  epoch: number;
  rev: number;
  game?: Game;
  mode: "lobby" | "prepare" | "live" | "interval" | "paused" | "done";
};
type Reply = State & {
  token?: string;
  code?: string;
  same?: boolean;
  closed?: boolean;
  partial?: boolean;
};
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const key = (code: string) => "cotletico-room/" + code;
const invitation = location.hash.startsWith("#room=")
  ? location.hash.slice(6)
  : "";

export function Rooms() {
  const [code, setCode] = useState(invitation);
  const [token, identify] = useState(sessionStorage.getItem(key(code)) || "");
  const [room, show] = useState<State>();
  const current = useRef<State | undefined>(undefined);
  const [team, pick] = useState(invitation ? "Ecuador" : "Qatar");
  const [taken, occupy] = useState<string[]>([]);
  const lastRoom = sessionStorage.getItem("recent-room");
  useEffect(() => {
    if (!code || token) return;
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
  }, [code, token]);
  const [lan, share] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [offline, disconnect] = useState("");
  const [closed, end] = useState(false);
  const [copied, confirmCopy] = useState(false);
  const [page, setPage] = useState<Screen>("hub");
  const [report, review] = useState<Match>();
  const [talk, choose] = useState<Talk>("trust");
  const input = useRef<HTMLInputElement>(null);
  function go(to: Screen) {
    setPage(to);
    review(undefined);
    window.scrollTo(0, 0);
  }
  function open(m: Match) {
    go("match");
    review(m);
  }
  function accept(v: Reply) {
    if (v.closed) {
      sessionStorage.removeItem(key(code));
      end(true);
      return;
    }
    if (v.same || v.rev < (current.current?.rev || 0)) return;
    const prev = current.current;
    if (v.partial && v.game) v.game = { ...prev!.game, ...v.game } as Game;
    if (prev?.epoch !== v.epoch) {
      if (v.mode === "prepare" || v.mode === "interval") choose("trust");
      go("hub");
    }
    if (v.token) {
      const id = v.code || code;
      sessionStorage.setItem(key(id), v.token);
      sessionStorage.setItem("recent-room", id);
      history.replaceState(null, "", "/#room=" + id);
      setCode(id);
      identify(v.token);
    }
    current.current = v;
    show(v);
  }
  useEffect(() => {
    if (!token || closed) return;
    let active = true;
    let timer = 0;
    async function poll() {
      const state = current.current;
      try {
        const v = await api<Reply>("room", {
          action: "poll",
          code,
          token,
          seen: state?.rev,
          epoch: state?.epoch,
        });
        if (active) {
          disconnect("");
          accept(v);
        }
      } catch (e) {
        if (!active) return;
        const msg = (e as Error).message;
        if (
          msg.startsWith("Комната закрыта") ||
          msg.startsWith("Нужно войти")
        ) {
          sessionStorage.removeItem(key(code));
          end(true);
        } else disconnect("Связь прервалась. Восстанавливаем соединение…");
      }
      if (active)
        timer = window.setTimeout(
          poll,
          current.current?.mode === "live" ? 420 : 700,
        );
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [code, token, closed]);
  async function send(action: string, extra?: object) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      const v = await api<Reply>(
        action === "host" ? "host" : "room",
        action === "host"
          ? { team, lan }
          : {
              action,
              token,
              code,
              epoch: room?.epoch,
              seen: room?.rev,
              ...extra,
            },
      );
      accept(v);
      return v.game;
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(room!.invite);
    } catch {
      input.current?.select();
      if (!document.execCommand("copy")) {
        warn("Скопируйте выделенную ссылку вручную");
        return;
      }
    }
    confirmCopy(true);
  }
  const g = room?.game;
  const active = room?.actors.includes(room.team);
  const fixture = g && (g.live || g.pending[0]);
  const own = fixture?.teams.includes(room!.team);
  const ready = room?.ready.includes(room.team);
  const skip = room?.skips.includes(room.team);
  const live = room?.mode === "live";
  const c = { g: g!, send, open, go, busy };
  const controls = room && g && fixture && (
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
  const last = g?.results
    .slice()
    .reverse()
    .find((x) => x.teams.some((t) => room!.players.includes(t)));
  const nav = [
    ["hub", g?.live ? "В матч" : "Обзор"],
    ["calendar", "Календарь"],
    ["tables", "Группы"],
    ["bracket", "Плей-офф"],
    ["leaders", "Лидеры"],
  ] as const;
  const people = room && (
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
  return (
    <div className="app">
      <header>
        <div className="shell bar">
          <div className="brand">
            <img src="/crest.svg?v=2" />
            COTLETICO <span>MANAGER</span>
          </div>
          {g && !closed && (
            <nav>
              {nav.map(([id, label]) => (
                <button
                  key={id}
                  className={page === id ? "active" : ""}
                  onClick={() => go(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
          )}
          {local && (
            <button className="link" onClick={() => location.assign("/")}>
              <ArrowLeft />
              Меню
            </button>
          )}
        </div>
      </header>
      <main className="shell content">
        {closed ? (
          <h1>Комната закрыта</h1>
        ) : !room ? (
          <section className="panel pad lobby stack">
            <div className="eyebrow">
              <Users />
              Катар 2022 · 2–8 участников
            </div>
            <h2>
              {token
                ? "Подключение…"
                : code
                  ? "Войти в турнир"
                  : "Игра с друзьями"}
            </h2>
            {!token &&
              (local || code ? (
                <>
                  {!code &&
                    lastRoom &&
                    sessionStorage.getItem(key(lastRoom)) && (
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
                          <option
                            key={t}
                            value={t}
                            disabled={taken.includes(t)}
                          >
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
                    onClick={() => send(code ? "join" : "host", { team })}
                  >
                    <Users />
                    {code ? "Присоединиться" : "Создать комнату"}
                  </button>
                  <small>
                    Турнир хранится в памяти ведущего. Перезапуск сервера или
                    два часа без связи со всеми игроками закроют комнату.
                  </small>
                </>
              ) : (
                <p>Откройте ссылку от ведущего.</p>
              ))}
          </section>
        ) : !g ? (
          <section className="panel pad lobby stack">
            <div className="eyebrow">
              <Users />В комнате · {room.players.length} / 8
            </div>
            <h2>Сборные турнира</h2>
            {people}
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
        ) : (
          <>
            <div className="between mb-4">
              <Team t={room.team} />
              <small>
                {room.players.length} в турнире · {g.results.length} / 64
              </small>
            </div>
            {page === "squad" ? (
              <SquadView {...c} />
            ) : page === "calendar" ? (
              <Calendar {...c} />
            ) : page === "bracket" ? (
              <Bracket {...c} />
            ) : page === "tables" ? (
              <div className="cols">
                {Object.keys(db.groups).map((k) => (
                  <Table key={k} k={k} g={g} />
                ))}
              </div>
            ) : page === "leaders" ? (
              <Leaders {...c} />
            ) : report || g.live ? (
              <MatchView
                key={report ? "review" + report.number : "live"}
                {...c}
                replay={report}
                room={controls}
                paused={room.mode === "paused"}
                speed={4}
                autoplay={false}
                setSpeed={() => {}}
                settings={false}
              />
            ) : g.champion ? (
              <Hub {...c} />
            ) : (
              fixture && (
                <div className="cols">
                  <section className="panel pad stack">
                    <div className="meta">
                      {fixture.stage} · {date(fixture)}{" "}
                      <Conditions w={fixture.weather} />
                    </div>
                    <Versus m={fixture} />
                    {controls}
                  </section>
                  <aside className="stack">
                    {last && (
                      <section className="panel">
                        <h3 className="pad">Последний матч друзей</h3>
                        <FixtureRow m={last} open={open} me={g.team} />
                      </section>
                    )}
                    <section className="panel pad">
                      <h3>Ваша сборная</h3>
                      <Mood s={g.squad} />
                    </section>
                  </aside>
                </div>
              )
            )}
            <details className="panel pad mt-5">
              <summary className="cursor-pointer">Участники турнира</summary>
              <div className="mt-4">{people}</div>
            </details>
          </>
        )}
        {!closed && room?.host && (
          <button
            className="link mt-5 mx-auto"
            onClick={() => {
              if (
                window.confirm(
                  "Закрыть комнату для всех и завершить турнир без сохранения?",
                )
              )
                send("close");
            }}
          >
            Закрыть комнату
          </button>
        )}
        {(error || offline) && (
          <button className="error" onClick={() => warn("")}>
            {offline || error}
            <X />
          </button>
        )}
      </main>
    </div>
  );
}
